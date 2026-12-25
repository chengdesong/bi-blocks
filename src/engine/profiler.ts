import * as XLSX from 'xlsx';
import {
  type CleanedTableData,
  type CleaningPlan,
  type CleaningSteps,
  type ColumnDataType,
  type DataExportMode,
  type DirtyIssue,
  type MeasureSpec,
  type ModelCulture,
  type ModelTableSpec,
  type PageSpec,
  type ProfiledColumn,
  type ProfiledTable,
  type RawSheetData,
  type RelationshipSpec,
  type ReportBlueprint,
  type SemanticRole,
  type SlotConfig,
} from '../types/blueprint';
import { DEFAULT_SUBTOTAL_TOKENS } from './mCleaner';
import { resolveTemplate } from './templates';

const PERIOD_HEADER_PATTERNS = [
  /^\d{4}[-/年.]\d{1,2}月?$/,
  /^\d{6}$/,
  /^(?:0?[1-9]|1[0-2])月$/,
  /^Q[1-4]$/i,
  /^\d{4}Q[1-4]$/i,
  /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\s\-/]?\d{2,4}$/i,
  /^\d{4}[\s\-/](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/i,
  /^(?:FY)?\d{2,4}\s*Q[1-4]$/i,
  /^Q[1-4]\s*\d{4}$/i,
  /^M(?:0?[1-9]|1[0-2])$/i,
];

const DIRTY_TOKEN_SET = new Set(['', '-', '--', '—', 'N/A', 'NA', '#DIV/0!', '#N/A', '#VALUE!', '#REF!', 'NULL']);
const SUBTOTAL_REGEX = /合计|小计|总计|汇总|grand\s+total|sub[-\s]?total|\btotal\b|\bsummary\b/i;

import type { TableSourceMeta } from '../types/connectors';

export function sanitizeIdentifier(raw: string, fallback = 'Item'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[\s\-.()[\]/\\:]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  if (!cleaned) return fallback;
  return /^\d/.test(cleaned) ? `T_${cleaned}` : cleaned;
}

/**
 * Decodes CSV bytes trying UTF-8 BOM → strict UTF-8 → GB18030 fallback.
 */
export function decodeCsvBytes(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.slice(3)), encoding: 'utf-8-sig' };
  }
  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: strictUtf8, encoding: 'utf-8' };
  } catch {
    try {
      const gb = new TextDecoder('gb18030').decode(bytes);
      return { text: gb, encoding: 'gb18030' };
    } catch {
      return { text: new TextDecoder('utf-8').decode(bytes), encoding: 'utf-8' };
    }
  }
}

export function parseCsvMatrix(text: string): unknown[][] {
  const rows: unknown[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
}

function isPeriodHeader(name: string): boolean {
  const s = String(name ?? '').trim();
  return PERIOD_HEADER_PATTERNS.some((re) => re.test(s));
}

function parseDirtyNumber(val: unknown): { num: number | null; wasDirty: boolean; wasPercent: boolean } {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return { num: val, wasDirty: false, wasPercent: false };
  }
  if (val === null || val === undefined) return { num: null, wasDirty: false, wasPercent: false };
  const raw = String(val).replace(/\u3000/g, '').trim();
  if (!raw) return { num: null, wasDirty: false, wasPercent: false };
  const upper = raw.toUpperCase();
  if (DIRTY_TOKEN_SET.has(upper)) {
    return { num: null, wasDirty: true, wasPercent: false };
  }
  const isParenNeg = /^\([^()]+\)$/.test(raw);
  const unwrapped = isParenNeg ? raw.slice(1, -1).trim() : raw;
  const hasCur = /[,¥￥$€£]/.test(unwrapped);
  const hasPct = unwrapped.endsWith('%');
  const cleaned = unwrapped.replace(/[,¥￥$€£\s]/g, '').replace(/%$/, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    return { num: null, wasDirty: false, wasPercent: false };
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return { num: null, wasDirty: false, wasPercent: false };
  const signed = isParenNeg ? -Math.abs(parsed) : parsed;
  return {
    num: hasPct ? signed / 100 : signed,
    wasDirty: isParenNeg || hasCur || hasPct || typeof val === 'string',
    wasPercent: hasPct,
  };
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function normalizeDateString(val: unknown): string | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && val > 25000 && val < 70000) {
    // Excel serial date
    const d = new Date(Date.UTC(1899, 11, 30) + val * 86400000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const raw = String(val ?? '').trim();
  if (!raw) return null;
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(raw)) {
    const m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  const ym = raw.match(/^(\d{4})[-/年.](\d{1,2})月?$/);
  if (ym) return `${ym[1]}-${ym[2].padStart(2, '0')}-01`;
  const monYear = raw.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[\s\-/]?(\d{2,4})$/i);
  if (monYear) {
    const yr = monYear[2].length === 2 ? `20${monYear[2]}` : monYear[2];
    return `${yr}-${MONTH_MAP[monYear[1].toLowerCase()]}-01`;
  }
  const yearMon = raw.match(/^(\d{4})[\s\-/](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/i);
  if (yearMon) {
    return `${yearMon[1]}-${MONTH_MAP[yearMon[2].toLowerCase()]}-01`;
  }
  if (/^\d{6}$/.test(raw)) {
    const y = Number(raw.slice(0, 4));
    const mo = Number(raw.slice(4, 6));
    if (y >= 1990 && y <= 2099 && mo >= 1 && mo <= 12) {
      return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-01`;
    }
  }
  return null;
}

function detectHeaderRowIndex(matrix: unknown[][]): number {
  const limit = Math.min(matrix.length, 15);
  let bestIdx = 0;
  let bestScore = -1;
  for (let r = 0; r < limit; r++) {
    const row = matrix[r] ?? [];
    const nonEmpty = row.map((c) => String(c ?? '').trim()).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    const textCount = nonEmpty.filter((s) => !/^-?[\d.,¥￥$%]+$/.test(s)).length;
    const uniqueCount = new Set(nonEmpty).size;
    const longTitlePenalty = nonEmpty.some((s) => s.length > 28) ? -3 : 0;
    const score = nonEmpty.length * 2 + textCount + uniqueCount + longTitlePenalty;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return bestIdx;
}

function classifyTableRole(tableName: string, sheetName: string, columns: ProfiledColumn[], rowCount: number): SemanticRole {
  const combined = `${tableName} ${sheetName}`.toLowerCase();
  if (/主数据|字典|档案|清单|dim_|master|category|product_master|mapping/.test(combined)) {
    return 'dim';
  }
  if (/明细|台账|流水|fact_|销售|预算|成本|订单|budget|sales|order/.test(combined)) {
    return 'fact';
  }
  const hasDate = columns.some((c) => c.isDateCandidate);
  const numCols = columns.filter((c) => c.isNumericCandidate).length;
  if (hasDate && numCols >= 1) return 'fact';
  if (numCols === 0 && rowCount < 500) return 'dim';
  return 'fact';
}

function buildUniqueHeaders(rawHeaderRow: unknown[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaderRow.map((cell, idx) => {
    const base = String(cell ?? '').trim() || `Column${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function profileSheet(
  tableId: string,
  fileName: string,
  sheetName: string,
  fileFormat: 'xlsx' | 'xls' | 'csv',
  encoding: string,
  matrix: unknown[][],
  verticalMerges: Array<{ startRow: number; endRow: number; col: number }>,
): ProfiledTable {
  const headerIdx = detectHeaderRowIndex(matrix);
  const headerRow = matrix[headerIdx] ?? [];
  const headers = buildUniqueHeaders(headerRow);
  const dataRows = matrix.slice(headerIdx + 1).filter((r) => r.some((c) => String(c ?? '').trim() !== ''));

  const issues: DirtyIssue[] = [];

  // 1. Header offset
  if (headerIdx > 0) {
    issues.push({
      id: `${tableId}_header_offset`,
      type: 'header_offset',
      severity: 'warning',
      title: `Top ${headerIdx} title/note row(s) offset`,
      description: `Actual headers start at row ${headerIdx + 1}; skip the first ${headerIdx} row(s) and promote headers.`,
      affectedColumns: [],
      affectedCount: headerIdx,
      enabled: true,
    });
  }

  // 2. Merged cells (vertical merges below header row)
  const fillDownColSet = new Set<string>();
  let mergeCellRows = 0;
  for (const m of verticalMerges) {
    if (m.startRow > headerIdx && m.col < headers.length) {
      fillDownColSet.add(headers[m.col]);
      mergeCellRows += m.endRow - m.startRow;
    }
  }
  const fillDownColumns = [...fillDownColSet];
  if (fillDownColumns.length > 0) {
    issues.push({
      id: `${tableId}_merged_cells`,
      type: 'merged_cells',
      severity: 'warning',
      title: `${fillDownColumns.length} column(s) with vertical merged cells`,
      description: `Apply Table.FillDown only to grouped dimension columns (${fillDownColumns.join(', ')}).`,
      affectedColumns: fillDownColumns,
      affectedCount: mergeCellRows,
      enabled: true,
      caution: 'Confirm these columns do not contain intentional blank business values before enabling fill-down.',
    });
  }

  // 3. Wide period columns
  const periodColumns = headers.filter((h) => isPeriodHeader(h));
  const idColumns = headers.filter((h) => !isPeriodHeader(h));
  const hasWidePeriods = periodColumns.length >= 3 && idColumns.length >= 1;
  if (hasWidePeriods) {
    issues.push({
      id: `${tableId}_wide_period`,
      type: 'wide_period_columns',
      severity: 'warning',
      title: `${periodColumns.length} wide period column(s) detected`,
      description: `Unpivot dynamically via Table.UnpivotOtherColumns into Period + Value rows so future month columns refresh automatically.`,
      affectedColumns: periodColumns,
      affectedCount: periodColumns.length,
      enabled: true,
    });
  }

  // 4. Subtotal rows
  const textColIndices = headers
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => !isPeriodHeader(h))
    .filter(({ i }) => {
      const vals = dataRows.slice(0, 30).map((r) => r[i]).filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
      const textLike = vals.filter((v) => parseDirtyNumber(v).num === null && normalizeDateString(v) === null).length;
      return textLike >= Math.max(1, vals.length * 0.4);
    });

  let subtotalCount = 0;
  for (const r of dataRows) {
    const hit = textColIndices.some(({ i }) => SUBTOTAL_REGEX.test(String(r[i] ?? '').trim()));
    if (hit) subtotalCount++;
  }
  const subtotalDimCols = textColIndices.slice(0, 3).map((x) => x.h);
  if (subtotalCount > 0 && subtotalDimCols.length > 0) {
    issues.push({
      id: `${tableId}_subtotal_rows`,
      type: 'subtotal_rows',
      severity: 'critical',
      title: `${subtotalCount} total / subtotal row(s) detected`,
      description: `Filter out summary rows before loading into the model to prevent double-counting.`,
      affectedColumns: subtotalDimCols,
      affectedCount: subtotalCount,
      enabled: true,
    });
  }

  // Analyze columns (skipping subtotal rows for clean typing)
  const nonSubtotalRows = dataRows.filter(
    (r) => !textColIndices.some(({ i }) => SUBTOTAL_REGEX.test(String(r[i] ?? '').trim())),
  );

  const dirtyNumericCols: string[] = [];
  let dirtyNumericCells = 0;
  const dateCols: string[] = [];
  const profiledColumns: ProfiledColumn[] = [];

  for (let c = 0; c < headers.length; c++) {
    const name = headers[c];
    const samples = nonSubtotalRows.map((r) => r[c]).filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    let dateHits = 0;
    let numHits = 0;
    let dirtyHits = 0;
    let pctHits = 0;
    const uniqueSet = new Set<string>();

    for (const v of samples) {
      uniqueSet.add(String(v).trim());
      if (normalizeDateString(v) !== null) dateHits++;
      const parsed = parseDirtyNumber(v);
      if (parsed.num !== null || parsed.wasDirty) {
        if (parsed.num !== null) numHits++;
        if (parsed.wasDirty) dirtyHits++;
        if (parsed.wasPercent) pctHits++;
      }
    }

    const total = Math.max(samples.length, 1);
    const isDateHeader = /日期|时间|date|period|期间|月份/i.test(name);
    const isDate = (dateHits / total >= 0.65 && (isDateHeader || dateHits > 0)) && !isPeriodHeader(name);
    const isPct = pctHits > 0 || /率|占比|margin|ratio|pct|rate/i.test(name);
    const isNum = !isDate && (numHits + dirtyHits) / total >= 0.65 && samples.length > 0;

    if (isDate) dateCols.push(name);
    if (isNum && dirtyHits > 0) {
      dirtyNumericCols.push(name);
      dirtyNumericCells += dirtyHits;
    }

    let dataType: ColumnDataType = 'string';
    if (isDate) dataType = 'dateTime';
    else if (isNum) dataType = 'double';

    const roleHint: ProfiledColumn['roleHint'] = isDate
      ? 'date'
      : /情景|scenario|版本|type/i.test(name)
        ? 'scenario'
        : isNum
          ? 'measure'
          : 'dimension';

    profiledColumns.push({
      name,
      originalName: name,
      dataType,
      nullable: samples.length < nonSubtotalRows.length,
      uniqueCount: uniqueSet.size,
      sampleValues: [...uniqueSet].slice(0, 4),
      isDateCandidate: isDate,
      isNumericCandidate: isNum,
      isPercentColumn: isPct,
      isPeriodColumn: isPeriodHeader(name),
      roleHint,
    });
  }

  // 5. Dirty numeric columns
  if (dirtyNumericCols.length > 0) {
    issues.push({
      id: `${tableId}_dirty_numeric`,
      type: 'dirty_numeric_columns',
      severity: 'warning',
      title: `${dirtyNumericCols.length} column(s) with text-formatted numbers (${dirtyNumericCells} cells)`,
      description: `Auto-clean currency symbols ($/€/£/¥), accounting negatives (1,250), thousands separators, percents, and tokens like "-" / "N/A" / "#DIV/0!".`,
      affectedColumns: dirtyNumericCols,
      affectedCount: dirtyNumericCells,
      enabled: true,
    });
  }

  // 6. Date columns
  if (dateCols.length > 0) {
    issues.push({
      id: `${tableId}_date_columns`,
      type: 'date_columns',
      severity: 'info',
      title: `${dateCols.length} date / period column(s) detected`,
      description: `Standardize as Date type and auto-link to a shared Dim_Date table.`,
      affectedColumns: dateCols,
      affectedCount: dateCols.length,
      enabled: true,
    });
  }

  // Role classification & 7. Duplicate key check
  const safeBaseName = sanitizeIdentifier(sheetName || fileName.replace(/\.[^.]+$/, ''), 'Table');
  const roleHint = classifyTableRole(safeBaseName, sheetName, profiledColumns, nonSubtotalRows.length);
  const firstDimCol = profiledColumns.find((c) => c.roleHint === 'dimension' || c.roleHint === 'key');
  const primaryKeyCandidate = firstDimCol?.name;

  let dupCount = 0;
  if (primaryKeyCandidate) {
    const keyIdx = headers.indexOf(primaryKeyCandidate);
    const seenKeys = new Set<string>();
    for (const r of nonSubtotalRows) {
      const k = String(r[keyIdx] ?? '').trim();
      if (!k) continue;
      if (seenKeys.has(k)) dupCount++;
      else seenKeys.add(k);
    }
  }

  if (dupCount > 0 && primaryKeyCandidate) {
    const isDim = roleHint === 'dim';
    issues.push({
      id: `${tableId}_duplicate_keys`,
      type: 'duplicate_keys',
      severity: isDim ? 'critical' : 'info',
      title: isDim
        ? `Dimension key "${primaryKeyCandidate}" has ${dupCount} duplicate(s)`
        : `Fact column "${primaryKeyCandidate}" has ${dupCount} repeated value(s) (protected)`,
      description: isDim
        ? `Default-enable Table.Distinct on dimension tables (keeping first row) so 1:* relationships validate.`
        : `Fact tables legitimately repeat dimension keys; silent deduplication is blocked to prevent under-counting revenue/costs.`,
      affectedColumns: [primaryKeyCandidate],
      affectedCount: dupCount,
      enabled: isDim,
      caution: isDim ? undefined : 'If this sheet is actually a master/dimension table, switch its role to Dimension in the next step.',
    });
  }

  const tableName = roleHint === 'dim' ? `Dim_${safeBaseName}` : `Fact_${safeBaseName}`;

  const hasCjkHeaders = /[\u4e00-\u9fff]/.test(headers.join(''));
  const cleaningSteps: CleaningSteps = {
    headerOffset: headerIdx,
    enableHeaderOffset: headerIdx > 0,
    fillDownColumns,
    enableFillDown: fillDownColumns.length > 0,
    unpivot: hasWidePeriods
      ? {
          enabled: true,
          idColumns,
          periodColumns,
          attributeName: hasCjkHeaders ? '期间' : 'Period',
          valueName: hasCjkHeaders ? '数值' : 'Value',
        }
      : null,
    subtotalFilter:
      subtotalCount > 0 && subtotalDimCols.length > 0
        ? {
            enabled: true,
            dimensionColumns: subtotalDimCols,
            tokens: [...DEFAULT_SUBTOTAL_TOKENS],
            matchedRowCount: subtotalCount,
          }
        : null,
    numericCleanColumns: dirtyNumericCols,
    enableNumericClean: dirtyNumericCols.length > 0,
    dateColumns: dateCols,
    enableDateParse: dateCols.length > 0,
    deduplicateBy: primaryKeyCandidate ? [primaryKeyCandidate] : [],
    enableDeduplicate: roleHint === 'dim' && dupCount > 0,
  };

  return {
    id: tableId,
    name: tableName,
    fileName,
    sheetName,
    fileFormat,
    encoding,
    rowCount: nonSubtotalRows.length,
    columns: profiledColumns,
    issues,
    cleaningSteps,
    roleHint,
    primaryKeyCandidate,
  };
}

export function profileRawSheets(
  sheets: Array<{
    fileName: string;
    sheetName: string;
    fileFormat: 'xlsx' | 'xls' | 'csv';
    encoding: string;
    matrix: unknown[][];
    verticalMerges: Array<{ startRow: number; endRow: number; col: number }>;
    sourceMeta?: TableSourceMeta;
  }>,
  sourceType: CleaningPlan['sourceType'] = 'demo',
): { plan: CleaningPlan; rawTables: Record<string, RawSheetData> } {
  const tables: ProfiledTable[] = [];
  const rawTables: Record<string, RawSheetData> = {};
  let seq = 1;

  for (const s of sheets) {
    if (s.matrix.length === 0) continue;
    const tableId = `tbl_${seq++}`;
    rawTables[tableId] = {
      tableId,
      fileName: s.fileName,
      sheetName: s.sheetName,
      matrix: s.matrix,
      verticalMerges: s.verticalMerges,
      encoding: s.encoding,
    };
    const profiled = profileSheet(tableId, s.fileName, s.sheetName, s.fileFormat, s.encoding, s.matrix, s.verticalMerges);
    if (s.sourceMeta) {
      profiled.sourceMeta = s.sourceMeta;
    }
    tables.push(profiled);
  }

  return {
    plan: {
      version: '3.0',
      sourceType,
      createdAt: new Date().toISOString(),
      tables,
    },
    rawTables,
  };
}

export function profileUploadedFiles(
  files: Array<{ name: string; bytes: Uint8Array }>,
  sourceType: 'local_files' | 'demo' = 'local_files',
): { plan: CleaningPlan; rawTables: Record<string, RawSheetData> } {
  const tables: ProfiledTable[] = [];
  const rawTables: Record<string, RawSheetData> = {};
  let seq = 1;

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'csv') {
      const { text, encoding } = decodeCsvBytes(file.bytes);
      const matrix = parseCsvMatrix(text);
      if (matrix.length === 0) continue;
      const sheetName = file.name.replace(/\.[^.]+$/, '');
      const tableId = `tbl_${seq++}`;
      rawTables[tableId] = {
        tableId,
        fileName: file.name,
        sheetName,
        matrix,
        verticalMerges: [],
        encoding,
      };
      tables.push(profileSheet(tableId, file.name, sheetName, 'csv', encoding, matrix, []));
    } else if (ext === 'xlsx' || ext === 'xls') {
      const wb = XLSX.read(file.bytes, { type: 'array', cellDates: false });
      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws) continue;
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: '',
          raw: true,
        });
        if (matrix.length < 2) continue;
        const merges = (ws['!merges'] ?? [])
          .filter((m) => m.e.r > m.s.r)
          .map((m) => ({ startRow: m.s.r, endRow: m.e.r, col: m.s.c }));
        const tableId = `tbl_${seq++}`;
        rawTables[tableId] = {
          tableId,
          fileName: file.name,
          sheetName,
          matrix,
          verticalMerges: merges,
          encoding: 'utf-8',
        };
        tables.push(
          profileSheet(tableId, file.name, sheetName, ext as 'xlsx' | 'xls', 'utf-8', matrix, merges),
        );
      }
    }
  }

  return {
    plan: {
      version: '3.0',
      sourceType,
      createdAt: new Date().toISOString(),
      tables,
    },
    rawTables,
  };
}

export function applyCleaningStepsToRows(
  raw: RawSheetData,
  steps: CleaningSteps,
  role: SemanticRole,
): {
  columns: ProfiledColumn[];
  rows: Record<string, unknown>[];
  beforePreview: unknown[][];
  afterPreview: Record<string, unknown>[];
  removedSubtotalCount: number;
  deduplicatedCount: number;
} {
  const beforePreview = raw.matrix.slice(0, 12);
  const offset = steps.enableHeaderOffset ? steps.headerOffset : 0;
  const headerRow = raw.matrix[offset] ?? [];
  const headers = buildUniqueHeaders(headerRow);
  const workingRows: unknown[][] = raw.matrix
    .slice(offset + 1)
    .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
    .map((r) => headers.map((_, idx) => r[idx] ?? ''));

  // 1. FillDown on confirmed columns
  if (steps.enableFillDown && steps.fillDownColumns.length > 0) {
    for (const colName of steps.fillDownColumns) {
      const colIdx = headers.indexOf(colName);
      if (colIdx < 0) continue;
      let lastVal: unknown = '';
      for (const row of workingRows) {
        const cur = row[colIdx];
        if (cur === null || cur === undefined || String(cur).trim() === '') {
          if (String(lastVal ?? '').trim() !== '') {
            row[colIdx] = lastVal;
          }
        } else {
          lastVal = cur;
        }
      }
    }
  }

  // 2. Filter subtotal rows
  let removedSubtotalCount = 0;
  let filteredRows = workingRows;
  if (steps.subtotalFilter?.enabled && steps.subtotalFilter.dimensionColumns.length > 0) {
    const tokens = (steps.subtotalFilter.tokens.length > 0 ? steps.subtotalFilter.tokens : DEFAULT_SUBTOTAL_TOKENS).map((t) =>
      t.toLowerCase(),
    );
    const dimIndices = steps.subtotalFilter.dimensionColumns.map((c) => headers.indexOf(c)).filter((i) => i >= 0);
    filteredRows = [];
    for (const row of workingRows) {
      const isSubtotal = dimIndices.some((idx) => {
        const v = String(row[idx] ?? '').trim().toLowerCase();
        return v !== '' && tokens.some((tok) => v.includes(tok));
      });
      if (isSubtotal) removedSubtotalCount++;
      else filteredRows.push(row);
    }
  }

  // Convert to object rows + optional unpivot
  let finalHeaders = headers;
  let objRows: Record<string, unknown>[];

  if (steps.unpivot?.enabled && steps.unpivot.periodColumns.length > 0) {
    const idCols = steps.unpivot.idColumns.filter((c) => headers.includes(c));
    const periodCols = headers.filter((h) => !idCols.includes(h));
    const attrName = steps.unpivot.attributeName || '期间';
    const valName = steps.unpivot.valueName || '数值';
    finalHeaders = [...idCols, attrName, valName];
    objRows = [];
    for (const row of filteredRows) {
      const base: Record<string, unknown> = {};
      for (const ic of idCols) {
        base[ic] = row[headers.indexOf(ic)];
      }
      for (const pc of periodCols) {
        const val = row[headers.indexOf(pc)];
        if (val === null || val === undefined || String(val).trim() === '') continue;
        objRows.push({
          ...base,
          [attrName]: pc,
          [valName]: val,
        });
      }
    }
  } else {
    objRows = filteredRows.map((row) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        obj[h] = row[i];
      });
      return obj;
    });
  }

  // 3. Clean numeric columns
  const numColsToClean = new Set<string>(steps.enableNumericClean ? steps.numericCleanColumns : []);
  if (steps.unpivot?.enabled) {
    numColsToClean.add(steps.unpivot.valueName || '数值');
  }
  const percentCols = new Set<string>();
  for (const colName of numColsToClean) {
    if (!finalHeaders.includes(colName)) continue;
    for (const row of objRows) {
      const parsed = parseDirtyNumber(row[colName]);
      if (parsed.wasPercent) percentCols.add(colName);
      if (parsed.num !== null || parsed.wasDirty) {
        row[colName] = parsed.num;
      }
    }
  }

  // 4. Parse date columns
  const dateColsToClean = new Set<string>(steps.enableDateParse ? steps.dateColumns : []);
  if (steps.unpivot?.enabled) {
    dateColsToClean.add(steps.unpivot.attributeName || '期间');
  }
  for (const colName of dateColsToClean) {
    if (!finalHeaders.includes(colName)) continue;
    for (const row of objRows) {
      const norm = normalizeDateString(row[colName]);
      if (norm !== null) row[colName] = norm;
    }
  }

  // 5. Deduplicate keys (STRICT SAFETY RULE: Fact tables NEVER deduplicate!)
  let deduplicatedCount = 0;
  if (role === 'dim' && steps.enableDeduplicate && steps.deduplicateBy.length > 0) {
    const keyCols = steps.deduplicateBy.filter((c) => finalHeaders.includes(c));
    if (keyCols.length > 0) {
      const seen = new Set<string>();
      const kept: Record<string, unknown>[] = [];
      for (const row of objRows) {
        const key = keyCols.map((k) => String(row[k] ?? '').trim()).join('||');
        if (key && seen.has(key)) {
          deduplicatedCount++;
        } else {
          if (key) seen.add(key);
          kept.push(row);
        }
      }
      objRows = kept;
    }
  }

  // Re-infer final column types from cleaned rows
  const columns: ProfiledColumn[] = finalHeaders.map((name) => {
    const vals = objRows.map((r) => r[name]).filter((v) => v !== null && v !== undefined && v !== '');
    const uniq = new Set(vals.map((v) => String(v)));
    const isDate =
      dateColsToClean.has(name) ||
      (vals.length > 0 && vals.filter((v) => normalizeDateString(v) !== null).length / vals.length >= 0.7);
    const isNum =
      !isDate &&
      vals.length > 0 &&
      vals.filter((v) => typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()))).length /
        vals.length >=
        0.7;

    if (isNum) {
      for (const r of objRows) {
        if (typeof r[name] === 'string' && /^-?\d+(\.\d+)?$/.test(String(r[name]).trim())) {
          r[name] = Number(String(r[name]).trim());
        }
      }
    }

    const isPct = percentCols.has(name) || /率|占比|margin|ratio|pct|rate/i.test(name);
    const dataType: ColumnDataType = isDate ? 'dateTime' : isNum ? 'double' : 'string';
    const roleHint: ProfiledColumn['roleHint'] = isDate
      ? 'date'
      : /情景|scenario|版本|type/i.test(name)
        ? 'scenario'
        : isNum
          ? 'measure'
          : 'dimension';

    return {
      name,
      originalName: name,
      dataType,
      nullable: vals.length < objRows.length,
      uniqueCount: uniq.size,
      sampleValues: [...uniq].slice(0, 4),
      isDateCandidate: isDate,
      isNumericCandidate: isNum,
      isPercentColumn: isPct,
      roleHint,
    };
  });

  return {
    columns,
    rows: objRows,
    beforePreview,
    afterPreview: objRows.slice(0, 12),
    removedSubtotalCount,
    deduplicatedCount,
  };
}

function findColumnByPattern(cols: ProfiledColumn[], pattern: RegExp, dataType?: ColumnDataType): ProfiledColumn | undefined {
  return cols.find((c) => (!dataType || c.dataType === dataType) && pattern.test(c.name));
}

/**
 * Zero-AI heuristic star-schema & blueprint generator.
 * Adapts gracefully from minimal 3-column sheets up to rich multi-sheet financial workbooks.
 */
export function buildHeuristicBlueprint(
  plan: CleaningPlan,
  cleanedTables: Record<string, CleanedTableData>,
  options: {
    projectName: string;
    templateIds?: string[];
    themeId?: string;
    dataMode?: DataExportMode;
    extractConformedDims?: boolean;
    culture?: ModelCulture;
  },
): ReportBlueprint {
  const projectName = options.projectName.trim() || 'BI_Report';
  const culture: ModelCulture = options.culture ?? 'en-US';
  const isZh = culture === 'zh-CN';
  const themeId = options.themeId || 'ocean_slate';
  const dataMode: DataExportMode = options.dataMode || 'local_folder';
  const extractConformedDims = options.extractConformedDims ?? true;
  const templateIds = options.templateIds && options.templateIds.length > 0 ? options.templateIds : ['executive_overview'];

  const modelTables: ModelTableSpec[] = [];
  const relationships: RelationshipSpec[] = [];

  const allCleaned = plan.tables
    .map((pt) => ({ pt, cd: cleanedTables[pt.id] }))
    .filter((x): x is { pt: ProfiledTable; cd: CleanedTableData } => Boolean(x.cd));

  const factEntries = allCleaned.filter((x) => x.cd.role === 'fact');
  const dimEntries = allCleaned.filter((x) => x.cd.role === 'dim');

  const primaryFact = factEntries[0] ?? allCleaned[0];
  const hasDate = allCleaned.some((x) => x.cd.columns.some((c) => c.dataType === 'dateTime'));

  // Determine date range from cleaned data
  let minYear = 2024;
  let maxYear = 2026;
  if (hasDate) {
    const years: number[] = [];
    for (const { cd } of allCleaned) {
      const dateCol = cd.columns.find((c) => c.dataType === 'dateTime');
      if (!dateCol) continue;
      for (const r of cd.rows) {
        const s = String(r[dateCol.name] ?? '');
        const y = Number(s.slice(0, 4));
        if (y >= 1990 && y <= 2099) years.push(y);
      }
    }
    if (years.length > 0) {
      minYear = Math.min(...years);
      maxYear = Math.max(...years);
    }
  }

  // Push model tables
  for (const { pt, cd } of allCleaned) {
    modelTables.push({
      name: cd.tableName,
      role: cd.role,
      sourceTableId: pt.id,
      fileName: pt.fileName,
      sheetName: pt.sheetName,
      fileFormat: pt.fileFormat,
      columns: cd.columns.map((c) => ({
        name: c.name,
        dataType: c.dataType,
        isKey: cd.role === 'dim' && c.name === pt.primaryKeyCandidate,
        formatString:
          c.dataType === 'dateTime'
            ? 'yyyy-mm-dd'
            : c.isPercentColumn
              ? '0.0%'
              : c.dataType === 'double'
                ? '#,0.00'
                : undefined,
        summarizeBy: cd.role === 'fact' && c.dataType === 'double' ? 'sum' : 'none',
      })),
      cleaningSteps: pt.cleaningSteps,
      ...(pt.sourceMeta ? { sourceMeta: pt.sourceMeta } : {}),
    });
  }

  if (hasDate) {
    modelTables.push({
      name: 'Dim_Date',
      role: 'date',
      dateRange: { startYear: minYear, endYear: maxYear },
      columns: [
        { name: 'Date', dataType: 'dateTime', isKey: true, formatString: 'yyyy-mm-dd', summarizeBy: 'none' },
        { name: 'Year', dataType: 'int64', formatString: '0', summarizeBy: 'none' },
        { name: 'Quarter', dataType: 'string', summarizeBy: 'none' },
        { name: 'MonthNum', dataType: 'int64', formatString: '0', summarizeBy: 'none' },
        { name: 'YearMonth', dataType: 'string', sortByColumn: 'YearMonthSort', summarizeBy: 'none' },
        { name: 'YearMonthSort', dataType: 'int64', isHidden: true, formatString: '0', summarizeBy: 'none' },
        { name: 'MonthLabel', dataType: 'string', sortByColumn: 'MonthNum', summarizeBy: 'none' },
      ],
    });
  }

  let relSeq = 1;
  // Link fact date columns to Dim_Date
  if (hasDate) {
    for (const { cd } of factEntries) {
      const dateCol = cd.columns.find((c) => c.dataType === 'dateTime');
      if (!dateCol) continue;
      relationships.push({
        id: `rel_${relSeq++}`,
        name: `REL_${cd.tableName}_${dateCol.name}_DimDate`,
        fromTable: cd.tableName,
        fromColumn: dateCol.name,
        toTable: 'Dim_Date',
        toColumn: 'Date',
        crossFilteringBehavior: 'oneDirection',
        isActive: true,
      });
    }
  }

  // Link explicit Dim tables to Fact tables sharing the key column
  const linkedDimCols = new Set<string>();
  for (const { pt, cd: dimCd } of dimEntries) {
    const keyCol = pt.primaryKeyCandidate ?? dimCd.columns.find((c) => c.dataType === 'string')?.name;
    if (!keyCol) continue;
    for (const { cd: factCd } of factEntries) {
      if (factCd.columns.some((c) => c.name === keyCol)) {
        relationships.push({
          id: `rel_${relSeq++}`,
          name: `REL_${factCd.tableName}_${dimCd.tableName}_${sanitizeIdentifier(keyCol)}`,
          fromTable: factCd.tableName,
          fromColumn: keyCol,
          toTable: dimCd.tableName,
          toColumn: keyCol,
          crossFilteringBehavior: 'oneDirection',
          isActive: true,
        });
        linkedDimCols.add(keyCol);
      }
    }
  }

  // Optional conformed dimensions when multiple fact tables share a dimension column
  if (extractConformedDims && factEntries.length >= 2) {
    const colCounts = new Map<string, Array<{ table: string; column: string }>>();
    for (const { cd } of factEntries) {
      for (const col of cd.columns) {
        if (col.dataType !== 'string' || col.roleHint === 'scenario') continue;
        if (linkedDimCols.has(col.name)) continue;
        const list = colCounts.get(col.name) ?? [];
        list.push({ table: cd.tableName, column: col.name });
        colCounts.set(col.name, list);
      }
    }
    for (const [colName, refs] of colCounts.entries()) {
      if (refs.length < 2) continue;
      const dimName = `Dim_${sanitizeIdentifier(colName)}`;
      if (modelTables.some((t) => t.name === dimName)) continue;
      modelTables.push({
        name: dimName,
        role: 'dim',
        conformedSources: refs,
        columns: [
          { name: colName, dataType: 'string', isKey: true, summarizeBy: 'none' },
          { name: 'SortOrder', dataType: 'int64', isHidden: true, formatString: '0', summarizeBy: 'none' },
        ],
      });
      for (const r of refs) {
        relationships.push({
          id: `rel_${relSeq++}`,
          name: `REL_${r.table}_${dimName}`,
          fromTable: r.table,
          fromColumn: r.column,
          toTable: dimName,
          toColumn: colName,
          crossFilteringBehavior: 'oneDirection',
          isActive: true,
        });
      }
    }
  }

  // Add disconnected Dim_ViewSwitch if china_multiview requested
  if (templateIds.includes('china_multiview')) {
    modelTables.push({
      name: 'Dim_ViewSwitch',
      role: 'view_switch',
      viewSwitchItems: isZh
        ? [
            { viewId: 1, viewName: '综合概览', sortOrder: 1 },
            { viewId: 2, viewName: '结构排行', sortOrder: 2 },
            { viewId: 3, viewName: '偏差对比', sortOrder: 3 },
          ]
        : [
            { viewId: 1, viewName: 'Overview', sortOrder: 1 },
            { viewId: 2, viewName: 'Breakdown', sortOrder: 2 },
            { viewId: 3, viewName: 'Variance', sortOrder: 3 },
          ],
      columns: [
        { name: 'ViewId', dataType: 'int64', formatString: '0', summarizeBy: 'none' },
        { name: 'ViewName', dataType: 'string', sortByColumn: 'SortOrder', summarizeBy: 'none' },
        { name: 'SortOrder', dataType: 'int64', isHidden: true, formatString: '0', summarizeBy: 'none' },
      ],
    });
  }

  // Build adaptive DAX measures based strictly on existing columns
  const measures: MeasureSpec[] = [];
  let mSeq = 1;
  const pushM = (m: Omit<MeasureSpec, 'id' | 'enabled'>) => {
    measures.push({ ...m, id: `m_${mSeq++}`, enabled: true });
  };

  if (primaryFact) {
    const fCols = primaryFact.cd.columns;
    const fName = primaryFact.cd.tableName;
    const revCol =
      findColumnByPattern(fCols, /销售|收入|营收|金额|revenue|sales|amount/i, 'double') ??
      fCols.find((c) => c.dataType === 'double' && !c.isPercentColumn);
    const costCol = findColumnByPattern(fCols, /成本|cost|cogs/i, 'double');
    const scenarioCol = findColumnByPattern(fCols, /情景|scenario|版本/i, 'string');
    const budgetCol = findColumnByPattern(fCols, /预算|目标|budget|target/i, 'double');
    const dimCol =
      findColumnByPattern(fCols, /大区|区域|部门|产品|品类|渠道|region|product|category|channel/i, 'string') ??
      fCols.find((c) => c.dataType === 'string' && c.roleHint !== 'scenario');

    let primaryRevMeasureName = isZh ? '核心指标总额' : 'Total Revenue';
    if (revCol) {
      primaryRevMeasureName = isZh ? `总${sanitizeIdentifier(revCol.name)}` : `Total ${sanitizeIdentifier(revCol.name)}`;
      pushM({
        name: primaryRevMeasureName,
        recipe: 'sum',
        group: 'base',
        args: { table: fName, column: revCol.name },
        formatString: '#,0;(#,0);0',
        description: isZh ? `${fName}[${revCol.name}] 汇总值` : `Sum of ${fName}[${revCol.name}]`,
      });
    }

    if (costCol) {
      const costMeasureName = isZh ? `总${sanitizeIdentifier(costCol.name)}` : `Total ${sanitizeIdentifier(costCol.name)}`;
      pushM({
        name: costMeasureName,
        recipe: 'sum',
        group: 'base',
        args: { table: fName, column: costCol.name },
        formatString: '#,0;(#,0);0',
        description: isZh ? `${fName}[${costCol.name}] 汇总值` : `Sum of ${fName}[${costCol.name}]`,
      });

      if (revCol) {
        pushM({
          name: isZh ? '毛利额' : 'Gross Profit',
          recipe: 'gross_profit',
          group: 'financial',
          args: { revenueMeasure: primaryRevMeasureName, costMeasure: costMeasureName },
          formatString: '#,0;(#,0);0',
          displayFolder: isZh ? '04_财务专项' : '04_Financial_Metrics',
          description: isZh ? '收入减成本毛利额' : 'Revenue minus COGS',
        });
        pushM({
          name: isZh ? '毛利率' : 'Gross Margin %',
          recipe: 'gross_margin',
          group: 'financial',
          args: { revenueMeasure: primaryRevMeasureName, costMeasure: costMeasureName },
          formatString: '0.0%',
          description: isZh ? '毛利额占收入比例（DIVIDE安全除）' : 'Gross profit divided by revenue (safe DIVIDE)',
        });
      }
    }

    if (revCol && hasDate) {
      pushM({
        name: isZh ? '年初至今累计' : 'YTD Total',
        recipe: 'ytd',
        group: 'time',
        args: { baseMeasure: primaryRevMeasureName, dateTable: 'Dim_Date', dateColumn: 'Date' },
        formatString: '#,0;(#,0);0',
      });
      pushM({
        name: isZh ? '同比增减额' : 'YoY Delta',
        recipe: 'yoy_delta',
        group: 'time',
        args: { baseMeasure: primaryRevMeasureName, dateTable: 'Dim_Date', dateColumn: 'Date' },
        formatString: '+#,0;-#,0;0',
      });
      pushM({
        name: isZh ? '同比增长率' : 'YoY Growth %',
        recipe: 'yoy_pct',
        group: 'time',
        args: { baseMeasure: primaryRevMeasureName, dateTable: 'Dim_Date', dateColumn: 'Date' },
        formatString: '+0.0%;-0.0%;0.0%',
      });
      pushM({
        name: isZh ? '环比增长率' : 'MoM Growth %',
        recipe: 'mom_pct',
        group: 'time',
        args: { baseMeasure: primaryRevMeasureName, dateTable: 'Dim_Date', dateColumn: 'Date' },
        formatString: '+0.0%;-0.0%;0.0%',
      });
    }

    let actualMeasureName = primaryRevMeasureName;
    let budgetMeasureName: string | undefined;

    if (revCol && scenarioCol) {
      actualMeasureName = isZh ? '实际金额' : 'Actual';
      budgetMeasureName = isZh ? '预算金额' : 'Budget';
      pushM({
        name: actualMeasureName,
        recipe: 'actual_locked',
        group: 'variance',
        args: { baseMeasure: primaryRevMeasureName, scenarioTable: fName, scenarioColumn: scenarioCol.name, actualValue: 'ACTUAL' },
        formatString: '#,0;(#,0);0',
      });
      pushM({
        name: budgetMeasureName,
        recipe: 'budget_locked',
        group: 'variance',
        args: { baseMeasure: primaryRevMeasureName, scenarioTable: fName, scenarioColumn: scenarioCol.name, budgetValue: 'BUDGET' },
        formatString: '#,0;(#,0);0',
      });
    } else if (budgetCol) {
      budgetMeasureName = isZh ? `总${sanitizeIdentifier(budgetCol.name)}` : `Total ${sanitizeIdentifier(budgetCol.name)}`;
      pushM({
        name: budgetMeasureName,
        recipe: 'sum',
        group: 'base',
        args: { table: fName, column: budgetCol.name },
        formatString: '#,0;(#,0);0',
      });
    }

    const varianceDeltaName = isZh ? '预实偏差额' : 'Variance Delta';
    if (budgetMeasureName) {
      pushM({
        name: varianceDeltaName,
        recipe: 'variance_delta',
        group: 'variance',
        args: { actualMeasure: actualMeasureName, budgetMeasure: budgetMeasureName },
        formatString: '+#,0;-#,0;0',
      });
      pushM({
        name: isZh ? '预实偏差率' : 'Variance %',
        recipe: 'variance_pct',
        group: 'variance',
        args: { actualMeasure: actualMeasureName, budgetMeasure: budgetMeasureName },
        formatString: '+0.0%;-0.0%;0.0%',
      });
      pushM({
        name: isZh ? '预算达成率' : 'Attainment %',
        recipe: 'achievement_pct',
        group: 'variance',
        args: { actualMeasure: actualMeasureName, budgetMeasure: budgetMeasureName },
        formatString: '0.0%',
      });
    }

    if (dimCol && revCol) {
      pushM({
        name: isZh ? '占比' : 'Share of Total',
        recipe: 'share_of_total',
        group: 'ranking',
        args: { baseMeasure: actualMeasureName, dimTable: fName, dimColumn: dimCol.name },
        formatString: '0.0%',
      });
      pushM({
        name: isZh ? '帕累托累计占比' : 'Pareto Cumulative %',
        recipe: 'pareto_cum_pct',
        group: 'ranking',
        args: { baseMeasure: actualMeasureName, dimTable: fName, dimColumn: dimCol.name },
        formatString: '0.0%',
      });
    }

    const htmlBannerName = isZh ? 'HTML_核心横幅' : 'HTML_KPI_Banner';
    const htmlDetailName = isZh ? 'HTML_多视角明细' : 'HTML_MultiView_Detail';
    const htmlVarianceName = isZh ? 'HTML_重点偏差卡' : 'HTML_Variance_Card';
    if (templateIds.includes('china_multiview') && revCol) {
      pushM({
        name: htmlBannerName,
        recipe: 'html_kpi_grid',
        group: 'html',
        args: {
          title: isZh ? `${projectName} · 核心指标` : `${projectName} · Key Metrics`,
          measures: measures.filter((m) => m.group !== 'html').slice(0, 4).map((m) => m.name),
        },
        formatString: '@',
      });
      pushM({
        name: htmlDetailName,
        recipe: 'html_ranking_matrix',
        group: 'html',
        args: {
          title: isZh ? '多视角结构排行' : 'Multi-View Breakdown',
          dimTable: fName,
          dimColumn: dimCol?.name ?? fCols[0].name,
          valueMeasure: actualMeasureName,
        },
        formatString: '@',
      });
      pushM({
        name: htmlVarianceName,
        recipe: 'html_variance_card',
        group: 'html',
        args: {
          title: isZh ? '重点偏差速览' : 'Variance Highlights',
          actualMeasure: actualMeasureName,
          budgetMeasure: budgetMeasureName ?? actualMeasureName,
        },
        formatString: '@',
      });
    }

    // Build pages from templateIds
    const dimCols = fCols.filter((c) => c.dataType === 'string' && c.roleHint !== 'scenario');
    const primaryDim = dimCol?.name ?? dimCols[0]?.name ?? fCols[0].name;
    const secondDim = dimCols.find((c) => c.name !== primaryDim)?.name;
    const thirdDim = dimCols.find((c) => c.name !== primaryDim && c.name !== secondDim)?.name;

    const kpiPreferred = new Set([
      '实际金额', 'Actual', primaryRevMeasureName,
      '毛利额', 'Gross Profit', '毛利率', 'Gross Margin %',
      '预算达成率', 'Attainment %', '同比增长率', 'YoY Growth %',
      '预实偏差额', 'Variance Delta', '预算金额', 'Budget',
    ]);
    const kpiMeasures = measures
      .filter((m) => m.group !== 'html' && m.group !== 'svg')
      .filter((m) => kpiPreferred.has(m.name) || m.group === 'base' || m.group === 'time' || m.group === 'variance' || m.group === 'financial')
      .slice(0, 4);
    const kpiNames = kpiMeasures.map((m) => m.name);

    const pages: PageSpec[] = templateIds.map((tplId, idx) => {
      const tpl = resolveTemplate(tplId);
      const tplTitle = isZh ? tpl.displayName : (tpl.displayNameEn ?? tpl.displayName);
      const pageName = `Page_${idx + 1}_${sanitizeIdentifier(tpl.id)}`;
      const slots: Record<string, SlotConfig> = {};

      for (const [slotKey, sdef] of Object.entries(tpl.slots)) {
        if (sdef.visualType === 'textbox') {
          slots[slotKey] = {
            visible: true,
            title: slotKey === 'title_banner' ? projectName : (isZh ? (sdef.defaultTitle ?? tplTitle) : tplTitle),
            subtitle:
              slotKey === 'summary_note'
                ? (isZh
                    ? '本报表由「报表积木 · BI Blocks」确定性生成，支持切片器联动分析与多维钻取。'
                    : 'Deterministically compiled by BI Blocks — interactive slicers & multidimensional drilldown ready.')
                : (isZh ? '数据源自本地清洗模型 · 切片联动预览' : 'Powered by local cleaned model · Live slicer preview'),
          };
        } else if (sdef.visualType === 'actionButton') {
          slots[slotKey] = {
            visible: true,
            label: isZh ? (sdef.defaultTitle ?? (sdef.action === 'Back' ? '返回' : '进入页面')) : (sdef.action === 'Back' ? 'Back' : 'Open Page'),
            action: sdef.action ?? 'PageNavigation',
            targetPage: undefined,
          };
        } else if (sdef.visualType === 'slicer') {
          if (sdef.style === 'horizontal_tile') {
            slots[slotKey] = {
              visible: true,
              table: 'Dim_ViewSwitch',
              column: 'ViewName',
              style: 'horizontal_tile',
              title: isZh ? '分析视角' : 'View Switch',
            };
          } else {
            const slicerMap: Record<string, { table: string; col: string }> = {
              slicer_1: hasDate ? { table: 'Dim_Date', col: 'YearMonth' } : { table: fName, col: primaryDim },
              slicer_2: { table: fName, col: primaryDim },
              slicer_3: secondDim ? { table: fName, col: secondDim } : { table: fName, col: thirdDim ?? primaryDim },
            };
            const pick = slicerMap[slotKey];
            if (pick) {
              slots[slotKey] = { visible: true, table: pick.table, column: pick.col, style: 'dropdown', title: pick.col };
            }
          }
        } else if (sdef.visualType === 'card') {
          const kpiIdx = Number(slotKey.replace('kpi_', '')) - 1;
          const mName = kpiNames[kpiIdx];
          if (mName) {
            slots[slotKey] = { visible: true, title: mName, measure: mName };
          }
        } else if (sdef.visualType === 'lineChart') {
          slots[slotKey] = {
            visible: true,
            title: isZh ? (sdef.defaultTitle ?? '趋势走势') : (slotKey === 'trend_dual_chart' ? 'Actual vs. Budget Trend' : 'Monthly Trend'),
            category: hasDate ? { table: 'Dim_Date', column: 'YearMonth' } : { table: fName, column: primaryDim },
            y: [
              { measure: actualMeasureName },
              ...(budgetMeasureName && slotKey === 'trend_dual_chart' ? [{ measure: budgetMeasureName }] : []),
            ],
          };
        } else if (sdef.visualType === 'clusteredBarChart' || sdef.visualType === 'clusteredColumnChart') {
          slots[slotKey] = {
            visible: true,
            title: isZh ? (sdef.defaultTitle ?? '维度对比') : (slotKey === 'variance_chart' ? 'Variance by Dimension' : 'Breakdown by Dimension'),
            category: { table: fName, column: primaryDim },
            y: [{ measure: slotKey === 'variance_chart' && budgetMeasureName ? varianceDeltaName : actualMeasureName }],
          };
        } else if (sdef.visualType === 'tableEx') {
          slots[slotKey] = {
            visible: true,
            title: isZh ? (sdef.defaultTitle ?? '明细汇总表') : (tpl.id === 'detail_drillthrough' ? 'Detail Export Table' : 'Executive Summary Table'),
            columns: [
              ...(hasDate ? [{ table: 'Dim_Date', column: 'YearMonth' }] : []),
              { table: fName, column: primaryDim },
              ...(secondDim ? [{ table: fName, column: secondDim }] : []),
            ],
            measures: kpiNames.slice(0, 4),
          };
        } else if (sdef.visualType === 'pivotTable') {
          slots[slotKey] = {
            visible: true,
            title: isZh ? (sdef.defaultTitle ?? '透视分析矩阵') : 'Multidimensional Pivot Matrix',
            rows: [
              { table: fName, column: primaryDim },
              ...(secondDim ? [{ table: fName, column: secondDim }] : []),
            ],
            columns: hasDate ? [{ table: 'Dim_Date', column: 'Quarter' }] : [],
            values: kpiNames.slice(0, 3).map((m) => ({ measure: m })),
          };
        } else if (sdef.visualType === 'htmlContent443BE3AD55E043BF878BED274D3A6865') {
          const variant =
            slotKey === 'html_banner'
              ? 'banner'
              : slotKey === 'html_interactive'
                ? 'variance'
                : 'ranking';
          const mName =
            slotKey === 'html_banner'
              ? htmlBannerName
              : slotKey === 'html_interactive'
                ? htmlVarianceName
                : htmlDetailName;
          slots[slotKey] = {
            visible: true,
            title: isZh
              ? (sdef.defaultTitle ?? 'HTML 复合视图')
              : (variant === 'banner' ? 'KPI Composite Banner' : variant === 'variance' ? 'Variance Highlights' : 'Dynamic Breakdown'),
            measure: mName,
            htmlVariant: variant,
          };
        }
      }

      return {
        id: `page_${idx + 1}`,
        name: pageName,
        displayName: tplTitle,
        templateId: tpl.id,
        hidden: Boolean(tpl.defaultHidden),
        slots,
      };
    });

    // Wire cover navigation buttons to real subsequent pages
    const coverPage = pages.find((p) => p.templateId === 'cover');
    if (coverPage) {
      const targetPages = pages.filter((p) => p.id !== coverPage.id && !p.hidden);
      for (let i = 1; i <= 4; i++) {
        const navKey = `nav_${i}`;
        const target = targetPages[i - 1];
        if (target && coverPage.slots[navKey]) {
          coverPage.slots[navKey].label = isZh ? `进入 · ${target.displayName}` : `Open · ${target.displayName}`;
          coverPage.slots[navKey].targetPage = target.name;
        } else if (coverPage.slots[navKey]) {
          coverPage.slots[navKey].visible = false;
        }
      }
    }

    return {
      version: '3.0',
      projectName,
      culture,
      themeId,
      dataMode,
      extractConformedDims,
      model: {
        compatibilityLevel: 1601,
        tables: modelTables,
        relationships,
      },
      measures,
      pages,
      createdAt: new Date().toISOString(),
    };
  }

  return {
    version: '3.0',
    projectName,
    culture,
    themeId,
    dataMode,
    extractConformedDims,
    model: { compatibilityLevel: 1601, tables: modelTables, relationships },
    measures,
    pages: [],
    createdAt: new Date().toISOString(),
  };
}
