import JSZip from 'jszip';
import { HTML_CONTENT_SECURE_GUID } from '../types/blueprint';
import type {
  DissectedFieldBinding,
  DissectedMeasure,
  DissectedPage,
  DissectedRelationship,
  DissectedTable,
  DissectedVisual,
  DissectReport,
} from '../types/dissector';
import { runStaticGates } from './gates';

export function decodeZipText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.slice(2)).replace(/\0/g, '');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.slice(2)).replace(/\0/g, '');
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.slice(3)).replace(/\0/g, '');
  }
  // Heuristic UTF-16LE (PBIX Report/Layout and DataModelSchema are often UTF-16LE without BOM)
  let zeroCount = 0;
  const sampleLen = Math.min(bytes.length, 256);
  for (let i = 1; i < sampleLen; i += 2) {
    if (bytes[i] === 0) zeroCount++;
  }
  if (sampleLen >= 4 && zeroCount > sampleLen / 6) {
    return new TextDecoder('utf-16le').decode(bytes).replace(/\0/g, '');
  }
  return new TextDecoder('utf-8').decode(bytes).replace(/\0/g, '');
}

function classifySourceKind(expr: string | undefined): DissectedTable['sourceKind'] {
  if (!expr) return 'unknown';
  const low = expr.toLowerCase();
  if (low.includes('sql.database') || low.includes('oledb') || low.includes('odbc')) return 'sql_database';
  if (low.includes('sharepoint.')) return 'sharepoint';
  if (low.includes('excel.workbook') || low.includes('csv.document') || low.includes('file.contents')) return 'excel_or_csv';
  if (low.includes('#table(') || low.includes('table.fromrows')) return 'inline_m';
  if (low.includes('row(') || low.includes('datatable(') || low.includes('calendar(')) return 'calculated';
  return 'unknown';
}

function extractBindingFromField(
  role: string,
  field: Record<string, unknown> | undefined,
  queryRef: string,
): DissectedFieldBinding {
  if (!field) {
    return { role, queryRef, resolutionStatus: 'unresolved_expression' };
  }
  const col = field.Column as { Expression?: { SourceRef?: { Entity?: string } }; Property?: string } | undefined;
  if (col?.Property) {
    return {
      role,
      table: col.Expression?.SourceRef?.Entity,
      column: col.Property,
      queryRef,
      resolutionStatus: 'resolved',
    };
  }
  const meas = field.Measure as { Expression?: { SourceRef?: { Entity?: string } }; Property?: string } | undefined;
  if (meas?.Property) {
    return {
      role,
      table: meas.Expression?.SourceRef?.Entity,
      measure: meas.Property,
      queryRef,
      resolutionStatus: 'resolved',
    };
  }
  return { role, queryRef, resolutionStatus: 'unresolved_expression' };
}

function extractFilterNames(rawFilters: unknown): string[] {
  if (!rawFilters) return [];
  let list: unknown[] = [];
  if (typeof rawFilters === 'string') {
    try {
      const parsed = JSON.parse(rawFilters);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  } else if (Array.isArray(rawFilters)) {
    list = rawFilters;
  }
  return list
    .map((item) => {
      if (!item || typeof item !== 'object') return '';
      const f = item as Record<string, unknown>;
      return String(f.name ?? f.expression ?? 'filter');
    })
    .filter(Boolean);
}

function parseLegacyLayout(layoutJson: Record<string, unknown>): {
  pages: DissectedPage[];
  customVisuals: string[];
  themeName?: string;
} {
  const customVisuals = Array.isArray(layoutJson.publicCustomVisuals)
    ? layoutJson.publicCustomVisuals.map(String)
    : [];
  const themeName = typeof layoutJson.theme === 'string' ? layoutJson.theme : undefined;
  const sections = Array.isArray(layoutJson.sections) ? (layoutJson.sections as Array<Record<string, unknown>>) : [];

  const pages: DissectedPage[] = sections.map((sec, idx) => {
    const containers = Array.isArray(sec.visualContainers)
      ? (sec.visualContainers as Array<Record<string, unknown>>)
      : [];
    const visuals: DissectedVisual[] = [];

    for (let vIdx = 0; vIdx < containers.length; vIdx++) {
      const vc = containers[vIdx];
      let cfg: Record<string, unknown> = {};
      if (typeof vc.config === 'string') {
        try {
          cfg = JSON.parse(vc.config) as Record<string, unknown>;
        } catch {
          cfg = {};
        }
      }
      const single = (cfg.singleVisual ?? {}) as Record<string, unknown>;
      const vType = String(single.visualType ?? 'unknown');
      const bindings: DissectedFieldBinding[] = [];

      const projections = (single.projections ?? {}) as Record<string, Array<{ queryRef?: string }>>;
      const proto = (single.prototypeQuery ?? {}) as {
        Select?: Array<{ Name?: string; Column?: unknown; Measure?: unknown }>;
        From?: Array<{ Name?: string; Entity?: string }>;
      };
      const aliasMap = new Map<string, string>();
      for (const f of proto.From ?? []) {
        if (f.Name && f.Entity) aliasMap.set(f.Name, f.Entity);
      }

      for (const [role, arr] of Object.entries(projections)) {
        for (const p of arr ?? []) {
          const qRef = String(p.queryRef ?? '');
          const selectHit = (proto.Select ?? []).find((s) => s.Name === qRef);
          if (selectHit?.Column && typeof selectHit.Column === 'object') {
            const c = selectHit.Column as { Expression?: { SourceRef?: { Source?: string; Entity?: string } }; Property?: string };
            const tbl = c.Expression?.SourceRef?.Entity ?? (c.Expression?.SourceRef?.Source ? aliasMap.get(c.Expression.SourceRef.Source) : undefined);
            bindings.push({ role, table: tbl, column: c.Property, queryRef: qRef, resolutionStatus: 'resolved' });
          } else if (selectHit?.Measure && typeof selectHit.Measure === 'object') {
            const m = selectHit.Measure as { Expression?: { SourceRef?: { Source?: string; Entity?: string } }; Property?: string };
            const tbl = m.Expression?.SourceRef?.Entity ?? (m.Expression?.SourceRef?.Source ? aliasMap.get(m.Expression.SourceRef.Source) : undefined);
            bindings.push({ role, table: tbl, measure: m.Property, queryRef: qRef, resolutionStatus: 'resolved' });
          } else if (qRef.includes('.')) {
            const [tbl, fld] = qRef.split('.', 2);
            bindings.push({ role, table: tbl, column: fld, queryRef: qRef, resolutionStatus: 'resolved' });
          } else if (qRef) {
            bindings.push({ role, queryRef: qRef, resolutionStatus: 'unresolved_expression' });
          }
        }
      }

      const isCustomHtml = vType.toLowerCase().includes('htmlcontent');
      visuals.push({
        id: String(cfg.name ?? `v_${vIdx + 1}`),
        visualType: vType,
        x: Math.round(Number(vc.x ?? 0)),
        y: Math.round(Number(vc.y ?? 0)),
        width: Math.round(Number(vc.width ?? 200)),
        height: Math.round(Number(vc.height ?? 100)),
        bindings,
        filters: extractFilterNames(vc.filters),
        isCustomHtml,
        isCertifiedHtml: vType === HTML_CONTENT_SECURE_GUID,
      });
    }

    const secCfg =
      typeof sec.config === 'string'
        ? (() => {
            try {
              return JSON.parse(sec.config) as Record<string, unknown>;
            } catch {
              return {};
            }
          })()
        : {};
    const hidden = secCfg.visibility === 1 || secCfg.visibility === 'HiddenInViewMode';

    return {
      id: String(sec.name ?? `page_${idx + 1}`),
      displayName: String(sec.displayName ?? `页面 ${idx + 1}`),
      width: Math.round(Number(sec.width ?? 1280)),
      height: Math.round(Number(sec.height ?? 720)),
      hidden,
      visuals,
      filters: extractFilterNames(sec.filters),
    };
  });

  return { pages, customVisuals, themeName };
}

function parseDataModelSchema(schemaJson: Record<string, unknown>): {
  tables: DissectedTable[];
  measures: DissectedMeasure[];
  relationships: DissectedRelationship[];
} {
  const model = (schemaJson.model ?? schemaJson) as Record<string, unknown>;
  const rawTables = Array.isArray(model.tables) ? (model.tables as Array<Record<string, unknown>>) : [];
  const rawRels = Array.isArray(model.relationships) ? (model.relationships as Array<Record<string, unknown>>) : [];

  const tables: DissectedTable[] = [];
  const measures: DissectedMeasure[] = [];

  for (const t of rawTables) {
    const tName = String(t.name ?? 'Table');
    const cols = (Array.isArray(t.columns) ? t.columns : []).map((c: Record<string, unknown>) => ({
      name: String(c.name ?? ''),
      dataType: String(c.dataType ?? 'string'),
      isHidden: Boolean(c.isHidden),
    }));
    const tMeasures = Array.isArray(t.measures) ? (t.measures as Array<Record<string, unknown>>) : [];
    for (const m of tMeasures) {
      const expr = Array.isArray(m.expression) ? m.expression.join('\n') : String(m.expression ?? '');
      measures.push({
        table: tName,
        name: String(m.name ?? ''),
        expression: expr,
        formatString: typeof m.formatString === 'string' ? m.formatString : undefined,
        displayFolder: typeof m.displayFolder === 'string' ? m.displayFolder : undefined,
        description: typeof m.description === 'string' ? m.description : undefined,
      });
    }

    const parts = Array.isArray(t.partitions) ? (t.partitions as Array<Record<string, unknown>>) : [];
    const src = (parts[0]?.source ?? {}) as Record<string, unknown>;
    const partExpr = Array.isArray(src.expression)
      ? src.expression.join('\n')
      : typeof src.expression === 'string'
        ? src.expression
        : undefined;

    const role: DissectedTable['role'] =
      tName === '_Measures' || (tMeasures.length > 0 && cols.length <= 1)
        ? 'measures'
        : tName.toLowerCase().startsWith('dim')
          ? 'dim'
          : tName.toLowerCase().startsWith('fact')
            ? 'fact'
            : src.type === 'calculated'
              ? 'calculated'
              : 'unknown';

    tables.push({
      name: tName,
      role,
      columns: cols,
      sourceKind: classifySourceKind(partExpr),
      partitionExpression: partExpr,
    });
  }

  const relationships: DissectedRelationship[] = rawRels.map((r, idx) => ({
    name: String(r.name ?? `rel_${idx + 1}`),
    fromTable: String(r.fromTable ?? ''),
    fromColumn: String(r.fromColumn ?? ''),
    toTable: String(r.toTable ?? ''),
    toColumn: String(r.toColumn ?? ''),
    crossFilteringBehavior: String(r.crossFilteringBehavior ?? 'oneDirection'),
    isActive: r.isActive !== false,
  }));

  return { tables, measures, relationships };
}

function summarizeReferencedFields(pages: DissectedPage[]): Array<{ table: string; field: string; visualCount: number }> {
  const counts = new Map<string, { table: string; field: string; visualCount: number }>();
  for (const p of pages) {
    for (const v of p.visuals) {
      for (const b of v.bindings) {
        const tbl = b.table ?? '未知表';
        const fld = b.measure ?? b.column ?? b.queryRef;
        const key = `${tbl}::${fld}`;
        const existing = counts.get(key) ?? { table: tbl, field: fld, visualCount: 0 };
        existing.visualCount++;
        counts.set(key, existing);
      }
    }
  }
  return [...counts.values()].sort((a, b) => b.visualCount - a.visualCount);
}

/**
 * Dissects a `.pbix` or `.pbit` ZIP archive.
 * Gracefully handles opaque binary `DataModel` in `.pbix` files with honest `.pbit` guidance.
 */
export async function dissectPbixOrPbitArchive(fileName: string, bytes: Uint8Array): Promise<DissectReport> {
  const zip = await JSZip.loadAsync(bytes);
  const ext = fileName.toLowerCase().endsWith('.pbit') ? 'pbit' : 'pbix';

  // Parse Report/Layout
  let pages: DissectedPage[] = [];
  let customVisuals: string[] = [];
  let themeName: string | undefined;

  const layoutEntry = Object.keys(zip.files).find((k) => k.toLowerCase() === 'report/layout');
  if (layoutEntry) {
    const rawBytes = await zip.file(layoutEntry)!.async('uint8array');
    const text = decodeZipText(rawBytes);
    const layoutJson = JSON.parse(text) as Record<string, unknown>;
    const parsed = parseLegacyLayout(layoutJson);
    pages = parsed.pages;
    customVisuals = parsed.customVisuals;
    themeName = parsed.themeName;
  }

  // Parse DataModelSchema if present (always in .pbit, occasionally in .pbix)
  const schemaEntry = Object.keys(zip.files).find((k) => k.toLowerCase() === 'datamodelschema');
  const hasBinaryDataModel = Object.keys(zip.files).some((k) => k.toLowerCase() === 'datamodel');

  let tables: DissectedTable[] = [];
  let measures: DissectedMeasure[] = [];
  let relationships: DissectedRelationship[] = [];
  let modelAvailability: DissectReport['modelAvailability'] = 'full_schema';
  let guidanceMessage: string | undefined;

  if (schemaEntry) {
    const rawBytes = await zip.file(schemaEntry)!.async('uint8array');
    const text = decodeZipText(rawBytes);
    const schemaJson = JSON.parse(text) as Record<string, unknown>;
    const parsed = parseDataModelSchema(schemaJson);
    tables = parsed.tables;
    measures = parsed.measures;
    relationships = parsed.relationships;
  } else if (hasBinaryDataModel) {
    modelAvailability = 'layout_only_binary_pbix';
    guidanceMessage =
      '该 .pbix 使用压缩二进制 VertiPaq DataModel，已完成全部页面、视觉对象、字段引用与筛选器拆解。如需查看 100% 完整表关系与 DAX 源码，请在 Power BI Desktop 中点击「文件 → 导出 → Power BI 模板(.pbit)」，再将 .pbit 拖入本工具即可。';
  }

  const visualCount = pages.reduce((acc, p) => acc + p.visuals.length, 0);
  return {
    sourceName: fileName,
    sourceFormat: ext,
    modelAvailability,
    guidanceMessage,
    pages,
    tables,
    relationships,
    measures,
    customVisuals,
    referencedFields: summarizeReferencedFields(pages),
    themeName,
    stats: {
      pageCount: pages.length,
      visualCount,
      tableCount: tables.length,
      measureCount: measures.length,
      relationshipCount: relationships.length,
    },
  };
}

function unquoteTmdl(raw: string): string {
  const s = raw.trim();
  if (s.startsWith("'") && s.endsWith("'")) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

/**
 * Dissects a `.pbip` directory represented as a relative-path Map.
 */
export function dissectPbipFiles(projectName: string, files: Map<string, string | Uint8Array>): DissectReport {
  const tables: DissectedTable[] = [];
  const measures: DissectedMeasure[] = [];
  const relationships: DissectedRelationship[] = [];
  const pages: DissectedPage[] = [];
  let customVisuals: string[] = [];
  let themeName: string | undefined;

  for (const [path, raw] of files.entries()) {
    if (typeof raw !== 'string') continue;

    // TMDL tables
    if (path.includes('/definition/tables/') && path.endsWith('.tmdl')) {
      const lines = raw.split('\n');
      let tName = path.split('/').pop()!.replace(/\.tmdl$/, '');
      const cols: DissectedTable['columns'] = [];
      let curCol: { name: string; dataType: string; isHidden?: boolean } | null = null;
      let curMeasure: {
        name: string;
        exprLines: string[];
        inBackticks: boolean;
        formatString?: string;
        displayFolder?: string;
        description?: string;
      } | null = null;
      let pendingDesc: string | undefined;
      let partExpr: string | undefined;

      const flushMeasure = () => {
        if (!curMeasure) return;
        measures.push({
          table: tName,
          name: curMeasure.name,
          expression: curMeasure.exprLines.join('\n').trim(),
          formatString: curMeasure.formatString,
          displayFolder: curMeasure.displayFolder,
          description: curMeasure.description,
        });
        curMeasure = null;
      };

      for (const line of lines) {
        const tm = line.match(/^table\s+(.+)$/);
        if (tm) {
          tName = unquoteTmdl(tm[1]);
          continue;
        }
        if (curMeasure?.inBackticks) {
          if (line.trim() === '```') {
            curMeasure.inBackticks = false;
          } else {
            curMeasure.exprLines.push(line.replace(/^\t\t/, ''));
          }
          continue;
        }
        const descMatch = line.match(/^\t\/\/\/\s*(.+)$/);
        if (descMatch) {
          pendingDesc = descMatch[1].trim();
          continue;
        }
        const mMatch = line.match(/^\tmeasure\s+('(?:''|[^'])*'|\S+)\s*=\s*(.*)$/);
        if (mMatch) {
          flushMeasure();
          if (curCol) {
            cols.push(curCol);
            curCol = null;
          }
          const rhs = mMatch[2].trim();
          const inBt = rhs === '```';
          curMeasure = {
            name: unquoteTmdl(mMatch[1]),
            exprLines: inBt ? [] : [rhs],
            inBackticks: inBt,
            description: pendingDesc,
          };
          pendingDesc = undefined;
          continue;
        }
        if (curMeasure) {
          const fmt = line.match(/^\t\tformatString:\s*(.+)$/);
          if (fmt) {
            curMeasure.formatString = fmt[1].trim();
            continue;
          }
          const df = line.match(/^\t\tdisplayFolder:\s*(.+)$/);
          if (df) {
            curMeasure.displayFolder = df[1].trim();
            continue;
          }
        }
        const cMatch = line.match(/^\tcolumn\s+('(?:''|[^'])*'|\S+)/);
        if (cMatch) {
          flushMeasure();
          if (curCol) cols.push(curCol);
          curCol = { name: unquoteTmdl(cMatch[1]), dataType: 'string' };
          continue;
        }
        if (curCol) {
          const dt = line.match(/^\t\tdataType:\s*(\S+)/);
          if (dt) curCol.dataType = dt[1];
          if (line.trim() === 'isHidden') curCol.isHidden = true;
        }
        if (line.includes('source =')) {
          flushMeasure();
          if (curCol) {
            cols.push(curCol);
            curCol = null;
          }
          partExpr = raw.slice(raw.indexOf('source =') + 8).trim().slice(0, 500);
        }
      }
      flushMeasure();
      if (curCol) cols.push(curCol);

      tables.push({
        name: tName,
        role: tName === '_Measures' ? 'measures' : tName.startsWith('Dim_') ? 'dim' : tName.startsWith('Fact_') ? 'fact' : 'unknown',
        columns: cols,
        sourceKind: classifySourceKind(partExpr),
        partitionExpression: partExpr,
      });
    }

    // TMDL relationships
    if (path.endsWith('/definition/relationships.tmdl')) {
      const blocks = raw.split(/\n(?=relationship\s+)/);
      for (const blk of blocks) {
        const nameM = blk.match(/^relationship\s+(\S+)/);
        const fromM = blk.match(/fromColumn:\s*(.+)\.([^.\n]+)/);
        const toM = blk.match(/toColumn:\s*(.+)\.([^.\n]+)/);
        if (nameM && fromM && toM) {
          relationships.push({
            name: nameM[1],
            fromTable: unquoteTmdl(fromM[1]),
            fromColumn: unquoteTmdl(fromM[2]),
            toTable: unquoteTmdl(toM[1]),
            toColumn: unquoteTmdl(toM[2]),
            crossFilteringBehavior: 'oneDirection',
            isActive: !/isActive:\s*false/.test(blk),
          });
        }
      }
    }

    // PBIR report.json
    if (path.endsWith('/definition/report.json')) {
      try {
        const rJson = JSON.parse(raw) as {
          publicCustomVisuals?: string[];
          themeCollection?: { customTheme?: { name?: string } };
        };
        customVisuals = rJson.publicCustomVisuals ?? [];
        themeName = rJson.themeCollection?.customTheme?.name;
      } catch {
        // ignore invalid json
      }
    }
  }

  // PBIR pages & visuals
  const pageMap = new Map<string, DissectedPage>();
  for (const [path, raw] of files.entries()) {
    if (typeof raw !== 'string') continue;
    const pm = path.match(/\/definition\/pages\/([^/]+)\/page\.json$/);
    if (pm) {
      try {
        const pj = JSON.parse(raw) as { name?: string; displayName?: string; width?: number; height?: number; visibility?: string };
        pageMap.set(pm[1], {
          id: pj.name ?? pm[1],
          displayName: pj.displayName ?? pm[1],
          width: pj.width ?? 1600,
          height: pj.height ?? 900,
          hidden: pj.visibility === 'HiddenInViewMode',
          visuals: [],
          filters: [],
        });
      } catch {
        // ignore
      }
    }
  }

  for (const [path, raw] of files.entries()) {
    if (typeof raw !== 'string') continue;
    const vm = path.match(/\/definition\/pages\/([^/]+)\/visuals\/([^/]+)\/visual\.json$/);
    if (vm) {
      const page = pageMap.get(vm[1]);
      if (!page) continue;
      try {
        const vj = JSON.parse(raw) as {
          name?: string;
          position?: { x?: number; y?: number; width?: number; height?: number };
          visual?: {
            visualType?: string;
            query?: { queryState?: Record<string, { projections?: Array<{ field?: Record<string, unknown>; queryRef?: string }> }> };
          };
        };
        const vType = vj.visual?.visualType ?? 'unknown';
        const bindings: DissectedFieldBinding[] = [];
        for (const [role, node] of Object.entries(vj.visual?.query?.queryState ?? {})) {
          for (const p of node.projections ?? []) {
            bindings.push(extractBindingFromField(role, p.field, String(p.queryRef ?? '')));
          }
        }
        page.visuals.push({
          id: vj.name ?? vm[2],
          visualType: vType,
          x: vj.position?.x ?? 0,
          y: vj.position?.y ?? 0,
          width: vj.position?.width ?? 200,
          height: vj.position?.height ?? 100,
          bindings,
          filters: [],
          isCustomHtml: vType.toLowerCase().includes('htmlcontent'),
          isCertifiedHtml: vType === HTML_CONTENT_SECURE_GUID,
        });
      } catch {
        // ignore
      }
    }
  }

  pages.push(...pageMap.values());
  const gateReport = runStaticGates(files);
  const visualCount = pages.reduce((acc, p) => acc + p.visuals.length, 0);

  return {
    sourceName: projectName,
    sourceFormat: 'pbip',
    modelAvailability: 'pbip_tmdl',
    pages,
    tables,
    relationships,
    measures,
    customVisuals,
    referencedFields: summarizeReferencedFields(pages),
    themeName,
    gateReport,
    stats: {
      pageCount: pages.length,
      visualCount,
      tableCount: tables.length,
      measureCount: measures.length,
      relationshipCount: relationships.length,
    },
  };
}

export function exportDaxToMarkdown(report: DissectReport): string {
  const lines: string[] = [
    `# ${report.sourceName} — DAX 度量值说明书`,
    '',
    `- 来源格式：\`${report.sourceFormat.toUpperCase()}\``,
    `- 页面数：${report.stats.pageCount}｜视觉对象：${report.stats.visualCount}｜数据表：${report.stats.tableCount}｜度量值：${report.stats.measureCount}`,
    '',
  ];

  if (report.measures.length === 0) {
    lines.push('> 当前文件未包含可读的 DAX 源码（若为二进制 `.pbix`，请在 Power BI Desktop 导出 `.pbit` 后重新拆解）。');
    return lines.join('\n');
  }

  for (const m of report.measures) {
    lines.push(`## ${m.name}`);
    lines.push(`- 所属表：\`${m.table}\``);
    if (m.displayFolder) lines.push(`- 文件夹：\`${m.displayFolder}\``);
    if (m.formatString) lines.push(`- 格式：\`${m.formatString}\``);
    if (m.description) lines.push(`- 说明：${m.description}`);
    lines.push('', '```dax', m.expression, '```', '');
  }
  return lines.join('\n');
}

export function exportDaxToCsv(report: DissectReport): string {
  const esc = (v: string | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['所属表', '度量值名称', '文件夹', '格式', '说明', 'DAX表达式'].map(esc).join(',');
  const rows = report.measures.map((m) =>
    [m.table, m.name, m.displayFolder, m.formatString, m.description, m.expression].map(esc).join(','),
  );
  return `\uFEFF${[header, ...rows].join('\n')}`;
}
