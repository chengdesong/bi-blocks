import { useEffect } from 'react';
import { CanvasWorkspace } from './components/canvas/CanvasWorkspace';
import { DissectWorkspace } from './components/dissector/DissectWorkspace';
import { AiSettingsModal } from './components/layout/AiSettingsModal';
import { PbiGuideModal } from './components/layout/PbiGuideModal';
import { StatusBar } from './components/layout/StatusBar';
import { TopBar } from './components/layout/TopBar';
import { TemplateGallery } from './components/templates/TemplateGallery';
import { WizardWorkspace } from './components/wizard/WizardWorkspace';
import { useStudioStore } from './store/useStudioStore';

export default function App() {
  const { activeTab, toastMessage, initPersistentState } = useStudioStore();

  useEffect(() => {
    void initPersistentState();
  }, [initPersistentState]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F8FB]">
      <TopBar />

      <main className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'wizard' && <WizardWorkspace />}
        {activeTab === 'canvas' && <CanvasWorkspace />}
        {activeTab === 'dissector' && <DissectWorkspace />}
        {activeTab === 'templates' && <TemplateGallery />}
      </main>

      <StatusBar />

      <AiSettingsModal />
      <PbiGuideModal />

      {toastMessage && (
        <div className="pointer-events-none fixed bottom-11 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
