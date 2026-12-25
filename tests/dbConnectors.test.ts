import { describe, expect, it } from 'vitest';
import { compileProjectBundle } from '../src/engine/compiler';
import { buildDatabaseTableM } from '../src/engine/mCleaner';
import { applyCleaningStepsToRows, buildHeuristicBlueprint, profileRawSheets } from '../src/engine/profiler';
import {
  deleteDbConnection,
  listDbConnections,
  resetInMemoryWorkspaceStorage,
  saveDbConnection,
} from '../src/services/workspaceStorage';
import type { CleanedTableData } from '../src/types/blueprint';
import type { DbDriver } from '../src/types/connectors';

describe('database connectors M compilation & secret-free storage', () => {
  it('generates valid parameterized M for all 4 database drivers', () => {
    const { plan } = profileRawSheets(
      [
        {
          fileName: 'db.db',
          sheetName: 'fact_sales',
          fileFormat: 'csv',
          encoding: 'utf-8',
          matrix: [
            ['OrderDate', 'Region', 'Revenue'],
            ['2025-01-01', 'North', 100],
          ],
          verticalMerges: [],
        },
      ],
      'database',
    );
    const tbl = plan.tables[0];

    const expectations: Array<{ driver: DbDriver; snippet: string }> = [
      { driver: 'sqlserver', snippet: 'Sql.Database(DbServer, DbName)' },
      { driver: 'postgres', snippet: 'PostgreSQL.Database(DbServer, DbName)' },
      { driver: 'mysql', snippet: 'MySQL.Database(DbServer, DbName)' },
      { driver: 'sqlite', snippet: 'Odbc.DataSource("dsn=" & SqliteDsn' },
    ];

    for (const { driver, snippet } of expectations) {
      const mNav = buildDatabaseTableM(tbl, {
        driver,
        connectionName: 'Conn',
        schema: driver === 'mysql' ? '' : 'dbo',
        objectName: 'fact_sales',
      });
      expect(mNav).toContain(snippet);
      expect(mNav).not.toMatch(/Password\s*=/i);

      const mSql = buildDatabaseTableM(tbl, {
        driver,
        connectionName: 'Conn',
        customSql: 'SELECT * FROM fact_sales',
        useNativeQuery: true,
      });
      expect(mSql).toContain('Value.NativeQuery(Source, "SELECT * FROM fact_sales"');
    }
  });

  it('compiles a database-backed PBIP bundle with expressions.tmdl passing G1 gates', async () => {
    const { plan, rawTables } = profileRawSheets(
      [
        {
          fileName: 'Analytics.db',
          sheetName: 'fact_sales',
          fileFormat: 'csv',
          encoding: 'utf-8',
          matrix: [
            ['OrderDate', 'Region', 'Revenue', 'Budget'],
            ['2025-01-15', 'North', 1200, 1000],
            ['2025-02-15', 'South', 800, 900],
          ],
          verticalMerges: [],
          sourceMeta: {
            kind: 'database',
            database: {
              driver: 'postgres',
              connectionName: 'AnalyticsPG',
              schema: 'public',
              objectName: 'fact_sales',
            },
          },
        },
      ],
      'database',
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
      projectName: 'DbSalesProj',
      templateIds: ['executive_overview'],
      themeId: 'emerald_ledger',
      dataMode: 'local_folder',
      culture: 'en-US',
      extractConformedDims: true,
    });
    const bundle = await compileProjectBundle(bp, cleanedMap);
    expect(bundle.gateReport.status).toBe('PASS');
    expect(bundle.gateReport.errorCount).toBe(0);
    const expr = bundle.files.get('DbSalesProj.SemanticModel/definition/expressions.tmdl') as string;
    expect(expr).toContain('expression DbServer');
    expect(expr).toContain('expression DbName');
    expect(expr).not.toMatch(/Password\s*=/i);
  });

  it('strips password and sqliteFilePath before persisting DB connection profiles', async () => {
    resetInMemoryWorkspaceStorage();
    const saved = await saveDbConnection({
      id: 'conn_1',
      name: 'Prod ReadOnly',
      driver: 'postgres',
      host: 'db.example.com',
      port: 5432,
      database: 'analytics',
      username: 'reader',
      sslMode: 'require',
      updatedAt: new Date().toISOString(),
      password: 'super-secret-password',
      sqliteFilePath: '/tmp/secret.sqlite',
    });

    expect((saved as unknown as Record<string, unknown>).password).toBeUndefined();
    expect((saved as unknown as Record<string, unknown>).sqliteFilePath).toBeUndefined();

    const list = await listDbConnections();
    expect(list.length).toBe(1);
    expect(list[0].name).toBe('Prod ReadOnly');
    expect(JSON.stringify(list)).not.toContain('super-secret-password');

    await deleteDbConnection('conn_1');
    expect((await listDbConnections()).length).toBe(0);
  });
});
