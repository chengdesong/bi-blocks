import { HTML_CONTENT_SECURE_GUID, type AppLocale, type GateFinding, type GateReport } from '../types/blueprint';

const PERSONAL_PATH_RE = /(?:[A-Za-z]:\\+Users\\+[^\\"'\s]+|\/Users\/[A-Za-z0-9._-]+\/)/i;
const SECRET_RE = /(?:Password\s*=|AccountKey\s*=|SharedAccessSignature\s*=|Bearer\s+[A-Za-z0-9\-._~+/]{12,})/i;
const FORBIDDEN_TAG_RE = /<\s*(?:script|iframe|object|embed)\b/i;
const URL_RE = /https?:\/\/[^\s'"<>\\)}\]]+/gi;
const URL_WHITELIST = [
  'https://developer.microsoft.com/json-schemas/',
  'http://developer.microsoft.com/json-schemas/',
  'http://www.w3.org/2000/svg',
  'https://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'https://www.w3.org/1999/xlink',
];
const RESERVED_VARS = new Set(['table', 'column', 'measure', 'order', 'hint', 'return', 'var', 'evaluate', 'define', 'function']);

function stripDaxStringsAndComments(expr: string): string {
  let out = '';
  let inStr = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    const next = expr[i + 1];
    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inStr) {
      if (ch === '"' && next === '"') {
        i++;
      } else if (ch === '"') {
        inStr = false;
        out += '""';
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    out += ch;
  }
  return out;
}

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Deterministic G1 static quality gate covering TMDL syntax, DAX safety, HTML whitelist,
 * personal-path/secret isolation, PBIR schema integrity, and 1600x900 zero-overlap geometry.
 */
export function runStaticGates(
  files: Map<string, string | Uint8Array>,
  options: { locale?: AppLocale } = {},
): GateReport {
  const isZh = options.locale === 'zh';
  const findings: GateFinding[] = [];
  const paths = [...files.keys()];

  // Group visual.json boxes per page
  const pageVisuals = new Map<string, Array<{ file: string; name: string; pos: { x: number; y: number; width: number; height: number } }>>();
  const pageDims = new Map<string, { width: number; height: number }>();

  for (const [filePath, raw] of files.entries()) {
    if (typeof raw !== 'string') continue;

    // UTF-8 BOM check
    if (raw.charCodeAt(0) === 0xfeff) {
      findings.push({
        ruleId: 'G-ENC-01',
        severity: 'error',
        file: filePath,
        message: isZh
          ? '文件包含 UTF-8 BOM 头，Power BI Desktop 解析要求无 BOM UTF-8。'
          : 'File contains a UTF-8 BOM; Power BI Desktop requires UTF-8 without BOM.',
      });
    }

    // Security & personal-path check
    if (PERSONAL_PATH_RE.test(raw)) {
      findings.push({
        ruleId: 'G-SEC-01',
        severity: 'error',
        file: filePath,
        message: isZh
          ? '检测到本机个人绝对路径（/Users/ 或 C:\\Users\\），存在隐私泄露与跨机失效风险。'
          : 'Detected personal absolute path (/Users/ or C:\\Users\\), which leaks privacy and breaks portability.',
      });
    }
    if (SECRET_RE.test(raw)) {
      findings.push({
        ruleId: 'G-SEC-02',
        severity: 'error',
        file: filePath,
        message: isZh ? '检测到疑似明文密码或密钥凭据。' : 'Detected possible plaintext password, token, or secret.',
      });
    }

    // Forbidden HTML tags & external URLs
    if (FORBIDDEN_TAG_RE.test(raw)) {
      findings.push({
        ruleId: 'G-HTML-02',
        severity: 'error',
        file: filePath,
        message: isZh
          ? '检测到禁用的嵌入标签（<script>/<iframe>/<object>/<embed>）。'
          : 'Detected forbidden embedded tag (<script>/<iframe>/<object>/<embed>).',
      });
    }
    const urlMatches = raw.match(URL_RE) ?? [];
    for (const url of urlMatches) {
      const ok = URL_WHITELIST.some((p) => url.toLowerCase().startsWith(p));
      if (!ok) {
        findings.push({
          ruleId: 'G-HTML-03',
          severity: 'warning',
          file: filePath,
          message: isZh ? `检测到非白名单外网地址：${url}` : `Detected non-allowlisted external URL: ${url}`,
        });
      }
    }

    // TMDL checks
    if (filePath.endsWith('/definition/model.tmdl')) {
      if (/^[ \t]+ref\s+(?:table|cultureInfo)\b/m.test(raw)) {
        findings.push({
          ruleId: 'G-TMDL-01',
          severity: 'error',
          file: filePath,
          message: isZh
            ? 'model.tmdl 中的 ref table / ref cultureInfo 必须顶格第 0 列零缩进。'
            : 'ref table / ref cultureInfo in model.tmdl must start at column 0 with zero indentation.',
        });
      }
      const cultureMatch = raw.match(/^ref\s+cultureInfo\s+([A-Za-z0-9-]+)\s*$/m);
      if (!cultureMatch) {
        findings.push({
          ruleId: 'G-TMDL-01',
          severity: 'error',
          file: filePath,
          message: isZh
            ? 'model.tmdl 缺少顶格 ref cultureInfo <culture> 声明。'
            : 'model.tmdl is missing a column-0 ref cultureInfo <culture> declaration.',
        });
      } else {
        const expectedCulture = cultureMatch[1];
        const hasPairedCulture = paths.some((p) => p.endsWith(`/definition/cultures/${expectedCulture}.tmdl`));
        if (!hasPairedCulture) {
          findings.push({
            ruleId: 'G-TMDL-01',
            severity: 'error',
            file: filePath,
            message: isZh
              ? `缺少成对的 definition/cultures/${expectedCulture}.tmdl 语言文件。`
              : `Missing paired definition/cultures/${expectedCulture}.tmdl file.`,
          });
        }
      }
    }

    if (filePath.includes('/definition/tables/') && filePath.endsWith('.tmdl')) {
      // Check every column block declares sourceColumn:
      const lines = raw.split('\n');
      let inColumn = false;
      let colName = '';
      let hasSourceCol = false;
      for (const line of lines) {
        const colMatch = line.match(/^\tcolumn\s+(.+)$/);
        if (colMatch) {
          if (inColumn && !hasSourceCol) {
            findings.push({
              ruleId: 'G-TMDL-02',
              severity: 'error',
              file: filePath,
              message: `列 ${colName} 缺少 sourceColumn: 声明。`,
            });
          }
          inColumn = true;
          colName = colMatch[1].trim();
          hasSourceCol = false;
        } else if (inColumn && /^\t(?:column|measure|partition|hierarchy|annotation)\b/.test(line)) {
          if (!hasSourceCol) {
            findings.push({
              ruleId: 'G-TMDL-02',
              severity: 'error',
              file: filePath,
              message: `列 ${colName} 缺少 sourceColumn: 声明。`,
            });
          }
          inColumn = false;
        } else if (inColumn && /^\t\tsourceColumn:/.test(line)) {
          hasSourceCol = true;
        }
      }
      if (inColumn && !hasSourceCol) {
        findings.push({
          ruleId: 'G-TMDL-02',
          severity: 'error',
          file: filePath,
          message: `列 ${colName} 缺少 sourceColumn: 声明。`,
        });
      }

      // Check invalid M type table [...]
      if (/type\s+table\s*\[/i.test(raw)) {
        findings.push({
          ruleId: 'G-M-01',
          severity: 'error',
          file: filePath,
          message: '检测到 Power BI Desktop 不兼容的 M 语法 type table [...]，请改用 #table({...}, {...}) + Table.TransformColumnTypes。',
        });
      }

      // Check DAX measures (raw /, reserved VAR)
      const measureRe = /^\tmeasure\s+('(?:''|[^'])*'|\S+)\s*=\s*([\s\S]*?)(?=\n\t\tformatString:|\n\tmeasure |\n\tcolumn |\n\tpartition |$)/gm;
      let mMatch: RegExpExecArray | null;
      while ((mMatch = measureRe.exec(raw)) !== null) {
        const mName = mMatch[1];
        let body = mMatch[2];
        if (body.startsWith('```')) {
          body = body.replace(/^```[^\n]*\n?/, '').replace(/```\s*$/, '');
        }
        const stripped = stripDaxStringsAndComments(body);
        if (/(?<![:/])\/(?![/*])/.test(stripped)) {
          findings.push({
            ruleId: 'G-DAX-01',
            severity: 'error',
            file: filePath,
            message: `度量值 ${mName} 使用了裸除号 /，请改用 DIVIDE() 避免除零异常。`,
          });
        }
        const varMatches = stripped.matchAll(/\bVAR\s+([A-Za-z_][A-Za-z0-9_]*)\b/gi);
        for (const vm of varMatches) {
          if (RESERVED_VARS.has(vm[1].toLowerCase())) {
            findings.push({
              ruleId: 'G-DAX-02',
              severity: 'error',
              file: filePath,
              message: `度量值 ${mName} 的 VAR 变量名「${vm[1]}」属于 DAX 保留字，建议加 v 前缀。`,
            });
          }
        }
      }
    }

    // PBIR report.json HTML custom visual whitelist
    if (filePath.endsWith('/definition/report.json')) {
      try {
        const rJson = JSON.parse(raw) as { publicCustomVisuals?: string[] };
        for (const guid of rJson.publicCustomVisuals ?? []) {
          if (guid.toLowerCase().includes('htmlcontent') && guid !== HTML_CONTENT_SECURE_GUID) {
            findings.push({
              ruleId: 'G-HTML-01',
              severity: 'error',
              file: filePath,
              message: `检测到非微软认证 HTML 视觉对象：${guid}，仅允许认证版 ${HTML_CONTENT_SECURE_GUID}。`,
            });
          }
        }
      } catch {
        findings.push({ ruleId: 'G-PBIR-01', severity: 'error', file: filePath, message: 'report.json 不是合法 JSON。' });
      }
    }

    // PBIR page.json & visual.json geometry checks
    const pageMatch = filePath.match(/\/definition\/pages\/([^/]+)\/page\.json$/);
    if (pageMatch) {
      try {
        const pj = JSON.parse(raw) as { width?: number; height?: number };
        pageDims.set(pageMatch[1], { width: pj.width ?? 1600, height: pj.height ?? 900 });
      } catch {
        findings.push({ ruleId: 'G-PBIR-01', severity: 'error', file: filePath, message: 'page.json 不是合法 JSON。' });
      }
    }

    const visMatch = filePath.match(/\/definition\/pages\/([^/]+)\/visuals\/([^/]+)\/visual\.json$/);
    if (visMatch) {
      try {
        const vj = JSON.parse(raw) as {
          name?: string;
          position?: { x: number; y: number; width: number; height: number };
          visual?: { visualType?: string; query?: { queryState?: Record<string, unknown> } };
        };
        const pId = visMatch[1];
        const vType = vj.visual?.visualType ?? '';
        if (vType.toLowerCase().includes('htmlcontent') && vType !== HTML_CONTENT_SECURE_GUID) {
          findings.push({
            ruleId: 'G-HTML-01',
            severity: 'error',
            file: filePath,
            message: `视觉对象使用了非认证 HTML 视觉：${vType}。`,
          });
        }
        if (vType === HTML_CONTENT_SECURE_GUID) {
          const qs = vj.visual?.query?.queryState ?? {};
          if (!('content' in qs)) {
            findings.push({
              ruleId: 'G-HTML-04',
              severity: 'error',
              file: filePath,
              message: 'HTML Content Secure 视觉对象未绑定 content 角色，会导致页面静默空白。',
            });
          }
        }
        if (vj.position) {
          const list = pageVisuals.get(pId) ?? [];
          list.push({ file: filePath, name: vj.name ?? visMatch[2], pos: vj.position });
          pageVisuals.set(pId, list);
        }
      } catch {
        findings.push({ ruleId: 'G-PBIR-01', severity: 'error', file: filePath, message: 'visual.json 不是合法 JSON。' });
      }
    }
  }

  // Geometry overlap & bounds verification per page
  for (const [pId, visuals] of pageVisuals.entries()) {
    const dim = pageDims.get(pId) ?? { width: 1600, height: 900 };
    for (const v of visuals) {
      if (v.pos.x < 0 || v.pos.y < 0 || v.pos.x + v.pos.width > dim.width + 1 || v.pos.y + v.pos.height > dim.height + 1) {
        findings.push({
          ruleId: 'G-GEO-02',
          severity: 'warning',
          file: v.file,
          message: `视觉对象 ${v.name} 超出画布边界（${dim.width}×${dim.height}）。`,
        });
      }
    }
    for (let i = 0; i < visuals.length; i++) {
      for (let j = i + 1; j < visuals.length; j++) {
        if (boxesOverlap(visuals[i].pos, visuals[j].pos)) {
          findings.push({
            ruleId: 'G-GEO-01',
            severity: 'error',
            file: visuals[i].file,
            message: `页面 ${pId} 内视觉对象 ${visuals[i].name} 与 ${visuals[j].name} 存在坐标重叠。`,
          });
        }
      }
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const status: GateReport['status'] = errorCount === 0 ? 'PASS' : 'FAIL';

  return {
    scope: 'G1_STATIC_ONLY',
    status,
    deliveryLabel:
      status === 'PASS'
        ? isZh
          ? '结构校验通过（待 Power BI Desktop 打开验证）'
          : 'Static structure passed (verify in Power BI Desktop)'
        : isZh
          ? `校验未通过（${errorCount} 项阻断错误）`
          : `Validation failed (${errorCount} blocking errors)`,
    errorCount,
    warningCount,
    checkedFiles: paths.length,
    findings,
  };
}
