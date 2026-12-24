import { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Info, Loader2, Shield, X } from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { AI_PROVIDER_PRESETS, testAiConnection } from '../../services/aiClient';
import { isTauriRuntime } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import type { AiConfig } from '../../types/ai';

export function AiSettingsModal() {
  const { aiSettingsOpen, setAiSettingsOpen, aiConfig, setAiConfig, showToast } = useStudioStore();
  const { locale, tr } = useI18n();
  const [draft, setDraft] = useState<AiConfig>(aiConfig);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (!aiSettingsOpen) return null;

  const selectPreset = (presetId: AiConfig['presetId']) => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === presetId)!;
    setDraft((prev) => ({
      ...prev,
      presetId,
      protocol: preset.protocol,
      baseUrl: preset.defaultBaseUrl || prev.baseUrl,
      model: preset.defaultModel || prev.model,
    }));
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testAiConnection(draft, locale);
    setTestResult({ ok: res.ok, message: res.message });
    setTesting(false);
  };

  const handleSave = () => {
    setAiConfig(draft);
    setAiSettingsOpen(false);
    showToast(draft.enabled ? tr('aiModal.toastSavedOn') : tr('aiModal.toastSavedOff'));
  };

  const presetLabelKey = (id: AiConfig['presetId']) => `aiPreset.${id}.label` as I18nKey;
  const presetHintKey = (id: AiConfig['presetId']) => `aiPreset.${id}.hint` as I18nKey;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">{tr('aiModal.title')}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{tr('aiModal.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => setAiSettingsOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          {!isTauriRuntime() && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>{tr('aiModal.webCorsNotice')}</span>
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-slate-800">{tr('aiModal.enableTitle')}</div>
              <div className="text-xs text-slate-500">{tr('aiModal.enableDesc')}</div>
            </div>
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="peer sr-only"
              />
              <div className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-blue-600 after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
            </label>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">{tr('aiModal.providerLabel')}</label>
            <div className="grid grid-cols-4 gap-2">
              {AI_PROVIDER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p.id)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                    draft.presetId === p.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {tr(presetLabelKey(p.id))}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">{tr(presetHintKey(draft.presetId))}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{tr('aiModal.baseUrlLabel')}</label>
              <input
                type="text"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{tr('aiModal.modelLabel')}</label>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                placeholder="deepseek-chat"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {tr('aiModal.apiKeyLabel')}
              {draft.presetId === 'ollama' ? tr('aiModal.apiKeyOptionalOllama') : ''}
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={draft.presetId === 'ollama' ? tr('aiModal.apiKeyPlaceholderOllama') : 'sk-...'}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-xs outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute top-2 right-2.5 text-slate-400 hover:text-slate-600"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-[11px] leading-relaxed text-emerald-800">
            <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>{tr('aiModal.privacyTitle')}</strong>
              {tr('aiModal.privacyBody')}
              <strong>{tr('aiModal.privacyStrong')}</strong>
            </span>
          </div>

          {testResult && (
            <div
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                testResult.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
              }`}
            >
              {testResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span className="truncate">{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 px-6 py-3.5">
          <button
            type="button"
            disabled={testing}
            onClick={handleTest}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {tr('aiModal.testConnection')}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAiSettingsOpen(false)}
              className="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              {tr('aiModal.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {tr('aiModal.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
