import JSZip from 'jszip';
import {
  HTML_CONTENT_SECURE_GUID,
  type SlotVisualType,
  type TemplateManifest,
  type TemplatePageDef,
  type TemplateSlotDef,
} from '../types/blueprint';
import type { HarvestResult, HarvestStrippedStats, HarvestViolation } from '../types/dissector';
import { decodeZipText } from './dissector';
import { sanitizeIdentifier } from './profiler';

const FORBIDDEN_TAG_RE = /<\s*(?:script|iframe|object|embed)\b/i;
const URL_RE = /https?:\/\/[^\s'"<>\\)}\]]+/gi;
const ALLOWED_URL_PREFIXES = [
  'https://developer.microsoft.com/json-schemas/',
  'http://developer.microsoft.com/json-schemas/',
  'http://www.w3.org/2000/svg',
  'https://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'https://www.w3.org/1999/xlink',
];
const PERSONAL_PATH_RE = /(?:[A-Za-z]:\\+Users\\+[^\\"'\s]+|\/Users\/[A-Za-z0-9._-]+\/)/i;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const CONN_STR_RE = /(?:Data\s+Source|Server|Initial\s+Catalog|Password|Pwd|AccountKey|SharedAccessSignature)\s*=|Sql\.Database\s*\(/gi;

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMG_EXT = new Set(['png', 'jpg', 'jpeg', 'svg']);

const BUILTIN_VISUAL_TYPES = new Set<string>([
  'textbox',
  'card',
  'cardVisual',
  'slicer',
  'lineChart',
  'clusteredBarChart',
  'clusteredColumnChart',
  'lineClusteredColumnComboChart',
  'tableEx',
  'pivotTable',
  'actionButton',
  HTML_CONTENT_SECURE_GUID,
]);

function mapVisualTypeSafely(
  rawType: string,
  pageName: string,
  degraded: HarvestResult['degradedVisuals'],
): { mapped: SlotVisualType; reason?: string } {
  if (BUILTIN_VISUAL_TYPES.has(rawType)) {
    return { mapped: rawType as SlotVisualType };
  }
  const low = rawType.toLowerCase();
  if (low.includes('column') || low.includes('waterfall') || low.includes('ribbon')) {
    degraded.push({ page: pageName, originalType: rawType, mappedTo: 'clusteredColumnChart', reason: '已降级为标准柱状图槽位' });
    return { mapped: 'clusteredColumnChart', reason: `原类型 ${rawType} 已映射为柱状图` };
  }
  if (low.includes('bar') || low.includes('funnel')) {
    degraded.push({ page: pageName, originalType: rawType, mappedTo: 'clusteredBarChart', reason: '已降级为标准条形图槽位' });
    return { mapped: 'clusteredBarChart', reason: `原类型 ${rawType} 已映射为条形图` };
  }
  if (low.includes('line') || low.includes('area')) {
    degraded.push({ page: pageName, originalType: rawType, mappedTo: 'lineChart', reason: '已降级为标准折线图槽位' });
    return { mapped: 'lineChart', reason: `原类型 ${rawType} 已映射为折线图` };
  }
  if (low.includes('table') || low.includes('matrix')) {
    degraded.push({ page: pageName, originalType: rawType, mappedTo: 'tableEx', reason: '已降级为标准明细表槽位' });
    return { mapped: 'tableEx', reason: `原类型 ${rawType} 已映射为明细表` };
  }
  if (low.includes('kpi') || low.includes('gauge') || low.includes('card')) {
    degraded.push({ page: pageName, originalType: rawType, mappedTo: 'card', reason: '已降级为标准 KPI 卡片槽位' });
    return { mapped: 'card', reason: `原类型 ${rawType} 已映射为 KPI 卡片` };
  }
  degraded.push({ page: pageName, originalType: rawType, mappedTo: 'placeholder', reason: '非内置视觉已保留坐标并转为占位积木' });
  return { mapped: 'placeholder', reason: `原类型 ${rawType} 转为占位积木` };
}

function scanSecurityText(
  text: string,
  location: string,
  violations: HarvestViolation[],
  stats: HarvestStrippedStats,
  checkPersonalPath = true,
): void {
  if (FORBIDDEN_TAG_RE.test(text)) {
    violations.push({
      code: 'FORBIDDEN_HTML_TAG',
      location,
      detail: '检测到禁止的 HTML 嵌入标签（<script>/<iframe>/<object>/<embed>）。',
    });
  }
  const urls = text.match(URL_RE) ?? [];
  for (const url of urls) {
    const allowed = ALLOWED_URL_PREFIXES.some((p) => url.toLowerCase().startsWith(p));
    if (!allowed) {
      violations.push({
        code: 'EXTERNAL_URL',
        location,
        detail: `检测到非白名单外网链接：${url}`,
      });
    }
  }
  if (checkPersonalPath && PERSONAL_PATH_RE.test(text)) {
    stats.personalPathsDetected++;
    violations.push({
      code: 'UNSANITIZABLE_PERSONAL_PATH',
      location,
      detail: '检测到本机个人绝对路径（/Users/ 或 C:\\Users\\），请先清理后再吸收。',
    });
  }
  const emails = text.match(EMAIL_RE) ?? [];
  stats.emailsDetected += emails.length;
  const conns = text.match(CONN_STR_RE) ?? [];
  stats.connectionStringsDetected += conns.length;
}

function emptyStats(): HarvestStrippedStats {
  return {
    fieldBindingsStripped: 0,
    filtersStripped: 0,
    textLiteralsStripped: 0,
    emailsDetected: 0,
    connectionStringsDetected: 0,
    personalPathsDetected: 0,
  };
}

function normalizeCanvasCoords(
  rawW: number,
  rawH: number,
  x: number,
  y: number,
  w: number,
  h: number,
): { x: number; y: number; width: number; height: number } {
  const sx = rawW > 0 ? 1600 / rawW : 1;
  const sy = rawH > 0 ? 900 / rawH : 1;
  return {
    x: Math.max(0, Math.round(x * sx)),
    y: Math.max(0, Math.round(y * sy)),
    width: Math.max(60, Math.round(w * sx)),
    height: Math.max(40, Math.round(h * sy)),
  };
}

export async function harvestTemplateFromArchive(
  fileName: string,
  bytes: Uint8Array,
  options: { name?: string; displayName?: string; pageIndices?: number[]; strict?: boolean } = {},
): Promise<HarvestResult> {
  const strict = options.strict ?? true;
  const violations: HarvestViolation[] = [];
  const warnings: string[] = [];
  const stats = emptyStats();
  const degradedVisuals: HarvestResult['degradedVisuals'] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return {
      status: 'ERROR',
      violations: [{ code: 'INVALID_SOURCE', location: fileName, detail: '无法解压该文件，请确认是有效的 .pbix/.pbit 包。' }],
      warnings,
      strippedStats: stats,
      degradedVisuals,
    };
  }

  const layoutEntry = Object.keys(zip.files).find((k) => k.toLowerCase() === 'report/layout');
  if (!layoutEntry) {
    return {
      status: 'ERROR',
      violations: [{ code: 'INVALID_SOURCE', location: fileName, detail: '包内缺少 Report/Layout 布局文件。' }],
      warnings,
      strippedStats: stats,
      degradedVisuals,
    };
  }

  const rawLayoutText = decodeZipText(await zip.file(layoutEntry)!.async('uint8array'));
  scanSecurityText(rawLayoutText, 'Report/Layout', violations, stats, true);

  let layoutJson: Record<string, unknown>;
  try {
    layoutJson = JSON.parse(rawLayoutText) as Record<string, unknown>;
  } catch {
    return {
      status: 'ERROR',
      violations: [{ code: 'INVALID_SOURCE', location: 'Report/Layout', detail: 'Report/Layout 不是合法 JSON。' }],
      warnings,
      strippedStats: stats,
      degradedVisuals,
    };
  }

  // Check publicCustomVisuals for non-certified HTML Content
  const pcvs = Array.isArray(layoutJson.publicCustomVisuals) ? layoutJson.publicCustomVisuals.map(String) : [];
  for (const guid of pcvs) {
    if (guid.toLowerCase().includes('htmlcontent') && guid !== HTML_CONTENT_SECURE_GUID) {
      violations.push({
        code: 'NON_CERTIFIED_HTML_VISUAL',
        location: 'Report/Layout#publicCustomVisuals',
        detail: `检测到非微软认证版 HTML 视觉对象：${guid}。`,
      });
    }
  }

  // Extract safe static resources
  const resources: NonNullable<TemplateManifest['harvestedResources']> = [];
  for (const entryName of Object.keys(zip.files)) {
    const low = entryName.toLowerCase();
    if (!low.includes('staticresources/registeredresources/')) continue;
    const ext = entryName.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_IMG_EXT.has(ext)) continue;
    const imgBytes = await zip.file(entryName)!.async('uint8array');
    if (imgBytes.byteLength > MAX_IMAGE_BYTES) {
      violations.push({
        code: 'IMAGE_TOO_LARGE',
        location: entryName,
        detail: `静态图片超过 2MB 限制（${(imgBytes.byteLength / 1024 / 1024).toFixed(2)} MB）。`,
      });
      continue;
    }
    if (ext === 'svg') {
      const svgText = new TextDecoder('utf-8').decode(imgBytes);
      scanSecurityText(svgText, entryName, violations, stats, true);
    }
    let bin = '';
    for (let i = 0; i < imgBytes.length; i++) bin += String.fromCharCode(imgBytes[i]);
    resources.push({
      name: entryName.split('/').pop()!,
      mimeType: ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`,
      base64: btoa(bin),
    });
  }

  const sections = Array.isArray(layoutJson.sections) ? (layoutJson.sections as Array<Record<string, unknown>>) : [];
  const chosenIndices =
    options.pageIndices && options.pageIndices.length > 0
      ? options.pageIndices.filter((i) => i >= 0 && i < sections.length)
      : sections.map((_, i) => i);

  const templatePages: TemplatePageDef[] = [];
  let requiresOnline = false;

  for (const pIdx of chosenIndices) {
    const sec = sections[pIdx];
    const pageW = Number(sec.width ?? 1280);
    const pageH = Number(sec.height ?? 720);
    const pageKey = `page_${pIdx + 1}`;
    const pageLabel = `布局页 ${pIdx + 1}`;

    if (sec.filters) {
      try {
        const fArr = typeof sec.filters === 'string' ? JSON.parse(sec.filters) : sec.filters;
        if (Array.isArray(fArr)) stats.filtersStripped += fArr.length;
      } catch {
        // ignore
      }
    }

    const slots: Record<string, TemplateSlotDef> = {};
    const containers = Array.isArray(sec.visualContainers) ? (sec.visualContainers as Array<Record<string, unknown>>) : [];

    for (let vIdx = 0; vIdx < containers.length; vIdx++) {
      const vc = containers[vIdx];
      let cfg: Record<string, unknown> = {};
      if (typeof vc.config === 'string') {
        try {
          cfg = JSON.parse(vc.config) as Record<string, unknown>;
        } catch {
          cfg = {};
        }
      }
      const single = (cfg.singleVisual ?? {}) as Record<string, unknown>;
      const rawType = String(single.visualType ?? 'placeholder');

      if (rawType.toLowerCase().includes('htmlcontent') && rawType !== HTML_CONTENT_SECURE_GUID) {
        violations.push({
          code: 'NON_CERTIFIED_HTML_VISUAL',
          location: `${pageKey}#v_${vIdx + 1}`,
          detail: `视觉对象使用了非认证版 HTML 视觉：${rawType}。`,
        });
      }
      if (rawType === HTML_CONTENT_SECURE_GUID) requiresOnline = true;

      // Strip all data bindings & business text
      const projections = (single.projections ?? {}) as Record<string, unknown[]>;
      for (const arr of Object.values(projections)) {
        stats.fieldBindingsStripped += Array.isArray(arr) ? arr.length : 0;
      }
      if (vc.filters) {
        try {
          const fArr = typeof vc.filters === 'string' ? JSON.parse(vc.filters) : vc.filters;
          if (Array.isArray(fArr)) stats.filtersStripped += fArr.length;
        } catch {
          // ignore
        }
      }
      if (single.objects || single.vcObjects) stats.textLiteralsStripped++;

      const { mapped, reason } = mapVisualTypeSafely(rawType, pageLabel, degradedVisuals);
      const pos = normalizeCanvasCoords(
        pageW,
        pageH,
        Number(vc.x ?? 0),
        Number(vc.y ?? 0),
        Number(vc.width ?? 200),
        Number(vc.height ?? 100),
      );

      const slotKey = `slot_${vIdx + 1}`;
      slots[slotKey] = {
        slot: slotKey,
        visualType: mapped,
        ...pos,
        defaultTitle: mapped === 'textbox' ? '标题占位' : mapped === 'card' ? 'KPI 占位' : '积木占位',
        originalVisualType: rawType !== mapped ? rawType : undefined,
        degradedReason: reason,
      };
    }

    templatePages.push({
      pageKey,
      displayName: pageLabel,
      width: 1600,
      height: 900,
      hidden: false,
      slots,
    });
  }

  if (strict && violations.length > 0) {
    return {
      status: 'BLOCKED',
      violations,
      warnings,
      strippedStats: stats,
      degradedVisuals,
    };
  }

  const baseName = sanitizeIdentifier(options.name || fileName.replace(/\.[^.]+$/, ''), 'CustomTemplate');
  const displayName = options.displayName?.trim() || `个人模板 · ${baseName}`;
  const firstPage = templatePages[0];
  if (!firstPage) {
    return {
      status: 'ERROR',
      violations: [{ code: 'INVALID_SOURCE', location: fileName, detail: '未找到可吸收的报表页面。' }],
      warnings,
      strippedStats: stats,
      degradedVisuals,
    };
  }

  const manifest: TemplateManifest = {
    id: `tpl_${baseName}_${Date.now().toString(36)}`,
    name: baseName,
    displayName,
    description: `自 ${fileName} 脱敏吸收（共 ${templatePages.length} 页，已剥离全部业务字段/文案/筛选器）。`,
    source: 'harvested',
    canvas: { width: 1600, height: 900 },
    requiresOnlineVisualFirstLoad: requiresOnline,
    tags: ['个人吸收', `${templatePages.length}页`, ...(requiresOnline ? ['HTML增强'] : ['纯原生离线'])],
    slots: firstPage.slots,
    pages: templatePages,
    harvestedResources: resources.length > 0 ? resources : undefined,
    harvestedWarnings: degradedVisuals.map((d) => `${d.page}: ${d.originalType} → ${d.mappedTo}`),
    createdAt: new Date().toISOString(),
  };

  if (degradedVisuals.length > 0) {
    warnings.push(`有 ${degradedVisuals.length} 个非内置视觉对象已安全降级映射或转为占位积木。`);
  }

  return {
    status: 'PASS',
    template: manifest,
    violations,
    warnings,
    strippedStats: stats,
    degradedVisuals,
  };
}

export function harvestTemplateFromPbip(
  projectName: string,
  files: Map<string, string | Uint8Array>,
  options: { name?: string; displayName?: string; pageIndices?: number[]; strict?: boolean } = {},
): HarvestResult {
  const strict = options.strict ?? true;
  const violations: HarvestViolation[] = [];
  const warnings: string[] = [];
  const stats = emptyStats();
  const degradedVisuals: HarvestResult['degradedVisuals'] = [];

  for (const [path, raw] of files.entries()) {
    if (typeof raw !== 'string') continue;
    if (path.endsWith('.json') || path.endsWith('.svg')) {
      scanSecurityText(raw, path, violations, stats, true);
    }
    if (path.endsWith('/definition/report.json')) {
      try {
        const rJson = JSON.parse(raw) as { publicCustomVisuals?: string[] };
        for (const guid of rJson.publicCustomVisuals ?? []) {
          if (guid.toLowerCase().includes('htmlcontent') && guid !== HTML_CONTENT_SECURE_GUID) {
            violations.push({
              code: 'NON_CERTIFIED_HTML_VISUAL',
              location: path,
              detail: `检测到非认证 HTML 视觉对象：${guid}。`,
            });
          }
        }
      } catch {
        // ignore
      }
    }
  }

  const pageEntries = [...files.entries()].filter(([k]) => /\/definition\/pages\/[^/]+\/page\.json$/.test(k));
  const chosen =
    options.pageIndices && options.pageIndices.length > 0
      ? options.pageIndices.map((i) => pageEntries[i]).filter(Boolean)
      : pageEntries;

  const templatePages: TemplatePageDef[] = [];
  let requiresOnline = false;

  chosen.forEach(([pagePath, pageRaw], idx) => {
    if (typeof pageRaw !== 'string') return;
    const pj = JSON.parse(pageRaw) as { name?: string; width?: number; height?: number; visibility?: string };
    const pageId = pagePath.split('/').slice(-2, -1)[0];
    const pageKey = `page_${idx + 1}`;
    const pageW = pj.width ?? 1600;
    const pageH = pj.height ?? 900;

    const slots: Record<string, TemplateSlotDef> = {};
    const visEntries = [...files.entries()].filter(
      ([k]) => k.includes(`/definition/pages/${pageId}/visuals/`) && k.endsWith('/visual.json'),
    );

    visEntries.forEach(([, vRaw], vIdx) => {
      if (typeof vRaw !== 'string') return;
      const vj = JSON.parse(vRaw) as {
        position?: { x?: number; y?: number; width?: number; height?: number };
        visual?: {
          visualType?: string;
          query?: { queryState?: Record<string, { projections?: unknown[] }> };
          objects?: unknown;
        };
      };
      const rawType = vj.visual?.visualType ?? 'placeholder';
      if (rawType.toLowerCase().includes('htmlcontent') && rawType !== HTML_CONTENT_SECURE_GUID) {
        violations.push({
          code: 'NON_CERTIFIED_HTML_VISUAL',
          location: `${pageKey}#v_${vIdx + 1}`,
          detail: `检测到非认证 HTML 视觉对象：${rawType}。`,
        });
      }
      if (rawType === HTML_CONTENT_SECURE_GUID) requiresOnline = true;

      for (const node of Object.values(vj.visual?.query?.queryState ?? {})) {
        stats.fieldBindingsStripped += Array.isArray(node.projections) ? node.projections.length : 0;
      }
      if (vj.visual?.objects) stats.textLiteralsStripped++;

      const { mapped, reason } = mapVisualTypeSafely(rawType, `布局页 ${idx + 1}`, degradedVisuals);
      const pos = normalizeCanvasCoords(
        pageW,
        pageH,
        vj.position?.x ?? 0,
        vj.position?.y ?? 0,
        vj.position?.width ?? 200,
        vj.position?.height ?? 100,
      );
      const slotKey = `slot_${vIdx + 1}`;
      slots[slotKey] = {
        slot: slotKey,
        visualType: mapped,
        ...pos,
        defaultTitle: mapped === 'textbox' ? '标题占位' : mapped === 'card' ? 'KPI 占位' : '积木占位',
        originalVisualType: rawType !== mapped ? rawType : undefined,
        degradedReason: reason,
      };
    });

    templatePages.push({
      pageKey,
      displayName: `布局页 ${idx + 1}`,
      width: 1600,
      height: 900,
      hidden: pj.visibility === 'HiddenInViewMode',
      slots,
    });
  });

  if (strict && violations.length > 0) {
    return { status: 'BLOCKED', violations, warnings, strippedStats: stats, degradedVisuals };
  }

  const baseName = sanitizeIdentifier(options.name || projectName, 'CustomTemplate');
  const firstPage = templatePages[0];
  if (!firstPage) {
    return {
      status: 'ERROR',
      violations: [{ code: 'INVALID_SOURCE', location: projectName, detail: '未找到任何页面可吸收。' }],
      warnings,
      strippedStats: stats,
      degradedVisuals,
    };
  }

  return {
    status: 'PASS',
    template: {
      id: `tpl_${baseName}_${Date.now().toString(36)}`,
      name: baseName,
      displayName: options.displayName?.trim() || `个人模板 · ${baseName}`,
      description: `自 ${projectName}.pbip 脱敏吸收（共 ${templatePages.length} 页）。`,
      source: 'harvested',
      canvas: { width: 1600, height: 900 },
      requiresOnlineVisualFirstLoad: requiresOnline,
      tags: ['个人吸收', `${templatePages.length}页`, ...(requiresOnline ? ['HTML增强'] : ['纯原生离线'])],
      slots: firstPage.slots,
      pages: templatePages,
      harvestedWarnings: degradedVisuals.map((d) => `${d.page}: ${d.originalType} → ${d.mappedTo}`),
      createdAt: new Date().toISOString(),
    },
    violations,
    warnings,
    strippedStats: stats,
    degradedVisuals,
  };
}

export async function exportTemplatePackageZip(tpl: TemplateManifest): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('template_manifest.json', JSON.stringify(tpl, null, 2));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function importTemplatePackageZip(bytes: Uint8Array): Promise<TemplateManifest> {
  const zip = await JSZip.loadAsync(bytes);
  const entry = zip.file('template_manifest.json');
  if (!entry) throw new Error('模板包缺少 template_manifest.json');
  const text = await entry.async('string');
  const parsed = JSON.parse(text) as TemplateManifest;
  if (!parsed.id || !parsed.slots) throw new Error('模板清单格式不合法');
  return { ...parsed, source: 'harvested' };
}
