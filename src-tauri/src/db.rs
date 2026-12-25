use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::{NaiveDate, NaiveDateTime, NaiveTime};
use mysql_async::prelude::Queryable as _;
use mysql_async::{OptsBuilder, Pool as MysqlPool, SslOpts, Value as MysqlValue};
use rusqlite::{types::ValueRef, Connection as SqliteConn, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as JsonValue};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri_plugin_dialog::DialogExt;
use tiberius::{AuthMethod, Client as TdsClient, Config as TdsConfig, EncryptionLevel};
use tokio::net::TcpStream;
use tokio_util::compat::TokioAsyncWriteCompatExt;

use crate::{
    delete_workspace_item, list_workspace_index, save_workspace_item, FileEntry,
};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const QUERY_TIMEOUT: Duration = Duration::from_secs(15);
const DEFAULT_PREVIEW_LIMIT: usize = 2_000;
const MAX_PREVIEW_LIMIT: usize = 10_000;
const MAX_FOLDER_FILE_BYTES: u64 = 50 * 1024 * 1024;
const MAX_FOLDER_TOTAL_BYTES: u64 = 200 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbConnectRequest {
    pub id: Option<String>,
    pub name: Option<String>,
    pub driver: String,
    pub host: Option<String>,
    pub port: Option<u16>,
    pub database: Option<String>,
    pub username: Option<String>,
    pub password: Option<String>,
    pub ssl_mode: Option<String>,
    pub sqlite_file_name: Option<String>,
    pub sqlite_file_path: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbTestResult {
    pub ok: bool,
    pub server_version: String,
    pub elapsed_ms: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbTableSummary {
    pub schema: String,
    pub name: String,
    pub kind: String,
    pub estimated_rows: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbPreviewRequest {
    pub connection: DbConnectRequest,
    pub schema: Option<String>,
    pub table: Option<String>,
    pub custom_sql: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbQueryPreviewColumn {
    pub name: String,
    pub db_type: String,
    pub inferred_type: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbQueryPreviewResult {
    pub columns: Vec<DbQueryPreviewColumn>,
    pub rows: Vec<Vec<JsonValue>>,
    pub truncated: bool,
    pub elapsed_ms: u64,
    pub executed_sql: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SqlitePickedFile {
    pub file_name: String,
    pub file_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderDataPickResult {
    pub folder_name: String,
    pub entries: Vec<FileEntry>,
    pub skipped_files: Vec<String>,
}

const FORBIDDEN_KEYWORDS: &[&str] = &[
    "INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "TRUNCATE", "CREATE", "REPLACE", "MERGE",
    "EXEC", "EXECUTE", "GRANT", "REVOKE", "COMMIT", "ROLLBACK", "ATTACH", "DETACH", "VACUUM",
    "CALL", "COPY", "LOAD", "PRAGMA",
];

fn strip_comments_and_literals(sql: &str) -> (String, bool) {
    let chars: Vec<char> = sql.chars().collect();
    let len = chars.len();
    let mut i = 0;
    let mut out = String::with_capacity(len);

    while i < len {
        let ch = chars[i];
        let next = chars.get(i + 1).copied();

        // -- line comment
        if ch == '-' && next == Some('-') {
            i += 2;
            while i < len && chars[i] != '\n' {
                i += 1;
            }
            out.push(' ');
            continue;
        }
        // /* block comment */
        if ch == '/' && next == Some('*') {
            i += 2;
            while i < len && !(chars[i] == '*' && chars.get(i + 1) == Some(&'/')) {
                i += 1;
            }
            i = if i < len { i + 2 } else { len };
            out.push(' ');
            continue;
        }
        // '...' string literal
        if ch == '\'' {
            i += 1;
            while i < len {
                if chars[i] == '\'' && chars.get(i + 1) == Some(&'\'') {
                    i += 2;
                } else if chars[i] == '\'' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            out.push_str(" __STR__ ");
            continue;
        }
        // "..." quoted identifier
        if ch == '"' {
            i += 1;
            while i < len {
                if chars[i] == '"' && chars.get(i + 1) == Some(&'"') {
                    i += 2;
                } else if chars[i] == '"' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            out.push_str(" __IDENT__ ");
            continue;
        }
        // [...] quoted identifier (SQL Server)
        if ch == '[' {
            i += 1;
            while i < len {
                if chars[i] == ']' && chars.get(i + 1) == Some(&']') {
                    i += 2;
                } else if chars[i] == ']' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            out.push_str(" __IDENT__ ");
            continue;
        }
        // `...` quoted identifier (MySQL)
        if ch == '`' {
            i += 1;
            while i < len {
                if chars[i] == '`' && chars.get(i + 1) == Some(&'`') {
                    i += 2;
                } else if chars[i] == '`' {
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
            out.push_str(" __IDENT__ ");
            continue;
        }

        out.push(ch);
        i += 1;
    }

    let trimmed = out.trim();
    let without_trailing = trimmed.strip_suffix(';').unwrap_or(trimmed).trim();
    let has_embedded_semi = without_trailing.contains(';');
    (without_trailing.to_string(), has_embedded_semi)
}

fn tokenize_upper_words(code: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut current = String::new();
    for ch in code.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            current.push(ch.to_ascii_uppercase());
        } else if !current.is_empty() {
            words.push(std::mem::take(&mut current));
        }
    }
    if !current.is_empty() {
        words.push(current);
    }
    words
}

/// Strictly validates that a SQL statement is a single read-only SELECT or WITH query.
pub fn validate_readonly_sql(sql: &str) -> Result<String, String> {
    let raw = sql.trim();
    if raw.is_empty() {
        return Err("SQL query cannot be empty.".to_string());
    }

    let (code, has_embedded_semi) = strip_comments_and_literals(raw);
    if code.is_empty() {
        return Err("SQL query contains only comments or whitespace.".to_string());
    }
    if has_embedded_semi {
        return Err("Multiple SQL statements (embedded semicolons) are blocked.".to_string());
    }

    let words = tokenize_upper_words(&code);
    let first = words.first().map(|s| s.as_str()).unwrap_or("");
    if first != "SELECT" && first != "WITH" {
        return Err("Only read-only SELECT or WITH (CTE) queries are allowed.".to_string());
    }

    for pair in words.windows(2) {
        if pair[0] == "INTO" && (pair[1] == "OUTFILE" || pair[1] == "DUMPFILE") {
            return Err("INTO OUTFILE / INTO DUMPFILE is blocked in read-only mode.".to_string());
        }
    }

    for w in &words {
        if FORBIDDEN_KEYWORDS.contains(&w.as_str()) {
            return Err(format!(
                "Forbidden keyword \"{}\" is blocked in read-only mode.",
                w
            ));
        }
    }

    let normalized = raw.strip_suffix(';').unwrap_or(raw).trim().to_string();
    Ok(normalized)
}

fn infer_type_from_db_type(db_type: &str) -> &'static str {
    let t = db_type.trim().to_ascii_lowercase();
    if t.is_empty() {
        return "string";
    }
    if t.contains("bool") || t == "bit" {
        return "boolean";
    }
    if t.contains("date") || t.contains("time") || t == "year" {
        return "dateTime";
    }
    if t.contains("decimal") || t.contains("numeric") || t.contains("money") || t.contains("currency") {
        return "decimal";
    }
    if t.contains("float") || t.contains("double") || t.contains("real") || t.contains("number") {
        return "double";
    }
    if t.contains("int") || t.contains("serial") || t.contains("rowid") {
        return "int64";
    }
    "string"
}

fn quote_ident(driver: &str, ident: &str) -> String {
    match driver {
        "sqlserver" => format!("[{}]", ident.replace(']', "]]")),
        "mysql" => format!("`{}`", ident.replace('`', "``")),
        _ => format!("\"{}\"", ident.replace('"', "\"\"")),
    }
}

fn build_safe_select_sql(driver: &str, schema: &str, table: &str, limit: usize) -> String {
    let safe_limit = limit.clamp(1, MAX_PREVIEW_LIMIT);
    let clean_schema = schema.trim();
    let clean_table = table.trim();
    match driver {
        "sqlserver" => {
            let target = if clean_schema.is_empty() {
                quote_ident(driver, clean_table)
            } else {
                format!(
                    "{}.{}",
                    quote_ident(driver, clean_schema),
                    quote_ident(driver, clean_table)
                )
            };
            format!("SELECT TOP ({}) * FROM {}", safe_limit, target)
        }
        "mysql" => {
            let target = if clean_schema.is_empty() {
                quote_ident(driver, clean_table)
            } else {
                format!(
                    "{}.{}",
                    quote_ident(driver, clean_schema),
                    quote_ident(driver, clean_table)
                )
            };
            format!("SELECT * FROM {} LIMIT {}", target, safe_limit)
        }
        _ => {
            let target = if !clean_schema.is_empty()
                && !(driver == "sqlite" && clean_schema.eq_ignore_ascii_case("main"))
            {
                format!(
                    "{}.{}",
                    quote_ident(driver, clean_schema),
                    quote_ident(driver, clean_table)
                )
            } else {
                quote_ident(driver, clean_table)
            };
            format!("SELECT * FROM {} LIMIT {}", target, safe_limit)
        }
    }
}

fn resolve_preview_sql(req: &DbPreviewRequest) -> Result<(String, usize), String> {
    let limit = req.limit.unwrap_or(DEFAULT_PREVIEW_LIMIT).clamp(1, MAX_PREVIEW_LIMIT);
    if let Some(custom) = req.custom_sql.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let validated = validate_readonly_sql(custom)?;
        Ok((validated, limit))
    } else if let Some(table) = req.table.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let schema = req.schema.as_deref().unwrap_or("").trim();
        let sql = build_safe_select_sql(&req.connection.driver, schema, table, limit + 1);
        let validated = validate_readonly_sql(&sql)?;
        Ok((validated, limit))
    } else {
        Err("Provide either a table name or a read-only SELECT/WITH SQL query.".to_string())
    }
}

fn build_rustls_client_config() -> Result<rustls::ClientConfig, String> {
    let mut root_store = rustls::RootCertStore::empty();
    root_store.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let config = rustls::ClientConfig::builder_with_provider(Arc::new(
        rustls::crypto::ring::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .map_err(|e| format!("Failed to configure TLS protocol versions: {}", e))?
    .with_root_certificates(root_store)
    .with_no_client_auth();
    Ok(config)
}

fn open_sqlite_readonly(req: &DbConnectRequest) -> Result<SqliteConn, String> {
    let path_str = req
        .sqlite_file_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Select a local SQLite database file first.".to_string())?;
    let path = Path::new(path_str);
    if !path.exists() {
        return Err(format!("SQLite file not found: {}", path_str));
    }
    let conn = SqliteConn::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| format!("Failed to open SQLite database in read-only mode: {}", e))?;
    let _ = conn.busy_timeout(QUERY_TIMEOUT);
    Ok(conn)
}

fn sqlite_test(req: &DbConnectRequest) -> Result<DbTestResult, String> {
    let started = Instant::now();
    let conn = open_sqlite_readonly(req)?;
    let ver: String = conn
        .query_row("SELECT sqlite_version()", [], |r| r.get(0))
        .map_err(|e| format!("SQLite health check failed: {}", e))?;
    Ok(DbTestResult {
        ok: true,
        server_version: format!("SQLite {}", ver),
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

fn sqlite_list_tables(req: &DbConnectRequest) -> Result<Vec<DbTableSummary>, String> {
    let conn = open_sqlite_readonly(req)?;
    let mut stmt = conn
        .prepare(
            "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name",
        )
        .map_err(|e| format!("Failed to query SQLite catalog: {}", e))?;
    let rows = stmt
        .query_map([], |row| {
            let name: String = row.get(0)?;
            let kind_raw: String = row.get(1)?;
            Ok(DbTableSummary {
                schema: "main".to_string(),
                name,
                kind: if kind_raw.eq_ignore_ascii_case("view") {
                    "VIEW".to_string()
                } else {
                    "TABLE".to_string()
                },
                estimated_rows: None,
            })
        })
        .map_err(|e| format!("Failed to list SQLite tables: {}", e))?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| format!("SQLite row error: {}", e))?);
    }
    Ok(out)
}

fn sqlite_preview(req: &DbPreviewRequest) -> Result<DbQueryPreviewResult, String> {
    let started = Instant::now();
    let (sql, limit) = resolve_preview_sql(req)?;
    let conn = open_sqlite_readonly(&req.connection)?;
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("SQLite query preparation failed: {}", e))?;

    let col_count = stmt.column_count();
    let col_names: Vec<String> = (0..col_count)
        .map(|i| stmt.column_name(i).unwrap_or("Column").to_string())
        .collect();
    let mut col_types: Vec<String> = vec![String::new(); col_count];

    let mut rows_out = Vec::new();
    let mut truncated = false;
    let mut qrows = stmt
        .query([])
        .map_err(|e| format!("SQLite query execution failed: {}", e))?;

    while let Some(row) = qrows
        .next()
        .map_err(|e| format!("SQLite row fetch failed: {}", e))?
    {
        if rows_out.len() >= limit {
            truncated = true;
            break;
        }
        let mut vals = Vec::with_capacity(col_count);
        for i in 0..col_count {
            let v = row
                .get_ref(i)
                .map_err(|e| format!("SQLite cell decode failed: {}", e))?;
            match v {
                ValueRef::Null => vals.push(JsonValue::Null),
                ValueRef::Integer(n) => {
                    if col_types[i].is_empty() {
                        col_types[i] = "INTEGER".to_string();
                    }
                    vals.push(json!(n));
                }
                ValueRef::Real(f) => {
                    if col_types[i].is_empty() || col_types[i] == "INTEGER" {
                        col_types[i] = "REAL".to_string();
                    }
                    vals.push(json!(f));
                }
                ValueRef::Text(bytes) => {
                    if col_types[i].is_empty() {
                        col_types[i] = "TEXT".to_string();
                    }
                    vals.push(json!(String::from_utf8_lossy(bytes).to_string()));
                }
                ValueRef::Blob(bytes) => {
                    if col_types[i].is_empty() {
                        col_types[i] = "BLOB".to_string();
                    }
                    vals.push(json!(format!("<blob {}B>", bytes.len())));
                }
            }
        }
        rows_out.push(vals);
    }

    let columns = col_names
        .into_iter()
        .zip(col_types.into_iter())
        .map(|(name, db_type)| {
            let inferred = infer_type_from_db_type(&db_type).to_string();
            DbQueryPreviewColumn {
                name,
                db_type: if db_type.is_empty() {
                    "TEXT".to_string()
                } else {
                    db_type
                },
                inferred_type: inferred,
            }
        })
        .collect();

    Ok(DbQueryPreviewResult {
        columns,
        rows: rows_out,
        truncated,
        elapsed_ms: started.elapsed().as_millis() as u64,
        executed_sql: sql,
    })
}

async fn pg_connect(req: &DbConnectRequest) -> Result<tokio_postgres::Client, String> {
    let host = req.host.as_deref().unwrap_or("localhost").trim();
    let port = req.port.unwrap_or(5432);
    let database = req.database.as_deref().unwrap_or("postgres").trim();
    let username = req.username.as_deref().unwrap_or("").trim();
    let password = req.password.as_deref().unwrap_or("");
    let ssl_mode = req.ssl_mode.as_deref().unwrap_or("prefer").to_ascii_lowercase();

    let mut cfg = tokio_postgres::Config::new();
    cfg.host(host);
    cfg.port(port);
    cfg.dbname(database);
    if !username.is_empty() {
        cfg.user(username);
    }
    if !password.is_empty() {
        cfg.password(password);
    }
    cfg.connect_timeout(CONNECT_TIMEOUT);

    if ssl_mode == "require" {
        let tls_cfg = build_rustls_client_config()?;
        let tls = tokio_postgres_rustls::MakeRustlsConnect::new(tls_cfg);
        let (client, conn) = tokio::time::timeout(CONNECT_TIMEOUT, cfg.connect(tls))
            .await
            .map_err(|_| "PostgreSQL TLS connection timed out (15s).".to_string())?
            .map_err(|e| format!("PostgreSQL TLS connection failed: {}", e))?;
        tokio::spawn(async move {
            let _ = conn.await;
        });
        return Ok(client);
    }

    let (client, conn) = tokio::time::timeout(CONNECT_TIMEOUT, cfg.connect(tokio_postgres::NoTls))
        .await
        .map_err(|_| "PostgreSQL connection timed out (15s).".to_string())?
        .map_err(|e| format!("PostgreSQL connection failed: {}", e))?;
    tokio::spawn(async move {
        let _ = conn.await;
    });
    Ok(client)
}

async fn pg_test(req: &DbConnectRequest) -> Result<DbTestResult, String> {
    let started = Instant::now();
    let client = pg_connect(req).await?;
    let row = tokio::time::timeout(QUERY_TIMEOUT, client.query_one("SELECT version()", &[]))
        .await
        .map_err(|_| "PostgreSQL query timed out (15s).".to_string())?
        .map_err(|e| format!("PostgreSQL health check failed: {}", e))?;
    let ver: String = row.get(0);
    Ok(DbTestResult {
        ok: true,
        server_version: ver.split(',').next().unwrap_or(&ver).to_string(),
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

async fn pg_list_tables(req: &DbConnectRequest) -> Result<Vec<DbTableSummary>, String> {
    let client = pg_connect(req).await?;
    let rows = tokio::time::timeout(
        QUERY_TIMEOUT,
        client.query(
            "SELECT table_schema, table_name, table_type FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema, table_name",
            &[],
        ),
    )
    .await
    .map_err(|_| "PostgreSQL catalog query timed out (15s).".to_string())?
    .map_err(|e| format!("Failed to list PostgreSQL tables: {}", e))?;

    Ok(rows
        .into_iter()
        .map(|r| {
            let t: String = r.get(2);
            DbTableSummary {
                schema: r.get(0),
                name: r.get(1),
                kind: if t.to_ascii_uppercase().contains("VIEW") {
                    "VIEW".to_string()
                } else {
                    "TABLE".to_string()
                },
                estimated_rows: None,
            }
        })
        .collect())
}

fn pg_cell_to_json(row: &tokio_postgres::Row, idx: usize, type_name: &str) -> JsonValue {
    match type_name {
        "bool" => row
            .try_get::<_, Option<bool>>(idx)
            .ok()
            .flatten()
            .map(JsonValue::Bool)
            .unwrap_or(JsonValue::Null),
        "int2" => row
            .try_get::<_, Option<i16>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v))
            .unwrap_or(JsonValue::Null),
        "int4" => row
            .try_get::<_, Option<i32>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v))
            .unwrap_or(JsonValue::Null),
        "int8" => row
            .try_get::<_, Option<i64>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v))
            .unwrap_or(JsonValue::Null),
        "float4" => row
            .try_get::<_, Option<f32>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v))
            .unwrap_or(JsonValue::Null),
        "float8" => row
            .try_get::<_, Option<f64>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v))
            .unwrap_or(JsonValue::Null),
        "date" => row
            .try_get::<_, Option<NaiveDate>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v.format("%Y-%m-%d").to_string()))
            .unwrap_or(JsonValue::Null),
        "timestamp" => row
            .try_get::<_, Option<NaiveDateTime>>(idx)
            .ok()
            .flatten()
            .map(|v| json!(v.format("%Y-%m-%d %H:%M:%S").to_string()))
            .unwrap_or(JsonValue::Null),
        _ => row
            .try_get::<_, Option<String>>(idx)
            .ok()
            .flatten()
            .map(JsonValue::String)
            .unwrap_or(JsonValue::Null),
    }
}

async fn pg_preview(req: &DbPreviewRequest) -> Result<DbQueryPreviewResult, String> {
    let started = Instant::now();
    let (sql, limit) = resolve_preview_sql(req)?;
    let client = pg_connect(&req.connection).await?;
    let rows = tokio::time::timeout(QUERY_TIMEOUT, client.query(&sql, &[]))
        .await
        .map_err(|_| "PostgreSQL query timed out (15s).".to_string())?
        .map_err(|e| format!("PostgreSQL query failed: {}", e))?;

    let columns: Vec<DbQueryPreviewColumn> = rows
        .first()
        .map(|r| {
            r.columns()
                .iter()
                .map(|c| {
                    let db_t = c.type_().name().to_string();
                    DbQueryPreviewColumn {
                        name: c.name().to_string(),
                        inferred_type: infer_type_from_db_type(&db_t).to_string(),
                        db_type: db_t,
                    }
                })
                .collect()
        })
        .unwrap_or_default();

    let truncated = rows.len() > limit;
    let out_rows: Vec<Vec<JsonValue>> = rows
        .iter()
        .take(limit)
        .map(|r| {
            r.columns()
                .iter()
                .enumerate()
                .map(|(i, c)| pg_cell_to_json(r, i, c.type_().name()))
                .collect()
        })
        .collect();

    Ok(DbQueryPreviewResult {
        columns,
        rows: out_rows,
        truncated,
        elapsed_ms: started.elapsed().as_millis() as u64,
        executed_sql: sql,
    })
}

fn mysql_pool(req: &DbConnectRequest) -> Result<MysqlPool, String> {
    let host = req.host.as_deref().unwrap_or("localhost").trim();
    let port = req.port.unwrap_or(3306);
    let database = req.database.as_deref().unwrap_or("").trim();
    let username = req.username.as_deref().unwrap_or("").trim();
    let password = req.password.as_deref().unwrap_or("");
    let ssl_mode = req.ssl_mode.as_deref().unwrap_or("prefer").to_ascii_lowercase();

    let mut builder = OptsBuilder::default()
        .ip_or_hostname(host)
        .tcp_port(port)
        .conn_ttl(Some(CONNECT_TIMEOUT));
    if !database.is_empty() {
        builder = builder.db_name(Some(database));
    }
    if !username.is_empty() {
        builder = builder.user(Some(username));
    }
    if !password.is_empty() {
        builder = builder.pass(Some(password));
    }
    if ssl_mode == "require" {
        builder = builder.ssl_opts(Some(SslOpts::default()));
    }
    Ok(MysqlPool::new(builder))
}

async fn mysql_test(req: &DbConnectRequest) -> Result<DbTestResult, String> {
    let started = Instant::now();
    let pool = mysql_pool(req)?;
    let mut conn = tokio::time::timeout(CONNECT_TIMEOUT, pool.get_conn())
        .await
        .map_err(|_| "MySQL connection timed out (15s).".to_string())?
        .map_err(|e| format!("MySQL connection failed: {}", e))?;
    let ver: Option<String> = tokio::time::timeout(QUERY_TIMEOUT, conn.query_first("SELECT VERSION()"))
        .await
        .map_err(|_| "MySQL query timed out (15s).".to_string())?
        .map_err(|e| format!("MySQL health check failed: {}", e))?;
    drop(conn);
    let _ = pool.disconnect().await;
    Ok(DbTestResult {
        ok: true,
        server_version: format!("MySQL {}", ver.unwrap_or_else(|| "unknown".to_string())),
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

async fn mysql_list_tables(req: &DbConnectRequest) -> Result<Vec<DbTableSummary>, String> {
    let pool = mysql_pool(req)?;
    let mut conn = tokio::time::timeout(CONNECT_TIMEOUT, pool.get_conn())
        .await
        .map_err(|_| "MySQL connection timed out (15s).".to_string())?
        .map_err(|e| format!("MySQL connection failed: {}", e))?;
    let rows: Vec<(String, String, String)> = tokio::time::timeout(
        QUERY_TIMEOUT,
        conn.query(
            "SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME",
        ),
    )
    .await
    .map_err(|_| "MySQL catalog query timed out (15s).".to_string())?
    .map_err(|e| format!("Failed to list MySQL tables: {}", e))?;
    drop(conn);
    let _ = pool.disconnect().await;

    Ok(rows
        .into_iter()
        .map(|(schema, name, t)| DbTableSummary {
            schema,
            name,
            kind: if t.to_ascii_uppercase().contains("VIEW") {
                "VIEW".to_string()
            } else {
                "TABLE".to_string()
            },
            estimated_rows: None,
        })
        .collect())
}

fn mysql_val_to_json(val: MysqlValue) -> JsonValue {
    match val {
        MysqlValue::NULL => JsonValue::Null,
        MysqlValue::Int(n) => json!(n),
        MysqlValue::UInt(u) => json!(u),
        MysqlValue::Float(f) => json!(f),
        MysqlValue::Double(f) => json!(f),
        MysqlValue::Bytes(b) => json!(String::from_utf8_lossy(&b).to_string()),
        MysqlValue::Date(y, m, d, h, min, s, _) => {
            if h == 0 && min == 0 && s == 0 {
                json!(format!("{:04}-{:02}-{:02}", y, m, d))
            } else {
                json!(format!("{:04}-{:02}-{:02} {:02}:{:02}:{:02}", y, m, d, h, min, s))
            }
        }
        MysqlValue::Time(neg, d, h, m, s, _) => {
            let sign = if neg { "-" } else { "" };
            json!(format!("{}{:02}:{:02}:{:02}", sign, d * 24 + h as u32, m, s))
        }
    }
}

async fn mysql_preview(req: &DbPreviewRequest) -> Result<DbQueryPreviewResult, String> {
    let started = Instant::now();
    let (sql, limit) = resolve_preview_sql(req)?;
    let pool = mysql_pool(&req.connection)?;
    let mut conn = tokio::time::timeout(CONNECT_TIMEOUT, pool.get_conn())
        .await
        .map_err(|_| "MySQL connection timed out (15s).".to_string())?
        .map_err(|e| format!("MySQL connection failed: {}", e))?;

    let mut result = tokio::time::timeout(QUERY_TIMEOUT, conn.query_iter(&sql))
        .await
        .map_err(|_| "MySQL query timed out (15s).".to_string())?
        .map_err(|e| format!("MySQL query failed: {}", e))?;

    let columns: Vec<DbQueryPreviewColumn> = result
        .columns_ref()
        .iter()
        .map(|c| {
            let db_t = format!("{:?}", c.column_type());
            DbQueryPreviewColumn {
                name: c.name_str().to_string(),
                inferred_type: infer_type_from_db_type(&db_t).to_string(),
                db_type: db_t,
            }
        })
        .collect();

    let all_rows: Vec<mysql_async::Row> = result
        .collect()
        .await
        .map_err(|e| format!("MySQL row fetch failed: {}", e))?;
    drop(result);
    drop(conn);
    let _ = pool.disconnect().await;

    let truncated = all_rows.len() > limit;
    let out_rows = all_rows
        .into_iter()
        .take(limit)
        .map(|r| {
            let vals = r.unwrap();
            vals.into_iter().map(mysql_val_to_json).collect()
        })
        .collect();

    Ok(DbQueryPreviewResult {
        columns,
        rows: out_rows,
        truncated,
        elapsed_ms: started.elapsed().as_millis() as u64,
        executed_sql: sql,
    })
}

async fn mssql_connect(
    req: &DbConnectRequest,
) -> Result<TdsClient<tokio_util::compat::Compat<TcpStream>>, String> {
    let host = req.host.as_deref().unwrap_or("localhost").trim();
    let port = req.port.unwrap_or(1433);
    let database = req.database.as_deref().unwrap_or("master").trim();
    let username = req.username.as_deref().unwrap_or("").trim();
    let password = req.password.as_deref().unwrap_or("");
    let ssl_mode = req.ssl_mode.as_deref().unwrap_or("prefer").to_ascii_lowercase();

    let mut cfg = TdsConfig::new();
    cfg.host(host);
    cfg.port(port);
    cfg.database(database);
    if !username.is_empty() {
        cfg.authentication(AuthMethod::sql_server(username, password));
    }
    if ssl_mode == "disable" {
        cfg.encryption(EncryptionLevel::NotSupported);
    } else if ssl_mode == "require" {
        cfg.encryption(EncryptionLevel::Required);
    } else {
        cfg.encryption(EncryptionLevel::On);
        cfg.trust_cert();
    }

    let addr = cfg.get_addr();
    let tcp = tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(addr))
        .await
        .map_err(|_| "SQL Server TCP connection timed out (15s).".to_string())?
        .map_err(|e| format!("SQL Server TCP connection failed: {}", e))?;
    tcp.set_nodelay(true).ok();

    let client = tokio::time::timeout(CONNECT_TIMEOUT, TdsClient::connect(cfg, tcp.compat_write()))
        .await
        .map_err(|_| "SQL Server login timed out (15s).".to_string())?
        .map_err(|e| format!("SQL Server authentication failed: {}", e))?;
    Ok(client)
}

async fn mssql_test(req: &DbConnectRequest) -> Result<DbTestResult, String> {
    let started = Instant::now();
    let mut client = mssql_connect(req).await?;
    let stream = tokio::time::timeout(QUERY_TIMEOUT, client.query("SELECT @@VERSION", &[]))
        .await
        .map_err(|_| "SQL Server query timed out (15s).".to_string())?
        .map_err(|e| format!("SQL Server health check failed: {}", e))?;
    let row = stream
        .into_row()
        .await
        .map_err(|e| format!("SQL Server row error: {}", e))?;
    let ver = row
        .and_then(|r| r.get::<&str, _>(0).map(|s| s.to_string()))
        .unwrap_or_else(|| "SQL Server".to_string());
    Ok(DbTestResult {
        ok: true,
        server_version: ver.lines().next().unwrap_or(&ver).to_string(),
        elapsed_ms: started.elapsed().as_millis() as u64,
    })
}

async fn mssql_list_tables(req: &DbConnectRequest) -> Result<Vec<DbTableSummary>, String> {
    let mut client = mssql_connect(req).await?;
    let stream = tokio::time::timeout(
        QUERY_TIMEOUT,
        client.query(
            "SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE FROM INFORMATION_SCHEMA.TABLES ORDER BY TABLE_SCHEMA, TABLE_NAME",
            &[],
        ),
    )
    .await
    .map_err(|_| "SQL Server catalog query timed out (15s).".to_string())?
    .map_err(|e| format!("Failed to list SQL Server tables: {}", e))?;
    let rows = stream
        .into_first_result()
        .await
        .map_err(|e| format!("SQL Server catalog read failed: {}", e))?;

    Ok(rows
        .into_iter()
        .map(|r| {
            let schema = r.get::<&str, _>(0).unwrap_or("dbo").to_string();
            let name = r.get::<&str, _>(1).unwrap_or("").to_string();
            let kind_raw = r.get::<&str, _>(2).unwrap_or("BASE TABLE");
            DbTableSummary {
                schema,
                name,
                kind: if kind_raw.to_ascii_uppercase().contains("VIEW") {
                    "VIEW".to_string()
                } else {
                    "TABLE".to_string()
                },
                estimated_rows: None,
            }
        })
        .collect())
}

fn mssql_cell_to_json(row: &tiberius::Row, idx: usize, col_type: tiberius::ColumnType) -> JsonValue {
    use tiberius::ColumnType;
    match col_type {
        ColumnType::Bit | ColumnType::Bitn => row
            .try_get::<bool, _>(idx)
            .ok()
            .flatten()
            .map(JsonValue::Bool)
            .unwrap_or(JsonValue::Null),
        ColumnType::Int1 | ColumnType::Int2 | ColumnType::Int4 | ColumnType::Int8 | ColumnType::Intn => {
            if let Ok(Some(v)) = row.try_get::<i64, _>(idx) {
                json!(v)
            } else if let Ok(Some(v)) = row.try_get::<i32, _>(idx) {
                json!(v)
            } else if let Ok(Some(v)) = row.try_get::<i16, _>(idx) {
                json!(v)
            } else if let Ok(Some(v)) = row.try_get::<u8, _>(idx) {
                json!(v)
            } else {
                JsonValue::Null
            }
        }
        ColumnType::Float4 | ColumnType::Float8 | ColumnType::Floatn => {
            if let Ok(Some(v)) = row.try_get::<f64, _>(idx) {
                json!(v)
            } else if let Ok(Some(v)) = row.try_get::<f32, _>(idx) {
                json!(v)
            } else {
                JsonValue::Null
            }
        }
        ColumnType::Decimaln | ColumnType::Numericn => row
            .try_get::<tiberius::numeric::Numeric, _>(idx)
            .ok()
            .flatten()
            .map(|n| json!(f64::from(n)))
            .unwrap_or(JsonValue::Null),
        ColumnType::Daten => row
            .try_get::<NaiveDate, _>(idx)
            .ok()
            .flatten()
            .map(|d| json!(d.format("%Y-%m-%d").to_string()))
            .unwrap_or(JsonValue::Null),
        ColumnType::Timen => row
            .try_get::<NaiveTime, _>(idx)
            .ok()
            .flatten()
            .map(|t| json!(t.format("%H:%M:%S").to_string()))
            .unwrap_or(JsonValue::Null),
        ColumnType::Datetime | ColumnType::Datetime2 | ColumnType::Datetimen | ColumnType::Datetime4 => row
            .try_get::<NaiveDateTime, _>(idx)
            .ok()
            .flatten()
            .map(|dt| json!(dt.format("%Y-%m-%d %H:%M:%S").to_string()))
            .unwrap_or(JsonValue::Null),
        _ => row
            .try_get::<&str, _>(idx)
            .ok()
            .flatten()
            .map(|s| JsonValue::String(s.to_string()))
            .unwrap_or(JsonValue::Null),
    }
}

async fn mssql_preview(req: &DbPreviewRequest) -> Result<DbQueryPreviewResult, String> {
    let started = Instant::now();
    let (sql, limit) = resolve_preview_sql(req)?;
    let mut client = mssql_connect(&req.connection).await?;
    let stream = tokio::time::timeout(QUERY_TIMEOUT, client.query(&sql, &[]))
        .await
        .map_err(|_| "SQL Server query timed out (15s).".to_string())?
        .map_err(|e| format!("SQL Server query failed: {}", e))?;
    let rows = stream
        .into_first_result()
        .await
        .map_err(|e| format!("SQL Server result read failed: {}", e))?;

    let columns: Vec<DbQueryPreviewColumn> = rows
        .first()
        .map(|r| {
            r.columns()
                .iter()
                .map(|c| {
                    let db_t = format!("{:?}", c.column_type());
                    DbQueryPreviewColumn {
                        name: c.name().to_string(),
                        inferred_type: infer_type_from_db_type(&db_t).to_string(),
                        db_type: db_t,
                    }
                })
                .collect()
        })
        .unwrap_or_default();

    let truncated = rows.len() > limit;
    let out_rows: Vec<Vec<JsonValue>> = rows
        .iter()
        .take(limit)
        .map(|r| {
            r.columns()
                .iter()
                .enumerate()
                .map(|(i, c)| mssql_cell_to_json(r, i, c.column_type()))
                .collect()
        })
        .collect();

    Ok(DbQueryPreviewResult {
        columns,
        rows: out_rows,
        truncated,
        elapsed_ms: started.elapsed().as_millis() as u64,
        executed_sql: sql,
    })
}

fn strip_secret_fields_json(raw: &str) -> Result<String, String> {
    let mut val: JsonValue =
        serde_json::from_str(raw).map_err(|e| format!("Invalid connection JSON: {}", e))?;
    if let Some(obj) = val.as_object_mut() {
        obj.remove("password");
        obj.remove("sqliteFilePath");
        obj.remove("sqlite_file_path");
    }
    serde_json::to_string(&val).map_err(|e| format!("Failed to serialize sanitized connection: {}", e))
}

#[tauri::command]
pub async fn db_test_connection(req: DbConnectRequest) -> Result<DbTestResult, String> {
    match req.driver.as_str() {
        "sqlite" => tokio::task::spawn_blocking(move || sqlite_test(&req))
            .await
            .map_err(|e| format!("SQLite task failed: {}", e))?,
        "postgres" => pg_test(&req).await,
        "mysql" => mysql_test(&req).await,
        "sqlserver" => mssql_test(&req).await,
        other => Err(format!("Unsupported database driver: {}", other)),
    }
}

#[tauri::command]
pub async fn db_list_tables(req: DbConnectRequest) -> Result<Vec<DbTableSummary>, String> {
    match req.driver.as_str() {
        "sqlite" => tokio::task::spawn_blocking(move || sqlite_list_tables(&req))
            .await
            .map_err(|e| format!("SQLite task failed: {}", e))?,
        "postgres" => pg_list_tables(&req).await,
        "mysql" => mysql_list_tables(&req).await,
        "sqlserver" => mssql_list_tables(&req).await,
        other => Err(format!("Unsupported database driver: {}", other)),
    }
}

#[tauri::command]
pub async fn db_preview_query(req: DbPreviewRequest) -> Result<DbQueryPreviewResult, String> {
    match req.connection.driver.as_str() {
        "sqlite" => tokio::task::spawn_blocking(move || sqlite_preview(&req))
            .await
            .map_err(|e| format!("SQLite task failed: {}", e))?,
        "postgres" => pg_preview(&req).await,
        "mysql" => mysql_preview(&req).await,
        "sqlserver" => mssql_preview(&req).await,
        other => Err(format!("Unsupported database driver: {}", other)),
    }
}

#[tauri::command]
pub async fn pick_sqlite_file(app: tauri::AppHandle) -> Result<Option<SqlitePickedFile>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Select SQLite database (read-only)")
        .add_filter("SQLite", &["db", "sqlite", "sqlite3"])
        .pick_file(move |file| {
            let _ = tx.send(file);
        });
    let picked = rx
        .await
        .map_err(|_| "File selection dialog was interrupted".to_string())?;
    let Some(fp) = picked else {
        return Ok(None);
    };
    let path: PathBuf = fp
        .into_path()
        .map_err(|e| format!("Failed to resolve SQLite path: {}", e))?;
    let file_name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "database.sqlite".to_string());
    Ok(Some(SqlitePickedFile {
        file_name,
        file_path: path.to_string_lossy().to_string(),
    }))
}

#[tauri::command]
pub async fn pick_folder_data_files(
    app: tauri::AppHandle,
    extensions: Vec<String>,
) -> Result<Option<FolderDataPickResult>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Select folder containing CSV / Excel files to merge")
        .pick_folder(move |folder| {
            let _ = tx.send(folder);
        });
    let picked = rx
        .await
        .map_err(|_| "Folder selection dialog was interrupted".to_string())?;
    let Some(fp) = picked else {
        return Ok(None);
    };
    let root_path = fp
        .into_path()
        .map_err(|e| format!("Failed to resolve folder path: {}", e))?;

    let allowed: Arc<Vec<String>> = Arc::new(
        extensions
            .into_iter()
            .map(|s| s.trim_start_matches('.').to_ascii_lowercase())
            .collect(),
    );

    tokio::task::spawn_blocking(move || -> Result<Option<FolderDataPickResult>, String> {
        let folder_name = root_path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "DataFolder".to_string());
        let mut entries = Vec::new();
        let mut skipped_files = Vec::new();
        let mut total_bytes: u64 = 0;

        let mut dir_items: Vec<PathBuf> = fs::read_dir(&root_path)
            .map_err(|e| format!("Failed to read folder: {}", e))?
            .filter_map(|r| r.ok().map(|e| e.path()))
            .filter(|p| p.is_file())
            .collect();
        dir_items.sort();

        for path in dir_items {
            let name = path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            if name.starts_with("~$")
                || name.starts_with("._")
                || name == ".DS_Store"
                || name.eq_ignore_ascii_case("thumbs.db")
            {
                skipped_files.push(name);
                continue;
            }
            let ext = path
                .extension()
                .map(|s| s.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            if !allowed.is_empty() && !allowed.iter().any(|a| a == &ext) {
                skipped_files.push(name);
                continue;
            }
            let meta = fs::metadata(&path)
                .map_err(|e| format!("Failed to inspect '{}': {}", name, e))?;
            if meta.len() > MAX_FOLDER_FILE_BYTES {
                return Err(format!(
                    "File '{}' exceeds the 50 MB per-file folder-merge limit.",
                    name
                ));
            }
            total_bytes += meta.len();
            if total_bytes > MAX_FOLDER_TOTAL_BYTES {
                return Err("Selected folder exceeds the 200 MB total merge limit.".to_string());
            }
            let bytes =
                fs::read(&path).map_err(|e| format!("Failed to read '{}': {}", name, e))?;
            entries.push(FileEntry {
                path: name,
                content: BASE64.encode(&bytes),
                is_base64: true,
            });
        }

        Ok(Some(FolderDataPickResult {
            folder_name,
            entries,
            skipped_files,
        }))
    })
    .await
    .map_err(|e| format!("Background folder read failed: {}", e))?
}

#[tauri::command]
pub fn list_db_connections(app: tauri::AppHandle) -> Result<String, String> {
    list_workspace_index(&app, "connections", "connections_index.json")
}

#[tauri::command]
pub fn save_db_connection(
    app: tauri::AppHandle,
    id: String,
    summary_json: String,
    doc_json: String,
) -> Result<(), String> {
    let clean_summary = strip_secret_fields_json(&summary_json)?;
    let clean_doc = strip_secret_fields_json(&doc_json)?;
    save_workspace_item(
        &app,
        "connections",
        "connections_index.json",
        &id,
        &clean_summary,
        &clean_doc,
    )
}

#[tauri::command]
pub fn delete_db_connection(app: tauri::AppHandle, id: String) -> Result<(), String> {
    delete_workspace_item(&app, "connections", "connections_index.json", &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sql_guard_allows_safe_queries_and_identifiers() {
        assert!(validate_readonly_sql("SELECT * FROM sales LIMIT 10").is_ok());
        assert!(validate_readonly_sql("SELECT updated_at, delete_flag FROM orders;").is_ok());
        assert!(
            validate_readonly_sql("WITH cte AS (SELECT id FROM t WHERE note = 'DELETE; DROP') SELECT * FROM cte")
                .is_ok()
        );
        assert!(
            validate_readonly_sql("-- comment mentioning UPDATE\n/* DROP TABLE x */\nSELECT 1").is_ok()
        );
    }

    #[test]
    fn sql_guard_blocks_writes_and_multistatement() {
        assert!(validate_readonly_sql("DELETE FROM orders").is_err());
        assert!(validate_readonly_sql("DROP TABLE orders").is_err());
        assert!(validate_readonly_sql("SELECT 1; DROP TABLE orders").is_err());
        assert!(validate_readonly_sql("INSERT INTO t VALUES (1)").is_err());
        assert!(validate_readonly_sql("UPDATE t SET a = 1").is_err());
        assert!(validate_readonly_sql("PRAGMA table_info(orders)").is_err());
        assert!(validate_readonly_sql("EXEC sp_executesql N'SELECT 1'").is_err());
        assert!(validate_readonly_sql("SELECT * INTO OUTFILE '/tmp/x' FROM t").is_err());
    }

    #[test]
    fn strip_secrets_removes_password_and_sqlite_path() {
        let raw = r#"{"id":"c1","name":"db","password":"secret","sqliteFilePath":"/tmp/a.db"}"#;
        let clean = strip_secret_fields_json(raw).unwrap();
        assert!(!clean.contains("secret"));
        assert!(!clean.contains("sqliteFilePath"));
        assert!(clean.contains("\"name\":\"db\""));
    }

    #[test]
    fn sqlite_readonly_end_to_end() {
        let unique = format!(
            "biblocks_test_{}_{}.sqlite",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let db_path = std::env::temp_dir().join(unique);
        {
            let conn = SqliteConn::open(&db_path).unwrap();
            conn.execute_batch(
                "CREATE TABLE dim_region (id INTEGER PRIMARY KEY, name TEXT);
                 CREATE TABLE fact_sales (id INTEGER PRIMARY KEY, region_id INTEGER, amount REAL);
                 INSERT INTO dim_region VALUES (1, 'North'), (2, 'South');
                 INSERT INTO fact_sales VALUES (1, 1, 120.5), (2, 2, 85.0), (3, 1, 44.5);",
            )
            .unwrap();
        }

        let req = DbConnectRequest {
            id: Some("t1".into()),
            name: Some("TestSQLite".into()),
            driver: "sqlite".into(),
            host: None,
            port: None,
            database: None,
            username: None,
            password: None,
            ssl_mode: None,
            sqlite_file_name: Some("test.sqlite".into()),
            sqlite_file_path: Some(db_path.to_string_lossy().to_string()),
        };

        let test_res = sqlite_test(&req).unwrap();
        assert!(test_res.ok);
        assert!(test_res.server_version.starts_with("SQLite "));

        let tables = sqlite_list_tables(&req).unwrap();
        let names: Vec<String> = tables.iter().map(|t| t.name.clone()).collect();
        assert!(names.contains(&"dim_region".to_string()));
        assert!(names.contains(&"fact_sales".to_string()));

        let preview = sqlite_preview(&DbPreviewRequest {
            connection: req.clone(),
            schema: Some("main".into()),
            table: Some("fact_sales".into()),
            custom_sql: None,
            limit: Some(2),
        })
        .unwrap();
        assert_eq!(preview.columns.len(), 3);
        assert_eq!(preview.rows.len(), 2);
        assert!(preview.truncated);

        let cte_preview = sqlite_preview(&DbPreviewRequest {
            connection: req.clone(),
            schema: None,
            table: None,
            custom_sql: Some(
                "WITH agg AS (SELECT region_id, SUM(amount) AS total_amt FROM fact_sales GROUP BY region_id) SELECT * FROM agg ORDER BY region_id"
                    .into(),
            ),
            limit: Some(10),
        })
        .unwrap();
        assert_eq!(cte_preview.rows.len(), 2);

        let blocked = sqlite_preview(&DbPreviewRequest {
            connection: req,
            schema: None,
            table: None,
            custom_sql: Some("DELETE FROM fact_sales".into()),
            limit: Some(10),
        });
        assert!(blocked.is_err());

        let _ = fs::remove_file(&db_path);
    }
}
