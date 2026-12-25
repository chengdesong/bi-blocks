import type {
  CleanedTableData,
  ModelCulture,
  ModelTableSpec,
  ProfiledTable,
  ReportBlueprint,
  ThemeDefinition,
} from '../types/blueprint';
import { renderMeasuresTableTmdl, tmdlQuote } from './daxRecipes';
import {
  buildCleanedLocalFileM,
  buildConformedDimM,
  buildDatabaseTableM,
  buildDimDateM,
  buildFolderMergeM,
  buildInlineTableM,
  buildViewSwitchM,
  DATA_FOLDER_PLACEHOLDER,
  DB_NAME_PLACEHOLDER,
  DB_SERVER_PLACEHOLDER,
  SQLITE_DSN_PLACEHOLDER,
} from './mCleaner';
import { getThemeById } from './themes';

function stableUuid(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex =
    ((h1 >>> 0).toString(16).padStart(8, '0') +
      (h2 >>> 0).toString(16).padStart(8, '0') +
      ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0') +
      ((h1 + h2) >>> 0).toString(16).padStart(8, '0'));
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function indentM(mCode: string, baseTabs = '\t\t\t'): string[] {
  return mCode.split('\n').map((line) => {
    if (!line.trim()) return '';
    const stripped = line.replace(/^ +/, '');
    const leadSpaces = line.length - stripped.length;
    return `${baseTabs}${'\t'.repeat(Math.floor(leadSpaces / 4))}${stripped}`;
  });
}

function renderDataTableTmdl(
  table: ModelTableSpec,
  dataMode: ReportBlueprint['dataMode'],
  cleaned: CleanedTableData | undefined,
  culture: ModelCulture,
): string {
  const lines: string[] = [];
  if (table.role === 'date') {
    lines.push(
      culture === 'zh-CN'
        ? '/// 标准共享日期维度表（标记为日期表 dataCategory: Time）'
        : '/// Standard shared date dimension (marked as date table, dataCategory: Time)',
    );
  } else if (table.role === 'view_switch') {
    lines.push(
      culture === 'zh-CN'
        ? '/// 断开连接的视角切换参数表'
        : '/// Disconnected view-switcher parameter table',
    );
  }
  lines.push(`table ${tmdlQuote(table.name)}`);
  if (table.role === 'date') {
    lines.push('\tdataCategory: Time');
  }
  lines.push('');

  for (const col of table.columns) {
    lines.push(`\tcolumn ${tmdlQuote(col.name)}`);
    lines.push(`\t\tdataType: ${col.dataType}`);
    if (col.isKey) lines.push('\t\tisKey');
    if (col.isHidden) lines.push('\t\tisHidden');
    if (col.formatString) lines.push(`\t\tformatString: ${col.formatString}`);
    lines.push(`\t\tsummarizeBy: ${col.summarizeBy ?? 'none'}`);
    lines.push(`\t\tsourceColumn: ${col.name}`);
    if (col.sortByColumn) lines.push(`\t\tsortByColumn: ${col.sortByColumn}`);
    lines.push('');
  }

  let mCode: string;
  if (table.role === 'date') {
    const r = table.dateRange ?? { startYear: 2024, endYear: 2026 };
    mCode = buildDimDateM(r.startYear, r.endYear, culture);
  } else if (table.role === 'view_switch') {
    mCode = buildViewSwitchM(
      table.viewSwitchItems ??
        (culture === 'zh-CN'
          ? [
              { viewId: 1, viewName: '综合概览', sortOrder: 1 },
              { viewId: 2, viewName: '结构排行', sortOrder: 2 },
              { viewId: 3, viewName: '偏差对比', sortOrder: 3 },
            ]
          : [
              { viewId: 1, viewName: 'Overview', sortOrder: 1 },
              { viewId: 2, viewName: 'Breakdown', sortOrder: 2 },
              { viewId: 3, viewName: 'Variance', sortOrder: 3 },
            ]),
    );
  } else if (table.conformedSources && table.conformedSources.length > 0) {
    const keyCol = table.columns[0]?.name ?? 'Key';
    mCode = buildConformedDimM(table.conformedSources, keyCol, true);
  } else if (dataMode === 'inline_embedded' && cleaned) {
    const sampleRows = cleaned.rows.slice(0, 500);
    mCode = buildInlineTableM(
      table.columns.map((c) => ({ name: c.name, dataType: c.dataType })),
      sampleRows,
    );
  } else {
    const fakeProfiled: ProfiledTable = {
      id: table.sourceTableId ?? table.name,
      name: table.name,
      fileName: table.fileName ?? `${table.name}.xlsx`,
      sheetName: table.sheetName ?? table.name,
      fileFormat: table.fileFormat ?? 'xlsx',
      encoding: 'utf-8',
      rowCount: cleaned?.cleanedRowCount ?? 0,
      columns: table.columns.map((c) => ({
        name: c.name,
        originalName: c.name,
        dataType: c.dataType,
        nullable: true,
        uniqueCount: 0,
        sampleValues: [],
      })),
      issues: [],
      cleaningSteps: table.cleaningSteps ?? {
        headerOffset: 0,
        enableHeaderOffset: false,
        fillDownColumns: [],
        enableFillDown: false,
        unpivot: null,
        subtotalFilter: null,
        numericCleanColumns: [],
        enableNumericClean: false,
        dateColumns: [],
        enableDateParse: false,
        deduplicateBy: [],
        enableDeduplicate: false,
      },
      roleHint: table.role,
    };
    if (table.sourceMeta?.kind === 'database' && table.sourceMeta.database) {
      mCode = buildDatabaseTableM(fakeProfiled, table.sourceMeta.database, fakeProfiled.cleaningSteps);
    } else if (table.sourceMeta?.kind === 'folder_merge' && table.sourceMeta.folderMerge) {
      mCode = buildFolderMergeM(fakeProfiled, fakeProfiled.cleaningSteps, table.sourceMeta.folderMerge);
    } else {
      mCode = buildCleanedLocalFileM(fakeProfiled, fakeProfiled.cleaningSteps);
    }
  }

  lines.push(`\tpartition ${tmdlQuote(table.name)} = m`);
  lines.push('\t\tmode: import');
  lines.push('\t\tsource =');
  lines.push(...indentM(mCode));
  lines.push('');

  return lines.join('\n');
}

/**
 * Compiles a complete TMDL SemanticModel directory tree as a relative-path Map.
 * Enforces Power BI Desktop 2.160/2.161 verified invariants:
 *   - database.tmdl compatibilityLevel 1601 (1702 only if UDF functions exist)
 *   - model.tmdl column-0 `ref table` & `ref cultureInfo zh-CN`
 *   - paired definition/cultures/zh-CN.tmdl
 *   - unidirectional 1:* relationships only
 */
export function compileSemanticModelFiles(
  blueprint: ReportBlueprint,
  cleanedTables: Record<string, CleanedTableData>,
  theme: ThemeDefinition = getThemeById(blueprint.themeId),
): Map<string, string> {
  const files = new Map<string, string>();
  const proj = blueprint.projectName;
  const culture: ModelCulture = blueprint.culture ?? 'en-US';
  const root = `${proj}.SemanticModel`;
  const def = `${root}/definition`;

  files.set(
    `${root}/.platform`,
    JSON.stringify(
      {
        $schema: 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json',
        metadata: {
          type: 'SemanticModel',
          displayName: proj,
        },
        config: {
          version: '2.0',
          logicalId: stableUuid(`sm_${proj}`),
        },
      },
      null,
      2,
    ) + '\n',
  );

  files.set(
    `${root}/definition.pbism`,
    JSON.stringify(
      {
        $schema: 'https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json',
        version: '4.0',
        settings: {},
      },
      null,
      2,
    ) + '\n',
  );

  const compat = blueprint.model.hasUdfFunctions ? 1702 : (blueprint.model.compatibilityLevel ?? 1601);
  files.set(`${def}/database.tmdl`, `database ${tmdlQuote(proj)}\n\tcompatibilityLevel: ${compat}\n`);

  files.set(
    `${def}/cultures/${culture}.tmdl`,
    `cultureInfo ${culture}\n\n\tlinguisticMetadata =\n\t\t\t{\n\t\t\t  "Version": "1.0.0",\n\t\t\t  "Language": "${culture}"\n\t\t\t}\n\t\tcontentType: json\n`,
  );

  // Parameter expressions (only emitted when referenced, zero secrets or personal paths)
  const needsDataFolder =
    blueprint.dataMode === 'local_folder' ||
    blueprint.model.tables.some(
      (t) =>
        t.sourceMeta?.kind === 'folder_merge' &&
        !(blueprint.dataMode === 'inline_embedded' && t.sourceTableId && cleanedTables[t.sourceTableId]),
    );
  const needsDbServer = blueprint.model.tables.some(
    (t) =>
      t.sourceMeta?.kind === 'database' &&
      t.sourceMeta.database &&
      t.sourceMeta.database.driver !== 'sqlite' &&
      !(blueprint.dataMode === 'inline_embedded' && t.sourceTableId && cleanedTables[t.sourceTableId]),
  );
  const needsSqliteDsn = blueprint.model.tables.some(
    (t) =>
      t.sourceMeta?.kind === 'database' &&
      t.sourceMeta.database?.driver === 'sqlite' &&
      !(blueprint.dataMode === 'inline_embedded' && t.sourceTableId && cleanedTables[t.sourceTableId]),
  );

  const exprBlocks: string[] = [];
  if (needsDataFolder) {
    const exprDoc =
      culture === 'zh-CN'
        ? '/// 首次在 Power BI Desktop 打开后，在“转换数据 -> 管理参数”中改为您的 Excel/CSV 文件夹路径'
        : '/// After opening in Power BI Desktop, update DataFolder under "Transform Data -> Manage Parameters" to your local Excel/CSV folder path';
    exprBlocks.push(
      `${exprDoc}\nexpression DataFolder = "${DATA_FOLDER_PLACEHOLDER}" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]`,
    );
  }
  if (needsDbServer) {
    const serverDoc =
      culture === 'zh-CN'
        ? '/// 在 Power BI Desktop “转换数据 -> 管理参数”中填入目标数据库主机（含端口，如 host:5432）'
        : '/// Update DbServer in "Transform Data -> Manage Parameters" to your read-only database host (include port if needed)';
    const nameDoc =
      culture === 'zh-CN'
        ? '/// 在 Power BI Desktop “转换数据 -> 管理参数”中填入目标数据库名称'
        : '/// Update DbName in "Transform Data -> Manage Parameters" to your read-only database name';
    exprBlocks.push(
      `${serverDoc}\nexpression DbServer = "${DB_SERVER_PLACEHOLDER}" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]`,
    );
    exprBlocks.push(
      `${nameDoc}\nexpression DbName = "${DB_NAME_PLACEHOLDER}" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]`,
    );
  }
  if (needsSqliteDsn) {
    const dsnDoc =
      culture === 'zh-CN'
        ? '/// 在 Power BI Desktop 中通过系统 SQLite ODBC 数据源名称（DSN）连接'
        : '/// Set SqliteDsn to your local SQLite ODBC Data Source Name (DSN) in Power BI Desktop';
    exprBlocks.push(
      `${dsnDoc}\nexpression SqliteDsn = "${SQLITE_DSN_PLACEHOLDER}" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]`,
    );
  }
  if (exprBlocks.length > 0) {
    files.set(`${def}/expressions.tmdl`, exprBlocks.join('\n\n') + '\n');
  }

  const refOrder: string[] = [];
  for (const tbl of blueprint.model.tables) {
    const cleaned = tbl.sourceTableId ? cleanedTables[tbl.sourceTableId] : undefined;
    files.set(`${def}/tables/${tbl.name}.tmdl`, renderDataTableTmdl(tbl, blueprint.dataMode, cleaned, culture));
    refOrder.push(tbl.name);
  }

  files.set(`${def}/tables/_Measures.tmdl`, renderMeasuresTableTmdl(blueprint.measures, theme, culture));
  refOrder.push('_Measures');

  if (blueprint.model.relationships.length > 0) {
    const relLines: string[] = [];
    for (const rel of blueprint.model.relationships) {
      relLines.push(`relationship ${rel.id || stableUuid(rel.name)}`);
      if (!rel.isActive) relLines.push('\tisActive: false');
      relLines.push(`\tfromColumn: ${tmdlQuote(rel.fromTable)}.${tmdlQuote(rel.fromColumn)}`);
      relLines.push(`\ttoColumn: ${tmdlQuote(rel.toTable)}.${tmdlQuote(rel.toColumn)}`);
      relLines.push('');
    }
    files.set(`${def}/relationships.tmdl`, relLines.join('\n'));
  }

  // Column-0 ref table & ref cultureInfo (ZERO leading indent)
  const modelLines: string[] = [
    'model Model',
    `\tculture: ${culture}`,
    '\tdefaultPowerBIDataSourceVersion: powerBI_V3',
    `\tsourceQueryCulture: ${culture}`,
    '\tdiscourageImplicitMeasures',
    '',
  ];
  for (const tname of refOrder) {
    modelLines.push(`ref table ${tmdlQuote(tname)}`);
  }
  modelLines.push('');
  modelLines.push(`ref cultureInfo ${culture}`);
  modelLines.push('');
  files.set(`${def}/model.tmdl`, modelLines.join('\n'));

  return files;
}
