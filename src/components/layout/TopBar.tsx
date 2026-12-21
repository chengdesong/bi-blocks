import { Blocks, FileSearch, LayoutGrid, Redo2, Sparkles, Undo2, Wand2, Settings } from 'lucide-react';
import { useStudioStore, type StudioTab } from '../../store/useStudioStore';

const NAV_ITEMS: Array<{ id: StudioTab; label: string; icon: typeof Wand2 }> = [
  { id: 'wizard', label: '新建看板', icon: Wand2 },
  { id: 'canvas', label: '画布预览与微调', icon: LayoutGrid },
  { id: 'dissector', label: '老报表拆解', icon: FileSearch },
  { id: 'templates', label: '模板库', icon: Blocks },
];

export function TopBar() {
  const {
    activeTab,
    setActiveTab,
    undoStack,
    redoStack,
    undo,
    redo,
    aiConfig,
    setAiSettingsOpen,
    rightDrawerMode,
    setRightDrawerMode,
    blueprint,
  } = useStudioStore();

  const aiConnected = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-700 to-indigo-600 text-white shadow-sm">
            <Blocks className="h-4.5 w-4.5" />
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-tight text-slate-900">报表积木</div>
            <div className="text-[10px] font-medium tracking-wider text-slate-400">BI BLOCKS</div>
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-xl bg-slate-100/90 p-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-all ${
                  active
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2">
        {activeTab === 'canvas' && blueprint && (
          <>
            <div className="mr-1 flex items-center rounded-lg border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={undo}
                disabled={undoStack.length === 0}
                title="撤销"
                className="p-1.5 text-slate-600 transition hover:text-slate-900 disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <div className="h-4 w-px bg-slate-200" />
              <button
                type="button"
                onClick={redo}
                disabled={redoStack.length === 0}
                title="重做"
                className="p-1.5 text-slate-600 transition hover:text-slate-900 disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setRightDrawerMode(rightDrawerMode === 'ai' ? null : 'ai')}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                rightDrawerMode === 'ai'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI 副驾驶
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setAiSettingsOpen(true)}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
        >
          <span
            className={`h-2 w-2 rounded-full ${aiConnected ? 'bg-emerald-500' : 'bg-slate-300'}`}
          />
          <Settings className="h-3.5 w-3.5 text-slate-500" />
          {aiConnected ? `AI: ${aiConfig.presetId}` : '配置 AI 模型'}
        </button>
      </div>
    </header>
  );
}
