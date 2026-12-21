import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { createDemoWorkbookBuffer, DEMO_FILE_NAME } from '../src/engine/demoData';
import { profileUploadedFiles, applyCleaningStepsToRows, buildHeuristicBlueprint } from '../src/engine/profiler';
import { compileProjectBundle } from '../src/engine/compiler';
import {
  dissectPbipFiles,
  dissectPbixOrPbitArchive,
  exportDaxToCsv,
  exportDaxToMarkdown,
} from '../src/engine/dissector';
import {
  exportTemplatePackageZip,
  harvestTemplateFromArchive,
  harvestTemplateFromPbip,
  importTemplatePackageZip,
} from '../src/engine/harvester';
import type { CleanedTableData } from '../src/types/blueprint';

function encodeUtf16LeWithBom(text: string): Uint8Array {
  const buf = new Uint8Array(2 + text.length * 2);
  buf[0] = 0xff;
  buf[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    buf[2 + i * 2] = code & 0xff;
    buf[2 + i * 2 + 1] = code >> 8;
  }
  return buf;
}

describe('dissector & sanitized template harvester', () => {
  it('round-trips a compiled PBIP project through dissector and harvester with 0 violations', async () => {
    const bytes = createDemoWorkbookBuffer();
    const { plan, rawTables } = profileUploadedFiles([{ name: DEMO_FILE_NAME, bytes }]);
    const cleanedMap: Record<string, CleanedTableData> = {};
    for (const tbl of plan.tables) {
      const cleaned = applyCleaningStepsToRows(rawTables[tbl.id], tbl.cleaningSteps, tbl.roleHint);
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
        originalRowCount: tbl.rowCount,
        cleanedRowCount: cleaned.rows.length,
        removedSubtotalCount: cleaned.removedSubtotalCount,
        deduplicatedCount: cleaned.deduplicatedCount,
      };
    }
    const bp = buildHeuristicBlueprint(plan, cleanedMap, {
      projectName: 'RoundTripDemo',
      templateIds: ['executive_overview'],
      dataMode: 'inline_embedded',
    });
    const compiled = await compileProjectBundle(bp, cleanedMap);

    const dissected = dissectPbipFiles('RoundTripDemo', compiled.files);
    expect(dissected.stats.pageCount).toBe(1);
    expect(dissected.stats.measureCount).toBeGreaterThanOrEqual(4);
    expect(dissected.gateReport?.status).toBe('PASS');

    const md = exportDaxToMarkdown(dissected);
    const csv = exportDaxToCsv(dissected);
    expect(md).toContain('# RoundTripDemo');
    expect(csv).toContain('DAX表达式');

    // Harvest & re-export package
    const harvest = harvestTemplateFromPbip('RoundTripDemo', compiled.files, {
      name: 'MyExecLayout',
      displayName: '我的总览版式',
    });
    expect(harvest.status).toBe('PASS');
    expect(harvest.template).toBeDefined();
    expect(harvest.strippedStats.fieldBindingsStripped).toBeGreaterThan(0);

    // Ensure business names are stripped from harvested manifest
    const tplJsonStr = JSON.stringify(harvest.template);
    expect(tplJsonStr).not.toContain('销售额');
    expect(tplJsonStr).not.toContain('星河零售');

    // Package zip round-trip
    const pkgBytes = await exportTemplatePackageZip(harvest.template!);
    const reimported = await importTemplatePackageZip(pkgBytes);
    expect(reimported.id).toBe(harvest.template!.id);
    expect(reimported.source).toBe('harvested');
  });

  it('dissects synthetic .pbit archive (UTF-16LE DataModelSchema + Report/Layout)', async () => {
    const zip = new JSZip();
    const layout = {
      sections: [
        {
          name: 'ReportSection1',
          displayName: '经营首页',
          width: 1280,
          height: 720,
          visualContainers: [
            {
              x: 20,
              y: 20,
              width: 300,
              height: 120,
              config: JSON.stringify({
                name: 'vis1',
                singleVisual: {
                  visualType: 'card',
                  projections: { Values: [{ queryRef: '_Measures.总收入' }] },
                  prototypeQuery: {
                    From: [{ Name: 'm', Entity: '_Measures' }],
                    Select: [{ Name: '_Measures.总收入', Measure: { Expression: { SourceRef: { Source: 'm' } }, Property: '总收入' } }],
                  },
                },
              }),
            },
          ],
        },
      ],
    };
    const schema = {
      model: {
        tables: [
          {
            name: '_Measures',
            columns: [{ name: 'Dummy', dataType: 'int64', isHidden: true }],
            measures: [{ name: '总收入', expression: 'SUM(Sales[Amount])', formatString: '#,0', displayFolder: '核心指标' }],
          },
          {
            name: 'Sales',
            columns: [{ name: 'Amount', dataType: 'double' }],
            partitions: [{ source: { type: 'm', expression: 'let Source = Excel.Workbook(File.Contents("a.xlsx")) in Source' } }],
          },
        ],
        relationships: [],
      },
    };
    zip.file('Report/Layout', encodeUtf16LeWithBom(JSON.stringify(layout)));
    zip.file('DataModelSchema', encodeUtf16LeWithBom(JSON.stringify(schema)));
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const report = await dissectPbixOrPbitArchive('sample.pbit', bytes);
    expect(report.modelAvailability).toBe('full_schema');
    expect(report.stats.measureCount).toBe(1);
    expect(report.measures[0].expression).toBe('SUM(Sales[Amount])');
    expect(report.tables.find((t) => t.name === 'Sales')?.sourceKind).toBe('excel_or_csv');
  });

  it('gracefully handles opaque binary .pbix without DataModelSchema', async () => {
    const zip = new JSZip();
    const layout = {
      sections: [
        {
          name: 's1',
          displayName: '销售概览',
          width: 1280,
          height: 720,
          visualContainers: [
            {
              x: 0,
              y: 0,
              width: 400,
              height: 300,
              config: JSON.stringify({
                name: 'v1',
                singleVisual: {
                  visualType: 'waterfallChart',
                  projections: { Y: [{ queryRef: 'Sales.Profit' }] },
                },
              }),
            },
          ],
        },
      ],
    };
    zip.file('Report/Layout', encodeUtf16LeWithBom(JSON.stringify(layout)));
    zip.file('DataModel', new Uint8Array([0x01, 0x02, 0x03, 0x04, 0xff]));
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const report = await dissectPbixOrPbitArchive('legacy.pbix', bytes);
    expect(report.modelAvailability).toBe('layout_only_binary_pbix');
    expect(report.guidanceMessage).toContain('.pbit');
    expect(report.stats.pageCount).toBe(1);
    expect(report.stats.visualCount).toBe(1);
    expect(report.referencedFields[0].field).toBe('Profit');

    // Also test non-builtin visual degradation during harvest
    const harvest = await harvestTemplateFromArchive('legacy.pbix', bytes, { name: 'LegacyTpl' });
    expect(harvest.status).toBe('PASS');
    expect(harvest.degradedVisuals.length).toBe(1);
    expect(harvest.degradedVisuals[0].mappedTo).toBe('clusteredColumnChart');
  });

  it('blocks malicious/unsafe .pbix templates in strict harvest mode', async () => {
    const zip = new JSZip();
    const badLayout = {
      publicCustomVisuals: ['htmlContentUNVERIFIED_FAKE_GUID'],
      sections: [
        {
          name: 's1',
          displayName: '危险页',
          width: 1280,
          height: 720,
          visualContainers: [
            {
              x: 0,
              y: 0,
              width: 300,
              height: 200,
              config: JSON.stringify({
                singleVisual: {
                  visualType: 'htmlContentUNVERIFIED_FAKE_GUID',
                  note: '<script>alert(1)</script> https://evil.cdn/x.js C:\\Users\\alice\\data.xlsx',
                },
              }),
            },
          ],
        },
      ],
    };
    zip.file('Report/Layout', encodeUtf16LeWithBom(JSON.stringify(badLayout)));
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const result = await harvestTemplateFromArchive('bad.pbix', bytes, { strict: true });
    expect(result.status).toBe('BLOCKED');
    const codes = new Set(result.violations.map((v) => v.code));
    expect(codes.has('NON_CERTIFIED_HTML_VISUAL')).toBe(true);
    expect(codes.has('FORBIDDEN_HTML_TAG')).toBe(true);
    expect(codes.has('EXTERNAL_URL')).toBe(true);
    expect(codes.has('UNSANITIZABLE_PERSONAL_PATH')).toBe(true);
  });
});
