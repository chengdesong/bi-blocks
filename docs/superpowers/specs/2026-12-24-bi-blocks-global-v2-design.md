# BI Blocks v2.0–v2.1 Global Open-Source Product Design

- **Date**: 2026-12-24
- **Product**: **BI Blocks** (`bi-blocks`, App ID: `com.biblocks.studio`)
- **License & Attribution**: MIT License — `Copyright (c) 2026 Ryan Song (宋承德)`
- **Monetization**: None (100% free, open source, zero telemetry, zero login, zero paywall)
- **Repository**: `/Users/songchengde/Documents/pbi-studio` (standalone Git repo, isolated from internal repos)

---

## 1. Intent & Why

Turn **BI Blocks** into a flagship, high-star global open-source project and personal technical IP pillar representing the intersection of real-world financial/BI dirty-data discipline and deterministic AI-ready engineering.

**One-line positioning:**
> **BI Blocks** — *The open-source, offline-first AI-native Power BI (PBIP / TMDL / PBIR) studio, compiler, and linter for macOS, Windows, Linux & the web.*

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **v2.0 (Global Launch Edition — Current Scope)**:
  1. **English-first full i18n (`EN` default + `中文` toggle)**: Typed zero-dependency dictionary (`src/i18n/`), URL `?lang=en|zh` & `localStorage` persistence, dual TMDL cultures (`en-US` / `zh-CN`), and flagship English sample dataset (*Northstar Retail*) alongside the preserved Chinese sample dataset.
  2. **Global Dirty-Data Engine**: Currency symbols (`$`, `€`, `£`, `¥`, `￥`), accounting parenthesis negatives `($1,250.50)`, international wide period headers (`Jan 2025`, `2025-Jan`, `FY25 Q1`, `Q1 2025`, `M01`), and subtotal tokens (`Grand Total`, `Sub-total`, `Summary`).
  3. **Zero-Install Live Web Playground**: Deployed automatically to GitHub Pages via GitHub Actions — 100% client-side, zero backend, zero data upload.
  4. **Cross-Platform Desktop CI**: GitHub Actions release matrix building Windows (`.msi` / `.exe`), macOS Universal (`.dmg`), and Linux (`.AppImage` / `.deb`) with macOS/Linux icons.
  5. **Standalone Node CLI (`bi-blocks`)**: Reusing the zero-DOM `src/engine/` for `demo`, `profile`, `build`, `validate` (CI-ready PBIP/TMDL/PBIR static linter), and `dissect`.
  6. **Flagship Open-Source Community Files**: MIT `LICENSE`, English `README.md`, `README.zh-CN.md`, `CONTRIBUTING.md`, `SECURITY.md`, and Issue templates.
- **v2.1 (AI / MCP Ecosystem — Planned, Not Implemented in v2.0)**:
  1. **`@bi-blocks/mcp`**: Stdio MCP Server exposing `profile_spreadsheets`, `build_pbip`, `validate_pbip`, `dissect_pbi`, and `list_dax_recipes` for Claude Code / Cursor / Codex / Antigravity.
  2. **Binary `.pbix` Dissection Enhancement**: Evaluate an optional lightweight plugin/sidecar for compressed binary `.pbix` `DataModel` extraction without bloating the ~15 MB desktop installer.

### Non-Goals
- No cloud accounts, telemetry, sync servers, backend APIs, or paid tiers.
- No heavy monorepo rewrite in v2.0 (keep single-repo Vite/Tauri/Vitest simplicity).
- No pixel-freeform overlapping drag canvas (preserve 1600×900 zero-overlap grid guardrails).

### Anti-Goals
- Zero company/internal S2 leakage (no company names, DW tables, personal paths, or secrets).
- Zero fake verification claims (static validation must explicitly state Power BI Desktop runtime verification is still required).
- Zero regressions in existing `zh-CN` / Chinese Excel workflows.

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :---: |
| **A. Cross-Platform GUI + Web Playground** | English i18n, GitHub Pages playground, Win/Mac/Linux Tauri builds | Fast to ship and visually compelling for BI/Mac users, but misses the fast-growing AI coding / CLI / CI ecosystem | Rejected |
| **B. Engine + Studio + CLI/MCP Trifecta** | Single pure-TS `src/engine/` powering Web Playground, cross-platform Desktop, `bi-blocks` CLI (v2.0), and `@bi-blocks/mcp` (v2.1) | Best balance of visual virality (Star magnet) and developer/CI/AI engineering depth (IP moat), low rewrite cost since `src/engine/` is already DOM-free | **Picked** |
| **C. Headless-First DevTools** | Prioritize CLI/linter/MCP over GUI | Strong niche developer credibility, but sacrifices the 10-second live 16:9 visual "aha moment" that drives viral reach | Rejected |

---

## 4. Architecture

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

### Confirmed Technical Decisions
1. **License**: MIT License, `Copyright (c) 2026 Ryan Song (宋承德)`.
2. **i18n**: Zero-dependency typed `src/i18n/{en,zh,index}.ts` + Zustand `locale` (default `'en'`, `?lang=` param + `localStorage`).
3. **Dual TMDL Culture**: `ReportBlueprint.culture?: 'en-US' | 'zh-CN'` (defaults to `'en-US'`). Both `modelCompiler.ts` and `gates.ts` dynamically emit/validate the paired `definition/cultures/<culture>.tmdl`.
4. **Web Playground AI CORS Notice**: Keep Playground 100% static; AI settings modal clearly distinguishes browser CORS-enabled endpoints / local Ollama from Desktop zero-CORS proxy.
5. **CLI Packaging**: Single-repo `cli/index.ts` bundled by `esbuild` into `dist-cli/bi-blocks.mjs` (`#!/usr/bin/env node`), exposed via `package.json` `"bin"`.
6. **macOS Unsigned DMG**: Release notes include the Gatekeeper command (`xattr -cr /Applications/"BI Blocks".app`), with optional `APPLE_*` signing secret hooks ready for future use.
7. **Template ID Compatibility**: Keep `id: 'china_multiview'` unchanged; display as `Executive Multi-View (HTML Secure)` in English and `多视角综合分析` in Chinese.
8. **Dynamic Repository URL**: Avoid hardcoding unchangeable usernames across engine logic; README links point to the current remote and can be updated effortlessly if renamed.

---

## 5. Verification Criteria (v2.0)
1. `npm run build:cli && npm test` passes 100% (existing Chinese tests + new global profiler, dual-culture compiler/gate, and CLI end-to-end tests).
2. `npm run build` and `VITE_BASE_PATH=/bi-blocks/ npm run build` succeed with 0 TypeScript/Vite errors.
3. All 5 CLI subcommands (`demo`, `profile`, `build`, `validate`, `dissect`) pass end-to-end smoke checks in a clean temp directory with correct exit codes.
4. Security audit returns 0 hits for personal paths, internal company terms, or credentials.
5. Cross-platform icons (`icon.icns`, `icon.png`) and GitHub Actions YAML workflows (`ci.yml`, `deploy-playground.yml`, `release.yml`) validate cleanly.
