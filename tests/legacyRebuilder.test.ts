import { describe, expect, it } from 'vitest';
import { compileProjectBundle } from '../src/engine/compiler';
import { createDemoWorkbookBuffer, DEMO_FILE_NAME } from '../src/engine/demoData';
import { exportDissectReportHtml } from '../src/engine/dissectHtmlExporter';
import { dissectPbipFiles } from '../src/engine/dissector';
import {
  buildLegacyRebuildPlan,
  compileLegacyRebuildBundle,
  diffDissectReports,
} from '../src/engine/legacyRebuilder';
import {
  applyCleaningStepsToRows,
  buildHeuristicBlueprint,
  profileUploadedFiles,
} from '../src/engine/profiler';
import type { CleanedTableData } from '../src/types/blueprint';
import type { DissectReport } from '../src/types/dissector';
import type { PreservedSemanticFile } from '../src/types/workspace';

async function compileDemoPbip() {
  const bytes = createDemoWorkbookBuffer();
  const { plan, rawTables } = profileUploadedFiles([{ name: DEMO_FILE_NAME, bytes }]);
  const cleanedMap: Record<string, CleanedTableData> = {};
  for (const tbl of plan.tables) {
    const cleaned = applyCleaningStepsToRows(rawTables[tbl.id], tbl.cleaningSteps, tbl.roleHint);
    cleanedMap[tbl.id] = {
      tableId: tbl.id,
      tableName: tbl.name,
      fileName: tbl.fileName,
      sheetName: tbl.sheetName,
      role: tbl.roleHint,
      columns: cleaned.columns,
      rows: cleaned.rows,
      beforePreview: cleaned.beforePreview,
      afterPreview: cleaned.afterPreview,
      originalRowCount: tbl.rowCount,
      cleanedRowCount: cleaned.rows.length,
      removedSubtotalCount: cleaned.removedSubtotalCount,
      deduplicatedCount: cleaned.deduplicatedCount,
    };
  }
  const bp = buildHeuristicBlueprint(plan, cleanedMap, {
    projectName: 'LegacySource',
    templateIds: ['executive_overview'],
    themeId: 'ocean_slate',
    dataMode: 'inline_embedded',
    culture: 'en-US',
  });
  return compileProjectBundle(bp, cleanedMap);
}

describe('legacyRebuilder, diffDissectReports & dissectHtmlExporter', () => {
  it('rebuilds a PBIP project preserving original .SemanticModel/ verbatim under new project name and passes G1 gates', async () => {
    const compiled = await compileDemoPbip();
    const dissected = dissectPbipFiles('LegacySource', compiled.files);

    const preservedSemanticFiles: PreservedSemanticFile[] = [];
    for (const [path, content] of compiled.files.entries()) {
      if (typeof content === 'string' && path.includes('.SemanticModel/')) {
        preservedSemanticFiles.push({ path, content });
      }
    }
    // Also inject a decoy legacy .Report/ entry to ensure compileLegacyRebuildBundle never leaks old report files
    preservedSemanticFiles.push({
      path: 'LegacySource.Report/definition/old_leaked_file.json',
      content: '{"shouldNotExist":true}',
    });

    const plan = buildLegacyRebuildPlan(dissected, {
      projectName: 'ModernizedExec',
      templateIds: ['executive_overview', 'variance_diagnosis'],
      themeId: 'emerald_ledger',
      locale: 'en',
    });

    expect(plan.canCompileFullModel).toBe(true);
    expect(plan.modelStrategy).toBe('preserve_pbip');
    expect(plan.beforeAfter.newPageCount).toBe(2);
    expect(plan.beforeAfter.preservedMeasureCount).toBe(dissected.stats.measureCount);
    expect(plan.beforeAfter.slotMappings.some((m) => m.bindingKind === 'measure')).toBe(true);

    const rebuilt = await compileLegacyRebuildBundle(plan, { preservedSemanticFiles });
    expect(rebuilt.gateReport.status).toBe('PASS');
    expect(rebuilt.gateReport.errorCount).toBe(0);

    const keys = [...rebuilt.files.keys()];
    expect(keys.some((k) => k === 'ModernizedExec.pbip')).toBe(true);
    expect(keys.some((k) => k === 'ModernizedExec.SemanticModel/definition/model.tmdl')).toBe(true);
    expect(keys.some((k) => k === 'ModernizedExec.SemanticModel/definition/tables/_Measures.tmdl')).toBe(true);
    expect(keys.some((k) => k.includes('BIBlocks_emerald_ledger.json'))).toBe(true);
    expect(keys.some((k) => k.startsWith('LegacySource.'))).toBe(false);
    expect(keys.some((k) => k.includes('old_leaked_file.json'))).toBe(false);

    // Original _Measures.tmdl content preserved verbatim
    expect(rebuilt.files.get('ModernizedExec.SemanticModel/definition/tables/_Measures.tmdl')).toBe(
      compiled.files.get('LegacySource.SemanticModel/definition/tables/_Measures.tmdl'),
    );
  });

  it('synthesizes valid TMDL from a full_schema .pbit DissectReport and passes G1 gates', async () => {
    const pbitReport: DissectReport = {
      sourceName: 'Quarterly_Finance.pbit',
      sourceFormat: 'pbit',
      modelAvailability: 'full_schema',
      pages: [
        {
          id: 'p1',
          displayName: 'Old P&L',
          width: 1280,
          height: 720,
          hidden: false,
          visuals: [
            {
              id: 'v1',
              visualType: 'card',
              title: 'Revenue',
              x: 0,
              y: 0,
              width: 300,
              height: 150,
              bindings: [{ role: 'Values', table: 'FactSales', measure: 'Total Revenue', queryRef: 'FactSales.Total Revenue', resolutionStatus: 'resolved' }],
              filters: [],
              isCustomHtml: false,
              isCertifiedHtml: false,
            },
          ],
          filters: [],
        },
      ],
      tables: [
        {
          name: 'FactSales',
          role: 'fact',
          columns: [
            { name: 'OrderDate', dataType: 'dateTime' },
            { name: 'Region', dataType: 'string' },
            { name: 'Revenue', dataType: 'double' },
            { name: 'Cost', dataType: 'double' },
          ],
          sourceKind: 'inline_m',
        },
        {
          name: 'DimDate',
          role: 'dim',
          columns: [
            { name: 'Date', dataType: 'dateTime' },
            { name: 'YearMonth', dataType: 'string' },
          ],
          sourceKind: 'inline_m',
        },
      ],
      relationships: [
        {
          name: 'Rel_Sales_Date',
          fromTable: 'FactSales',
          fromColumn: 'OrderDate',
          toTable: 'DimDate',
          toColumn: 'Date',
          crossFilteringBehavior: 'oneDirection',
          isActive: true,
        },
      ],
      measures: [
        {
          table: 'FactSales',
          name: 'Total Revenue',
          expression: 'SUM(FactSales[Revenue])',
          formatString: '#,0',
          displayFolder: '01_Core',
        },
        {
          table: 'FactSales',
          name: 'Gross Margin %',
          expression: 'VAR vRev = [Total Revenue]\nVAR vCost = SUM(FactSales[Cost])\nRETURN DIVIDE(vRev - vCost, vRev, 0)',
          formatString: '0.0%',
          displayFolder: '02_Profitability',
          description: 'Safe margin ratio',
        },
      ],
      customVisuals: [],
      referencedFields: [
        { table: 'FactSales', field: 'Total Revenue', visualCount: 3 },
        { table: 'FactSales', field: 'Region', visualCount: 2 },
        { table: 'DimDate', field: 'YearMonth', visualCount: 2 },
      ],
      stats: {
        pageCount: 1,
        visualCount: 1,
        tableCount: 2,
        measureCount: 2,
        relationshipCount: 1,
      },
    };

    const plan = buildLegacyRebuildPlan(pbitReport, {
      projectName: 'Quarterly_Modern',
      templateIds: ['executive_overview'],
      themeId: 'tech_indigo',
      locale: 'en',
    });

    expect(plan.canCompileFullModel).toBe(true);
    expect(plan.modelStrategy).toBe('synthesize_tmdl');

    const rebuilt = await compileLegacyRebuildBundle(plan);
    expect(rebuilt.gateReport.status).toBe('PASS');
    expect(rebuilt.gateReport.errorCount).toBe(0);
    expect(rebuilt.files.has('Quarterly_Modern.SemanticModel/definition/model.tmdl')).toBe(true);
    expect(rebuilt.files.has('Quarterly_Modern.SemanticModel/definition/cultures/en-US.tmdl')).toBe(true);
    expect(rebuilt.files.has('Quarterly_Modern.SemanticModel/definition/tables/FactSales.tmdl')).toBe(true);
    expect(rebuilt.files.has('Quarterly_Modern.SemanticModel/definition/relationships.tmdl')).toBe(true);

    const factTmdl = String(rebuilt.files.get('Quarterly_Modern.SemanticModel/definition/tables/FactSales.tmdl'));
    expect(factTmdl).toContain("measure 'Total Revenue' = SUM(FactSales[Revenue])");
    expect(factTmdl).toContain("measure 'Gross Margin %' = ```");
  });

  it('blocks full model compilation for layout_only_binary_pbix with actionable error', async () => {
    const pbixReport: DissectReport = {
      sourceName: 'Legacy_Binary.pbix',
      sourceFormat: 'pbix',
      modelAvailability: 'layout_only_binary_pbix',
      pages: [],
      tables: [],
      relationships: [],
      measures: [],
      customVisuals: [],
      referencedFields: [{ table: 'Sales', field: 'Region', visualCount: 2 }],
      stats: { pageCount: 0, visualCount: 0, tableCount: 0, measureCount: 0, relationshipCount: 0 },
    };

    const plan = buildLegacyRebuildPlan(pbixReport, {
      templateIds: ['executive_overview'],
      themeId: 'ocean_slate',
      locale: 'en',
    });

    expect(plan.canCompileFullModel).toBe(false);
    expect(plan.modelStrategy).toBe('layout_only_blocked');
    expect(plan.limitationReason).toContain('.pbit');

    await expect(compileLegacyRebuildBundle(plan)).rejects.toThrow(/\.pbit/i);
  });

  it('diffDissectReports detects added, removed, changed measures, tables, relationships, pages, and deltas', () => {
    const base: DissectReport = {
      sourceName: 'v1.pbit',
      sourceFormat: 'pbit',
      modelAvailability: 'full_schema',
      pages: [
        { id: 'p1', displayName: 'Overview', width: 1280, height: 720, hidden: false, visuals: [], filters: [] },
        { id: 'p2', displayName: 'Legacy Tab', width: 1280, height: 720, hidden: false, visuals: [], filters: [] },
      ],
      tables: [
        { name: 'FactSales', role: 'fact', columns: [], sourceKind: 'inline_m' },
        { name: 'DimOld', role: 'dim', columns: [], sourceKind: 'inline_m' },
      ],
      relationships: [
        {
          name: 'R1',
          fromTable: 'FactSales',
          fromColumn: 'OldId',
          toTable: 'DimOld',
          toColumn: 'Id',
          crossFilteringBehavior: 'oneDirection',
          isActive: true,
        },
      ],
      measures: [
        { table: '_Measures', name: 'Revenue', expression: 'SUM(FactSales[Amt])' },
        { table: '_Measures', name: 'OldMetric', expression: 'COUNTROWS(FactSales)' },
      ],
      customVisuals: [],
      referencedFields: [],
      stats: { pageCount: 2, visualCount: 8, tableCount: 2, measureCount: 2, relationshipCount: 1 },
    };

    const target: DissectReport = {
      sourceName: 'v2.pbit',
      sourceFormat: 'pbit',
      modelAvailability: 'full_schema',
      pages: [
        { id: 'p1', displayName: 'Overview', width: 1600, height: 900, hidden: false, visuals: [], filters: [] },
        { id: 'p3', displayName: 'Variance', width: 1600, height: 900, hidden: false, visuals: [], filters: [] },
      ],
      tables: [
        { name: 'FactSales', role: 'fact', columns: [], sourceKind: 'inline_m' },
        { name: 'DimDate', role: 'dim', columns: [], sourceKind: 'inline_m' },
      ],
      relationships: [
        {
          name: 'R2',
          fromTable: 'FactSales',
          fromColumn: 'OrderDate',
          toTable: 'DimDate',
          toColumn: 'Date',
          crossFilteringBehavior: 'oneDirection',
          isActive: true,
        },
      ],
      measures: [
        { table: '_Measures', name: 'Revenue', expression: 'SUMX(FactSales, FactSales[Amt])' },
        { table: '_Measures', name: 'Margin %', expression: 'DIVIDE([Profit], [Revenue], 0)' },
      ],
      customVisuals: [],
      referencedFields: [],
      stats: { pageCount: 2, visualCount: 11, tableCount: 2, measureCount: 2, relationshipCount: 1 },
    };

    const diff = diffDissectReports(base, target);
    expect(diff.visualDelta).toBe(3);
    expect(diff.pageDelta).toBe(0);
    expect(diff.measuresAdded.map((m) => m.name)).toEqual(['Margin %']);
    expect(diff.measuresRemoved.map((m) => m.name)).toEqual(['OldMetric']);
    expect(diff.measuresChanged.map((m) => m.name)).toEqual(['Revenue']);
    expect(diff.tablesAdded).toEqual(['DimDate']);
    expect(diff.tablesRemoved).toEqual(['DimOld']);
    expect(diff.relationshipsAdded).toEqual(['FactSales.OrderDate->DimDate.Date']);
    expect(diff.relationshipsRemoved).toEqual(['FactSales.OldId->DimOld.Id']);
    expect(diff.pagesAdded).toEqual(['Variance']);
    expect(diff.pagesRemoved).toEqual(['Legacy Tab']);
  });

  it('exportDissectReportHtml renders EN & ZH, escapes XSS payloads, and honors showAttribution toggle', () => {
    const xssPayload = '<script>alert(1)</script>';
    const report: DissectReport = {
      sourceName: `Sales ${xssPayload}`,
      sourceFormat: 'pbip',
      modelAvailability: 'pbip_tmdl',
      pages: [
        {
          id: 'p1',
          displayName: `Summary ${xssPayload}`,
          width: 1600,
          height: 900,
          hidden: false,
          visuals: [],
          filters: [],
        },
      ],
      tables: [{ name: `Fact_${xssPayload}`, role: 'fact', columns: [{ name: 'Col1', dataType: 'string' }], sourceKind: 'inline_m' }],
      relationships: [],
      measures: [
        {
          table: '_Measures',
          name: `Metric ${xssPayload}`,
          expression: `SUM(T[X]) -- ${xssPayload}`,
          displayFolder: '01_Core',
        },
      ],
      customVisuals: [],
      referencedFields: [],
      stats: { pageCount: 1, visualCount: 0, tableCount: 1, measureCount: 1, relationshipCount: 0 },
    };

    const htmlEnWithAttr = exportDissectReportHtml(report, { locale: 'en', showAttribution: true });
    expect(htmlEnWithAttr).toContain('<!DOCTYPE html>');
    expect(htmlEnWithAttr).toContain('Searchable DAX Dictionary');
    expect(htmlEnWithAttr).not.toContain(xssPayload);
    expect(htmlEnWithAttr).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(htmlEnWithAttr).toContain('Generated by BI Blocks');

    const htmlZhNoAttr = exportDissectReportHtml(report, { locale: 'zh', showAttribution: false });
    expect(htmlZhNoAttr).toContain('可检索 DAX 指标字典');
    expect(htmlZhNoAttr).not.toContain(xssPayload);
    expect(htmlZhNoAttr).not.toContain('Generated by BI Blocks');
  });
});
