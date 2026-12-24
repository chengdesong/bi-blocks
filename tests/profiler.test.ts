import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { createDemoRawSheets, createDemoWorkbookBuffer, DEMO_FILE_NAME, DEMO_FILE_NAME_EN } from '../src/engine/demoData';
import {
  decodeCsvBytes,
  profileRawSheets,
  profileUploadedFiles,
  applyCleaningStepsToRows,
  buildHeuristicBlueprint,
} from '../src/engine/profiler';
import { buildCleanedLocalFileM, buildInlineTableM } from '../src/engine/mCleaner';
import type { CleanedTableData } from '../src/types/blueprint';

describe('profiler & mCleaner (7-class dirty data + M consistency)', () => {
  it('diagnoses all 7 dirty-data classes on the built-in demo workbook', () => {
    const bytes = createDemoWorkbookBuffer();
    const { plan } = profileUploadedFiles([{ name: DEMO_FILE_NAME, bytes }]);

    expect(plan.tables.length).toBe(3);
    const allIssueTypes = new Set(plan.tables.flatMap((t) => t.issues.map((i) => i.type)));

    expect(allIssueTypes.has('header_offset')).toBe(true);
    expect(allIssueTypes.has('merged_cells')).toBe(true);
    expect(allIssueTypes.has('wide_period_columns')).toBe(true);
    expect(allIssueTypes.has('subtotal_rows')).toBe(true);
    expect(allIssueTypes.has('dirty_numeric_columns')).toBe(true);
    expect(allIssueTypes.has('date_columns')).toBe(true);
    expect(allIssueTypes.has('duplicate_keys')).toBe(true);

    const salesTable = plan.tables.find((t) => t.sheetName === '销售明细');
    expect(salesTable).toBeDefined();
    expect(salesTable!.roleHint).toBe('fact');
    // Fact table must never default-enable silent deduplication
    expect(salesTable!.cleaningSteps.enableDeduplicate).toBe(false);

    const prodTable = plan.tables.find((t) => t.sheetName === '产品主数据');
    expect(prodTable).toBeDefined();
    expect(prodTable!.roleHint).toBe('dim');
    expect(prodTable!.cleaningSteps.enableDeduplicate).toBe(true);
  });

  it('profiles zero-roundtrip raw demo sheets identically to the workbook path', () => {
    const { plan } = profileRawSheets(createDemoRawSheets(), 'demo');
    expect(plan.tables.length).toBe(3);
    const allIssueTypes = new Set(plan.tables.flatMap((t) => t.issues.map((i) => i.type)));
    expect(allIssueTypes.has('header_offset')).toBe(true);
    expect(allIssueTypes.has('merged_cells')).toBe(true);
    expect(allIssueTypes.has('wide_period_columns')).toBe(true);
    expect(allIssueTypes.has('subtotal_rows')).toBe(true);
    expect(allIssueTypes.has('dirty_numeric_columns')).toBe(true);
    expect(allIssueTypes.has('date_columns')).toBe(true);
    expect(allIssueTypes.has('duplicate_keys')).toBe(true);
    const salesTable = plan.tables.find((t) => t.sheetName === '销售明细');
    expect(salesTable?.cleaningSteps.enableDeduplicate).toBe(false);
  });

  it('decodes UTF-8 BOM, UTF-8, and GB18030 Chinese CSV bytes accurately', () => {
    // UTF-8 with BOM
    const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('日期,销售额\n2025-01-01,100\n')]);
    const res1 = decodeCsvBytes(utf8Bom);
    expect(res1.encoding).toBe('utf-8-sig');
    expect(res1.text).toContain('销售额');

    // GB18030 bytes for "日期,大区\n2025-01,华东\n"
    const gbBytes = new Uint8Array([
      0xc8, 0xd5, 0xc6, 0xda, 0x2c, 0xb4, 0xf3, 0xc7, 0xf8, 0x0a,
      0x32, 0x30, 0x32, 0x35, 0x2d, 0x30, 0x31, 0x2c, 0xbb, 0xaa, 0xb6, 0xab,
    ]);
    const res2 = decodeCsvBytes(gbBytes);
    expect(res2.encoding).toBe('gb18030');
    expect(res2.text).toContain('日期');
    expect(res2.text).toContain('华东');
  });

  it('diagnoses English demo workbook with accounting negatives, global periods, and Grand Total rows', () => {
    const bytes = createDemoWorkbookBuffer('en');
    const { plan, rawTables } = profileUploadedFiles([{ name: DEMO_FILE_NAME_EN, bytes }]);

    expect(plan.tables.length).toBe(3);
    const allIssueTypes = new Set(plan.tables.flatMap((t) => t.issues.map((i) => i.type)));
    expect(allIssueTypes.has('header_offset')).toBe(true);
    expect(allIssueTypes.has('merged_cells')).toBe(true);
    expect(allIssueTypes.has('wide_period_columns')).toBe(true);
    expect(allIssueTypes.has('subtotal_rows')).toBe(true);
    expect(allIssueTypes.has('dirty_numeric_columns')).toBe(true);
    expect(allIssueTypes.has('date_columns')).toBe(true);
    expect(allIssueTypes.has('duplicate_keys')).toBe(true);

    const salesPlan = plan.tables.find((t) => t.sheetName === 'Sales_Detail')!;
    const salesCleaned = applyCleaningStepsToRows(rawTables[salesPlan.id], salesPlan.cleaningSteps, 'fact');
    expect(salesCleaned.removedSubtotalCount).toBe(2);
    const negRow = salesCleaned.rows.find((r) => r['Date'] === '2025-03-24');
    expect(negRow?.['Revenue']).toBe(-48500);

    const budgetPlan = plan.tables.find((t) => t.sheetName === 'Monthly_Budget_Wide')!;
    const budgetCleaned = applyCleaningStepsToRows(rawTables[budgetPlan.id], budgetPlan.cleaningSteps, 'fact');
    expect(budgetCleaned.rows.length).toBe(4 * 6);
    expect(budgetCleaned.columns.map((c) => c.name)).toContain('Period');
    expect(budgetCleaned.columns.map((c) => c.name)).toContain('Value');

    // Verify EUR / GBP / FY25 Q1 / M01 / Sub-total support
    const globalWs = XLSX.utils.aoa_to_sheet([
      ['Region', 'FY25 Q1', 'FY25 Q2', 'FY25 Q3', 'M01'],
      ['EMEA', '€1,200.50', '(£300.25)', '$500', '100'],
      ['Sub-total', '€1,200.50', '(£300.25)', '$500', '100'],
    ]);
    const globalWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(globalWb, globalWs, 'Global');
    const gBytes = new Uint8Array(XLSX.write(globalWb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    const gProf = profileUploadedFiles([{ name: 'global.xlsx', bytes: gBytes }]);
    const gTbl = gProf.plan.tables[0];
    expect(gTbl.issues.some((i) => i.type === 'wide_period_columns')).toBe(true);
    expect(gTbl.issues.some((i) => i.type === 'subtotal_rows')).toBe(true);
    const gCleaned = applyCleaningStepsToRows(gProf.rawTables[gTbl.id], gTbl.cleaningSteps, 'fact');
    expect(gCleaned.removedSubtotalCount).toBe(1);
    expect(gCleaned.rows.some((r) => r['Value'] === 1200.5)).toBe(true);
    expect(gCleaned.rows.some((r) => r['Value'] === -300.25)).toBe(true);
  });

  it('cleans subtotal rows, merged cells, dirty numbers, wide periods, and NEVER deduplicates Fact rows', () => {
    const bytes = createDemoWorkbookBuffer();
    const { plan, rawTables } = profileUploadedFiles([{ name: DEMO_FILE_NAME, bytes }]);

    // 1. Sales Fact table
    const salesPlan = plan.tables.find((t) => t.sheetName === '销售明细')!;
    const salesRaw = rawTables[salesPlan.id];
    const salesCleaned = applyCleaningStepsToRows(salesRaw, {
      ...salesPlan.cleaningSteps,
      // Even if user toggled enableDeduplicate true on a fact table, guard keeps fact rows intact
      enableDeduplicate: true,
    }, 'fact');

    expect(salesCleaned.removedSubtotalCount).toBe(2);
    expect(salesCleaned.deduplicatedCount).toBe(0);
    // 33 data rows (37 total - 3 offset - 1 header - 2 subtotals = 31)
    expect(salesCleaned.rows.length).toBe(31);
    // Vertical merge fill-down populated row 1 region with 华东大区
    expect(salesCleaned.rows[1]['大区']).toBe('华东大区');
    // Currency string cleaned to number
    expect(salesCleaned.rows[0]['销售额']).toBe(1280500);
    // Percent string cleaned to decimal ratio
    expect(salesCleaned.rows[0]['达成率']).toBeCloseTo(1.042, 4);
    // Dash cleaned to null
    const dashRow = salesCleaned.rows.find((r) => r['日期'] === '2025-03-24');
    expect(dashRow?.['达成率']).toBeNull();
    // Both 2025-01-15 华东大区 直营门店 rows retained
    const dupFactRows = salesCleaned.rows.filter(
      (r) => r['日期'] === '2025-01-15' && r['大区'] === '华东大区' && r['渠道'] === '直营门店',
    );
    expect(dupFactRows.length).toBe(2);

    // 2. Wide period budget table -> unpivoted
    const budgetPlan = plan.tables.find((t) => t.sheetName === '月度预算宽表')!;
    const budgetCleaned = applyCleaningStepsToRows(rawTables[budgetPlan.id], budgetPlan.cleaningSteps, 'fact');
    expect(budgetCleaned.rows.length).toBe(4 * 6);
    expect(budgetCleaned.columns.map((c) => c.name)).toContain('期间');
    expect(budgetCleaned.columns.map((c) => c.name)).toContain('数值');
    expect(typeof budgetCleaned.rows[0]['数值']).toBe('number');

    // 3. Product Dim table -> deduplicated
    const prodPlan = plan.tables.find((t) => t.sheetName === '产品主数据')!;
    const prodCleaned = applyCleaningStepsToRows(rawTables[prodPlan.id], prodPlan.cleaningSteps, 'dim');
    expect(prodCleaned.deduplicatedCount).toBe(1);
    expect(prodCleaned.rows.length).toBe(3);
  });

  it('generates Power Query M with Table.UnpivotOtherColumns, safe #table, and zero personal paths', () => {
    const bytes = createDemoWorkbookBuffer();
    const { plan } = profileUploadedFiles([{ name: DEMO_FILE_NAME, bytes }]);

    const budgetPlan = plan.tables.find((t) => t.sheetName === '月度预算宽表')!;
    const budgetM = buildCleanedLocalFileM(budgetPlan, budgetPlan.cleaningSteps);
    expect(budgetM).toContain('Table.UnpivotOtherColumns');
    expect(budgetM).toContain('DataFolder');
    expect(budgetM).not.toContain('"2025年1月", each let');
    expect(budgetM).not.toMatch(/,\s*\nin\b/);
    expect(budgetM).not.toMatch(/\/Users\/|[A-Za-z]:\\Users\\/i);

    const inlineM = buildInlineTableM(
      [
        { name: '日期', dataType: 'dateTime' },
        { name: '金额', dataType: 'double' },
      ],
      [{ 日期: '2025-01-01', 金额: 1234.5 }],
    );
    expect(inlineM).toMatch(/#table\(\s*\{"日期", "金额"\}/);
    expect(inlineM).toContain('Table.TransformColumnTypes');
    expect(inlineM).not.toContain('type table [');
  });

  it('handles minimal 3-column workbook without generating broken budget/margin recipes', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['日期', '产品', '销售额'],
      ['2025-01-01', 'A产品', 1000],
      ['2025-02-01', 'B产品', 2000],
      ['2025-03-01', 'A产品', 1500],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, '简单销售');
    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

    const { plan, rawTables } = profileUploadedFiles([{ name: 'minimal.xlsx', bytes }]);
    const tbl = plan.tables[0];
    const cleaned = applyCleaningStepsToRows(rawTables[tbl.id], tbl.cleaningSteps, 'fact');
    const cleanedMap: Record<string, CleanedTableData> = {
      [tbl.id]: {
        tableId: tbl.id,
        tableName: tbl.name,
        fileName: tbl.fileName,
        sheetName: tbl.sheetName,
        role: 'fact',
        columns: cleaned.columns,
        rows: cleaned.rows,
        beforePreview: cleaned.beforePreview,
        afterPreview: cleaned.afterPreview,
        originalRowCount: tbl.rowCount,
        cleanedRowCount: cleaned.rows.length,
        removedSubtotalCount: cleaned.removedSubtotalCount,
        deduplicatedCount: cleaned.deduplicatedCount,
      },
    };

    const bp = buildHeuristicBlueprint(plan, cleanedMap, {
      projectName: '极简销售',
      templateIds: ['executive_overview'],
      themeId: 'ocean_slate',
    });

    const recipes = bp.measures.map((m) => m.recipe);
    expect(recipes).toContain('sum');
    expect(recipes).not.toContain('gross_margin');
    expect(recipes).not.toContain('budget_locked');
    expect(bp.pages.length).toBe(1);
    expect(bp.model.tables.some((t) => t.name === 'Dim_Date')).toBe(true);
  });
});
