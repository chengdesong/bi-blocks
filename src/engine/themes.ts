import type { AppLocale, ThemeDefinition } from '../types/blueprint';

/**
 * 6 original, de-branded commercial Power BI themes designed for WCAG AA readability.
 */
export const BUILTIN_THEMES: ThemeDefinition[] = [
  {
    id: 'ocean_slate',
    name: '商务深蓝',
    nameEn: 'Ocean Slate',
    subtitle: '稳健大气 · 默认推荐',
    subtitleEn: 'Executive classic · Default pick',
    primary: '#1E40AF',
    secondary: '#0F766E',
    accent: '#2563EB',
    positive: '#059669',
    negative: '#DC2626',
    warning: '#D97706',
    background: '#F4F6FA',
    surface: '#FFFFFF',
    border: '#E2E8F0',
    textPrimary: '#0F172A',
    textMuted: '#64748B',
    dataColors: ['#1E40AF', '#0F766E', '#3B82F6', '#6366F1', '#0EA5E9', '#64748B', '#F59E0B', '#DC2626'],
  },
  {
    id: 'emerald_ledger',
    name: '财报墨绿',
    nameEn: 'Emerald Ledger',
    subtitle: '财务审计 · 清朗克制',
    subtitleEn: 'Finance & audit · Crisp balance',
    primary: '#065F46',
    secondary: '#0E7490',
    accent: '#10B981',
    positive: '#047857',
    negative: '#B91C1C',
    warning: '#B45309',
    background: '#F3F7F5',
    surface: '#FFFFFF',
    border: '#D1E0D9',
    textPrimary: '#10241D',
    textMuted: '#526B62',
    dataColors: ['#065F46', '#0E7490', '#10B981', '#14B8A6', '#84CC16', '#475569', '#D97706', '#B91C1C'],
  },
  {
    id: 'tech_indigo',
    name: '极简靛青',
    nameEn: 'Tech Indigo',
    subtitle: '互联网与 SaaS 经营',
    subtitleEn: 'SaaS & modern product metrics',
    primary: '#4338CA',
    secondary: '#7C3AED',
    accent: '#0EA5E9',
    positive: '#059669',
    negative: '#E11D48',
    warning: '#D97706',
    background: '#F5F6FC',
    surface: '#FFFFFF',
    border: '#E0E3F0',
    textPrimary: '#1E1B4B',
    textMuted: '#64748B',
    dataColors: ['#4338CA', '#7C3AED', '#0EA5E9', '#2563EB', '#EC4899', '#6366F1', '#F59E0B', '#64748B'],
  },
  {
    id: 'warm_amber',
    name: '暖金经典',
    nameEn: 'Warm Amber',
    subtitle: '消费零售 · 汇报质感',
    subtitleEn: 'Retail & consumer boardrooms',
    primary: '#9A3412',
    secondary: '#B45309',
    accent: '#EA580C',
    positive: '#15803D',
    negative: '#B91C1C',
    warning: '#CA8A04',
    background: '#FAF7F2',
    surface: '#FFFFFF',
    border: '#E7DDD0',
    textPrimary: '#292017',
    textMuted: '#786858',
    dataColors: ['#9A3412', '#D97706', '#0F766E', '#CA8A04', '#B45309', '#57534E', '#0284C7', '#B91C1C'],
  },
  {
    id: 'crimson_ink',
    name: '雅致绯红',
    nameEn: 'Crimson Ink',
    subtitle: '经营月报 · 醒目对比',
    subtitleEn: 'Monthly reviews · Sharp contrast',
    primary: '#9F1239',
    secondary: '#334155',
    accent: '#E11D48',
    positive: '#0F766E',
    negative: '#BE123C',
    warning: '#D97706',
    background: '#F8F5F6',
    surface: '#FFFFFF',
    border: '#E6DCE0',
    textPrimary: '#1F1620',
    textMuted: '#6B5E68',
    dataColors: ['#9F1239', '#334155', '#E11D48', '#64748B', '#0F766E', '#F59E0B', '#6366F1', '#94A3B8'],
  },
  {
    id: 'morandi_mist',
    name: '莫兰迪蓝灰',
    nameEn: 'Morandi Mist',
    subtitle: '柔和耐看 · 大屏展示',
    subtitleEn: 'Soft muted tones · Wallboards',
    primary: '#3B5978',
    secondary: '#6B8A8E',
    accent: '#5B7C99',
    positive: '#3D7A6E',
    negative: '#A84A4A',
    warning: '#B5893D',
    background: '#F2F4F7',
    surface: '#FFFFFF',
    border: '#DCE2E8',
    textPrimary: '#23313F',
    textMuted: '#637384',
    dataColors: ['#3B5978', '#6B8A8E', '#8FA3B5', '#A87C63', '#5E7C6A', '#7A728F', '#B5893D', '#A84A4A'],
  },
];

export function getThemeById(id: string | undefined): ThemeDefinition {
  return BUILTIN_THEMES.find((t) => t.id === id) ?? BUILTIN_THEMES[0];
}

export function getLocalizedThemeMeta(theme: ThemeDefinition, locale: AppLocale): { name: string; subtitle: string } {
  if (locale === 'en') {
    return { name: theme.nameEn ?? theme.name, subtitle: theme.subtitleEn ?? theme.subtitle };
  }
  return { name: theme.name, subtitle: theme.subtitle };
}

export function buildPowerBiThemeFileName(theme: ThemeDefinition): string {
  return `BIBlocks_${theme.id}.json`;
}

/**
 * Generates a valid Power BI custom theme JSON file whose internal `name` matches
 * the registered filename (including `.json`) as required by PBIR validation.
 */
export function buildPowerBiThemeJson(theme: ThemeDefinition): Record<string, unknown> {
  const fileName = buildPowerBiThemeFileName(theme);
  return {
    name: fileName,
    dataColors: theme.dataColors,
    background: theme.surface,
    foreground: theme.textPrimary,
    tableAccent: theme.primary,
    good: theme.positive,
    bad: theme.negative,
    neutral: theme.warning,
    maximum: theme.primary,
    center: theme.background,
    minimum: theme.negative,
    textClasses: {
      callout: {
        fontSize: 22,
        fontFace: 'Microsoft YaHei',
        color: theme.textPrimary,
      },
      title: {
        fontSize: 12,
        fontFace: 'Microsoft YaHei',
        color: theme.textPrimary,
      },
      header: {
        fontSize: 10,
        fontFace: 'Microsoft YaHei',
        color: theme.textPrimary,
      },
      label: {
        fontSize: 9.5,
        fontFace: 'Microsoft YaHei',
        color: theme.textMuted,
      },
    },
    visualStyles: {
      '*': {
        '*': {
          background: [{ show: true, color: { solid: { color: theme.surface } }, transparency: 0 }],
          border: [{ show: true, color: { solid: { color: theme.border } }, radius: 8 }],
          visualHeader: [{ show: true }],
          title: [{ fontFamily: 'Microsoft YaHei', fontSize: 11, bold: true, fontColor: { solid: { color: theme.textPrimary } } }],
        },
      },
      page: {
        '*': {
          background: [{ color: { solid: { color: theme.background } }, transparency: 0 }],
        },
      },
    },
  };
}
