# BI Blocks M2 (`v2.2`) — Native Read-Only DB Connectors & `Folder.Files` Batch Merge

- **Date**: 2026-12-25
- **Target Version**: `v2.2.0`
- **License**: MIT (offline-first, local-only, zero telemetry, zero credential persistence)

---

## 1. Goals

Add two high-value enterprise data ingestion paths to BI Blocks while keeping `src/engine/` 100% pure TypeScript (zero DOM/Tauri imports) and preserving full compatibility across Desktop, Web Playground, and CLI:

1. **Native Rust Read-Only Database Connectors (`src-tauri/src/db.rs`)**:
   - Support **SQL Server** (`tiberius`), **PostgreSQL** (`tokio-postgres` + `rustls`), **MySQL** (`mysql_async` + `rustls`), and **SQLite** (`rusqlite` bundled, opened with `SQLITE_OPEN_READ_ONLY`).
   - All TLS backends use `rustls` (zero system OpenSSL dependency across Windows / macOS / Linux CI).
   - Hard runtime limits: 15s connect/query timeout, max 10,000 preview rows (default 2,000).
   - Emit G1-clean Power Query M scripts using parameterized `expressions.tmdl` (`DbServer`, `DbName`, `SqliteDsn`) — never hardcoding passwords or personal filesystem paths.

2. **`Folder.Files` Batch Spreadsheet Merge (`src/engine/folderMerger.ts`)**:
   - Merge a folder of monthly/regional `.xlsx`, `.xls`, or `.csv` files into a single unified table with schema-drift warnings and optional `SourceFile` lineage column.
   - Ignore OS/Office transient files (`~$*`, `.DS_Store`, `._*`).
   - Emit dynamic Power Query `Folder.Files(DataFolder)` M scripts so future files dropped into the folder refresh automatically in Power BI Desktop.

---

## 2. Security & Read-Only Guardrails

1. **Dual-Layer Read-Only SQL Guard (`src/engine/sqlGuard.ts` + `src-tauri/src/db.rs`)**:
   - Strip `--` line comments, `/* ... */` block comments, and single/double-quoted string literals before keyword scanning (so identifiers like `updated_at` / `delete_flag` or literals like `'DELETE'` are not falsely rejected).
   - Allow at most one optional trailing `;`; reject any embedded `;` (blocks multi-statement injection).
   - Require the leading keyword to be `SELECT` or `WITH`.
   - Reject forbidden write/DDL/execution keywords as whole tokens: `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `CREATE`, `REPLACE`, `MERGE`, `EXEC`, `EXECUTE`, `GRANT`, `REVOKE`, `COMMIT`, `ROLLBACK`, `ATTACH`, `DETACH`, `VACUUM`, `CALL`, `COPY`, `LOAD`, `INTO OUTFILE`, `PRAGMA`.
2. **Zero Credential Persistence**:
   - Passwords exist in React component memory only for live Tauri IPC calls.
   - Both TypeScript (`workspaceStorage.ts`) and Rust (`save_db_connection`) defensively strip any `password` field before persisting connection profiles to `workspace/connections/` or IndexedDB (`bi_blocks_workspace_v1` v2 `connections` store).
   - Exported `.pbip` / `.tmdl` / `expressions.tmdl` files pass `G-SEC-01` (no `/Users/` or `C:\Users\`) and `G-SEC-02` (no `Password=`, `AccountKey=`, `Bearer ...`).

---

## 3. Three-Surface Compatibility

| Surface | Read-Only DB Connectors | `Folder.Files` Batch Merge |
| :--- | :--- | :--- |
| **Tauri v2 Desktop** | Full live Rust TCP/SQLite connect, schema browser, preview, import & PBIP compile | Native folder picker + merge + `Folder.Files` M export |
| **Web Playground** | Honest browser-TCP limitation banner; schema/SQL designer + sample DB metadata + G1-clean M export | Browser `webkitdirectory` folder picker + in-memory merge + `Folder.Files` M export |
| **Node CLI (`bi-blocks`)** | — (planned with M3 MCP/env integration) | `bi-blocks profile/build <dir> --merge-folder [--pattern all\|xlsx\|csv] [--source-col SourceFile] [--sheet <name>]` |

---

## 4. Verification Criteria

1. `npm run build:cli && npm test` passes 100% including `sqlGuard`, `folderMerger`, `dbConnectors`, and CLI `--merge-folder` suites.
2. `npm run build` and `VITE_BASE_PATH=/bi-blocks/ npm run build` pass with 0 TypeScript/Vite errors.
3. `cargo check --manifest-path src-tauri/Cargo.toml` and `cargo test --manifest-path src-tauri/Cargo.toml` pass with SQL guard + real temp SQLite integration tests.
4. Security scan across `src/`, `src-tauri/src/`, and `cli/` shows 0 personal paths, credentials, or internal identifiers.
