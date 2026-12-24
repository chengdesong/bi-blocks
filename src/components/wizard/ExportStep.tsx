import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOutput,
  HelpCircle,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { compileProjectBundle } from '../../engine/compiler';
import { useI18n } from '../../i18n';
import { openPathInDefaultApp, savePbipToDiskOrZip, triggerBrowserDownload } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import type { CompileResult } from '../../types/blueprint';

export function ExportStep() {
  const {
    blueprint,
    cleanedTables,
    projectName,
    setProjectName,
    dataMode,
    setDataMode,
    userTemplates,
    setPbiGuideOpen,
    showToast,
  } = useStudioStore();
  const { tr } = useI18n();

  const [compiling, setCompiling] = useState(false);
  const [result, setResult] = useState<CompileResult | null>(null);
  const [lastExportPath, setLastExportPath] = useState<string | null>(null);

  useEffect(() => {
    if (!blueprint) return;
    let cancelled = false;
    setCompiling(true);
    void compileProjectBundle(blueprint, cleanedTables, { userTemplates }).then((res) => {
      if (!cancelled) {
        setResult(res);
        setCompiling(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [blueprint, cleanedTables, userTemplates]);

  if (!blueprint) {
    return <div className="p-8 text-center text-sm text-slate-500">{tr('export.empty')}</div>;
  }

  const handleExport = async () => {
    if (!result) return;
    const saved = await savePbipToDiskOrZip(result.projectName, result.files, result.zipBytes);
    if (saved.mode === 'cancelled') {
      showToast(tr('export.cancelled'));
      return;
    }
    setLastExportPath(saved.path);
    showToast(
      saved.mode === 'directory'
        ? tr('export.savedDir', { path: saved.path })
        : tr('export.savedZip', { path: saved.path }),
    );
  };

  const handleDownloadZip = () => {
    if (!result) return;
    triggerBrowserDownload(`${result.projectName}_pbip.zip`, result.zipBytes, 'application/zip');
    showToast(tr('export.downloadedZip', { name: result.projectName }));
  };

  const handleOpenPbi = async () => {
    if (!lastExportPath) {
      showToast(tr('export.exportFirst'));
      return;
    }
    const res = await openPathInDefaultApp(lastExportPath);
    showToast(res.message);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <label className="mb-1.5 block text-xs font-bold text-slate-800">{tr('export.nameLabel')}</label>
          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
          <p className="mt-1.5 text-[11px] text-slate-400">
            {tr('export.nameHint', { name: projectName || 'BI_Report' })}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-2 text-xs font-bold text-slate-800">{tr('export.dataModeLabel')}</div>
          <div className="grid grid-cols-1 gap-2">
            <label
              className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-xs ${
                dataMode === 'inline_embedded' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200'
              }`}
            >
              <input
                type="radio"
                checked={dataMode === 'inline_embedded'}
                onChange={() => setDataMode('inline_embedded')}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-slate-900">{tr('export.inlineTitle')}</div>
                <div className="text-[11px] text-slate-500">{tr('export.inlineDesc')}</div>
              </div>
            </label>
            <label
              className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-xs ${
                dataMode === 'local_folder' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200'
              }`}
            >
              <input
                type="radio"
                checked={dataMode === 'local_folder'}
                onChange={() => setDataMode('local_folder')}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-slate-900">{tr('export.folderTitle')}</div>
                <div className="text-[11px] text-slate-500">{tr('export.folderDesc')}</div>
              </div>
            </label>
          </div>
        </div>
      </div>

      {/* Live G1 Static Gate Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {compiling ? (
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            ) : result?.gateReport.status === 'PASS' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-rose-600" />
            )}
            <div>
              <div className="text-sm font-bold text-slate-900">
                {compiling ? tr('export.compiling') : result?.gateReport.deliveryLabel}
              </div>
              {result && (
                <div className="mt-0.5 text-xs text-slate-500">
                  {tr('export.gateStats', {
                    files: result.gateReport.checkedFiles,
                    errors: result.gateReport.errorCount,
                    warnings: result.gateReport.warningCount,
                  })}
                </div>
              )}
            </div>
          </div>

          {result && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">{tr('export.statTables', { count: result.stats.tableCount })}</span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">{tr('export.statRels', { count: result.stats.relationshipCount })}</span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">{tr('export.statMeasures', { count: result.stats.measureCount })}</span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                {tr('export.statPages', { pages: result.stats.pageCount, visuals: result.stats.visualCount })}
              </span>
            </div>
          )}
        </div>

        {result?.stats.requiresOnlineHtmlVisual && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
            <Wifi className="h-4 w-4 shrink-0" />
            <span>
              {tr('export.htmlNotice')}
              <code>HTML Content Secure</code>.
            </span>
          </div>
        )}

        {result && result.gateReport.findings.length > 0 && (
          <div className="mt-3 max-h-36 space-y-1.5 overflow-auto rounded-lg bg-slate-50 p-3 text-[11px]">
            {result.gateReport.findings.map((f, idx) => (
              <div key={idx} className={f.severity === 'error' ? 'text-rose-700' : 'text-amber-700'}>
                [{f.ruleId}] {f.file}: {f.message}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 to-white px-6 py-4">
        <button
          type="button"
          onClick={() => setPbiGuideOpen(true)}
          className="flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
        >
          <HelpCircle className="h-4 w-4" />
          {tr('status.pbiGuideLink')}
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!result || compiling}
            onClick={handleDownloadZip}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {tr('export.downloadZip')}
          </button>

          <button
            type="button"
            disabled={!result || compiling}
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-800 disabled:opacity-50"
          >
            <FolderOutput className="h-4 w-4" />
            {tr('export.exportBtn')}
          </button>

          <button
            type="button"
            onClick={handleOpenPbi}
            className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <ExternalLink className="h-4 w-4" />
            {tr('export.openPbi')}
          </button>
        </div>
      </div>

      {lastExportPath && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
          {tr('export.recentPath')} <code>{lastExportPath}</code>
        </div>
      )}
    </div>
  );
}
