import {
  HTML_CONTENT_SECURE_GUID,
  type FieldRef,
  type PageSpec,
  type ReportBlueprint,
  type SlotConfig,
  type TemplateManifest,
  type TemplateSlotDef,
  type ThemeDefinition,
} from '../types/blueprint';
import { CANVAS_HEIGHT, CANVAS_WIDTH, resolveTemplate } from './templates';
import { buildPowerBiThemeFileName, buildPowerBiThemeJson } from './themes';

const SCHEMA_PBIP = 'https://developer.microsoft.com/json-schemas/fabric/pbip/pbipProperties/1.0.0/schema.json';
const SCHEMA_PLATFORM = 'https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json';
const SCHEMA_PBIR = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definitionProperties/2.0.0/schema.json';
const SCHEMA_VERSION = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/versionMetadata/1.0.0/schema.json';
const SCHEMA_PAGES = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json';
const SCHEMA_PAGE = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.1.0/schema.json';
const SCHEMA_REPORT = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/report/3.3.0/schema.json';
const SCHEMA_VISUAL = 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.5.0/schema.json';

const BASE_THEME_NAME = 'CY24SU10';
const BASE_THEME_REL_PATH = `BaseThemes/${BASE_THEME_NAME}.json`;

function stableId(prefix: string, seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function stableUuid(seed: string): string {
  const a = stableId('', seed).padStart(8, '0');
  const b = stableId('', `${seed}_b`).padStart(8, '0');
  const c = stableId('', `${seed}_c`).padStart(8, '0');
  const d = stableId('', `${seed}_d`).padStart(8, '0');
  return `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-a${c.slice(1, 4)}-${c.slice(4, 8)}${d}`;
}

function lit(val: string) {
  return { expr: { Literal: { Value: val } } };
}

function litStr(text: string) {
  return lit(`'${String(text).replace(/'/g, "''")}'`);
}

function colProj(table: string, column: string) {
  return {
    field: {
      Column: {
        Expression: { SourceRef: { Entity: table } },
        Property: column,
      },
    },
    queryRef: `${table}.${column}`,
    nativeQueryRef: column,
  };
}

function measureProj(measure: string, table = '_Measures') {
  return {
    field: {
      Measure: {
        Expression: { SourceRef: { Entity: table } },
        Property: measure,
      },
    },
    queryRef: `${table}.${measure}`,
    nativeQueryRef: measure,
  };
}

function refToProj(ref: FieldRef) {
  if (ref.measure) return measureProj(ref.measure, ref.table ?? '_Measures');
  if (ref.table && ref.column) return colProj(ref.table, ref.column);
  return null;
}

function baseContainer(
  name: string,
  visualType: string,
  pos: { x: number; y: number; width: number; height: number },
  z: number,
  opts: {
    queryState?: Record<string, unknown>;
    objects?: Record<string, unknown>;
    vco?: Record<string, unknown>;
  },
) {
  const visual: Record<string, unknown> = { visualType };
  if (opts.queryState) visual.query = { queryState: opts.queryState };
  if (opts.objects) visual.objects = opts.objects;
  if (opts.vco) visual.visualContainerObjects = opts.vco;
  return {
    $schema: SCHEMA_VISUAL,
    name,
    position: {
      x: pos.x,
      y: pos.y,
      z,
      height: pos.height,
      width: pos.width,
      tabOrder: z,
    },
    visual,
  };
}

function buildVisualJson(
  visName: string,
  slotDef: TemplateSlotDef,
  cfg: SlotConfig,
  pos: { x: number; y: number; width: number; height: number },
  z: number,
  theme: ThemeDefinition,
): { visual: Record<string, unknown> | null; usedHtml: boolean } {
  const vtype = cfg.visualType ?? slotDef.visualType;

  if (vtype === 'textbox' || vtype === 'placeholder') {
    const paragraphs: Array<Record<string, unknown>> = [];
    const title = cfg.title ?? slotDef.defaultTitle ?? (vtype === 'placeholder' ? '占位积木' : '');
    if (title) {
      paragraphs.push({
        textRuns: [
          {
            value: title,
            textStyle: {
              fontFamily: 'Microsoft YaHei',
              fontSize: '16pt',
              fontWeight: 'bold',
              color: theme.textPrimary,
            },
          },
        ],
      });
    }
    if (cfg.subtitle) {
      paragraphs.push({
        textRuns: [
          {
            value: cfg.subtitle,
            textStyle: {
              fontFamily: 'Microsoft YaHei',
              fontSize: '10pt',
              color: theme.textMuted,
            },
          },
        ],
      });
    }
    if (paragraphs.length === 0) paragraphs.push({ textRuns: [{ value: ' ' }] });
    return {
      visual: baseContainer(visName, 'textbox', pos, z, {
        objects: { general: [{ properties: { paragraphs } }] },
        vco: {
          background: [{ properties: { show: lit('false') } }],
          border: [{ properties: { show: lit('false') } }],
          title: [{ properties: { show: lit('false') } }],
        },
      }),
      usedHtml: false,
    };
  }

  if (vtype === 'actionButton') {
    const actionType = cfg.action ?? slotDef.action ?? 'PageNavigation';
    const label = cfg.label ?? cfg.title ?? (actionType === 'Back' ? '返回' : '进入页面');
    const linkProps: Record<string, unknown> = {
      show: lit('true'),
      type: litStr(actionType),
    };
    if (actionType === 'PageNavigation' && cfg.targetPage) {
      linkProps.navigationSection = litStr(cfg.targetPage);
    }
    return {
      visual: baseContainer(visName, 'actionButton', pos, z, {
        objects: {
          text: [
            { properties: { show: lit('true') } },
            {
              properties: {
                text: litStr(label),
                fontFamily: litStr('Microsoft YaHei'),
                fontSize: lit('11D'),
                bold: lit('true'),
              },
              selector: { id: 'default' },
            },
          ],
        },
        vco: {
          title: [{ properties: { show: lit('false') } }],
          visualLink: [{ properties: linkProps }],
        },
      }),
      usedHtml: false,
    };
  }

  if (vtype === 'card' || vtype === 'cardVisual') {
    if (!cfg.measure) return { visual: null, usedHtml: false };
    const proj = measureProj(cfg.measure, cfg.table ?? '_Measures');
    const title = cfg.title ?? cfg.measure;
    if (vtype === 'cardVisual') {
      return {
        visual: baseContainer(visName, 'cardVisual', pos, z, {
          queryState: { Data: { projections: [proj] } },
          objects: { value: [{ properties: { labelDisplayUnits: lit('1D') } }] },
          vco: { title: [{ properties: { show: lit('true'), text: litStr(title) } }] },
        }),
        usedHtml: false,
      };
    }
    // Classic card anti-clip iron rules
    return {
      visual: baseContainer(visName, 'card', pos, z, {
        queryState: { Values: { projections: [proj] } },
        objects: {
          labels: [
            {
              properties: {
                fontSize: lit('22D'),
                bold: lit('true'),
                labelDisplayUnits: lit('1D'),
              },
            },
          ],
          categoryLabels: [{ properties: { show: lit('false') } }],
        },
        vco: { title: [{ properties: { show: lit('true'), text: litStr(title) } }] },
      }),
      usedHtml: false,
    };
  }

  if (vtype === 'slicer') {
    if (!cfg.table || !cfg.column) return { visual: null, usedHtml: false };
    const style = cfg.style ?? slotDef.style ?? 'dropdown';
    const objects =
      style === 'horizontal_tile'
        ? {
            data: [{ properties: { mode: lit("'Basic'") } }],
            general: [{ properties: { orientation: lit('1D') } }],
            header: [{ properties: { show: lit('false') } }],
          }
        : {
            data: [{ properties: { mode: lit("'Dropdown'") } }],
            header: [{ properties: { show: lit('true') } }],
          };
    return {
      visual: baseContainer(visName, 'slicer', pos, z, {
        queryState: { Values: { projections: [colProj(cfg.table, cfg.column)] } },
        objects,
        vco: { title: [{ properties: { show: lit('false') } }] },
      }),
      usedHtml: false,
    };
  }

  if (
    vtype === 'lineChart' ||
    vtype === 'clusteredBarChart' ||
    vtype === 'clusteredColumnChart' ||
    vtype === 'lineClusteredColumnComboChart'
  ) {
    const queryState: Record<string, unknown> = {};
    if (cfg.category) {
      const p = refToProj(cfg.category);
      if (p) queryState.Category = { projections: [p] };
    }
    if (cfg.series) {
      const p = refToProj(cfg.series);
      if (p) queryState.Series = { projections: [p] };
    }
    const yProjs = (cfg.y ?? []).map(refToProj).filter(Boolean);
    if (yProjs.length > 0) queryState.Y = { projections: yProjs };
    const y2Projs = (cfg.y2 ?? []).map(refToProj).filter(Boolean);
    if (y2Projs.length > 0) queryState.Y2 = { projections: y2Projs };
    if (Object.keys(queryState).length === 0) return { visual: null, usedHtml: false };
    return {
      visual: baseContainer(visName, vtype, pos, z, {
        queryState,
        vco: { title: [{ properties: { show: lit('true'), text: litStr(cfg.title ?? '分析图表') } }] },
      }),
      usedHtml: false,
    };
  }

  if (vtype === 'tableEx') {
    const projs = [
      ...(cfg.columns ?? []).map(refToProj),
      ...(cfg.measures ?? []).map((m) => measureProj(m)),
    ].filter(Boolean);
    if (projs.length === 0) return { visual: null, usedHtml: false };
    return {
      visual: baseContainer(visName, 'tableEx', pos, z, {
        queryState: { Values: { projections: projs } },
        vco: { title: [{ properties: { show: lit('true'), text: litStr(cfg.title ?? '明细汇总表') } }] },
      }),
      usedHtml: false,
    };
  }

  if (vtype === 'pivotTable') {
    const queryState: Record<string, unknown> = {};
    const rows = (cfg.rows ?? []).map(refToProj).filter(Boolean);
    const cols = (cfg.columns ?? []).map(refToProj).filter(Boolean);
    const vals = (cfg.values ?? []).map(refToProj).filter(Boolean);
    if (rows.length > 0) queryState.Rows = { projections: rows };
    if (cols.length > 0) queryState.Columns = { projections: cols };
    if (vals.length > 0) queryState.Values = { projections: vals };
    if (Object.keys(queryState).length === 0) return { visual: null, usedHtml: false };
    return {
      visual: baseContainer(visName, 'pivotTable', pos, z, {
        queryState,
        vco: { title: [{ properties: { show: lit('true'), text: litStr(cfg.title ?? '透视矩阵') } }] },
      }),
      usedHtml: false,
    };
  }

  if (vtype === HTML_CONTENT_SECURE_GUID) {
    if (!cfg.measure) return { visual: null, usedHtml: false };
    return {
      visual: baseContainer(visName, HTML_CONTENT_SECURE_GUID, pos, z, {
        queryState: {
          content: { projections: [measureProj(cfg.measure, cfg.table ?? '_Measures')] },
        },
        objects: {
          contentFormatting: [{ properties: { legacyRendering: lit('false') } }],
        },
        vco: {
          title: [{ properties: { show: lit('false') } }],
          background: [{ properties: { show: lit('false') } }],
          border: [{ properties: { show: lit('false') } }],
        },
      }),
      usedHtml: true,
    };
  }

  return { visual: null, usedHtml: false };
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function compileReportFiles(
  blueprint: ReportBlueprint,
  options: { theme: ThemeDefinition; userTemplates?: TemplateManifest[] },
): { files: Map<string, string | Uint8Array>; visualCount: number; pageCount: number; usedHtmlVisual: boolean } {
  const { theme, userTemplates = [] } = options;
  const files = new Map<string, string | Uint8Array>();
  const proj = blueprint.projectName;
  const reportRoot = `${proj}.Report`;
  const defRoot = `${reportRoot}/definition`;

  const themeFileName = buildPowerBiThemeFileName(theme);
  const themeJson = buildPowerBiThemeJson(theme);

  files.set(
    `${proj}.pbip`,
    JSON.stringify(
      {
        $schema: SCHEMA_PBIP,
        version: '1.0',
        artifacts: [{ report: { path: `${proj}.Report` } }],
        settings: { enableAutoRecovery: true },
      },
      null,
      2,
    ) + '\n',
  );

  files.set(
    `${reportRoot}/.platform`,
    JSON.stringify(
      {
        $schema: SCHEMA_PLATFORM,
        metadata: { type: 'Report', displayName: proj },
        config: { version: '2.0', logicalId: stableUuid(`rpt_${proj}`) },
      },
      null,
      2,
    ) + '\n',
  );

  files.set(
    `${reportRoot}/definition.pbir`,
    JSON.stringify(
      {
        $schema: SCHEMA_PBIR,
        version: '4.0',
        datasetReference: {
          byPath: { path: `../${proj}.SemanticModel` },
        },
      },
      null,
      2,
    ) + '\n',
  );

  files.set(
    `${defRoot}/version.json`,
    JSON.stringify({ $schema: SCHEMA_VERSION, version: '2.0.0' }, null, 2) + '\n',
  );

  // Copy custom theme JSON
  files.set(
    `${reportRoot}/StaticResources/RegisteredResources/${themeFileName}`,
    JSON.stringify(themeJson, null, 2) + '\n',
  );

  const pagesToCompile: PageSpec[] = [...blueprint.pages];
  const needsHiddenExport =
    pagesToCompile.some((p) => p.templateId === 'china_multiview') &&
    !pagesToCompile.some((p) => p.hidden);

  if (needsHiddenExport) {
    const firstDimTable = blueprint.model.tables.find((t) => t.role === 'fact');
    const cols = firstDimTable
      ? firstDimTable.columns.slice(0, 4).map((c) => ({ table: firstDimTable.name, column: c.name }))
      : [];
    const ms = blueprint.measures.filter((m) => m.enabled && m.group !== 'html').slice(0, 4).map((m) => m.name);
    pagesToCompile.push({
      id: 'page_auto_export',
      name: 'Page_Auto_FullExport',
      displayName: '全量数据导出页',
      templateId: 'detail_drillthrough',
      hidden: true,
      slots: {
        back_button: { visible: true, label: '返回', action: 'Back' },
        header: { visible: true, title: '全量明细数据导出（隐藏页）' },
        detail_table: { visible: true, title: '全量明细', columns: cols, measures: ms },
      },
    });
  }

  let usedHtmlVisual = false;
  let visualCount = 0;
  const pageOrder: string[] = [];
  const registeredExtraResources: Array<{ name: string; path: string; type: string }> = [];

  for (const page of pagesToCompile) {
    const tpl = resolveTemplate(page.templateId, userTemplates);
    const tplPage =
      tpl.pages && tpl.pages.length > 0
        ? tpl.pages.find((tp) => tp.pageKey === page.templatePageKey) ?? tpl.pages[0]
        : null;
    const width = tplPage?.width ?? tpl.canvas.width ?? CANVAS_WIDTH;
    const height = tplPage?.height ?? tpl.canvas.height ?? CANVAS_HEIGHT;
    const slotsDef = tplPage?.slots ?? tpl.slots;

    if (tpl.harvestedResources) {
      for (const res of tpl.harvestedResources) {
        const resPath = `${reportRoot}/StaticResources/RegisteredResources/${res.name}`;
        if (!files.has(resPath)) {
          files.set(resPath, base64ToBytes(res.base64));
          registeredExtraResources.push({ name: res.name, path: res.name, type: 'Image' });
        }
      }
    }

    const pageId = stableId('p', page.name);
    pageOrder.push(pageId);

    const pageJson: Record<string, unknown> = {
      $schema: SCHEMA_PAGE,
      name: pageId,
      displayName: page.displayName,
      displayOption: 'FitToPage',
      height,
      width,
    };
    if (page.hidden) pageJson.visibility = 'HiddenInViewMode';
    files.set(`${defRoot}/pages/${pageId}/page.json`, JSON.stringify(pageJson, null, 2) + '\n');

    let z = 1000;
    for (const [slotKey, slotDef] of Object.entries(slotsDef)) {
      const cfg = page.slots[slotKey];
      if (!cfg || !cfg.visible) continue;

      let w = slotDef.width;
      // Paired-slot expand rule: if html_interactive is hidden, widen html_detail cleanly
      if (
        slotKey === 'html_detail' &&
        slotDef.expandWidth &&
        slotsDef.html_interactive &&
        !page.slots.html_interactive?.visible
      ) {
        w = slotDef.expandWidth;
      }

      const visName = stableId('v', `${page.name}_${slotKey}`);
      const pos = { x: slotDef.x, y: slotDef.y, width: w, height: slotDef.height };
      const { visual, usedHtml } = buildVisualJson(visName, slotDef, cfg, pos, z, theme);
      if (!visual) continue;
      if (usedHtml) usedHtmlVisual = true;
      files.set(`${defRoot}/pages/${pageId}/visuals/${visName}/visual.json`, JSON.stringify(visual, null, 2) + '\n');
      visualCount++;
      z += 100;
    }
  }

  files.set(
    `${defRoot}/pages/pages.json`,
    JSON.stringify(
      {
        $schema: SCHEMA_PAGES,
        pageOrder,
        activePageName: pageOrder[0] ?? '',
      },
      null,
      2,
    ) + '\n',
  );

  const reportJson: Record<string, unknown> = {
    $schema: SCHEMA_REPORT,
    themeCollection: {
      baseTheme: {
        name: BASE_THEME_NAME,
        reportVersionAtImport: { visual: '2.0.0', report: '2.0.0', page: '2.0.0' },
        type: 'SharedResources',
      },
      customTheme: {
        name: themeFileName,
        reportVersionAtImport: { visual: '2.0.0', report: '2.0.0', page: '2.0.0' },
        type: 'RegisteredResources',
      },
    },
    resourcePackages: [
      {
        name: 'SharedResources',
        type: 'SharedResources',
        items: [{ name: BASE_THEME_NAME, path: BASE_THEME_REL_PATH, type: 'BaseTheme' }],
      },
      {
        name: 'RegisteredResources',
        type: 'RegisteredResources',
        items: [
          { name: themeFileName, path: themeFileName, type: 'CustomTheme' },
          ...registeredExtraResources,
        ],
      },
    ],
    settings: {
      useStylableVisualContainerHeader: true,
      exportDataMode: 'AllowSummarized',
      defaultDrillFilterOtherVisuals: true,
      allowChangeFilterTypes: true,
      useEnhancedTooltips: true,
    },
  };

  if (usedHtmlVisual) {
    reportJson.publicCustomVisuals = [HTML_CONTENT_SECURE_GUID];
  }

  files.set(`${defRoot}/report.json`, JSON.stringify(reportJson, null, 2) + '\n');

  return { files, visualCount, pageCount: pagesToCompile.length, usedHtmlVisual };
}
