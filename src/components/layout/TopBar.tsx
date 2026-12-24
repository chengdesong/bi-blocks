import { Blocks, FileSearch, Github, LayoutGrid, Redo2, Settings, Sparkles, Undo2, Wand2 } from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { isTauriRuntime } from '../../services/platform';
import { useStudioStore, type StudioTab } from '../../store/useStudioStore';

const NAV_ITEMS: Array<{ id: StudioTab; labelKey: I18nKey; icon: typeof Wand2 }> = [
  { id: 'wizard', labelKey: 'nav.wizard', icon: Wand2 },
  { id: 'canvas', labelKey: 'nav.canvas', icon: LayoutGrid },
  { id: 'dissector', labelKey: 'nav.dissector', icon: FileSearch },
  { id: 'templates', labelKey: 'nav.templates', icon: Blocks },
];

const GITHUB_REPO_URL = 'https://github.com/ryangucheng2022-sudo/bi-blocks';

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
  const { locale, setLocale, tr } = useI18n();

  const aiConnected = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));
  const isWebPlayground = !isTauriRuntime();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4">
      <div className="flex items-center gap-4 lg:gap-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-700 to-indigo-600 text-white shadow-sm">
            <Blocks className="h-4.5 w-4.5" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-slate-900">{tr('brand.name')}</span>
              {isWebPlayground && (
                <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 xl:inline-flex">
                  {tr('brand.playgroundBadge')}
                </span>
              )}
            </div>
            <div className="text-[10px] font-medium tracking-wider text-slate-400">{tr('brand.subtitle')}</div>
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
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all ${
                  active
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{tr(item.labelKey)}</span>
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
                title={tr('topbar.undo')}
                className="p-1.5 text-slate-600 transition hover:text-slate-900 disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <div className="h-4 w-px bg-slate-200" />
              <button
                type="button"
                onClick={redo}
                disabled={redoStack.length === 0}
                title={tr('topbar.redo')}
                className="p-1.5 text-slate-600 transition hover:text-slate-900 disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setRightDrawerMode(rightDrawerMode === 'ai' ? null : 'ai')}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                rightDrawerMode === 'ai'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {tr('topbar.aiCopilot')}
            </button>
          </>
        )}

        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setLocale('en')}
            className={`rounded-md px-2 py-1 transition ${
              locale === 'en' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tr('topbar.switchLangEn')}
          </button>
          <button
            type="button"
            onClick={() => setLocale('zh')}
            className={`rounded-md px-2 py-1 transition ${
              locale === 'zh' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tr('topbar.switchLangZh')}
          </button>
        </div>

        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noreferrer"
          title={tr('topbar.githubTooltip')}
          aria-label={tr('topbar.githubTooltip')}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
        >
          <Github className="h-4 w-4" />
        </a>

        <button
          type="button"
          onClick={() => setAiSettingsOpen(true)}
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
        >
          <span
            className={`h-2 w-2 rounded-full ${aiConnected ? 'bg-emerald-500' : 'bg-slate-300'}`}
          />
          <Settings className="h-3.5 w-3.5 text-slate-500" />
          {aiConnected ? tr('topbar.aiConnected', { preset: aiConfig.presetId }) : tr('topbar.configureAi')}
        </button>
      </div>
    </header>
  );
}
