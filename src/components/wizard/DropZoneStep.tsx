import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Loader2,
  ShieldCheck,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import { pickLocalFiles } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';

export function DropZoneStep() {
  const { ingestFiles, loadDemoProject, lastError, clearLastError, showToast } = useStudioStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const visibleError = localError || lastError;

  const dismissError = () => {
    setLocalError(null);
    clearLastError();
  };

  const handleFileList = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);
    clearLastError();
    setLoading(true);
    try {
      const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
      for (const file of Array.from(fileList)) {
        const buf = await file.arrayBuffer();
        loaded.push({ name: file.name, bytes: new Uint8Array(buf) });
      }
      ingestFiles(loaded);
    } catch (err) {
      const msg = `读取所选文件失败：${err instanceof Error ? err.message : String(err)}`;
      setLocalError(msg);
      showToast(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleChooseFiles = async () => {
    if (loading) return;
    setLocalError(null);
    clearLastError();
    try {
      const native = await pickLocalFiles({
        title: '选择 Excel 或 CSV 数据文件',
        filterName: 'Excel / CSV',
        extensions: ['xlsx', 'xls', 'csv'],
        multiple: true,
      });
      if (native === null) {
        inputRef.current?.click();
        return;
      }
      if (native.cancelled || native.files.length === 0) return;
      setLoading(true);
      try {
        ingestFiles(native.files);
      } finally {
        setLoading(false);
      }
    } catch (err) {
      const msg = `打开文件对话框失败：${err instanceof Error ? err.message : String(err)}`;
      setLocalError(msg);
      showToast(msg);
      setLoading(false);
    }
  };

  const handleLoadDemo = () => {
    if (loading) return;
    setLocalError(null);
    clearLastError();
    try {
      loadDemoProject();
    } catch (err) {
      const msg = `载入演示数据失败：${err instanceof Error ? err.message : String(err)}`;
      setLocalError(msg);
      showToast(msg);
    }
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

      {visibleError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1 leading-relaxed">{visibleError}</div>
          <button
            type="button"
            onClick={dismissError}
            className="rounded p-0.5 text-rose-500 hover:bg-rose-100"
            title="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Keep hidden file input OUTSIDE clickable dropzone to prevent recursive click bubbling */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".xlsx,.xls,.csv"
        onChange={(e) => {
          const files = e.target.files;
          void handleFileList(files).finally(() => {
            e.target.value = '';
          });
        }}
        className="hidden"
      />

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
        onClick={() => void handleChooseFiles()}
        className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-12 text-center transition-all ${
          dragging
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/30'
        }`}
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 transition group-hover:scale-105">
          {loading ? <Loader2 className="h-7 w-7 animate-spin" /> : <UploadCloud className="h-7 w-7" />}
        </div>
        <div className="mt-4 text-base font-semibold text-slate-900">
          {loading ? '正在解析数据并执行 7 类脏数据体检…' : '拖拽 Excel / CSV 文件到这里，或点击选择文件'}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          自动读取多 Sheet 工作表，并体检表头偏移、合并单元格、横排月份宽表、合计行、脏数值等 7 类常见问题
        </p>

        <button
          type="button"
          disabled={loading}
          onClick={(e) => {
            e.stopPropagation();
            void handleChooseFiles();
          }}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          选择 Excel / CSV 文件
        </button>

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

      <div className="flex items-center justify-between gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-blue-50/80 to-white px-6 py-4">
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
          disabled={loading}
          onClick={(e) => {
            e.stopPropagation();
            handleLoadDemo();
          }}
          className="shrink-0 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
        >
          一键载入演示数据
        </button>
      </div>
    </div>
  );
}
