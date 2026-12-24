import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { createDemoWorkbookBuffer, DEMO_FILE_NAME } from '../src/engine/demoData';
import {
  profileUploadedFiles,
  applyCleaningStepsToRows,
  buildHeuristicBlueprint,
} from '../src/engine/profiler';
import { compileProjectBundle } from '../src/engine/compiler';
import { runStaticGates } from '../src/engine/gates';
import { BUILTIN_TEMPLATES } from '../src/engine/templates';
import { BUILTIN_THEMES } from '../src/engine/themes';
import { HTML_CONTENT_SECURE_GUID, type CleanedTableData } from '../src/types/blueprint';

function buildDemoCleaned() {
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
  return { plan, cleanedMap };
}

describe('PBIP deterministic compiler & G1 static gates', () => {
  it('compiles all 6 built-in templates across themes in both data modes with 0 G1 errors/warnings', async () => {
    const { plan, cleanedMap } = buildDemoCleaned();

    for (const mode of ['local_folder', 'inline_embedded'] as const) {
      const bp = buildHeuristicBlueprint(plan, cleanedMap, {
        projectName: `Demo_${mode}`,
        templateIds: BUILTIN_TEMPLATES.map((t) => t.id),
        themeId: mode === 'local_folder' ? 'ocean_slate' : 'emerald_ledger',
        dataMode: mode,
        culture: 'zh-CN',
      });
      const result = await compileProjectBundle(bp, cleanedMap);

      expect(result.gateReport.errorCount).toBe(0);
      expect(result.gateReport.warningCount).toBe(0);
      expect(result.gateReport.status).toBe('PASS');
      expect(result.gateReport.deliveryLabel).toContain('结构校验通过');

      const dbTmdl = result.files.get(`Demo_${mode}.SemanticModel/definition/database.tmdl`) as string;
      expect(dbTmdl).toContain('compatibilityLevel: 1601');

      const modelTmdl = result.files.get(`Demo_${mode}.SemanticModel/definition/model.tmdl`) as string;
      expect(modelTmdl).toContain('sourceQueryCulture: zh-CN');
      expect(modelTmdl).toMatch(/^ref cultureInfo zh-CN$/m);
      expect(modelTmdl).toMatch(/^ref table /m);
      expect(result.files.has(`Demo_${mode}.SemanticModel/definition/cultures/zh-CN.tmdl`)).toBe(true);

      const measuresTmdl = result.files.get(`Demo_${mode}.SemanticModel/definition/tables/_Measures.tmdl`) as string;
      expect(measuresTmdl).toContain('sourceColumn: [Dummy]');
      expect(measuresTmdl).not.toContain('#C10016');

      if (mode === 'inline_embedded') {
        expect(measuresTmdl).not.toContain('type table [');
      }

      // Check ZIP round-trip
      const zip = await JSZip.loadAsync(result.zipBytes);
      expect(zip.file(`Demo_${mode}.pbip`)).not.toBeNull();
      expect(zip.file(`Demo_${mode}.Report/definition/report.json`)).not.toBeNull();
    }
  });

  it('registers certified HTML Content Secure and auto-appends HiddenInViewMode export page for china_multiview', async () => {
    const { plan, cleanedMap } = buildDemoCleaned();
    const bp = buildHeuristicBlueprint(plan, cleanedMap, {
      projectName: 'MultiViewTest',
      templateIds: ['china_multiview'],
      themeId: 'tech_indigo',
      dataMode: 'inline_embedded',
      culture: 'zh-CN',
    });

    // Hide right interactive slot -> html_detail widens to 1552 cleanly
    const page0 = bp.pages[0];
    if (page0.slots.html_interactive) {
      page0.slots.html_interactive.visible = false;
    }

    const result = await compileProjectBundle(bp, cleanedMap);
    expect(result.gateReport.errorCount).toBe(0);
    expect(result.stats.requiresOnlineHtmlVisual).toBe(true);

    const reportJson = JSON.parse(
      result.files.get('MultiViewTest.Report/definition/report.json') as string,
    );
    expect(reportJson.publicCustomVisuals).toContain(HTML_CONTENT_SECURE_GUID);

    // At least 2 pages (main china_multiview + auto hidden export page)
    const pagesMeta = JSON.parse(
      result.files.get('MultiViewTest.Report/definition/pages/pages.json') as string,
    );
    expect(pagesMeta.pageOrder.length).toBeGreaterThanOrEqual(2);

    const hiddenPageId = pagesMeta.pageOrder[pagesMeta.pageOrder.length - 1];
    const hiddenPageJson = JSON.parse(
      result.files.get(`MultiViewTest.Report/definition/pages/${hiddenPageId}/page.json`) as string,
    );
    expect(hiddenPageJson.visibility).toBe('HiddenInViewMode');

    // Check html_detail widened to 1552
    const mainPageId = pagesMeta.pageOrder[0];
    const detailVisualEntry = [...result.files.entries()].find(
      ([k, v]) =>
        k.startsWith(`MultiViewTest.Report/definition/pages/${mainPageId}/visuals/`) &&
        typeof v === 'string' &&
        v.includes(HTML_CONTENT_SECURE_GUID) &&
        v.includes('"height": 364'),
    );
    expect(detailVisualEntry).toBeDefined();
    const detailJson = JSON.parse(detailVisualEntry![1] as string);
    expect(detailJson.position.width).toBe(1552);
  });

  it('compiles en-US default culture with paired en-US.tmdl and rejects missing culture file', async () => {
    const { plan, cleanedMap } = buildDemoCleaned();
    const bp = buildHeuristicBlueprint(plan, cleanedMap, {
      projectName: 'GlobalEnDemo',
      templateIds: ['executive_overview'],
      themeId: 'ocean_slate',
      dataMode: 'inline_embedded',
    });
    const result = await compileProjectBundle(bp, cleanedMap);
    expect(result.gateReport.status).toBe('PASS');
    expect(result.gateReport.errorCount).toBe(0);
    expect(result.gateReport.deliveryLabel).toContain('Static structure passed');

    const modelTmdl = result.files.get('GlobalEnDemo.SemanticModel/definition/model.tmdl') as string;
    expect(modelTmdl).toContain('sourceQueryCulture: en-US');
    expect(modelTmdl).toMatch(/^ref cultureInfo en-US$/m);
    expect(result.files.has('GlobalEnDemo.SemanticModel/definition/cultures/en-US.tmdl')).toBe(true);

    // Negative check: remove paired culture file -> G-TMDL-01 FAIL
    const broken = new Map(result.files);
    broken.delete('GlobalEnDemo.SemanticModel/definition/cultures/en-US.tmdl');
    const badGate = runStaticGates(broken);
    expect(badGate.status).toBe('FAIL');
    expect(badGate.findings.some((f) => f.ruleId === 'G-TMDL-01')).toBe(true);
  });

  it('catches injected defects in G1 static gates', () => {
    const badFiles = new Map<string, string>();
    badFiles.set('Bad.SemanticModel/definition/model.tmdl', 'model Model\n\tref table Sales\n\tref cultureInfo zh-CN\n');
    badFiles.set(
      'Bad.SemanticModel/definition/tables/_Measures.tmdl',
      'table _Measures\n\tcolumn Dummy\n\t\tdataType: int64\n\tmeasure Ratio = SUM(A[x]) / SUM(A[y])\n\t\tformatString: 0.0%\n\tmeasure BadPath = "C:\\Users\\alice\\secret.xlsx"\n\t\tformatString: @\n\tmeasure BadHtml = "<script>alert(1)</script>"\n\t\tformatString: @\n',
    );
    badFiles.set(
      'Bad.Report/definition/pages/p1/page.json',
      JSON.stringify({ name: 'p1', width: 1600, height: 900 }),
    );
    badFiles.set(
      'Bad.Report/definition/pages/p1/visuals/v1/visual.json',
      JSON.stringify({ name: 'v1', position: { x: 24, y: 24, width: 500, height: 300 }, visual: { visualType: 'card' } }),
    );
    badFiles.set(
      'Bad.Report/definition/pages/p1/visuals/v2/visual.json',
      JSON.stringify({ name: 'v2', position: { x: 100, y: 100, width: 500, height: 300 }, visual: { visualType: 'card' } }),
    );

    const report = runStaticGates(badFiles);
    expect(report.status).toBe('FAIL');
    const ruleIds = new Set(report.findings.map((f) => f.ruleId));
    expect(ruleIds.has('G-TMDL-01')).toBe(true); // indented ref / missing culture
    expect(ruleIds.has('G-TMDL-02')).toBe(true); // missing sourceColumn
    expect(ruleIds.has('G-DAX-01')).toBe(true); // raw / division
    expect(ruleIds.has('G-SEC-01')).toBe(true); // personal path
    expect(ruleIds.has('G-HTML-02')).toBe(true); // <script>
    expect(ruleIds.has('G-GEO-01')).toBe(true); // overlapping visuals
  });

  it('produces 6 distinct de-branded commercial themes', () => {
    expect(BUILTIN_THEMES.length).toBe(6);
    const ids = new Set(BUILTIN_THEMES.map((t) => t.id));
    expect(ids.size).toBe(6);
    for (const t of BUILTIN_THEMES) {
      expect(t.primary.toUpperCase()).not.toBe('#C10016');
      expect(t.dataColors.length).toBeGreaterThanOrEqual(6);
    }
  });
});
