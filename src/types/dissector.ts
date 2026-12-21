import type { GateReport, TemplateManifest } from './blueprint';

export interface DissectedFieldBinding {
  role: string;
  table?: string;
  column?: string;
  measure?: string;
  queryRef: string;
  resolutionStatus: 'resolved' | 'unresolved_expression';
}

export interface DissectedVisual {
  id: string;
  visualType: string;
  title?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  bindings: DissectedFieldBinding[];
  filters: string[];
  isCustomHtml: boolean;
  isCertifiedHtml: boolean;
}

export interface DissectedPage {
  id: string;
  displayName: string;
  width: number;
  height: number;
  hidden: boolean;
  visuals: DissectedVisual[];
  filters: string[];
}

export interface DissectedMeasure {
  table: string;
  name: string;
  expression: string;
  formatString?: string;
  displayFolder?: string;
  description?: string;
}

export interface DissectedTable {
  name: string;
  role: 'fact' | 'dim' | 'measures' | 'calculated' | 'unknown';
  columns: Array<{ name: string; dataType: string; isHidden?: boolean }>;
  sourceKind: 'excel_or_csv' | 'sql_database' | 'sharepoint' | 'inline_m' | 'calculated' | 'unknown';
  partitionExpression?: string;
}

export interface DissectedRelationship {
  name: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  crossFilteringBehavior: string;
  isActive: boolean;
}

export type ModelAvailability = 'full_schema' | 'layout_only_binary_pbix' | 'pbip_tmdl';

export interface DissectReport {
  sourceName: string;
  sourceFormat: 'pbip' | 'pbit' | 'pbix';
  modelAvailability: ModelAvailability;
  guidanceMessage?: string;
  pages: DissectedPage[];
  tables: DissectedTable[];
  relationships: DissectedRelationship[];
  measures: DissectedMeasure[];
  customVisuals: string[];
  referencedFields: Array<{ table: string; field: string; visualCount: number }>;
  themeName?: string;
  gateReport?: GateReport;
  stats: {
    pageCount: number;
    visualCount: number;
    tableCount: number;
    measureCount: number;
    relationshipCount: number;
  };
}

export interface HarvestViolation {
  code:
    | 'NON_CERTIFIED_HTML_VISUAL'
    | 'FORBIDDEN_HTML_TAG'
    | 'EXTERNAL_URL'
    | 'UNSANITIZABLE_PERSONAL_PATH'
    | 'IMAGE_TOO_LARGE'
    | 'INVALID_SOURCE';
  location: string;
  detail: string;
}

export interface HarvestStrippedStats {
  fieldBindingsStripped: number;
  filtersStripped: number;
  textLiteralsStripped: number;
  emailsDetected: number;
  connectionStringsDetected: number;
  personalPathsDetected: number;
}

export interface HarvestResult {
  status: 'PASS' | 'BLOCKED' | 'ERROR';
  template?: TemplateManifest;
  violations: HarvestViolation[];
  warnings: string[];
  strippedStats: HarvestStrippedStats;
  degradedVisuals: Array<{ page: string; originalType: string; mappedTo: string; reason: string }>;
}
