import JSZip from 'jszip';
import {
  HTML_CONTENT_SECURE_GUID,
  type AppLocale,
  type ColumnDataType,
  type CompileResult,
  type FieldRef,
  type MeasureSpec,
  type ModelCulture,
  type ModelTableSpec,
  type PageSpec,
  type RelationshipSpec,
  type ReportBlueprint,
  type SemanticRole,
  type SlotConfig,
  type TemplateManifest,
} from '../types/blueprint';
import type { DissectedMeasure, DissectedTable, DissectReport } from '../types/dissector';
import type {
  DissectDiffResult,
  DissectMeasureDiff,
  LegacyRebuildPlan,
  LegacySlotMapping,
  PreservedSemanticFile,
} from '../types/workspace';
import { tmdlQuote } from './daxRecipes';
import { runStaticGates } from './gates';
import { compileReportFiles } from './pbirCompiler';
import { resolveTemplate } from './templates';
import { getThemeById } from './themes';

const DATE_NAME_RE = /date|month|year|period|quarter|time|日期|月份|期间|年份|季度/i;
const NUMERIC_TYPE_RE = /int|double|decimal|currency|number|float|numeric/i;
const PERSONAL_PATH_RE = /(?:[A-Za-z]:\\+Users\\+[^\\"'\s]+|\/Users\/[A-Za-z0-9._-]+\/)/i;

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
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0') +
    ((h1 + h2) >>> 0).toString(16).padStart(8, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function sanitizeProjectName(raw: string): string {
  const withoutExt = raw.replace(/\.(pbip|pbit|pbix|zip)$/i, '');
  const cleaned = withoutExt
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'Rebuilt_Report';
}

function safeFileSegment(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Table';
}

function mapTmdlDataType(rawType: string | undefined): ColumnDataType {
  const low = (rawType ?? 'string').toLowerCase();
  if (low.includes('datetime') || low.includes('date') || low.includes('time')) return 'dateTime';
  if (low === 'int64' || low === 'int' || low === 'integer' || low === 'whole') return 'int64';
  if (low === 'decimal' || low === 'currency' || low === 'fixeddecimal') return 'decimal';
  if (low === 'double' || low === 'float' || low === 'number' || low === 'numeric') return 'double';
  if (low === 'boolean' || low === 'bool') return 'boolean';
  return 'string';
}

function mapSemanticRole(table: DissectedTable): SemanticRole {
  if (table.role === 'dim') {
    if (/date|calendar|日期|时间/i.test(table.name)) return 'date';
    return 'dim';
  }
  if (/^dim_?date$|^calendar$|日期表/i.test(table.name)) return 'date';
  if (/view_?switch/i.test(table.name)) return 'view_switch';
  return 'fact';
}

/**
 * Compares two dissected Power BI reports across measures, tables, relationships, pages, and counts.
 */
export function diffDissectReports(base: DissectReport, target: DissectReport): DissectDiffResult {
  const baseMeasures = new Map<string, DissectedMeasure>();
  for (const m of base.measures) {
    baseMeasures.set(`${m.table}::${m.name}`, m);
  }
  const targetMeasures = new Map<string, DissectedMeasure>();
  for (const m of target.measures) {
    targetMeasures.set(`${m.table}::${m.name}`, m);
  }

  const measuresAdded: DissectMeasureDiff[] = [];
  const measuresRemoved: DissectMeasureDiff[] = [];
  const measuresChanged: DissectMeasureDiff[] = [];

  for (const [key, tm] of targetMeasures.entries()) {
    const bm = baseMeasures.get(key);
    if (!bm) {
      measuresAdded.push({
        key,
        table: tm.table,
        name: tm.name,
        targetExpression: tm.expression,
      });
    } else if (bm.expression.trim() !== tm.expression.trim()) {
      measuresChanged.push({
        key,
        table: tm.table,
        name: tm.name,
        baseExpression: bm.expression,
        targetExpression: tm.expression,
      });
    }
  }
  for (const [key, bm] of baseMeasures.entries()) {
    if (!targetMeasures.has(key)) {
      measuresRemoved.push({
        key,
        table: bm.table,
        name: bm.name,
        baseExpression: bm.expression,
      });
    }
  }

  const baseTableSet = new Set(base.tables.map((t) => t.name));
  const targetTableSet = new Set(target.tables.map((t) => t.name));
  const tablesAdded = [...targetTableSet].filter((t) => !baseTableSet.has(t));
  const tablesRemoved = [...baseTableSet].filter((t) => !targetTableSet.has(t));

  const relKey = (r: { fromTable: string; fromColumn: string; toTable: string; toColumn: string }) =>
    `${r.fromTable}.${r.fromColumn}->${r.toTable}.${r.toColumn}`;
  const baseRelSet = new Set(base.relationships.map(relKey));
  const targetRelSet = new Set(target.relationships.map(relKey));
  const relationshipsAdded = [...targetRelSet].filter((r) => !baseRelSet.has(r));
  const relationshipsRemoved = [...baseRelSet].filter((r) => !targetRelSet.has(r));

  const basePageSet = new Set(base.pages.map((p) => p.displayName));
  const targetPageSet = new Set(target.pages.map((p) => p.displayName));
  const pagesAdded = [...targetPageSet].filter((p) => !basePageSet.has(p));
  const pagesRemoved = [...basePageSet].filter((p) => !targetPageSet.has(p));

  return {
    baseName: base.sourceName,
    targetName: target.sourceName,
    visualDelta: target.stats.visualCount - base.stats.visualCount,
    pageDelta: target.stats.pageCount - base.stats.pageCount,
    tableDelta: target.stats.tableCount - base.stats.tableCount,
    relationshipDelta: target.stats.relationshipCount - base.stats.relationshipCount,
    measureDelta: target.stats.measureCount - base.stats.measureCount,
    measuresAdded,
    measuresRemoved,
    measuresChanged,
    tablesAdded,
    tablesRemoved,
    relationshipsAdded,
    relationshipsRemoved,
    pagesAdded,
    pagesRemoved,
  };
}

interface CandidateColumn {
  table: string;
  column: string;
  dataType: string;
  isHidden: boolean;
  refCount: number;
}

interface CandidateMeasure {
  table: string;
  name: string;
  expression: string;
  formatString?: string;
  refCount: number;
}

/**
 * Inspects a dissected legacy report and produces a template-mapped LegacyRebuildPlan
 * preserving the original semantic model metadata and prioritizing referenced legacy fields.
 */
export function buildLegacyRebuildPlan(
  report: DissectReport,
  options: {
    projectName?: string;
    templateIds: string[];
    themeId: string;
    locale?: AppLocale;
    userTemplates?: TemplateManifest[];
  },
): LegacyRebuildPlan {
  const locale: AppLocale = options.locale ?? 'en';
  const isZh = locale === 'zh';
  const culture: ModelCulture = isZh ? 'zh-CN' : 'en-US';
  const projectName = sanitizeProjectName(
    options.projectName?.trim() || `${sanitizeProjectName(report.sourceName)}_Rebuilt`,
  );
  const templateIds =
    options.templateIds && options.templateIds.length > 0
      ? options.templateIds
      : ['executive_overview'];
  const themeId = options.themeId || 'ocean_slate';
  const userTemplates = options.userTemplates ?? [];

  // Map legacy visual reference counts
  const refScore = new Map<string, number>();
  for (const rf of report.referencedFields) {
    refScore.set(`${rf.table}::${rf.field}`, (refScore.get(`${rf.table}::${rf.field}`) ?? 0) + rf.visualCount);
  }

  // Gather candidate columns from non-measures tables
  const allCols: CandidateColumn[] = [];
  for (const tbl of report.tables) {
    if (tbl.role === 'measures') continue;
    for (const col of tbl.columns) {
      allCols.push({
        table: tbl.name,
        column: col.name,
        dataType: col.dataType,
        isHidden: Boolean(col.isHidden),
        refCount: refScore.get(`${tbl.name}::${col.name}`) ?? 0,
      });
    }
  }

  // Fallback for layout-only PBIX where report.tables is empty: derive pseudo-columns from referencedFields
  if (allCols.length === 0 && report.referencedFields.length > 0) {
    const measureKeySet = new Set(report.measures.map((m) => `${m.table}::${m.name}`));
    for (const rf of report.referencedFields) {
      if (measureKeySet.has(`${rf.table}::${rf.field}`)) continue;
      allCols.push({
        table: rf.table,
        column: rf.field,
        dataType: DATE_NAME_RE.test(rf.field) ? 'dateTime' : 'string',
        isHidden: false,
        refCount: rf.visualCount,
      });
    }
  }

  const visibleCols = allCols.filter((c) => !c.isHidden);
  const workingCols = visibleCols.length > 0 ? visibleCols : allCols;

  const isDateCol = (c: CandidateColumn) =>
    c.dataType.toLowerCase().includes('date') || DATE_NAME_RE.test(c.column);
  const isNumericCol = (c: CandidateColumn) => !isDateCol(c) && NUMERIC_TYPE_RE.test(c.dataType);

  const sortByRefDesc = <T extends { refCount: number }>(list: T[]): T[] =>
    [...list].sort((a, b) => b.refCount - a.refCount);

  const dateCols = sortByRefDesc(workingCols.filter(isDateCol));
  const dimCols = sortByRefDesc(workingCols.filter((c) => !isDateCol(c) && !isNumericCol(c)));
  const fallbackCols = sortByRefDesc(workingCols);

  const measureCandidates: CandidateMeasure[] = sortByRefDesc(
    report.measures.map((m) => ({
      table: m.table,
      name: m.name,
      expression: m.expression,
      formatString: m.formatString,
      refCount: refScore.get(`${m.table}::${m.name}`) ?? 0,
    })),
  );

  const htmlMeasures = measureCandidates.filter(
    (m) => /^html_/i.test(m.name) || /<div|<svg|<table/i.test(m.expression),
  );
  const regularMeasures = measureCandidates.filter(
    (m) => !/^html_/i.test(m.name) && !/<div|<svg|<table/i.test(m.expression),
  );
  const kpiPool = regularMeasures.length > 0 ? regularMeasures : measureCandidates;

  const primaryDate = dateCols[0];
  const primaryDim = dimCols[0] ?? primaryDate ?? fallbackCols[0];
  const secondDim =
    dimCols.find((c) => !(c.table === primaryDim?.table && c.column === primaryDim?.column)) ??
    fallbackCols.find((c) => !(c.table === primaryDim?.table && c.column === primaryDim?.column));
  const thirdDim =
    dimCols.find(
      (c) =>
        !(c.table === primaryDim?.table && c.column === primaryDim?.column) &&
        !(c.table === secondDim?.table && c.column === secondDim?.column),
    ) ?? secondDim;

  // Build blueprint model metadata
  const modelTables: ModelTableSpec[] = report.tables
    .filter((t) => t.role !== 'measures')
    .map((t) => ({
      name: t.name,
      role: mapSemanticRole(t),
      columns: t.columns.map((c) => ({
        name: c.name,
        dataType: mapTmdlDataType(c.dataType),
        isHidden: c.isHidden,
      })),
    }));

  const relationships: RelationshipSpec[] = report.relationships.map((r, idx) => ({
    id: r.name || stableUuid(`rel_${idx}_${r.fromTable}_${r.fromColumn}_${r.toTable}_${r.toColumn}`),
    name: r.name || `${r.fromTable}_${r.toTable}`,
    fromTable: r.fromTable,
    fromColumn: r.fromColumn,
    toTable: r.toTable,
    toColumn: r.toColumn,
    crossFilteringBehavior: 'oneDirection',
    isActive: r.isActive,
  }));

  const dateTableName =
    modelTables.find((t) => t.role === 'date')?.name ?? primaryDate?.table;

  const blueprintMeasures: MeasureSpec[] = report.measures.map((m, idx) => ({
    id: `m_legacy_${idx + 1}`,
    name: m.name,
    recipe: 'raw_dax',
    group: 'custom',
    args: {
      expression: m.expression,
      table: m.table,
    },
    formatString: m.formatString,
    displayFolder: m.displayFolder,
    description: m.description,
    enabled: true,
  }));

  // Map templates & slots
  const slotMappings: LegacySlotMapping[] = [];
  const pages: PageSpec[] = [];
  let newVisualCount = 0;

  for (let pIdx = 0; pIdx < templateIds.length; pIdx++) {
    const tplId = templateIds[pIdx];
    const tpl = resolveTemplate(tplId, userTemplates);
    const pageDisplayName = isZh ? tpl.displayName : tpl.displayNameEn ?? tpl.displayName;
    const pageName = `Page_${pIdx + 1}_${safeFileSegment(tpl.id)}`;
    const slots: Record<string, SlotConfig> = {};

    const slicerQueue: Array<CandidateColumn | undefined> = [
      primaryDate ?? primaryDim,
      primaryDate ? primaryDim : secondDim,
      primaryDate ? secondDim : thirdDim,
    ];
    let slicerCursor = 0;
    let htmlCursor = 0;

    for (const [slotKey, sdef] of Object.entries(tpl.slots)) {
      if (sdef.visualType === 'textbox' || sdef.visualType === 'placeholder') {
        slots[slotKey] = {
          visible: true,
          title:
            slotKey === 'title_banner'
              ? projectName
              : isZh
                ? sdef.defaultTitle ?? pageDisplayName
                : pageDisplayName,
          subtitle: isZh
            ? `由旧报表「${report.sourceName}」一键重构 · 保留原语义模型与 DAX`
            : `Rebuilt from "${report.sourceName}" · Semantic model & DAX preserved`,
        };
        newVisualCount++;
      } else if (sdef.visualType === 'actionButton') {
        slots[slotKey] = {
          visible: true,
          label: isZh
            ? sdef.defaultTitle ?? (sdef.action === 'Back' ? '返回' : '进入页面')
            : sdef.action === 'Back'
              ? 'Back'
              : 'Open Page',
          action: sdef.action ?? 'PageNavigation',
        };
        newVisualCount++;
      } else if (sdef.visualType === 'slicer') {
        const pick =
          sdef.style === 'horizontal_tile'
            ? primaryDim ?? primaryDate
            : slicerQueue[slicerCursor++];
        if (pick) {
          slots[slotKey] = {
            visible: true,
            table: pick.table,
            column: pick.column,
            style: sdef.style ?? 'dropdown',
            title: pick.column,
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: `${pick.table}[${pick.column}]`,
            bindingKind: 'column',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      } else if (sdef.visualType === 'card' || sdef.visualType === 'cardVisual') {
        const kpiMatch = slotKey.match(/(\d+)$/);
        const kpiIdx = kpiMatch ? Math.max(0, Number(kpiMatch[1]) - 1) : 0;
        const m = kpiPool[kpiIdx];
        if (m) {
          slots[slotKey] = {
            visible: true,
            title: m.name,
            measure: m.name,
            table: m.table,
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: `${m.table}[${m.name}]`,
            bindingKind: 'measure',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      } else if (sdef.visualType === 'lineChart') {
        const cat = primaryDate ?? primaryDim;
        const m1 = kpiPool[0];
        const m2 = slotKey === 'trend_dual_chart' ? kpiPool[1] : undefined;
        const yRefs: FieldRef[] = [
          ...(m1 ? [{ measure: m1.name, table: m1.table }] : []),
          ...(m2 ? [{ measure: m2.name, table: m2.table }] : []),
        ];
        if (cat && yRefs.length > 0) {
          slots[slotKey] = {
            visible: true,
            title: isZh ? sdef.defaultTitle ?? '趋势走势' : 'Trend Analysis',
            category: { table: cat.table, column: cat.column },
            y: yRefs,
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: `${cat.table}[${cat.column}] × ${yRefs.map((r) => `${r.table}[${r.measure}]`).join(', ')}`,
            bindingKind: 'measure',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      } else if (
        sdef.visualType === 'clusteredBarChart' ||
        sdef.visualType === 'clusteredColumnChart' ||
        sdef.visualType === 'lineClusteredColumnComboChart'
      ) {
        const cat = primaryDim ?? primaryDate;
        const m1 =
          slotKey === 'variance_chart' && kpiPool[1] ? kpiPool[1] : kpiPool[0];
        const m2 =
          sdef.visualType === 'lineClusteredColumnComboChart' ? kpiPool[1] : undefined;
        if (cat && m1) {
          slots[slotKey] = {
            visible: true,
            title: isZh ? sdef.defaultTitle ?? '维度对比' : 'Dimension Breakdown',
            category: { table: cat.table, column: cat.column },
            y: [{ measure: m1.name, table: m1.table }],
            ...(m2 ? { y2: [{ measure: m2.name, table: m2.table }] } : {}),
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: `${cat.table}[${cat.column}] × ${m1.table}[${m1.name}]`,
            bindingKind: 'measure',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      } else if (sdef.visualType === 'tableEx') {
        const colRefs: FieldRef[] = [];
        if (primaryDate) colRefs.push({ table: primaryDate.table, column: primaryDate.column });
        if (primaryDim && (!primaryDate || primaryDim.column !== primaryDate.column)) {
          colRefs.push({ table: primaryDim.table, column: primaryDim.column });
        }
        if (
          secondDim &&
          !colRefs.some((c) => c.table === secondDim.table && c.column === secondDim.column)
        ) {
          colRefs.push({ table: secondDim.table, column: secondDim.column });
        }
        const measRefs: FieldRef[] = kpiPool.slice(0, 4).map((m) => ({
          measure: m.name,
          table: m.table,
        }));
        const allTableRefs = [...colRefs, ...measRefs];
        if (allTableRefs.length > 0) {
          slots[slotKey] = {
            visible: true,
            title: isZh ? sdef.defaultTitle ?? '汇总明细表' : 'Summary Table',
            columns: allTableRefs,
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: allTableRefs
              .map((r) => (r.measure ? `${r.table}[${r.measure}]` : `${r.table}[${r.column}]`))
              .join(', '),
            bindingKind: measRefs.length > 0 ? 'measure' : 'column',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      } else if (sdef.visualType === 'pivotTable') {
        const rowRefs: FieldRef[] = [];
        if (primaryDim) rowRefs.push({ table: primaryDim.table, column: primaryDim.column });
        if (
          secondDim &&
          !rowRefs.some((r) => r.table === secondDim.table && r.column === secondDim.column)
        ) {
          rowRefs.push({ table: secondDim.table, column: secondDim.column });
        }
        const colRefs: FieldRef[] = primaryDate
          ? [{ table: primaryDate.table, column: primaryDate.column }]
          : [];
        const valRefs: FieldRef[] = kpiPool.slice(0, 3).map((m) => ({
          measure: m.name,
          table: m.table,
        }));
        if (rowRefs.length > 0 || valRefs.length > 0) {
          slots[slotKey] = {
            visible: true,
            title: isZh ? sdef.defaultTitle ?? '多维透视矩阵' : 'Matrix Breakdown',
            rows: rowRefs,
            columns: colRefs,
            values: valRefs,
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: [...rowRefs, ...valRefs]
              .map((r) => (r.measure ? `${r.table}[${r.measure}]` : `${r.table}[${r.column}]`))
              .join(', '),
            bindingKind: valRefs.length > 0 ? 'measure' : 'column',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      } else if (sdef.visualType === HTML_CONTENT_SECURE_GUID) {
        const hm = htmlMeasures[htmlCursor++];
        if (hm) {
          slots[slotKey] = {
            visible: true,
            title: hm.name,
            measure: hm.name,
            table: hm.table,
          };
          newVisualCount++;
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: `${hm.table}[${hm.name}]`,
            bindingKind: 'measure',
          });
        } else {
          slots[slotKey] = { visible: false };
          slotMappings.push({
            pageDisplayName,
            templateId: tpl.id,
            slotKey,
            boundField: '',
            bindingKind: 'unmapped',
          });
        }
      }
    }

    pages.push({
      id: `page_rebuild_${pIdx + 1}`,
      name: pageName,
      displayName: pageDisplayName,
      templateId: tpl.id,
      hidden: Boolean(tpl.defaultHidden),
      slots,
    });
  }

  const blueprint: ReportBlueprint = {
    version: '3.0',
    projectName,
    culture,
    themeId,
    dataMode: 'inline_embedded',
    extractConformedDims: false,
    model: {
      compatibilityLevel: 1601,
      tables: modelTables,
      relationships,
      dateTableName,
    },
    measures: blueprintMeasures,
    pages,
    createdAt: new Date().toISOString(),
  };

  let modelStrategy: LegacyRebuildPlan['modelStrategy'];
  let canCompileFullModel: boolean;
  let limitationReason: string | undefined;

  if (report.sourceFormat === 'pbip') {
    modelStrategy = 'preserve_pbip';
    canCompileFullModel = true;
  } else if (report.sourceFormat === 'pbit' && report.modelAvailability === 'full_schema') {
    modelStrategy = 'synthesize_tmdl';
    canCompileFullModel = true;
  } else {
    modelStrategy = 'layout_only_blocked';
    canCompileFullModel = false;
    limitationReason = isZh
      ? '二进制 .pbix 文件包含压缩的 VertiPaq 模型，无法直接还原完整语义模型源码。请先在 Power BI Desktop 中点击「文件 → 导出 → Power BI 模板 (.pbit)」，再导入 .pbit 进行一键重构。'
      : 'Binary .pbix files contain a compressed VertiPaq DataModel without readable schema metadata. Export a .pbit template from Power BI Desktop (File -> Export -> Power BI template) and import the .pbit to rebuild with full model and DAX preserved.';
  }

  return {
    projectName,
    sourceReport: report,
    blueprint,
    canCompileFullModel,
    modelStrategy,
    limitationReason,
    beforeAfter: {
      oldPageCount: report.stats.pageCount,
      newPageCount: pages.length,
      oldVisualCount: report.stats.visualCount,
      newVisualCount,
      preservedTableCount: report.stats.tableCount,
      preservedMeasureCount: report.stats.measureCount,
      preservedRelationshipCount: report.stats.relationshipCount,
      slotMappings,
    },
  };
}

function indentMultilineBlock(code: string, baseTabs: string): string[] {
  return code
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => (line.trim() ? `${baseTabs}${line.replace(/^\t+/, (m) => m)}` : ''));
}

function buildSafeInlineStubM(columns: Array<{ name: string; dataType: string }>): string {
  const colNames = columns.map((c) => `"${c.name.replace(/"/g, '""')}"`).join(', ');
  return [
    'let',
    `    Source = #table({${colNames}}, {})`,
    'in',
    '    Source',
  ].join('\n');
}

function synthesizeTableTmdl(
  table: DissectedTable,
  tableMeasures: DissectedMeasure[],
): string {
  const lines: string[] = [`table ${tmdlQuote(table.name)}`, ''];

  // Measures on this table
  for (const m of tableMeasures) {
    if (m.description?.trim()) {
      lines.push(`\t/// ${m.description.replace(/\r?\n/g, ' ').trim()}`);
    }
    const expr = (m.expression || 'BLANK()').replace(/\r\n/g, '\n').trim() || 'BLANK()';
    const qName = tmdlQuote(m.name);
    if (expr.includes('\n')) {
      lines.push(`\tmeasure ${qName} = \`\`\``);
      for (const row of expr.split('\n')) {
        lines.push(`\t\t${row}`);
      }
      lines.push('\t\t```');
    } else {
      lines.push(`\tmeasure ${qName} = ${expr}`);
    }
    lines.push(`\t\tformatString: ${m.formatString || '#,0.0'}`);
    if (m.displayFolder) {
      lines.push(`\t\tdisplayFolder: ${m.displayFolder}`);
    }
    lines.push('');
  }

  // Columns
  if (table.columns.length > 0) {
    for (const col of table.columns) {
      lines.push(`\tcolumn ${tmdlQuote(col.name)}`);
      lines.push(`\t\tdataType: ${mapTmdlDataType(col.dataType)}`);
      if (col.isHidden) lines.push('\t\tisHidden');
      lines.push('\t\tsummarizeBy: none');
      lines.push(`\t\tsourceColumn: ${col.name}`);
      lines.push('');
    }
  } else {
    lines.push(
      '\tcolumn Dummy',
      '\t\tdataType: int64',
      '\t\tisHidden',
      '\t\tformatString: 0',
      '\t\tsummarizeBy: none',
      '\t\tsourceColumn: [Dummy]',
      '',
    );
  }

  // Partition
  if (table.columns.length === 0) {
    lines.push(
      `\tpartition ${tmdlQuote(table.name)} = calculated`,
      '\t\tmode: import',
      '\t\tsource = ROW("Dummy", 0)',
      '',
    );
  } else if (
    table.sourceKind === 'calculated' &&
    table.partitionExpression &&
    !PERSONAL_PATH_RE.test(table.partitionExpression)
  ) {
    const calcExpr = table.partitionExpression.replace(/\r\n/g, '\n').trim();
    lines.push(`\tpartition ${tmdlQuote(table.name)} = calculated`);
    lines.push('\t\tmode: import');
    if (calcExpr.includes('\n')) {
      lines.push('\t\tsource =');
      lines.push(...indentMultilineBlock(calcExpr, '\t\t\t'));
    } else {
      lines.push(`\t\tsource = ${calcExpr}`);
    }
    lines.push('');
  } else {
    const rawM = table.partitionExpression?.trim();
    const canReuseRawM =
      Boolean(rawM) &&
      !/type\s+table\s*\[/i.test(rawM!) &&
      !PERSONAL_PATH_RE.test(rawM!);
    const mCode = canReuseRawM ? rawM! : buildSafeInlineStubM(table.columns);
    lines.push(`\tpartition ${tmdlQuote(table.name)} = m`);
    lines.push('\t\tmode: import');
    lines.push('\t\tsource =');
    lines.push(...indentMultilineBlock(mCode, '\t\t\t'));
    lines.push('');
  }

  return lines.join('\n');
}

function synthesizeSemanticModelFromReport(
  projectName: string,
  report: DissectReport,
  culture: ModelCulture,
): Map<string, string> {
  const files = new Map<string, string>();
  const root = `${projectName}.SemanticModel`;
  const def = `${root}/definition`;

  files.set(
    `${root}/.platform`,
    JSON.stringify(
      {
        $schema:
          'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json',
        metadata: {
          type: 'SemanticModel',
          displayName: projectName,
        },
        config: {
          version: '2.0',
          logicalId: stableUuid(`sm_rebuild_${projectName}`),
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
        $schema:
          'https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json',
        version: '4.0',
        settings: {},
      },
      null,
      2,
    ) + '\n',
  );

  files.set(
    `${def}/database.tmdl`,
    `database ${tmdlQuote(projectName)}\n\tcompatibilityLevel: 1601\n`,
  );

  files.set(
    `${def}/cultures/${culture}.tmdl`,
    `cultureInfo ${culture}\n\n\tlinguisticMetadata =\n\t\t\t{\n\t\t\t  "Version": "1.0.0",\n\t\t\t  "Language": "${culture}"\n\t\t\t}\n\t\tcontentType: json\n`,
  );

  // Group measures by owning table
  const measuresByTable = new Map<string, DissectedMeasure[]>();
  for (const m of report.measures) {
    const owner = m.table || '_Measures';
    const list = measuresByTable.get(owner) ?? [];
    list.push(m);
    measuresByTable.set(owner, list);
  }

  // Ensure every table that owns measures exists in tablesToEmit
  const tablesToEmit: DissectedTable[] = [...report.tables];
  const existingTableNames = new Set(tablesToEmit.map((t) => t.name));
  for (const owner of measuresByTable.keys()) {
    if (!existingTableNames.has(owner)) {
      tablesToEmit.push({
        name: owner,
        role: 'measures',
        columns: [],
        sourceKind: 'calculated',
      });
      existingTableNames.add(owner);
    }
  }

  const refOrder: string[] = [];
  for (const tbl of tablesToEmit) {
    const tblMeasures = measuresByTable.get(tbl.name) ?? [];
    const tmdl = synthesizeTableTmdl(tbl, tblMeasures);
    files.set(`${def}/tables/${safeFileSegment(tbl.name)}.tmdl`, tmdl);
    refOrder.push(tbl.name);
  }

  if (report.relationships.length > 0) {
    const relLines: string[] = [];
    for (let i = 0; i < report.relationships.length; i++) {
      const rel = report.relationships[i];
      const relId =
        rel.name && /^[A-Za-z0-9_-]+$/.test(rel.name)
          ? rel.name
          : stableUuid(`rel_${i}_${rel.fromTable}_${rel.fromColumn}_${rel.toTable}_${rel.toColumn}`);
      relLines.push(`relationship ${relId}`);
      if (!rel.isActive) relLines.push('\tisActive: false');
      relLines.push(`\tfromColumn: ${tmdlQuote(rel.fromTable)}.${tmdlQuote(rel.fromColumn)}`);
      relLines.push(`\ttoColumn: ${tmdlQuote(rel.toTable)}.${tmdlQuote(rel.toColumn)}`);
      relLines.push('');
    }
    files.set(`${def}/relationships.tmdl`, relLines.join('\n'));
  }

  const modelLines: string[] = [
    'model Model',
    `\tculture: ${culture}`,
    '\tdefaultPowerBIDataSourceVersion: powerBI_V3',
    `\tsourceQueryCulture: ${culture}`,
    '\tannotation __PBI_TimeIntelligenceEnabled = 0',
    '',
  ];
  for (const tName of refOrder) {
    modelLines.push(`ref table ${tmdlQuote(tName)}`);
  }
  modelLines.push('');
  modelLines.push(`ref cultureInfo ${culture}`);
  modelLines.push('');
  files.set(`${def}/model.tmdl`, modelLines.join('\n'));

  return files;
}

/**
 * Compiles a LegacyRebuildPlan into a complete PBIP bundle (ZIP + file map + G1 gate report).
 * - When preservedSemanticFiles are provided (PBIP rebuild), copies them verbatim under
 *   `${projectName}.SemanticModel/` and compiles a brand-new `${projectName}.Report/`.
 * - When sourceReport.modelAvailability === 'full_schema' (PBIT rebuild), synthesizes valid TMDL.
 * - Otherwise throws a clear actionable error for binary `.pbix`.
 */
export async function compileLegacyRebuildBundle(
  plan: LegacyRebuildPlan,
  options: {
    preservedSemanticFiles?: PreservedSemanticFile[];
    userTemplates?: TemplateManifest[];
  } = {},
): Promise<CompileResult> {
  const merged = new Map<string, string | Uint8Array>();
  const projectName = plan.projectName;
  const culture: ModelCulture = plan.blueprint.culture ?? 'en-US';
  const locale: AppLocale = culture === 'zh-CN' ? 'zh' : 'en';

  const preserved = options.preservedSemanticFiles ?? [];
  if (preserved.length > 0) {
    let copiedCount = 0;
    for (const file of preserved) {
      const normalized = file.path.replace(/\\/g, '/').replace(/^\/+/, '');
      // Never copy any legacy *.Report/ files
      if (/(?:^|\/)[^/]*\.Report\//i.test(normalized)) continue;
      const match = normalized.match(/(?:^|\/)[^/]*\.SemanticModel\/(.+)$/i);
      if (!match) continue;
      const subPath = match[1];
      merged.set(`${projectName}.SemanticModel/${subPath}`, file.content);
      copiedCount++;
    }
    if (copiedCount === 0) {
      throw new Error(
        'No valid .SemanticModel/ files were found in preservedSemanticFiles for PBIP rebuild.',
      );
    }
  } else if (plan.sourceReport.modelAvailability === 'full_schema') {
    const synthesized = synthesizeSemanticModelFromReport(projectName, plan.sourceReport, culture);
    for (const [k, v] of synthesized.entries()) {
      merged.set(k, v);
    }
  } else {
    throw new Error(
      plan.limitationReason ||
        'Binary .pbix contains no semantic model schema. Export a .pbit template from Power BI Desktop first.',
    );
  }

  const theme = getThemeById(plan.blueprint.themeId);
  const { files: reportFiles, visualCount, pageCount, usedHtmlVisual } = compileReportFiles(
    plan.blueprint,
    {
      theme,
      userTemplates: options.userTemplates,
    },
  );

  for (const [k, v] of reportFiles.entries()) {
    merged.set(k, v);
  }

  const gateReport = runStaticGates(merged, { locale });

  const zip = new JSZip();
  for (const [relPath, content] of merged.entries()) {
    zip.file(relPath, content);
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

  return {
    projectName,
    files: merged,
    zipBytes,
    gateReport,
    stats: {
      tableCount: plan.sourceReport.stats.tableCount,
      relationshipCount: plan.sourceReport.stats.relationshipCount,
      measureCount: plan.sourceReport.stats.measureCount,
      pageCount,
      visualCount,
      fileCount: merged.size,
      requiresOnlineHtmlVisual: usedHtmlVisual,
    },
  };
}
