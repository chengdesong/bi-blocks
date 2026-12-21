import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2, Shield, X, AlertCircle } from 'lucide-react';
import { AI_PROVIDER_PRESETS, testAiConnection } from '../../services/aiClient';
import { useStudioStore } from '../../store/useStudioStore';
import type { AiConfig } from '../../types/ai';

export function AiSettingsModal() {
  const { aiSettingsOpen, setAiSettingsOpen, aiConfig, setAiConfig, showToast } = useStudioStore();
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
    const res = await testAiConnection(draft);
    setTestResult({ ok: res.ok, message: res.message });
    setTesting(false);
  };

  const handleSave = () => {
    setAiConfig(draft);
    setAiSettingsOpen(false);
    showToast(draft.enabled ? 'AI 模型配置已保存（仅存本机）' : '已切换回纯本地零 AI 模式');
  };

  const currentPreset = AI_PROVIDER_PRESETS.find((p) => p.id === draft.presetId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">自定义 AI 模型与 API 配置（BYOK）</h2>
            <p className="mt-0.5 text-xs text-slate-500">不配也能 100% 离线使用全部核心功能；配置后解锁智能规划、自然语言改图与 DAX 解读</p>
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
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-slate-800">启用 AI 副驾驶</div>
              <div className="text-xs text-slate-500">API Key 仅保存在本机浏览器/客户端，绝不经过第三方中转服务器</div>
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
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">快捷选择模型服务商</label>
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
                  {p.label.split(' ')[0]}
                </button>
              ))}
            </div>
            {currentPreset && <p className="mt-1.5 text-[11px] text-slate-400">{currentPreset.hint}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">接口地址（Base URL）</label>
              <input
                type="text"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">模型名称（Model）</label>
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
              API Key {draft.presetId === 'ollama' ? '（本地 Ollama 留空即可）' : ''}
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={draft.presetId === 'ollama' ? '无需填写' : 'sk-...'}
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
              <strong>隐私承诺：</strong>发起 AI 请求时，程序仅发送脱敏后的表名、列名、数据类型、基数或您选中的 DAX 公式，
              <strong>绝不会上传任何 Excel 原始业务明细行数据</strong>。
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
            测试连通性
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAiSettingsOpen(false)}
              className="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              保存配置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
