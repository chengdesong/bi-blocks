import { CheckCircle, FolderOpen, Settings2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';

export function PbiGuideModal() {
  const { pbiGuideOpen, setPbiGuideOpen } = useStudioStore();
  const { tr } = useI18n();
  if (!pbiGuideOpen) return null;

  const steps = [
    {
      num: '1',
      icon: Settings2,
      title: tr('pbiGuide.step1Title'),
      desc: tr('pbiGuide.step1Desc'),
    },
    {
      num: '2',
      icon: FolderOpen,
      title: tr('pbiGuide.step2Title'),
      desc: tr('pbiGuide.step2Desc'),
    },
    {
      num: '3',
      icon: CheckCircle,
      title: tr('pbiGuide.step3Title'),
      desc: tr('pbiGuide.step3Desc'),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">{tr('pbiGuide.title')}</h2>
          <button
            type="button"
            onClick={() => setPbiGuideOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.num} className="flex gap-3.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-bold text-white">
                  {s.num}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Icon className="h-3.5 w-3.5 text-blue-700" />
                    {s.title}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">{s.desc}</p>
                </div>
              </div>
            );
          })}

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-800">
            <strong>{tr('pbiGuide.noteTitle')}</strong>
            {tr('pbiGuide.noteBody')}
            <code>HTML Content Secure</code>
            {tr('pbiGuide.noteTail')}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-6 py-3.5">
          <button
            type="button"
            onClick={() => setPbiGuideOpen(false)}
            className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            {tr('pbiGuide.gotIt')}
          </button>
        </div>
      </div>
    </div>
  );
}
