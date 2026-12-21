import { FolderOpen, Settings2, CheckCircle, X } from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';

export function PbiGuideModal() {
  const { pbiGuideOpen, setPbiGuideOpen } = useStudioStore();
  if (!pbiGuideOpen) return null;

  const steps = [
    {
      num: '1',
      icon: Settings2,
      title: '在 Power BI Desktop 开启 PBIP / PBIR 预览功能',
      desc: '打开 Power BI Desktop →「文件」→「选项和设置」→「选项」→「预览功能」，勾选「Power BI 项目 (.pbip) 保存选项」与「使用增强的报表格式 (PBIR)」，重启软件。',
    },
    {
      num: '2',
      icon: FolderOpen,
      title: '解压并双击打开 .pbip 工程文件',
      desc: '导出后若为 ZIP 请先解压到任意纯英文或常规目录，直接双击其中的「项目名.pbip」即可。若选择「免刷新即开预览模式」，无需任何配置即可立刻看到完整图表。',
    },
    {
      num: '3',
      icon: CheckCircle,
      title: '（如使用文件夹刷新模式）指定 Excel 所在目录',
      desc: '点击顶栏「转换数据 → 管理参数」，把 DataFolder 参数的值改为您的 Excel/CSV 文件夹路径，点击「应用并刷新」。之后每月放入新表格点一下「刷新」即可自动更新。',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">首次打开 Power BI Desktop · 3 步快速指引</h2>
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
            <strong>温馨提示：</strong>如您选用了「单页多视角中国式分析」母版，该页包含微软 AppSource 官方认证视觉对象
            <code> HTML Content Secure</code>，首次在 Power BI Desktop 打开时请保持联网以自动加载该视觉插件，之后即可离线使用。
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-6 py-3.5">
          <button
            type="button"
            onClick={() => setPbiGuideOpen(false)}
            className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            我知道了
          </button>
        </div>
      </div>
    </div>
  );
}
