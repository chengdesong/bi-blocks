import { describe, it, expect } from 'vitest';
import { createDemoWorkbookBuffer, DEMO_FILE_NAME } from '../src/engine/demoData';
import { profileUploadedFiles, applyCleaningStepsToRows, buildHeuristicBlueprint } from '../src/engine/profiler';
import {
  buildAiEditPrompt,
  buildAiPlanPrompt,
  validateAndApplyBlueprintPatch,
} from '../src/services/aiClient';
import { useStudioStore } from '../src/store/useStudioStore';
import type { CleanedTableData } from '../src/types/blueprint';

describe('BYOK AI privacy guard, patch validator, and store undo/redo', () => {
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
      projectName: 'AiTest',
      templateIds: ['executive_overview'],
      themeId: 'ocean_slate',
    });
    return { plan, bp };
  }

  it('never leaks raw business cell values into AI prompts', () => {
    const { plan, bp } = setup();
    const planPrompt = buildAiPlanPrompt(plan, '做一套财务月报');
    const editPrompt = buildAiEditPrompt(bp, plan, '把主题改成财报墨绿');

    // Schema metadata included
    expect(planPrompt).toContain('Fact_销售明细');
    expect(planPrompt).toContain('销售额');

    // Specific business cell values / numeric amounts MUST NOT appear
    expect(planPrompt).not.toContain('1280500');
    expect(planPrompt).not.toContain('¥1,280,500');
    expect(editPrompt).not.toContain('1280500');
    expect(editPrompt).not.toContain('陈明');
  });

  it('accepts valid patch operations and rejects unsafe/unknown operations', () => {
    const { bp } = setup();

    const good = validateAndApplyBlueprintPatch(bp, [
      { op: 'set_theme', themeId: 'emerald_ledger' },
      { op: 'rename_page', pageIndex: 0, displayName: '经营总览页' },
      { op: 'update_slot', pageIndex: 0, slotKey: 'kpi_1', changes: { title: '核心营收' } },
      { op: 'toggle_slot', pageIndex: 0, slotKey: 'slicer_3', visible: false },
    ]);
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.next.themeId).toBe('emerald_ledger');
      expect(good.next.pages[0].displayName).toBe('经营总览页');
      expect(good.next.pages[0].slots.kpi_1.title).toBe('核心营收');
      expect(good.next.pages[0].slots.slicer_3.visible).toBe(false);
    }

    const bad = validateAndApplyBlueprintPatch(bp, [
      { op: 'set_theme', themeId: 'non_existent_theme' },
      { op: 'add_page', templateId: 'fake_template', displayName: '非法页' },
      { op: 'update_slot', pageIndex: 0, slotKey: 'kpi_1', changes: { title: '<script>alert(1)</script>' } },
    ]);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('supports undo and redo on blueprint edits in Zustand store', () => {
    const store = useStudioStore.getState();
    store.loadDemoProject();
    const initialTheme = useStudioStore.getState().blueprint!.themeId;

    useStudioStore.getState().setThemeId('warm_amber');
    expect(useStudioStore.getState().blueprint!.themeId).toBe('warm_amber');

    useStudioStore.getState().undo();
    expect(useStudioStore.getState().blueprint!.themeId).toBe(initialTheme);

    useStudioStore.getState().redo();
    expect(useStudioStore.getState().blueprint!.themeId).toBe('warm_amber');
  });
});
