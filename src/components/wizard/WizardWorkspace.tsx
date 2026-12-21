import { ArrowLeft, ArrowRight, Check, LayoutGrid } from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { DirtyAuditStep } from './DirtyAuditStep';
import { DropZoneStep } from './DropZoneStep';
import { ExportStep } from './ExportStep';
import { ModelMeasuresStep } from './ModelMeasuresStep';
import { TemplateThemeStep } from './TemplateThemeStep';

const STEPS: Array<{ id: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { id: 1, label: '导入数据' },
  { id: 2, label: '脏数据体检' },
  { id: 3, label: '建模与指标' },
  { id: 4, label: '母版与配色' },
  { id: 5, label: '体检与导出' },
];

export function WizardWorkspace() {
  const { wizardStep, setWizardStep, cleaningPlan, setActiveTab } = useStudioStore();

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Stepper bar */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          {STEPS.map((s, idx) => {
            const done = wizardStep > s.id;
            const current = wizardStep === s.id;
            const disabled = s.id > 1 && !cleaningPlan;
            return (
              <div key={s.id} className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setWizardStep(s.id)}
                  className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    current
                      ? 'bg-blue-700 text-white'
                      : done
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'text-slate-500 hover:bg-slate-100 disabled:opacity-40'
                  }`}
                >
                  <span
                    className={`flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10px] font-bold ${
                      current ? 'bg-white/20 text-white' : done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : s.id}
                  </span>
                  {s.label}
                </button>
                {idx < STEPS.length - 1 && <div className="h-px w-5 bg-slate-200" />}
              </div>
            );
          })}
        </div>

        {cleaningPlan && (
          <button
            type="button"
            onClick={() => setActiveTab('canvas')}
            className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            进入画布预览与微调
          </button>
        )}
      </div>

      {/* Step Body */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {wizardStep === 1 && <DropZoneStep />}
        {wizardStep === 2 && <DirtyAuditStep />}
        {wizardStep === 3 && <ModelMeasuresStep />}
        {wizardStep === 4 && <TemplateThemeStep />}
        {wizardStep === 5 && <ExportStep />}
      </div>

      {/* Footer Nav */}
      {cleaningPlan && (
        <div className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-6 py-3">
          <button
            type="button"
            disabled={wizardStep === 1}
            onClick={() => setWizardStep(Math.max(1, wizardStep - 1) as 1 | 2 | 3 | 4 | 5)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            上一步
          </button>
          <div className="text-xs text-slate-400">
            步骤 {wizardStep} / 5
          </div>
          {wizardStep < 5 ? (
            <button
              type="button"
              onClick={() => setWizardStep(Math.min(5, wizardStep + 1) as 1 | 2 | 3 | 4 | 5)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              下一步
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('canvas')}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              去画布精调
            </button>
          )}
        </div>
      )}
    </div>
  );
}
