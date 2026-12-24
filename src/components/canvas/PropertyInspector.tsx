import { Eye, EyeOff, SlidersHorizontal } from 'lucide-react';
import { resolveTemplate } from '../../engine/templates';
import { BUILTIN_THEMES, getLocalizedThemeMeta } from '../../engine/themes';
import { useI18n, type I18nKey } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';
import type { SlotVisualType } from '../../types/blueprint';

const CHART_SWAP_OPTIONS: Array<{ value: SlotVisualType; labelKey: I18nKey }> = [
  { value: 'lineChart', labelKey: 'inspector.chartLine' },
  { value: 'clusteredColumnChart', labelKey: 'inspector.chartColumn' },
  { value: 'clusteredBarChart', labelKey: 'inspector.chartBar' },
  { value: 'lineClusteredColumnComboChart', labelKey: 'inspector.chartCombo' },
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
  const { locale, tr } = useI18n();

  if (!blueprint || !blueprint.pages[selectedPageIndex]) {
    return <div className="p-4 text-xs text-slate-400">{tr('inspector.empty')}</div>;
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
          {tr('inspector.pageSection')}
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-500">{tr('inspector.pageName')}</label>
          <input
            type="text"
            value={page.displayName}
            onChange={(e) => renamePageAt(selectedPageIndex, e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-500">{tr('inspector.theme')}</label>
          <div className="grid grid-cols-3 gap-1.5">
            {BUILTIN_THEMES.map((t) => {
              const meta = getLocalizedThemeMeta(t, locale);
              return (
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
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: t.primary }} />
                  <span className="truncate">{meta.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Slot Editor */}
      {selectedSlotKey && selectedDef && selectedCfg ? (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/30 p-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-blue-900">{tr('inspector.selectedSlot', { slot: selectedSlotKey })}</span>
            <button
              type="button"
              onClick={() => updateSlot(selectedPageIndex, selectedSlotKey, { visible: !selectedCfg.visible })}
              className="flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 shadow-xs"
            >
              {selectedCfg.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              {selectedCfg.visible ? tr('inspector.hide') : tr('inspector.show')}
            </button>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-600">{tr('inspector.titleLabel')}</label>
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
              <label className="mb-1 block text-[11px] text-slate-600">{tr('inspector.chartType')}</label>
              <select
                value={selectedCfg.visualType ?? selectedDef.visualType}
                onChange={(e) =>
                  updateSlot(selectedPageIndex, selectedSlotKey, { visualType: e.target.value as SlotVisualType })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                {CHART_SWAP_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {tr(o.labelKey)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedDef.visualType === 'card' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] text-slate-600">{tr('inspector.measure')}</label>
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
                <label className="mb-1 block text-[11px] text-slate-600">{tr('inspector.format')}</label>
                <select
                  value={selectedCfg.formatOverride ?? ''}
                  onChange={(e) =>
                    updateSlot(selectedPageIndex, selectedSlotKey, { formatOverride: e.target.value || undefined })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">{tr('inspector.formatDefault')}</option>
                  <option value="#,0">{tr('inspector.formatInt')}</option>
                  <option value="#,0.0">{tr('inspector.formatDec1')}</option>
                  <option value="0.0%">{tr('inspector.formatPct')}</option>
                  <option value="+0.0%;-0.0%;0.0%">{tr('inspector.formatSignedPct')}</option>
                </select>
              </div>
            </>
          )}

          {selectedCfg.y && (
            <div>
              <label className="mb-1 block text-[11px] text-slate-600">{tr('inspector.primaryY')}</label>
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
          {tr('inspector.clickHint')}
        </div>
      )}

      {/* Slot Visibility Switchboard */}
      <div>
        <div className="mb-2 font-bold text-slate-700">{tr('inspector.layerList')}</div>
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
