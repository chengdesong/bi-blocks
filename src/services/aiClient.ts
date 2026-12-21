import type { AiConfig, AiPatchProposal, AiProviderPreset, BlueprintPatchOp } from '../types/ai';
import type { CleaningPlan, DaxRecipeName, ReportBlueprint, TemplateManifest } from '../types/blueprint';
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
    hint: '性价比极高，国内直连快',
  },
  {
    id: 'qwen',
    label: '通义千问 (Qwen)',
    protocol: 'openai',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    requiresKey: true,
    hint: '阿里云百炼 OpenAI 兼容接口',
  },
  {
    id: 'kimi',
    label: 'Kimi (Moonshot)',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    requiresKey: true,
    hint: '长文本理解能力强',
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    protocol: 'openai',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    requiresKey: true,
    hint: '有免费试用额度',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: '标准 OpenAI 协议',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-sonnet-latest',
    requiresKey: true,
    hint: '结构化代码与 DAX 解读极佳',
  },
  {
    id: 'ollama',
    label: '本地 Ollama',
    protocol: 'openai',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    requiresKey: false,
    hint: '完全本地离线运行，无需 API Key',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容',
    protocol: 'openai',
    defaultBaseUrl: '',
    defaultModel: '',
    requiresKey: false,
    hint: '兼容任意 OneAPI / SiliconFlow / 企业网关',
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

export function buildAiPlanPrompt(plan: CleaningPlan, userGoal: string): string {
  const schema = buildSchemaOnlyMetadata(plan);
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

export function buildAiEditPrompt(
  blueprint: ReportBlueprint,
  plan: CleaningPlan | null,
  userInstruction: string,
): string {
  const schema = buildSchemaOnlyMetadata(plan);
  const compactBp = {
    projectName: blueprint.projectName,
    themeId: blueprint.themeId,
    availableThemes: BUILTIN_THEMES.map((t) => ({ id: t.id, name: t.name })),
    measures: blueprint.measures.map((m) => ({ name: m.name, recipe: m.recipe })),
    pages: blueprint.pages.map((p, idx) => ({
      pageIndex: idx,
      displayName: p.displayName,
      templateId: p.templateId,
      slots: Object.entries(p.slots).map(([k, v]) => ({ slotKey: k, visible: v.visible, title: v.title, visualType: v.visualType })),
    })),
  };
  return [
    '你是 Power BI 看板修改助手。仅返回合法 JSON：{ "summary": "一句话说明改动", "operations": [...] }。',
    '严格禁止 HTML 标签（<script> 等）。数据表结构（脱敏，无明细值）：',
    JSON.stringify(schema),
    '当前蓝图结构：',
    JSON.stringify(compactBp),
    `用户修改指令：${userInstruction}`,
  ].join('\n');
}

export function buildAiExplainDaxPrompt(measure: DissectedMeasure): string {
  return [
    '请用通俗易懂的中文业务语言解读下面这条 Power BI DAX 度量值：1) 它算的是什么业务指标；2) 关键计算逻辑与边界；3) 一条简洁优化建议。',
    `指标名：${measure.name}`,
    `所属表：${measure.table}`,
    `DAX：\n${measure.expression}`,
  ].join('\n');
}

/**
 * Validates and applies a list of BlueprintPatchOp cleanly without mutating the input blueprint.
 */
export function validateAndApplyBlueprintPatch(
  blueprint: ReportBlueprint,
  ops: BlueprintPatchOp[],
  userTemplates: TemplateManifest[] = [],
): { ok: true; next: ReportBlueprint; summary: string[] } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const summary: string[] = [];
  const validThemeIds = new Set(BUILTIN_THEMES.map((t) => t.id));
  const validTplIds = new Set(listAllTemplates(userTemplates).map((t) => t.id));

  const next: ReportBlueprint = JSON.parse(JSON.stringify(blueprint)) as ReportBlueprint;

  for (const op of ops) {
    if (op.op === 'set_theme') {
      if (!validThemeIds.has(op.themeId)) {
        errors.push(`未知主题 ID：${op.themeId}`);
      } else {
        next.themeId = op.themeId;
        summary.push(`切换配色主题为 ${op.themeId}`);
      }
    } else if (op.op === 'rename_project') {
      if (!op.projectName?.trim() || FORBIDDEN_TAG_RE.test(op.projectName)) {
        errors.push('项目名称为空或包含不安全标签。');
      } else {
        next.projectName = op.projectName.trim();
        summary.push(`重命名项目为「${next.projectName}」`);
      }
    } else if (op.op === 'rename_page') {
      const page = next.pages[op.pageIndex];
      if (!page) errors.push(`目标页面索引无效：${op.pageIndex}`);
      else if (FORBIDDEN_TAG_RE.test(op.displayName)) errors.push('页面标题包含不安全标签。');
      else {
        page.displayName = op.displayName.trim();
        summary.push(`页面 ${op.pageIndex + 1} 改名为「${page.displayName}」`);
      }
    } else if (op.op === 'add_page') {
      if (!validTplIds.has(op.templateId)) {
        errors.push(`未知模板 ID：${op.templateId}`);
      } else {
        const tpl = listAllTemplates(userTemplates).find((t) => t.id === op.templateId)!;
        const slots: ReportBlueprint['pages'][number]['slots'] = {};
        for (const [k, sdef] of Object.entries(tpl.slots)) {
          slots[k] = { visible: true, title: sdef.defaultTitle };
        }
        next.pages.push({
          id: `page_${Date.now().toString(36)}_${next.pages.length}`,
          name: `Page_${next.pages.length + 1}_${tpl.id}`,
          displayName: op.displayName || tpl.displayName,
          templateId: tpl.id,
          hidden: Boolean(tpl.defaultHidden),
          slots,
        });
        summary.push(`新增页面「${op.displayName || tpl.displayName}」`);
      }
    } else if (op.op === 'remove_page') {
      if (next.pages.length <= 1) {
        errors.push('至少需要保留一个报表页面。');
      } else if (!next.pages[op.pageIndex]) {
        errors.push(`页面索引无效：${op.pageIndex}`);
      } else {
        const removed = next.pages.splice(op.pageIndex, 1)[0];
        summary.push(`移除页面「${removed.displayName}」`);
      }
    } else if (op.op === 'toggle_slot') {
      const page = next.pages[op.pageIndex];
      if (!page) errors.push(`目标页面索引无效：${op.pageIndex}`);
      else if (!page.slots[op.slotKey]) errors.push(`页面 ${op.pageIndex + 1} 中未找到槽位：${op.slotKey}`);
      else {
        page.slots[op.slotKey].visible = op.visible;
        summary.push(`${op.visible ? '显示' : '隐藏'}槽位「${op.slotKey}」`);
      }
    } else if (op.op === 'update_slot') {
      const page = next.pages[op.pageIndex];
      if (!page) {
        errors.push(`目标页面索引无效：${op.pageIndex}`);
        continue;
      }
      if (!page.slots[op.slotKey]) {
        errors.push(`未找到槽位：${op.slotKey}`);
        continue;
      }
      const ch = op.changes ?? {};
      if (ch.title && FORBIDDEN_TAG_RE.test(ch.title)) {
        errors.push(`槽位 ${op.slotKey} 标题包含禁止标签。`);
        continue;
      }
      if (ch.subtitle && FORBIDDEN_TAG_RE.test(ch.subtitle)) {
        errors.push(`槽位 ${op.slotKey} 副标题包含禁止标签。`);
        continue;
      }
      page.slots[op.slotKey] = { ...page.slots[op.slotKey], ...ch };
      summary.push(`更新槽位「${op.slotKey}」属性`);
    } else if (op.op === 'add_measure') {
      if (!VALID_RECIPES.has(op.recipe)) {
        errors.push(`不支持的 DAX 配方：${String(op.recipe)}`);
      } else if (!op.name?.trim()) {
        errors.push('度量值名称不能为空。');
      } else if (FORBIDDEN_TAG_RE.test(JSON.stringify(op.args ?? {}))) {
        errors.push('度量值参数包含禁止 HTML 标签。');
      } else {
        next.measures.push({
          id: `m_ai_${Date.now().toString(36)}_${next.measures.length}`,
          name: op.name.trim(),
          recipe: op.recipe as DaxRecipeName,
          group: op.recipe.startsWith('html_') ? 'html' : op.recipe === 'raw_dax' ? 'custom' : 'base',
          args: op.args ?? {},
          formatString: op.formatString,
          displayFolder: op.displayFolder,
          description: op.description,
          enabled: true,
        });
        summary.push(`新增度量值「${op.name}」`);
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

async function callModelText(config: AiConfig, userPrompt: string): Promise<string> {
  const base = config.baseUrl.replace(/\/+$/, '');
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
    if (res.status >= 400) throw new Error(`模型接口报错 (${res.status}): ${res.text.slice(0, 200)}`);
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
        { role: 'system', content: '你是专业的 Power BI 数据建模与看板助手，回答简洁准确。' },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (res.status >= 400) throw new Error(`模型接口报错 (${res.status}): ${res.text.slice(0, 200)}`);
  const data = JSON.parse(res.text) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? '';
}

export async function testAiConnection(config: AiConfig): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const t0 = Date.now();
  try {
    const reply = await callModelText(config, '请只回复两个字：连接正常');
    return { ok: true, latencyMs: Date.now() - t0, message: `连接成功（${Date.now() - t0}ms）：${reply.slice(0, 40)}` };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - t0, message: `连接失败：${String(err)}` };
  }
}

export async function requestAiBlueprintEdit(
  config: AiConfig,
  blueprint: ReportBlueprint,
  plan: CleaningPlan | null,
  instruction: string,
  userTemplates: TemplateManifest[] = [],
): Promise<AiPatchProposal> {
  const rawReply = await callModelText(config, buildAiEditPrompt(blueprint, plan, instruction));
  const parsed = extractJsonObject(rawReply);
  const ops = Array.isArray(parsed.operations) ? (parsed.operations as BlueprintPatchOp[]) : [];
  const check = validateAndApplyBlueprintPatch(blueprint, ops, userTemplates);
  return {
    id: `patch_${Date.now().toString(36)}`,
    summary: String(parsed.summary ?? 'AI 建议改动'),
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
): Promise<AiPatchProposal> {
  const rawReply = await callModelText(config, buildAiPlanPrompt(plan, goal));
  const parsed = extractJsonObject(rawReply);
  const ops = Array.isArray(parsed.operations) ? (parsed.operations as BlueprintPatchOp[]) : [];
  const check = validateAndApplyBlueprintPatch(blueprint, ops, userTemplates);
  return {
    id: `plan_${Date.now().toString(36)}`,
    summary: String(parsed.summary ?? 'AI 智能看板规划'),
    operations: ops,
    rawReply,
    validationErrors: check.ok ? undefined : check.errors,
  };
}

export async function requestAiExplainDax(config: AiConfig, measure: DissectedMeasure): Promise<string> {
  return callModelText(config, buildAiExplainDaxPrompt(measure));
}
