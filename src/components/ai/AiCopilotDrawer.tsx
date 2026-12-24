import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Send, Settings, ShieldCheck, Sparkles } from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { requestAiBlueprintEdit } from '../../services/aiClient';
import { useStudioStore } from '../../store/useStudioStore';
import type { AiPatchProposal } from '../../types/ai';

const QUICK_PROMPT_KEYS: I18nKey[] = ['copilot.q1', 'copilot.q2', 'copilot.q3', 'copilot.q4'];

export function AiCopilotDrawer() {
  const {
    aiConfig,
    setAiSettingsOpen,
    blueprint,
    cleaningPlan,
    userTemplates,
    applyPatchOps,
    showToast,
  } = useStudioStore();
  const { locale, tr } = useI18n();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [proposal, setProposal] = useState<AiPatchProposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  const aiReady = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || !blueprint) return;
    setLoading(true);
    setError(null);
    setProposal(null);
    try {
      const res = await requestAiBlueprintEdit(aiConfig, blueprint, cleaningPlan, text, userTemplates, locale);
      setProposal(res);
      setInput('');
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (!proposal || proposal.validationErrors?.length) return;
    const res = applyPatchOps(proposal.operations);
    if (res.ok) {
      showToast(res.message);
      setProposal(null);
    } else {
      setError(res.message);
    }
  };

  if (!aiReady) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <Sparkles className="h-6 w-6" />
        </div>
        <div className="text-sm font-bold text-slate-900">{tr('copilot.offTitle')}</div>
        <p className="text-xs leading-relaxed text-slate-500">{tr('copilot.offDesc')}</p>
        <button
          type="button"
          onClick={() => setAiSettingsOpen(true)}
          className="mt-1 flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Settings className="h-3.5 w-3.5" />
          {tr('copilot.offCta')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col p-4">
      <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] text-emerald-800">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        {tr('copilot.privacy')}
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {QUICK_PROMPT_KEYS.map((key) => {
          const q = tr(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => void handleSend(q)}
              disabled={loading}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              {q}
            </button>
          );
        })}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto">
        {loading && (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            {tr('copilot.thinking')}
          </div>
        )}
        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {proposal && (
          <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 text-xs">
            <div className="font-bold text-indigo-900">{proposal.summary}</div>
            <div className="space-y-1 text-[11px] text-slate-600">
              {proposal.operations.map((op, i) => (
                <div key={i} className="rounded bg-white px-2 py-1 font-mono text-[10px]">
                  {op.op}
                </div>
              ))}
            </div>
            {proposal.validationErrors && proposal.validationErrors.length > 0 ? (
              <div className="rounded bg-rose-50 p-2 text-[11px] text-rose-700">
                {tr('copilot.blocked', { errors: proposal.validationErrors.join('; ') })}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleApply}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {tr('copilot.apply')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex gap-2 border-t border-slate-100 pt-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSend();
          }}
          placeholder={tr('copilot.placeholder')}
          className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
        />
        <button
          type="button"
          disabled={loading || !input.trim()}
          onClick={() => void handleSend()}
          className="flex items-center justify-center rounded-lg bg-indigo-600 px-3 text-white hover:bg-indigo-700 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
