import type {
  CleaningPlan,
  DataExportMode,
  RawSheetData,
  ReportBlueprint,
} from './blueprint';
import type { DissectReport } from './dissector';

export type WorkspaceView = 'project' | 'dissection' | 'templates';
export type ProjectStageTab = 'data' | 'model' | 'canvas' | 'export';
export type ProjectSourceOrigin = 'blank' | 'demo' | 'files' | 'folder_merge' | 'database' | 'legacy_rebuild';

export interface WorkspaceProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  createdAt: string;
  themeId: string;
  pageCount: number;
  tableCount: number;
  measureCount: number;
  sourceOrigin: ProjectSourceOrigin;
}

export interface WorkspaceProjectDocument extends WorkspaceProjectSummary {
  selectedTemplateIds: string[];
  dataMode: DataExportMode;
  extractConformedDims: boolean;
  wizardStep: 1 | 2 | 3 | 4 | 5;
  cleaningPlan: CleaningPlan | null;
  rawTables: Record<string, RawSheetData>;
  blueprint: ReportBlueprint | null;
}

export interface PreservedSemanticFile {
  path: string;
  content: string;
}

export interface DissectionRecordSummary {
  id: string;
  sourceName: string;
  sourceFormat: 'pbip' | 'pbit' | 'pbix';
  archivedAt: string;
  pageCount: number;
  visualCount: number;
  tableCount: number;
  measureCount: number;
  hasPreservedSemanticFiles: boolean;
}

export interface DissectionRecord extends DissectionRecordSummary {
  report: DissectReport;
  preservedSemanticFiles?: PreservedSemanticFile[];
}

export interface DissectMeasureDiff {
  key: string;
  table: string;
  name: string;
  baseExpression?: string;
  targetExpression?: string;
}

export interface DissectDiffResult {
  baseName: string;
  targetName: string;
  visualDelta: number;
  pageDelta: number;
  tableDelta: number;
  relationshipDelta: number;
  measureDelta: number;
  measuresAdded: DissectMeasureDiff[];
  measuresRemoved: DissectMeasureDiff[];
  measuresChanged: DissectMeasureDiff[];
  tablesAdded: string[];
  tablesRemoved: string[];
  relationshipsAdded: string[];
  relationshipsRemoved: string[];
  pagesAdded: string[];
  pagesRemoved: string[];
}

export interface CopilotActivityItem {
  id: string;
  timestamp: string;
  mode: 'offline' | 'ai';
  prompt: string;
  summary: string;
  opsCount: number;
  status: 'applied' | 'undone' | 'error';
}

export interface LegacySlotMapping {
  pageDisplayName: string;
  templateId: string;
  slotKey: string;
  boundField: string;
  bindingKind: 'measure' | 'column' | 'unmapped';
}

export interface LegacyRebuildPlan {
  projectName: string;
  sourceReport: DissectReport;
  blueprint: ReportBlueprint;
  canCompileFullModel: boolean;
  modelStrategy: 'preserve_pbip' | 'synthesize_tmdl' | 'layout_only_blocked';
  limitationReason?: string;
  beforeAfter: {
    oldPageCount: number;
    newPageCount: number;
    oldVisualCount: number;
    newVisualCount: number;
    preservedTableCount: number;
    preservedMeasureCount: number;
    preservedRelationshipCount: number;
    slotMappings: LegacySlotMapping[];
  };
}
