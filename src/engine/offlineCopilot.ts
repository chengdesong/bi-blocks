import type { AiPatchProposal, BlueprintPatchOp } from '../types/ai';
import type { AppLocale, ReportBlueprint, TemplateManifest } from '../types/blueprint';
import { getLocalizedTemplateMeta, listAllTemplates } from './templates';
import { BUILTIN_THEMES, getLocalizedThemeMeta } from './themes';

export interface OfflineCopilotAction {
  id: string;
  label: string;
  description: string;
  category: 'theme' | 'page' | 'measure' | 'visibility';
}

function findDateReference(blueprint: ReportBlueprint): { table: string; column: string } | null {
  const dateTable = blueprint.model.tables.find((t) => t.role === 'date');
  if (dateTable) {
    const col =
      dateTable.columns.find((c) => c.dataType === 'dateTime') ??
      dateTable.columns.find((c) => /date/i.test(c.name)) ??
      dateTable.columns[0];
    if (col) return { table: dateTable.name, column: col.name };
  }
  for (const tbl of blueprint.model.tables) {
    const col = tbl.columns.find((c) => c.dataType === 'dateTime');
    if (col) return { table: tbl.name, column: col.name };
  }
  return null;
}

function findBaseNumericMeasures(blueprint: ReportBlueprint): string[] {
  return blueprint.measures
    .filter((m) => m.enabled && m.group !== 'html' && m.group !== 'svg')
    .map((m) => m.name);
}

/**
 * Returns deterministic, zero-API-key quick-action chips tailored to the active blueprint.
 */
export function getOfflineCopilotActions(
  blueprint: ReportBlueprint | null,
  locale: AppLocale,
  userTemplates: TemplateManifest[] = [],
): OfflineCopilotAction[] {
  if (!blueprint) return [];
  const isZh = locale === 'zh';
  const actions: OfflineCopilotAction[] = [];

  // 1. Theme switches (all built-in themes except the currently active one)
  for (const theme of BUILTIN_THEMES) {
    if (theme.id === blueprint.themeId) continue;
    const meta = getLocalizedThemeMeta(theme, locale);
    actions.push({
      id: `theme:${theme.id}`,
      label: isZh ? `切换主题：${meta.name}` : `Theme: ${meta.name}`,
      description: meta.subtitle,
      category: 'theme',
    });
  }

  // 2. Add page actions for popular templates
  const candidateTemplates = [
    'executive_overview',
    'variance_diagnosis',
    'financial_matrix',
    'china_multiview',
    'detail_drillthrough',
  ];
  const allTemplates = listAllTemplates(userTemplates);
  for (const tplId of candidateTemplates) {
    const tpl = allTemplates.find((t) => t.id === tplId);
    if (!tpl) continue;
    const meta = getLocalizedTemplateMeta(tpl, locale);
    actions.push({
      id: `add_page:${tpl.id}`,
      label: isZh ? `新增页面：${meta.displayName}` : `Add Page: ${meta.displayName}`,
      description: meta.description,
      category: 'page',
    });
  }

  // 3. Rename active page
  if (blueprint.pages.length > 0) {
    actions.push({
      id: 'rename_page:summary',
      label: isZh ? '重命名当前页为「经营核心摘要」' : 'Rename Page to "Executive Summary"',
      description: isZh
        ? '将当前画布页面标题标准化为管理层摘要页'
        : 'Standardize the current page title for executive review',
      category: 'page',
    });
  }

  // 4. DAX recipe measures when compatible schema/measures exist
  const existingNames = new Set(blueprint.measures.map((m) => m.name.toLowerCase()));
  const baseMeasures = findBaseNumericMeasures(blueprint);
  const dateRef = findDateReference(blueprint);

  if (dateRef && baseMeasures.length >= 1) {
    const yoyName = isZh ? '同比增长率 (快捷)' : 'YoY Growth % (Quick)';
    if (!existingNames.has(yoyName.toLowerCase())) {
      actions.push({
        id: 'add_measure:yoy_pct',
        label: isZh ? '新增 DAX：同比增长率' : 'Add DAX: YoY Growth %',
        description: isZh
          ? `基于「${baseMeasures[0]}」与 ${dateRef.table}[${dateRef.column}] 生成安全同比配方`
          : `Generate safe YoY % using "${baseMeasures[0]}" and ${dateRef.table}[${dateRef.column}]`,
        category: 'measure',
      });
    }
  }

  if (baseMeasures.length >= 2) {
    const varName = isZh ? '对比偏差额 (快捷)' : 'Variance Delta (Quick)';
    if (!existingNames.has(varName.toLowerCase())) {
      actions.push({
        id: 'add_measure:variance_delta',
        label: isZh ? '新增 DAX：对比偏差额' : 'Add DAX: Variance Delta',
        description: isZh
          ? `计算「${baseMeasures[0]}」与「${baseMeasures[1]}」的差额`
          : `Calculate delta between "${baseMeasures[0]}" and "${baseMeasures[1]}"`,
        category: 'measure',
      });
    }
  }

  // 5. Slot visibility quick toggle if active page has slicers
  const firstPage = blueprint.pages[0];
  if (firstPage) {
    const slicerKeys = Object.keys(firstPage.slots).filter((k) => k.startsWith('slicer_'));
    if (slicerKeys.length > 0) {
      actions.push({
        id: 'visibility:toggle_slicers',
        label: isZh ? '切换顶栏切片器显示' : 'Toggle Top Slicers Visibility',
        description: isZh
          ? '批量隐藏或恢复当前页顶栏切片器，适合汇报截屏'
          : 'Batch hide or show top-bar slicers on the active page',
        category: 'visibility',
      });
    }
  }

  return actions;
}

/**
 * Builds a deterministic, schema-validated AiPatchProposal for an offline quick action.
 */
export function buildOfflinePatchProposal(
  actionId: string,
  blueprint: ReportBlueprint,
  options: {
    selectedPageIndex?: number;
    locale?: AppLocale;
    userTemplates?: TemplateManifest[];
  } = {},
): AiPatchProposal | null {
  const locale: AppLocale = options.locale ?? 'en';
  const isZh = locale === 'zh';
  const userTemplates = options.userTemplates ?? [];
  const pageIndex = Math.max(
    0,
    Math.min(options.selectedPageIndex ?? 0, Math.max(0, blueprint.pages.length - 1)),
  );

  // Theme switch
  if (actionId.startsWith('theme:')) {
    const themeId = actionId.slice('theme:'.length);
    const theme = BUILTIN_THEMES.find((t) => t.id === themeId);
    if (!theme) return null;
    const meta = getLocalizedThemeMeta(theme, locale);
    return {
      id: `offline_${Date.now().toString(36)}`,
      summary: isZh ? `切换报表配色主题为「${meta.name}」` : `Switch report theme to "${meta.name}"`,
      operations: [{ op: 'set_theme', themeId: theme.id }],
    };
  }

  // Add page
  if (actionId.startsWith('add_page:')) {
    const tplId = actionId.slice('add_page:'.length);
    const tpl = listAllTemplates(userTemplates).find((t) => t.id === tplId);
    if (!tpl) return null;
    const meta = getLocalizedTemplateMeta(tpl, locale);
    return {
      id: `offline_${Date.now().toString(36)}`,
      summary: isZh ? `新增「${meta.displayName}」报表页面` : `Add "${meta.displayName}" report page`,
      operations: [{ op: 'add_page', templateId: tpl.id, displayName: meta.displayName }],
    };
  }

  // Rename active page
  if (actionId === 'rename_page:summary') {
    if (!blueprint.pages[pageIndex]) return null;
    const nextTitle = isZh ? '经营核心摘要' : 'Executive Summary';
    return {
      id: `offline_${Date.now().toString(36)}`,
      summary: isZh
        ? `将第 ${pageIndex + 1} 页重命名为「${nextTitle}」`
        : `Rename page ${pageIndex + 1} to "${nextTitle}"`,
      operations: [{ op: 'rename_page', pageIndex, displayName: nextTitle }],
    };
  }

  // Add DAX measure: yoy_pct
  if (actionId === 'add_measure:yoy_pct') {
    const dateRef = findDateReference(blueprint);
    const baseMeasures = findBaseNumericMeasures(blueprint);
    if (!dateRef || baseMeasures.length === 0) return null;
    const name = isZh ? '同比增长率 (快捷)' : 'YoY Growth % (Quick)';
    if (blueprint.measures.some((m) => m.name.toLowerCase() === name.toLowerCase())) return null;
    return {
      id: `offline_${Date.now().toString(36)}`,
      summary: isZh ? `新增安全同比度量值「${name}」` : `Add safe YoY growth measure "${name}"`,
      operations: [
        {
          op: 'add_measure',
          name,
          recipe: 'yoy_pct',
          args: {
            baseMeasure: baseMeasures[0],
            dateTable: dateRef.table,
            dateColumn: dateRef.column,
          },
          formatString: '+0.0%;-0.0%;0.0%',
          displayFolder: isZh ? '02_时间智能' : '02_Time_Intelligence',
        },
      ],
    };
  }

  // Add DAX measure: variance_delta
  if (actionId === 'add_measure:variance_delta') {
    const baseMeasures = findBaseNumericMeasures(blueprint);
    if (baseMeasures.length < 2) return null;
    const name = isZh ? '对比偏差额 (快捷)' : 'Variance Delta (Quick)';
    if (blueprint.measures.some((m) => m.name.toLowerCase() === name.toLowerCase())) return null;
    return {
      id: `offline_${Date.now().toString(36)}`,
      summary: isZh ? `新增偏差额度量值「${name}」` : `Add variance delta measure "${name}"`,
      operations: [
        {
          op: 'add_measure',
          name,
          recipe: 'variance_delta',
          args: {
            actualMeasure: baseMeasures[0],
            budgetMeasure: baseMeasures[1],
          },
          formatString: '+#,0;-#,0;0',
          displayFolder: isZh ? '03_预算偏差' : '03_Budget_Variance',
        },
      ],
    };
  }

  // Toggle slicers visibility
  if (actionId === 'visibility:toggle_slicers') {
    const page = blueprint.pages[pageIndex];
    if (!page) return null;
    const slicerKeys = Object.keys(page.slots).filter((k) => k.startsWith('slicer_'));
    if (slicerKeys.length === 0) return null;
    const anyVisible = slicerKeys.some((k) => page.slots[k]?.visible);
    const nextVisible = !anyVisible;
    const ops: BlueprintPatchOp[] = slicerKeys.map((slotKey) => ({
      op: 'toggle_slot',
      pageIndex,
      slotKey,
      visible: nextVisible,
    }));
    return {
      id: `offline_${Date.now().toString(36)}`,
      summary: isZh
        ? `${nextVisible ? '显示' : '隐藏'}当前页 ${slicerKeys.length} 个切片器`
        : `${nextVisible ? 'Show' : 'Hide'} ${slicerKeys.length} slicer(s) on current page`,
      operations: ops,
    };
  }

  return null;
}
