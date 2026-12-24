import { getLocalizedTemplateMeta } from '../../engine/templates';
import { useI18n } from '../../i18n';
import type { TemplateManifest, ThemeDefinition } from '../../types/blueprint';

interface Props {
  template: TemplateManifest;
  theme: ThemeDefinition;
  className?: string;
}

export function TemplateWireframeSvg({ template, theme, className = '' }: Props) {
  const { locale, tr } = useI18n();
  const meta = getLocalizedTemplateMeta(template, locale);
  const w = template.canvas.width || 1600;
  const h = template.canvas.height || 900;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`w-full rounded-lg border border-slate-200 ${className}`}
      style={{ backgroundColor: theme.background }}
      aria-label={tr('gallery.wireframeAria', { name: meta.displayName })}
    >
      {Object.values(template.slots).map((s) => {
        let fill = theme.surface;
        let stroke = theme.border;
        if (s.visualType === 'textbox') {
          fill = '#FFFFFF';
          stroke = 'transparent';
        } else if (s.visualType === 'card' || s.visualType === 'cardVisual') {
          fill = theme.surface;
          stroke = theme.primary;
        } else if (s.visualType === 'slicer') {
          fill = s.style === 'horizontal_tile' ? theme.primary : '#E2E8F0';
          stroke = 'transparent';
        } else if (s.visualType === 'actionButton') {
          fill = theme.primary;
          stroke = 'transparent';
        } else if (s.visualType === 'htmlContent443BE3AD55E043BF878BED274D3A6865') {
          fill = '#EEF2FF';
          stroke = theme.accent;
        }
        return (
          <g key={s.slot}>
            <rect
              x={s.x}
              y={s.y}
              width={s.width}
              height={s.height}
              rx={16}
              fill={fill}
              stroke={stroke}
              strokeWidth={s.visualType === 'card' ? 8 : 6}
              opacity={s.visualType === 'slicer' && s.style === 'horizontal_tile' ? 0.25 : 1}
            />
            {s.visualType === 'lineChart' && (
              <polyline
                points={`${s.x + 48},${s.y + s.height - 48} ${s.x + s.width * 0.28},${s.y + s.height * 0.55} ${s.x + s.width * 0.52},${s.y + s.height * 0.65} ${s.x + s.width * 0.76},${s.y + s.height * 0.32} ${s.x + s.width - 48},${s.y + s.height * 0.24}`}
                fill="none"
                stroke={theme.primary}
                strokeWidth={14}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {(s.visualType === 'clusteredBarChart' || s.visualType === 'clusteredColumnChart') && (
              <>
                {[0.2, 0.38, 0.56, 0.74].map((p, i) => {
                  const bh = s.height * [0.35, 0.58, 0.45, 0.68][i];
                  return (
                    <rect
                      key={p}
                      x={s.x + s.width * p - 24}
                      y={s.y + s.height - 32 - bh}
                      width={52}
                      height={bh}
                      rx={8}
                      fill={theme.dataColors[i % theme.dataColors.length]}
                      opacity={0.85}
                    />
                  );
                })}
              </>
            )}
            {(s.visualType === 'tableEx' || s.visualType === 'pivotTable') && (
              <>
                {[0.24, 0.46, 0.68].map((p) => (
                  <line
                    key={p}
                    x1={s.x + 32}
                    x2={s.x + s.width - 32}
                    y1={s.y + s.height * p}
                    y2={s.y + s.height * p}
                    stroke="#CBD5E1"
                    strokeWidth={8}
                  />
                ))}
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}
