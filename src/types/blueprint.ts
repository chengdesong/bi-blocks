import type { TableSourceMeta } from './connectors';

export type AppLocale = 'en' | 'zh';
export type ModelCulture = 'en-US' | 'zh-CN';

export type DirtyIssueType =
  | 'header_offset'
  | 'merged_cells'
  | 'wide_period_columns'
  | 'subtotal_rows'
  | 'dirty_numeric_columns'
  | 'date_columns'
  | 'duplicate_keys';

export type DirtySeverity = 'info' | 'warning' | 'critical';

export interface DirtyIssue {
  id: string;
  type: DirtyIssueType;
  severity: DirtySeverity;
  title: string;
  description: string;
  affectedColumns: string[];
  affectedCount: number;
  enabled: boolean;
  /** Optional hint shown in UI when user should double-check before enabling */
  caution?: string;
}

export interface UnpivotPlan {
  enabled: boolean;
  idColumns: string[];
  periodColumns: string[];
  attributeName: string;
  valueName: string;
}

export interface SubtotalFilterPlan {
  enabled: boolean;
  dimensionColumns: string[];
  tokens: string[];
  matchedRowCount: number;
}

export interface CleaningSteps {
  headerOffset: number;
  enableHeaderOffset: boolean;
  fillDownColumns: string[];
  enableFillDown: boolean;
  unpivot: UnpivotPlan | null;
  subtotalFilter: SubtotalFilterPlan | null;
  numericCleanColumns: string[];
  enableNumericClean: boolean;
  dateColumns: string[];
  enableDateParse: boolean;
  deduplicateBy: string[];
  enableDeduplicate: boolean;
}

export type ColumnDataType = 'string' | 'int64' | 'double' | 'decimal' | 'dateTime' | 'boolean';

export interface ProfiledColumn {
  name: string;
  originalName: string;
  dataType: ColumnDataType;
  nullable: boolean;
  uniqueCount: number;
  sampleValues: string[];
  isDateCandidate?: boolean;
  isNumericCandidate?: boolean;
  isPercentColumn?: boolean;
  isPeriodColumn?: boolean;
  roleHint?: 'date' | 'dimension' | 'measure' | 'scenario' | 'key';
}

export type SemanticRole = 'fact' | 'dim' | 'date' | 'view_switch';

export interface RawSheetData {
  tableId: string;
  fileName: string;
  sheetName: string;
  /** Raw 2D rows including top offset rows */
  matrix: unknown[][];
  /** 0-based vertical merge ranges [startRow, endRow, col] */
  verticalMerges: Array<{ startRow: number; endRow: number; col: number }>;
  encoding: string;
}

export interface CleanedTableData {
  tableId: string;
  tableName: string;
  fileName: string;
  sheetName: string;
  role: SemanticRole;
  columns: ProfiledColumn[];
  rows: Record<string, unknown>[];
  beforePreview: unknown[][];
  afterPreview: Record<string, unknown>[];
  originalRowCount: number;
  cleanedRowCount: number;
  removedSubtotalCount: number;
  deduplicatedCount: number;
}

export interface ProfiledTable {
  id: string;
  name: string;
  fileName: string;
  sheetName: string;
  fileFormat: 'xlsx' | 'xls' | 'csv';
  encoding: string;
  rowCount: number;
  columns: ProfiledColumn[];
  issues: DirtyIssue[];
  cleaningSteps: CleaningSteps;
  roleHint: SemanticRole;
  primaryKeyCandidate?: string;
  sourceMeta?: TableSourceMeta;
}

export interface CleaningPlan {
  version: '3.0';
  sourceType: 'local_files' | 'demo' | 'folder_merge' | 'database';
  createdAt: string;
  tables: ProfiledTable[];
}

export type DataExportMode = 'local_folder' | 'inline_embedded';

export type DaxRecipeName =
  // Group 1: Base aggregations & safe ratio
  | 'sum'
  | 'avg'
  | 'distinct_count'
  | 'ratio'
  // Group 2: Time intelligence
  | 'ytd'
  | 'yoy_delta'
  | 'yoy_pct'
  | 'mom_delta'
  | 'mom_pct'
  // Group 3: Budget / target variance
  | 'actual_locked'
  | 'budget_locked'
  | 'variance_delta'
  | 'variance_pct'
  | 'achievement_pct'
  // Group 4: Financial specialized
  | 'gross_profit'
  | 'gross_margin'
  | 'margin_pp_delta'
  | 'semi_additive_eop'
  | 'unit_scaled'
  // Group 5: Ranking & structure
  | 'share_of_total'
  | 'pareto_cum_pct'
  | 'topn_amount'
  // Group 6: Native SVG microcharts
  | 'svg_sparkline'
  | 'svg_variance_bar'
  // Group 7: Certified HTML Content Secure composite visuals
  | 'html_kpi_grid'
  | 'html_variance_card'
  | 'html_ranking_matrix'
  | 'html_pareto_svg'
  | 'html_sparkline_card'
  | 'html_rowspan_detail'
  // Escape hatch
  | 'raw_dax';

export type DaxRecipeGroupId =
  | 'base'
  | 'time'
  | 'variance'
  | 'financial'
  | 'ranking'
  | 'svg'
  | 'html'
  | 'custom';

export interface MeasureSpec {
  id: string;
  name: string;
  recipe: DaxRecipeName;
  group: DaxRecipeGroupId;
  args: Record<string, unknown>;
  formatString?: string;
  displayFolder?: string;
  description?: string;
  dataCategory?: string;
  enabled: boolean;
}

export interface ModelTableSpec {
  name: string;
  role: SemanticRole;
  sourceTableId?: string;
  fileName?: string;
  sheetName?: string;
  fileFormat?: 'xlsx' | 'xls' | 'csv';
  columns: Array<{
    name: string;
    dataType: ColumnDataType;
    isKey?: boolean;
    isHidden?: boolean;
    sortByColumn?: string;
    formatString?: string;
    summarizeBy?: 'none' | 'sum' | 'average' | 'distinctCount';
  }>;
  cleaningSteps?: CleaningSteps;
  /** For conformed dimensions built from multiple fact tables */
  conformedSources?: Array<{ table: string; column: string }>;
  /** For Dim_ViewSwitch */
  viewSwitchItems?: Array<{ viewId: number; viewName: string; sortOrder: number }>;
  /** Date table range */
  dateRange?: { startYear: number; endYear: number };
  /** Source metadata for folder_merge or database M generation */
  sourceMeta?: TableSourceMeta;
}

export interface RelationshipSpec {
  id: string;
  name: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  crossFilteringBehavior: 'oneDirection';
  isActive: boolean;
}

export const HTML_CONTENT_SECURE_GUID = 'htmlContent443BE3AD55E043BF878BED274D3A6865';

export type SlotVisualType =
  | 'textbox'
  | 'card'
  | 'cardVisual'
  | 'slicer'
  | 'lineChart'
  | 'clusteredBarChart'
  | 'clusteredColumnChart'
  | 'lineClusteredColumnComboChart'
  | 'tableEx'
  | 'pivotTable'
  | 'actionButton'
  | 'placeholder'
  | typeof HTML_CONTENT_SECURE_GUID;

export interface FieldRef {
  table?: string;
  column?: string;
  measure?: string;
}

export interface SlotConfig {
  visible: boolean;
  visualType?: SlotVisualType;
  title?: string;
  subtitle?: string;
  label?: string;
  action?: 'PageNavigation' | 'Back';
  targetPage?: string;
  measure?: string;
  table?: string;
  column?: string;
  category?: FieldRef;
  series?: FieldRef;
  y?: FieldRef[];
  y2?: FieldRef[];
  columns?: FieldRef[];
  measures?: string[];
  rows?: FieldRef[];
  values?: FieldRef[];
  formatOverride?: string;
  style?: 'dropdown' | 'horizontal_tile';
  /** For html_content_secure preview binding */
  htmlVariant?: 'banner' | 'variance' | 'ranking' | 'pareto' | 'sparkline' | 'detail';
  note?: string;
}

export interface TemplateSlotDef {
  slot: string;
  visualType: SlotVisualType;
  x: number;
  y: number;
  width: number;
  height: number;
  expandWidth?: number;
  style?: 'dropdown' | 'horizontal_tile';
  action?: 'PageNavigation' | 'Back';
  defaultTitle?: string;
  roleHint?: string;
  originalVisualType?: string;
  degradedReason?: string;
}

export interface TemplatePageDef {
  pageKey: string;
  displayName: string;
  width: number;
  height: number;
  hidden: boolean;
  slots: Record<string, TemplateSlotDef>;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  nameEn?: string;
  subtitle: string;
  subtitleEn?: string;
  primary: string;
  secondary: string;
  accent: string;
  positive: string;
  negative: string;
  warning: string;
  background: string;
  surface: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  dataColors: string[];
}

export interface TemplateManifest {
  id: string;
  name: string;
  displayName: string;
  displayNameEn?: string;
  description: string;
  descriptionEn?: string;
  source: 'builtin' | 'harvested';
  canvas: { width: number; height: number };
  defaultHidden?: boolean;
  requiresOnlineVisualFirstLoad?: boolean;
  autoAppendHiddenExport?: boolean;
  tags: string[];
  tagsEn?: string[];
  slots: Record<string, TemplateSlotDef>;
  pages?: TemplatePageDef[];
  harvestedThemeJson?: Record<string, unknown>;
  harvestedResources?: Array<{ name: string; mimeType: string; base64: string }>;
  harvestedWarnings?: string[];
  createdAt?: string;
}

export interface PageSpec {
  id: string;
  name: string;
  displayName: string;
  templateId: string;
  templatePageKey?: string;
  hidden: boolean;
  slots: Record<string, SlotConfig>;
}

export interface ReportBlueprint {
  version: '3.0';
  projectName: string;
  culture?: ModelCulture;
  themeId: string;
  dataMode: DataExportMode;
  extractConformedDims: boolean;
  model: {
    compatibilityLevel: 1601 | 1702;
    tables: ModelTableSpec[];
    relationships: RelationshipSpec[];
    dateTableName?: string;
    hasUdfFunctions?: boolean;
  };
  measures: MeasureSpec[];
  pages: PageSpec[];
  createdAt: string;
}

export interface GateFinding {
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  file: string;
  message: string;
}

export interface GateReport {
  scope: 'G1_STATIC_ONLY';
  status: 'PASS' | 'FAIL';
  deliveryLabel: string;
  errorCount: number;
  warningCount: number;
  checkedFiles: number;
  findings: GateFinding[];
}

export interface CompileResult {
  projectName: string;
  files: Map<string, string | Uint8Array>;
  zipBytes: Uint8Array;
  gateReport: GateReport;
  stats: {
    tableCount: number;
    relationshipCount: number;
    measureCount: number;
    pageCount: number;
    visualCount: number;
    fileCount: number;
    requiresOnlineHtmlVisual: boolean;
  };
}
