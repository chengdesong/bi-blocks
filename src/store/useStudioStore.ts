import { create } from 'zustand';
import type { AiConfig, BlueprintPatchOp } from '../types/ai';
import type {
  CleanedTableData,
  CleaningPlan,
  DataExportMode,
  RawSheetData,
  ReportBlueprint,
  SemanticRole,
  SlotConfig,
  TemplateManifest,
} from '../types/blueprint';
import type { DissectReport } from '../types/dissector';
import { createDemoRawSheets, DEMO_PROJECT_NAME } from '../engine/demoData';
import type { ActiveFilters } from '../engine/previewEvaluator';
import { applyCleaningStepsToRows, buildHeuristicBlueprint, profileRawSheets, profileUploadedFiles } from '../engine/profiler';
import { resolveTemplate } from '../engine/templates';
import { validateAndApplyBlueprintPatch } from '../services/aiClient';
import { loadAiConfig, loadUserTemplates, saveAiConfig, saveUserTemplates } from '../services/platform';

export type StudioTab = 'wizard' | 'canvas' | 'dissector' | 'templates';

interface StudioState {
  activeTab: StudioTab;
  wizardStep: 1 | 2 | 3 | 4 | 5;
  projectName: string;
  selectedThemeId: string;
  selectedTemplateIds: string[];
  dataMode: DataExportMode;
  extractConformedDims: boolean;

  // Data state
  cleaningPlan: CleaningPlan | null;
  rawTables: Record<string, RawSheetData>;
  cleanedTables: Record<string, CleanedTableData>;
  activeTableId: string | null;

  // Blueprint & Undo/Redo
  blueprint: ReportBlueprint | null;
  undoStack: ReportBlueprint[];
  redoStack: ReportBlueprint[];
  selectedPageIndex: number;
  selectedSlotKey: string | null;
  activeFilters: ActiveFilters;

  // Dissector & Templates
  dissectReport: DissectReport | null;
  userTemplates: TemplateManifest[];

  // Shell UI
  aiConfig: AiConfig;
  rightDrawerMode: 'inspector' | 'ai' | null;
  aiSettingsOpen: boolean;
  pbiGuideOpen: boolean;
  toastMessage: string | null;
  lastError: string | null;

  // Actions
  setActiveTab: (tab: StudioTab) => void;
  setWizardStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  setRightDrawerMode: (mode: 'inspector' | 'ai' | null) => void;
  setAiSettingsOpen: (open: boolean) => void;
  setPbiGuideOpen: (open: boolean) => void;
  showToast: (msg: string) => void;
  clearLastError: () => void;
  initPersistentState: () => Promise<void>;

  loadDemoProject: () => void;
  ingestFiles: (files: Array<{ name: string; bytes: Uint8Array }>) => void;
  setActiveTableId: (id: string) => void;
  toggleIssueEnabled: (tableId: string, issueId: string) => void;
  setTableRole: (tableId: string, role: SemanticRole) => void;
  setProjectName: (name: string) => void;
  setThemeId: (themeId: string) => void;
  setSelectedTemplateIds: (ids: string[]) => void;
  setDataMode: (mode: DataExportMode) => void;
  setExtractConformedDims: (enabled: boolean) => void;
  toggleMeasureEnabled: (measureId: string) => void;
  rebuildBlueprintFromWizard: () => void;

  // Canvas editing with Undo/Redo
  setSelectedPageIndex: (idx: number) => void;
  setSelectedSlotKey: (key: string | null) => void;
  toggleFilterValue: (table: string, column: string, value: string) => void;
  clearFilters: () => void;
  updateBlueprintWithUndo: (updater: (prev: ReportBlueprint) => ReportBlueprint) => void;
  updateSlot: (pageIndex: number, slotKey: string, patch: Partial<SlotConfig>) => void;
  addPageFromTemplate: (templateId: string, displayName?: string) => void;
  removePageAt: (idx: number) => void;
  movePage: (idx: number, dir: -1 | 1) => void;
  togglePageHidden: (idx: number) => void;
  renamePageAt: (idx: number, displayName: string) => void;
  applyPatchOps: (ops: BlueprintPatchOp[]) => { ok: boolean; message: string };
  undo: () => void;
  redo: () => void;

  // Dissector & Templates
  setDissectReport: (report: DissectReport | null) => void;
  addUserTemplate: (tpl: TemplateManifest) => void;
  renameUserTemplate: (id: string, displayName: string) => void;
  deleteUserTemplate: (id: string) => void;
  startNewWithTemplate: (templateId: string) => void;

  // AI
  setAiConfig: (cfg: AiConfig) => void;
}

function buildCleanedMap(
  plan: CleaningPlan,
  rawTables: Record<string, RawSheetData>,
): Record<string, CleanedTableData> {
  const map: Record<string, CleanedTableData> = {};
  for (const tbl of plan.tables) {
    const raw = rawTables[tbl.id];
    if (!raw) continue;
    const cleaned = applyCleaningStepsToRows(raw, tbl.cleaningSteps, tbl.roleHint);
    map[tbl.id] = {
      tableId: tbl.id,
      tableName: tbl.name,
      fileName: tbl.fileName,
      sheetName: tbl.sheetName,
      role: tbl.roleHint,
      columns: cleaned.columns,
      rows: cleaned.rows,
      beforePreview: cleaned.beforePreview,
      afterPreview: cleaned.afterPreview,
      originalRowCount: raw.matrix.length,
      cleanedRowCount: cleaned.rows.length,
      removedSubtotalCount: cleaned.removedSubtotalCount,
      deduplicatedCount: cleaned.deduplicatedCount,
    };
  }
  return map;
}

export const useStudioStore = create<StudioState>((set, get) => ({
  activeTab: 'wizard',
  wizardStep: 1,
  projectName: DEMO_PROJECT_NAME,
  selectedThemeId: 'ocean_slate',
  selectedTemplateIds: ['executive_overview', 'variance_diagnosis', 'china_multiview'],
  dataMode: 'inline_embedded',
  extractConformedDims: true,

  cleaningPlan: null,
  rawTables: {},
  cleanedTables: {},
  activeTableId: null,

  blueprint: null,
  undoStack: [],
  redoStack: [],
  selectedPageIndex: 0,
  selectedSlotKey: null,
  activeFilters: {},

  dissectReport: null,
  userTemplates: [],

  aiConfig: loadAiConfig(),
  rightDrawerMode: 'inspector',
  aiSettingsOpen: false,
  pbiGuideOpen: false,
  toastMessage: null,
  lastError: null,

  setActiveTab: (tab) => set({ activeTab: tab }),
  setWizardStep: (step) => set({ wizardStep: step }),
  setRightDrawerMode: (mode) => set({ rightDrawerMode: mode }),
  setAiSettingsOpen: (open) => set({ aiSettingsOpen: open }),
  setPbiGuideOpen: (open) => set({ pbiGuideOpen: open }),
  clearLastError: () => set({ lastError: null }),
  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) set({ toastMessage: null });
    }, 3200);
  },

  initPersistentState: async () => {
    const tpls = await loadUserTemplates();
    set({ userTemplates: tpls });
  },

  loadDemoProject: () => {
    set({ lastError: null });
    try {
      const { plan, rawTables } = profileRawSheets(createDemoRawSheets(), 'demo');
      if (plan.tables.length === 0) {
        const msg = '内置演示数据初始化失败：未生成任何工作表';
        set({ lastError: msg });
        get().showToast(msg);
        return;
      }
      const cleanedTables = buildCleanedMap(plan, rawTables);
      const { selectedTemplateIds, selectedThemeId, dataMode, extractConformedDims } = get();
      const bp = buildHeuristicBlueprint(plan, cleanedTables, {
        projectName: DEMO_PROJECT_NAME,
        templateIds: selectedTemplateIds,
        themeId: selectedThemeId,
        dataMode,
        extractConformedDims,
      });
      set({
        projectName: DEMO_PROJECT_NAME,
        cleaningPlan: plan,
        rawTables,
        cleanedTables,
        activeTableId: plan.tables[0]?.id ?? null,
        blueprint: bp,
        undoStack: [],
        redoStack: [],
        selectedPageIndex: 0,
        selectedSlotKey: null,
        activeFilters: {},
        wizardStep: 2,
        lastError: null,
      });
      get().showToast('已载入内置「星河零售」演示数据（含 7 类典型脏数据）');
    } catch (err) {
      const msg = `载入演示数据失败：${err instanceof Error ? err.message : String(err)}`;
      set({ lastError: msg });
      get().showToast(msg);
    }
  },

  ingestFiles: (files) => {
    set({ lastError: null });
    try {
      const { plan, rawTables } = profileUploadedFiles(files, 'local_files');
      if (plan.tables.length === 0) {
        const msg = '未检测到有效数据工作表，请检查 Excel/CSV 文件格式（需至少含 2 行内容）。';
        set({ lastError: msg });
        get().showToast(msg);
        return;
      }
      const cleanedTables = buildCleanedMap(plan, rawTables);
      const baseName = files[0].name.replace(/\.[^.]+$/, '') || '经营分析看板';
      const bp = buildHeuristicBlueprint(plan, cleanedTables, {
        projectName: baseName,
        templateIds: get().selectedTemplateIds,
        themeId: get().selectedThemeId,
        dataMode: get().dataMode,
        extractConformedDims: get().extractConformedDims,
      });
      set({
        projectName: baseName,
        cleaningPlan: plan,
        rawTables,
        cleanedTables,
        activeTableId: plan.tables[0]?.id ?? null,
        blueprint: bp,
        undoStack: [],
        redoStack: [],
        selectedPageIndex: 0,
        selectedSlotKey: null,
        activeFilters: {},
        wizardStep: 2,
        lastError: null,
      });
      get().showToast(`已解析 ${plan.tables.length} 张数据表并完成 7 类脏数据体检`);
    } catch (err) {
      const msg = `解析文件失败：${err instanceof Error ? err.message : String(err)}`;
      set({ lastError: msg });
      get().showToast(msg);
    }
  },

  setActiveTableId: (id) => set({ activeTableId: id }),

  toggleIssueEnabled: (tableId, issueId) => {
    const { cleaningPlan, rawTables } = get();
    if (!cleaningPlan) return;
    const nextPlan: CleaningPlan = {
      ...cleaningPlan,
      tables: cleaningPlan.tables.map((t) => {
        if (t.id !== tableId) return t;
        const issues = t.issues.map((i) => (i.id === issueId ? { ...i, enabled: !i.enabled } : i));
        const toggled = issues.find((i) => i.id === issueId);
        const steps = { ...t.cleaningSteps };
        if (toggled) {
          switch (toggled.type) {
            case 'header_offset':
              steps.enableHeaderOffset = toggled.enabled;
              break;
            case 'merged_cells':
              steps.enableFillDown = toggled.enabled;
              break;
            case 'wide_period_columns':
              if (steps.unpivot) steps.unpivot = { ...steps.unpivot, enabled: toggled.enabled };
              break;
            case 'subtotal_rows':
              if (steps.subtotalFilter) steps.subtotalFilter = { ...steps.subtotalFilter, enabled: toggled.enabled };
              break;
            case 'dirty_numeric_columns':
              steps.enableNumericClean = toggled.enabled;
              break;
            case 'date_columns':
              steps.enableDateParse = toggled.enabled;
              break;
            case 'duplicate_keys':
              steps.enableDeduplicate = t.roleHint === 'dim' ? toggled.enabled : false;
              break;
          }
        }
        return { ...t, issues, cleaningSteps: steps };
      }),
    };
    const cleanedTables = buildCleanedMap(nextPlan, rawTables);
    set({ cleaningPlan: nextPlan, cleanedTables });
  },

  setTableRole: (tableId, role) => {
    const { cleaningPlan, rawTables } = get();
    if (!cleaningPlan) return;
    const nextPlan: CleaningPlan = {
      ...cleaningPlan,
      tables: cleaningPlan.tables.map((t) => {
        if (t.id !== tableId) return t;
        const base = t.name.replace(/^(Fact_|Dim_)/, '');
        const newName = role === 'dim' ? `Dim_${base}` : `Fact_${base}`;
        return {
          ...t,
          name: newName,
          roleHint: role,
          cleaningSteps: {
            ...t.cleaningSteps,
            enableDeduplicate: role === 'dim' && t.cleaningSteps.deduplicateBy.length > 0,
          },
        };
      }),
    };
    const cleanedTables = buildCleanedMap(nextPlan, rawTables);
    set({ cleaningPlan: nextPlan, cleanedTables });
  },

  setProjectName: (name) => {
    set({ projectName: name });
    const bp = get().blueprint;
    if (bp) set({ blueprint: { ...bp, projectName: name.trim() || 'BI_Report' } });
  },

  setThemeId: (themeId) => {
    set({ selectedThemeId: themeId });
    const bp = get().blueprint;
    if (bp) get().updateBlueprintWithUndo((prev) => ({ ...prev, themeId }));
  },

  setSelectedTemplateIds: (ids) => set({ selectedTemplateIds: ids }),

  setDataMode: (mode) => {
    set({ dataMode: mode });
    const bp = get().blueprint;
    if (bp) set({ blueprint: { ...bp, dataMode: mode } });
  },

  setExtractConformedDims: (enabled) => set({ extractConformedDims: enabled }),

  toggleMeasureEnabled: (measureId) => {
    const bp = get().blueprint;
    if (!bp) return;
    get().updateBlueprintWithUndo((prev) => ({
      ...prev,
      measures: prev.measures.map((m) => (m.id === measureId ? { ...m, enabled: !m.enabled } : m)),
    }));
  },

  rebuildBlueprintFromWizard: () => {
    const { cleaningPlan, cleanedTables, projectName, selectedTemplateIds, selectedThemeId, dataMode, extractConformedDims } = get();
    if (!cleaningPlan) return;
    const bp = buildHeuristicBlueprint(cleaningPlan, cleanedTables, {
      projectName,
      templateIds: selectedTemplateIds.length > 0 ? selectedTemplateIds : ['executive_overview'],
      themeId: selectedThemeId,
      dataMode,
      extractConformedDims,
    });
    set({ blueprint: bp, selectedPageIndex: 0, selectedSlotKey: null, activeFilters: {}, undoStack: [], redoStack: [] });
  },

  setSelectedPageIndex: (idx) => set({ selectedPageIndex: idx, selectedSlotKey: null }),
  setSelectedSlotKey: (key) => set({ selectedSlotKey: key }),

  toggleFilterValue: (table, column, value) => {
    const key = `${table}.${column}`;
    const cur = get().activeFilters;
    const prevList = cur[key] ?? [];
    if (table === 'Dim_ViewSwitch') {
      set({ activeFilters: { ...cur, [key]: [value] } });
      return;
    }
    const nextList = prevList.includes(value) ? prevList.filter((v) => v !== value) : [...prevList, value];
    const next = { ...cur };
    if (nextList.length === 0) delete next[key];
    else next[key] = nextList;
    set({ activeFilters: next });
  },

  clearFilters: () => set({ activeFilters: {} }),

  updateBlueprintWithUndo: (updater) => {
    const { blueprint, undoStack } = get();
    if (!blueprint) return;
    const next = updater(blueprint);
    const nextUndo = [...undoStack.slice(-29), blueprint];
    set({ blueprint: next, undoStack: nextUndo, redoStack: [] });
  },

  updateSlot: (pageIndex, slotKey, patch) => {
    get().updateBlueprintWithUndo((prev) => ({
      ...prev,
      pages: prev.pages.map((p, idx) =>
        idx === pageIndex
          ? {
              ...p,
              slots: {
                ...p.slots,
                [slotKey]: { ...(p.slots[slotKey] ?? { visible: true }), ...patch },
              },
            }
          : p,
      ),
    }));
  },

  addPageFromTemplate: (templateId, displayName) => {
    const tpl = resolveTemplate(templateId, get().userTemplates);
    get().updateBlueprintWithUndo((prev) => {
      const slots: Record<string, SlotConfig> = {};
      for (const [k, sdef] of Object.entries(tpl.slots)) {
        slots[k] = { visible: true, title: sdef.defaultTitle };
      }
      return {
        ...prev,
        pages: [
          ...prev.pages,
          {
            id: `page_${Date.now().toString(36)}`,
            name: `Page_${prev.pages.length + 1}_${tpl.id}`,
            displayName: displayName ?? tpl.displayName,
            templateId: tpl.id,
            hidden: Boolean(tpl.defaultHidden),
            slots,
          },
        ],
      };
    });
    const nextIdx = (get().blueprint?.pages.length ?? 1) - 1;
    set({ selectedPageIndex: nextIdx });
  },

  removePageAt: (idx) => {
    const bp = get().blueprint;
    if (!bp || bp.pages.length <= 1) return;
    get().updateBlueprintWithUndo((prev) => ({
      ...prev,
      pages: prev.pages.filter((_, i) => i !== idx),
    }));
    set({ selectedPageIndex: Math.max(0, Math.min(idx, (get().blueprint?.pages.length ?? 1) - 1)) });
  },

  movePage: (idx, dir) => {
    const bp = get().blueprint;
    if (!bp) return;
    const target = idx + dir;
    if (target < 0 || target >= bp.pages.length) return;
    get().updateBlueprintWithUndo((prev) => {
      const pages = [...prev.pages];
      [pages[idx], pages[target]] = [pages[target], pages[idx]];
      return { ...prev, pages };
    });
    set({ selectedPageIndex: target });
  },

  togglePageHidden: (idx) => {
    get().updateBlueprintWithUndo((prev) => ({
      ...prev,
      pages: prev.pages.map((p, i) => (i === idx ? { ...p, hidden: !p.hidden } : p)),
    }));
  },

  renamePageAt: (idx, displayName) => {
    get().updateBlueprintWithUndo((prev) => ({
      ...prev,
      pages: prev.pages.map((p, i) => (i === idx ? { ...p, displayName } : p)),
    }));
  },

  applyPatchOps: (ops) => {
    const { blueprint, userTemplates } = get();
    if (!blueprint) return { ok: false, message: '尚未生成蓝图' };
    const res = validateAndApplyBlueprintPatch(blueprint, ops, userTemplates);
    if (!res.ok) return { ok: false, message: res.errors.join('；') };
    get().updateBlueprintWithUndo(() => res.next);
    return { ok: true, message: `已应用：${res.summary.join('，')}` };
  },

  undo: () => {
    const { undoStack, redoStack, blueprint } = get();
    if (undoStack.length === 0 || !blueprint) return;
    const prev = undoStack[undoStack.length - 1];
    set({
      blueprint: prev,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, blueprint],
    });
  },

  redo: () => {
    const { undoStack, redoStack, blueprint } = get();
    if (redoStack.length === 0 || !blueprint) return;
    const next = redoStack[redoStack.length - 1];
    set({
      blueprint: next,
      undoStack: [...undoStack, blueprint],
      redoStack: redoStack.slice(0, -1),
    });
  },

  setDissectReport: (report) => set({ dissectReport: report }),

  addUserTemplate: (tpl) => {
    const next = [tpl, ...get().userTemplates.filter((t) => t.id !== tpl.id)];
    set({ userTemplates: next });
    void saveUserTemplates(next);
    get().showToast(`已保存到个人模板库：${tpl.displayName}`);
  },

  renameUserTemplate: (id, displayName) => {
    const next = get().userTemplates.map((t) => (t.id === id ? { ...t, displayName } : t));
    set({ userTemplates: next });
    void saveUserTemplates(next);
  },

  deleteUserTemplate: (id) => {
    const next = get().userTemplates.filter((t) => t.id !== id);
    set({ userTemplates: next });
    void saveUserTemplates(next);
    get().showToast('已从个人模板库删除');
  },

  startNewWithTemplate: (templateId) => {
    set({ selectedTemplateIds: [templateId], activeTab: 'wizard', wizardStep: get().cleaningPlan ? 4 : 1 });
    get().showToast('已选中模板，请继续配置数据与导出');
  },

  setAiConfig: (cfg) => {
    set({ aiConfig: cfg });
    saveAiConfig(cfg);
  },
}));
