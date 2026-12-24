import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  LayoutGrid,
  Loader2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  buildLegacyRebuildPlan,
  compileLegacyRebuildBundle,
} from '../../engine/legacyRebuilder';
import { getLocalizedTemplateMeta, listAllTemplates } from '../../engine/templates';
import { BUILTIN_THEMES, getLocalizedThemeMeta } from '../../engine/themes';
import { useI18n } from '../../i18n';
import { savePbipToDiskOrZip } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import type { GateReport } from '../../types/blueprint';
import type { DissectReport } from '../../types/dissector';

interface LegacyRebuildPanelProps {
  report: DissectReport;
}

export function LegacyRebuildPanel({ report }: LegacyRebuildPanelProps) {
  const {
    userTemplates,
    activePreservedSemanticFiles,
    openLegacyRebuildAsProject,
    showToast,
  } = useStudioStore();
  const { locale, tr } = useI18n();

  const defaultProjectName = `${report.sourceName.replace(/\.(pbip|pbit|pbix|zip)$/i, '') || 'Report'}_Rebuilt`;

  const [projectName, setProjectName] = useState(defaultProjectName);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([
    'executive_overview',
    'variance_diagnosis',
  ]);
  const [themeId, setThemeId] = useState('ocean_slate');
  const [exporting, setExporting] = useState(false);
  const [lastGateReport, setLastGateReport] = useState<GateReport | null>(null);
  const [lastExportPath, setLastExportPath] = useState<string | null>(null);

  useEffect(() => {
    setProjectName(
      `${report.sourceName.replace(/\.(pbip|pbit|pbix|zip)$/i, '') || 'Report'}_Rebuilt`,
    );
    setLastGateReport(null);
    setLastExportPath(null);
  }, [report.sourceName]);

  const allTemplates = useMemo(() => listAllTemplates(userTemplates), [userTemplates]);

  const plan = useMemo(
    () =>
      buildLegacyRebuildPlan(report, {
        projectName,
        templateIds: selectedTemplateIds,
        themeId,
        locale,
        userTemplates,
      }),
    [report, projectName, selectedTemplateIds, themeId, locale, userTemplates],
  );

  const toggleTemplate = (id: string) => {
    setSelectedTemplateIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleOpenInCanvas = async () => {
    await openLegacyRebuildAsProject(plan);
    showToast(tr('rebuild.openedToast', { name: plan.projectName }));
  };

  const handleExportBundle = async () => {
    if (!plan.canCompileFullModel) return;
    setExporting(true);
    setLastGateReport(null);
    try {
      const compiled = await compileLegacyRebuildBundle(plan, {
        preservedSemanticFiles: activePreservedSemanticFiles ?? undefined,
        userTemplates,
      });
      setLastGateReport(compiled.gateReport);
      const saved = await savePbipToDiskOrZip(
        compiled.projectName,
        compiled.files,
        compiled.zipBytes,
      );
      if (saved.mode === 'cancelled') {
        showToast(tr('export.cancelled'));
      } else {
        setLastExportPath(saved.path);
        showToast(
          saved.mode === 'directory'
            ? tr('export.savedDir', { path: saved.path })
            : tr('export.savedZip', { path: saved.path }),
        );
      }
    } catch (err) {
      showToast(
        tr('rebuild.exportErr', {
          message: err instanceof Error ? err.message : String(err),
        }),
      );
    } finally {
      setExporting(false);
    }
  };

  const strategyBadge =
    plan.modelStrategy === 'preserve_pbip'
      ? {
          cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
          label: tr('rebuild.strategyPreserve'),
        }
      : plan.modelStrategy === 'synthesize_tmdl'
        ? {
            cls: 'border-blue-200 bg-blue-50 text-blue-800',
            label: tr('rebuild.strategySynthesize'),
          }
        : {
            cls: 'border-amber-200 bg-amber-50 text-amber-800',
            label: tr('rebuild.strategyBlocked'),
          };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Header & Strategy Badge */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-blue-700" />
              {tr('rebuild.title')}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{tr('rebuild.subtitle')}</p>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-semibold ${strategyBadge.cls}`}
          >
            {strategyBadge.label}
          </span>
        </div>

        {plan.modelStrategy === 'layout_only_blocked' && plan.limitationReason && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{plan.limitationReason}</span>
          </div>
        )}

        {/* Configuration Controls */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {tr('rebuild.projectNameLabel')}
              </label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder={tr('rebuild.projectNamePlaceholder')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {tr('rebuild.themeLabel')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {BUILTIN_THEMES.map((theme) => {
                  const active = theme.id === themeId;
                  const meta = getLocalizedThemeMeta(theme, locale);
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setThemeId(theme.id)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${
                        active
                          ? 'border-blue-600 bg-blue-50/70 text-blue-800 ring-1 ring-blue-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-white shadow-xs"
                        style={{ backgroundColor: theme.primary }}
                      />
                      <span className="truncate">{meta.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {tr('rebuild.templatesLabel', { count: selectedTemplateIds.length })}
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {allTemplates.map((tpl) => {
                const selected = selectedTemplateIds.includes(tpl.id);
                const meta = getLocalizedTemplateMeta(tpl, locale);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => toggleTemplate(tpl.id)}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? 'border-blue-600 bg-blue-50/60'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-800">
                        {meta.displayName}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-500">
                        {meta.description}
                      </div>
                    </div>
                    <span
                      className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? 'border-blue-600 bg-blue-700 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Before vs After Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 text-xs font-bold text-slate-800">{tr('rebuild.beforeAfterTitle')}</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <div className="text-[11px] text-slate-500">{tr('rebuild.metricPages')}</div>
            <div className="mt-1 flex items-center gap-1.5 text-base font-bold text-slate-900">
              <span>{plan.beforeAfter.oldPageCount}</span>
              <ArrowRight className="h-3.5 w-3.5 text-blue-600" />
              <span className="text-blue-700">{plan.beforeAfter.newPageCount}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <div className="text-[11px] text-slate-500">{tr('rebuild.metricVisuals')}</div>
            <div className="mt-1 flex items-center gap-1.5 text-base font-bold text-slate-900">
              <span>{plan.beforeAfter.oldVisualCount}</span>
              <ArrowRight className="h-3.5 w-3.5 text-blue-600" />
              <span className="text-blue-700">{plan.beforeAfter.newVisualCount}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <div className="text-[11px] text-slate-500">{tr('rebuild.metricTables')}</div>
            <div className="mt-1 text-base font-bold text-emerald-700">
              {plan.beforeAfter.preservedTableCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <div className="text-[11px] text-slate-500">{tr('rebuild.metricRels')}</div>
            <div className="mt-1 text-base font-bold text-emerald-700">
              {plan.beforeAfter.preservedRelationshipCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <div className="text-[11px] text-slate-500">{tr('rebuild.metricMeasures')}</div>
            <div className="mt-1 text-base font-bold text-emerald-700">
              {plan.beforeAfter.preservedMeasureCount}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleOpenInCanvas()}
            className="flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            {tr('rebuild.openInCanvas')}
          </button>

          <button
            type="button"
            disabled={!plan.canCompileFullModel || exporting}
            onClick={() => void handleExportBundle()}
            className="flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting ? tr('rebuild.compiling') : tr('rebuild.exportBundle')}
          </button>
        </div>

        {/* Gate Result */}
        {lastGateReport && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              lastGateReport.status === 'PASS'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {lastGateReport.status === 'PASS' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              )}
              <span>
                {lastGateReport.status === 'PASS'
                  ? tr('rebuild.gatePass')
                  : tr('rebuild.gateFail', { count: lastGateReport.errorCount })}
              </span>
            </div>
            {lastExportPath && (
              <span className="font-mono text-[11px] opacity-80">{lastExportPath}</span>
            )}
          </div>
        )}
      </div>

      {/* Slot Mapping Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 text-xs font-bold text-slate-800">
          {tr('rebuild.slotMappingTitle', { count: plan.beforeAfter.slotMappings.length })}
        </h3>
        <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500">
              <tr>
                <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                  {tr('rebuild.colPage')}
                </th>
                <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                  {tr('rebuild.colTemplate')}
                </th>
                <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                  {tr('rebuild.colSlot')}
                </th>
                <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                  {tr('rebuild.colField')}
                </th>
                <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                  {tr('rebuild.colKind')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {plan.beforeAfter.slotMappings.map((m, idx) => (
                <tr key={`${m.pageDisplayName}_${m.slotKey}_${idx}`} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2 font-medium text-slate-800">{m.pageDisplayName}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{m.templateId}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-700">{m.slotKey}</td>
                  <td className="max-w-xs truncate px-3 py-2 font-mono text-[11px] text-slate-700">
                    {m.boundField || '—'}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        m.bindingKind === 'measure'
                          ? 'bg-indigo-50 text-indigo-700'
                          : m.bindingKind === 'column'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {m.bindingKind === 'measure'
                        ? tr('rebuild.kindMeasure')
                        : m.bindingKind === 'column'
                          ? tr('rebuild.kindColumn')
                          : tr('rebuild.kindUnmapped')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
