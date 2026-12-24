import { useEffect, useState } from 'react';
import { GitCompareArrows, Loader2, Minus, Plus } from 'lucide-react';
import { diffDissectReports } from '../../engine/legacyRebuilder';
import { useI18n } from '../../i18n';
import { loadDissection } from '../../services/workspaceStorage';
import { useStudioStore } from '../../store/useStudioStore';
import type { DissectDiffResult } from '../../types/workspace';

function formatDelta(val: number): string {
  if (val > 0) return `+${val}`;
  return String(val);
}

function deltaTone(val: number): string {
  if (val > 0) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (val < 0) return 'text-rose-700 bg-rose-50 border-rose-200';
  return 'text-slate-600 bg-slate-50 border-slate-200';
}

export function DissectDiffView() {
  const { dissections, compareDissectionIds, setCompareDissectionIds } = useStudioStore();
  const { tr } = useI18n();

  const [baseId, setBaseId] = useState<string>(
    compareDissectionIds?.[0] ?? dissections[1]?.id ?? dissections[0]?.id ?? '',
  );
  const [targetId, setTargetId] = useState<string>(
    compareDissectionIds?.[1] ?? dissections[0]?.id ?? '',
  );
  const [loading, setLoading] = useState(false);
  const [diff, setDiff] = useState<DissectDiffResult | null>(null);

  useEffect(() => {
    if (compareDissectionIds) {
      setBaseId(compareDissectionIds[0]);
      setTargetId(compareDissectionIds[1]);
    } else if (dissections.length >= 2 && (!baseId || !targetId)) {
      setBaseId(dissections[1].id);
      setTargetId(dissections[0].id);
    }
  }, [compareDissectionIds, dissections, baseId, targetId]);

  useEffect(() => {
    if (!baseId || !targetId) {
      setDiff(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void Promise.all([loadDissection(baseId), loadDissection(targetId)])
      .then(([baseRec, targetRec]) => {
        if (cancelled) return;
        if (baseRec && targetRec) {
          setDiff(diffDissectReports(baseRec.report, targetRec.report));
        } else {
          setDiff(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [baseId, targetId]);

  if (dissections.length < 2) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-8 py-12 text-center">
        <GitCompareArrows className="h-9 w-9 text-indigo-500" />
        <h3 className="mt-3 text-sm font-bold text-slate-900">{tr('diff.emptyTitle')}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{tr('diff.emptyDesc')}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Selector Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <GitCompareArrows className="h-4 w-4 text-indigo-600" />
            {tr('diff.title')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{tr('diff.subtitle')}</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              {tr('diff.baseLabel')}
            </label>
            <select
              value={baseId}
              onChange={(e) => {
                const next = e.target.value;
                setBaseId(next);
                if (next && targetId) setCompareDissectionIds([next, targetId]);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-500"
            >
              {dissections.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.sourceName} ({d.sourceFormat.toUpperCase()}) · {d.measureCount} DAX
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              {tr('diff.targetLabel')}
            </label>
            <select
              value={targetId}
              onChange={(e) => {
                const next = e.target.value;
                setTargetId(next);
                if (baseId && next) setCompareDissectionIds([baseId, next]);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-500"
            >
              {dissections.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.sourceName} ({d.sourceFormat.toUpperCase()}) · {d.measureCount} DAX
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          {tr('diff.loading')}
        </div>
      )}

      {!loading && !diff && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          {tr('diff.selectDistinct')}
        </div>
      )}

      {!loading && diff && (
        <>
          {/* KPI Delta Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              [tr('diff.deltaPages'), diff.pageDelta],
              [tr('diff.deltaVisuals'), diff.visualDelta],
              [tr('diff.deltaTables'), diff.tableDelta],
              [tr('diff.deltaRels'), diff.relationshipDelta],
              [tr('diff.deltaMeasures'), diff.measureDelta],
            ].map(([label, delta]) => (
              <div
                key={String(label)}
                className={`rounded-xl border p-3.5 ${deltaTone(Number(delta))}`}
              >
                <div className="text-[11px] font-medium opacity-80">{label}</div>
                <div className="mt-1 text-xl font-bold">{formatDelta(Number(delta))}</div>
              </div>
            ))}
          </div>

          {/* DAX Measure Diffs */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            {diff.measuresAdded.length === 0 &&
            diff.measuresRemoved.length === 0 &&
            diff.measuresChanged.length === 0 ? (
              <div className="text-xs text-slate-500">{tr('diff.noMeasureDiffs')}</div>
            ) : (
              <>
                {diff.measuresAdded.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-emerald-700">
                      {tr('diff.measuresAdded', { count: diff.measuresAdded.length })}
                    </h3>
                    {diff.measuresAdded.map((m) => (
                      <div
                        key={m.key}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                          <Plus className="h-3.5 w-3.5 text-emerald-600" />
                          {m.table}[{m.name}]
                        </div>
                        {m.targetExpression && (
                          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-200">
                            {m.targetExpression}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {diff.measuresRemoved.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-rose-700">
                      {tr('diff.measuresRemoved', { count: diff.measuresRemoved.length })}
                    </h3>
                    {diff.measuresRemoved.map((m) => (
                      <div
                        key={m.key}
                        className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 text-xs"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-rose-900">
                          <Minus className="h-3.5 w-3.5 text-rose-600" />
                          {m.table}[{m.name}]
                        </div>
                        {m.baseExpression && (
                          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-rose-200">
                            {m.baseExpression}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {diff.measuresChanged.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-indigo-700">
                      {tr('diff.measuresChanged', { count: diff.measuresChanged.length })}
                    </h3>
                    {diff.measuresChanged.map((m) => (
                      <div
                        key={m.key}
                        className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-3.5 text-xs"
                      >
                        <div className="mb-2 font-bold text-slate-900">
                          {m.table}[{m.name}]
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                          <div>
                            <div className="mb-1 text-[10px] font-semibold text-rose-700">
                              {tr('diff.beforeExpr')}
                            </div>
                            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-rose-200">
                              {m.baseExpression}
                            </pre>
                          </div>
                          <div>
                            <div className="mb-1 text-[10px] font-semibold text-emerald-700">
                              {tr('diff.afterExpr')}
                            </div>
                            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-200">
                              {m.targetExpression}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Schema & Layout Changes */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-xs font-bold text-slate-800">{tr('diff.schemaChanges')}</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {(
                [
                  [tr('diff.tablesDiff'), diff.tablesAdded, diff.tablesRemoved],
                  [tr('diff.relsDiff'), diff.relationshipsAdded, diff.relationshipsRemoved],
                  [tr('diff.pagesDiff'), diff.pagesAdded, diff.pagesRemoved],
                ] as Array<[string, string[], string[]]>
              ).map(([heading, added, removed]) => (
                <div key={heading} className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                  <div className="mb-2 text-xs font-semibold text-slate-700">{heading}</div>
                  {added.length === 0 && removed.length === 0 ? (
                    <div className="text-[11px] text-slate-400">{tr('diff.noChanges')}</div>
                  ) : (
                    <div className="space-y-1 text-[11px]">
                      {added.map((item) => (
                        <div
                          key={`+${item}`}
                          className="truncate rounded bg-emerald-50 px-2 py-1 font-mono text-emerald-800"
                        >
                          + {item}
                        </div>
                      ))}
                      {removed.map((item) => (
                        <div
                          key={`-${item}`}
                          className="truncate rounded bg-rose-50 px-2 py-1 font-mono text-rose-800"
                        >
                          - {item}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
