import { describe, expect, it } from 'vitest';
import {
  buildSafeTableSelectSql,
  defaultPortForDriver,
  inferColumnDataTypeFromDbType,
  validateReadOnlySql,
} from '../src/engine/sqlGuard';

describe('sqlGuard', () => {
  it('allows safe SELECT and WITH CTE queries including safe column names and literals', () => {
    expect(validateReadOnlySql('SELECT * FROM fact_sales LIMIT 10').ok).toBe(true);
    expect(validateReadOnlySql('SELECT updated_at, delete_flag FROM orders;').ok).toBe(true);
    expect(
      validateReadOnlySql("WITH cte AS (SELECT id FROM t WHERE note = 'DELETE; DROP TABLE x') SELECT * FROM cte").ok,
    ).toBe(true);
    expect(validateReadOnlySql('-- comment with UPDATE\n/* DROP TABLE foo */\nSELECT 1').ok).toBe(true);
    expect(validateReadOnlySql('SELECT [drop], "insert", `update` FROM t').ok).toBe(true);
  });

  it('blocks writes, DDL, PRAGMA, EXEC, INTO OUTFILE, and multi-statement queries', () => {
    const blocked = [
      '',
      '-- only comment',
      'DELETE FROM orders',
      'DROP TABLE orders',
      'INSERT INTO t VALUES (1)',
      'UPDATE t SET a = 1',
      'TRUNCATE TABLE orders',
      'ALTER TABLE orders ADD c INT',
      'SELECT 1; DROP TABLE orders',
      'PRAGMA table_info(orders)',
      "EXEC sp_executesql N'SELECT 1'",
      "SELECT * INTO OUTFILE '/tmp/x' FROM t",
    ];
    for (const sql of blocked) {
      expect(validateReadOnlySql(sql).ok, `expected blocked: ${sql}`).toBe(false);
    }
  });

  it('quotes identifiers safely across all 4 drivers', () => {
    expect(buildSafeTableSelectSql('sqlserver', 'dbo', 'fact_sales', 50)).toBe(
      'SELECT TOP (50) * FROM [dbo].[fact_sales]',
    );
    expect(buildSafeTableSelectSql('postgres', 'public', 'fact_sales', 50)).toBe(
      'SELECT * FROM "public"."fact_sales" LIMIT 50',
    );
    expect(buildSafeTableSelectSql('mysql', 'analytics', 'fact_sales', 50)).toBe(
      'SELECT * FROM `analytics`.`fact_sales` LIMIT 50',
    );
    expect(buildSafeTableSelectSql('sqlite', 'main', 'fact_sales', 50)).toBe(
      'SELECT * FROM "fact_sales" LIMIT 50',
    );
  });

  it('infers column types and default ports cleanly', () => {
    expect(inferColumnDataTypeFromDbType('DECIMAL(18,2)')).toBe('decimal');
    expect(inferColumnDataTypeFromDbType('INTEGER')).toBe('int64');
    expect(inferColumnDataTypeFromDbType('TIMESTAMP')).toBe('dateTime');
    expect(inferColumnDataTypeFromDbType('BOOLEAN')).toBe('boolean');
    expect(inferColumnDataTypeFromDbType('DOUBLE PRECISION')).toBe('double');
    expect(inferColumnDataTypeFromDbType('VARCHAR(100)')).toBe('string');
    expect(defaultPortForDriver('sqlserver')).toBe(1433);
    expect(defaultPortForDriver('postgres')).toBe(5432);
    expect(defaultPortForDriver('mysql')).toBe(3306);
    expect(defaultPortForDriver('sqlite')).toBe(0);
  });
});
