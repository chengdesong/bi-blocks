import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Table2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';

export function DirtyAuditStep() {
  const {
    cleaningPlan,
    cleanedTables,
    activeTableId,
    setActiveTableId,
    toggleIssueEnabled,
  } = useStudioStore();
  const { tr } = useI18n();

  if (!cleaningPlan || cleaningPlan.tables.length === 0) {
    return <div className="p-8 text-center text-sm text-slate-500">{tr('audit.empty')}</div>;
  }

  const activeTable = cleaningPlan.tables.find((t) => t.id === activeTableId) ?? cleaningPlan.tables[0];
  const cleaned = cleanedTables[activeTable.id];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {cleaningPlan.tables.map((t) => {
            const active = t.id === activeTable.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTableId(t.id)}
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>{t.sheetName}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                  {tr('audit.issueCount', { count: t.issues.length })}
                </span>
              </button>
            );
          })}
        </div>
        <div className="text-xs text-slate-500">
          {tr('audit.encoding')} <strong className="text-slate-700">{activeTable.encoding}</strong> · {tr('audit.cleanedRows')}{' '}
          <strong className="text-blue-700">{cleaned?.cleanedRowCount ?? 0}</strong> {tr('audit.rowsUnit')}
          {cleaned && cleaned.removedSubtotalCount > 0 ? tr('audit.removedSubtotals', { count: cleaned.removedSubtotalCount }) : ''}
          {cleaned && cleaned.deduplicatedCount > 0 ? tr('audit.dedupedRows', { count: cleaned.deduplicatedCount }) : ''}
        </div>
      </div>

      {/* 7-class diagnostic cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {activeTable.issues.length === 0 && (
          <div className="col-span-full flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {tr('audit.allClean')}
          </div>
        )}
        {activeTable.issues.map((issue) => {
          const isCrit = issue.severity === 'critical';
          const isWarn = issue.severity === 'warning';
          const badgeCls = isCrit
            ? 'bg-rose-50 text-rose-700 border-rose-200'
            : isWarn
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : 'bg-sky-50 text-sky-700 border-sky-200';
          const Icon = isCrit ? ShieldAlert : isWarn ? AlertTriangle : Info;
          const disabledFactDedup = issue.type === 'duplicate_keys' && activeTable.roleHint === 'fact';

          return (
            <label
              key={issue.id}
              className={`flex cursor-pointer flex-col gap-2 rounded-xl border bg-white p-3.5 transition ${
                issue.enabled ? 'border-blue-300 shadow-xs' : 'border-slate-200 opacity-75'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={issue.enabled}
                    disabled={disabledFactDedup}
                    onChange={() => toggleIssueEnabled(activeTable.id, issue.id)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                  />
                  <span className="text-xs font-semibold text-slate-900">{issue.title}</span>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${badgeCls}`}>
                  <Icon className="h-3 w-3" />
                  {isCrit ? tr('audit.sevCritical') : isWarn ? tr('audit.sevWarning') : tr('audit.sevInfo')}
                </span>
              </div>
              <p className="pl-6 text-[11px] leading-relaxed text-slate-600">{issue.description}</p>
              {issue.caution && (
                <p className="ml-6 rounded bg-amber-50 px-2 py-1 text-[10px] text-amber-700">{issue.caution}</p>
              )}
            </label>
          );
        })}
      </div>

      {/* Before / After Preview */}
      {cleaned && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-700">{tr('audit.beforeTitle')}</span>
              <span className="text-[11px] text-slate-400">{tr('audit.rawRows', { count: cleaned.originalRowCount })}</span>
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <tbody>
                  {cleaned.beforePreview.slice(0, 10).map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="bg-slate-50 px-2 py-1.5 font-mono text-[10px] text-slate-400">{rIdx + 1}</td>
                      {(row ?? []).map((cell, cIdx) => (
                        <td key={cIdx} className="max-w-[140px] truncate px-2.5 py-1.5 text-slate-600">
                          {String(cell ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
            <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-4 py-2.5">
              <span className="text-xs font-semibold text-emerald-900">{tr('audit.afterTitle')}</span>
              <span className="text-[11px] text-emerald-700">{tr('audit.validRows', { count: cleaned.cleanedRowCount })}</span>
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="sticky top-0 bg-emerald-50">
                  <tr>
                    {cleaned.columns.map((col) => (
                      <th key={col.name} className="whitespace-nowrap border-b border-emerald-100 px-2.5 py-1.5 font-semibold text-emerald-900">
                        {col.name}
                        <span className="ml-1 rounded bg-white/80 px-1 text-[9px] font-normal text-slate-500">
                          {col.dataType}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cleaned.afterPreview.slice(0, 10).map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-slate-100 hover:bg-slate-50">
                      {cleaned.columns.map((col) => (
                        <td key={col.name} className="max-w-[140px] truncate px-2.5 py-1.5 text-slate-700">
                          {row[col.name] === null || row[col.name] === undefined ? (
                            <span className="text-slate-300">null</span>
                          ) : (
                            String(row[col.name])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
