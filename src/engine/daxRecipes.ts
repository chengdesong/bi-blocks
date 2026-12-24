import type { DaxRecipeGroupId, DaxRecipeName, MeasureSpec, ModelCulture, ThemeDefinition } from '../types/blueprint';
import { getThemeById } from './themes';

export interface DaxRecipeInfo {
  recipe: DaxRecipeName;
  group: DaxRecipeGroupId;
  groupLabel: string;
  groupLabelEn: string;
  label: string;
  labelEn: string;
  defaultFormat: string;
}

export const DAX_RECIPE_GROUPS: Array<{ id: DaxRecipeGroupId; label: string; labelEn: string; desc: string; descEn: string }> = [
  { id: 'base', label: '01 基础聚合与安全比率', labelEn: '01 Base Aggregations & Ratios', desc: '求和、均值、去重计数、DIVIDE 安全除法', descEn: 'SUM, AVERAGE, DISTINCTCOUNT, safe DIVIDE' },
  { id: 'time', label: '02 时间智能', labelEn: '02 Time Intelligence', desc: 'YTD、同比增减/率、环比增减/率', descEn: 'YTD, YoY delta/%, MoM delta/%' },
  { id: 'variance', label: '03 预算 / 目标偏差', labelEn: '03 Budget & Variance', desc: '锁定实际/预算情景、偏差额/率、达成率', descEn: 'Scenario-locked Actual/Budget, variance, attainment' },
  { id: 'financial', label: '04 财务专项', labelEn: '04 Financial Metrics', desc: '毛利率、百分点变化、期末余额、单位缩放', descEn: 'Gross profit/margin, pp delta, EOP balance, scaling' },
  { id: 'ranking', label: '05 排名与结构', labelEn: '05 Ranking & Structure', desc: '占比、帕累托累计占比、TopN 金额', descEn: 'Share of total, Pareto cumulative %, Top N' },
  { id: 'svg', label: '06 原生微图 SVG', labelEn: '06 Native SVG Microcharts', desc: '零插件趋势迷你图与偏差条形图', descEn: 'Zero-plugin sparklines & variance bars' },
  { id: 'html', label: '07 HTML 复合视觉', labelEn: '07 Certified HTML Visuals', desc: '认证版 HTML Content Secure 横幅/排行/偏差卡', descEn: 'Microsoft-certified HTML Content Secure cards & tables' },
];

export const DAX_RECIPE_CATALOG: DaxRecipeInfo[] = [
  { recipe: 'sum', group: 'base', groupLabel: '01_基础聚合', groupLabelEn: '01_Base_Aggregations', label: '求和汇总', labelEn: 'Sum', defaultFormat: '#,0;(#,0);0' },
  { recipe: 'avg', group: 'base', groupLabel: '01_基础聚合', groupLabelEn: '01_Base_Aggregations', label: '平均值', labelEn: 'Average', defaultFormat: '#,0.0' },
  { recipe: 'distinct_count', group: 'base', groupLabel: '01_基础聚合', groupLabelEn: '01_Base_Aggregations', label: '去重计数', labelEn: 'Distinct Count', defaultFormat: '#,0' },
  { recipe: 'ratio', group: 'base', groupLabel: '01_基础聚合', groupLabelEn: '01_Base_Aggregations', label: '安全比率', labelEn: 'Safe Ratio', defaultFormat: '0.0%' },
  { recipe: 'ytd', group: 'time', groupLabel: '02_时间智能', groupLabelEn: '02_Time_Intelligence', label: '年初至今累计', labelEn: 'Year-to-Date (YTD)', defaultFormat: '#,0;(#,0);0' },
  { recipe: 'yoy_delta', group: 'time', groupLabel: '02_时间智能', groupLabelEn: '02_Time_Intelligence', label: '同比增减额', labelEn: 'YoY Delta', defaultFormat: '+#,0;-#,0;0' },
  { recipe: 'yoy_pct', group: 'time', groupLabel: '02_时间智能', groupLabelEn: '02_Time_Intelligence', label: '同比增长率', labelEn: 'YoY Growth %', defaultFormat: '+0.0%;-0.0%;0.0%' },
  { recipe: 'mom_delta', group: 'time', groupLabel: '02_时间智能', groupLabelEn: '02_Time_Intelligence', label: '环比增减额', labelEn: 'MoM Delta', defaultFormat: '+#,0;-#,0;0' },
  { recipe: 'mom_pct', group: 'time', groupLabel: '02_时间智能', groupLabelEn: '02_Time_Intelligence', label: '环比增长率', labelEn: 'MoM Growth %', defaultFormat: '+0.0%;-0.0%;0.0%' },
  { recipe: 'actual_locked', group: 'variance', groupLabel: '03_预算偏差', groupLabelEn: '03_Budget_Variance', label: '锁定实际情景', labelEn: 'Actual (Locked)', defaultFormat: '#,0;(#,0);0' },
  { recipe: 'budget_locked', group: 'variance', groupLabel: '03_预算偏差', groupLabelEn: '03_Budget_Variance', label: '锁定预算情景', labelEn: 'Budget (Locked)', defaultFormat: '#,0;(#,0);0' },
  { recipe: 'variance_delta', group: 'variance', groupLabel: '03_预算偏差', groupLabelEn: '03_Budget_Variance', label: '预实偏差额', labelEn: 'Variance Delta', defaultFormat: '+#,0;-#,0;0' },
  { recipe: 'variance_pct', group: 'variance', groupLabel: '03_预算偏差', groupLabelEn: '03_Budget_Variance', label: '预实偏差率', labelEn: 'Variance %', defaultFormat: '+0.0%;-0.0%;0.0%' },
  { recipe: 'achievement_pct', group: 'variance', groupLabel: '03_预算偏差', groupLabelEn: '03_Budget_Variance', label: '目标达成率', labelEn: 'Attainment %', defaultFormat: '0.0%' },
  { recipe: 'gross_profit', group: 'financial', groupLabel: '04_财务专项', groupLabelEn: '04_Financial_Metrics', label: '毛利额', labelEn: 'Gross Profit', defaultFormat: '#,0;(#,0);0' },
  { recipe: 'gross_margin', group: 'financial', groupLabel: '04_财务专项', groupLabelEn: '04_Financial_Metrics', label: '毛利率', labelEn: 'Gross Margin %', defaultFormat: '0.0%' },
  { recipe: 'margin_pp_delta', group: 'financial', groupLabel: '04_财务专项', groupLabelEn: '04_Financial_Metrics', label: '毛利率百分点差', labelEn: 'Margin pp Delta', defaultFormat: '+0.0"pp";-0.0"pp";0.0"pp"' },
  { recipe: 'semi_additive_eop', group: 'financial', groupLabel: '04_财务专项', groupLabelEn: '04_Financial_Metrics', label: '期末余额', labelEn: 'End-of-Period Balance', defaultFormat: '#,0' },
  { recipe: 'unit_scaled', group: 'financial', groupLabel: '04_财务专项', groupLabelEn: '04_Financial_Metrics', label: '单位缩放', labelEn: 'Unit Scaled', defaultFormat: '#,0.0' },
  { recipe: 'share_of_total', group: 'ranking', groupLabel: '05_排名结构', groupLabelEn: '05_Ranking_Structure', label: '合计占比', labelEn: 'Share of Total', defaultFormat: '0.0%' },
  { recipe: 'pareto_cum_pct', group: 'ranking', groupLabel: '05_排名结构', groupLabelEn: '05_Ranking_Structure', label: '帕累托累计占比', labelEn: 'Pareto Cumulative %', defaultFormat: '0.0%' },
  { recipe: 'topn_amount', group: 'ranking', groupLabel: '05_排名结构', groupLabelEn: '05_Ranking_Structure', label: 'TopN 合计金额', labelEn: 'Top N Total', defaultFormat: '#,0' },
  { recipe: 'svg_sparkline', group: 'svg', groupLabel: '06_原生SVG', groupLabelEn: '06_Native_SVG', label: '趋势迷你折线图', labelEn: 'SVG Sparkline', defaultFormat: '@' },
  { recipe: 'svg_variance_bar', group: 'svg', groupLabel: '06_原生SVG', groupLabelEn: '06_Native_SVG', label: '偏差迷你条形图', labelEn: 'SVG Variance Bar', defaultFormat: '@' },
  { recipe: 'html_kpi_grid', group: 'html', groupLabel: '07_HTML复合', groupLabelEn: '07_HTML_Visuals', label: 'HTML KPI 横幅', labelEn: 'HTML KPI Banner', defaultFormat: '@' },
  { recipe: 'html_variance_card', group: 'html', groupLabel: '07_HTML复合', groupLabelEn: '07_HTML_Visuals', label: 'HTML 偏差速览卡', labelEn: 'HTML Variance Card', defaultFormat: '@' },
  { recipe: 'html_ranking_matrix', group: 'html', groupLabel: '07_HTML复合', groupLabelEn: '07_HTML_Visuals', label: 'HTML 排行矩阵', labelEn: 'HTML Ranking Matrix', defaultFormat: '@' },
  { recipe: 'html_pareto_svg', group: 'html', groupLabel: '07_HTML复合', groupLabelEn: '07_HTML_Visuals', label: 'HTML 帕累托图', labelEn: 'HTML Pareto Chart', defaultFormat: '@' },
  { recipe: 'html_sparkline_card', group: 'html', groupLabel: '07_HTML复合', groupLabelEn: '07_HTML_Visuals', label: 'HTML 趋势卡片', labelEn: 'HTML Sparkline Card', defaultFormat: '@' },
  { recipe: 'html_rowspan_detail', group: 'html', groupLabel: '07_HTML复合', groupLabelEn: '07_HTML_Visuals', label: 'HTML 合并行明细', labelEn: 'HTML Detail Table', defaultFormat: '@' },
  { recipe: 'raw_dax', group: 'custom', groupLabel: '00_自定义', groupLabelEn: '00_Custom', label: '自定义 DAX', labelEn: 'Custom DAX', defaultFormat: '#,0.0' },
];

export function tmdlQuote(name: string): string {
  const s = String(name);
  if (!s) return "''";
  const needsQuote = /[\s\t.\-:=()[\]/'"+%&#@]/.test(s) || /^\d/.test(s);
  return needsQuote ? `'${s.replace(/'/g, "''")}'` : s;
}

function daxTable(name: string): string {
  return `'${String(name).replace(/'/g, "''")}'`;
}

function daxCol(table: string, col: string): string {
  return `${daxTable(table)}[${col}]`;
}

function daxMeasure(name: string): string {
  const s = String(name ?? '').trim();
  return s.startsWith('[') && s.endsWith(']') ? s : `[${s}]`;
}

function daxStr(val: string): string {
  return `"${String(val).replace(/"/g, '""')}"`;
}

function defaultFormat(recipe: DaxRecipeName): string {
  return DAX_RECIPE_CATALOG.find((r) => r.recipe === recipe)?.defaultFormat ?? '#,0.0;(#,0.0);0.0';
}

function defaultFolder(recipe: DaxRecipeName, culture: ModelCulture = 'en-US'): string {
  const info = DAX_RECIPE_CATALOG.find((r) => r.recipe === recipe);
  if (!info) return culture === 'zh-CN' ? '00_自定义' : '00_Custom';
  return culture === 'zh-CN' ? info.groupLabel : info.groupLabelEn;
}

function escHtmlHex(hex: string): string {
  return hex.replace('#', '%23');
}

export function compileMeasureDax(
  spec: MeasureSpec,
  theme: ThemeDefinition = getThemeById('ocean_slate'),
  culture: ModelCulture = 'en-US',
): {
  dax: string;
  formatString: string;
  displayFolder: string;
  description: string;
  dataCategory?: string;
} {
  const a = spec.args ?? {};
  const recipe = spec.recipe;
  const formatString = spec.formatString || defaultFormat(recipe);
  const displayFolder = spec.displayFolder || defaultFolder(recipe, culture);
  const description =
    spec.description ||
    (culture === 'zh-CN'
      ? `${spec.name}（由报表积木 ${recipe} 配方生成）`
      : `${spec.name} (generated by BI Blocks ${recipe} recipe)`);
  let dataCategory = spec.dataCategory;

  const dtTbl = String(a.dateTable ?? 'Dim_Date');
  const dtCol = String(a.dateColumn ?? 'Date');
  let dax = 'BLANK()';

  switch (recipe) {
    case 'sum':
      dax = `SUM(${daxCol(String(a.table), String(a.column))})`;
      break;
    case 'avg':
      dax = `AVERAGE(${daxCol(String(a.table), String(a.column))})`;
      break;
    case 'distinct_count':
      dax = `DISTINCTCOUNT(${daxCol(String(a.table), String(a.column))})`;
      break;
    case 'ratio':
      dax =
        a.alternate !== undefined
          ? `DIVIDE(${daxMeasure(String(a.numerator))}, ${daxMeasure(String(a.denominator))}, ${String(a.alternate)})`
          : `DIVIDE(${daxMeasure(String(a.numerator))}, ${daxMeasure(String(a.denominator))})`;
      break;
    case 'ytd':
      dax = `CALCULATE(${daxMeasure(String(a.baseMeasure))}, DATESYTD(${daxCol(dtTbl, dtCol)}))`;
      break;
    case 'yoy_delta':
      dax = [
        `VAR vCur = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vPy = CALCULATE(${daxMeasure(String(a.baseMeasure))}, SAMEPERIODLASTYEAR(${daxCol(dtTbl, dtCol)}))`,
        'RETURN',
        'IF(NOT ISBLANK(vCur) && NOT ISBLANK(vPy), vCur - vPy, BLANK())',
      ].join('\n');
      break;
    case 'yoy_pct':
      dax = [
        `VAR vCur = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vPy = CALCULATE(${daxMeasure(String(a.baseMeasure))}, SAMEPERIODLASTYEAR(${daxCol(dtTbl, dtCol)}))`,
        'RETURN',
        'IF(ISBLANK(vPy) || (NOT ISBLANK(vPy) && vPy = 0), BLANK(), DIVIDE(vCur - vPy, ABS(vPy)))',
      ].join('\n');
      break;
    case 'mom_delta':
      dax = [
        `VAR vCur = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vPrev = CALCULATE(${daxMeasure(String(a.baseMeasure))}, DATEADD(${daxCol(dtTbl, dtCol)}, -1, MONTH))`,
        'RETURN',
        'IF(NOT ISBLANK(vCur) && NOT ISBLANK(vPrev), vCur - vPrev, BLANK())',
      ].join('\n');
      break;
    case 'mom_pct':
      dax = [
        `VAR vCur = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vPrev = CALCULATE(${daxMeasure(String(a.baseMeasure))}, DATEADD(${daxCol(dtTbl, dtCol)}, -1, MONTH))`,
        'RETURN',
        'IF(ISBLANK(vPrev) || (NOT ISBLANK(vPrev) && vPrev = 0), BLANK(), DIVIDE(vCur - vPrev, ABS(vPrev)))',
      ].join('\n');
      break;
    case 'actual_locked':
      dax = `CALCULATE(${daxMeasure(String(a.baseMeasure))}, ${daxCol(String(a.scenarioTable), String(a.scenarioColumn))} = ${daxStr(String(a.actualValue ?? 'ACTUAL'))})`;
      break;
    case 'budget_locked':
      dax = `CALCULATE(${daxMeasure(String(a.baseMeasure))}, ${daxCol(String(a.scenarioTable), String(a.scenarioColumn))} = ${daxStr(String(a.budgetValue ?? 'BUDGET'))})`;
      break;
    case 'variance_delta':
      dax = [
        `VAR vActual = ${daxMeasure(String(a.actualMeasure))}`,
        `VAR vBudget = ${daxMeasure(String(a.budgetMeasure))}`,
        'RETURN',
        'IF(NOT ISBLANK(vActual) || NOT ISBLANK(vBudget), vActual - vBudget, BLANK())',
      ].join('\n');
      break;
    case 'variance_pct':
      dax = [
        `VAR vActual = ${daxMeasure(String(a.actualMeasure))}`,
        `VAR vBudget = ${daxMeasure(String(a.budgetMeasure))}`,
        'RETURN',
        'IF(ISBLANK(vBudget) || (NOT ISBLANK(vBudget) && vBudget = 0), BLANK(), DIVIDE(vActual - vBudget, ABS(vBudget)))',
      ].join('\n');
      break;
    case 'achievement_pct':
      dax = [
        `VAR vActual = ${daxMeasure(String(a.actualMeasure))}`,
        `VAR vBudget = ${daxMeasure(String(a.budgetMeasure))}`,
        'RETURN',
        'IF(ISBLANK(vBudget) || (NOT ISBLANK(vBudget) && vBudget = 0), BLANK(), DIVIDE(vActual, vBudget))',
      ].join('\n');
      break;
    case 'gross_profit':
      dax = [
        `VAR vRev = ${daxMeasure(String(a.revenueMeasure))}`,
        `VAR vCost = ${daxMeasure(String(a.costMeasure))}`,
        'RETURN',
        'IF(NOT ISBLANK(vRev) || NOT ISBLANK(vCost), vRev - vCost, BLANK())',
      ].join('\n');
      break;
    case 'gross_margin':
      dax = [
        `VAR vRev = ${daxMeasure(String(a.revenueMeasure))}`,
        `VAR vCost = ${daxMeasure(String(a.costMeasure))}`,
        'RETURN',
        'DIVIDE(vRev - vCost, vRev)',
      ].join('\n');
      break;
    case 'margin_pp_delta':
      dax = `(${daxMeasure(String(a.currentMarginMeasure))} - ${daxMeasure(String(a.baseMarginMeasure))}) * 100`;
      break;
    case 'semi_additive_eop':
      dax = `LASTNONBLANKVALUE(${daxCol(dtTbl, dtCol)}, ${daxMeasure(String(a.baseMeasure))})`;
      break;
    case 'unit_scaled':
      dax = `DIVIDE(${daxMeasure(String(a.baseMeasure))}, ${Number(a.divisor ?? 10000)})`;
      break;
    case 'share_of_total': {
      const dTbl = String(a.dimTable);
      const dCol = String(a.dimColumn);
      dax = [
        `VAR vCur = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vTotal = CALCULATE(${daxMeasure(String(a.baseMeasure))}, ALLSELECTED(${daxCol(dTbl, dCol)}))`,
        'RETURN',
        'DIVIDE(vCur, vTotal)',
      ].join('\n');
      break;
    }
    case 'pareto_cum_pct': {
      const dTbl = String(a.dimTable);
      const dCol = String(a.dimColumn);
      dax = [
        `VAR vCur = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vAllItems = ALLSELECTED(${daxCol(dTbl, dCol)})`,
        `VAR vTotal = CALCULATE(${daxMeasure(String(a.baseMeasure))}, vAllItems)`,
        `VAR vCum = SUMX(FILTER(vAllItems, ${daxMeasure(String(a.baseMeasure))} >= vCur), ${daxMeasure(String(a.baseMeasure))})`,
        'RETURN',
        'DIVIDE(vCum, vTotal)',
      ].join('\n');
      break;
    }
    case 'topn_amount': {
      const n = Number(a.n ?? 5);
      const dTbl = String(a.dimTable);
      const dCol = String(a.dimColumn);
      dax = [
        `VAR vTop = TOPN(${n}, ALLSELECTED(${daxCol(dTbl, dCol)}), ${daxMeasure(String(a.baseMeasure))}, DESC)`,
        'RETURN',
        `CALCULATE(${daxMeasure(String(a.baseMeasure))}, KEEPFILTERS(vTop))`,
      ].join('\n');
      break;
    }
    case 'svg_sparkline': {
      dataCategory = 'ImageUrl';
      const stroke = escHtmlHex(theme.primary);
      dax = [
        `VAR vMax = MAXX(ALLSELECTED(${daxCol(dtTbl, 'YearMonth')}), ${daxMeasure(String(a.baseMeasure))})`,
        `VAR vVal = ${daxMeasure(String(a.baseMeasure))}`,
        'VAR vPct = MAX(4, MIN(96, INT(DIVIDE(vVal, vMax, 0) * 100)))',
        'RETURN',
        `"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='24'><rect x='0' y='8' width='" & FORMAT(vPct, "0", "en-US") & "' height='8' rx='4' fill='${stroke}'/></svg>"`,
      ].join('\n');
      break;
    }
    case 'svg_variance_bar': {
      dataCategory = 'ImageUrl';
      const posColor = escHtmlHex(theme.positive);
      const negColor = escHtmlHex(theme.negative);
      dax = [
        `VAR vVal = ${daxMeasure(String(a.baseMeasure))}`,
        `VAR vColor = IF(vVal >= 0, "${posColor}", "${negColor}")`,
        'VAR vWidth = MAX(2, MIN(56, INT(ABS(vVal) * 56)))',
        'VAR vX = IF(vVal >= 0, 60, 60 - vWidth)',
        'RETURN',
        '"data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'120\' height=\'20\'><line x1=\'60\' y1=\'2\' x2=\'60\' y2=\'18\' stroke=\'%2394A3B8\' stroke-width=\'1\'/><rect x=\'" & FORMAT(vX, "0", "en-US") & "\' y=\'5\' width=\'" & FORMAT(vWidth, "0", "en-US") & "\' height=\'10\' rx=\'2\' fill=\'" & vColor & "\'/></svg>"',
      ].join('\n');
      break;
    }
    case 'html_kpi_grid': {
      const title = String(a.title ?? '核心指标概览');
      const mList = Array.isArray(a.measures) ? (a.measures as string[]).slice(0, 4) : [];
      const cardsExpr =
        mList.length > 0
          ? mList
              .map(
                (m) =>
                  `"<div style='flex:1;padding:12px 16px;background:${theme.surface};border:1px solid ${theme.border};border-left:4px solid ${theme.primary};border-radius:8px;'><div style='font-size:11px;color:${theme.textMuted};'>${m}</div><div style='font-size:20px;font-weight:700;color:${theme.textPrimary};margin-top:4px;'>" & FORMAT(${daxMeasure(m)}, "#,0.0") & "</div></div>"`,
              )
              .join(' & ')
          : '"<div>请绑定核心度量值</div>"';
      dax = [
        `"${`<div style='font-family:Microsoft YaHei,sans-serif;padding:4px 0;'><div style='font-size:12px;font-weight:600;color:${theme.textMuted};margin-bottom:6px;'>${title}</div><div style='display:flex;gap:12px;'>`}" &`,
        cardsExpr,
        `& "</div></div>"`,
      ].join('\n');
      break;
    }
    case 'html_variance_card': {
      const title = String(a.title ?? '重点偏差速览');
      const act = daxMeasure(String(a.actualMeasure));
      const bud = daxMeasure(String(a.budgetMeasure));
      dax = [
        `VAR vAct = ${act}`,
        `VAR vBud = ${bud}`,
        'VAR vDiff = vAct - vBud',
        'VAR vPct = DIVIDE(vDiff, ABS(vBud))',
        `VAR vCol = IF(vDiff >= 0, "${theme.positive}", "${theme.negative}")`,
        'RETURN',
        `"<div style='font-family:Microsoft YaHei,sans-serif;padding:16px;background:${theme.surface};border:1px solid ${theme.border};border-radius:10px;'><div style='font-size:13px;font-weight:700;color:${theme.textPrimary};margin-bottom:12px;'>${title}</div><div style='font-size:26px;font-weight:700;color:" & vCol & ";'>" & FORMAT(vDiff, "+#,0;-#,0;0") & "</div><div style='font-size:12px;color:${theme.textMuted};margin-top:6px;'>偏差率：" & FORMAT(vPct, "+0.0%;-0.0%;0.0%") & "</div></div>"`,
      ].join('\n');
      break;
    }
    case 'html_ranking_matrix':
    case 'html_pareto_svg':
    case 'html_sparkline_card':
    case 'html_rowspan_detail': {
      const title = String(a.title ?? spec.name);
      const dTbl = String(a.dimTable ?? '');
      const dCol = String(a.dimColumn ?? '');
      const valM = daxMeasure(String(a.valueMeasure ?? a.baseMeasure ?? '实际金额'));
      if (dTbl && dCol) {
        dax = [
          `VAR vRows = TOPN(12, VALUES(${daxCol(dTbl, dCol)}), ${valM}, DESC)`,
          `VAR vMax = MAXX(vRows, ${valM})`,
          'VAR vBody = CONCATENATEX(',
          '    vRows,',
          `    VAR vCur = ${valM}`,
          '    VAR vW = MAX(2, MIN(100, INT(DIVIDE(vCur, vMax, 0) * 100)))',
          `    RETURN "<tr><td style='padding:6px 8px;border-bottom:1px solid ${theme.border};'>" & ${daxCol(dTbl, dCol)} & "</td><td style='padding:6px 8px;border-bottom:1px solid ${theme.border};text-align:right;font-weight:600;'>" & FORMAT(vCur, "#,0") & "</td><td style='padding:6px 8px;border-bottom:1px solid ${theme.border};width:140px;'><div style='background:${theme.background};border-radius:4px;height:10px;'><div style='background:${theme.primary};height:10px;border-radius:4px;width:" & FORMAT(vW, "0", "en-US") & "%;'></div></div></td></tr>",`,
          '    "",',
          `    ${valM}, DESC`,
          ')',
          'RETURN',
          `"<div style='font-family:Microsoft YaHei,sans-serif;padding:12px 16px;background:${theme.surface};border:1px solid ${theme.border};border-radius:10px;'><div style='font-size:13px;font-weight:700;color:${theme.textPrimary};margin-bottom:8px;'>${title}</div><table style='width:100%;border-collapse:collapse;font-size:12px;color:${theme.textPrimary};'>" & vBody & "</table></div>"`,
        ].join('\n');
      } else {
        dax = `"<div style='font-family:Microsoft YaHei,sans-serif;padding:12px;color:${theme.textPrimary};'>${title}</div>"`;
      }
      break;
    }
    case 'raw_dax':
      dax = String(a.expression ?? 'BLANK()').trim() || 'BLANK()';
      break;
  }

  return { dax, formatString, displayFolder, description, dataCategory };
}

/**
 * Emits a strictly compliant `_Measures.tmdl` with:
 *   - Hidden Dummy column explicitly declaring `sourceColumn: [Dummy]`
 *   - Same-line opening triple backticks (`measure 'Name' = ``` `) for multiline DAX
 *   - Every measure carrying `///` doc comment and `formatString`
 */
export function renderMeasuresTableTmdl(
  measures: MeasureSpec[],
  theme: ThemeDefinition = getThemeById('ocean_slate'),
  culture: ModelCulture = 'en-US',
): string {
  const lines: string[] = [
    culture === 'zh-CN'
      ? '/// 模型度量值统一容器表（由报表积木自动生成）'
      : '/// Unified measure container table (generated by BI Blocks)',
    'table _Measures',
    '',
  ];

  const active = measures.filter((m) => m.enabled);
  for (const spec of active) {
    const { dax, formatString, displayFolder, description, dataCategory } = compileMeasureDax(spec, theme, culture);
    const cleanDesc = description.replace(/\r?\n/g, ' ').trim();
    lines.push(`\t/// ${cleanDesc}`);
    const isMultiline = dax.includes('\n');
    const qName = tmdlQuote(spec.name);
    if (isMultiline) {
      lines.push(`\tmeasure ${qName} = \`\`\``);
      for (const row of dax.split('\n')) {
        lines.push(`\t\t${row}`);
      }
      lines.push(`\t\t\`\`\``);
    } else {
      lines.push(`\tmeasure ${qName} = ${dax}`);
    }
    lines.push(`\t\tformatString: ${formatString}`);
    lines.push(`\t\tdisplayFolder: ${displayFolder}`);
    if (dataCategory) {
      lines.push(`\t\tdataCategory: ${dataCategory}`);
    }
    lines.push('');
  }

  lines.push(
    '\tcolumn Dummy',
    '\t\tdataType: int64',
    '\t\tisHidden',
    '\t\tformatString: 0',
    '\t\tsummarizeBy: none',
    '\t\tsourceColumn: [Dummy]',
    '',
    '\tpartition _Measures = calculated',
    '\t\tmode: import',
    '\t\tsource = ROW("Dummy", 0)',
    '',
  );

  return lines.join('\n');
}
