import { CheckSquare, Database, GitMerge, Sparkles, Square } from 'lucide-react';
import { DAX_RECIPE_GROUPS } from '../../engine/daxRecipes';
import { useI18n } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';

export function ModelMeasuresStep() {
  const {
    cleaningPlan,
    blueprint,
    extractConformedDims,
    setExtractConformedDims,
    setTableRole,
    toggleMeasureEnabled,
    rebuildBlueprintFromWizard,
  } = useStudioStore();
  const { locale, tr } = useI18n();

  if (!cleaningPlan) {
    return <div className="p-8 text-center text-sm text-slate-500">{tr('model.empty')}</div>;
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Star Schema Tables & Relationships */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Database className="h-4 w-4 text-blue-700" />
              {tr('model.tablesTitle')}
            </h3>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
              <input
                type="checkbox"
                checked={extractConformedDims}
                onChange={(e) => {
                  setExtractConformedDims(e.target.checked);
                  setTimeout(rebuildBlueprintFromWizard, 0);
                }}
                className="rounded border-slate-300 text-blue-700"
              />
              {tr('model.conformedDims')}
            </label>
          </div>

          <div className="space-y-2.5">
            {cleaningPlan.tables.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-800">{t.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {tr('model.sourceSheet', { sheet: t.sheetName, cols: t.columns.length, rows: t.rowCount })}
                  </div>
                </div>
                <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setTableRole(t.id, 'fact');
                      setTimeout(rebuildBlueprintFromWizard, 0);
                    }}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      t.roleHint === 'fact' ? 'bg-blue-700 text-white' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tr('model.roleFact')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTableRole(t.id, 'dim');
                      setTimeout(rebuildBlueprintFromWizard, 0);
                    }}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      t.roleHint === 'dim' ? 'bg-emerald-600 text-white' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tr('model.roleDim')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <GitMerge className="h-4 w-4 text-emerald-600" />
            {tr('model.relsTitle', { count: blueprint?.model.relationships.length ?? 0 })}
          </h3>
          <div className="space-y-2">
            {(blueprint?.model.relationships ?? []).length === 0 && (
              <div className="text-xs text-slate-400">{tr('model.relsEmpty')}</div>
            )}
            {(blueprint?.model.relationships ?? []).map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px]">
                <span className="font-medium text-slate-700">
                  {r.fromTable}[{r.fromColumn}]
                </span>
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  * ← 1
                </span>
                <span className="font-medium text-slate-700">
                  {r.toTable}[{r.toColumn}]
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: 7 Financial DAX Recipe Groups */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-7">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            {tr('model.measuresTitle')}
          </h3>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            {tr('model.measuresEnabled', { count: blueprint?.measures.filter((m) => m.enabled).length ?? 0 })}
          </span>
        </div>

        <div className="max-h-[430px] space-y-3 overflow-y-auto pr-1">
          {DAX_RECIPE_GROUPS.map((grp) => {
            const list = (blueprint?.measures ?? []).filter((m) => m.group === grp.id);
            if (list.length === 0) return null;
            return (
              <div key={grp.id} className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    {locale === 'zh' ? grp.label : grp.labelEn}
                  </span>
                  <span className="truncate text-[10px] text-slate-400">
                    {locale === 'zh' ? grp.desc : grp.descEn}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {list.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMeasureEnabled(m.id)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                        m.enabled
                          ? 'border-blue-200 bg-white text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-400'
                      }`}
                    >
                      {m.enabled ? (
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                      ) : (
                        <Square className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{m.name}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {m.recipe === 'raw_dax' ? tr('model.rawDaxHint') : tr('model.recipeLabel', { recipe: m.recipe })}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
