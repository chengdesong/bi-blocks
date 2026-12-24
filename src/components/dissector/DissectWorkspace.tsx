import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSearch,
  FolderOpen,
  GitCompareArrows,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { exportDissectReportHtml } from '../../engine/dissectHtmlExporter';
import {
  dissectPbipFiles,
  dissectPbixOrPbitArchive,
  exportDaxToCsv,
  exportDaxToMarkdown,
} from '../../engine/dissector';
import { harvestTemplateFromArchive, harvestTemplateFromPbip } from '../../engine/harvester';
import { useI18n } from '../../i18n';
import { requestAiExplainDax } from '../../services/aiClient';
import { pickLocalDirectoryFiles, pickLocalFiles, triggerBrowserDownload } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import type { DissectedMeasure, HarvestResult } from '../../types/dissector';
import type { PreservedSemanticFile } from '../../types/workspace';
import { DissectDiffView } from '../ide/DissectDiffView';
import { LegacyRebuildPanel } from '../ide/LegacyRebuildPanel';

type SubTab = 'overview' | 'model' | 'dax' | 'rebuild' | 'harvest' | 'diff';

function extractPreservedSemanticFiles(
  files: Map<string, string | Uint8Array>,
): PreservedSemanticFile[] {
  const preserved: PreservedSemanticFile[] = [];
  for (const [path, content] of files.entries()) {
    if (typeof content !== 'string') continue;
    const normalized = path.replace(/\\/g, '/');
    if (/\.SemanticModel\//i.test(normalized)) {
      preserved.push({ path: normalized, content });
    }
  }
  return preserved;
}

export function DissectWorkspace() {
  const {
    dissectReport,
    dissections,
    activeDissectionId,
    compareDissectionIds,
    archiveDissection,
    addUserTemplate,
    startNewWithTemplate,
    aiConfig,
    setAiSettingsOpen,
    showToast,
  } = useStudioStore();
  const { locale, tr } = useI18n();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dirInputRef = useRef<HTMLInputElement>(null);

  const [subTab, setSubTab] = useState<SubTab>(compareDissectionIds ? 'diff' : 'overview');
  const [rawArchive, setRawArchive] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [rawPbip, setRawPbip] = useState<{ name: string; files: Map<string, string | Uint8Array> } | null>(null);
  const [daxQuery, setDaxQuery] = useState('');
  const [daxFolder, setDaxFolder] = useState('');
  const [explaining, setExplaining] = useState<string | null>(null);
  const [explanations, setExplanations] = useState<Record<string, string>>({});

  const [tplName, setTplName] = useState('');
  const [harvestResult, setHarvestResult] = useState<HarvestResult | null>(null);
  const [harvesting, setHarvesting] = useState(false);
  const [showAttribution, setShowAttribution] = useState(true);

  useEffect(() => {
    if (compareDissectionIds && compareDissectionIds.length === 2) {
      setSubTab('diff');
    }
  }, [compareDissectionIds]);

  const handleArchiveBytes = async (name: string, bytes: Uint8Array) => {
    try {
      const report = await dissectPbixOrPbitArchive(name, bytes);
      setRawArchive({ name, bytes });
      setRawPbip(null);
      setHarvestResult(null);
      setTplName(name.replace(/\.[^.]+$/, ''));
      await archiveDissection(report);
      setSubTab('overview');
      showToast(
        tr('dissect.toastDone', {
          name,
          pages: report.stats.pageCount,
          visuals: report.stats.visualCount,
        }),
      );
    } catch (err) {
      showToast(tr('dissect.toastErr', { message: err instanceof Error ? err.message : String(err) }));
    }
  };

  const handleArchiveFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await handleArchiveBytes(file.name, bytes);
    } catch (err) {
      showToast(tr('dissect.toastReadErr', { message: err instanceof Error ? err.message : String(err) }));
    }
  };

  const handlePickArchiveFile = async () => {
    try {
      const native = await pickLocalFiles({
        title: tr('dissect.pickerTitle'),
        filterName: tr('dissect.pickerFilter'),
        extensions: ['pbix', 'pbit'],
        multiple: false,
      });
      if (native === null) {
        fileInputRef.current?.click();
        return;
      }
      if (native.cancelled || native.files.length === 0) return;
      const f = native.files[0];
      await handleArchiveBytes(f.name, f.bytes);
    } catch (err) {
      showToast(tr('dissect.toastDialogErr', { message: err instanceof Error ? err.message : String(err) }));
    }
  };

  const handlePickPbipFolder = async () => {
    const native = await pickLocalDirectoryFiles();
    if (native) {
      const report = dissectPbipFiles(native.dirName, native.files);
      const preserved = extractPreservedSemanticFiles(native.files);
      setRawPbip({ name: native.dirName, files: native.files });
      setRawArchive(null);
      setHarvestResult(null);
      setTplName(native.dirName);
      await archiveDissection(report, preserved);
      setSubTab('overview');
      showToast(tr('dissect.toastPbipDone', { name: native.dirName }));
      return;
    }
    dirInputRef.current?.click();
  };

  const handleBrowserDirInput = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const filesMap = new Map<string, string | Uint8Array>();
    const firstRel = (fileList[0] as File & { webkitRelativePath?: string }).webkitRelativePath || fileList[0].name;
    const rootName = firstRel.split('/')[0] || 'ImportedPBIP';
    for (const f of Array.from(fileList)) {
      const rel = ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(/^[^/]+\//, '');
      const low = rel.toLowerCase();
      if (
        low.endsWith('.tmdl') ||
        low.endsWith('.json') ||
        low.endsWith('.pbip') ||
        low.endsWith('.pbir') ||
        low.endsWith('.pbism') ||
        low.endsWith('.platform') ||
        low.endsWith('.svg')
      ) {
        filesMap.set(rel, await f.text());
      } else {
        filesMap.set(rel, new Uint8Array(await f.arrayBuffer()));
      }
    }
    const report = dissectPbipFiles(rootName, filesMap);
    const preserved = extractPreservedSemanticFiles(filesMap);
    setRawPbip({ name: rootName, files: filesMap });
    setRawArchive(null);
    setHarvestResult(null);
    setTplName(rootName);
    await archiveDissection(report, preserved);
    setSubTab('overview');
    showToast(tr('dissect.toastPbipDone', { name: rootName }));
  };

  const handleHarvest = async () => {
    setHarvesting(true);
    setHarvestResult(null);
    let res: HarvestResult | null = null;
    if (rawArchive) {
      res = await harvestTemplateFromArchive(rawArchive.name, rawArchive.bytes, {
        name: tplName,
        displayName: tplName || undefined,
        strict: true,
      });
    } else if (rawPbip) {
      res = harvestTemplateFromPbip(rawPbip.name, rawPbip.files, {
        name: tplName,
        displayName: tplName || undefined,
        strict: true,
      });
    }
    setHarvestResult(res);
    setHarvesting(false);
    if (res?.status === 'PASS' && res.template) {
      addUserTemplate(res.template);
    }
  };

  const handleExplainDax = async (m: DissectedMeasure) => {
    const aiReady = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));
    if (!aiReady) {
      setAiSettingsOpen(true);
      showToast(tr('dissect.aiExplainNeedKey'));
      return;
    }
    setExplaining(m.name);
    try {
      const reply = await requestAiExplainDax(aiConfig, m, locale);
      setExplanations((prev) => ({ ...prev, [m.name]: reply }));
    } catch (err) {
      showToast(tr('dissect.explainErr', { message: String(err) }));
    } finally {
      setExplaining(null);
    }
  };

  const handleExportHtml = () => {
    if (!dissectReport) return;
    const html = exportDissectReportHtml(dissectReport, {
      locale,
      showAttribution,
    });
    const baseName = dissectReport.sourceName.replace(/\.(pbip|pbit|pbix)$/i, '') || 'report';
    triggerBrowserDownload(`${baseName}_report_card.html`, html, 'text/html;charset=utf-8');
    showToast(tr('dissect.toastHtmlExported'));
  };

  const handlePreviewHtml = () => {
    if (!dissectReport) return;
    const html = exportDissectReportHtml(dissectReport, {
      locale,
      showAttribution,
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  };

  const filteredMeasures = (dissectReport?.measures ?? []).filter((m) => {
    const q = daxQuery.trim().toLowerCase();
    const matchText = !q || m.name.toLowerCase().includes(q) || m.expression.toLowerCase().includes(q);
    const matchFolder = !daxFolder || (m.displayFolder ?? '') === daxFolder;
    return matchText && matchFolder;
  });

  const folders = [...new Set((dissectReport?.measures ?? []).map((m) => m.displayFolder ?? '').filter(Boolean))];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F8FB]">
      {/* Top Import Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileSearch className="h-4.5 w-4.5 shrink-0 text-blue-700" />
          <span className="truncate text-sm font-bold text-slate-900">{tr('dissect.title')}</span>
          {dissectReport && (
            <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 lg:inline-flex">
              {tr('dissect.current', {
                name: dissectReport.sourceName,
                format: dissectReport.sourceFormat.toUpperCase(),
              })}
            </span>
          )}
          {activeDissectionId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <Archive className="h-3 w-3" />
              {tr('dissect.archivedBadge')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pbix,.pbit"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                void handleArchiveFile(f).finally(() => {
                  e.target.value = '';
                });
              }
            }}
            className="hidden"
          />
          <input
            ref={dirInputRef}
            type="file"
            webkitdirectory=""
            multiple
            onChange={(e) => {
              const files = e.target.files;
              void handleBrowserDirInput(files).finally(() => {
                e.target.value = '';
              });
            }}
            className="hidden"
          />
          {dissections.length >= 2 && (
            <button
              type="button"
              onClick={() => setSubTab('diff')}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'diff'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              {tr('dissect.tabDiff')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handlePickArchiveFile()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <UploadCloud className="h-3.5 w-3.5 text-blue-700" />
            {tr('dissect.importArchive')}
          </button>
          <button
            type="button"
            onClick={() => void handlePickPbipFolder()}
            className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {tr('dissect.importPbip')}
          </button>
        </div>
      </div>

      {/* Standalone Diff view when user opens diff without an active report */}
      {!dissectReport && subTab === 'diff' ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <DissectDiffView />
        </div>
      ) : !dissectReport ? (
        <div className="flex flex-1 items-center justify-center p-8">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleArchiveFile(f);
            }}
            className="flex max-w-xl flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-white px-10 py-14 text-center"
          >
            <FileSearch className="h-10 w-10 text-blue-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">{tr('dissect.dropTitle')}</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{tr('dissect.dropDesc')}</p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 bg-slate-50 px-5 pt-2">
            <div className="flex gap-1">
              {(
                [
                  ['overview', tr('dissect.tabOverview')],
                  ['model', tr('dissect.tabModel')],
                  ['dax', tr('dissect.tabDax', { count: dissectReport.stats.measureCount })],
                  ['rebuild', tr('dissect.tabRebuild')],
                  ['harvest', tr('dissect.tabHarvest')],
                  ['diff', tr('dissect.tabDiff')],
                ] as Array<[SubTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`rounded-t-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition ${
                    subTab === id
                      ? 'border border-b-0 border-slate-200 bg-white text-blue-700'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            {subTab === 'overview' && (
              <div className="space-y-4">
                {/* Shareable Single-File HTML Report Card Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/50 px-4 py-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={showAttribution}
                      onChange={(e) => setShowAttribution(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    {tr('dissect.attributionToggle')}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePreviewHtml}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                      {tr('dissect.previewHtml')}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportHtml}
                      className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      {tr('dissect.exportHtml')}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    [tr('dissect.statPages'), dissectReport.stats.pageCount],
                    [tr('dissect.statVisuals'), dissectReport.stats.visualCount],
                    [tr('dissect.statTables'), dissectReport.stats.tableCount],
                    [tr('dissect.statRels'), dissectReport.stats.relationshipCount],
                    [tr('dissect.statMeasures'), dissectReport.stats.measureCount],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-[11px] text-slate-500">{k}</div>
                      <div className="mt-1 text-2xl font-bold text-slate-900">{v}</div>
                    </div>
                  ))}
                </div>

                {dissectReport.modelAvailability === 'layout_only_binary_pbix' && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <div className="font-bold">{tr('dissect.pbixNoticeTitle')}</div>
                      <p className="mt-0.5">{tr('dissect.pbixNoticeBody')}</p>
                    </div>
                  </div>
                )}

                {dissectReport.gateReport && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      {dissectReport.gateReport.status === 'PASS' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-rose-600" />
                      )}
                      {dissectReport.gateReport.deliveryLabel}
                    </div>
                    {dissectReport.gateReport.findings.length > 0 && (
                      <div className="mt-2.5 space-y-1 text-[11px]">
                        {dissectReport.gateReport.findings.map((f, i) => (
                          <div key={i} className={f.severity === 'error' ? 'text-rose-700' : 'text-amber-700'}>
                            [{f.ruleId}] {f.file}: {f.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="mb-2.5 text-xs font-bold text-slate-800">{tr('dissect.pagesHeading')}</h3>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {dissectReport.pages.map((p) => (
                      <div key={p.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-800">
                          <span>{p.displayName}</span>
                          <span className="text-[11px] font-normal text-slate-500">
                            {tr('dissect.pageMeta', { w: p.width, h: p.height, count: p.visuals.length })}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {p.visuals.slice(0, 8).map((v) => (
                            <span key={v.id} className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600">
                              {v.visualType}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {subTab === 'model' && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-800">
                    {tr('dissect.tablesHeading', { count: dissectReport.tables.length })}
                  </h3>
                  {dissectReport.tables.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                      {tr('dissect.tablesEmpty')}
                    </div>
                  )}
                  {dissectReport.tables.map((t) => (
                    <div key={t.name} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{t.name}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                          {tr('dissect.colsMeta', { source: t.sourceKind, count: t.columns.length })}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {t.columns.slice(0, 12).map((c) => (
                          <span key={c.name} className="rounded bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {c.name}: {c.dataType}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-800">
                    {tr('dissect.relsHeading', { count: dissectReport.relationships.length })}
                  </h3>
                  {dissectReport.relationships.map((r) => (
                    <div key={r.name} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
                      <span className="font-medium text-slate-800">{r.fromTable}[{r.fromColumn}]</span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">→</span>
                      <span className="font-medium text-slate-800">{r.toTable}[{r.toColumn}]</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {subTab === 'dax' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={daxQuery}
                      onChange={(e) => setDaxQuery(e.target.value)}
                      placeholder={tr('dissect.daxSearch')}
                      className="w-60 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-500"
                    />
                    <select
                      value={daxFolder}
                      onChange={(e) => setDaxFolder(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">{tr('dissect.allFolders')}</option>
                      {folders.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => triggerBrowserDownload(`${dissectReport.sourceName}_DAX.md`, exportDaxToMarkdown(dissectReport), 'text/markdown')}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> {tr('dissect.exportMd')}
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerBrowserDownload(`${dissectReport.sourceName}_DAX.csv`, exportDaxToCsv(dissectReport), 'text/csv')}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> {tr('dissect.exportCsv')}
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {filteredMeasures.map((m) => (
                    <div key={`${m.table}.${m.name}`} className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">{m.name}</span>
                          {m.displayFolder && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">{m.displayFolder}</span>
                          )}
                          {m.formatString && (
                            <span className="font-mono text-[10px] text-slate-400">{m.formatString}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(m.expression);
                              showToast(tr('dissect.copiedDax', { name: m.name }));
                            }}
                            className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            <Copy className="h-3 w-3" /> {tr('dissect.copy')}
                          </button>
                          <button
                            type="button"
                            disabled={explaining === m.name}
                            onClick={() => void handleExplainDax(m)}
                            className="flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100"
                          >
                            {explaining === m.name ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                            {tr('dissect.aiExplain')}
                          </button>
                        </div>
                      </div>
                      <pre className="mt-2.5 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                        {m.expression}
                      </pre>
                      {explanations[m.name] && (
                        <div className="mt-2.5 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                          {explanations[m.name]}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {subTab === 'rebuild' && <LegacyRebuildPanel report={dissectReport} />}

            {subTab === 'harvest' && (
              <div className="mx-auto max-w-2xl space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h3 className="text-sm font-bold text-slate-900">{tr('dissect.harvestTitle')}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{tr('dissect.harvestDesc')}</p>
                  <div className="mt-4 flex gap-2.5">
                    <input
                      type="text"
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder={tr('dissect.harvestPlaceholder')}
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={harvesting}
                      onClick={() => void handleHarvest()}
                      className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      {harvesting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {tr('dissect.harvestBtn')}
                    </button>
                  </div>
                </div>

                {harvestResult && (
                  <div
                    className={`rounded-2xl border p-5 text-xs ${
                      harvestResult.status === 'PASS'
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : 'border-rose-200 bg-rose-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-bold">
                      {harvestResult.status === 'PASS' ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-rose-600" />
                      )}
                      {harvestResult.status === 'PASS'
                        ? tr('dissect.harvestPass')
                        : tr('dissect.harvestBlocked')}
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-slate-600">
                      <div className="rounded bg-white px-2.5 py-1.5">
                        {tr('dissect.strippedFields', { count: harvestResult.strippedStats.fieldBindingsStripped })}
                      </div>
                      <div className="rounded bg-white px-2.5 py-1.5">
                        {tr('dissect.strippedFilters', { count: harvestResult.strippedStats.filtersStripped })}
                      </div>
                      <div className="rounded bg-white px-2.5 py-1.5">
                        {tr('dissect.strippedTexts', { count: harvestResult.strippedStats.textLiteralsStripped })}
                      </div>
                    </div>

                    {harvestResult.violations.length > 0 && (
                      <div className="mt-3 space-y-1 text-rose-700">
                        {harvestResult.violations.map((v, i) => (
                          <div key={i}>• [{v.code}] {v.location}: {v.detail}</div>
                        ))}
                      </div>
                    )}

                    {harvestResult.degradedVisuals.length > 0 && (
                      <div className="mt-3 space-y-1 text-amber-800">
                        <div className="font-semibold">{tr('dissect.degradedHeading')}</div>
                        {harvestResult.degradedVisuals.map((d, i) => (
                          <div key={i}>• {d.page}: {d.originalType} → {d.mappedTo} ({d.reason})</div>
                        ))}
                      </div>
                    )}

                    {harvestResult.status === 'PASS' && harvestResult.template && (
                      <button
                        type="button"
                        onClick={() => startNewWithTemplate(harvestResult.template!.id)}
                        className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        {tr('dissect.useHarvested')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {subTab === 'diff' && <DissectDiffView />}
          </div>
        </div>
      )}
    </div>
  );
}
