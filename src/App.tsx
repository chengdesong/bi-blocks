import { Component, useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { DatabaseConnectionModal } from './components/connections/DatabaseConnectionModal';
import { DissectWorkspace } from './components/dissector/DissectWorkspace';
import { ProjectCenterStage } from './components/ide/ProjectCenterStage';
import { AiSettingsModal } from './components/layout/AiSettingsModal';
import { PbiGuideModal } from './components/layout/PbiGuideModal';
import { RightCopilotPane } from './components/layout/RightCopilotPane';
import { StatusBar } from './components/layout/StatusBar';
import { TopBar } from './components/layout/TopBar';
import { WorkspaceSidebar } from './components/layout/WorkspaceSidebar';
import { TemplateGallery } from './components/templates/TemplateGallery';
import { t, useI18n } from './i18n';
import { useStudioStore } from './store/useStudioStore';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || String(error) };
  }

  render() {
    if (this.state.hasError) {
      const locale = useStudioStore.getState().locale;
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[#F6F8FB] p-8 text-center">
          <AlertCircle className="h-10 w-10 text-rose-600" />
          <div className="text-base font-bold text-slate-900">{t(locale, 'app.errorTitle')}</div>
          <p className="max-w-lg rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 font-mono text-xs text-rose-800">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="rounded-xl bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            {t(locale, 'app.errorRetry')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const {
    activeView,
    leftSidebarOpen,
    rightPaneOpen,
    toastMessage,
    initPersistentState,
  } = useStudioStore();
  const { tr, locale } = useI18n();
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  useEffect(() => {
    void initPersistentState();
  }, [initPersistentState]);

  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      setRuntimeError(e.message || String(e.error || t(locale, 'app.unknownScriptError')));
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason;
      setRuntimeError(reason instanceof Error ? reason.message : String(reason || t(locale, 'app.unknownAsyncError')));
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [locale]);

  return (
    <AppErrorBoundary>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F8FB]">
        <TopBar />

        {runtimeError && (
          <div
            role="alert"
            className="flex shrink-0 items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span className="min-w-0 flex-1 truncate">{tr('app.runtimeErrorPrefix', { message: runtimeError })}</span>
            <button
              type="button"
              onClick={() => setRuntimeError(null)}
              className="rounded p-0.5 text-rose-500 hover:bg-rose-100"
              title={tr('app.close')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {leftSidebarOpen && <WorkspaceSidebar />}
          <main className="min-w-0 flex-1 overflow-hidden">
            {activeView === 'project' && <ProjectCenterStage />}
            {activeView === 'dissection' && <DissectWorkspace />}
            {activeView === 'templates' && <TemplateGallery />}
          </main>
          {rightPaneOpen && <RightCopilotPane />}
        </div>

        <StatusBar />

        <AiSettingsModal />
        <PbiGuideModal />
        <DatabaseConnectionModal />

        {toastMessage && (
          <div className="pointer-events-none fixed bottom-11 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
            {toastMessage}
          </div>
        )}
      </div>
    </AppErrorBoundary>
  );
}
