import type { CleaningSteps, ColumnDataType, ModelCulture, ProfiledColumn, ProfiledTable } from '../types/blueprint';
import type { DatabaseSourceMeta, FolderMergeConfig } from '../types/connectors';

export const DATA_FOLDER_PLACEHOLDER = 'DATA_FOLDER_PATH';
export const DB_SERVER_PLACEHOLDER = 'DB_SERVER_HOST';
export const DB_NAME_PLACEHOLDER = 'DB_DATABASE_NAME';
export const SQLITE_DSN_PLACEHOLDER = 'SQLITE_ODBC_DSN';

export const DEFAULT_SUBTOTAL_TOKENS = [
  '合计',
  '小计',
  '总计',
  '汇总',
  'grand total',
  'sub-total',
  'subtotal',
  'total',
  'summary',
];

function mStr(value: string): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function mList(items: string[]): string {
  return `{${items.map(mStr).join(', ')}}`;
}

function mIdentEscape(name: string): string {
  return String(name).replace(/"/g, '""');
}

function mTypeFor(dataType: ColumnDataType | string): string {
  switch (dataType) {
    case 'int64':
      return 'Int64.Type';
    case 'double':
    case 'decimal':
    case 'number':
      return 'type number';
    case 'dateTime':
    case 'date':
      return 'type date';
    case 'boolean':
      return 'type logical';
    default:
      return 'type text';
  }
}

function mLiteral(value: unknown, dataType: ColumnDataType | string): string {
  if (value === null || value === undefined || value === '') return 'null';
  if (dataType === 'int64' || dataType === 'double' || dataType === 'decimal' || dataType === 'number') {
    const num = Number(value);
    if (!Number.isFinite(num)) return 'null';
    if (dataType === 'int64') return String(Math.round(num));
    return Number.isInteger(num) ? String(num) : String(num);
  }
  if (dataType === 'dateTime' || dataType === 'date') {
    const s = String(value).trim().slice(0, 10).replace(/\//g, '-');
    const parts = s.split('-');
    if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
      return `#date(${Number(parts[0])}, ${Number(parts[1])}, ${Number(parts[2])})`;
    }
    if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) {
      return `#date(${Number(parts[0])}, ${Number(parts[1])}, 1)`;
    }
    return 'null';
  }
  if (dataType === 'boolean') {
    return value ? 'true' : 'false';
  }
  return mStr(String(value));
}

/**
 * Generates Desktop-verified inline M table syntax using `#table({"Col"}, {...})`
 * followed by `Table.TransformColumnTypes`. Never uses invalid `type table [...]`.
 */
export function buildInlineTableM(
  columns: Array<Pick<ProfiledColumn, 'name' | 'dataType'>>,
  rows: Array<Record<string, unknown>>,
): string {
  const colNames = mList(columns.map((c) => c.name));
  const typePairs = columns.map((c) => `{${mStr(c.name)}, ${mTypeFor(c.dataType)}}`).join(', ');
  const rowLines = rows.map((row) => {
    const vals = columns.map((c) => mLiteral(row[c.name], c.dataType)).join(', ');
    return `            {${vals}}`;
  });
  const body = rowLines.length > 0 ? `{\n${rowLines.join(',\n')}\n        }` : '{}';
  return [
    'let',
    '    Raw = #table(',
    `        ${colNames},`,
    `        ${body}`,
    '    ),',
    `    Typed = Table.TransformColumnTypes(Raw, {${typePairs}})`,
    'in',
    '    Typed',
  ].join('\n');
}

export function buildDimDateM(startYear = 2024, endYear = 2027, culture: ModelCulture = 'en-US'): string {
  const monthLabelExpr =
    culture === 'zh-CN'
      ? 'Number.ToText(Date.Month([Date])) & "月"'
      : 'Date.ToText([Date], "MMM", "en-US")';
  return [
    'let',
    `    StartDate = #date(${Math.trunc(startYear)}, 1, 1),`,
    `    EndDate = #date(${Math.trunc(endYear)}, 12, 31),`,
    '    DayCount = Duration.Days(EndDate - StartDate) + 1,',
    '    DateList = List.Dates(StartDate, DayCount, #duration(1, 0, 0, 0)),',
    '    BaseTable = Table.FromList(DateList, Splitter.SplitByNothing(), {"Date"}, null, ExtraValues.Error),',
    '    TypedDate = Table.TransformColumnTypes(BaseTable, {{"Date", type date}}),',
    '    AddYear = Table.AddColumn(TypedDate, "Year", each Date.Year([Date]), Int64.Type),',
    '    AddQuarter = Table.AddColumn(AddYear, "Quarter", each "Q" & Number.ToText(Date.QuarterOfYear([Date])), type text),',
    '    AddMonthNum = Table.AddColumn(AddQuarter, "MonthNum", each Date.Month([Date]), Int64.Type),',
    '    AddYearMonth = Table.AddColumn(AddMonthNum, "YearMonth", each Date.ToText([Date], "yyyy-MM"), type text),',
    '    AddYearMonthSort = Table.AddColumn(AddYearMonth, "YearMonthSort", each Date.Year([Date]) * 100 + Date.Month([Date]), Int64.Type),',
    `    AddMonthLabel = Table.AddColumn(AddYearMonthSort, "MonthLabel", each ${monthLabelExpr}, type text)`,
    'in',
    '    AddMonthLabel',
  ].join('\n');
}

export function buildConformedDimM(
  sourceRefs: Array<{ table: string; column: string }>,
  keyColumn: string,
  includeSortOrder = true,
): string {
  const steps: string[] = ['let'];
  const parts: string[] = [];

  sourceRefs.forEach((ref, idx) => {
    const varName = `Part${idx + 1}`;
    const tblRef = `#"${mIdentEscape(ref.table)}"`;
    if (ref.column === keyColumn) {
      steps.push(`    ${varName} = Table.SelectColumns(${tblRef}, {${mStr(ref.column)}}),`);
    } else {
      steps.push(
        `    ${varName} = Table.RenameColumns(Table.SelectColumns(${tblRef}, {${mStr(ref.column)}}), {{${mStr(ref.column)}, ${mStr(keyColumn)}}}),`,
      );
    }
    parts.push(varName);
  });

  steps.push(parts.length === 1 ? `    Combined = ${parts[0]},` : `    Combined = Table.Combine({${parts.join(', ')}}),`);
  steps.push(
    `    Cleaned = Table.SelectRows(Combined, each Record.Field(_, ${mStr(keyColumn)}) <> null and Text.Trim(Text.From(Record.Field(_, ${mStr(keyColumn)}))) <> ""),`,
  );
  steps.push(`    DistinctKeys = Table.Distinct(Cleaned, {${mStr(keyColumn)}}),`);
  steps.push(`    Sorted = Table.Sort(DistinctKeys, {{${mStr(keyColumn)}, Order.Ascending}}),`);
  if (includeSortOrder) {
    steps.push('    Indexed = Table.AddIndexColumn(Sorted, "SortOrder", 1, 1, Int64.Type),');
    steps.push(`    Typed = Table.TransformColumnTypes(Indexed, {{${mStr(keyColumn)}, type text}, {"SortOrder", Int64.Type}})`);
  } else {
    steps.push(`    Typed = Table.TransformColumnTypes(Sorted, {{${mStr(keyColumn)}, type text}})`);
  }
  steps.push('in', '    Typed');
  return steps.join('\n');
}

export function buildViewSwitchM(
  views: Array<{ viewId: number; viewName: string; sortOrder: number }>,
): string {
  return buildInlineTableM(
    [
      { name: 'ViewId', dataType: 'int64' },
      { name: 'ViewName', dataType: 'string' },
      { name: 'SortOrder', dataType: 'int64' },
    ],
    views.map((v) => ({
      ViewId: v.viewId,
      ViewName: v.viewName,
      SortOrder: v.sortOrder,
    })),
  );
}

function buildNumericCleanFn(isPercent: boolean): string {
  const scaleExpr = isPercent
    ? 'try Number.From(vNoPct) / 100 otherwise null'
    : 'try Number.From(vNoPct) otherwise null';
  return [
    'each let',
    'vRaw = if _ = null then "" else Text.Trim(Text.From(_)),',
    'vNoFull = Text.Replace(vRaw, Character.FromNumber(12288), ""),',
    'vNoSpace = Text.Replace(vNoFull, " ", ""),',
    'vIsParenNeg = Text.StartsWith(vNoSpace, "(") and Text.EndsWith(vNoSpace, ")"),',
    'vSigned = if vIsParenNeg then "-" & Text.Middle(vNoSpace, 1, Text.Length(vNoSpace) - 2) else vNoSpace,',
    'vUpper = Text.Upper(vSigned),',
    'vIsBad = List.Contains({"", "-", "--", "—", "N/A", "NA", "#DIV/0!", "#N/A", "#VALUE!", "#REF!"}, vUpper),',
    'vNoCur = Text.Replace(Text.Replace(Text.Replace(Text.Replace(Text.Replace(Text.Replace(vSigned, ",", ""), "¥", ""), "￥", ""), "$", ""), "€", ""), "£", ""),',
    'vHasPct = Text.EndsWith(vNoCur, "%"),',
    'vNoPct = if vHasPct then Text.Start(vNoCur, Text.Length(vNoCur) - 1) else vNoCur,',
    `vNum = if vIsBad then null else if vHasPct then (try Number.From(vNoPct) / 100 otherwise null) else (${scaleExpr})`,
    'in vNum',
  ].join(' ');
}

function buildPeriodToDateFn(): string {
  return [
    'each let',
    'vRaw = _,',
    'vTxt = if vRaw = null then "" else Text.Trim(Text.From(vRaw)),',
    'vNorm = Text.Replace(Text.Replace(Text.Replace(vTxt, "年", "-"), "月", ""), "/", "-"),',
    'vDate = if vRaw is date then vRaw else if vRaw is datetime then Date.From(vRaw)',
    'else if Text.Length(vNorm) = 6 and (try Int64.From(vNorm) otherwise null) <> null then #date(Number.From(Text.Start(vNorm, 4)), Number.From(Text.End(vNorm, 2)), 1)',
    'else if Text.Contains(vNorm, "-") and List.Count(Text.Split(vNorm, "-")) = 2 then (try #date(Number.From(Text.Split(vNorm, "-"){0}), Number.From(Text.Split(vNorm, "-"){1}), 1) otherwise null)',
    'else (try Date.FromText(vNorm) otherwise null)',
    'in vDate',
  ].join(' ');
}

/**
 * Generates portable local-folder Power Query M script mirroring all enabled dirty-data cleaning steps.
 * Uses DataFolder parameter placeholder + relative filename — zero hardcoded personal absolute paths.
 */
export function buildCleanedLocalFileM(table: ProfiledTable, steps: CleaningSteps): string {
  const lines: string[] = ['let'];
  const filePathExpr = `DataFolder & "\\\\" & ${mStr(table.fileName)}`;

  if (table.fileFormat === 'csv') {
    const enc = table.encoding.toLowerCase().includes('gb') ? 936 : 65001;
    lines.push(
      `    Source = Csv.Document(File.Contents(${filePathExpr}), [Delimiter=",", Encoding=${enc}, QuoteStyle=QuoteStyle.Csv]),`,
    );
  } else {
    lines.push(`    Workbook = Excel.Workbook(File.Contents(${filePathExpr}), null, true),`);
    lines.push(`    Source = Workbook{[Item=${mStr(table.sheetName)},Kind="Sheet"]}[Data],`);
  }

  let prev = 'Source';

  // Step 1: header offset + promote headers
  if (steps.enableHeaderOffset && steps.headerOffset > 0) {
    lines.push(`    Skipped = Table.Skip(${prev}, ${steps.headerOffset}),`);
    prev = 'Skipped';
  }
  lines.push(`    Promoted = Table.PromoteHeaders(${prev}, [PromoteAllScalars=true]),`);
  prev = 'Promoted';

  // Step 2: FillDown ONLY on confirmed merged dimension columns
  if (steps.enableFillDown && steps.fillDownColumns.length > 0) {
    lines.push(`    Filled = Table.FillDown(${prev}, ${mList(steps.fillDownColumns)}),`);
    prev = 'Filled';
  }

  // Step 3: Filter subtotal/total rows
  if (steps.subtotalFilter?.enabled && steps.subtotalFilter.dimensionColumns.length > 0) {
    const tokens = steps.subtotalFilter.tokens.length > 0 ? steps.subtotalFilter.tokens : DEFAULT_SUBTOTAL_TOKENS;
    const tokenList = mList(tokens.map((t) => t.toLowerCase()));
    const predicates = steps.subtotalFilter.dimensionColumns.map(
      (col) =>
        `let v = Text.Lower(Text.Trim(Text.From(if Record.Field(_, ${mStr(col)}) = null then "" else Record.Field(_, ${mStr(col)})))) in not List.AnyTrue(List.Transform(${tokenList}, (tok) => Text.Contains(v, tok)))`,
    );
    lines.push(`    NoSubtotals = Table.SelectRows(${prev}, each ${predicates.join(' and ')}),`);
    prev = 'NoSubtotals';
  }

  // Step 4: Dynamic unpivot for wide period columns (auto-captures newly added monthly columns on refresh)
  if (steps.unpivot?.enabled && steps.unpivot.idColumns.length > 0) {
    lines.push(
      `    Unpivoted = Table.UnpivotOtherColumns(${prev}, ${mList(steps.unpivot.idColumns)}, ${mStr(steps.unpivot.attributeName)}, ${mStr(steps.unpivot.valueName)}),`,
    );
    prev = 'Unpivoted';
  }

  // Step 5: Dirty numeric cleaning (after unpivot, original period columns no longer exist — clean only valueName + non-period numeric cols)
  const unpivotedPeriodSet = new Set<string>(steps.unpivot?.enabled ? steps.unpivot.periodColumns : []);
  const numCols = steps.unpivot?.enabled
    ? [...new Set([...steps.numericCleanColumns.filter((c) => !unpivotedPeriodSet.has(c)), steps.unpivot.valueName])]
    : steps.numericCleanColumns;
  if (steps.enableNumericClean && numCols.length > 0) {
    const transforms = numCols.map((colName) => {
      const colMeta = table.columns.find((c) => c.name === colName);
      const isPct = Boolean(colMeta?.isPercentColumn);
      return `{${mStr(colName)}, ${buildNumericCleanFn(isPct)}, type number}`;
    });
    lines.push(`    CleanedNums = Table.TransformColumns(${prev}, {${transforms.join(', ')}}),`);
    prev = 'CleanedNums';
  }

  // Step 6: Date parsing
  const dateCols = steps.unpivot?.enabled
    ? [...new Set([...steps.dateColumns.filter((c) => !unpivotedPeriodSet.has(c)), steps.unpivot.attributeName])]
    : steps.dateColumns;
  if (steps.enableDateParse && dateCols.length > 0) {
    const transforms = dateCols.map((colName) => `{${mStr(colName)}, ${buildPeriodToDateFn()}, type date}`);
    lines.push(`    ParsedDates = Table.TransformColumns(${prev}, {${transforms.join(', ')}}),`);
    prev = 'ParsedDates';
  }

  // Step 7: Deduplicate keys (ONLY allowed for dimension tables — caller enforces role check)
  if (table.roleHint === 'dim' && steps.enableDeduplicate && steps.deduplicateBy.length > 0) {
    lines.push(`    Deduplicated = Table.Distinct(${prev}, ${mList(steps.deduplicateBy)}),`);
    prev = 'Deduplicated';
  }

  // Strip trailing comma from the final let-binding (trailing comma before `in` is invalid M syntax)
  const lastIdx = lines.length - 1;
  if (lines[lastIdx]?.endsWith(',')) {
    lines[lastIdx] = lines[lastIdx].slice(0, -1);
  }

  lines.push('in', `    ${prev}`);
  return lines.join('\n');
}

function appendCleaningStepsM(
  lines: string[],
  startPrev: string,
  table: ProfiledTable,
  steps: CleaningSteps,
  skipInitialPromote = false,
): string {
  let prev = startPrev;

  if (!skipInitialPromote) {
    if (steps.enableHeaderOffset && steps.headerOffset > 0) {
      lines.push(`    Skipped = Table.Skip(${prev}, ${steps.headerOffset}),`);
      prev = 'Skipped';
    }
    lines.push(`    Promoted = Table.PromoteHeaders(${prev}, [PromoteAllScalars=true]),`);
    prev = 'Promoted';
  }

  if (steps.enableFillDown && steps.fillDownColumns.length > 0) {
    lines.push(`    Filled = Table.FillDown(${prev}, ${mList(steps.fillDownColumns)}),`);
    prev = 'Filled';
  }

  if (steps.subtotalFilter?.enabled && steps.subtotalFilter.dimensionColumns.length > 0) {
    const tokens = steps.subtotalFilter.tokens.length > 0 ? steps.subtotalFilter.tokens : DEFAULT_SUBTOTAL_TOKENS;
    const tokenList = mList(tokens.map((t) => t.toLowerCase()));
    const predicates = steps.subtotalFilter.dimensionColumns.map(
      (col) =>
        `let v = Text.Lower(Text.Trim(Text.From(if Record.Field(_, ${mStr(col)}) = null then "" else Record.Field(_, ${mStr(col)})))) in not List.AnyTrue(List.Transform(${tokenList}, (tok) => Text.Contains(v, tok)))`,
    );
    lines.push(`    NoSubtotals = Table.SelectRows(${prev}, each ${predicates.join(' and ')}),`);
    prev = 'NoSubtotals';
  }

  if (steps.unpivot?.enabled && steps.unpivot.idColumns.length > 0) {
    lines.push(
      `    Unpivoted = Table.UnpivotOtherColumns(${prev}, ${mList(steps.unpivot.idColumns)}, ${mStr(steps.unpivot.attributeName)}, ${mStr(steps.unpivot.valueName)}),`,
    );
    prev = 'Unpivoted';
  }

  const unpivotedPeriodSet = new Set<string>(steps.unpivot?.enabled ? steps.unpivot.periodColumns : []);
  const numCols = steps.unpivot?.enabled
    ? [...new Set([...steps.numericCleanColumns.filter((c) => !unpivotedPeriodSet.has(c)), steps.unpivot.valueName])]
    : steps.numericCleanColumns;
  if (steps.enableNumericClean && numCols.length > 0) {
    const transforms = numCols.map((colName) => {
      const colMeta = table.columns.find((c) => c.name === colName);
      const isPct = Boolean(colMeta?.isPercentColumn);
      return `{${mStr(colName)}, ${buildNumericCleanFn(isPct)}, type number}`;
    });
    lines.push(`    CleanedNums = Table.TransformColumns(${prev}, {${transforms.join(', ')}}),`);
    prev = 'CleanedNums';
  }

  const dateCols = steps.unpivot?.enabled
    ? [...new Set([...steps.dateColumns.filter((c) => !unpivotedPeriodSet.has(c)), steps.unpivot.attributeName])]
    : steps.dateColumns;
  if (steps.enableDateParse && dateCols.length > 0) {
    const transforms = dateCols.map((colName) => `{${mStr(colName)}, ${buildPeriodToDateFn()}, type date}`);
    lines.push(`    ParsedDates = Table.TransformColumns(${prev}, {${transforms.join(', ')}}),`);
    prev = 'ParsedDates';
  }

  if (table.roleHint === 'dim' && steps.enableDeduplicate && steps.deduplicateBy.length > 0) {
    lines.push(`    Deduplicated = Table.Distinct(${prev}, ${mList(steps.deduplicateBy)}),`);
    prev = 'Deduplicated';
  }

  return prev;
}

/**
 * Generates dynamic Power Query `Folder.Files(DataFolder)` M script that filters out
 * hidden/temporary files, parses CSV/XLSX files, optionally adds SourceFile, combines
 * rows, and applies all enabled dirty-data cleaning steps.
 */
export function buildFolderMergeM(
  table: ProfiledTable,
  steps: CleaningSteps,
  folderConfig: FolderMergeConfig,
): string {
  const lines: string[] = ['let'];
  const allowedExts =
    folderConfig.filePattern === 'xlsx'
      ? '{".xlsx", ".xls"}'
      : folderConfig.filePattern === 'csv'
        ? '{".csv"}'
        : '{".xlsx", ".xls", ".csv"}';

  const sheetSelector = folderConfig.sheetName
    ? `let Wb = Excel.Workbook([Content], true, true), Hit = Table.SelectRows(Wb, each [Kind] = "Sheet" and [Item] = ${mStr(folderConfig.sheetName)}) in if Table.RowCount(Hit) > 0 then Hit{0}[Data] else Wb{0}[Data]`
    : 'let Wb = Excel.Workbook([Content], true, true), Hit = Table.SelectRows(Wb, each [Kind] = "Sheet") in Hit{0}[Data]';

  const parseCsvExpr = 'Table.PromoteHeaders(Csv.Document([Content], [Delimiter=",", Encoding=65001, QuoteStyle=QuoteStyle.Csv]), [PromoteAllScalars=true])';
  const parseExpr =
    folderConfig.filePattern === 'csv'
      ? parseCsvExpr
      : folderConfig.filePattern === 'xlsx'
        ? sheetSelector
        : `if Text.Lower([Extension]) = ".csv" then ${parseCsvExpr} else (${sheetSelector})`;

  const srcColName = folderConfig.sourceFileColumnName || 'SourceFile';

  lines.push('    Source = Folder.Files(DataFolder),');
  lines.push(
    `    Filtered = Table.SelectRows(Source, each [Attributes]?[Hidden]? <> true and not Text.StartsWith([Name], "~$") and not Text.StartsWith([Name], "._") and List.Contains(${allowedExts}, Text.Lower([Extension]))),`,
  );
  lines.push(`    Parsed = Table.AddColumn(Filtered, "_Data", each ${parseExpr}),`);
  if (folderConfig.includeSourceFileColumn) {
    lines.push(
      `    WithSource = Table.AddColumn(Parsed, "_Tagged", each Table.AddColumn([_Data], ${mStr(srcColName)}, (r) => [Name], type text)),`,
    );
    lines.push('    Combined = Table.Combine(WithSource[_Tagged]),');
  } else {
    lines.push('    Combined = Table.Combine(Parsed[_Data]),');
  }

  // Note: each file already promoted headers when parsed above
  const prev = appendCleaningStepsM(lines, 'Combined', table, steps, true);

  // Strip trailing comma from the final let-binding
  const lastIdx = lines.length - 1;
  if (lines[lastIdx]?.endsWith(',')) {
    lines[lastIdx] = lines[lastIdx].slice(0, -1);
  }

  lines.push('in', `    ${prev}`);
  return lines.join('\n');
}

/**
 * Generates parameterized, credential-free Power Query M script for read-only database sources.
 * Uses `DbServer`/`DbName` (or `SqliteDsn`) expressions so no secrets or personal paths ever appear.
 */
export function buildDatabaseTableM(
  table: ProfiledTable,
  dbMeta: DatabaseSourceMeta,
  steps?: CleaningSteps,
): string {
  const lines: string[] = ['let'];
  const schema = dbMeta.schema?.trim() || (dbMeta.driver === 'sqlserver' ? 'dbo' : dbMeta.driver === 'postgres' ? 'public' : '');
  const objectName = dbMeta.objectName?.trim() || table.name;
  const customSql = dbMeta.customSql?.trim();
  const useNative = Boolean(dbMeta.useNativeQuery && customSql);

  switch (dbMeta.driver) {
    case 'sqlserver':
      lines.push('    Source = Sql.Database(DbServer, DbName),');
      if (useNative && customSql) {
        lines.push(`    Data = Value.NativeQuery(Source, ${mStr(customSql)}, null, [EnableFolding=true]),`);
      } else {
        lines.push(`    Data = Source{[Schema=${mStr(schema)},Item=${mStr(objectName)}]}[Data],`);
      }
      break;
    case 'postgres':
      lines.push('    Source = PostgreSQL.Database(DbServer, DbName),');
      if (useNative && customSql) {
        lines.push(`    Data = Value.NativeQuery(Source, ${mStr(customSql)}, null, [EnableFolding=true]),`);
      } else {
        lines.push(`    Data = Source{[Schema=${mStr(schema)},Item=${mStr(objectName)}]}[Data],`);
      }
      break;
    case 'mysql':
      lines.push('    Source = MySQL.Database(DbServer, DbName),');
      if (useNative && customSql) {
        lines.push(`    Data = Value.NativeQuery(Source, ${mStr(customSql)}, null, [EnableFolding=true]),`);
      } else if (schema) {
        lines.push(`    Data = Source{[Schema=${mStr(schema)},Item=${mStr(objectName)}]}[Data],`);
      } else {
        lines.push(`    Data = Source{[Item=${mStr(objectName)}]}[Data],`);
      }
      break;
    case 'sqlite':
    default:
      lines.push('    Source = Odbc.DataSource("dsn=" & SqliteDsn, [HierarchicalNavigation=true]),');
      if (useNative && customSql) {
        lines.push(`    Data = Value.NativeQuery(Source, ${mStr(customSql)}, null, [EnableFolding=true]),`);
      } else {
        lines.push(`    Data = Source{[Name=${mStr(objectName)}]}[Data],`);
      }
      break;
  }

  let prev = 'Data';
  if (steps) {
    prev = appendCleaningStepsM(lines, prev, table, steps, true);
  }

  if (table.columns.length > 0) {
    const typePairs = table.columns.map((c) => `{${mStr(c.name)}, ${mTypeFor(c.dataType)}}`).join(', ');
    lines.push(`    Typed = Table.TransformColumnTypes(${prev}, {${typePairs}})`);
    prev = 'Typed';
  }

  const lastIdx = lines.length - 1;
  if (lines[lastIdx]?.endsWith(',')) {
    lines[lastIdx] = lines[lastIdx].slice(0, -1);
  }

  lines.push('in', `    ${prev}`);
  return lines.join('\n');
}
