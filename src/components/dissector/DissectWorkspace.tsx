import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileSearch,
  FolderOpen,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import {
  dissectPbipFiles,
  dissectPbixOrPbitArchive,
  exportDaxToCsv,
  exportDaxToMarkdown,
} from '../../engine/dissector';
import { harvestTemplateFromArchive, harvestTemplateFromPbip } from '../../engine/harvester';
import { requestAiExplainDax } from '../../services/aiClient';
import { pickLocalDirectoryFiles, pickLocalFiles, triggerBrowserDownload } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import type { DissectedMeasure, HarvestResult } from '../../types/dissector';

type SubTab = 'overview' | 'model' | 'dax' | 'harvest';

export function DissectWorkspace() {
  const {
    dissectReport,
    setDissectReport,
    addUserTemplate,
    startNewWithTemplate,
    aiConfig,
    setAiSettingsOpen,
    showToast,
  } = useStudioStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dirInputRef = useRef<HTMLInputElement>(null);

  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [rawArchive, setRawArchive] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [rawPbip, setRawPbip] = useState<{ name: string; files: Map<string, string | Uint8Array> } | null>(null);
  const [daxQuery, setDaxQuery] = useState('');
  const [daxFolder, setDaxFolder] = useState('');
  const [explaining, setExplaining] = useState<string | null>(null);
  const [explanations, setExplanations] = useState<Record<string, string>>({});

  const [tplName, setTplName] = useState('');
  const [harvestResult, setHarvestResult] = useState<HarvestResult | null>(null);
  const [harvesting, setHarvesting] = useState(false);

  const handleArchiveBytes = async (name: string, bytes: Uint8Array) => {
    try {
      const report = await dissectPbixOrPbitArchive(name, bytes);
      setRawArchive({ name, bytes });
      setRawPbip(null);
      setHarvestResult(null);
      setTplName(name.replace(/\.[^.]+$/, ''));
      setDissectReport(report);
      setSubTab('overview');
      showToast(`已完成 ${name} 拆解（${report.stats.pageCount} 页 / ${report.stats.visualCount} 视觉）`);
    } catch (err) {
      showToast(`拆解失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleArchiveFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await handleArchiveBytes(file.name, bytes);
    } catch (err) {
      showToast(`读取文件失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handlePickArchiveFile = async () => {
    try {
      const native = await pickLocalFiles({
        title: '选择 .pbix 或 .pbit 报表文件',
        filterName: 'Power BI 报表',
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
      showToast(`打开文件对话框失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handlePickPbipFolder = async () => {
    const native = await pickLocalDirectoryFiles();
    if (native) {
      const report = dissectPbipFiles(native.dirName, native.files);
      setRawPbip({ name: native.dirName, files: native.files });
      setRawArchive(null);
      setHarvestResult(null);
      setTplName(native.dirName);
      setDissectReport(report);
      setSubTab('overview');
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
      if (low.endsWith('.tmdl') || low.endsWith('.json') || low.endsWith('.pbip') || low.endsWith('.pbir') || low.endsWith('.pbism') || low.endsWith('.platform') || low.endsWith('.svg')) {
        filesMap.set(rel, await f.text());
      } else {
        filesMap.set(rel, new Uint8Array(await f.arrayBuffer()));
      }
    }
    const report = dissectPbipFiles(rootName, filesMap);
    setRawPbip({ name: rootName, files: filesMap });
    setRawArchive(null);
    setHarvestResult(null);
    setTplName(rootName);
    setDissectReport(report);
    setSubTab('overview');
    showToast(`已完成 ${rootName}.pbip 拆解`);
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
      showToast('请先配置自己的 AI API Key 以启用 DAX 白话解读');
      return;
    }
    setExplaining(m.name);
    try {
      const reply = await requestAiExplainDax(aiConfig, m);
      setExplanations((prev) => ({ ...prev, [m.name]: reply }));
    } catch (err) {
      showToast(`解读失败：${String(err)}`);
    } finally {
      setExplaining(null);
    }
  };

  const filteredMeasures = (dissectReport?.measures ?? []).filter((m) => {
    const q = daxQuery.trim().toLowerCase();
    const matchText = !q || m.name.toLowerCase().includes(q) || m.expression.toLowerCase().includes(q);
    const matchFolder = !daxFolder || (m.displayFolder ?? '') === daxFolder;
    return matchText && matchFolder;
  });

  const folders = [...new Set((dissectReport?.measures ?? []).map((m) => m.displayFolder ?? '').filter(Boolean))];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top Import Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex items-center gap-2">
          <FileSearch className="h-4.5 w-4.5 text-blue-700" />
          <span className="text-sm font-bold text-slate-900">老报表拆解体检 & 脱敏模板吸收</span>
          {dissectReport && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              当前：{dissectReport.sourceName}（{dissectReport.sourceFormat.toUpperCase()}）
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
          <button
            type="button"
            onClick={() => void handlePickArchiveFile()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <UploadCloud className="h-3.5 w-3.5 text-blue-700" />
            导入 .pbix / .pbit
          </button>
          <button
            type="button"
            onClick={() => void handlePickPbipFolder()}
            className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            导入 .pbip 文件夹
          </button>
        </div>
      </div>

      {!dissectReport ? (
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
            <h2 className="mt-3 text-base font-bold text-slate-900">拖入现有 .pbix / .pbit 文件，或点击右上角导入 .pbip 目录</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              免开 Power BI 即可一眼看清页面布局、字段引用、表关系与全量 DAX 公式；还可一键脱敏剥离业务字段，把好看的版式吸收进个人模板库复用。
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 gap-1 border-b border-slate-200 bg-slate-50 px-6 pt-2">
            {(
              [
                ['overview', '概览与体检'],
                ['model', '模型与关系'],
                ['dax', `DAX 字典 (${dissectReport.stats.measureCount})`],
                ['harvest', '脱敏吸收为模板'],
              ] as Array<[SubTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`rounded-t-lg px-4 py-2 text-xs font-semibold transition ${
                  subTab === id
                    ? 'border border-b-0 border-slate-200 bg-white text-blue-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {subTab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    ['报表页数', dissectReport.stats.pageCount],
                    ['视觉对象', dissectReport.stats.visualCount],
                    ['数据表', dissectReport.stats.tableCount],
                    ['表关系', dissectReport.stats.relationshipCount],
                    ['DAX 度量值', dissectReport.stats.measureCount],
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
                      <div className="font-bold">二进制 .pbix 诚实提示</div>
                      <p className="mt-0.5">{dissectReport.guidanceMessage}</p>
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
                            [{f.ruleId}] {f.file}：{f.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="mb-2.5 text-xs font-bold text-slate-800">页面与视觉清单</h3>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {dissectReport.pages.map((p) => (
                      <div key={p.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-800">
                          <span>{p.displayName}</span>
                          <span className="text-[11px] font-normal text-slate-500">
                            {p.width}×{p.height} · {p.visuals.length} 个视觉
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
                  <h3 className="text-xs font-bold text-slate-800">数据表清单（{dissectReport.tables.length}）</h3>
                  {dissectReport.tables.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                      未包含可读模型表结构（建议导出 .pbit 后导入）
                    </div>
                  )}
                  {dissectReport.tables.map((t) => (
                    <div key={t.name} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{t.name}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                          {t.sourceKind} · {t.columns.length} 列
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
                  <h3 className="text-xs font-bold text-slate-800">关系清单（{dissectReport.relationships.length}）</h3>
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
                      placeholder="搜索指标名或公式关键字…"
                      className="w-60 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-500"
                    />
                    <select
                      value={daxFolder}
                      onChange={(e) => setDaxFolder(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">全部文件夹</option>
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
                      <Download className="h-3.5 w-3.5" /> 导出 Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerBrowserDownload(`${dissectReport.sourceName}_DAX.csv`, exportDaxToCsv(dissectReport), 'text/csv')}
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" /> 导出 CSV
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
                              showToast(`已复制「${m.name}」DAX`);
                            }}
                            className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            <Copy className="h-3 w-3" /> 复制
                          </button>
                          <button
                            type="button"
                            disabled={explaining === m.name}
                            onClick={() => void handleExplainDax(m)}
                            className="flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100"
                          >
                            {explaining === m.name ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                            AI 白话解读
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

            {subTab === 'harvest' && (
              <div className="mx-auto max-w-2xl space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h3 className="text-sm font-bold text-slate-900">一键脱敏吸收为个人可复用模板</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    自动剥离全部业务字段引用、筛选器字面值、业务标题文案、连接串与邮箱；严格拦截非认证 HTML 视觉对象、
                    <code>&lt;script&gt;</code>、非白名单外网 URL 及个人绝对路径。
                  </p>
                  <div className="mt-4 flex gap-2.5">
                    <input
                      type="text"
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="给这个个人模板起个名字，如：集团月报标准版"
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={harvesting}
                      onClick={() => void handleHarvest()}
                      className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      {harvesting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      执行脱敏体检并吸收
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
                        ? '脱敏吸收成功，已写入个人模板库'
                        : '安全门禁拦截（BLOCKED），未写入脏模板'}
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-slate-600">
                      <div className="rounded bg-white px-2.5 py-1.5">剥离字段引用：{harvestResult.strippedStats.fieldBindingsStripped}</div>
                      <div className="rounded bg-white px-2.5 py-1.5">剥离筛选器：{harvestResult.strippedStats.filtersStripped}</div>
                      <div className="rounded bg-white px-2.5 py-1.5">清理文案节点：{harvestResult.strippedStats.textLiteralsStripped}</div>
                    </div>

                    {harvestResult.violations.length > 0 && (
                      <div className="mt-3 space-y-1 text-rose-700">
                        {harvestResult.violations.map((v, i) => (
                          <div key={i}>• [{v.code}] {v.location}：{v.detail}</div>
                        ))}
                      </div>
                    )}

                    {harvestResult.degradedVisuals.length > 0 && (
                      <div className="mt-3 space-y-1 text-amber-800">
                        <div className="font-semibold">已降级兼容的非内置视觉：</div>
                        {harvestResult.degradedVisuals.map((d, i) => (
                          <div key={i}>• {d.page}：{d.originalType} → {d.mappedTo}（{d.reason}）</div>
                        ))}
                      </div>
                    )}

                    {harvestResult.status === 'PASS' && harvestResult.template && (
                      <button
                        type="button"
                        onClick={() => startNewWithTemplate(harvestResult.template!.id)}
                        className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        立即用此模板新建看板
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
