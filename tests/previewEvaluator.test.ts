import { describe, it, expect } from 'vitest';
import { createDemoWorkbookBuffer, DEMO_FILE_NAME } from '../src/engine/demoData';
import { profileUploadedFiles, applyCleaningStepsToRows, buildHeuristicBlueprint } from '../src/engine/profiler';
import { evaluateMeasure, evaluateSlotData } from '../src/engine/previewEvaluator';
import { resolveTemplate } from '../src/engine/templates';
import type { CleanedTableData, MeasureSpec } from '../src/types/blueprint';

describe('previewEvaluator (real-data offline aggregation + slicer filtering)', () => {
  function setup() {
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
      projectName: 'PreviewDemo',
      templateIds: ['executive_overview', 'china_multiview'],
      culture: 'zh-CN',
    });
    return { bp, cleanedMap };
  }

  it('evaluates actual, budget, variance, gross margin, and responds dynamically to slicer filters', () => {
    const { bp, cleanedMap } = setup();
    const actualM = bp.measures.find((m) => m.name === '实际金额')!;
    const budgetM = bp.measures.find((m) => m.name === '预算金额')!;
    const revM = bp.measures.find((m) => m.name === '总销售额')!;
    const costM = bp.measures.find((m) => m.name === '总成本金额')!;
    const gpM = bp.measures.find((m) => m.name === '毛利额')!;
    const marginM = bp.measures.find((m) => m.name === '毛利率')!;
    const achM = bp.measures.find((m) => m.name === '预算达成率')!;

    const totalActual = evaluateMeasure(actualM, bp.measures, cleanedMap, {});
    const totalBudget = evaluateMeasure(budgetM, bp.measures, cleanedMap, {});
    const totalRev = evaluateMeasure(revM, bp.measures, cleanedMap, {});
    const totalCost = evaluateMeasure(costM, bp.measures, cleanedMap, {});
    const totalGp = evaluateMeasure(gpM, bp.measures, cleanedMap, {});
    const totalMargin = evaluateMeasure(marginM, bp.measures, cleanedMap, {});
    const totalAch = evaluateMeasure(achM, bp.measures, cleanedMap, {});

    expect(totalActual.raw).toBeGreaterThan(0);
    expect(totalBudget.raw).toBeGreaterThan(0);
    expect(gpM.recipe).toBe('gross_profit');
    expect(totalGp.unsupportedRawDax).toBeFalsy();
    expect(totalGp.raw).toBe(totalRev.raw! - totalCost.raw!);
    expect(totalGp.raw).toBe(13823100);
    expect(totalGp.formatted).toBe('13,823,100');
    expect(totalMargin.raw).toBeGreaterThan(0.3);
    expect(totalMargin.raw).toBeLessThan(0.5);
    expect(totalAch.raw).toBeGreaterThan(0.5);

    // Filter to 华东大区 -> actual and gross profit strictly smaller than total
    const eastActual = evaluateMeasure(actualM, bp.measures, cleanedMap, { 'Fact_销售明细.大区': ['华东大区'] });
    const eastGp = evaluateMeasure(gpM, bp.measures, cleanedMap, { 'Fact_销售明细.大区': ['华东大区'] });
    expect(eastActual.raw).toBeGreaterThan(0);
    expect(eastActual.raw!).toBeLessThan(totalActual.raw!);
    expect(eastGp.raw).toBeGreaterThan(0);
    expect(eastGp.raw!).toBeLessThan(totalGp.raw!);

    // Evaluate chart slot
    const page = bp.pages[0];
    const tpl = resolveTemplate(page.templateId);
    const chartData = evaluateSlotData(tpl.slots.dim_chart, page.slots.dim_chart, bp, cleanedMap, {});
    expect(chartData.kind).toBe('chart');
    expect(chartData.categories!.length).toBeGreaterThanOrEqual(3);
    expect(chartData.series![0].data.length).toBe(chartData.categories!.length);
  });

  it('returns honest unsupportedRawDax flag for custom raw_dax measures', () => {
    const { bp, cleanedMap } = setup();
    const rawM: MeasureSpec = {
      id: 'm_raw',
      name: '复杂自定义指标',
      recipe: 'raw_dax',
      group: 'custom',
      args: { expression: 'CALCULATE(SUM(X[Y]), KEEPFILTERS(Z))' },
      enabled: true,
    };
    const res = evaluateMeasure(rawM, [...bp.measures, rawM], cleanedMap, {});
    expect(res.unsupportedRawDax).toBe(true);
    expect(res.raw).toBeNull();
    expect(res.formatted).toContain('Power BI');
  });
});
