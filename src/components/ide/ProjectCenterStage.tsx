import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  Save,
  UploadCloud,
} from 'lucide-react';
import { useI18n, type I18nKey } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';
import type { ProjectStageTab } from '../../types/workspace';
import { CanvasWorkspace } from '../canvas/CanvasWorkspace';
import { DirtyAuditStep } from '../wizard/DirtyAuditStep';
import { DropZoneStep } from '../wizard/DropZoneStep';
import { ExportStep } from '../wizard/ExportStep';
import { ModelMeasuresStep } from '../wizard/ModelMeasuresStep';
import { TemplateThemeStep } from '../wizard/TemplateThemeStep';

const STAGE_TABS: Array<{ id: ProjectStageTab; labelKey: I18nKey; icon: typeof FileSpreadsheet }> = [
  { id: 'data', labelKey: 'stage.tabData', icon: FileSpreadsheet },
  { id: 'model', labelKey: 'stage.tabModel', icon: Database },
  { id: 'canvas', labelKey: 'stage.tabCanvas', icon: LayoutGrid },
  { id: 'export', labelKey: 'stage.tabExport', icon: Download },
];

export function ProjectCenterStage() {
  const {
    projectStageTab,
    setProjectStageTab,
    projectName,
    setProjectName,
    activeProjectId,
    lastSavedAt,
    saveActiveProjectNow,
    createNewProject,
    cleaningPlan,
    blueprint,
  } = useStudioStore();
  const { tr } = useI18n();

  const [dataSubView, setDataSubView] = useState<'audit' | 'import'>('audit');

  const formattedSavedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  const handleManualSave = async () => {
    if (!activeProjectId) {
      await createNewProject(projectName);
      return;
    }
    await saveActiveProjectNow();
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F8FB]">
      {/* Slim Artifact Stage Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder={tr('stage.namePlaceholder')}
            className="w-44 rounded-lg border border-transparent bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-900 transition outline-none hover:border-slate-200 focus:border-blue-500 focus:bg-white sm:w-56"
          />
          {activeProjectId && formattedSavedTime ? (
            <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 md:inline-flex">
              <CheckCircle2 className="h-3 w-3" />
              {tr('stage.autoSaved', { time: formattedSavedTime })}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void handleManualSave()}
              className="hidden items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700 md:inline-flex"
            >
              <Save className="h-3 w-3" />
              {tr('stage.saveNow')}
            </button>
          )}
        </div>

        {/* 4 Unified Artifact Pills */}
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100/90 p-0.5">
          {STAGE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = projectStageTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setProjectStageTab(tab.id)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tr(tab.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage Body */}
      {projectStageTab === 'canvas' ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <CanvasWorkspace />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {projectStageTab === 'data' && (
              <div className="space-y-4">
                {cleaningPlan && (
                  <div className="flex items-center justify-between">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setDataSubView('audit')}
                        className={`rounded-md px-3 py-1 font-semibold transition ${
                          dataSubView === 'audit'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tr('stage.viewAudit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDataSubView('import')}
                        className={`flex items-center gap-1 rounded-md px-3 py-1 font-semibold transition ${
                          dataSubView === 'import'
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <UploadCloud className="h-3.5 w-3.5" />
                        {tr('stage.viewImport')}
                      </button>
                    </div>
                  </div>
                )}

                {!cleaningPlan || dataSubView === 'import' ? <DropZoneStep /> : <DirtyAuditStep />}
              </div>
            )}

            {projectStageTab === 'model' && (
              <div className="space-y-6">
                <section>
                  <div className="mb-3 text-xs font-bold tracking-wide text-slate-500 uppercase">
                    {tr('stage.sectionModel')}
                  </div>
                  <ModelMeasuresStep />
                </section>
                <div className="h-px bg-slate-200" />
                <section>
                  <div className="mb-3 text-xs font-bold tracking-wide text-slate-500 uppercase">
                    {tr('stage.sectionTemplates')}
                  </div>
                  <TemplateThemeStep />
                </section>
              </div>
            )}

            {projectStageTab === 'export' && <ExportStep />}
          </div>

          {/* Contextual Footer Nav */}
          {(cleaningPlan || blueprint) && (
            <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-5 py-2.5">
              <div>
                {projectStageTab === 'model' && (
                  <button
                    type="button"
                    onClick={() => setProjectStageTab('data')}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {tr('stage.prevData')}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {projectStageTab === 'data' && cleaningPlan && (
                  <button
                    type="button"
                    onClick={() => setProjectStageTab('model')}
                    className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    {tr('stage.nextModel')}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {projectStageTab === 'model' && (
                  <button
                    type="button"
                    onClick={() => setProjectStageTab('canvas')}
                    className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    {tr('stage.nextCanvas')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
