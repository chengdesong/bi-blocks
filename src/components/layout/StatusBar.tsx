import { HelpCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { isTauriRuntime } from '../../services/platform';

export function StatusBar() {
  const { aiConfig, setPbiGuideOpen, setAiSettingsOpen } = useStudioStore();
  const aiReady = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));

  return (
    <footer className="flex h-8 shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4 text-[11px] text-slate-500">
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5 font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          100% 本地离线计算 · 原始数据绝不上传
        </span>
        <span className="text-slate-300">|</span>
        <span>运行环境：{isTauriRuntime() ? 'Windows 桌面端' : '浏览器预览模式'}</span>
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setAiSettingsOpen(true)}
          className="flex items-center gap-1 hover:text-slate-800"
        >
          <Sparkles className="h-3 w-3" />
          {aiReady ? `AI 副驾驶已启用（${aiConfig.model}）` : '零 AI 本地启发式模式（可选配 API）'}
        </button>
        <span className="text-slate-300">|</span>
        <button
          type="button"
          onClick={() => setPbiGuideOpen(true)}
          className="flex items-center gap-1 font-medium text-blue-700 hover:underline"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          首次打开 Power BI 设置 3 步指引
        </button>
      </div>
    </footer>
  );
}
