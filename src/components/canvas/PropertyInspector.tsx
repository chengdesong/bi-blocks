import { Eye, EyeOff, SlidersHorizontal } from 'lucide-react';
import { resolveTemplate } from '../../engine/templates';
import { BUILTIN_THEMES } from '../../engine/themes';
import { useStudioStore } from '../../store/useStudioStore';
import type { SlotVisualType } from '../../types/blueprint';

const CHART_SWAP_OPTIONS: Array<{ value: SlotVisualType; label: string }> = [
  { value: 'lineChart', label: '折线图' },
  { value: 'clusteredColumnChart', label: '柱状图' },
  { value: 'clusteredBarChart', label: '条形图' },
  { value: 'lineClusteredColumnComboChart', label: '柱线组合图' },
];

export function PropertyInspector() {
  const {
    blueprint,
    userTemplates,
    selectedPageIndex,
    selectedSlotKey,
    setSelectedSlotKey,
    updateSlot,
    renamePageAt,
    setThemeId,
  } = useStudioStore();

  if (!blueprint || !blueprint.pages[selectedPageIndex]) {
    return <div className="p-4 text-xs text-slate-400">暂无可编辑对象</div>;
  }

  const page = blueprint.pages[selectedPageIndex];
  const tpl = resolveTemplate(page.templateId, userTemplates);
  const tplPage = tpl.pages?.find((p) => p.pageKey === page.templatePageKey) ?? tpl.pages?.[0];
  const slotsDef = tplPage?.slots ?? tpl.slots;

  const selectedDef = selectedSlotKey ? slotsDef[selectedSlotKey] : undefined;
  const selectedCfg = selectedSlotKey ? page.slots[selectedSlotKey] : undefined;

  return (
    <div className="h-full space-y-4 overflow-y-auto p-4 text-xs">
      {/* Page & Theme Settings */}
      <div className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
        <div className="flex items-center gap-1.5 font-bold text-slate-800">
          <SlidersHorizontal className="h-3.5 w-3.5 text-blue-700" />
          当前页面与配色
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-500">页面名称</label>
          <input
            type="text"
            value={page.displayName}
            onChange={(e) => renamePageAt(selectedPageIndex, e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-500">商业配色主题</label>
          <div className="grid grid-cols-3 gap-1.5">
            {BUILTIN_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeId(t.id)}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-medium ${
                  blueprint.themeId === t.id
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.primary }} />
                <span className="truncate">{t.name.slice(0, 4)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Slot Editor */}
      {selectedSlotKey && selectedDef && selectedCfg ? (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/30 p-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-blue-900">选中积木：{selectedSlotKey}</span>
            <button
              type="button"
              onClick={() => updateSlot(selectedPageIndex, selectedSlotKey, { visible: !selectedCfg.visible })}
              className="flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 shadow-xs"
            >
              {selectedCfg.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              {selectedCfg.visible ? '隐藏' : '显示'}
            </button>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-600">标题文案</label>
            <input
              type="text"
              value={selectedCfg.title ?? ''}
              onChange={(e) => updateSlot(selectedPageIndex, selectedSlotKey, { title: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
            />
          </div>

          {(selectedDef.visualType === 'lineChart' ||
            selectedDef.visualType === 'clusteredBarChart' ||
            selectedDef.visualType === 'clusteredColumnChart') && (
            <div>
              <label className="mb-1 block text-[11px] text-slate-600">切换图表类型</label>
              <select
                value={selectedCfg.visualType ?? selectedDef.visualType}
                onChange={(e) =>
                  updateSlot(selectedPageIndex, selectedSlotKey, { visualType: e.target.value as SlotVisualType })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                {CHART_SWAP_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedDef.visualType === 'card' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] text-slate-600">绑定度量值</label>
                <select
                  value={selectedCfg.measure ?? ''}
                  onChange={(e) =>
                    updateSlot(selectedPageIndex, selectedSlotKey, {
                      measure: e.target.value,
                      title: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  {blueprint.measures
                    .filter((m) => m.group !== 'html')
                    .map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-600">数字格式</label>
                <select
                  value={selectedCfg.formatOverride ?? ''}
                  onChange={(e) =>
                    updateSlot(selectedPageIndex, selectedSlotKey, { formatOverride: e.target.value || undefined })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">默认（跟随度量值）</option>
                  <option value="#,0">整数千分位（#,0）</option>
                  <option value="#,0.0">一位小数（#,0.0）</option>
                  <option value="0.0%">百分比（0.0%）</option>
                  <option value="+0.0%;-0.0%;0.0%">带符号百分比</option>
                </select>
              </div>
            </>
          )}

          {selectedCfg.y && (
            <div>
              <label className="mb-1 block text-[11px] text-slate-600">主指标（Y 轴）</label>
              <select
                value={selectedCfg.y[0]?.measure ?? ''}
                onChange={(e) =>
                  updateSlot(selectedPageIndex, selectedSlotKey, {
                    y: [{ measure: e.target.value }],
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                {blueprint.measures
                  .filter((m) => m.group !== 'html' && m.recipe !== 'raw_dax')
                  .map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-400">
          点击画布中的任意卡片或图表，即可在此微调属性
        </div>
      )}

      {/* Slot Visibility Switchboard */}
      <div>
        <div className="mb-2 font-bold text-slate-700">本页积木显隐清单</div>
        <div className="space-y-1.5">
          {Object.keys(slotsDef).map((k) => {
            const cfg = page.slots[k];
            const visible = Boolean(cfg?.visible);
            return (
              <div
                key={k}
                onClick={() => setSelectedSlotKey(k)}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                  selectedSlotKey === k ? 'border-blue-400 bg-blue-50/50' : 'border-slate-100 bg-white'
                }`}
              >
                <span className="truncate font-medium text-slate-700">{cfg?.title || k}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateSlot(selectedPageIndex, k, { visible: !visible });
                  }}
                  className={`rounded p-1 ${visible ? 'text-blue-700' : 'text-slate-300'}`}
                >
                  {visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
