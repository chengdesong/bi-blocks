import type { ColumnDataType } from '../types/blueprint';
import type { DbDriver } from '../types/connectors';

export interface SqlGuardResult {
  ok: boolean;
  normalizedSql: string;
  error?: string;
}

const FORBIDDEN_KEYWORDS = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'DROP',
  'ALTER',
  'TRUNCATE',
  'CREATE',
  'REPLACE',
  'MERGE',
  'EXEC',
  'EXECUTE',
  'GRANT',
  'REVOKE',
  'COMMIT',
  'ROLLBACK',
  'ATTACH',
  'DETACH',
  'VACUUM',
  'CALL',
  'COPY',
  'LOAD',
  'PRAGMA',
];

const FORBIDDEN_WORD_RE = new RegExp(`\\b(?:${FORBIDDEN_KEYWORDS.join('|')})\\b`, 'i');
const INTO_OUTFILE_RE = /\bINTO\s+(?:OUTFILE|DUMPFILE)\b/i;

/**
 * Strips SQL comments (`-- ...`, `/* ... * /`) and quoted string literals
 * (`'...'`, `"..."`, `[...]`, `` `...` ``) so identifier names like `updated_at`
 * or string values like `'DELETE'` are not falsely rejected.
 */
function stripCommentsAndLiterals(sql: string): { code: string; hasEmbeddedSemicolon: boolean } {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i = i < len ? i + 2 : len;
      out += ' ';
      continue;
    }

    // Single-quoted string literal
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += ' __STR__ ';
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i++;
      while (i < len) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
        } else if (sql[i] === '"') {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += ' __IDENT__ ';
      continue;
    }

    // Bracket-quoted identifier (SQL Server)
    if (ch === '[') {
      i++;
      while (i < len) {
        if (sql[i] === ']' && sql[i + 1] === ']') {
          i += 2;
        } else if (sql[i] === ']') {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += ' __IDENT__ ';
      continue;
    }

    // Backtick-quoted identifier (MySQL)
    if (ch === '`') {
      i++;
      while (i < len) {
        if (sql[i] === '`' && sql[i + 1] === '`') {
          i += 2;
        } else if (sql[i] === '`') {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += ' __IDENT__ ';
      continue;
    }

    out += ch;
    i++;
  }

  const trimmed = out.trim();
  const withoutTrailingSemi = trimmed.endsWith(';') ? trimmed.slice(0, -1) : trimmed;
  return {
    code: withoutTrailingSemi.trim(),
    hasEmbeddedSemicolon: withoutTrailingSemi.includes(';'),
  };
}

/**
 * Strictly validates that a SQL statement is a single read-only SELECT or WITH query.
 */
export function validateReadOnlySql(sql: string): SqlGuardResult {
  const raw = sql.trim();
  if (!raw) {
    return { ok: false, normalizedSql: '', error: 'SQL query cannot be empty.' };
  }

  const { code, hasEmbeddedSemicolon } = stripCommentsAndLiterals(raw);
  if (!code) {
    return { ok: false, normalizedSql: '', error: 'SQL query contains only comments or whitespace.' };
  }

  if (hasEmbeddedSemicolon) {
    return {
      ok: false,
      normalizedSql: '',
      error: 'Multiple SQL statements (embedded semicolons) are blocked.',
    };
  }

  if (!/^(?:SELECT|WITH)\b/i.test(code)) {
    return {
      ok: false,
      normalizedSql: '',
      error: 'Only read-only SELECT or WITH (CTE) queries are allowed.',
    };
  }

  if (INTO_OUTFILE_RE.test(code)) {
    return {
      ok: false,
      normalizedSql: '',
      error: 'INTO OUTFILE / INTO DUMPFILE is blocked in read-only mode.',
    };
  }

  const match = code.match(FORBIDDEN_WORD_RE);
  if (match) {
    return {
      ok: false,
      normalizedSql: '',
      error: `Forbidden keyword "${match[0].toUpperCase()}" is blocked in read-only mode.`,
    };
  }

  const normalizedSql = raw.endsWith(';') ? raw.slice(0, -1).trim() : raw;
  return { ok: true, normalizedSql };
}

function quoteIdent(driver: DbDriver, ident: string): string {
  switch (driver) {
    case 'sqlserver':
      return `[${ident.replace(/]/g, ']]')}]`;
    case 'mysql':
      return `\`${ident.replace(/`/g, '``')}\``;
    case 'postgres':
    case 'sqlite':
    default:
      return `"${ident.replace(/"/g, '""')}"`;
  }
}

export function buildSafeTableSelectSql(
  driver: DbDriver,
  schema: string,
  table: string,
  limit = 2000,
): string {
  const safeLimit = Math.max(1, Math.min(10000, Math.trunc(limit)));
  const cleanSchema = schema.trim();
  const cleanTable = table.trim();

  if (driver === 'sqlserver') {
    const target = cleanSchema
      ? `${quoteIdent(driver, cleanSchema)}.${quoteIdent(driver, cleanTable)}`
      : quoteIdent(driver, cleanTable);
    return `SELECT TOP (${safeLimit}) * FROM ${target}`;
  }

  if (driver === 'mysql') {
    const target = cleanSchema
      ? `${quoteIdent(driver, cleanSchema)}.${quoteIdent(driver, cleanTable)}`
      : quoteIdent(driver, cleanTable);
    return `SELECT * FROM ${target} LIMIT ${safeLimit}`;
  }

  const target =
    cleanSchema && !(driver === 'sqlite' && cleanSchema.toLowerCase() === 'main')
      ? `${quoteIdent(driver, cleanSchema)}.${quoteIdent(driver, cleanTable)}`
      : quoteIdent(driver, cleanTable);
  return `SELECT * FROM ${target} LIMIT ${safeLimit}`;
}

export function inferColumnDataTypeFromDbType(dbType: string): ColumnDataType {
  const t = dbType.trim().toLowerCase();
  if (!t) return 'string';
  if (t.includes('bool') || t === 'bit') return 'boolean';
  if (t.includes('date') || t.includes('time') || t === 'year') return 'dateTime';
  if (
    t.includes('decimal') ||
    t.includes('numeric') ||
    t.includes('money') ||
    t.includes('currency')
  ) {
    return 'decimal';
  }
  if (
    t.includes('float') ||
    t.includes('double') ||
    t.includes('real') ||
    t.includes('number')
  ) {
    return 'double';
  }
  if (
    t.includes('int') ||
    t.includes('serial') ||
    t.includes('rowid') ||
    t.includes('bigint') ||
    t.includes('smallint') ||
    t.includes('tinyint')
  ) {
    return 'int64';
  }
  return 'string';
}

export function defaultPortForDriver(driver: DbDriver): number {
  switch (driver) {
    case 'sqlserver':
      return 1433;
    case 'postgres':
      return 5432;
    case 'mysql':
      return 3306;
    case 'sqlite':
      return 0;
  }
}
