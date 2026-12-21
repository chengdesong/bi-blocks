import { useRef, useState } from 'react';
import { FileSpreadsheet, UploadCloud, Zap, CheckCircle2, ShieldCheck, Layers } from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';

export function DropZoneStep() {
  const { ingestFiles, loadDemoProject } = useStudioStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFileList = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
    for (const file of Array.from(fileList)) {
      const buf = await file.arrayBuffer();
      loaded.push({ name: file.name, bytes: new Uint8Array(buf) });
    }
    ingestFiles(loaded);
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 py-6">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          <Layers className="h-3.5 w-3.5" />
          脏 Excel → 星型建模 → DAX 配方 → 一键导出 .pbip
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
          像拼积木一样，3 分钟做好高颜值 Power BI 看板
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          支持同时拖入多个 Excel（.xlsx / .xls）或 CSV（自动识别 UTF-8 / GB18030），全程本地计算不上传
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFileList(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-14 text-center transition-all ${
          dragging
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/30'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv"
          onChange={(e) => void handleFileList(e.target.files)}
          className="hidden"
        />
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 transition group-hover:scale-105">
          <UploadCloud className="h-7 w-7" />
        </div>
        <div className="mt-4 text-base font-semibold text-slate-900">
          拖拽 Excel / CSV 文件到这里，或点击选择文件
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          自动读取多 Sheet 工作表，并体检表头偏移、合并单元格、横排月份宽表、合计行、脏数值等 7 类常见问题
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> 支持多文件联合建模
          </span>
          <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" /> 自动生成 7 组财务 DAX
          </span>
          <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> 100% 离线隐私安全
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-blue-50/80 to-white px-6 py-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Zap className="h-4 w-4 text-amber-500" />
            第一次体验？先试试内置演示数据
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            内置「星河零售 2025 财务经营」多 Sheet 工作簿，故意包含 7 类典型脏数据，10 秒走完清洗 → 实时预览 → 导出全流程
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            loadDemoProject();
          }}
          className="shrink-0 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-800"
        >
          一键载入演示数据
        </button>
      </div>
    </div>
  );
}
