import { HTML_CONTENT_SECURE_GUID, type AppLocale, type TemplateManifest } from '../types/blueprint';

export const CANVAS_WIDTH = 1600;
export const CANVAS_HEIGHT = 900;

/**
 * 6 built-in commercial 1600x900 zero-overlap grid templates.
 * Invariants: outer margin 24px, inter-visual gap >= 16px, <= 12 visuals per page.
 */
export const BUILTIN_TEMPLATES: TemplateManifest[] = [
  {
    id: 'cover',
    name: 'cover',
    displayName: '封面首页',
    displayNameEn: 'Executive Cover',
    description: '报告标题横幅 + 4 张核心 KPI 概览卡 + 口径摘要说明 + 最多 4 个导航按钮',
    descriptionEn: 'Title banner + 4 hero KPI cards + methodology note + up to 4 navigation buttons',
    source: 'builtin',
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    defaultHidden: false,
    tags: ['封面', '纯原生离线', '导航'],
    tagsEn: ['Cover', 'Native Offline', 'Navigation'],
    slots: {
      title_banner: { slot: 'title_banner', visualType: 'textbox', x: 24, y: 24, width: 1552, height: 120, defaultTitle: '经营分析报告' },
      kpi_1: { slot: 'kpi_1', visualType: 'card', x: 24, y: 168, width: 376, height: 150, roleHint: 'kpi' },
      kpi_2: { slot: 'kpi_2', visualType: 'card', x: 416, y: 168, width: 376, height: 150, roleHint: 'kpi' },
      kpi_3: { slot: 'kpi_3', visualType: 'card', x: 808, y: 168, width: 376, height: 150, roleHint: 'kpi' },
      kpi_4: { slot: 'kpi_4', visualType: 'card', x: 1200, y: 168, width: 376, height: 150, roleHint: 'kpi' },
      summary_note: { slot: 'summary_note', visualType: 'textbox', x: 24, y: 342, width: 1552, height: 240, defaultTitle: '报告口径与阅读指南' },
      nav_1: { slot: 'nav_1', visualType: 'actionButton', x: 24, y: 606, width: 376, height: 68, action: 'PageNavigation', defaultTitle: '进入经营总览' },
      nav_2: { slot: 'nav_2', visualType: 'actionButton', x: 416, y: 606, width: 376, height: 68, action: 'PageNavigation', defaultTitle: '偏差诊断' },
      nav_3: { slot: 'nav_3', visualType: 'actionButton', x: 808, y: 606, width: 376, height: 68, action: 'PageNavigation', defaultTitle: '财务矩阵' },
      nav_4: { slot: 'nav_4', visualType: 'actionButton', x: 1200, y: 606, width: 376, height: 68, action: 'PageNavigation', defaultTitle: '多视角分析' },
    },
  },
  {
    id: 'executive_overview',
    name: 'executive_overview',
    displayName: '管理层经营总览',
    displayNameEn: 'Executive Overview',
    description: '顶栏标题与 ≤3 个下拉切片器 + 4 防折叠 KPI 卡 + 趋势折线图 + 维度条形图 + 汇总明细表',
    descriptionEn: 'Header + ≤3 dropdown slicers + 4 anti-collapse KPI cards + trend line + breakdown bar + summary table',
    source: 'builtin',
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    defaultHidden: false,
    tags: ['总览', '纯原生离线', '推荐首页'],
    tagsEn: ['Overview', 'Native Offline', 'Recommended'],
    slots: {
      header: { slot: 'header', visualType: 'textbox', x: 24, y: 24, width: 640, height: 76, defaultTitle: '管理层经营总览' },
      slicer_1: { slot: 'slicer_1', visualType: 'slicer', style: 'dropdown', x: 680, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_2: { slot: 'slicer_2', visualType: 'slicer', style: 'dropdown', x: 984, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_3: { slot: 'slicer_3', visualType: 'slicer', style: 'dropdown', x: 1288, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      kpi_1: { slot: 'kpi_1', visualType: 'card', x: 24, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      kpi_2: { slot: 'kpi_2', visualType: 'card', x: 416, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      kpi_3: { slot: 'kpi_3', visualType: 'card', x: 808, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      kpi_4: { slot: 'kpi_4', visualType: 'card', x: 1200, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      trend_chart: { slot: 'trend_chart', visualType: 'lineChart', x: 24, y: 244, width: 768, height: 312, roleHint: 'trend', defaultTitle: '月度经营趋势' },
      dim_chart: { slot: 'dim_chart', visualType: 'clusteredBarChart', x: 808, y: 244, width: 768, height: 312, roleHint: 'breakdown', defaultTitle: '维度结构对比' },
      summary_table: { slot: 'summary_table', visualType: 'tableEx', x: 24, y: 572, width: 1552, height: 304, roleHint: 'table', defaultTitle: '分维度经营汇总表' },
    },
  },
  {
    id: 'variance_diagnosis',
    name: 'variance_diagnosis',
    displayName: '预算 / 目标偏差诊断',
    displayNameEn: 'Budget & Variance Diagnosis',
    description: '顶栏切片器 + 4 偏差 KPI 卡 + 偏差柱状图 + 实际/目标双线趋势图 + 偏差透视矩阵',
    descriptionEn: 'Slicers + 4 variance KPI cards + variance column chart + actual vs. budget trend + attribution matrix',
    source: 'builtin',
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    defaultHidden: false,
    tags: ['偏差', '预算', '纯原生离线'],
    tagsEn: ['Variance', 'Budget', 'Native Offline'],
    slots: {
      header: { slot: 'header', visualType: 'textbox', x: 24, y: 24, width: 640, height: 76, defaultTitle: '预算与目标偏差诊断' },
      slicer_1: { slot: 'slicer_1', visualType: 'slicer', style: 'dropdown', x: 680, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_2: { slot: 'slicer_2', visualType: 'slicer', style: 'dropdown', x: 984, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_3: { slot: 'slicer_3', visualType: 'slicer', style: 'dropdown', x: 1288, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      kpi_1: { slot: 'kpi_1', visualType: 'card', x: 24, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      kpi_2: { slot: 'kpi_2', visualType: 'card', x: 416, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      kpi_3: { slot: 'kpi_3', visualType: 'card', x: 808, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      kpi_4: { slot: 'kpi_4', visualType: 'card', x: 1200, y: 116, width: 376, height: 112, roleHint: 'kpi' },
      variance_chart: { slot: 'variance_chart', visualType: 'clusteredColumnChart', x: 24, y: 244, width: 768, height: 304, roleHint: 'variance', defaultTitle: '分维度达成与偏差' },
      trend_dual_chart: { slot: 'trend_dual_chart', visualType: 'lineChart', x: 808, y: 244, width: 768, height: 304, roleHint: 'trend', defaultTitle: '实际与目标走势' },
      variance_matrix: { slot: 'variance_matrix', visualType: 'pivotTable', x: 24, y: 564, width: 1552, height: 312, roleHint: 'matrix', defaultTitle: '偏差归因透视矩阵' },
    },
  },
  {
    id: 'financial_matrix',
    name: 'financial_matrix',
    displayName: '财务报表矩阵',
    displayNameEn: 'Financial Statement Matrix',
    description: '顶栏切片器 + 4 核心利润摘要卡 + 全宽多维透视矩阵（pivotTable）',
    descriptionEn: 'Slicers + 4 margin summary KPI cards + full-width multidimensional pivotTable',
    source: 'builtin',
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    defaultHidden: false,
    tags: ['财报', '矩阵', '纯原生离线'],
    tagsEn: ['Finance', 'Matrix', 'Native Offline'],
    slots: {
      header: { slot: 'header', visualType: 'textbox', x: 24, y: 24, width: 640, height: 76, defaultTitle: '财务核心指标矩阵' },
      slicer_1: { slot: 'slicer_1', visualType: 'slicer', style: 'dropdown', x: 680, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_2: { slot: 'slicer_2', visualType: 'slicer', style: 'dropdown', x: 984, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_3: { slot: 'slicer_3', visualType: 'slicer', style: 'dropdown', x: 1288, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      kpi_1: { slot: 'kpi_1', visualType: 'card', x: 24, y: 116, width: 376, height: 104, roleHint: 'kpi' },
      kpi_2: { slot: 'kpi_2', visualType: 'card', x: 416, y: 116, width: 376, height: 104, roleHint: 'kpi' },
      kpi_3: { slot: 'kpi_3', visualType: 'card', x: 808, y: 116, width: 376, height: 104, roleHint: 'kpi' },
      kpi_4: { slot: 'kpi_4', visualType: 'card', x: 1200, y: 116, width: 376, height: 104, roleHint: 'kpi' },
      pnl_matrix: { slot: 'pnl_matrix', visualType: 'pivotTable', x: 24, y: 236, width: 1552, height: 640, roleHint: 'matrix', defaultTitle: '多维财务透视表' },
    },
  },
  {
    id: 'china_multiview',
    name: 'china_multiview',
    displayName: '单页多视角中国式分析',
    displayNameEn: 'Executive Multi-View (HTML Secure)',
    description: '顶栏切片器 + HTML 综合横幅 + 原生总表 + 横向磁贴视角切换器 + HTML 动态明细 + 自动附带隐藏导出页',
    descriptionEn: 'Slicers + certified HTML KPI banner + native summary table + horizontal tile view switcher + HTML detail + hidden export page',
    source: 'builtin',
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    defaultHidden: false,
    requiresOnlineVisualFirstLoad: true,
    autoAppendHiddenExport: true,
    tags: ['中国式报表', 'HTML增强', '首次需联网'],
    tagsEn: ['Multi-View', 'HTML Secure', 'Online First Load'],
    slots: {
      header: { slot: 'header', visualType: 'textbox', x: 24, y: 24, width: 640, height: 76, defaultTitle: '单页多视角经营分析' },
      slicer_1: { slot: 'slicer_1', visualType: 'slicer', style: 'dropdown', x: 680, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_2: { slot: 'slicer_2', visualType: 'slicer', style: 'dropdown', x: 984, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      slicer_3: { slot: 'slicer_3', visualType: 'slicer', style: 'dropdown', x: 1288, y: 24, width: 288, height: 76, roleHint: 'slicer' },
      html_banner: { slot: 'html_banner', visualType: HTML_CONTENT_SECURE_GUID, x: 24, y: 116, width: 1552, height: 96, roleHint: 'html_banner', defaultTitle: '核心指标复合横幅' },
      summary_table: { slot: 'summary_table', visualType: 'tableEx', x: 24, y: 228, width: 1552, height: 196, roleHint: 'table', defaultTitle: '核心经营汇总表' },
      view_switcher: { slot: 'view_switcher', visualType: 'slicer', style: 'horizontal_tile', x: 24, y: 440, width: 1552, height: 56, roleHint: 'view_switch' },
      html_detail: { slot: 'html_detail', visualType: HTML_CONTENT_SECURE_GUID, x: 24, y: 512, width: 1116, height: 364, expandWidth: 1552, roleHint: 'html_detail', defaultTitle: '动态多视角明细' },
      html_interactive: { slot: 'html_interactive', visualType: HTML_CONTENT_SECURE_GUID, x: 1156, y: 512, width: 420, height: 364, roleHint: 'html_side', defaultTitle: '重点偏差速览' },
    },
  },
  {
    id: 'detail_drillthrough',
    name: 'detail_drillthrough',
    displayName: '明细穿透 / 全量导出隐藏页',
    displayNameEn: 'Detail Drillthrough & Export',
    description: 'HiddenInViewMode 隐藏页 + 返回按钮 + 全宽原生 tableEx 明细表',
    descriptionEn: 'HiddenInViewMode page + back button + full-width native tableEx export grid',
    source: 'builtin',
    canvas: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    defaultHidden: true,
    tags: ['隐藏页', '导出', '纯原生离线'],
    tagsEn: ['Hidden', 'Export', 'Native Offline'],
    slots: {
      back_button: { slot: 'back_button', visualType: 'actionButton', action: 'Back', x: 24, y: 24, width: 136, height: 56, defaultTitle: '返回' },
      header: { slot: 'header', visualType: 'textbox', x: 176, y: 24, width: 1400, height: 56, defaultTitle: '全量数据导出明细' },
      detail_table: { slot: 'detail_table', visualType: 'tableEx', x: 24, y: 96, width: 1552, height: 780, roleHint: 'table', defaultTitle: '全量明细表' },
    },
  },
];

export function listAllTemplates(userTemplates: TemplateManifest[] = []): TemplateManifest[] {
  return [...BUILTIN_TEMPLATES, ...userTemplates];
}

export function getLocalizedTemplateMeta(
  tpl: TemplateManifest,
  locale: AppLocale,
): { displayName: string; description: string; tags: string[] } {
  if (locale === 'en') {
    return {
      displayName: tpl.displayNameEn ?? tpl.displayName,
      description: tpl.descriptionEn ?? tpl.description,
      tags: tpl.tagsEn ?? tpl.tags,
    };
  }
  return { displayName: tpl.displayName, description: tpl.description, tags: tpl.tags };
}

export function resolveTemplate(
  templateId: string,
  userTemplates: TemplateManifest[] = [],
): TemplateManifest {
  const all = listAllTemplates(userTemplates);
  const found = all.find((t) => t.id === templateId || t.name === templateId);
  if (!found) {
    throw new Error(`Template not found: ${templateId}`);
  }
  return found;
}
