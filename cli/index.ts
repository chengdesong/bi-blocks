import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import JSZip from 'jszip';
import { compileProjectBundle } from '../src/engine/compiler';
import { createDemoRawSheets, getDemoMeta } from '../src/engine/demoData';
import {
  dissectPbipFiles,
  dissectPbixOrPbitArchive,
  exportDaxToCsv,
  exportDaxToMarkdown,
} from '../src/engine/dissector';
import { runStaticGates } from '../src/engine/gates';
import { mergeFolderFilesToSheet } from '../src/engine/folderMerger';
import {
  applyCleaningStepsToRows,
  buildHeuristicBlueprint,
  profileRawSheets,
  profileUploadedFiles,
  sanitizeIdentifier,
} from '../src/engine/profiler';
import type { TableSourceMeta } from '../src/types/connectors';
import { BUILTIN_TEMPLATES } from '../src/engine/templates';
import { BUILTIN_THEMES } from '../src/engine/themes';
import type {
  AppLocale,
  CleanedTableData,
  CleaningPlan,
  DataExportMode,
  GateReport,
  ModelCulture,
  RawSheetData,
} from '../src/types/blueprint';
import type { DissectReport } from '../src/types/dissector';

const CLI_VERSION = '2.1.0';
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.ico',
  '.icns',
  '.pdf',
  '.gif',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
]);

class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | boolean>;
}

function parseArgs(argv: string[], valueFlags: Set<string>): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        flags.set(key, val);
        continue;
      }
      const key = token.slice(2);
      if (valueFlags.has(key)) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          throw new CliError(`Option --${key} requires a value.`);
        }
        flags.set(key, next);
        i++;
      } else {
        flags.set(key, true);
      }
      continue;
    }
    if (token.startsWith('-') && token.length === 2) {
      const short = token.slice(1);
      flags.set(short, true);
      continue;
    }
    positionals.push(token);
  }
  return { positionals, flags };
}

function getStringFlag(flags: Map<string, string | boolean>, key: string): string | undefined {
  const val = flags.get(key);
  return typeof val === 'string' ? val : undefined;
}

function printHelp(): void {
  const lines = [
    `bi-blocks v${CLI_VERSION} — Open-source offline Power BI (PBIP/TMDL/PBIR) studio, compiler & linter`,
    '',
    'Usage:',
    '  bi-blocks <command> [options]',
    '',
    'Commands:',
    '  demo --out <dir|zip> [--lang en|zh] [--data-mode inline|local]',
    '       [--template <id,...>] [--theme <id>] [--name <ProjectName>]',
    '      Generate a sample PBIP project (directory or .zip) and run G1 static gates.',
    '',
    '  profile <file...|dir> [--merge-folder] [--pattern all|xlsx|csv] [--source-col <col>]',
    '          [--sheet <name>] [--json] [--out <plan.json>]',
    '      Profile .xlsx/.xls/.csv files (or merge a folder), detect 7 dirty-data issues & Star Schema roles.',
    '',
    '  build <file...|dir> --out <dir|zip> [--merge-folder] [--pattern all|xlsx|csv] [--source-col <col>]',
    '        [--sheet <name>] [--name <ProjectName>] [--template <id,...>]',
    '        [--theme <id>] [--culture en-US|zh-CN] [--data-mode inline|local] [--strict]',
    '      Profile -> clean -> build heuristic Star Schema -> compile TMDL/PBIR -> G1 gates.',
    '',
    '  validate <pbip-dir-or-zip> [--json] [--strict]',
    '      Run G1 static quality gates on a PBIP directory or ZIP archive.',
    '',
    '  dissect <path-to-pbip-dir-pbit-or-pbix> [--format md|json|csv] [--out <file>]',
    '      Dissect pages, visuals, relationships, M sources & DAX without Power BI Desktop.',
    '',
    'Global options:',
    '  -h, --help     Show this help message',
    '  -v, --version  Show CLI version',
    '',
    `Templates: ${BUILTIN_TEMPLATES.map((t) => t.id).join(', ')}`,
    `Themes:    ${BUILTIN_THEMES.map((t) => t.id).join(', ')}`,
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function parseDataMode(raw: string | undefined): DataExportMode {
  if (!raw || raw === 'inline' || raw === 'inline_embedded') return 'inline_embedded';
  if (raw === 'local' || raw === 'local_folder') return 'local_folder';
  throw new CliError(`Invalid --data-mode "${raw}". Expected "inline" or "local".`);
}

function parseTemplates(raw: string | undefined, defaultIds: string[]): string[] {
  if (!raw) return defaultIds;
  const ids = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) return defaultIds;
  const valid = new Set(BUILTIN_TEMPLATES.map((t) => t.id));
  for (const id of ids) {
    if (!valid.has(id)) {
      throw new CliError(`Unknown template "${id}". Valid templates: ${[...valid].join(', ')}`);
    }
  }
  return ids;
}

function parseTheme(raw: string | undefined): string {
  if (!raw) return 'ocean_slate';
  const valid = new Set(BUILTIN_THEMES.map((t) => t.id));
  if (!valid.has(raw)) {
    throw new CliError(`Unknown theme "${raw}". Valid themes: ${[...valid].join(', ')}`);
  }
  return raw;
}

function parseCulture(raw: string | undefined): ModelCulture {
  if (!raw || raw === 'en-US') return 'en-US';
  if (raw === 'zh-CN') return 'zh-CN';
  throw new CliError(`Invalid --culture "${raw}". Expected "en-US" or "zh-CN".`);
}

function parseLocale(raw: string | undefined): AppLocale {
  if (!raw || raw === 'en') return 'en';
  if (raw === 'zh') return 'zh';
  throw new CliError(`Invalid --lang "${raw}". Expected "en" or "zh".`);
}

function buildCleanedMap(
  plan: CleaningPlan,
  rawTables: Record<string, RawSheetData>,
): Record<string, CleanedTableData> {
  const map: Record<string, CleanedTableData> = {};
  for (const tbl of plan.tables) {
    const raw = rawTables[tbl.id];
    if (!raw) continue;
    const cleaned = applyCleaningStepsToRows(raw, tbl.cleaningSteps, tbl.roleHint);
    map[tbl.id] = {
      tableId: tbl.id,
      tableName: tbl.name,
      fileName: tbl.fileName,
      sheetName: tbl.sheetName,
      role: tbl.roleHint,
      columns: cleaned.columns,
      rows: cleaned.rows,
      beforePreview: cleaned.beforePreview,
      afterPreview: cleaned.afterPreview,
      originalRowCount: raw.matrix.length,
      cleanedRowCount: cleaned.rows.length,
      removedSubtotalCount: cleaned.removedSubtotalCount,
      deduplicatedCount: cleaned.deduplicatedCount,
    };
  }
  return map;
}

function writeBundleOutput(
  outPath: string,
  files: Map<string, string | Uint8Array>,
  zipBytes: Uint8Array,
): string {
  const resolved = path.resolve(outPath);
  if (resolved.toLowerCase().endsWith('.zip')) {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, zipBytes);
    return resolved;
  }
  fs.mkdirSync(resolved, { recursive: true });
  for (const [relPath, content] of files.entries()) {
    const dest = path.join(resolved, ...relPath.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (typeof content === 'string') {
      fs.writeFileSync(dest, content, 'utf8');
    } else {
      fs.writeFileSync(dest, content);
    }
  }
  return resolved;
}

function isBinaryPath(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return BINARY_EXTENSIONS.has(ext);
}

function readDirectoryFilesMap(dirPath: string): Map<string, string | Uint8Array> {
  const resolved = path.resolve(dirPath);
  const files = new Map<string, string | Uint8Array>();
  const dirBase = path.basename(resolved);
  const needsPrefix = dirBase.endsWith('.SemanticModel') || dirBase.endsWith('.Report');

  function walk(currentDir: string, relPrefix: string): void {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.DS_Store') {
        continue;
      }
      const abs = path.join(currentDir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(abs, rel);
      } else if (entry.isFile()) {
        if (isBinaryPath(entry.name)) {
          files.set(rel, new Uint8Array(fs.readFileSync(abs)));
        } else {
          // Preserve UTF-8 BOM if present so G-ENC-01 catches it.
          files.set(rel, fs.readFileSync(abs, 'utf8'));
        }
      }
    }
  }

  walk(resolved, needsPrefix ? dirBase : '');
  return files;
}

async function readZipFilesMap(zipPath: string): Promise<Map<string, string | Uint8Array>> {
  const bytes = new Uint8Array(fs.readFileSync(path.resolve(zipPath)));
  const zip = await JSZip.loadAsync(bytes);
  const files = new Map<string, string | Uint8Array>();

  for (const [entryPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const norm = entryPath.replace(/\\/g, '/').replace(/^\.\//, '');
    if (isBinaryPath(norm)) {
      files.set(norm, await entry.async('uint8array'));
    } else {
      const rawBytes = await entry.async('uint8array');
      // Decode UTF-8 without stripping BOM so G-ENC-01 catches BOM-prefixed entries.
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(rawBytes);
      files.set(norm, text);
    }
  }
  return files;
}

function readFolderDataFiles(dirPath: string): {
  folderName: string;
  files: Array<{ name: string; bytes: Uint8Array }>;
} {
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new CliError(`Expected a directory for --merge-folder: ${dirPath}`);
  }
  const files: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (entry.name.startsWith('~$') || entry.name.startsWith('._') || entry.name === '.DS_Store') {
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (ext !== '.xlsx' && ext !== '.xls' && ext !== '.csv') continue;
    files.push({
      name: entry.name,
      bytes: new Uint8Array(fs.readFileSync(path.join(resolved, entry.name))),
    });
  }
  return { folderName: path.basename(resolved), files };
}

function parseFilePattern(raw: string | undefined): 'all' | 'xlsx' | 'csv' {
  if (!raw || raw === 'all') return 'all';
  if (raw === 'xlsx' || raw === 'csv') return raw;
  throw new CliError(`Invalid --pattern "${raw}". Expected "all", "xlsx", or "csv".`);
}

function readInputDataFiles(filePaths: string[]): Array<{ name: string; bytes: Uint8Array }> {
  if (filePaths.length === 0) {
    throw new CliError('At least one input file (.xlsx, .xls, or .csv) is required.');
  }
  const results: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const fp of filePaths) {
    const resolved = path.resolve(fp);
    if (!fs.existsSync(resolved)) {
      throw new CliError(`Input file not found: ${fp}`);
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new CliError(`Input path is not a file: ${fp}`);
    }
    const ext = path.extname(resolved).toLowerCase();
    if (ext !== '.xlsx' && ext !== '.xls' && ext !== '.csv') {
      throw new CliError(`Unsupported file format "${ext}" for "${fp}". Expected .xlsx, .xls, or .csv.`);
    }
    results.push({
      name: path.basename(resolved),
      bytes: new Uint8Array(fs.readFileSync(resolved)),
    });
  }
  return results;
}

function formatGateReport(report: GateReport, target: string): string {
  const lines: string[] = [
    `[BI Blocks Validate] ${target}`,
    `Status:   ${report.status}`,
    `Label:    ${report.deliveryLabel}`,
    `Files:    ${report.checkedFiles}`,
    `Errors:   ${report.errorCount}  Warnings: ${report.warningCount}`,
  ];
  if (report.findings.length > 0) {
    lines.push('', 'Findings:');
    for (const f of report.findings) {
      lines.push(`  [${f.severity.toUpperCase()}] ${f.ruleId}  ${f.file}`);
      lines.push(`      ${f.message}`);
    }
  }
  return lines.join('\n');
}

function formatDissectMarkdown(report: DissectReport): string {
  const parts: string[] = [exportDaxToMarkdown(report)];

  if (report.pages.length > 0) {
    parts.push('', '## Pages & Visuals', '');
    for (const p of report.pages) {
      parts.push(`- **${p.displayName}** (\`${p.name}\`) — ${p.visuals.length} visuals (${p.width}×${p.height}${p.hidden ? ', hidden' : ''})`);
    }
  }

  if (report.relationships.length > 0) {
    parts.push('', '## Relationships', '');
    for (const r of report.relationships) {
      parts.push(`- \`${r.fromTable}[${r.fromColumn}]\` -> \`${r.toTable}[${r.toColumn}]\`${r.isActive ? '' : ' (inactive)'}`);
    }
  }

  const mSources = report.tables.filter((t) => t.mExpression && t.mExpression.trim().length > 0);
  if (mSources.length > 0) {
    parts.push('', '## Power Query (M) Sources', '');
    for (const t of mSources) {
      parts.push(`### ${t.name}`, '', '```powerquery', t.mExpression!.trim(), '```', '');
    }
  }

  return `${parts.join('\n')}\n`;
}

function checkStrictPass(report: GateReport, strict: boolean): boolean {
  if (report.status !== 'PASS') return false;
  if (strict && report.warningCount > 0) return false;
  return true;
}

async function cmdDemo(argv: string[]): Promise<number> {
  const { flags } = parseArgs(argv, new Set(['out', 'lang', 'data-mode', 'template', 'theme', 'name']));
  if (flags.get('help') || flags.get('h')) {
    printHelp();
    return 0;
  }
  const out = getStringFlag(flags, 'out');
  if (!out) {
    throw new CliError('Missing required option: --out <dir|zip>');
  }

  const lang = parseLocale(getStringFlag(flags, 'lang'));
  const dataMode = parseDataMode(getStringFlag(flags, 'data-mode'));
  const themeId = parseTheme(getStringFlag(flags, 'theme'));
  const templateIds = parseTemplates(getStringFlag(flags, 'template'), [
    'executive_overview',
    'variance_diagnosis',
    'china_multiview',
  ]);
  const meta = getDemoMeta(lang);
  const projectName = sanitizeIdentifier(getStringFlag(flags, 'name') ?? meta.projectName, meta.projectName);
  const culture: ModelCulture = lang === 'zh' ? 'zh-CN' : 'en-US';

  const { plan, rawTables } = profileRawSheets(createDemoRawSheets(lang), 'demo');
  const cleanedMap = buildCleanedMap(plan, rawTables);
  const blueprint = buildHeuristicBlueprint(plan, cleanedMap, {
    projectName,
    templateIds,
    themeId,
    dataMode,
    culture,
    extractConformedDims: true,
  });

  const result = await compileProjectBundle(blueprint, cleanedMap);
  const writtenPath = writeBundleOutput(out, result.files, result.zipBytes);

  process.stdout.write(
    [
      `[BI Blocks Demo] Generated ${result.projectName}`,
      `Output:        ${writtenPath}`,
      `Culture:       ${culture}  Theme: ${themeId}  DataMode: ${dataMode}`,
      `Stats:         ${result.stats.tableCount} tables, ${result.stats.relationshipCount} rels, ${result.stats.measureCount} measures, ${result.stats.pageCount} pages, ${result.stats.visualCount} visuals, ${result.stats.fileCount} files`,
      `G1 Gate:       ${result.gateReport.status} (${result.gateReport.errorCount} errors, ${result.gateReport.warningCount} warnings)`,
      `Verification:  ${result.gateReport.deliveryLabel}`,
    ].join('\n') + '\n',
  );

  return result.gateReport.status === 'PASS' ? 0 : 1;
}

async function cmdProfile(argv: string[]): Promise<number> {
  const { positionals, flags } = parseArgs(argv, new Set(['out', 'pattern', 'source-col', 'sheet']));
  if (flags.get('help') || flags.get('h')) {
    printHelp();
    return 0;
  }
  const mergeFolder = Boolean(flags.get('merge-folder'));
  let fileCount = 0;
  let plan: CleaningPlan;

  if (mergeFolder) {
    if (positionals.length !== 1) {
      throw new CliError('Usage: bi-blocks profile <dir> --merge-folder [options]');
    }
    const { folderName, files } = readFolderDataFiles(positionals[0]);
    const merged = mergeFolderFilesToSheet(files, {
      folderName,
      filePattern: parseFilePattern(getStringFlag(flags, 'pattern')),
      sheetName: getStringFlag(flags, 'sheet'),
      sourceFileColumnName: getStringFlag(flags, 'source-col') ?? 'SourceFile',
      includeSourceFileColumn: true,
    });
    fileCount = merged.config.fileCount;
    const sourceMeta: TableSourceMeta = { kind: 'folder_merge', folderMerge: merged.config };
    ({ plan } = profileRawSheets([{ ...merged.sheet, sourceMeta }], 'folder_merge'));
  } else {
    const files = readInputDataFiles(positionals);
    fileCount = files.length;
    ({ plan } = profileUploadedFiles(files, 'local_files'));
  }
  const jsonOutput = `${JSON.stringify(plan, null, 2)}\n`;

  const outFile = getStringFlag(flags, 'out');
  if (outFile) {
    const resolved = path.resolve(outFile);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, jsonOutput, 'utf8');
  }

  if (flags.get('json')) {
    process.stdout.write(jsonOutput);
    return 0;
  }

  const lines: string[] = [
    `[BI Blocks Profile] ${fileCount} file(s), ${plan.tables.length} table(s) detected${mergeFolder ? ' [folder_merge]' : ''}`,
  ];
  for (const t of plan.tables) {
    lines.push(
      '',
      `Table: ${t.name} (${t.fileName} :: ${t.sheetName})`,
      `  Format: ${t.fileFormat.toUpperCase()} (${t.encoding})  Rows: ${t.rowCount}  Cols: ${t.columns.length}  Role: ${t.roleHint}`,
    );
    if (t.primaryKeyCandidate) {
      lines.push(`  Primary Key Candidate: ${t.primaryKeyCandidate}`);
    }
    if (t.issues.length === 0) {
      lines.push('  Dirty Issues: none');
    } else {
      lines.push(`  Dirty Issues (${t.issues.length}):`);
      for (const issue of t.issues) {
        lines.push(`    - [${issue.severity.toUpperCase()}] ${issue.type}: ${issue.title} (affected: ${issue.affectedCount})`);
        if (issue.affectedColumns.length > 0) {
          lines.push(`        columns: ${issue.affectedColumns.join(', ')}`);
        }
      }
    }
  }
  if (outFile) {
    lines.push('', `Saved cleaning plan JSON: ${path.resolve(outFile)}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

async function cmdBuild(argv: string[]): Promise<number> {
  const { positionals, flags } = parseArgs(
    argv,
    new Set(['out', 'name', 'template', 'theme', 'culture', 'data-mode', 'pattern', 'source-col', 'sheet']),
  );
  if (flags.get('help') || flags.get('h')) {
    printHelp();
    return 0;
  }
  const out = getStringFlag(flags, 'out');
  if (!out) {
    throw new CliError('Missing required option: --out <dir|zip>');
  }

  const mergeFolder = Boolean(flags.get('merge-folder'));
  const culture = parseCulture(getStringFlag(flags, 'culture'));
  const dataMode = parseDataMode(getStringFlag(flags, 'data-mode') ?? (mergeFolder ? 'local' : undefined));
  const themeId = parseTheme(getStringFlag(flags, 'theme'));
  const templateIds = parseTemplates(getStringFlag(flags, 'template'), ['executive_overview']);
  const strict = Boolean(flags.get('strict'));

  let plan: CleaningPlan;
  let rawTables: Record<string, RawSheetData>;
  let baseName: string;

  if (mergeFolder) {
    if (positionals.length !== 1) {
      throw new CliError('Usage: bi-blocks build <dir> --merge-folder --out <dir|zip> [options]');
    }
    const { folderName, files } = readFolderDataFiles(positionals[0]);
    const merged = mergeFolderFilesToSheet(files, {
      folderName,
      filePattern: parseFilePattern(getStringFlag(flags, 'pattern')),
      sheetName: getStringFlag(flags, 'sheet'),
      sourceFileColumnName: getStringFlag(flags, 'source-col') ?? 'SourceFile',
      includeSourceFileColumn: true,
    });
    const sourceMeta: TableSourceMeta = { kind: 'folder_merge', folderMerge: merged.config };
    ({ plan, rawTables } = profileRawSheets([{ ...merged.sheet, sourceMeta }], 'folder_merge'));
    baseName = folderName;
  } else {
    const files = readInputDataFiles(positionals);
    baseName = path.basename(positionals[0], path.extname(positionals[0]));
    ({ plan, rawTables } = profileUploadedFiles(files, 'local_files'));
  }

  const projectName = sanitizeIdentifier(getStringFlag(flags, 'name') ?? baseName, 'BI_Blocks_Report');
  if (plan.tables.length === 0) {
    throw new CliError('No usable sheets/tables found in the provided input file(s).');
  }

  const cleanedMap = buildCleanedMap(plan, rawTables);
  const blueprint = buildHeuristicBlueprint(plan, cleanedMap, {
    projectName,
    templateIds,
    themeId,
    dataMode,
    culture,
    extractConformedDims: true,
  });

  const result = await compileProjectBundle(blueprint, cleanedMap);
  const writtenPath = writeBundleOutput(out, result.files, result.zipBytes);
  const passed = checkStrictPass(result.gateReport, strict);

  process.stdout.write(
    [
      `[BI Blocks Build] ${result.projectName}`,
      `Output:        ${writtenPath}`,
      `Culture:       ${culture}  Theme: ${themeId}  DataMode: ${dataMode}`,
      `Stats:         ${result.stats.tableCount} tables, ${result.stats.relationshipCount} rels, ${result.stats.measureCount} measures, ${result.stats.pageCount} pages, ${result.stats.visualCount} visuals, ${result.stats.fileCount} files`,
      `G1 Gate:       ${result.gateReport.status} (${result.gateReport.errorCount} errors, ${result.gateReport.warningCount} warnings)${strict ? ' [strict]' : ''}`,
      `Verification:  ${result.gateReport.deliveryLabel}`,
    ].join('\n') + '\n',
  );

  if (result.gateReport.findings.length > 0) {
    process.stdout.write('\nFindings:\n');
    for (const f of result.gateReport.findings) {
      process.stdout.write(`  [${f.severity.toUpperCase()}] ${f.ruleId}  ${f.file}: ${f.message}\n`);
    }
  }

  return passed ? 0 : 1;
}

async function cmdValidate(argv: string[]): Promise<number> {
  const { positionals, flags } = parseArgs(argv, new Set());
  if (flags.get('help') || flags.get('h')) {
    printHelp();
    return 0;
  }
  const target = positionals[0];
  if (!target) {
    throw new CliError('Missing target path: bi-blocks validate <pbip-dir-or-zip>');
  }
  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) {
    throw new CliError(`Target path not found: ${target}`);
  }

  const stat = fs.statSync(resolved);
  let files: Map<string, string | Uint8Array>;
  if (stat.isDirectory()) {
    files = readDirectoryFilesMap(resolved);
  } else if (resolved.toLowerCase().endsWith('.zip')) {
    files = await readZipFilesMap(resolved);
  } else {
    throw new CliError(`Expected a PBIP directory or .zip archive, got: ${target}`);
  }

  const strict = Boolean(flags.get('strict'));
  const report = runStaticGates(files, { locale: 'en' });
  const passed = checkStrictPass(report, strict);

  if (flags.get('json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatGateReport(report, target)}\n`);
  }
  return passed ? 0 : 1;
}

async function cmdDissect(argv: string[]): Promise<number> {
  const { positionals, flags } = parseArgs(argv, new Set(['format', 'out']));
  if (flags.get('help') || flags.get('h')) {
    printHelp();
    return 0;
  }
  const target = positionals[0];
  if (!target) {
    throw new CliError('Missing target path: bi-blocks dissect <path-to-pbip-dir-pbit-or-pbix>');
  }
  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) {
    throw new CliError(`Target path not found: ${target}`);
  }

  const format = (getStringFlag(flags, 'format') ?? 'md').toLowerCase();
  if (format !== 'md' && format !== 'json' && format !== 'csv') {
    throw new CliError(`Invalid --format "${format}". Expected "md", "json", or "csv".`);
  }

  const stat = fs.statSync(resolved);
  let report: DissectReport;
  if (stat.isDirectory()) {
    const files = readDirectoryFilesMap(resolved);
    report = dissectPbipFiles(path.basename(resolved), files);
  } else {
    const ext = path.extname(resolved).toLowerCase();
    const baseName = path.basename(resolved);
    const bytes = new Uint8Array(fs.readFileSync(resolved));
    if (ext === '.pbix' || ext === '.pbit') {
      report = await dissectPbixOrPbitArchive(baseName, bytes);
    } else if (ext === '.zip') {
      const zip = await JSZip.loadAsync(bytes);
      const keys = Object.keys(zip.files).map((k) => k.toLowerCase());
      if (keys.some((k) => k === 'report/layout' || k === 'datamodelschema')) {
        report = await dissectPbixOrPbitArchive(baseName, bytes);
      } else {
        const files = await readZipFilesMap(resolved);
        report = dissectPbipFiles(path.basename(resolved, '.zip'), files);
      }
    } else {
      throw new CliError(`Unsupported target format "${ext}". Expected a PBIP directory, .pbix, .pbit, or .zip.`);
    }
  }

  let output: string;
  if (format === 'json') {
    output = `${JSON.stringify(report, null, 2)}\n`;
  } else if (format === 'csv') {
    output = exportDaxToCsv(report);
  } else {
    output = formatDissectMarkdown(report);
  }

  const outFile = getStringFlag(flags, 'out');
  if (outFile) {
    const dest = path.resolve(outFile);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, output, 'utf8');
    process.stdout.write(
      `[BI Blocks Dissect] ${report.sourceName} -> ${dest} (${report.stats.pageCount} pages, ${report.stats.visualCount} visuals, ${report.stats.tableCount} tables, ${report.stats.measureCount} measures)\n`,
    );
  } else {
    process.stdout.write(output);
  }
  return 0;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
    printHelp();
    process.exitCode = argv.length === 0 ? 1 : 0;
    return;
  }
  if (argv[0] === '--version' || argv[0] === '-v') {
    process.stdout.write(`${CLI_VERSION}\n`);
    return;
  }

  const [subcommand, ...rest] = argv;
  switch (subcommand) {
    case 'demo':
      process.exitCode = await cmdDemo(rest);
      break;
    case 'profile':
      process.exitCode = await cmdProfile(rest);
      break;
    case 'build':
      process.exitCode = await cmdBuild(rest);
      break;
    case 'validate':
      process.exitCode = await cmdValidate(rest);
      break;
    case 'dissect':
      process.exitCode = await cmdDissect(rest);
      break;
    default:
      throw new CliError(`Unknown command "${subcommand}". Run "bi-blocks --help" for usage.`);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
});
