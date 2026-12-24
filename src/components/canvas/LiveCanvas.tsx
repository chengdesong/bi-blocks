import { useEffect, useRef, useState } from 'react';
import { Eye, FilterX } from 'lucide-react';
import { resolveTemplate } from '../../engine/templates';
import { getThemeById } from '../../engine/themes';
import { useI18n } from '../../i18n';
import { useStudioStore } from '../../store/useStudioStore';
import { VisualCardRenderer } from './VisualCardRenderer';

export function LiveCanvas() {
  const {
    blueprint,
    cleanedTables,
    userTemplates,
    selectedPageIndex,
    selectedSlotKey,
    setSelectedSlotKey,
    setRightPaneOpen,
    setRightDrawerMode,
    activeFilters,
    clearFilters,
  } = useStudioStore();
  const { tr } = useI18n();

  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.55);

  useEffect(() => {
    if (!wrapRef.current) return;
    const updateScale = () => {
      if (!wrapRef.current) return;
      const cw = wrapRef.current.clientWidth - 32;
      const ch = wrapRef.current.clientHeight - 48;
      const s = Math.min(cw / 1600, ch / 900, 1);
      setScale(Math.max(0.25, s));
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  if (!blueprint || !blueprint.pages[selectedPageIndex]) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        {tr('canvas.liveEmpty')}
      </div>
    );
  }

  const page = blueprint.pages[selectedPageIndex];
  const tpl = resolveTemplate(page.templateId, userTemplates);
  const tplPage = tpl.pages?.find((p) => p.pageKey === page.templatePageKey) ?? tpl.pages?.[0];
  const slotsDef = tplPage?.slots ?? tpl.slots;
  const theme = getThemeById(blueprint.themeId);
  const filterCount = Object.values(activeFilters).reduce((a, b) => a + b.length, 0);

  return (
    <div
      ref={wrapRef}
      onClick={() => setSelectedSlotKey(null)}
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-slate-200/70 p-4"
    >
      <div className="mb-2 flex w-full max-w-[1600px] items-center justify-between text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3 py-1 font-medium shadow-xs">
          <Eye className="h-3.5 w-3.5 text-blue-700" />
          {tr('canvas.previewBadge')}
        </span>
        {filterCount > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              clearFilters();
            }}
            className="inline-flex items-center gap-1 rounded-full bg-blue-700 px-3 py-1 font-medium text-white shadow-xs hover:bg-blue-800"
          >
            <FilterX className="h-3 w-3" />
            {tr('canvas.clearFilters', { count: filterCount })}
          </button>
        )}
      </div>

      <div
        className="relative shrink-0 overflow-hidden rounded-xl border border-slate-300 shadow-xl"
        style={{
          width: 1600 * scale,
          height: 900 * scale,
          backgroundColor: theme.background,
        }}
      >
        <div
          className="origin-top-left"
          style={{
            width: 1600,
            height: 900,
            transform: `scale(${scale})`,
          }}
        >
          {Object.entries(slotsDef).map(([slotKey, sdef]) => {
            const cfg = page.slots[slotKey];
            if (!cfg || !cfg.visible) return null;

            let width = sdef.width;
            if (
              slotKey === 'html_detail' &&
              sdef.expandWidth &&
              slotsDef.html_interactive &&
              !page.slots.html_interactive?.visible
            ) {
              width = sdef.expandWidth;
            }

            return (
              <div
                key={slotKey}
                style={{
                  position: 'absolute',
                  left: sdef.x,
                  top: sdef.y,
                  width,
                  height: sdef.height,
                }}
              >
                <VisualCardRenderer
                  slotDef={sdef}
                  slotCfg={cfg}
                  blueprint={blueprint}
                  cleanedTables={cleanedTables}
                  theme={theme}
                  filters={activeFilters}
                  selected={selectedSlotKey === slotKey}
                  onSelect={() => {
                    setSelectedSlotKey(slotKey);
                    setRightPaneOpen(true);
                    setRightDrawerMode('inspector');
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
