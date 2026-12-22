import type {
  CleanedTableData,
  MeasureSpec,
  ReportBlueprint,
  SlotConfig,
  TemplateSlotDef,
} from '../types/blueprint';

export type ActiveFilters = Record<string, string[]>;

export interface EvaluatedMetricValue {
  raw: number | null;
  formatted: string;
  unsupportedRawDax?: boolean;
}

export interface SlotPreviewPayload {
  kind: 'kpi' | 'slicer' | 'chart' | 'table' | 'pivot' | 'html_banner' | 'html_variance' | 'html_ranking' | 'textbox' | 'button' | 'placeholder';
  kpi?: EvaluatedMetricValue;
  slicerOptions?: string[];
  categories?: string[];
  series?: Array<{ name: string; data: Array<number | null> }>;
  columns?: string[];
  rows?: Array<Array<string | number | null>>;
  htmlItems?: Array<{ label: string; value: string; raw: number | null; ratio?: number }>;
  varianceInfo?: { actual: EvaluatedMetricValue; budget: EvaluatedMetricValue; diff: EvaluatedMetricValue; pct: EvaluatedMetricValue };
}

export function formatMetricValue(val: number | null, formatString?: string): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const fmt = formatString ?? '#,0';
  if (fmt.includes('pp')) {
    const sign = fmt.startsWith('+') && val > 0 ? '+' : '';
    return `${sign}${val.toFixed(1)}pp`;
  }
  if (fmt.includes('%')) {
    const sign = fmt.startsWith('+') && val > 0 ? '+' : '';
    return `${sign}${(val * 100).toFixed(1)}%`;
  }
  const hasDecimals = /\.0/.test(fmt);
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : fmt.startsWith('+') && val > 0 ? '+' : '';
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4 && !hasDecimals && abs > 99999) {
    return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
  }
  return `${sign}${abs.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 1 : 0,
    maximumFractionDigits: hasDecimals ? 1 : 0,
  })}`;
}

function getYearMonth(rawDate: unknown): string {
  const s = String(rawDate ?? '').trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  if (/^\d{4}\/\d{2}/.test(s)) return s.slice(0, 7).replace('/', '-');
  return s;
}

function getQuarter(rawDate: unknown): string {
  const ym = getYearMonth(rawDate);
  const m = Number(ym.slice(5, 7));
  if (m >= 1 && m <= 12) return `Q${Math.ceil(m / 3)}`;
  return 'Q1';
}

function getFieldValue(row: Record<string, unknown>, tableName: string, column: string): unknown {
  if (column in row) return row[column];
  if (tableName === 'Dim_Date') {
    const dateVal = row['日期'] ?? row['Date'] ?? row['期间'];
    if (column === 'YearMonth') return getYearMonth(dateVal);
    if (column === 'Quarter') return getQuarter(dateVal);
    if (column === 'Year') return getYearMonth(dateVal).slice(0, 4);
    if (column === 'MonthLabel') return `${Number(getYearMonth(dateVal).slice(5, 7))}月`;
    if (column === 'Date') return dateVal;
  }
  return undefined;
}

function findCleanedTable(tables: Record<string, CleanedTableData>, nameOrId: string): CleanedTableData | undefined {
  return Object.values(tables).find((t) => t.tableName === nameOrId || t.tableId === nameOrId);
}

function filterRowsForTable(
  table: CleanedTableData,
  filters: ActiveFilters,
): Record<string, unknown>[] {
  const activeEntries = Object.entries(filters).filter(([, vals]) => vals && vals.length > 0);
  if (activeEntries.length === 0) return table.rows;
  return table.rows.filter((row) =>
    activeEntries.every(([key, allowed]) => {
      const [fTbl, fCol] = key.split('.', 2);
      // Skip view switcher filter from data rows
      if (fTbl === 'Dim_ViewSwitch') return true;
      const v = getFieldValue(row, fTbl, fCol);
      if (v === undefined || v === null || v === '') return true;
      return allowed.includes(String(v));
    }),
  );
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const total = y * 12 + (m - 1) + deltaMonths;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

/**
 * Evaluates a single declarative MeasureSpec against in-memory cleaned tables + active slicer filters.
 * Honestly marks `raw_dax` escape-hatch formulas as unsupportedRawDax rather than fabricating numbers.
 */
export function evaluateMeasure(
  measure: MeasureSpec,
  allMeasures: MeasureSpec[],
  tables: Record<string, CleanedTableData>,
  filters: ActiveFilters,
  depth = 0,
): EvaluatedMetricValue {
  if (depth > 8) return { raw: null, formatted: '—' };
  const a = measure.args ?? {};
  const byName = (name: string) => allMeasures.find((m) => m.name === name);
  const evalSub = (name: string, overrideFilters?: ActiveFilters) => {
    const sub = byName(name);
    if (!sub) return { raw: null, formatted: '—' };
    return evaluateMeasure(sub, allMeasures, tables, overrideFilters ?? filters, depth + 1);
  };

  if (measure.recipe === 'raw_dax') {
    return {
      raw: null,
      formatted: '自定义 DAX（需在 Power BI 中求值）',
      unsupportedRawDax: true,
    };
  }

  let raw: number | null = null;

  switch (measure.recipe) {
    case 'sum': {
      const tbl = findCleanedTable(tables, String(a.table ?? ''));
      if (!tbl) break;
      const rows = filterRowsForTable(tbl, filters);
      const col = String(a.column ?? '');
      let sum = 0;
      let hasAny = false;
      for (const r of rows) {
        const n = Number(r[col]);
        if (r[col] !== null && r[col] !== undefined && r[col] !== '' && Number.isFinite(n)) {
          sum += n;
          hasAny = true;
        }
      }
      raw = hasAny ? sum : null;
      break;
    }
    case 'avg': {
      const tbl = findCleanedTable(tables, String(a.table ?? ''));
      if (!tbl) break;
      const rows = filterRowsForTable(tbl, filters);
      const col = String(a.column ?? '');
      let sum = 0;
      let count = 0;
      for (const r of rows) {
        const n = Number(r[col]);
        if (r[col] !== null && r[col] !== undefined && r[col] !== '' && Number.isFinite(n)) {
          sum += n;
          count++;
        }
      }
      raw = count > 0 ? sum / count : null;
      break;
    }
    case 'distinct_count': {
      const tbl = findCleanedTable(tables, String(a.table ?? ''));
      if (!tbl) break;
      const rows = filterRowsForTable(tbl, filters);
      const col = String(a.column ?? '');
      const set = new Set<string>();
      for (const r of rows) {
        const v = String(r[col] ?? '').trim();
        if (v) set.add(v);
      }
      raw = set.size;
      break;
    }
    case 'ratio': {
      const n = evalSub(String(a.numerator ?? '')).raw;
      const d = evalSub(String(a.denominator ?? '')).raw;
      raw = n !== null && d !== null && d !== 0 ? n / d : null;
      break;
    }
    case 'actual_locked': {
      const scenFilter: ActiveFilters = {
        ...filters,
        [`${String(a.scenarioTable)}.${String(a.scenarioColumn)}`]: [String(a.actualValue ?? 'ACTUAL')],
      };
      raw = evalSub(String(a.baseMeasure ?? ''), scenFilter).raw;
      break;
    }
    case 'budget_locked': {
      const scenFilter: ActiveFilters = {
        ...filters,
        [`${String(a.scenarioTable)}.${String(a.scenarioColumn)}`]: [String(a.budgetValue ?? 'BUDGET')],
      };
      raw = evalSub(String(a.baseMeasure ?? ''), scenFilter).raw;
      break;
    }
    case 'variance_delta': {
      const act = evalSub(String(a.actualMeasure ?? '')).raw;
      const bud = evalSub(String(a.budgetMeasure ?? '')).raw;
      raw = act !== null && bud !== null ? act - bud : null;
      break;
    }
    case 'variance_pct': {
      const act = evalSub(String(a.actualMeasure ?? '')).raw;
      const bud = evalSub(String(a.budgetMeasure ?? '')).raw;
      raw = act !== null && bud !== null && bud !== 0 ? (act - bud) / Math.abs(bud) : null;
      break;
    }
    case 'achievement_pct': {
      const act = evalSub(String(a.actualMeasure ?? '')).raw;
      const bud = evalSub(String(a.budgetMeasure ?? '')).raw;
      raw = act !== null && bud !== null && bud !== 0 ? act / bud : null;
      break;
    }
    case 'gross_profit': {
      const rev = evalSub(String(a.revenueMeasure ?? '')).raw;
      const cost = evalSub(String(a.costMeasure ?? '')).raw;
      raw = rev !== null && cost !== null ? rev - cost : null;
      break;
    }
    case 'gross_margin': {
      const rev = evalSub(String(a.revenueMeasure ?? '')).raw;
      const cost = evalSub(String(a.costMeasure ?? '')).raw;
      raw = rev !== null && cost !== null && rev !== 0 ? (rev - cost) / rev : null;
      break;
    }
    case 'margin_pp_delta': {
      const cur = evalSub(String(a.currentMarginMeasure ?? '')).raw;
      const base = evalSub(String(a.baseMarginMeasure ?? '')).raw;
      raw = cur !== null && base !== null ? (cur - base) * 100 : null;
      break;
    }
    case 'unit_scaled': {
      const base = evalSub(String(a.baseMeasure ?? '')).raw;
      const div = Number(a.divisor ?? 10000);
      raw = base !== null && div !== 0 ? base / div : null;
      break;
    }
    case 'ytd': {
      raw = evalSub(String(a.baseMeasure ?? '')).raw;
      break;
    }
    case 'yoy_delta':
    case 'yoy_pct':
    case 'mom_delta':
    case 'mom_pct': {
      const shift = measure.recipe.startsWith('yoy') ? -12 : -1;
      const baseName = String(a.baseMeasure ?? '');
      const selectedMonths = filters['Dim_Date.YearMonth'];
      let curMonths: string[];
      if (selectedMonths && selectedMonths.length > 0) {
        curMonths = selectedMonths;
      } else {
        const allMonths = new Set<string>();
        for (const t of Object.values(tables)) {
          const dc = t.columns.find((c) => c.dataType === 'dateTime');
          if (!dc) continue;
          for (const r of t.rows) {
            const ym = getYearMonth(r[dc.name]);
            if (/^\d{4}-\d{2}$/.test(ym)) allMonths.add(ym);
          }
        }
        const sorted = [...allMonths].sort();
        curMonths = sorted.length > 0 ? [sorted[sorted.length - 1]] : [];
      }
      if (curMonths.length === 0) {
        raw = null;
        break;
      }
      const prevMonths = curMonths.map((ym) => shiftYearMonth(ym, shift));
      const curVal = evalSub(baseName, { ...filters, 'Dim_Date.YearMonth': curMonths }).raw;
      const prevVal = evalSub(baseName, { ...filters, 'Dim_Date.YearMonth': prevMonths }).raw;
      if (curVal === null || prevVal === null) {
        raw = null;
      } else if (measure.recipe.endsWith('delta')) {
        raw = curVal - prevVal;
      } else {
        raw = prevVal !== 0 ? (curVal - prevVal) / Math.abs(prevVal) : null;
      }
      break;
    }
    case 'share_of_total': {
      const cur = evalSub(String(a.baseMeasure ?? '')).raw;
      const dKey = `${String(a.dimTable)}.${String(a.dimColumn)}`;
      const cleared = { ...filters };
      delete cleared[dKey];
      const tot = evalSub(String(a.baseMeasure ?? ''), cleared).raw;
      raw = cur !== null && tot !== null && tot !== 0 ? cur / tot : null;
      break;
    }
    case 'pareto_cum_pct':
    case 'topn_amount':
    case 'semi_additive_eop': {
      raw = evalSub(String(a.baseMeasure ?? '')).raw;
      break;
    }
    default:
      raw = null;
  }

  return {
    raw,
    formatted: formatMetricValue(raw, measure.formatString),
  };
}

function getDistinctColumnValues(
  tables: Record<string, CleanedTableData>,
  tableName: string,
  column: string,
): string[] {
  if (tableName === 'Dim_ViewSwitch') {
    return ['综合概览', '结构排行', '偏差对比'];
  }
  const set = new Set<string>();
  const target = tableName === 'Dim_Date' ? Object.values(tables).filter((t) => t.role === 'fact') : [findCleanedTable(tables, tableName)].filter(Boolean) as CleanedTableData[];
  for (const tbl of target) {
    for (const r of tbl.rows) {
      const v = getFieldValue(r, tableName, column);
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        set.add(String(v));
      }
    }
  }
  return [...set].sort();
}

export function evaluateSlotData(
  slotDef: TemplateSlotDef,
  slotCfg: SlotConfig,
  blueprint: ReportBlueprint,
  tables: Record<string, CleanedTableData>,
  filters: ActiveFilters,
): SlotPreviewPayload {
  const vtype = slotCfg.visualType ?? slotDef.visualType;
  const byName = (name: string) => blueprint.measures.find((m) => m.name === name);

  if (vtype === 'textbox') return { kind: 'textbox' };
  if (vtype === 'actionButton') return { kind: 'button' };
  if (vtype === 'placeholder') return { kind: 'placeholder' };

  if (vtype === 'slicer') {
    const tbl = slotCfg.table ?? '';
    const col = slotCfg.column ?? '';
    return {
      kind: 'slicer',
      slicerOptions: tbl && col ? getDistinctColumnValues(tables, tbl, col) : [],
    };
  }

  if (vtype === 'card' || vtype === 'cardVisual') {
    const m = slotCfg.measure ? byName(slotCfg.measure) : undefined;
    if (!m) return { kind: 'kpi', kpi: { raw: null, formatted: '—' } };
    const ev = evaluateMeasure(m, blueprint.measures, tables, filters);
    return {
      kind: 'kpi',
      kpi: slotCfg.formatOverride && !ev.unsupportedRawDax ? { raw: ev.raw, formatted: formatMetricValue(ev.raw, slotCfg.formatOverride) } : ev,
    };
  }

  if (
    vtype === 'lineChart' ||
    vtype === 'clusteredBarChart' ||
    vtype === 'clusteredColumnChart' ||
    vtype === 'lineClusteredColumnComboChart'
  ) {
    const catTbl = slotCfg.category?.table ?? '';
    const catCol = slotCfg.category?.column ?? '';
    const categories = catTbl && catCol ? getDistinctColumnValues(tables, catTbl, catCol) : [];
    const yRefs = slotCfg.y ?? [];
    const series = yRefs.map((yr) => {
      const m = yr.measure ? byName(yr.measure) : undefined;
      const data = categories.map((cat) => {
        if (!m) return null;
        const scoped: ActiveFilters = { ...filters, [`${catTbl}.${catCol}`]: [cat] };
        return evaluateMeasure(m, blueprint.measures, tables, scoped).raw;
      });
      return { name: yr.measure ?? '指标', data };
    });
    return { kind: 'chart', categories, series };
  }

  if (vtype === 'tableEx') {
    const colRefs = slotCfg.columns ?? [];
    const mNames = slotCfg.measures ?? [];
    const headerCols = [...colRefs.map((c) => c.column ?? ''), ...mNames];
    const primaryFact = Object.values(tables).find((t) => t.role === 'fact');
    if (!primaryFact || colRefs.length === 0) {
      return { kind: 'table', columns: headerCols, rows: [] };
    }
    const filtered = filterRowsForTable(primaryFact, filters);
    const groupMap = new Map<string, string[]>();
    for (const r of filtered) {
      const keyParts = colRefs.map((c) => String(getFieldValue(r, c.table ?? primaryFact.tableName, c.column ?? '') ?? '—'));
      const k = keyParts.join('||');
      if (!groupMap.has(k)) groupMap.set(k, keyParts);
    }
    const rows = [...groupMap.values()].slice(0, 18).map((keyParts) => {
      const scoped: ActiveFilters = { ...filters };
      colRefs.forEach((c, idx) => {
        scoped[`${c.table ?? primaryFact.tableName}.${c.column ?? ''}`] = [keyParts[idx]];
      });
      const metricCells = mNames.map((mn) => {
        const m = byName(mn);
        return m ? evaluateMeasure(m, blueprint.measures, tables, scoped).formatted : '—';
      });
      return [...keyParts, ...metricCells];
    });
    return { kind: 'table', columns: headerCols, rows };
  }

  if (vtype === 'pivotTable') {
    const rowRef = slotCfg.rows?.[0];
    const valRefs = slotCfg.values ?? [];
    const cols = [rowRef?.column ?? '维度', ...valRefs.map((v) => v.measure ?? '指标')];
    const rowVals = rowRef?.table && rowRef?.column ? getDistinctColumnValues(tables, rowRef.table, rowRef.column) : [];
    const rows = rowVals.slice(0, 16).map((rv) => {
      const scoped: ActiveFilters = { ...filters, [`${rowRef!.table}.${rowRef!.column}`]: [rv] };
      const vals = valRefs.map((vr) => {
        const m = vr.measure ? byName(vr.measure) : undefined;
        return m ? evaluateMeasure(m, blueprint.measures, tables, scoped).formatted : '—';
      });
      return [rv, ...vals];
    });
    return { kind: 'pivot', columns: cols, rows };
  }

  if (vtype === 'htmlContent443BE3AD55E043BF878BED274D3A6865') {
    const m = slotCfg.measure ? byName(slotCfg.measure) : undefined;
    if (slotCfg.htmlVariant === 'banner') {
      const list = (Array.isArray(m?.args.measures) ? (m!.args.measures as string[]) : blueprint.measures.filter((x) => x.group !== 'html').slice(0, 4).map((x) => x.name)).slice(0, 4);
      return {
        kind: 'html_banner',
        htmlItems: list.map((name) => {
          const item = byName(name);
          const ev = item ? evaluateMeasure(item, blueprint.measures, tables, filters) : { raw: null, formatted: '—' };
          return { label: name, value: ev.formatted, raw: ev.raw };
        }),
      };
    }
    if (slotCfg.htmlVariant === 'variance') {
      const actM = byName(String(m?.args.actualMeasure ?? '实际金额')) ?? blueprint.measures.find((x) => x.group === 'base');
      const budM = byName(String(m?.args.budgetMeasure ?? '预算金额')) ?? actM;
      const act = actM ? evaluateMeasure(actM, blueprint.measures, tables, filters) : { raw: null, formatted: '—' };
      const bud = budM ? evaluateMeasure(budM, blueprint.measures, tables, filters) : { raw: null, formatted: '—' };
      const diffRaw = act.raw !== null && bud.raw !== null ? act.raw - bud.raw : null;
      const pctRaw = diffRaw !== null && bud.raw !== null && bud.raw !== 0 ? diffRaw / Math.abs(bud.raw) : null;
      return {
        kind: 'html_variance',
        varianceInfo: {
          actual: act,
          budget: bud,
          diff: { raw: diffRaw, formatted: formatMetricValue(diffRaw, '+#,0;-#,0;0') },
          pct: { raw: pctRaw, formatted: formatMetricValue(pctRaw, '+0.0%;-0.0%;0.0%') },
        },
      };
    }
    // ranking / detail
    const dTbl = String(m?.args.dimTable ?? Object.values(tables).find((t) => t.role === 'fact')?.tableName ?? '');
    const dCol = String(m?.args.dimColumn ?? Object.values(tables).find((t) => t.role === 'fact')?.columns.find((c) => c.dataType === 'string')?.name ?? '');
    const valM = byName(String(m?.args.valueMeasure ?? '实际金额')) ?? blueprint.measures.find((x) => x.group === 'base');
    const items = dTbl && dCol ? getDistinctColumnValues(tables, dTbl, dCol) : [];
    const evaluated = items
      .map((label) => {
        const scoped: ActiveFilters = { ...filters, [`${dTbl}.${dCol}`]: [label] };
        const ev = valM ? evaluateMeasure(valM, blueprint.measures, tables, scoped) : { raw: null, formatted: '—' };
        return { label, value: ev.formatted, raw: ev.raw };
      })
      .sort((x, y) => (y.raw ?? 0) - (x.raw ?? 0));
    const maxVal = Math.max(...evaluated.map((e) => Math.abs(e.raw ?? 0)), 1);
    return {
      kind: 'html_ranking',
      htmlItems: evaluated.map((e) => ({ ...e, ratio: Math.max(0.03, Math.abs(e.raw ?? 0) / maxVal) })),
    };
  }

  return { kind: 'placeholder' };
}
