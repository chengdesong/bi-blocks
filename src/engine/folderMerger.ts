import * as XLSX from 'xlsx';
import type { FolderMergeConfig } from '../types/connectors';
import { decodeCsvBytes, parseCsvMatrix } from './profiler';

export interface FolderMergeFileInput {
  name: string;
  bytes: Uint8Array;
}

export interface FolderMergeOptions {
  folderName?: string;
  tableName?: string;
  filePattern?: 'all' | 'xlsx' | 'csv';
  sheetName?: string;
  includeSourceFileColumn?: boolean;
  sourceFileColumnName?: string;
}

export interface MergedSheetInput {
  fileName: string;
  sheetName: string;
  fileFormat: 'xlsx' | 'xls' | 'csv';
  encoding: string;
  matrix: unknown[][];
  verticalMerges: Array<{ startRow: number; endRow: number; col: number }>;
}

export interface FolderMergeResult {
  sheet: MergedSheetInput;
  config: FolderMergeConfig;
  skippedFiles: string[];
}

function baseFileName(rawPath: string): string {
  const parts = rawPath.split(/[\\/]/);
  return parts[parts.length - 1] || rawPath;
}

function isTransientFile(name: string): boolean {
  const base = baseFileName(name);
  return (
    base.startsWith('~$') ||
    base.startsWith('._') ||
    base === '.DS_Store' ||
    base.toLowerCase() === 'thumbs.db'
  );
}

function matchesPattern(name: string, pattern: 'all' | 'xlsx' | 'csv'): boolean {
  const ext = baseFileName(name).split('.').pop()?.toLowerCase() ?? '';
  if (pattern === 'xlsx') return ext === 'xlsx' || ext === 'xls';
  if (pattern === 'csv') return ext === 'csv';
  return ext === 'xlsx' || ext === 'xls' || ext === 'csv';
}

function readSingleFileMatrix(
  file: FolderMergeFileInput,
  preferredSheet?: string,
): { matrix: unknown[][]; encoding: string; format: 'xlsx' | 'xls' | 'csv'; sheetName: string } | null {
  const base = baseFileName(file.name);
  const ext = base.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'csv') {
    const { text, encoding } = decodeCsvBytes(file.bytes);
    const matrix = parseCsvMatrix(text);
    if (matrix.length < 2) return null;
    return { matrix, encoding, format: 'csv', sheetName: preferredSheet?.trim() || base.replace(/\.[^.]+$/, '') };
  }
  if (ext === 'xlsx' || ext === 'xls') {
    const wb = XLSX.read(file.bytes, { type: 'array', cellDates: false });
    const targetSheet =
      preferredSheet && wb.SheetNames.includes(preferredSheet)
        ? preferredSheet
        : wb.SheetNames[0];
    if (!targetSheet) return null;
    const ws = wb.Sheets[targetSheet];
    if (!ws) return null;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: true,
    });
    if (matrix.length < 2) return null;
    return { matrix, encoding: 'utf-8', format: ext as 'xlsx' | 'xls', sheetName: targetSheet };
  }
  return null;
}

function normalizeHeaderRow(row: unknown[]): string[] {
  return row.map((cell, idx) => {
    const trimmed = String(cell ?? '').trim();
    return trimmed || `Column${idx + 1}`;
  });
}

/**
 * Merges multiple CSV/XLSX files from a folder into one unified sheet matrix
 * while preserving column order, reporting schema drift, and optionally tagging SourceFile.
 */
export function mergeFolderFilesToSheet(
  files: FolderMergeFileInput[],
  options: FolderMergeOptions = {},
): FolderMergeResult {
  const filePattern = options.filePattern ?? 'all';
  const includeSourceFileColumn = options.includeSourceFileColumn ?? true;
  const sourceFileColumnName = (options.sourceFileColumnName ?? 'SourceFile').trim() || 'SourceFile';
  const folderName = (options.folderName ?? 'DataFolder').trim() || 'DataFolder';
  const tableName = (options.tableName ?? folderName).trim() || folderName;

  const skippedFiles: string[] = [];
  const matchedFileNames: string[] = [];
  const schemaWarnings: string[] = [];

  const unifiedHeaders: string[] = [];
  const unifiedSet = new Set<string>();
  const dataRows: Record<string, unknown>[] = [];
  let chosenFormat: 'xlsx' | 'xls' | 'csv' = 'csv';
  let chosenEncoding = 'utf-8';
  let chosenSheetName = options.sheetName?.trim() || tableName;

  // Deterministic ordering by filename
  const sorted = [...files].sort((a, b) => baseFileName(a.name).localeCompare(baseFileName(b.name)));

  for (const file of sorted) {
    const base = baseFileName(file.name);
    if (isTransientFile(base) || !matchesPattern(base, filePattern)) {
      skippedFiles.push(base);
      continue;
    }

    const parsed = readSingleFileMatrix(file, options.sheetName);
    if (!parsed || parsed.matrix.length < 2) {
      skippedFiles.push(base);
      continue;
    }

    if (matchedFileNames.length === 0) {
      chosenFormat = parsed.format;
      chosenEncoding = parsed.encoding;
      chosenSheetName = options.sheetName?.trim() || parsed.sheetName;
    } else if (parsed.format !== chosenFormat) {
      chosenFormat = 'xlsx';
    }

    const headers = normalizeHeaderRow(parsed.matrix[0] ?? []);
    const headerSet = new Set(headers);

    if (unifiedHeaders.length === 0) {
      for (const h of headers) {
        if (!unifiedSet.has(h)) {
          unifiedHeaders.push(h);
          unifiedSet.add(h);
        }
      }
    } else {
      const missing = unifiedHeaders.filter((h) => !headerSet.has(h));
      const extra = headers.filter((h) => !unifiedSet.has(h));
      if (missing.length > 0) {
        schemaWarnings.push(`${base}: missing column(s) [${missing.join(', ')}]`);
      }
      if (extra.length > 0) {
        schemaWarnings.push(`${base}: extra column(s) [${extra.join(', ')}]`);
        for (const h of extra) {
          unifiedHeaders.push(h);
          unifiedSet.add(h);
        }
      }
    }

    for (let r = 1; r < parsed.matrix.length; r++) {
      const rowArr = parsed.matrix[r] ?? [];
      const hasAnyValue = rowArr.some((v) => v !== null && v !== undefined && String(v).trim() !== '');
      if (!hasAnyValue) continue;
      const obj: Record<string, unknown> = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = rowArr[c] ?? '';
      }
      if (includeSourceFileColumn) {
        obj[sourceFileColumnName] = base;
      }
      dataRows.push(obj);
    }

    matchedFileNames.push(base);
  }

  if (matchedFileNames.length === 0) {
    throw new Error(`No readable ${filePattern === 'all' ? 'CSV/XLSX' : filePattern.toUpperCase()} files found in folder "${folderName}".`);
  }

  const finalHeaders = includeSourceFileColumn
    ? [sourceFileColumnName, ...unifiedHeaders.filter((h) => h !== sourceFileColumnName)]
    : [...unifiedHeaders];

  const matrix: unknown[][] = [
    finalHeaders,
    ...dataRows.map((row) => finalHeaders.map((h) => row[h] ?? '')),
  ];

  const config: FolderMergeConfig = {
    folderName,
    filePattern,
    sheetName: options.sheetName?.trim() || undefined,
    includeSourceFileColumn,
    sourceFileColumnName,
    fileCount: matchedFileNames.length,
    matchedFileNames,
    schemaWarnings,
  };

  return {
    sheet: {
      fileName: folderName,
      sheetName: chosenSheetName,
      fileFormat: chosenFormat,
      encoding: chosenEncoding,
      matrix,
      verticalMerges: [],
    },
    config,
    skippedFiles,
  };
}
