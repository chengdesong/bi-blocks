import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDemoWorkbookBuffer } from '../src/engine/demoData';

const CLI_BIN = path.resolve(process.cwd(), 'dist-cli', 'bi-blocks.mjs');

function runCli(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(process.execPath, [CLI_BIN, ...args], {
      encoding: 'utf8',
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err: unknown) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return {
      status: e.status ?? 1,
      stdout: typeof e.stdout === 'string' ? e.stdout : '',
      stderr: typeof e.stderr === 'string' ? e.stderr : '',
    };
  }
}

describe('bi-blocks standalone CLI', () => {
  let tmpDir: string;
  let dirtyXlsx: string;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'biblocks-cli-'));
    dirtyXlsx = path.join(tmpDir, 'dirty_sample.xlsx');
    fs.writeFileSync(dirtyXlsx, createDemoWorkbookBuffer('en'));
  });

  afterAll(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('demo generates a valid PBIP project directory with en-US culture', () => {
    const demoDir = path.join(tmpDir, 'DemoProj');
    const res = runCli(['demo', '--out', demoDir, '--name', 'DemoProj', '--lang', 'en']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Static structure passed');
    expect(fs.existsSync(path.join(demoDir, 'DemoProj.pbip'))).toBe(true);
    expect(fs.existsSync(path.join(demoDir, 'DemoProj.SemanticModel', 'definition', 'cultures', 'en-US.tmdl'))).toBe(true);
  });

  it('validate passes cleanly on generated project and fails with G-TMDL-01 when culture file is removed', () => {
    const demoDir = path.join(tmpDir, 'DemoProj');
    const okRes = runCli(['validate', demoDir, '--json']);
    expect(okRes.status).toBe(0);
    const okJson = JSON.parse(okRes.stdout) as { status: string; errorCount: number; warningCount: number };
    expect(okJson.status).toBe('PASS');
    expect(okJson.errorCount).toBe(0);

    // Corrupt a copy by dropping cultures/en-US.tmdl
    const cultureFile = path.join(demoDir, 'DemoProj.SemanticModel', 'definition', 'cultures', 'en-US.tmdl');
    const backup = fs.readFileSync(cultureFile, 'utf8');
    fs.rmSync(cultureFile, { force: true });
    try {
      const badRes = runCli(['validate', demoDir, '--json']);
      expect(badRes.status).toBe(1);
      const badJson = JSON.parse(badRes.stdout) as {
        status: string;
        findings: Array<{ ruleId: string }>;
      };
      expect(badJson.status).toBe('FAIL');
      expect(badJson.findings.some((f) => f.ruleId === 'G-TMDL-01')).toBe(true);
    } finally {
      fs.writeFileSync(cultureFile, backup, 'utf8');
    }
  });

  it('dissect parses pages and DAX measures from PBIP directory as JSON', () => {
    const demoDir = path.join(tmpDir, 'DemoProj');
    const res = runCli(['dissect', demoDir, '--format', 'json']);
    expect(res.status).toBe(0);
    const report = JSON.parse(res.stdout) as {
      stats: { pageCount: number; measureCount: number; tableCount: number };
      pages: unknown[];
      measures: unknown[];
    };
    expect(report.stats.pageCount).toBeGreaterThanOrEqual(2);
    expect(report.stats.measureCount).toBeGreaterThan(0);
    expect(report.pages.length).toBeGreaterThanOrEqual(2);
    expect(report.measures.length).toBeGreaterThan(0);
  });

  it('profile detects dirty-data issues on a dirty Excel workbook', () => {
    const res = runCli(['profile', dirtyXlsx, '--json']);
    expect(res.status).toBe(0);
    const plan = JSON.parse(res.stdout) as {
      tables: Array<{ issues: Array<{ type: string }> }>;
    };
    expect(plan.tables.length).toBe(3);
    const issueTypes = new Set(plan.tables.flatMap((t) => t.issues.map((i) => i.type)));
    expect(issueTypes.has('header_offset')).toBe(true);
    expect(issueTypes.has('merged_cells')).toBe(true);
    expect(issueTypes.has('subtotal_rows')).toBe(true);
    expect(issueTypes.has('wide_period_columns')).toBe(true);
  });

  it('build compiles dirty Excel workbook into a PBIP directory that passes validate', () => {
    const builtDir = path.join(tmpDir, 'BuiltProj');
    const buildRes = runCli([
      'build',
      dirtyXlsx,
      '--out',
      builtDir,
      '--name',
      'BuiltProj',
      '--template',
      'executive_overview,variance_diagnosis',
      '--theme',
      'emerald_ledger',
      '--culture',
      'en-US',
      '--data-mode',
      'inline',
    ]);
    expect(buildRes.status).toBe(0);
    expect(fs.existsSync(path.join(builtDir, 'BuiltProj.pbip'))).toBe(true);

    const valRes = runCli(['validate', builtDir, '--json']);
    expect(valRes.status).toBe(0);
    const report = JSON.parse(valRes.stdout) as { status: string; errorCount: number };
    expect(report.status).toBe('PASS');
    expect(report.errorCount).toBe(0);
  });

  it('build --merge-folder compiles a folder of CSVs into a Folder.Files PBIP project passing --strict', () => {
    const folderDir = path.join(tmpDir, 'monthly_csvs');
    fs.mkdirSync(folderDir, { recursive: true });
    fs.writeFileSync(path.join(folderDir, '2025-01.csv'), 'Date,Region,Revenue\n2025-01-15,North,1000\n', 'utf8');
    fs.writeFileSync(path.join(folderDir, '2025-02.csv'), 'Date,Region,Revenue\n2025-02-15,South,1500\n', 'utf8');
    fs.writeFileSync(path.join(folderDir, '~$lock.csv'), 'ignored', 'utf8');

    const outDir = path.join(tmpDir, 'FolderCliProj');
    const buildRes = runCli([
      'build',
      folderDir,
      '--merge-folder',
      '--pattern',
      'csv',
      '--source-col',
      'SourceFile',
      '--out',
      outDir,
      '--name',
      'FolderCliProj',
      '--strict',
    ]);
    expect(buildRes.status).toBe(0);
    expect(fs.existsSync(path.join(outDir, 'FolderCliProj.pbip'))).toBe(true);
    const exprPath = path.join(outDir, 'FolderCliProj.SemanticModel', 'definition', 'expressions.tmdl');
    expect(fs.existsSync(exprPath)).toBe(true);
    expect(fs.readFileSync(exprPath, 'utf8')).toContain('expression DataFolder');

    const valRes = runCli(['validate', outDir, '--strict', '--json']);
    expect(valRes.status).toBe(0);
    const report = JSON.parse(valRes.stdout) as { status: string; errorCount: number; warningCount: number };
    expect(report.status).toBe('PASS');
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
  });
});
