# BI Blocks

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/chengdesong/bi-blocks/actions/workflows/ci.yml/badge.svg)](https://github.com/chengdesong/bi-blocks/actions/workflows/ci.yml)
[![Web Playground](https://img.shields.io/badge/Web%20Playground-Live%20Demo-0F766E)](https://chengdesong.github.io/bi-blocks/)
[![Platforms](https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Web%20%7C%20CLI-4338CA)](#quickstart)
[![Version](https://img.shields.io/badge/Version-2.1.0-059669)](#roadmap)

**English** | [简体中文](./README.zh-CN.md)

> **BI Blocks** is the open-source, offline-first, AI-native **Power BI (PBIP / TMDL / PBIR) studio, compiler, and linter** for macOS, Windows, Linux, the browser, and CI pipelines.

Drop messy Excel/CSV spreadsheets in → auto-detect and fix 7 real-world dirty-data patterns → build a Star Schema with safe DAX recipes → preview interactively at 16:9 → export a clean, gated `.pbip` project ready for Power BI Desktop and Git.

---

### [Try the Live Web Playground →](https://chengdesong.github.io/bi-blocks/)
**Zero install. 100% client-side. No sign-in, no backend, no data ever leaves your browser.**

![BI Blocks v2.1 — 3-Pane Power BI IDE Demo](./docs/assets/bi-blocks-demo.gif)

---

## Architecture

One pure TypeScript engine (`src/engine/`, zero DOM dependencies) powers every surface:

```text
                ┌──────────────────────────────────────────┐
                │  src/engine/ (100% Pure TS, Zero DOM)    │
                │  profiler · mCleaner · daxRecipes        │
                │  modelCompiler · pbirCompiler · gates    │
                │  dissector · harvester · previewEval     │
                └───────┬───────────────┬──────────────┬───┘
                        │               │              │
         ┌──────────────▼──┐   ┌────────▼────────┐   ┌─▼───────────────────┐
         │ Web Playground  │   │ Tauri v2 Desktop│   │ CLI (v2.0) &        │
         │ (GitHub Pages)  │   │ Win / Mac / Lin │   │ MCP Server (v2.1)   │
         │ 100% Client-Side│   │ Disk + No-CORS  │   │ esbuild ESM bundle  │
         └─────────────────┘   └─────────────────┘   └─────────────────────┘
```

---

## Quickstart

### 1. Web Playground (10-Second Trial)
Open **[https://chengdesong.github.io/bi-blocks/](https://chengdesong.github.io/bi-blocks/)**, click **Load Sample Data** (*Northstar Retail* — an intentionally dirty multi-sheet financial workbook), inspect the 7 auto-detected fixes, interact with live 16:9 slicers & charts, and download the compiled `.pbip` ZIP.

### 2. Desktop App (macOS / Windows / Linux)
Download installers from [GitHub Releases](https://github.com/chengdesong/bi-blocks/releases):
- **Windows**: `.msi` / NSIS `.exe`
- **macOS (Apple Silicon & Intel Universal)**: `.dmg`
- **Linux**: `.AppImage` / `.deb`

> **macOS first launch (unsigned open-source build):** If Gatekeeper displays an unidentified developer or damaged warning, move **BI Blocks.app** to `/Applications` and run:
> ```bash
> xattr -cr /Applications/"BI Blocks".app
> ```

### 3. Standalone Node CLI (`bi-blocks`)
Build and run locally with Node 20+:

```bash
git clone https://github.com/chengdesong/bi-blocks.git
cd bi-blocks
npm install && npm run build:cli

# 1. Generate a sample PBIP project (or .zip) with G1 gate checks
node dist-cli/bi-blocks.mjs demo --out ./DemoProj --lang en --theme ocean_slate

# 2. Profile messy Excel/CSV files & inspect 7 dirty-data issues
node dist-cli/bi-blocks.mjs profile sales.xlsx --json --out plan.json

# 3. Compile messy spreadsheets straight into a gated PBIP project
node dist-cli/bi-blocks.mjs build sales.xlsx --out ./SalesBI --culture en-US --data-mode inline --strict

# 4. Lint any PBIP directory or ZIP in CI (exits 1 on blocking errors, or warnings with --strict)
node dist-cli/bi-blocks.mjs validate ./SalesBI --strict

# 5. Dissect pages, visuals, relationships, M sources & DAX without Power BI Desktop
node dist-cli/bi-blocks.mjs dissect ./SalesBI --format md --out ./report-docs.md
```

---

## Key Highlights

### 7 Dirty-Excel Auto-Fixes
| # | Issue | What BI Blocks Detects & Generates |
| :-: | :--- | :--- |
| 1 | **Header Offset** | Detects title/note banners above the real table header and skips them in Power Query M. |
| 2 | **Merged Vertical Cells** | Identifies vertical merge spans and applies `Table.FillDown` safely. |
| 3 | **Wide Period Columns** | Spots cross-tab month/quarter headers (`Jan 2025`, `2025-Jan`, `FY25 Q1`, `Q1 2025`, `M01`, `2025年1月`) and unpivots them into tidy long tables. |
| 4 | **Subtotal / Total Rows** | Flags `Grand Total`, `Subtotal`, `Sub-total`, `Summary`, `合计`, `小计` rows to prevent double-counting. |
| 5 | **Dirty Numeric Text** | Parses global currencies (`$`, `€`, `£`, `¥`, `￥`), accounting parenthesis negatives `($1,250.50)`, percentages, commas, and error placeholders (`-`, `N/A`, `#DIV/0!`). |
| 6 | **Date Columns** | Normalizes date candidates and links fact tables to a generated `Dim_Date` table (`dataCategory: Time`). |
| 7 | **Duplicate Keys** | Detects duplicate key rows on dimension candidates and offers deterministic deduplication. |

### G1 Static Gate Rules (CI-Ready Linter)
Every compiled PBIP bundle — and any external project passed to `bi-blocks validate` — is checked deterministically:

| Rule ID | Severity | Check |
| :--- | :---: | :--- |
| `G-ENC-01` | Error | Rejects UTF-8 BOM headers (Power BI Desktop requires UTF-8 without BOM). |
| `G-SEC-01` | Error | Blocks leaked personal absolute paths (`/Users/...` or `C:\Users\...`). |
| `G-SEC-02` | Error | Flags possible plaintext credentials (`Password=`, `AccountKey=`, `Bearer ...`, SAS tokens). |
| `G-TMDL-01` | Error | Enforces column-0 `ref table` / `ref cultureInfo` in `model.tmdl` and paired `cultures/<culture>.tmdl`. |
| `G-TMDL-02` | Error | Ensures every TMDL column block declares `sourceColumn:`. |
| `G-M-01` | Error | Rejects incompatible `type table [...]` M syntax in favor of `#table(...)` + `Table.TransformColumnTypes`. |
| `G-DAX-01` | Error | Flags raw division operator `/` in measures (requires safe `DIVIDE()`). |
| `G-DAX-02` | Error | Warns against DAX reserved keywords used as `VAR` identifiers. |
| `G-HTML-01` | Error | Allows only Microsoft-certified `HTML Content Secure` (`htmlContent443BE3AD55E043BF878BED274D3A6865`). |
| `G-HTML-02` | Error | Blocks forbidden embedded tags (`<script>`, `<iframe>`, `<object>`, `<embed>`). |
| `G-HTML-03` | Warning | Flags non-allowlisted external URLs inside report/model assets. |
| `G-HTML-04` | Error | Verifies `HTML Content Secure` visuals bind the `content` role to prevent silent blank visuals. |
| `G-PBIR-01` | Error | Validates JSON integrity of `report.json`, `page.json`, and `visual.json`. |
| `G-GEO-01` | Error | Enforces zero bounding-box overlap between visuals on each page. |
| `G-GEO-02` | Warning | Flags visuals extending outside the `1600×900` canvas bounds. |

### 6 Commercial Templates × 6 Original Themes
- **Templates**: `cover` (*Executive Cover*), `executive_overview` (*Executive Overview*), `variance_diagnosis` (*Budget & Variance Diagnosis*), `financial_matrix` (*Financial Statement Matrix*), `china_multiview` (*Executive Multi-View (HTML Secure)*), `detail_drillthrough` (*Detail Drillthrough & Export*).
- **Themes**: `ocean_slate`, `emerald_ledger`, `tech_indigo`, `warm_amber`, `crimson_ink`, `morandi_mist` — WCAG-friendly palettes emitting valid Power BI theme JSON.

### Additional Capabilities
- **Live 16:9 Offline Preview**: Real cleaned in-memory data drives ECharts visuals, KPI cards, and dropdown/tile slicers before export.
- **Legacy Dissector & Template Harvester**: Inspect `.pbip`, `.pbit`, and `.pbix` files (pages, visuals, relationships, M sources, DAX exported to Markdown/CSV) and harvest sanitized reusable templates (`.biblocks-tpl.zip`).
- **BYOK Privacy-First AI Copilot (Optional)**: Works 100% offline with zero AI keys. Optionally bring your own OpenAI, Anthropic, DeepSeek, Qwen, Kimi, Zhipu, or local Ollama key — only sanitized schema metadata is sent, never raw rows. (In the static Web Playground, endpoints must allow browser CORS or run via local Ollama; the Desktop app has no browser CORS restriction.)
- **Dual Culture & Bilingual UX**: English-first (`en-US` TMDL culture default) with an instant `EN / 中文` UI toggle and full `zh-CN` Chinese Excel/TMDL support.

---

## Companion Toolkit: Power BI Open-Source Suite

BI Blocks is designed to pair with [**powerbi-agent-kit**](https://github.com/chengdesong/powerbi-agent-kit) (`pbi-kit`) as a complementary two-repo Power BI workflow:

- **`bi-blocks` (Studio & Compiler)** — visual 0→1 authoring from messy Excel/CSV spreadsheets, Star Schema & DAX recipes, 6 templates × 6 themes, 16:9 offline preview, and G1 static linting.
- **`powerbi-agent-kit` (Agent Skill & Verification Kit)** — headless binary `.pbix` DataModel extraction (`pbixray`), AI Agent `SKILL.md` & line-accurate `pbi-kit map`, enterprise modeling/SQL-security gates (`pbi-kit gate`), and automated Power BI Desktop live DAX reconciliation (`pbi-kit dax`) & multi-page screenshots (`pbi-kit capture`).

```bash
# 1. Compile messy spreadsheets into a gated PBIP project with BI Blocks
node dist-cli/bi-blocks.mjs build sales.xlsx --out ./SalesBI --strict

# 2. Run enterprise Star Schema, DAX & security gates with powerbi-agent-kit
pbi-kit gate ./SalesBI --fail-on-warning

# 3. Verify live DAX truth & capture Desktop screenshots (Windows native or --ssh-host)
pbi-kit capture ./SalesBI --pages 2 --out ./verify_shots
```

---

## Roadmap

- **v2.2 (In Tree · Local Ready)**: Native Rust read-only database connectors (`SQL Server` / `PostgreSQL` / `MySQL` / `SQLite` with dual-layer `SELECT`/`WITH` SQL guard and zero credential persistence) and `Folder.Files` batch Excel/CSV merge (Desktop, Web Playground, and CLI `--merge-folder`).
- **v2.1 (Shipped)**: Antigravity-style 3-pane IDE workbench, multi-project workspace persistence (Tauri Rust + browser IndexedDB), dissection archive & side-by-side diff, 1-click legacy report rebuild (`.pbip` model preservation & `.pbit` TMDL synthesis), zero-CDN shareable HTML diagnostic & DAX report card (toggleable attribution), and offline deterministic Copilot quick-plans.
- **v2.0 (Shipped)**: English-first i18n, global dirty-data engine, dual TMDL cultures (`en-US` / `zh-CN`), GitHub Pages Web Playground, cross-platform Tauri v2 release matrix, standalone `bi-blocks` CLI, G1 static linter, MIT open-source community files.
- **v2.3+ (Planned)**:
  - `@bi-blocks/mcp` stdio MCP server for Claude Code, Cursor, Codex, and Antigravity (`profile_spreadsheets`, `build_pbip`, `validate_pbip`, `dissect_pbi`, `list_dax_recipes`).
  - Optional lightweight binary `.pbix` `DataModel` dissection plugin/sidecar.

---

## Honest Limitations & Disclaimer

- **Static Validation ≠ Desktop Runtime Verification**: Passing G1 gates means `"Static structure passed (verify in Power BI Desktop)"`. Always open generated `.pbip` projects in Power BI Desktop to confirm runtime rendering, refresh, and query folding. For automated live DAX reconciliation and multi-page Power BI Desktop screenshot verification, pair BI Blocks with [powerbi-agent-kit](https://github.com/chengdesong/powerbi-agent-kit) (`pbi-kit dax` / `pbi-kit capture`).
- **Certified HTML Custom Visual**: The `china_multiview` (*Executive Multi-View*) template uses Microsoft AppSource certified `HTML Content Secure`. First open in Power BI Desktop requires internet access to load the visual; the other 5 templates are 100% native offline visuals.
- **Compressed Binary `.pbix` Files**: When a `.pbix` contains an opaque binary VertiPaq `DataModel` without plaintext `DataModelSchema`, BI Blocks dissects the layout, visuals, and field references and honestly prompts you to export a `.pbit` from Power BI Desktop for full relationship and DAX extraction. If you need headless binary `.pbix` DataModel/DAX/M extraction without Power BI Desktop, use `pbi-kit inspect` from [powerbi-agent-kit](https://github.com/chengdesong/powerbi-agent-kit).
- **Non-Affiliation**: BI Blocks is an independent open-source project and is **not affiliated with, endorsed by, or sponsored by Microsoft Corporation**. Power BI, Power Query, DAX, TMDL, PBIR, and PBIP are trademarks of Microsoft Corporation.

---

## Development

```bash
npm install
npm run build:cli && npm test   # Build CLI + run Vitest suite
npm run build                   # TypeScript check + Vite production build
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md) for guidelines.

## License & Author

Released under the [MIT License](./LICENSE) — Copyright (c) 2026 **Ryan Song (宋承德)**.
