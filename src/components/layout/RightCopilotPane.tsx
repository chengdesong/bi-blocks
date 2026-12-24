import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import {
  buildOfflinePatchProposal,
  getOfflineCopilotActions,
} from '../../engine/offlineCopilot';
import { useI18n } from '../../i18n';
import { requestAiBlueprintEdit } from '../../services/aiClient';
import { useStudioStore } from '../../store/useStudioStore';
import type { AiPatchProposal } from '../../types/ai';
import { PropertyInspector } from '../canvas/PropertyInspector';

export function RightCopilotPane() {
  const {
    activeView,
    projectName,
    dissectReport,
    blueprint,
    cleaningPlan,
    userTemplates,
    selectedPageIndex,
    rightDrawerMode,
    setRightDrawerMode,
    aiConfig,
    setAiSettingsOpen,
    applyPatchOps,
    undo,
    undoStack,
    copilotHistory,
    addCopilotActivity,
    showToast,
  } = useStudioStore();
  const { locale, tr } = useI18n();

  const activeTab: 'ai' | 'inspector' = rightDrawerMode === 'inspector' ? 'inspector' : 'ai';

  const [promptInput, setPromptInput] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [pendingProposal, setPendingProposal] = useState<{
    proposal: AiPatchProposal;
    mode: 'offline' | 'ai';
    promptLabel: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const aiConnected =
    aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));

  const offlineActions = useMemo(
    () => getOfflineCopilotActions(blueprint, locale, userTemplates),
    [blueprint, locale, userTemplates],
  );

  const contextLabel =
    activeView === 'project'
      ? tr('rightPane.ctxProject', { name: projectName.trim() || tr('topbar.crumbUntitled') })
      : activeView === 'dissection' && dissectReport
        ? tr('rightPane.ctxDissection', { name: dissectReport.sourceName })
        : tr('rightPane.ctxTemplates');

  const handleSelectOfflineAction = (actionId: string, label: string) => {
    if (!blueprint) return;
    setErrorMsg(null);
    const proposal = buildOfflinePatchProposal(actionId, blueprint, {
      selectedPageIndex,
      locale,
      userTemplates,
    });
    if (!proposal) return;
    setPendingProposal({ proposal, mode: 'offline', promptLabel: label });
  };

  const handleSendAiPrompt = async () => {
    const text = promptInput.trim();
    if (!text || !blueprint || !aiConnected) return;
    setLoadingAi(true);
    setErrorMsg(null);
    setPendingProposal(null);
    try {
      const proposal = await requestAiBlueprintEdit(
        aiConfig,
        blueprint,
        cleaningPlan,
        text,
        userTemplates,
        locale,
      );
      setPendingProposal({ proposal, mode: 'ai', promptLabel: text });
      setPromptInput('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      addCopilotActivity({
        mode: 'ai',
        prompt: text,
        summary: msg,
        opsCount: 0,
        status: 'error',
      });
    } finally {
      setLoadingAi(false);
    }
  };

  const handleApplyPending = () => {
    if (!pendingProposal) return;
    if (pendingProposal.proposal.validationErrors?.length) return;
    const res = applyPatchOps(pendingProposal.proposal.operations);
    if (res.ok) {
      addCopilotActivity({
        mode: pendingProposal.mode,
        prompt: pendingProposal.promptLabel,
        summary: pendingProposal.proposal.summary,
        opsCount: pendingProposal.proposal.operations.length,
        status: 'applied',
      });
      showToast(res.message);
      setPendingProposal(null);
    } else {
      setErrorMsg(res.message);
      addCopilotActivity({
        mode: pendingProposal.mode,
        prompt: pendingProposal.promptLabel,
        summary: res.message,
        opsCount: pendingProposal.proposal.operations.length,
        status: 'error',
      });
    }
  };

  const handleUndoLast = () => {
    if (undoStack.length === 0) return;
    undo();
    addCopilotActivity({
      mode: 'offline',
      prompt: tr('rightPane.undoLastBtn'),
      summary: tr('topbar.undo'),
      opsCount: 1,
      status: 'undone',
    });
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white">
      {/* Top Tabs */}
      <div className="flex shrink-0 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setRightDrawerMode('ai')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition ${
            activeTab === 'ai'
              ? 'border-b-2 border-indigo-600 text-indigo-700'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {tr('rightPane.tabCopilot')}
        </button>
        <button
          type="button"
          onClick={() => setRightDrawerMode('inspector')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition ${
            activeTab === 'inspector'
              ? 'border-b-2 border-blue-700 text-blue-700'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {tr('rightPane.tabInspector')}
        </button>
      </div>

      {/* Tab Body */}
      {activeTab === 'inspector' ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {activeView === 'project' && blueprint ? (
            <PropertyInspector />
          ) : (
            <div className="space-y-3 p-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="font-bold text-slate-800">{tr('rightPane.inspectorContextTitle')}</div>
                <div className="mt-1.5 text-[11px] font-medium text-blue-700">{contextLabel}</div>
                <p className="mt-2 leading-relaxed text-slate-500">
                  {activeView === 'project'
                    ? tr('rightPane.inspectorProjectEmpty')
                    : activeView === 'dissection'
                      ? tr('rightPane.inspectorDissectTip')
                      : tr('rightPane.inspectorTplTip')}
                </p>
              </div>

              {activeView === 'dissection' && dissectReport && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] text-slate-400">{tr('dissect.statPages')}</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {dissectReport.stats.pageCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] text-slate-400">{tr('dissect.statVisuals')}</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {dissectReport.stats.visualCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] text-slate-400">{tr('dissect.statTables')}</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {dissectReport.stats.tableCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] text-slate-400">{tr('dissect.statMeasures')}</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {dissectReport.stats.measureCount}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Context & Mode Strip */}
          <div className="shrink-0 space-y-1.5 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-semibold text-slate-700">
                {contextLabel}
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  aiConnected
                    ? 'bg-indigo-100 text-indigo-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {aiConnected ? (
                  <>
                    <Sparkles className="h-2.5 w-2.5" />
                    {tr('rightPane.modeByok', { model: aiConfig.model })}
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-2.5 w-2.5" />
                    {tr('rightPane.modeOffline')}
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-emerald-700">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span className="truncate">{tr('copilot.privacy')}</span>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5">
            {/* Offline Deterministic Quick Plan Chips */}
            <section>
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                <Zap className="h-3.5 w-3.5 text-blue-700" />
                {tr('rightPane.quickPlansTitle')}
              </div>
              {!blueprint ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
                  {tr('rightPane.noBlueprintHint')}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {offlineActions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      title={act.description}
                      onClick={() => handleSelectOfflineAction(act.id, act.label)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-[11px] font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Loading / Error */}
            {loadingAi && (
              <div className="flex items-center gap-2 rounded-xl bg-indigo-50 p-3 text-xs text-indigo-700">
                <Loader2 className="h-4 w-4 animate-spin" />
                {tr('copilot.thinking')}
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 break-words">{errorMsg}</span>
              </div>
            )}

            {/* Reviewable Plan + Diff Preview Card */}
            {pendingProposal && (
              <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-900">
                    {tr('rightPane.planPreviewTitle')}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                    {tr('rightPane.opsCount', {
                      count: pendingProposal.proposal.operations.length,
                    })}
                  </span>
                </div>

                <div className="font-semibold text-slate-800">
                  {pendingProposal.proposal.summary}
                </div>

                <div className="space-y-1">
                  {pendingProposal.proposal.operations.map((op, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-md border border-indigo-100 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                    >
                      <span className="font-semibold text-indigo-700">{op.op}</span>
                      <span className="truncate text-slate-500">
                        {'themeId' in op
                          ? op.themeId
                          : 'displayName' in op
                            ? op.displayName
                            : 'name' in op
                              ? op.name
                              : 'slotKey' in op
                                ? op.slotKey
                                : ''}
                      </span>
                    </div>
                  ))}
                </div>

                {pendingProposal.proposal.validationErrors &&
                pendingProposal.proposal.validationErrors.length > 0 ? (
                  <div className="rounded-lg bg-rose-50 p-2 text-[11px] text-rose-700">
                    {tr('copilot.blocked', {
                      errors: pendingProposal.proposal.validationErrors.join('; '),
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={handleApplyPending}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {tr('rightPane.applyBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingProposal(null)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      {tr('rightPane.dismissBtn')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Recent Activity Timeline */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {tr('rightPane.recentActivity')}
                </div>
                {undoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoLast}
                    className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700"
                  >
                    <Undo2 className="h-3 w-3" />
                    {tr('rightPane.undoLastBtn')}
                  </button>
                )}
              </div>

              {copilotHistory.length === 0 ? (
                <div className="text-[11px] text-slate-400">{tr('rightPane.noActivity')}</div>
              ) : (
                <div className="space-y-1.5">
                  {copilotHistory.slice(0, 8).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            item.mode === 'ai'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {item.mode === 'ai'
                            ? tr('rightPane.badgeAi')
                            : tr('rightPane.badgeOffline')}
                        </span>
                        <span
                          className={`text-[10px] font-semibold ${
                            item.status === 'applied'
                              ? 'text-emerald-600'
                              : item.status === 'undone'
                                ? 'text-amber-600'
                                : 'text-rose-600'
                          }`}
                        >
                          {item.status === 'applied'
                            ? tr('rightPane.statusApplied')
                            : item.status === 'undone'
                              ? tr('rightPane.statusUndone')
                              : tr('rightPane.statusError')}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-medium text-slate-700">{item.summary}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Bottom Free-form AI Input or Subtle BYOK Prompt */}
          <div className="shrink-0 border-t border-slate-200 bg-slate-50/60 p-3">
            {aiConnected ? (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={promptInput}
                  disabled={!blueprint || loadingAi}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSendAiPrompt();
                  }}
                  placeholder={tr('copilot.placeholder')}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-500 disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={!blueprint || loadingAi || !promptInput.trim()}
                  onClick={() => void handleSendAiPrompt()}
                  className="flex items-center justify-center rounded-lg bg-indigo-600 px-3 text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="leading-snug">{tr('rightPane.aiBoxHint')}</span>
                <button
                  type="button"
                  onClick={() => setAiSettingsOpen(true)}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  <Settings className="h-3 w-3" />
                  {tr('rightPane.configureByok')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
