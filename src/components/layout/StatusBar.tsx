import { HelpCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n';
import { isTauriRuntime } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';

export function StatusBar() {
  const { aiConfig, setPbiGuideOpen, setAiSettingsOpen } = useStudioStore();
  const { tr } = useI18n();
  const aiReady = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));

  return (
    <footer className="flex h-8 shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4 text-[11px] text-slate-500">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5 font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          {tr('status.privacyBadge')}
        </span>
        <span className="text-slate-300">|</span>
        <span>
          {tr('status.runtimeLabel', {
            env: isTauriRuntime() ? tr('status.runtimeDesktop') : tr('status.runtimeWeb'),
          })}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setAiSettingsOpen(true)}
          className="flex items-center gap-1 hover:text-slate-800"
        >
          <Sparkles className="h-3 w-3" />
          {aiReady ? tr('status.aiActive', { model: aiConfig.model }) : tr('status.aiZeroMode')}
        </button>
        <span className="text-slate-300">|</span>
        <button
          type="button"
          onClick={() => setPbiGuideOpen(true)}
          className="flex items-center gap-1 font-medium text-blue-700 hover:underline"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          {tr('status.pbiGuideLink')}
        </button>
      </div>
    </footer>
  );
}
