import type { AiConfig, AiPatchProposal, AiProviderPreset, BlueprintPatchOp } from '../types/ai';
import type { AppLocale, CleaningPlan, DaxRecipeName, ReportBlueprint, TemplateManifest } from '../types/blueprint';
import type { DissectedMeasure } from '../types/dissector';
import { DAX_RECIPE_CATALOG } from '../engine/daxRecipes';
import { listAllTemplates } from '../engine/templates';
import { BUILTIN_THEMES } from '../engine/themes';
import { proxyHttpJson } from './platform';

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
    hint: 'Cost-effective reasoning and JSON output',
  },
  {
    id: 'qwen',
    label: 'Qwen',
    protocol: 'openai',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    requiresKey: true,
    hint: 'Alibaba Cloud DashScope OpenAI-compatible endpoint',
  },
  {
    id: 'kimi',
    label: 'Kimi (Moonshot)',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    requiresKey: true,
    hint: 'Strong long-context handling',
  },
  {
    id: 'zhipu',
    label: 'GLM (Zhipu)',
    protocol: 'openai',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    requiresKey: true,
    hint: 'Zhipu AI OpenAI-compatible endpoint',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: 'Standard OpenAI Chat Completions API',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-sonnet-latest',
    requiresKey: true,
    hint: 'Strong structured edits and DAX explanations',
  },
  {
    id: 'ollama',
    label: 'Local Ollama',
    protocol: 'openai',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    requiresKey: false,
    hint: 'Runs 100% locally offline with no API key',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    protocol: 'openai',
    defaultBaseUrl: '',
    defaultModel: '',
    requiresKey: false,
    hint: 'Compatible with OpenRouter / OneAPI / SiliconFlow / enterprise gateway',
  },
];

const VALID_RECIPES = new Set<string>(DAX_RECIPE_CATALOG.map((r) => r.recipe));
const FORBIDDEN_TAG_RE = /<\s*(?:script|iframe|object|embed)\b/i;

/**
 * STRICT PRIVACY GUARD:
 * Strips ALL row/sample values from CleaningPlan — only table names, column names,
 * data types, cardinalities, roles, and dirty-issue type flags may ever be sent to BYOK AI.
 */
export function buildSchemaOnlyMetadata(plan: CleaningPlan | null): Record<string, unknown> {
  if (!plan) return { tables: [] };
  return {
    tables: plan.tables.map((t) => ({
      name: t.name,
      role: t.roleHint,
      rowCount: t.rowCount,
      columns: t.columns.map((c) => ({
        name: c.name,
        dataType: c.dataType,
        uniqueCount: c.uniqueCount,
        roleHint: c.roleHint,
      })),
      dirtyIssueTypes: t.issues.map((i) => i.type),
    })),
  };
}

export function buildAiPlanPrompt(plan: CleaningPlan, userGoal: string, locale: AppLocale = 'en'): string {
  const schema = buildSchemaOnlyMetadata(plan);
  if (locale === 'zh') {
    return [
      '你是资深 Power BI 建模与看板设计顾问。以下是用户数据的**脱敏表结构元数据（不含任何原始明细行）**：',
      JSON.stringify(schema, null, 2),
      '',
      `用户分析目标：${userGoal}`,
      '',
      '请仅返回一个 JSON 对象，格式为：',
      '{ "summary": "简短规划说明", "operations": [ ...BlueprintPatchOp ] }',
      '可用 op：set_theme / rename_project / add_page / rename_page / add_measure / toggle_slot / update_slot。',
    ].join('\n');
  }
  return [
    'You are a senior Power BI modeling and dashboard design advisor. Below is the user dataset’s **sanitized schema-only metadata (NO raw row values)**:',
    JSON.stringify(schema, null, 2),
    '',
    `User goal: ${userGoal}`,
    '',
    'Return ONLY a single JSON object in the format:',
    '{ "summary": "brief planning note", "operations": [ ...BlueprintPatchOp ] }',
    'Allowed ops: set_theme / rename_project / add_page / rename_page / add_measure / toggle_slot / update_slot.',
  ].join('\n');
}

export function buildAiEditPrompt(
  blueprint: ReportBlueprint,
  plan: CleaningPlan | null,
  userInstruction: string,
  locale: AppLocale = 'en',
): string {
  const schema = buildSchemaOnlyMetadata(plan);
  const compactBp = {
    projectName: blueprint.projectName,
    themeId: blueprint.themeId,
    availableThemes: BUILTIN_THEMES.map((t) => ({ id: t.id, name: locale === 'zh' ? t.name : t.nameEn ?? t.name })),
    measures: blueprint.measures.map((m) => ({ name: m.name, recipe: m.recipe })),
    pages: blueprint.pages.map((p, idx) => ({
      pageIndex: idx,
      displayName: p.displayName,
      templateId: p.templateId,
      slots: Object.entries(p.slots).map(([k, v]) => ({ slotKey: k, visible: v.visible, title: v.title, visualType: v.visualType })),
    })),
  };
  if (locale === 'zh') {
    return [
      '你是 Power BI 看板修改助手。仅返回合法 JSON：{ "summary": "一句话说明改动", "operations": [...] }。',
      '严格禁止 HTML 标签（<script> 等）。数据表结构（脱敏，无明细值）：',
      JSON.stringify(schema),
      '当前蓝图结构：',
      JSON.stringify(compactBp),
      `用户修改指令：${userInstruction}`,
    ].join('\n');
  }
  return [
    'You are a Power BI dashboard editing assistant. Return ONLY valid JSON: { "summary": "one-line summary", "operations": [...] }.',
    'Strictly forbid HTML tags (<script>, etc.). Sanitized table schema (no row values):',
    JSON.stringify(schema),
    'Current blueprint:',
    JSON.stringify(compactBp),
    `User instruction: ${userInstruction}`,
  ].join('\n');
}

export function buildAiExplainDaxPrompt(measure: DissectedMeasure, locale: AppLocale = 'en'): string {
  if (locale === 'zh') {
    return [
      '请用通俗易懂的中文业务语言解读下面这条 Power BI DAX 度量值：1) 它算的是什么业务指标；2) 关键计算逻辑与边界；3) 一条简洁优化建议。',
      `指标名：${measure.name}`,
      `所属表：${measure.table}`,
      `DAX：\n${measure.expression}`,
    ].join('\n');
  }
  return [
    'Explain the following Power BI DAX measure in clear, plain business English: 1) what metric it calculates; 2) key calculation logic & edge cases; 3) one concise optimization tip.',
    `Measure: ${measure.name}`,
    `Table: ${measure.table}`,
    `DAX:\n${measure.expression}`,
  ].join('\n');
}

/**
 * Validates and applies a list of BlueprintPatchOp cleanly without mutating the input blueprint.
 */
export function validateAndApplyBlueprintPatch(
  blueprint: ReportBlueprint,
  ops: BlueprintPatchOp[],
  userTemplates: TemplateManifest[] = [],
  locale: AppLocale = 'en',
): { ok: true; next: ReportBlueprint; summary: string[] } | { ok: false; errors: string[] } {
  const isZh = locale === 'zh';
  const errors: string[] = [];
  const summary: string[] = [];
  const validThemeIds = new Set(BUILTIN_THEMES.map((t) => t.id));
  const validTplIds = new Set(listAllTemplates(userTemplates).map((t) => t.id));

  const next: ReportBlueprint = JSON.parse(JSON.stringify(blueprint)) as ReportBlueprint;

  for (const op of ops) {
    if (op.op === 'set_theme') {
      if (!validThemeIds.has(op.themeId)) {
        errors.push(isZh ? `未知主题 ID：${op.themeId}` : `Unknown theme ID: ${op.themeId}`);
      } else {
        next.themeId = op.themeId;
        summary.push(isZh ? `切换配色主题为 ${op.themeId}` : `Set theme to ${op.themeId}`);
      }
    } else if (op.op === 'rename_project') {
      if (!op.projectName?.trim() || FORBIDDEN_TAG_RE.test(op.projectName)) {
        errors.push(isZh ? '项目名称为空或包含不安全标签。' : 'Project name is empty or contains unsafe HTML tags.');
      } else {
        next.projectName = op.projectName.trim();
        summary.push(isZh ? `重命名项目为「${next.projectName}」` : `Renamed project to "${next.projectName}"`);
      }
    } else if (op.op === 'rename_page') {
      const page = next.pages[op.pageIndex];
      if (!page) errors.push(isZh ? `目标页面索引无效：${op.pageIndex}` : `Invalid page index: ${op.pageIndex}`);
      else if (FORBIDDEN_TAG_RE.test(op.displayName)) errors.push(isZh ? '页面标题包含不安全标签。' : 'Page title contains unsafe HTML tags.');
      else {
        page.displayName = op.displayName.trim();
        summary.push(isZh ? `页面 ${op.pageIndex + 1} 改名为「${page.displayName}」` : `Renamed page ${op.pageIndex + 1} to "${page.displayName}"`);
      }
    } else if (op.op === 'add_page') {
      if (!validTplIds.has(op.templateId)) {
        errors.push(isZh ? `未知模板 ID：${op.templateId}` : `Unknown template ID: ${op.templateId}`);
      } else {
        const tpl = listAllTemplates(userTemplates).find((t) => t.id === op.templateId)!;
        const slots: ReportBlueprint['pages'][number]['slots'] = {};
        for (const [k, sdef] of Object.entries(tpl.slots)) {
          slots[k] = { visible: true, title: sdef.defaultTitle };
        }
        const pageTitle = op.displayName || (isZh ? tpl.displayName : tpl.displayNameEn ?? tpl.displayName);
        next.pages.push({
          id: `page_${Date.now().toString(36)}_${next.pages.length}`,
          name: `Page_${next.pages.length + 1}_${tpl.id}`,
          displayName: pageTitle,
          templateId: tpl.id,
          hidden: Boolean(tpl.defaultHidden),
          slots,
        });
        summary.push(isZh ? `新增页面「${pageTitle}」` : `Added page "${pageTitle}"`);
      }
    } else if (op.op === 'remove_page') {
      if (next.pages.length <= 1) {
        errors.push(isZh ? '至少需要保留一个报表页面。' : 'At least one report page must remain.');
      } else if (!next.pages[op.pageIndex]) {
        errors.push(isZh ? `页面索引无效：${op.pageIndex}` : `Invalid page index: ${op.pageIndex}`);
      } else {
        const removed = next.pages.splice(op.pageIndex, 1)[0];
        summary.push(isZh ? `移除页面「${removed.displayName}」` : `Removed page "${removed.displayName}"`);
      }
    } else if (op.op === 'toggle_slot') {
      const page = next.pages[op.pageIndex];
      if (!page) errors.push(isZh ? `目标页面索引无效：${op.pageIndex}` : `Invalid page index: ${op.pageIndex}`);
      else if (!page.slots[op.slotKey]) errors.push(isZh ? `页面 ${op.pageIndex + 1} 中未找到槽位：${op.slotKey}` : `Slot not found on page ${op.pageIndex + 1}: ${op.slotKey}`);
      else {
        page.slots[op.slotKey].visible = op.visible;
        summary.push(isZh ? `${op.visible ? '显示' : '隐藏'}槽位「${op.slotKey}」` : `${op.visible ? 'Shown' : 'Hidden'} slot "${op.slotKey}"`);
      }
    } else if (op.op === 'update_slot') {
      const page = next.pages[op.pageIndex];
      if (!page) {
        errors.push(isZh ? `目标页面索引无效：${op.pageIndex}` : `Invalid page index: ${op.pageIndex}`);
        continue;
      }
      if (!page.slots[op.slotKey]) {
        errors.push(isZh ? `未找到槽位：${op.slotKey}` : `Slot not found: ${op.slotKey}`);
        continue;
      }
      const ch = op.changes ?? {};
      if (ch.title && FORBIDDEN_TAG_RE.test(ch.title)) {
        errors.push(isZh ? `槽位 ${op.slotKey} 标题包含禁止标签。` : `Slot ${op.slotKey} title contains forbidden HTML tags.`);
        continue;
      }
      if (ch.subtitle && FORBIDDEN_TAG_RE.test(ch.subtitle)) {
        errors.push(isZh ? `槽位 ${op.slotKey} 副标题包含禁止标签。` : `Slot ${op.slotKey} subtitle contains forbidden HTML tags.`);
        continue;
      }
      page.slots[op.slotKey] = { ...page.slots[op.slotKey], ...ch };
      summary.push(isZh ? `更新槽位「${op.slotKey}」属性` : `Updated slot "${op.slotKey}"`);
    } else if (op.op === 'add_measure') {
      if (!VALID_RECIPES.has(op.recipe)) {
        errors.push(isZh ? `不支持的 DAX 配方：${String(op.recipe)}` : `Unsupported DAX recipe: ${String(op.recipe)}`);
      } else if (!op.name?.trim()) {
        errors.push(isZh ? '度量值名称不能为空。' : 'Measure name cannot be empty.');
      } else if (FORBIDDEN_TAG_RE.test(JSON.stringify(op.args ?? {}))) {
        errors.push(isZh ? '度量值参数包含禁止 HTML 标签。' : 'Measure arguments contain forbidden HTML tags.');
      } else {
        next.measures.push({
          id: `m_ai_${Date.now().toString(36)}_${next.measures.length}`,
          name: op.name.trim(),
          recipe: op.recipe as DaxRecipeName,
          group: DAX_RECIPE_CATALOG.find((r) => r.recipe === op.recipe)?.group ?? 'base',
          args: op.args ?? {},
          formatString: op.formatString,
          displayFolder: op.displayFolder,
          description: op.description,
          enabled: true,
        });
        summary.push(isZh ? `新增度量值「${op.name}」` : `Added measure "${op.name}"`);
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, next, summary };
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  }
  return JSON.parse(candidate) as Record<string, unknown>;
}

async function callModelText(config: AiConfig, userPrompt: string, locale: AppLocale = 'en'): Promise<string> {
  const base = config.baseUrl.replace(/\/+$/, '');
  const isZh = locale === 'zh';
  if (config.protocol === 'anthropic') {
    const res = await proxyHttpJson({
      url: `${base}/v1/messages`,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 1500,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (res.status >= 400) {
      throw new Error(isZh ? `模型接口报错 (${res.status}): ${res.text.slice(0, 200)}` : `Model API error (${res.status}): ${res.text.slice(0, 200)}`);
    }
    const data = JSON.parse(res.text) as { content?: Array<{ text?: string }> };
    return data.content?.[0]?.text ?? '';
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  const res = await proxyHttpJson({
    url: `${base}/chat/completions`,
    headers,
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: isZh
            ? '你是专业的 Power BI 数据建模与看板助手，回答简洁准确。'
            : 'You are a concise, accurate Power BI data modeling and dashboard assistant.',
        },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (res.status >= 400) {
    throw new Error(isZh ? `模型接口报错 (${res.status}): ${res.text.slice(0, 200)}` : `Model API error (${res.status}): ${res.text.slice(0, 200)}`);
  }
  const data = JSON.parse(res.text) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? '';
}

export async function testAiConnection(
  config: AiConfig,
  locale: AppLocale = 'en',
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const t0 = Date.now();
  const isZh = locale === 'zh';
  try {
    const reply = await callModelText(config, isZh ? '请只回复两个字：连接正常' : 'Reply with OK only.', locale);
    const ms = Date.now() - t0;
    return {
      ok: true,
      latencyMs: ms,
      message: isZh ? `连接成功（${ms}ms）：${reply.slice(0, 40)}` : `Connected (${ms}ms): ${reply.slice(0, 40)}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      message: isZh ? `连接失败：${String(err)}` : `Connection failed: ${String(err)}`,
    };
  }
}

export async function requestAiBlueprintEdit(
  config: AiConfig,
  blueprint: ReportBlueprint,
  plan: CleaningPlan | null,
  instruction: string,
  userTemplates: TemplateManifest[] = [],
  locale: AppLocale = 'en',
): Promise<AiPatchProposal> {
  const rawReply = await callModelText(config, buildAiEditPrompt(blueprint, plan, instruction, locale), locale);
  const parsed = extractJsonObject(rawReply);
  const ops = Array.isArray(parsed.operations) ? (parsed.operations as BlueprintPatchOp[]) : [];
  const check = validateAndApplyBlueprintPatch(blueprint, ops, userTemplates, locale);
  return {
    id: `patch_${Date.now().toString(36)}`,
    summary: String(parsed.summary ?? (locale === 'zh' ? 'AI 建议改动' : 'AI suggested edits')),
    operations: ops,
    rawReply,
    validationErrors: check.ok ? undefined : check.errors,
  };
}

export async function requestAiBlueprintPlan(
  config: AiConfig,
  blueprint: ReportBlueprint,
  plan: CleaningPlan,
  goal: string,
  userTemplates: TemplateManifest[] = [],
  locale: AppLocale = 'en',
): Promise<AiPatchProposal> {
  const rawReply = await callModelText(config, buildAiPlanPrompt(plan, goal, locale), locale);
  const parsed = extractJsonObject(rawReply);
  const ops = Array.isArray(parsed.operations) ? (parsed.operations as BlueprintPatchOp[]) : [];
  const check = validateAndApplyBlueprintPatch(blueprint, ops, userTemplates, locale);
  return {
    id: `plan_${Date.now().toString(36)}`,
    summary: String(parsed.summary ?? (locale === 'zh' ? 'AI 智能看板规划' : 'AI dashboard plan')),
    operations: ops,
    rawReply,
    validationErrors: check.ok ? undefined : check.errors,
  };
}

export async function requestAiExplainDax(
  config: AiConfig,
  measure: DissectedMeasure,
  locale: AppLocale = 'en',
): Promise<string> {
  return callModelText(config, buildAiExplainDaxPrompt(measure, locale), locale);
}
