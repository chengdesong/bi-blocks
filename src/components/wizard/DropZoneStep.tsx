import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderGit2,
  FolderOpen,
  Layers,
  Loader2,
  ShieldCheck,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { pickFolderDataFiles, pickLocalFiles } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';

export function DropZoneStep() {
  const { ingestFiles, ingestFolderMerge, setDbModalOpen, loadDemoProject, lastError, clearLastError, showToast } = useStudioStore();
  const { tr } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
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
      const msg = tr('drop.readErr', { message: err instanceof Error ? err.message : String(err) });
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
        title: tr('drop.pickerTitle'),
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
      const msg = tr('drop.dialogErr', { message: err instanceof Error ? err.message : String(err) });
      setLocalError(msg);
      showToast(msg);
      setLoading(false);
    }
  };

  const handleChooseFolderMerge = async () => {
    if (loading) return;
    setLocalError(null);
    clearLastError();
    try {
      const native = await pickFolderDataFiles(['xlsx', 'xls', 'csv']);
      if (native === null) {
        folderInputRef.current?.click();
        return;
      }
      if (native.files.length === 0) {
        setLocalError(tr('drop.folderEmptyErr'));
        return;
      }
      setLoading(true);
      try {
        ingestFolderMerge(native.folderName, native.files);
      } finally {
        setLoading(false);
      }
    } catch (err) {
      const msg = tr('drop.readErr', { message: err instanceof Error ? err.message : String(err) });
      setLocalError(msg);
      showToast(msg);
      setLoading(false);
    }
  };

  const handleFolderInputList = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);
    clearLastError();
    setLoading(true);
    try {
      const arr = Array.from(fileList);
      const firstRel = (arr[0] as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
      const folderName = firstRel.split('/')[0] || 'DataFolder';
      const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
      for (const file of arr) {
        const buf = await file.arrayBuffer();
        loaded.push({ name: file.name, bytes: new Uint8Array(buf) });
      }
      ingestFolderMerge(folderName, loaded);
    } catch (err) {
      const msg = tr('drop.readErr', { message: err instanceof Error ? err.message : String(err) });
      setLocalError(msg);
      showToast(msg);
    } finally {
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
      const msg = tr('drop.demoErr', { message: err instanceof Error ? err.message : String(err) });
      setLocalError(msg);
      showToast(msg);
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 py-6">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          <Layers className="h-3.5 w-3.5" />
          {tr('drop.badge')}
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
          {tr('drop.title')}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          {tr('drop.subtitle')}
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
            title={tr('drop.dismissErr')}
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
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          const files = e.target.files;
          void handleFolderInputList(files).finally(() => {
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
          {loading ? tr('drop.parsing') : tr('drop.dropPrompt')}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {tr('drop.dropHint')}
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
          {tr('drop.chooseBtn')}
        </button>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> {tr('drop.pillMulti')}
          </span>
          <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" /> {tr('drop.pillDax')}
          </span>
          <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> {tr('drop.pillOffline')}
          </span>
        </div>
      </div>

      {/* M2 Secondary Ingestion Actions: Folder.Files Merge & Read-Only Database */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleChooseFolderMerge()}
          className="flex items-start gap-3 rounded-2xl border border-indigo-200/80 bg-white p-4 text-left transition hover:border-indigo-400 hover:bg-indigo-50/40 disabled:opacity-50"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <FolderGit2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900">{tr('drop.folderMergeTitle')}</div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              {tr('drop.folderMergeDesc')}
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={loading}
          onClick={() => setDbModalOpen(true, null)}
          className="flex items-start gap-3 rounded-2xl border border-emerald-200/80 bg-white p-4 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40 disabled:opacity-50"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Database className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900">{tr('drop.dbConnectTitle')}</div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
              {tr('drop.dbConnectDesc')}
            </p>
          </div>
        </button>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-blue-50/80 to-white px-6 py-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Zap className="h-4 w-4 text-amber-500" />
            {tr('drop.demoTitle')}
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            {tr('drop.demoDesc')}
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
          {tr('drop.demoBtn')}
        </button>
      </div>
    </div>
  );
}
