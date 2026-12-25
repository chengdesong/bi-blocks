import { create } from 'zustand';
import type { AiConfig, BlueprintPatchOp } from '../types/ai';
import type {
  AppLocale,
  CleanedTableData,
  CleaningPlan,
  DataExportMode,
  RawSheetData,
  ReportBlueprint,
  SemanticRole,
  SlotConfig,
  TemplateManifest,
} from '../types/blueprint';
import type {
  DbConnectionProfile,
  DbQueryPreviewResult,
  FolderMergeConfig,
  TableSourceMeta,
} from '../types/connectors';
import type { DissectReport } from '../types/dissector';
import type {
  CopilotActivityItem,
  DissectionRecord,
  DissectionRecordSummary,
  LegacyRebuildPlan,
  PreservedSemanticFile,
  ProjectSourceOrigin,
  ProjectStageTab,
  WorkspaceProjectDocument,
  WorkspaceProjectSummary,
  WorkspaceView,
} from '../types/workspace';
import { createDemoRawSheets, DEMO_PROJECT_NAME, DEMO_PROJECT_NAME_EN, getDemoMeta } from '../engine/demoData';
import { mergeFolderFilesToSheet, type FolderMergeOptions } from '../engine/folderMerger';
import type { ActiveFilters } from '../engine/previewEvaluator';
import { applyCleaningStepsToRows, buildHeuristicBlueprint, profileRawSheets, profileUploadedFiles } from '../engine/profiler';
import { resolveTemplate } from '../engine/templates';
import { detectInitialLocale, persistLocale, t } from '../i18n';
import { validateAndApplyBlueprintPatch } from '../services/aiClient';
import { loadAiConfig, loadUserTemplates, saveAiConfig, saveUserTemplates } from '../services/platform';
import {
  deleteDbConnection as storageDeleteDbConnection,
  deleteDissection as storageDeleteDissection,
  deleteProject as storageDeleteProject,
  listDbConnections as storageListDbConnections,
  listDissections as storageListDissections,
  listProjects as storageListProjects,
  loadDissection as storageLoadDissection,
  loadProject as storageLoadProject,
  saveDbConnection as storageSaveDbConnection,
  saveDissection as storageSaveDissection,
  saveProject as storageSaveProject,
} from '../services/workspaceStorage';

export type StudioTab = 'wizard' | 'canvas' | 'dissector' | 'templates';

const MAX_PRESERVED_SEMANTIC_BYTES = 4 * 1024 * 1024;
const AUTOSAVE_DEBOUNCE_MS = 500;

let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

function clearAutoSaveTimer(): void {
  if (autoSaveTimer !== null) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
}

function generateWorkspaceId(prefix: 'proj' | 'diss' | 'cop' | 'conn'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${ts}_${rand}`;
}

function capPreservedSemanticFiles(
  files?: PreservedSemanticFile[],
): PreservedSemanticFile[] | undefined {
  if (!files || files.length === 0) return undefined;
  const encoder = new TextEncoder();
  const kept: PreservedSemanticFile[] = [];
  let totalBytes = 0;
  for (const item of files) {
    const size = encoder.encode(item.content).byteLength;
    if (totalBytes + size > MAX_PRESERVED_SEMANTIC_BYTES) {
      break;
    }
    kept.push({ path: item.path, content: item.content });
    totalBytes += size;
  }
  return kept.length > 0 ? kept : undefined;
}

interface StudioState {
  locale: AppLocale;
  activeTab: StudioTab;
  activeView: WorkspaceView;
  projectStageTab: ProjectStageTab;
  leftSidebarOpen: boolean;
  rightPaneOpen: boolean;

  wizardStep: 1 | 2 | 3 | 4 | 5;
  projectName: string;
  selectedThemeId: string;
  selectedTemplateIds: string[];
  dataMode: DataExportMode;
  extractConformedDims: boolean;

  // Multi-project workspace persistence
  projects: WorkspaceProjectSummary[];
  activeProjectId: string | null;
  lastSavedAt: string | null;
  activeProjectSourceOrigin: ProjectSourceOrigin;
  activeProjectCreatedAt: string | null;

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

  // Dissector & Archive & Templates
  dissectReport: DissectReport | null;
  dissections: DissectionRecordSummary[];
  activeDissectionId: string | null;
  activePreservedSemanticFiles: PreservedSemanticFile[] | null;
  compareDissectionIds: [string, string] | null;
  userTemplates: TemplateManifest[];

  // Saved DB connections (password-free profiles only)
  dbConnections: DbConnectionProfile[];
  dbModalOpen: boolean;
  editingConnectionId: string | null;

  // Copilot history
  copilotHistory: CopilotActivityItem[];

  // Shell UI
  aiConfig: AiConfig;
  rightDrawerMode: 'inspector' | 'ai' | null;
  aiSettingsOpen: boolean;
  pbiGuideOpen: boolean;
  toastMessage: string | null;
  lastError: string | null;

  // Actions
  setLocale: (locale: AppLocale) => void;
  setActiveTab: (tab: StudioTab) => void;
  setActiveView: (view: WorkspaceView) => void;
  setProjectStageTab: (tab: ProjectStageTab) => void;
  setLeftSidebarOpen: (open: boolean) => void;
  setRightPaneOpen: (open: boolean) => void;
  setWizardStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  setRightDrawerMode: (mode: 'inspector' | 'ai' | null) => void;
  setAiSettingsOpen: (open: boolean) => void;
  setPbiGuideOpen: (open: boolean) => void;
  showToast: (msg: string) => void;
  clearLastError: () => void;
  initPersistentState: () => Promise<void>;

  // Multi-project CRUD
  createNewProject: (name?: string) => Promise<string>;
  selectProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<string | null>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  saveActiveProjectNow: () => Promise<void>;

  loadDemoProject: () => void;
  ingestFiles: (files: Array<{ name: string; bytes: Uint8Array }>) => void;
  ingestFolderMerge: (
    folderName: string,
    files: Array<{ name: string; bytes: Uint8Array }>,
    options?: FolderMergeOptions,
  ) => FolderMergeConfig | null;
  ingestDatabaseTables: (
    profile: DbConnectionProfile,
    tables: Array<{
      tableName: string;
      schema?: string;
      objectName?: string;
      customSql?: string;
      useNativeQuery?: boolean;
      preview: DbQueryPreviewResult;
    }>,
  ) => void;
  setDbModalOpen: (open: boolean, editingId?: string | null) => void;
  saveDbConnectionProfile: (
    profile: Omit<DbConnectionProfile, 'id' | 'updatedAt'> & { id?: string },
  ) => Promise<DbConnectionProfile>;
  deleteDbConnectionProfile: (id: string) => Promise<void>;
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

  // Dissector, Archive & Legacy Rebuild
  setDissectReport: (report: DissectReport | null) => void;
  archiveDissection: (
    report: DissectReport,
    preservedSemanticFiles?: PreservedSemanticFile[],
  ) => Promise<string>;
  selectDissection: (id: string) => Promise<void>;
  deleteDissection: (id: string) => Promise<void>;
  setCompareDissectionIds: (pair: [string, string] | null) => void;
  openLegacyRebuildAsProject: (plan: LegacyRebuildPlan) => Promise<string>;

  // Templates
  addUserTemplate: (tpl: TemplateManifest) => void;
  renameUserTemplate: (id: string, displayName: string) => void;
  deleteUserTemplate: (id: string) => void;
  startNewWithTemplate: (templateId: string) => void;

  // Copilot & AI
  addCopilotActivity: (item: Omit<CopilotActivityItem, 'id' | 'timestamp'>) => void;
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

function buildActiveProjectDocument(state: StudioState): WorkspaceProjectDocument | null {
  if (!state.activeProjectId) return null;
  const now = new Date().toISOString();
  const pageCount = state.blueprint?.pages.length ?? 0;
  const tableCount =
    state.blueprint?.model.tables.length ?? state.cleaningPlan?.tables.length ?? 0;
  const measureCount = state.blueprint?.measures.filter((m) => m.enabled).length ?? 0;
  return {
    id: state.activeProjectId,
    name: state.projectName.trim() || 'BI_Report',
    createdAt: state.activeProjectCreatedAt ?? now,
    updatedAt: now,
    themeId: state.selectedThemeId,
    pageCount,
    tableCount,
    measureCount,
    sourceOrigin: state.activeProjectSourceOrigin,
    selectedTemplateIds: state.selectedTemplateIds,
    dataMode: state.dataMode,
    extractConformedDims: state.extractConformedDims,
    wizardStep: state.wizardStep,
    cleaningPlan: state.cleaningPlan,
    rawTables: state.rawTables,
    blueprint: state.blueprint,
  };
}

const initialLocale = detectInitialLocale();
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLocale === 'zh' ? 'zh-CN' : 'en';
}

export const useStudioStore = create<StudioState>((set, get) => {
  const scheduleAutoSave = () => {
    if (!get().activeProjectId) return;
    clearAutoSaveTimer();
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      if (!get().activeProjectId) return;
      void get().saveActiveProjectNow().catch(() => {
        // Guard against background autosave failures
      });
    }, AUTOSAVE_DEBOUNCE_MS);
  };

  return {
    locale: initialLocale,
    activeTab: 'wizard',
    activeView: 'project',
    projectStageTab: 'data',
    leftSidebarOpen: true,
    rightPaneOpen: true,

    wizardStep: 1,
    projectName: getDemoMeta(initialLocale).projectName,
    selectedThemeId: 'ocean_slate',
    selectedTemplateIds: ['executive_overview', 'variance_diagnosis', 'china_multiview'],
    dataMode: 'inline_embedded',
    extractConformedDims: true,

    projects: [],
    activeProjectId: null,
    lastSavedAt: null,
    activeProjectSourceOrigin: 'blank',
    activeProjectCreatedAt: null,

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
    dissections: [],
    activeDissectionId: null,
    activePreservedSemanticFiles: null,
    compareDissectionIds: null,
    userTemplates: [],

    dbConnections: [],
    dbModalOpen: false,
    editingConnectionId: null,

    copilotHistory: [],

    aiConfig: loadAiConfig(),
    rightDrawerMode: 'inspector',
    aiSettingsOpen: false,
    pbiGuideOpen: false,
    toastMessage: null,
    lastError: null,

    setLocale: (locale) => {
      persistLocale(locale);
      const { blueprint, cleaningPlan, projectName } = get();
      const isDefaultDemoName =
        !blueprint &&
        !cleaningPlan &&
        (projectName === DEMO_PROJECT_NAME || projectName === DEMO_PROJECT_NAME_EN);
      set({
        locale,
        ...(isDefaultDemoName ? { projectName: getDemoMeta(locale).projectName } : {}),
      });
    },

    setActiveTab: (tab) => {
      if (tab === 'wizard') {
        set({ activeTab: 'wizard', activeView: 'project', projectStageTab: 'data' });
      } else if (tab === 'canvas') {
        set({ activeTab: 'canvas', activeView: 'project', projectStageTab: 'canvas' });
      } else if (tab === 'dissector') {
        set({ activeTab: 'dissector', activeView: 'dissection' });
      } else {
        set({ activeTab: 'templates', activeView: 'templates' });
      }
    },

    setActiveView: (view) => {
      const stageTab = get().projectStageTab;
      const mappedTab: StudioTab =
        view === 'dissection'
          ? 'dissector'
          : view === 'templates'
            ? 'templates'
            : stageTab === 'canvas'
              ? 'canvas'
              : 'wizard';
      set({ activeView: view, activeTab: mappedTab });
    },

    setProjectStageTab: (tab) => {
      set({
        activeView: 'project',
        projectStageTab: tab,
        activeTab: tab === 'canvas' ? 'canvas' : 'wizard',
      });
    },

    setLeftSidebarOpen: (open) => set({ leftSidebarOpen: open }),
    setRightPaneOpen: (open) => set({ rightPaneOpen: open }),

    setWizardStep: (step) => {
      set({ wizardStep: step });
      scheduleAutoSave();
    },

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
      const [tpls, projects, dissections, dbConnections] = await Promise.all([
        loadUserTemplates().catch(() => [] as TemplateManifest[]),
        storageListProjects().catch(() => [] as WorkspaceProjectSummary[]),
        storageListDissections().catch(() => [] as DissectionRecordSummary[]),
        storageListDbConnections().catch(() => [] as DbConnectionProfile[]),
      ]);
      set({ userTemplates: tpls, projects, dissections, dbConnections });
    },

    createNewProject: async (name) => {
      clearAutoSaveTimer();
      const id = generateWorkspaceId('proj');
      const now = new Date().toISOString();
      const locale = get().locale;
      const defaultName =
        name?.trim() || (locale === 'zh' ? '新建报表项目' : 'Untitled BI Project');
      const doc: WorkspaceProjectDocument = {
        id,
        name: defaultName,
        createdAt: now,
        updatedAt: now,
        themeId: 'ocean_slate',
        pageCount: 0,
        tableCount: 0,
        measureCount: 0,
        sourceOrigin: 'blank',
        selectedTemplateIds: ['executive_overview', 'variance_diagnosis', 'china_multiview'],
        dataMode: 'inline_embedded',
        extractConformedDims: true,
        wizardStep: 1,
        cleaningPlan: null,
        rawTables: {},
        blueprint: null,
      };
      await storageSaveProject(doc);
      const projects = await storageListProjects();
      set({
        projects,
        activeProjectId: id,
        activeProjectSourceOrigin: 'blank',
        activeProjectCreatedAt: now,
        lastSavedAt: now,
        projectName: defaultName,
        selectedThemeId: doc.themeId,
        selectedTemplateIds: doc.selectedTemplateIds,
        dataMode: doc.dataMode,
        extractConformedDims: doc.extractConformedDims,
        wizardStep: 1,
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
        activeView: 'project',
        projectStageTab: 'data',
        activeTab: 'wizard',
      });
      return id;
    },

    selectProject: async (id) => {
      clearAutoSaveTimer();
      const doc = await storageLoadProject(id);
      if (!doc) return;
      const cleanedTables = doc.cleaningPlan ? buildCleanedMap(doc.cleaningPlan, doc.rawTables) : {};
      set({
        activeProjectId: doc.id,
        activeProjectSourceOrigin: doc.sourceOrigin,
        activeProjectCreatedAt: doc.createdAt,
        lastSavedAt: doc.updatedAt,
        projectName: doc.name,
        selectedThemeId: doc.themeId,
        selectedTemplateIds: doc.selectedTemplateIds,
        dataMode: doc.dataMode,
        extractConformedDims: doc.extractConformedDims,
        wizardStep: doc.wizardStep,
        cleaningPlan: doc.cleaningPlan,
        rawTables: doc.rawTables,
        cleanedTables,
        activeTableId: doc.cleaningPlan?.tables[0]?.id ?? null,
        blueprint: doc.blueprint,
        undoStack: [],
        redoStack: [],
        selectedPageIndex: 0,
        selectedSlotKey: null,
        activeFilters: {},
        activeView: 'project',
        projectStageTab: doc.blueprint ? 'canvas' : 'data',
        activeTab: doc.blueprint ? 'canvas' : 'wizard',
      });
    },

    duplicateProject: async (id) => {
      const existing = await storageLoadProject(id);
      if (!existing) return null;
      const newId = generateWorkspaceId('proj');
      const now = new Date().toISOString();
      const copyName = `${existing.name} (Copy)`;
      const copyDoc: WorkspaceProjectDocument = {
        ...existing,
        id: newId,
        name: copyName,
        createdAt: now,
        updatedAt: now,
        blueprint: existing.blueprint
          ? { ...existing.blueprint, projectName: copyName }
          : null,
      };
      await storageSaveProject(copyDoc);
      const projects = await storageListProjects();
      set({ projects });
      return newId;
    },

    renameProject: async (id, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const doc = await storageLoadProject(id);
      if (!doc) return;
      const now = new Date().toISOString();
      const updated: WorkspaceProjectDocument = {
        ...doc,
        name: trimmed,
        updatedAt: now,
        blueprint: doc.blueprint ? { ...doc.blueprint, projectName: trimmed } : null,
      };
      await storageSaveProject(updated);
      const projects = await storageListProjects();
      if (get().activeProjectId === id) {
        const bp = get().blueprint;
        set({
          projects,
          projectName: trimmed,
          lastSavedAt: now,
          ...(bp ? { blueprint: { ...bp, projectName: trimmed } } : {}),
        });
      } else {
        set({ projects });
      }
    },

    deleteProject: async (id) => {
      if (get().activeProjectId === id) {
        clearAutoSaveTimer();
      }
      await storageDeleteProject(id);
      const projects = await storageListProjects();
      if (get().activeProjectId === id) {
        set({
          projects,
          activeProjectId: null,
          activeProjectCreatedAt: null,
          lastSavedAt: null,
        });
      } else {
        set({ projects });
      }
    },

    saveActiveProjectNow: async () => {
      clearAutoSaveTimer();
      const doc = buildActiveProjectDocument(get());
      if (!doc) return;
      await storageSaveProject(doc);
      const projects = await storageListProjects();
      set({ projects, lastSavedAt: doc.updatedAt });
    },

    loadDemoProject: () => {
      const locale = get().locale;
      const demoMeta = getDemoMeta(locale);
      const culture = locale === 'zh' ? 'zh-CN' : 'en-US';
      set({ lastError: null });
      try {
        const { plan, rawTables } = profileRawSheets(createDemoRawSheets(locale), 'demo');
        if (plan.tables.length === 0) {
          const msg = t(locale, 'store.demoInitErr');
          set({ lastError: msg });
          get().showToast(msg);
          return;
        }
        const cleanedTables = buildCleanedMap(plan, rawTables);
        const { selectedTemplateIds, selectedThemeId, dataMode, extractConformedDims } = get();
        const bp = buildHeuristicBlueprint(plan, cleanedTables, {
          projectName: demoMeta.projectName,
          templateIds: selectedTemplateIds,
          themeId: selectedThemeId,
          dataMode,
          extractConformedDims,
          culture,
        });
        set({
          projectName: demoMeta.projectName,
          activeProjectSourceOrigin: 'demo',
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
        scheduleAutoSave();
        get().showToast(t(locale, 'store.demoLoaded'));
      } catch (err) {
        const msg = t(locale, 'store.demoLoadErr', {
          message: err instanceof Error ? err.message : String(err),
        });
        set({ lastError: msg });
        get().showToast(msg);
      }
    },

    ingestFiles: (files) => {
      const locale = get().locale;
      const culture = locale === 'zh' ? 'zh-CN' : 'en-US';
      set({ lastError: null });
      try {
        const { plan, rawTables } = profileUploadedFiles(files, 'local_files');
        if (plan.tables.length === 0) {
          const msg = t(locale, 'store.noValidSheets');
          set({ lastError: msg });
          get().showToast(msg);
          return;
        }
        const cleanedTables = buildCleanedMap(plan, rawTables);
        const baseName = files[0].name.replace(/\.[^.]+$/, '') || t(locale, 'store.defaultProjectName');
        const bp = buildHeuristicBlueprint(plan, cleanedTables, {
          projectName: baseName,
          templateIds: get().selectedTemplateIds,
          themeId: get().selectedThemeId,
          dataMode: get().dataMode,
          extractConformedDims: get().extractConformedDims,
          culture,
        });
        set({
          projectName: baseName,
          activeProjectSourceOrigin: 'files',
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
        scheduleAutoSave();
        get().showToast(t(locale, 'store.filesParsed', { count: plan.tables.length }));
      } catch (err) {
        const msg = t(locale, 'store.fileParseErr', {
          message: err instanceof Error ? err.message : String(err),
        });
        set({ lastError: msg });
        get().showToast(msg);
      }
    },

    setDbModalOpen: (open, editingId = null) =>
      set({ dbModalOpen: open, editingConnectionId: open ? editingId : null }),

    saveDbConnectionProfile: async (input) => {
      const saved = await storageSaveDbConnection({
        id: input.id?.trim() || generateWorkspaceId('conn'),
        name: input.name.trim() || `${input.driver.toUpperCase()} Connection`,
        driver: input.driver,
        host: input.host.trim(),
        port: input.port,
        database: input.database.trim(),
        username: input.username.trim(),
        sslMode: input.sslMode,
        ...(input.sqliteFileName ? { sqliteFileName: input.sqliteFileName } : {}),
        updatedAt: new Date().toISOString(),
      });
      const dbConnections = await storageListDbConnections();
      set({ dbConnections });
      return saved;
    },

    deleteDbConnectionProfile: async (id) => {
      await storageDeleteDbConnection(id);
      const dbConnections = await storageListDbConnections();
      set({ dbConnections });
    },

    ingestFolderMerge: (folderName, files, options = {}) => {
      const locale = get().locale;
      const culture = locale === 'zh' ? 'zh-CN' : 'en-US';
      set({ lastError: null });
      try {
        const merged = mergeFolderFilesToSheet(files, { ...options, folderName });
        const sourceMeta: TableSourceMeta = {
          kind: 'folder_merge',
          folderMerge: merged.config,
        };
        const { plan, rawTables } = profileRawSheets(
          [{ ...merged.sheet, sourceMeta }],
          'folder_merge',
        );
        if (plan.tables.length === 0) {
          const msg = t(locale, 'store.noValidSheets');
          set({ lastError: msg });
          get().showToast(msg);
          return null;
        }
        const cleanedTables = buildCleanedMap(plan, rawTables);
        const projName = folderName.trim() || t(locale, 'store.defaultProjectName');
        const bp = buildHeuristicBlueprint(plan, cleanedTables, {
          projectName: projName,
          templateIds: get().selectedTemplateIds,
          themeId: get().selectedThemeId,
          dataMode: 'local_folder',
          extractConformedDims: get().extractConformedDims,
          culture,
        });
        set({
          projectName: projName,
          dataMode: 'local_folder',
          activeProjectSourceOrigin: 'folder_merge',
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
        scheduleAutoSave();
        get().showToast(
          t(locale, 'store.folderMerged', {
            count: merged.config.fileCount,
            rows: cleanedTables[plan.tables[0].id]?.cleanedRowCount ?? 0,
          }),
        );
        return merged.config;
      } catch (err) {
        const msg = t(locale, 'store.fileParseErr', {
          message: err instanceof Error ? err.message : String(err),
        });
        set({ lastError: msg });
        get().showToast(msg);
        return null;
      }
    },

    ingestDatabaseTables: (profile, items) => {
      const locale = get().locale;
      const culture = locale === 'zh' ? 'zh-CN' : 'en-US';
      set({ lastError: null });
      try {
        if (items.length === 0) return;
        const sheets = items.map((item) => {
          const header = item.preview.columns.map((c) => c.name);
          const matrix: unknown[][] = [header, ...item.preview.rows];
          const sourceMeta: TableSourceMeta = {
            kind: 'database',
            database: {
              driver: profile.driver,
              connectionName: profile.name,
              ...(item.schema ? { schema: item.schema } : {}),
              ...(item.objectName ? { objectName: item.objectName } : {}),
              ...(item.customSql ? { customSql: item.customSql } : {}),
              useNativeQuery: Boolean(item.useNativeQuery && item.customSql),
            },
          };
          return {
            fileName: `${profile.name}.db`,
            sheetName: item.tableName,
            fileFormat: 'csv' as const,
            encoding: 'utf-8',
            matrix,
            verticalMerges: [],
            sourceMeta,
          };
        });
        const { plan, rawTables } = profileRawSheets(sheets, 'database');
        if (plan.tables.length === 0) {
          const msg = t(locale, 'store.noValidSheets');
          set({ lastError: msg });
          get().showToast(msg);
          return;
        }
        const cleanedTables = buildCleanedMap(plan, rawTables);
        const projName = profile.name.trim() || profile.database || t(locale, 'store.defaultProjectName');
        const bp = buildHeuristicBlueprint(plan, cleanedTables, {
          projectName: projName,
          templateIds: get().selectedTemplateIds,
          themeId: get().selectedThemeId,
          dataMode: 'local_folder',
          extractConformedDims: get().extractConformedDims,
          culture,
        });
        set({
          projectName: projName,
          dataMode: 'local_folder',
          activeProjectSourceOrigin: 'database',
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
          dbModalOpen: false,
          lastError: null,
        });
        scheduleAutoSave();
        get().showToast(t(locale, 'store.dbTablesLoaded', { count: plan.tables.length }));
      } catch (err) {
        const msg = t(locale, 'store.fileParseErr', {
          message: err instanceof Error ? err.message : String(err),
        });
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
        tables: cleaningPlan.tables.map((tItem) => {
          if (tItem.id !== tableId) return tItem;
          const issues = tItem.issues.map((i) => (i.id === issueId ? { ...i, enabled: !i.enabled } : i));
          const toggled = issues.find((i) => i.id === issueId);
          const steps = { ...tItem.cleaningSteps };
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
                steps.enableDeduplicate = tItem.roleHint === 'dim' ? toggled.enabled : false;
                break;
            }
          }
          return { ...tItem, issues, cleaningSteps: steps };
        }),
      };
      const cleanedTables = buildCleanedMap(nextPlan, rawTables);
      set({ cleaningPlan: nextPlan, cleanedTables });
      scheduleAutoSave();
    },

    setTableRole: (tableId, role) => {
      const { cleaningPlan, rawTables } = get();
      if (!cleaningPlan) return;
      const nextPlan: CleaningPlan = {
        ...cleaningPlan,
        tables: cleaningPlan.tables.map((tItem) => {
          if (tItem.id !== tableId) return tItem;
          const base = tItem.name.replace(/^(Fact_|Dim_)/, '');
          const newName = role === 'dim' ? `Dim_${base}` : `Fact_${base}`;
          return {
            ...tItem,
            name: newName,
            roleHint: role,
            cleaningSteps: {
              ...tItem.cleaningSteps,
              enableDeduplicate: role === 'dim' && tItem.cleaningSteps.deduplicateBy.length > 0,
            },
          };
        }),
      };
      const cleanedTables = buildCleanedMap(nextPlan, rawTables);
      set({ cleaningPlan: nextPlan, cleanedTables });
      scheduleAutoSave();
    },

    setProjectName: (name) => {
      set({ projectName: name });
      const bp = get().blueprint;
      if (bp) set({ blueprint: { ...bp, projectName: name.trim() || 'BI_Report' } });
      scheduleAutoSave();
    },

    setThemeId: (themeId) => {
      set({ selectedThemeId: themeId });
      const bp = get().blueprint;
      if (bp) get().updateBlueprintWithUndo((prev) => ({ ...prev, themeId }));
      else scheduleAutoSave();
    },

    setSelectedTemplateIds: (ids) => {
      set({ selectedTemplateIds: ids });
      scheduleAutoSave();
    },

    setDataMode: (mode) => {
      set({ dataMode: mode });
      const bp = get().blueprint;
      if (bp) set({ blueprint: { ...bp, dataMode: mode } });
      scheduleAutoSave();
    },

    setExtractConformedDims: (enabled) => {
      set({ extractConformedDims: enabled });
      scheduleAutoSave();
    },

    toggleMeasureEnabled: (measureId) => {
      const bp = get().blueprint;
      if (!bp) return;
      get().updateBlueprintWithUndo((prev) => ({
        ...prev,
        measures: prev.measures.map((m) => (m.id === measureId ? { ...m, enabled: !m.enabled } : m)),
      }));
    },

    rebuildBlueprintFromWizard: () => {
      const {
        locale,
        cleaningPlan,
        cleanedTables,
        projectName,
        selectedTemplateIds,
        selectedThemeId,
        dataMode,
        extractConformedDims,
      } = get();
      if (!cleaningPlan) return;
      const bp = buildHeuristicBlueprint(cleaningPlan, cleanedTables, {
        projectName,
        templateIds: selectedTemplateIds.length > 0 ? selectedTemplateIds : ['executive_overview'],
        themeId: selectedThemeId,
        dataMode,
        extractConformedDims,
        culture: locale === 'zh' ? 'zh-CN' : 'en-US',
      });
      set({
        blueprint: bp,
        selectedPageIndex: 0,
        selectedSlotKey: null,
        activeFilters: {},
        undoStack: [],
        redoStack: [],
      });
      scheduleAutoSave();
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
      scheduleAutoSave();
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
      const { locale, blueprint, userTemplates } = get();
      if (!blueprint) return { ok: false, message: t(locale, 'store.noBlueprint') };
      const res = validateAndApplyBlueprintPatch(blueprint, ops, userTemplates, locale);
      if (!res.ok) return { ok: false, message: res.errors.join('; ') };
      get().updateBlueprintWithUndo(() => res.next);
      return { ok: true, message: t(locale, 'store.appliedOps', { summary: res.summary.join(', ') }) };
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
      scheduleAutoSave();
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
      scheduleAutoSave();
    },

    setDissectReport: (report) => set({ dissectReport: report }),

    archiveDissection: async (report, preservedSemanticFiles) => {
      const id = generateWorkspaceId('diss');
      const archivedAt = new Date().toISOString();
      const capped = capPreservedSemanticFiles(preservedSemanticFiles);
      const record: DissectionRecord = {
        id,
        sourceName: report.sourceName,
        sourceFormat: report.sourceFormat,
        archivedAt,
        pageCount: report.stats.pageCount,
        visualCount: report.stats.visualCount,
        tableCount: report.stats.tableCount,
        measureCount: report.stats.measureCount,
        hasPreservedSemanticFiles: Boolean(capped && capped.length > 0),
        report,
        ...(capped ? { preservedSemanticFiles: capped } : {}),
      };
      await storageSaveDissection(record);
      const dissections = await storageListDissections();
      set({
        dissections,
        dissectReport: report,
        activeDissectionId: id,
        activePreservedSemanticFiles: capped ?? null,
      });
      return id;
    },

    selectDissection: async (id) => {
      const record = await storageLoadDissection(id);
      if (!record) return;
      set({
        dissectReport: record.report,
        activeDissectionId: record.id,
        activePreservedSemanticFiles: record.preservedSemanticFiles ?? null,
        activeView: 'dissection',
        activeTab: 'dissector',
      });
    },

    deleteDissection: async (id) => {
      await storageDeleteDissection(id);
      const dissections = await storageListDissections();
      const { activeDissectionId, compareDissectionIds } = get();
      set({
        dissections,
        ...(activeDissectionId === id
          ? {
              activeDissectionId: null,
              activePreservedSemanticFiles: null,
              dissectReport: null,
            }
          : {}),
        ...(compareDissectionIds && compareDissectionIds.includes(id)
          ? { compareDissectionIds: null }
          : {}),
      });
    },

    setCompareDissectionIds: (pair) => set({ compareDissectionIds: pair }),

    openLegacyRebuildAsProject: async (plan) => {
      clearAutoSaveTimer();
      const id = generateWorkspaceId('proj');
      const now = new Date().toISOString();
      const templateIds = Array.from(new Set(plan.blueprint.pages.map((p) => p.templateId)));
      const doc: WorkspaceProjectDocument = {
        id,
        name: plan.projectName,
        createdAt: now,
        updatedAt: now,
        themeId: plan.blueprint.themeId,
        pageCount: plan.blueprint.pages.length,
        tableCount: plan.blueprint.model.tables.length,
        measureCount: plan.blueprint.measures.filter((m) => m.enabled).length,
        sourceOrigin: 'legacy_rebuild',
        selectedTemplateIds: templateIds.length > 0 ? templateIds : ['executive_overview'],
        dataMode: plan.blueprint.dataMode,
        extractConformedDims: plan.blueprint.extractConformedDims,
        wizardStep: 4,
        cleaningPlan: null,
        rawTables: {},
        blueprint: plan.blueprint,
      };
      await storageSaveProject(doc);
      const projects = await storageListProjects();
      set({
        projects,
        activeProjectId: id,
        activeProjectSourceOrigin: 'legacy_rebuild',
        activeProjectCreatedAt: now,
        lastSavedAt: now,
        projectName: plan.projectName,
        selectedThemeId: plan.blueprint.themeId,
        selectedTemplateIds: doc.selectedTemplateIds,
        dataMode: plan.blueprint.dataMode,
        extractConformedDims: plan.blueprint.extractConformedDims,
        wizardStep: 4,
        cleaningPlan: null,
        rawTables: {},
        cleanedTables: {},
        activeTableId: null,
        blueprint: plan.blueprint,
        undoStack: [],
        redoStack: [],
        selectedPageIndex: 0,
        selectedSlotKey: null,
        activeFilters: {},
        activeView: 'project',
        projectStageTab: 'canvas',
        activeTab: 'canvas',
      });
      return id;
    },

    addUserTemplate: (tpl) => {
      const next = [tpl, ...get().userTemplates.filter((tItem) => tItem.id !== tpl.id)];
      set({ userTemplates: next });
      void saveUserTemplates(next);
      get().showToast(t(get().locale, 'store.tplSaved', { name: tpl.displayName }));
    },

    renameUserTemplate: (id, displayName) => {
      const next = get().userTemplates.map((tItem) => (tItem.id === id ? { ...tItem, displayName } : tItem));
      set({ userTemplates: next });
      void saveUserTemplates(next);
    },

    deleteUserTemplate: (id) => {
      const next = get().userTemplates.filter((tItem) => tItem.id !== id);
      set({ userTemplates: next });
      void saveUserTemplates(next);
      get().showToast(t(get().locale, 'store.tplDeleted'));
    },

    startNewWithTemplate: (templateId) => {
      set({
        selectedTemplateIds: [templateId],
        activeTab: 'wizard',
        activeView: 'project',
        projectStageTab: 'data',
        wizardStep: get().cleaningPlan ? 4 : 1,
      });
      get().showToast(t(get().locale, 'store.tplSelected'));
    },

    addCopilotActivity: (item) => {
      const entry: CopilotActivityItem = {
        ...item,
        id: generateWorkspaceId('cop'),
        timestamp: new Date().toISOString(),
      };
      set({ copilotHistory: [entry, ...get().copilotHistory].slice(0, 50) });
    },

    setAiConfig: (cfg) => {
      set({ aiConfig: cfg });
      saveAiConfig(cfg);
    },
  };
});
