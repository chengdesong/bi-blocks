import { describe, expect, it } from 'vitest';
import { createDemoWorkbookBuffer, DEMO_FILE_NAME } from '../src/engine/demoData';
import {
  buildOfflinePatchProposal,
  getOfflineCopilotActions,
} from '../src/engine/offlineCopilot';
import {
  applyCleaningStepsToRows,
  buildHeuristicBlueprint,
  profileUploadedFiles,
} from '../src/engine/profiler';
import { validateAndApplyBlueprintPatch } from '../src/services/aiClient';
import type { CleanedTableData, ReportBlueprint } from '../src/types/blueprint';

function buildDemoBlueprint(): ReportBlueprint {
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
  return buildHeuristicBlueprint(plan, cleanedMap, {
    projectName: 'CopilotDemo',
    templateIds: ['executive_overview'],
    themeId: 'ocean_slate',
    dataMode: 'inline_embedded',
    culture: 'en-US',
  });
}

describe('offlineCopilot deterministic quick actions', () => {
  it('returns localized actions for both en and zh locales and empty list when blueprint is null', () => {
    expect(getOfflineCopilotActions(null, 'en')).toEqual([]);

    const bp = buildDemoBlueprint();
    const enActions = getOfflineCopilotActions(bp, 'en');
    const zhActions = getOfflineCopilotActions(bp, 'zh');

    expect(enActions.length).toBeGreaterThanOrEqual(8);
    expect(zhActions.length).toBe(enActions.length);
    expect(enActions.some((a) => a.category === 'theme')).toBe(true);
    expect(enActions.some((a) => a.category === 'page')).toBe(true);
    expect(enActions.some((a) => a.category === 'measure')).toBe(true);
    expect(zhActions.some((a) => a.label.includes('切换主题'))).toBe(true);
    expect(enActions.some((a) => a.label.includes('Theme:'))).toBe(true);
  });

  it('builds valid proposals that apply cleanly via validateAndApplyBlueprintPatch', () => {
    const bp = buildDemoBlueprint();

    // 1. Theme switch
    const themeProp = buildOfflinePatchProposal('theme:emerald_ledger', bp, { locale: 'en' });
    expect(themeProp).not.toBeNull();
    const themeRes = validateAndApplyBlueprintPatch(bp, themeProp!.operations, [], 'en');
    expect(themeRes.ok).toBe(true);
    if (themeRes.ok) {
      expect(themeRes.next.themeId).toBe('emerald_ledger');
    }

    // 2. Add page
    const addPageProp = buildOfflinePatchProposal('add_page:variance_diagnosis', bp, { locale: 'en' });
    expect(addPageProp).not.toBeNull();
    const addPageRes = validateAndApplyBlueprintPatch(bp, addPageProp!.operations, [], 'en');
    expect(addPageRes.ok).toBe(true);
    if (addPageRes.ok) {
      expect(addPageRes.next.pages.length).toBe(bp.pages.length + 1);
      expect(addPageRes.next.pages[addPageRes.next.pages.length - 1].templateId).toBe('variance_diagnosis');
    }

    // 3. Rename active page
    const renameProp = buildOfflinePatchProposal('rename_page:summary', bp, {
      selectedPageIndex: 0,
      locale: 'zh',
    });
    expect(renameProp).not.toBeNull();
    const renameRes = validateAndApplyBlueprintPatch(bp, renameProp!.operations, [], 'zh');
    expect(renameRes.ok).toBe(true);
    if (renameRes.ok) {
      expect(renameRes.next.pages[0].displayName).toBe('经营核心摘要');
    }

    // 4. Add DAX recipe measure & toggle slicers visibility
    const yoyProp = buildOfflinePatchProposal('add_measure:yoy_pct', bp, { locale: 'en' });
    expect(yoyProp).not.toBeNull();
    const yoyRes = validateAndApplyBlueprintPatch(bp, yoyProp!.operations, [], 'en');
    expect(yoyRes.ok).toBe(true);
    if (yoyRes.ok) {
      expect(yoyRes.next.measures.length).toBe(bp.measures.length + 1);
    }

    const visProp = buildOfflinePatchProposal('visibility:toggle_slicers', bp, {
      selectedPageIndex: 0,
      locale: 'en',
    });
    expect(visProp).not.toBeNull();
    const visRes = validateAndApplyBlueprintPatch(bp, visProp!.operations, [], 'en');
    expect(visRes.ok).toBe(true);
  });
});
