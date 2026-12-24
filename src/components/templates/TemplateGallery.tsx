import { useRef } from 'react';
import { Download, Plus, Trash2, Upload, Wifi } from 'lucide-react';
import { exportTemplatePackageZip, importTemplatePackageZip } from '../../engine/harvester';
import { BUILTIN_TEMPLATES, getLocalizedTemplateMeta } from '../../engine/templates';
import { getThemeById } from '../../engine/themes';
import { useI18n } from '../../i18n';
import { triggerBrowserDownload } from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import { TemplateWireframeSvg } from './TemplateWireframeSvg';

export function TemplateGallery() {
  const {
    userTemplates,
    addUserTemplate,
    deleteUserTemplate,
    startNewWithTemplate,
    selectedThemeId,
    setActiveTab,
    showToast,
  } = useStudioStore();
  const { locale, tr } = useI18n();
  const importRef = useRef<HTMLInputElement>(null);
  const theme = getThemeById(selectedThemeId);

  const handleImportZip = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const tpl = await importTemplatePackageZip(bytes);
      addUserTemplate(tpl);
    } catch (err) {
      showToast(tr('gallery.importErr', { message: String(err) }));
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{tr('gallery.title')}</h1>
          <p className="mt-0.5 text-xs text-slate-500">{tr('gallery.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={importRef}
            type="file"
            accept=".zip"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportZip(f);
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {tr('gallery.importBtn')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dissector')}
            className="flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {tr('gallery.harvestBtn')}
          </button>
        </div>
      </div>

      <section className="mb-7">
        <h2 className="mb-3 text-xs font-bold tracking-wide text-slate-500 uppercase">{tr('gallery.builtinHeading')}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BUILTIN_TEMPLATES.map((tpl) => {
            const meta = getLocalizedTemplateMeta(tpl, locale);
            return (
              <div key={tpl.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-3.5 transition hover:shadow-md">
                <div className="relative">
                  <TemplateWireframeSvg template={tpl} theme={theme} />
                  {tpl.requiresOnlineVisualFirstLoad && (
                    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-amber-100/95 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                      <Wifi className="h-3 w-3" /> {tr('gallery.onlineBadge')}
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{meta.displayName}</span>
                  <div className="flex gap-1">
                    {meta.tags.slice(0, 2).map((tag) => (
                      <span key={tag} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{tag}</span>
                    ))}
                  </div>
                </div>
                <p className="mt-1 flex-1 text-xs leading-relaxed text-slate-500">{meta.description}</p>
                <button
                  type="button"
                  onClick={() => startNewWithTemplate(tpl.id)}
                  className="mt-3 w-full rounded-lg border border-blue-200 bg-blue-50 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  {tr('gallery.useTemplate')}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xs font-bold tracking-wide text-slate-500 uppercase">
          {tr('gallery.userHeading', { count: userTemplates.length })}
        </h2>
        {userTemplates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-xs text-slate-400">
            {tr('gallery.userEmpty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {userTemplates.map((tpl) => {
              const meta = getLocalizedTemplateMeta(tpl, locale);
              return (
                <div key={tpl.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-3.5">
                  <TemplateWireframeSvg template={tpl} theme={theme} />
                  <div className="mt-3 text-sm font-bold text-slate-900">{meta.displayName}</div>
                  <p className="mt-1 flex-1 text-xs text-slate-500">{meta.description}</p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startNewWithTemplate(tpl.id)}
                      className="flex-1 rounded-lg bg-blue-700 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      {tr('gallery.newWithTpl')}
                    </button>
                    <button
                      type="button"
                      title={tr('gallery.exportTpl')}
                      onClick={async () => {
                        const bytes = await exportTemplatePackageZip(tpl);
                        triggerBrowserDownload(`${tpl.name}.biblocks-tpl.zip`, bytes, 'application/zip');
                      }}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={tr('gallery.deleteTpl')}
                      onClick={() => deleteUserTemplate(tpl.id)}
                      className="rounded-lg border border-slate-200 p-1.5 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
