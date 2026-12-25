import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { compileProjectBundle } from '../src/engine/compiler';
import { mergeFolderFilesToSheet } from '../src/engine/folderMerger';
import { buildFolderMergeM } from '../src/engine/mCleaner';
import { applyCleaningStepsToRows, buildHeuristicBlueprint, profileRawSheets } from '../src/engine/profiler';
import type { CleanedTableData } from '../src/types/blueprint';

function makeXlsxBytes(sheetName: string, rows: unknown[][]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

describe('folderMerger & Folder.Files M compilation', () => {
  it('merges CSV + XLSX, skips temp files, tracks SourceFile, and reports schema drift', () => {
    const enc = new TextEncoder();
    const csvBytes = enc.encode('Date,Region,Revenue\n2025-01-01,North,100\n2025-01-02,South,200\n');
    const xlsxBytes = makeXlsxBytes('Sales', [
      ['Date', 'Region', 'Revenue', 'Channel'],
      ['2025-02-01', 'East', 300, 'Online'],
    ]);
    const tempBytes = enc.encode('ignored');

    const res = mergeFolderFilesToSheet(
      [
        { name: '2025-01.csv', bytes: csvBytes },
        { name: '2025-02.xlsx', bytes: xlsxBytes },
        { name: '~$2025-02.xlsx', bytes: tempBytes },
        { name: '.DS_Store', bytes: tempBytes },
      ],
      { folderName: 'MonthlySales', filePattern: 'all', includeSourceFileColumn: true, sourceFileColumnName: 'SourceFile' },
    );

    expect(res.config.fileCount).toBe(2);
    expect(res.skippedFiles).toEqual(expect.arrayContaining(['~$2025-02.xlsx', '.DS_Store']));
    expect(res.config.schemaWarnings.length).toBe(1);
    expect(res.config.schemaWarnings[0]).toContain('Channel');
    expect(res.sheet.matrix[0]).toEqual(['SourceFile', 'Date', 'Region', 'Revenue', 'Channel']);
    expect(res.sheet.matrix.length).toBe(4); // header + 3 data rows
  });

  it('compiles a Folder.Files PBIP bundle that passes G1 static gates', async () => {
    const enc = new TextEncoder();
    const merged = mergeFolderFilesToSheet(
      [
        { name: 'jan.csv', bytes: enc.encode('Date,Region,Revenue\n2025-01-15,North,1500\n') },
        { name: 'feb.csv', bytes: enc.encode('Date,Region,Revenue\n2025-02-15,South,2100\n') },
      ],
      { folderName: 'SalesFolder', filePattern: 'csv' },
    );

    const { plan, rawTables } = profileRawSheets(
      [{ ...merged.sheet, sourceMeta: { kind: 'folder_merge', folderMerge: merged.config } }],
      'folder_merge',
    );
    const cleanedMap: Record<string, CleanedTableData> = {};
    for (const tbl of plan.tables) {
      const raw = rawTables[tbl.id];
      const cleaned = applyCleaningStepsToRows(raw, tbl.cleaningSteps, tbl.roleHint);
      cleanedMap[tbl.id] = {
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

    const bp = buildHeuristicBlueprint(plan, cleanedMap, {
      projectName: 'FolderMergeProj',
      templateIds: ['executive_overview'],
      themeId: 'ocean_slate',
      dataMode: 'local_folder',
      culture: 'en-US',
      extractConformedDims: true,
    });
    const mCode = buildFolderMergeM(plan.tables[0], plan.tables[0].cleaningSteps, merged.config);
    expect(mCode).toContain('Folder.Files(DataFolder)');
    expect(mCode).toContain('Table.Combine');
    expect(mCode).not.toContain('type table [');

    const bundle = await compileProjectBundle(bp, cleanedMap);
    expect(bundle.gateReport.status).toBe('PASS');
    expect(bundle.gateReport.errorCount).toBe(0);
    const exprFile = bundle.files.get('FolderMergeProj.SemanticModel/definition/expressions.tmdl');
    expect(typeof exprFile === 'string' && exprFile.includes('expression DataFolder')).toBe(true);
  });
});
