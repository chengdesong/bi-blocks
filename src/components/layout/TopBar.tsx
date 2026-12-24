import {
  Blocks,
  ChevronRight,
  Github,
  PanelLeft,
  PanelRight,
  Redo2,
  Settings,
  Undo2,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { isTauriRuntime } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';

const GITHUB_REPO_URL = 'https://github.com/chengdesong/bi-blocks';

export function TopBar() {
  const {
    activeView,
    projectName,
    dissectReport,
    leftSidebarOpen,
    setLeftSidebarOpen,
    rightPaneOpen,
    setRightPaneOpen,
    undoStack,
    redoStack,
    undo,
    redo,
    aiConfig,
    setAiSettingsOpen,
    blueprint,
  } = useStudioStore();
  const { locale, setLocale, tr } = useI18n();

  const aiConnected = aiConfig.enabled && (aiConfig.presetId === 'ollama' || Boolean(aiConfig.apiKey.trim()));
  const isWebPlayground = !isTauriRuntime();

  const crumbSection =
    activeView === 'project'
      ? tr('topbar.crumbProjects')
      : activeView === 'dissection'
        ? tr('topbar.crumbDissection')
        : tr('topbar.crumbTemplates');

  const crumbItem =
    activeView === 'project'
      ? projectName.trim() || tr('topbar.crumbUntitled')
      : activeView === 'dissection'
        ? dissectReport?.sourceName || tr('topbar.crumbNone')
        : null;

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
          title={tr('topbar.toggleSidebar')}
          aria-label={tr('topbar.toggleSidebar')}
          className={`flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border transition ${
            leftSidebarOpen
              ? 'border-blue-200 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-700 to-indigo-600 text-white shadow-xs">
            <Blocks className="h-4 w-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-900">{tr('brand.name')}</span>
          {isWebPlayground && (
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 lg:inline-flex">
              {tr('brand.playgroundBadge')}
            </span>
          )}
        </div>

        <div className="hidden h-4 w-px bg-slate-200 sm:block" />

        <nav className="hidden min-w-0 items-center gap-1 text-xs sm:flex">
          <span className="shrink-0 font-medium text-slate-500">{crumbSection}</span>
          {crumbItem && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
              <span className="truncate font-semibold text-slate-800">{crumbItem}</span>
            </>
          )}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {blueprint && (
          <div className="mr-0.5 flex items-center rounded-lg border border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={undo}
              disabled={undoStack.length === 0}
              title={tr('topbar.undo')}
              className="p-1.5 text-slate-600 transition hover:text-slate-900 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <div className="h-3.5 w-px bg-slate-200" />
            <button
              type="button"
              onClick={redo}
              disabled={redoStack.length === 0}
              title={tr('topbar.redo')}
              className="p-1.5 text-slate-600 transition hover:text-slate-900 disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setRightPaneOpen(!rightPaneOpen)}
          title={tr('topbar.toggleRightPane')}
          aria-label={tr('topbar.toggleRightPane')}
          className={`flex h-7.5 w-7.5 items-center justify-center rounded-lg border transition ${
            rightPaneOpen
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <PanelRight className="h-4 w-4" />
        </button>

        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setLocale('en')}
            className={`rounded-md px-1.5 py-0.5 transition ${
              locale === 'en' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tr('topbar.switchLangEn')}
          </button>
          <button
            type="button"
            onClick={() => setLocale('zh')}
            className={`rounded-md px-1.5 py-0.5 transition ${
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
          className="flex h-7.5 w-7.5 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
        >
          <Github className="h-3.5 w-3.5" />
        </a>

        <button
          type="button"
          onClick={() => setAiSettingsOpen(true)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
        >
          <span
            className={`h-2 w-2 rounded-full ${aiConnected ? 'bg-emerald-500' : 'bg-slate-300'}`}
          />
          <Settings className="h-3.5 w-3.5 text-slate-500" />
          <span className="hidden md:inline">
            {aiConnected ? tr('topbar.aiConnected', { preset: aiConfig.presetId }) : tr('topbar.configureAi')}
          </span>
        </button>
      </div>
    </header>
  );
}
