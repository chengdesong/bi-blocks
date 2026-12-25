import type { ColumnDataType } from './blueprint';

export type DbDriver = 'sqlserver' | 'postgres' | 'mysql' | 'sqlite';
export type DbSslMode = 'disable' | 'prefer' | 'require';

export interface DbConnectionProfile {
  id: string;
  name: string;
  driver: DbDriver;
  host: string;
  port: number;
  database: string;
  username: string;
  sslMode: DbSslMode;
  /** Basename only (no personal directory path) for display/reference */
  sqliteFileName?: string;
  updatedAt: string;
}

/**
 * Memory-only runtime input passed to native Tauri IPC commands.
 * NEVER persist `password` or `sqliteFilePath` into workspace JSON, blueprints, or PBIP exports.
 */
export interface DbConnectionRuntimeInput extends DbConnectionProfile {
  password?: string;
  sqliteFilePath?: string;
}

export interface DbTestResult {
  ok: boolean;
  serverVersion: string;
  elapsedMs: number;
}

export interface DbTableSummary {
  schema: string;
  name: string;
  kind: 'TABLE' | 'VIEW';
  estimatedRows?: number;
}

export interface DbQueryPreviewColumn {
  name: string;
  dbType: string;
  inferredType: ColumnDataType;
}

export interface DbQueryPreviewResult {
  columns: DbQueryPreviewColumn[];
  rows: unknown[][];
  truncated: boolean;
  elapsedMs: number;
  executedSql: string;
}

export interface FolderMergeConfig {
  folderName: string;
  filePattern: 'all' | 'xlsx' | 'csv';
  sheetName?: string;
  includeSourceFileColumn: boolean;
  sourceFileColumnName: string;
  fileCount: number;
  matchedFileNames: string[];
  schemaWarnings: string[];
}

export interface DatabaseSourceMeta {
  driver: DbDriver;
  connectionName: string;
  schema?: string;
  objectName?: string;
  customSql?: string;
  useNativeQuery?: boolean;
}

export interface TableSourceMeta {
  kind: 'file' | 'folder_merge' | 'database';
  folderMerge?: FolderMergeConfig;
  database?: DatabaseSourceMeta;
}
