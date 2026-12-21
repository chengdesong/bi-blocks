import { Check, Wifi } from 'lucide-react';
import { listAllTemplates } from '../../engine/templates';
import { BUILTIN_THEMES, getThemeById } from '../../engine/themes';
import { useStudioStore } from '../../store/useStudioStore';
import { TemplateWireframeSvg } from '../templates/TemplateWireframeSvg';

export function TemplateThemeStep() {
  const {
    selectedTemplateIds,
    setSelectedTemplateIds,
    selectedThemeId,
    setThemeId,
    userTemplates,
    rebuildBlueprintFromWizard,
  } = useStudioStore();

  const allTemplates = listAllTemplates(userTemplates);
  const activeTheme = getThemeById(selectedThemeId);

  const toggleTemplate = (id: string) => {
    const next = selectedTemplateIds.includes(id)
      ? selectedTemplateIds.filter((x) => x !== id)
      : [...selectedTemplateIds, id];
    if (next.length === 0) return;
    setSelectedTemplateIds(next);
    setTimeout(rebuildBlueprintFromWizard, 0);
  };

  return (
    <div className="space-y-6">
      {/* 6 commercial themes */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">1. 选择商业配色主题（6 套原创通用色板）</h3>
          <span className="text-xs text-slate-500">当前：{activeTheme.name}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {BUILTIN_THEMES.map((t) => {
            const active = t.id === selectedThemeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setThemeId(t.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  active ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-100' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex gap-1">
                  {t.dataColors.slice(0, 4).map((hex) => (
                    <span key={hex} className="h-4 flex-1 rounded-sm" style={{ backgroundColor: hex }} />
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">{t.name}</span>
                  {active && <Check className="h-3.5 w-3.5 text-blue-700" />}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-400">{t.subtitle}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Template selection */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">2. 勾选报告页面母版（可多选组合）</h3>
          <span className="text-xs text-slate-500">已选 {selectedTemplateIds.length} 页</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {allTemplates.map((tpl) => {
            const selected = selectedTemplateIds.includes(tpl.id);
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => toggleTemplate(tpl.id)}
                className={`flex flex-col rounded-2xl border bg-white p-3 text-left transition ${
                  selected
                    ? 'border-blue-600 ring-2 ring-blue-100'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="relative">
                  <TemplateWireframeSvg template={tpl} theme={activeTheme} />
                  {selected && (
                    <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-blue-700 text-white shadow">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                  {tpl.requiresOnlineVisualFirstLoad && (
                    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-amber-100/95 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                      <Wifi className="h-3 w-3" /> 首次打开需联网加载 HTML 视觉
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{tpl.displayName}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                    {tpl.source === 'builtin' ? '内置' : '个人吸收'}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{tpl.description}</p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
