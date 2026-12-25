import { useState } from 'react';
import {
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  FileSearch,
  FolderKanban,
  GitCompareArrows,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { getDemoMeta } from '../../engine/demoData';
import { BUILTIN_TEMPLATES } from '../../engine/templates';
import { useI18n, type I18nKey } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';

function formatRelativeTime(
  iso: string,
  tr: (key: I18nKey, vars?: Record<string, string | number>) => string,
): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return tr('sidebar.timeJustNow');
  if (diffMin < 60) return tr('sidebar.timeMinsAgo', { n: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return tr('sidebar.timeHoursAgo', { n: diffHr });
  const diffDay = Math.floor(diffHr / 24);
  return tr('sidebar.timeDaysAgo', { n: diffDay });
}

export function WorkspaceSidebar() {
  const {
    activeView,
    setActiveView,
    projects,
    activeProjectId,
    createNewProject,
    selectProject,
    duplicateProject,
    renameProject,
    deleteProject,
    loadDemoProject,
    saveActiveProjectNow,
    dissections,
    activeDissectionId,
    selectDissection,
    deleteDissection,
    setCompareDissectionIds,
    cleaningPlan,
    cleanedTables,
    dbConnections,
    setDbModalOpen,
    deleteDbConnectionProfile,
    userTemplates,
    showToast,
  } = useStudioStore();
  const { locale, tr } = useI18n();

  const [openSections, setOpenSections] = useState({
    projects: true,
    dissections: true,
    connections: true,
  });
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dissectSearch, setDissectSearch] = useState('');
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleNewProject = async () => {
    await createNewProject();
    const createdName = useStudioStore.getState().projectName;
    showToast(tr('sidebar.projectCreated', { name: createdName }));
  };

  const handleLoadDemo = async () => {
    const demoName = getDemoMeta(locale).projectName;
    await createNewProject(demoName);
    loadDemoProject();
    await saveActiveProjectNow();
  };

  const handleCommitRename = async (id: string) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed) return;
    await renameProject(id, trimmed);
  };

  const handleToggleCompare = (id: string) => {
    setSelectedCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleOpenDiff = () => {
    if (selectedCompareIds.length !== 2) return;
    setCompareDissectionIds([selectedCompareIds[0], selectedCompareIds[1]]);
    setActiveView('dissection');
  };

  const filteredDissections = dissections.filter((d) => {
    const q = dissectSearch.trim().toLowerCase();
    if (!q) return true;
    return d.sourceName.toLowerCase().includes(q) || d.sourceFormat.toLowerCase().includes(q);
  });

  const activeTables = cleaningPlan?.tables ?? [];
  const totalTemplatesCount = BUILTIN_TEMPLATES.length + userTemplates.length;

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-[#F8FAFC] select-none">
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-2.5">
        {/* Section 1: Projects */}
        <section>
          <div className="flex items-center justify-between px-1.5 py-1">
            <button
              type="button"
              onClick={() => toggleSection('projects')}
              className="flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase hover:text-slate-800"
            >
              {openSections.projects ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <FolderKanban className="h-3.5 w-3.5 text-blue-700" />
              {tr('sidebar.projects')}
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleNewProject()}
                className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
              >
                <Plus className="h-3 w-3" />
                {tr('sidebar.newProject')}
              </button>
              <button
                type="button"
                onClick={() => void handleLoadDemo()}
                className="flex items-center gap-0.5 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Sparkles className="h-2.5 w-2.5" />
                {tr('sidebar.demo')}
              </button>
            </div>
          </div>

          {openSections.projects && (
            <div className="mt-1 space-y-1">
              {projects.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-white/60 px-2.5 py-3 text-[11px] leading-relaxed text-slate-400">
                  {tr('sidebar.projectsEmpty')}
                </div>
              ) : (
                projects.map((p) => {
                  const isActive = activeView === 'project' && activeProjectId === p.id;
                  const isRenaming = renamingId === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (!isRenaming) void selectProject(p.id);
                      }}
                      className={`group relative cursor-pointer rounded-lg border px-2.5 py-2 transition ${
                        isActive
                          ? 'border-blue-200 border-l-2 border-l-blue-700 bg-white shadow-2xs'
                          : 'border-transparent bg-transparent hover:border-slate-200 hover:bg-white'
                      }`}
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleCommitRename(p.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className="min-w-0 flex-1 rounded border border-blue-400 bg-white px-1.5 py-0.5 text-xs text-slate-800 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleCommitRename(p.id)}
                            className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`truncate text-xs font-semibold ${
                                isActive ? 'text-blue-800' : 'text-slate-700'
                              }`}
                            >
                              {p.name}
                            </span>
                            <div
                              className="hidden shrink-0 items-center gap-0.5 group-hover:flex"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                title={tr('sidebar.rename')}
                                onClick={() => {
                                  setRenamingId(p.id);
                                  setRenameDraft(p.name);
                                }}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title={tr('sidebar.duplicate')}
                                onClick={() => {
                                  void duplicateProject(p.id).then(() =>
                                    showToast(tr('sidebar.projectDuplicated')),
                                  );
                                }}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title={tr('sidebar.delete')}
                                onClick={() => {
                                  void deleteProject(p.id).then(() =>
                                    showToast(tr('sidebar.projectDeleted')),
                                  );
                                }}
                                className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                            <span>
                              {tr('sidebar.projectMeta', {
                                pages: p.pageCount,
                                tables: p.tableCount,
                              })}
                            </span>
                            <span>{formatRelativeTime(p.updatedAt, tr)}</span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>

        <div className="my-2 h-px bg-slate-200/80" />

        {/* Section 2: Dissection Archive */}
        <section>
          <div className="flex items-center justify-between px-1.5 py-1">
            <button
              type="button"
              onClick={() => toggleSection('dissections')}
              className="flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase hover:text-slate-800"
            >
              {openSections.dissections ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <FileSearch className="h-3.5 w-3.5 text-indigo-600" />
              {tr('sidebar.dissections')}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('dissection')}
              className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            >
              <Plus className="h-3 w-3" />
              {tr('sidebar.addDissect')}
            </button>
          </div>

          {openSections.dissections && (
            <div className="mt-1 space-y-1.5">
              {dissections.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={dissectSearch}
                    onChange={(e) => setDissectSearch(e.target.value)}
                    placeholder={tr('sidebar.searchDissections')}
                    className="w-full rounded-lg border border-slate-200 bg-white py-1 pr-2 pl-6.5 text-[11px] text-slate-700 outline-none focus:border-blue-400"
                  />
                </div>
              )}

              {selectedCompareIds.length > 0 && (
                <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[10px]">
                  <span className="font-semibold text-indigo-700">
                    {tr('sidebar.compareSelected', { count: selectedCompareIds.length })}
                  </span>
                  <div className="flex items-center gap-1">
                    {selectedCompareIds.length === 2 && (
                      <button
                        type="button"
                        onClick={handleOpenDiff}
                        className="flex items-center gap-0.5 rounded bg-indigo-600 px-2 py-0.5 font-semibold text-white hover:bg-indigo-700"
                      >
                        <GitCompareArrows className="h-3 w-3" />
                        {tr('sidebar.openDiff')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedCompareIds([])}
                      className="rounded px-1 py-0.5 text-slate-500 hover:bg-white hover:text-slate-700"
                    >
                      {tr('sidebar.clearCompare')}
                    </button>
                  </div>
                </div>
              )}

              {filteredDissections.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-white/60 px-2.5 py-3 text-[11px] leading-relaxed text-slate-400">
                  {tr('sidebar.dissectionsEmpty')}
                </div>
              ) : (
                filteredDissections.map((d) => {
                  const isActive = activeView === 'dissection' && activeDissectionId === d.id;
                  const isChecked = selectedCompareIds.includes(d.id);
                  return (
                    <div
                      key={d.id}
                      onClick={() => void selectDissection(d.id)}
                      className={`group cursor-pointer rounded-lg border px-2.5 py-2 transition ${
                        isActive
                          ? 'border-indigo-200 border-l-2 border-l-indigo-600 bg-white shadow-2xs'
                          : 'border-transparent hover:border-slate-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            title={tr('sidebar.compareToggle')}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => handleToggleCompare(d.id)}
                            className="h-3 w-3 shrink-0 rounded border-slate-300 text-indigo-600"
                          />
                          <span className="truncate text-xs font-semibold text-slate-700">
                            {d.sourceName}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              d.sourceFormat === 'pbip'
                                ? 'bg-emerald-50 text-emerald-700'
                                : d.sourceFormat === 'pbit'
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {d.sourceFormat}
                          </span>
                          <button
                            type="button"
                            title={tr('sidebar.delete')}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCompareIds((prev) => prev.filter((x) => x !== d.id));
                              void deleteDissection(d.id).then(() =>
                                showToast(tr('sidebar.dissectionDeleted')),
                              );
                            }}
                            className="hidden rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 group-hover:block"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1 flex items-center justify-between pl-4.5 text-[10px] text-slate-400">
                        <span>
                          {tr('sidebar.dissectMeta', {
                            measures: d.measureCount,
                            pages: d.pageCount,
                          })}
                        </span>
                        <span>{formatRelativeTime(d.archivedAt, tr)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>

        <div className="my-2 h-px bg-slate-200/80" />

        {/* Section 3: Data Connections */}
        <section>
          <div className="flex items-center justify-between px-1.5 py-1">
            <button
              type="button"
              onClick={() => toggleSection('connections')}
              className="flex items-center gap-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase hover:text-slate-800"
            >
              {openSections.connections ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <Database className="h-3.5 w-3.5 text-emerald-600" />
              {tr('sidebar.connections')}
            </button>
            <button
              type="button"
              onClick={() => setDbModalOpen(true, null)}
              className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
            >
              <Plus className="h-3 w-3" />
              {tr('sidebar.connectDb')}
            </button>
          </div>

          {openSections.connections && (
            <div className="mt-1 space-y-1.5 px-1">
              {dbConnections.length > 0 && (
                <div className="space-y-1">
                  {dbConnections.map((conn) => (
                    <div
                      key={conn.id}
                      onClick={() => setDbModalOpen(true, conn.id)}
                      className="group flex cursor-pointer items-center justify-between rounded-md border border-emerald-200/70 bg-emerald-50/40 px-2 py-1 text-[11px] hover:bg-emerald-50"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Database className="h-3 w-3 shrink-0 text-emerald-600" />
                        <span className="truncate font-medium text-slate-700">{conn.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="rounded bg-white px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-700">
                          {conn.driver === 'sqlserver' ? 'MSSQL' : conn.driver}
                        </span>
                        <button
                          type="button"
                          title={tr('sidebar.delete')}
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteDbConnectionProfile(conn.id).then(() =>
                              showToast(tr('db.profileDeleted')),
                            );
                          }}
                          className="hidden rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 group-hover:block"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTables.length === 0 ? (
                <div className="text-[11px] text-slate-400">{tr('sidebar.connectionsEmpty')}</div>
              ) : (
                <div className="space-y-1">
                  {activeTables.map((tbl) => {
                    const cleaned = cleanedTables[tbl.id];
                    const kind = tbl.sourceMeta?.kind ?? 'file';
                    const badgeLabel = kind === 'database' ? 'DB' : kind === 'folder_merge' ? 'DIR' : 'XLS';
                    return (
                      <div
                        key={tbl.id}
                        className="flex items-center justify-between gap-1 rounded-md border border-slate-200/80 bg-white px-2 py-1 text-[11px]"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Table2 className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-700">{tbl.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <span
                            className={`rounded px-1 py-0.5 text-[8px] font-bold ${
                              kind === 'database'
                                ? 'bg-emerald-50 text-emerald-700'
                                : kind === 'folder_merge'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {badgeLabel}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {tr('sidebar.tableRows', {
                              rows: cleaned?.cleanedRowCount ?? tbl.rowCount,
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Section 4: Templates Gallery Footer Button */}
      <div className="shrink-0 border-t border-slate-200 p-2">
        <button
          type="button"
          onClick={() => setActiveView('templates')}
          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition ${
            activeView === 'templates'
              ? 'border-blue-200 bg-blue-50 text-blue-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span className="flex items-center gap-2">
            <Blocks className="h-3.5 w-3.5 text-blue-700" />
            {tr('sidebar.templates')}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            {tr('sidebar.templatesCount', { count: totalTemplatesCount })}
          </span>
        </button>
      </div>
    </aside>
  );
}
