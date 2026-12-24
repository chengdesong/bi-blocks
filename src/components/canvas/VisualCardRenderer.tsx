import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { AlertCircle, Wifi } from 'lucide-react';
import {
  HTML_CONTENT_SECURE_GUID,
  type CleanedTableData,
  type ReportBlueprint,
  type SlotConfig,
  type TemplateSlotDef,
  type ThemeDefinition,
} from '../../types/blueprint';
import { evaluateSlotData, type ActiveFilters } from '../../engine/previewEvaluator';
import { useI18n } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';

interface Props {
  slotDef: TemplateSlotDef;
  slotCfg: SlotConfig;
  blueprint: ReportBlueprint;
  cleanedTables: Record<string, CleanedTableData>;
  theme: ThemeDefinition;
  filters: ActiveFilters;
  selected: boolean;
  onSelect: () => void;
}

function EChartBox({
  visualType,
  categories,
  series,
  theme,
}: {
  visualType: string;
  categories: string[];
  series: Array<{ name: string; data: Array<number | null> }>;
  theme: ThemeDefinition;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    const isBar = visualType === 'clusteredBarChart';
    const isLine = visualType === 'lineChart';

    const option: echarts.EChartsOption = {
      color: theme.dataColors,
      animation: false,
      grid: { top: 28, right: 18, bottom: 26, left: isBar ? 74 : 58, containLabel: false },
      tooltip: { trigger: 'axis' },
      legend: series.length > 1 ? { top: 0, textStyle: { fontSize: 11, color: theme.textMuted } } : undefined,
      xAxis: isBar
        ? { type: 'value', axisLabel: { fontSize: 10, color: theme.textMuted }, splitLine: { lineStyle: { color: theme.border } } }
        : {
            type: 'category',
            data: categories,
            axisLabel: { fontSize: 10, color: theme.textMuted, interval: 0, rotate: categories.length > 7 ? 20 : 0 },
            axisLine: { lineStyle: { color: theme.border } },
          },
      yAxis: isBar
        ? { type: 'category', data: categories, axisLabel: { fontSize: 10, color: theme.textPrimary }, inverse: true }
        : { type: 'value', axisLabel: { fontSize: 10, color: theme.textMuted }, splitLine: { lineStyle: { color: theme.border } } },
      series: series.map((s) => ({
        name: s.name,
        type: isLine ? 'line' : 'bar',
        smooth: isLine,
        barMaxWidth: 28,
        symbolSize: 6,
        lineStyle: isLine ? { width: 2.5 } : undefined,
        itemStyle: isLine ? undefined : { borderRadius: isBar ? [0, 4, 4, 0] : [4, 4, 0, 0] },
        data: s.data,
      })),
    };

    chart.setOption(option);
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [visualType, categories, series, theme]);

  return <div ref={ref} className="h-full w-full" />;
}

export function VisualCardRenderer({
  slotDef,
  slotCfg,
  blueprint,
  cleanedTables,
  theme,
  filters,
  selected,
  onSelect,
}: Props) {
  const { toggleFilterValue, setSelectedPageIndex } = useStudioStore();
  const { tr } = useI18n();
  const vtype = slotCfg.visualType ?? slotDef.visualType;
  const payload = evaluateSlotData(slotDef, slotCfg, blueprint, cleanedTables, filters);

  const ringCls = selected
    ? 'ring-2 ring-blue-600 ring-offset-1 shadow-md'
    : 'hover:ring-2 hover:ring-blue-300';

  const cardBaseStyle: React.CSSProperties = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    color: theme.textPrimary,
  };

  if (vtype === 'textbox') {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`flex h-full w-full cursor-pointer flex-col justify-center rounded-xl px-5 transition ${ringCls}`}
        style={{ backgroundColor: slotDef.slot === 'title_banner' ? theme.primary : 'transparent', color: slotDef.slot === 'title_banner' ? '#FFFFFF' : theme.textPrimary }}
      >
        <div className="truncate font-bold" style={{ fontSize: slotDef.slot === 'title_banner' ? 32 : 24 }}>
          {slotCfg.title ?? slotDef.defaultTitle ?? tr('visual.defaultTitle')}
        </div>
        {slotCfg.subtitle && (
          <div className="mt-1 truncate text-sm" style={{ color: slotDef.slot === 'title_banner' ? 'rgba(255,255,255,0.8)' : theme.textMuted }}>
            {slotCfg.subtitle}
          </div>
        )}
      </div>
    );
  }

  if (vtype === 'actionButton') {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
          if (slotCfg.targetPage) {
            const idx = blueprint.pages.findIndex((p) => p.name === slotCfg.targetPage);
            if (idx >= 0) setSelectedPageIndex(idx);
          }
        }}
        className={`flex h-full w-full cursor-pointer items-center justify-center rounded-xl text-sm font-semibold text-white transition ${ringCls}`}
        style={{ backgroundColor: theme.primary }}
      >
        {slotCfg.label ?? slotCfg.title ?? tr('visual.defaultButton')}
      </button>
    );
  }

  if (vtype === 'slicer') {
    const tbl = slotCfg.table ?? '';
    const col = slotCfg.column ?? '';
    const activeVals = filters[`${tbl}.${col}`] ?? [];
    const options = payload.slicerOptions ?? [];
    const isTile = (slotCfg.style ?? slotDef.style) === 'horizontal_tile';

    if (isTile) {
      return (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          className={`flex h-full w-full cursor-pointer items-center gap-2 rounded-xl border px-3 transition ${ringCls}`}
          style={cardBaseStyle}
        >
          {options.map((opt, i) => {
            const active = activeVals.length === 0 ? i === 0 : activeVals.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFilterValue(tbl, col, opt);
                }}
                className="rounded-lg px-5 py-1.5 text-sm font-semibold transition"
                style={{
                  backgroundColor: active ? theme.primary : theme.background,
                  color: active ? '#FFFFFF' : theme.textPrimary,
                }}
              >
                {opt}
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`flex h-full w-full cursor-pointer flex-col justify-center rounded-xl border px-3.5 py-2 transition ${ringCls}`}
        style={cardBaseStyle}
      >
        <div className="mb-1 text-[11px] font-medium" style={{ color: theme.textMuted }}>
          {slotCfg.title ?? col}
        </div>
        <select
          value={activeVals[0] ?? ''}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const val = e.target.value;
            if (!val) {
              const next = { ...filters };
              delete next[`${tbl}.${col}`];
              useStudioStore.setState({ activeFilters: next });
            } else {
              useStudioStore.setState({ activeFilters: { ...filters, [`${tbl}.${col}`]: [val] } });
            }
          }}
          className="w-full rounded-md border bg-transparent px-2 py-1 text-xs outline-none"
          style={{ borderColor: theme.border, color: theme.textPrimary }}
        >
          <option value="">{tr('visual.allOption')}</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (vtype === 'card' || vtype === 'cardVisual') {
    const kpi = payload.kpi;
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`flex h-full w-full cursor-pointer flex-col justify-between rounded-xl border border-l-4 px-5 py-3.5 transition ${ringCls}`}
        style={{ ...cardBaseStyle, borderLeftColor: theme.primary }}
      >
        <div className="flex items-center justify-between">
          <span className="truncate text-sm font-semibold" style={{ color: theme.textMuted }}>
            {slotCfg.title ?? slotCfg.measure ?? tr('visual.defaultKpi')}
          </span>
          {kpi?.unsupportedRawDax && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
              <AlertCircle className="h-3 w-3" /> {tr('visual.desktopEval')}
            </span>
          )}
        </div>
        <div
          className="truncate font-bold tracking-tight"
          style={{
            fontSize: kpi?.unsupportedRawDax ? 15 : 30,
            color: kpi?.unsupportedRawDax ? theme.textMuted : theme.textPrimary,
          }}
        >
          {kpi?.formatted ?? '—'}
        </div>
      </div>
    );
  }

  if (payload.kind === 'chart') {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`flex h-full w-full cursor-pointer flex-col rounded-xl border p-4 transition ${ringCls}`}
        style={cardBaseStyle}
      >
        <div className="mb-1 text-sm font-bold" style={{ color: theme.textPrimary }}>
          {slotCfg.title ?? tr('visual.defaultChart')}
        </div>
        <div className="min-h-0 flex-1">
          <EChartBox
            visualType={vtype}
            categories={payload.categories ?? []}
            series={payload.series ?? []}
            theme={theme}
          />
        </div>
      </div>
    );
  }

  if (payload.kind === 'table' || payload.kind === 'pivot') {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border p-4 transition ${ringCls}`}
        style={cardBaseStyle}
      >
        <div className="mb-2 text-sm font-bold" style={{ color: theme.textPrimary }}>
          {slotCfg.title ?? tr('visual.defaultTable')}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr style={{ backgroundColor: theme.background }}>
                {(payload.columns ?? []).map((col) => (
                  <th
                    key={col}
                    className="sticky top-0 whitespace-nowrap border-b px-3 py-2 font-semibold"
                    style={{ borderColor: theme.border, color: theme.textPrimary }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(payload.rows ?? []).map((row, ri) => (
                <tr key={ri} className="border-b hover:bg-slate-50/70" style={{ borderColor: theme.border }}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="whitespace-nowrap px-3 py-1.5" style={{ color: theme.textPrimary }}>
                      {String(cell ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (vtype === HTML_CONTENT_SECURE_GUID) {
    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        className={`relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-xl border p-4 transition ${ringCls}`}
        style={cardBaseStyle}
      >
        <span className="absolute top-2.5 right-3 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
          <Wifi className="h-3 w-3" /> HTML Content Secure
        </span>
        {payload.kind === 'html_banner' && (
          <div className="grid h-full grid-cols-4 gap-3 pt-1">
            {(payload.htmlItems ?? []).map((item) => (
              <div
                key={item.label}
                className="flex flex-col justify-center rounded-lg border border-l-4 px-3.5 py-1.5"
                style={{ borderColor: theme.border, borderLeftColor: theme.primary, backgroundColor: theme.background }}
              >
                <div className="truncate text-[11px]" style={{ color: theme.textMuted }}>{item.label}</div>
                <div className="truncate text-xl font-bold" style={{ color: theme.textPrimary }}>{item.value}</div>
              </div>
            ))}
          </div>
        )}
        {payload.kind === 'html_variance' && payload.varianceInfo && (
          <div className="flex h-full flex-col justify-center gap-3">
            <div className="text-sm font-bold">{slotCfg.title ?? tr('visual.varianceTitle')}</div>
            <div
              className="text-4xl font-bold"
              style={{
                color: (payload.varianceInfo.diff.raw ?? 0) >= 0 ? theme.positive : theme.negative,
              }}
            >
              {payload.varianceInfo.diff.formatted}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg p-2.5" style={{ backgroundColor: theme.background }}>
                <div style={{ color: theme.textMuted }}>{tr('visual.actual')}</div>
                <div className="mt-0.5 font-bold">{payload.varianceInfo.actual.formatted}</div>
              </div>
              <div className="rounded-lg p-2.5" style={{ backgroundColor: theme.background }}>
                <div style={{ color: theme.textMuted }}>{tr('visual.budget')}</div>
                <div className="mt-0.5 font-bold">{payload.varianceInfo.budget.formatted}</div>
              </div>
            </div>
            <div className="text-xs" style={{ color: theme.textMuted }}>
              {tr('visual.variancePct')} <strong style={{ color: theme.textPrimary }}>{payload.varianceInfo.pct.formatted}</strong>
            </div>
          </div>
        )}
        {payload.kind === 'html_ranking' && (
          <div className="flex h-full flex-col overflow-hidden">
            <div className="mb-2.5 text-sm font-bold">{slotCfg.title ?? tr('visual.rankingTitle')}</div>
            <div className="flex-1 space-y-2.5 overflow-auto pr-1">
              {(payload.htmlItems ?? []).map((item, idx) => (
                <div key={item.label} className="flex items-center gap-3 text-xs">
                  <span className="w-5 text-center font-mono text-[11px] font-bold" style={{ color: theme.textMuted }}>
                    {idx + 1}
                  </span>
                  <span className="w-28 truncate font-medium">{item.label}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: theme.background }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round((item.ratio ?? 0.1) * 100)}%`, backgroundColor: theme.primary }}
                    />
                  </div>
                  <span className="w-24 text-right font-semibold">{item.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className={`flex h-full w-full cursor-pointer items-center justify-center rounded-xl border border-dashed text-xs text-slate-400 transition ${ringCls}`}
      style={cardBaseStyle}
    >
      {slotCfg.title ?? tr('visual.placeholder')}
    </div>
  );
}
