# BI Blocks v2.0 Global Open-Source Launch Plan

> Spec: `docs/superpowers/specs/2026-12-24-bi-blocks-global-v2-design.md`

- [x] **Task 0**: Persist approved design spec and implementation plan
- [ ] **Task 1**: Globalize core engine (`en-US` + `zh-CN` culture, accounting numbers/global periods/subtotals, English demo dataset, dynamic culture gate, bilingual template/theme metadata) + tests
- [ ] **Task 2**: Lightweight typed i18n (`src/i18n/{en,zh,index}.ts`) + full UI/service/Rust localization (English-first + `EN / 中文` toggle + Web Playground badge & CORS hint)
- [ ] **Task 3**: Standalone Node CLI (`cli/index.ts` -> `dist-cli/bi-blocks.mjs`: `demo`, `profile`, `build`, `validate`, `dissect`) + `tests/cli.test.ts`
- [ ] **Task 4**: Vite `VITE_BASE_PATH`, macOS/Linux icons (`icon.icns`, `icon.png`), `tauri.conf.json` v2.0.0, and GitHub Actions (`ci.yml`, `deploy-playground.yml`, `release.yml`)
- [ ] **Task 5**: MIT `LICENSE`, flagship `README.md`, `README.zh-CN.md`, `CONTRIBUTING.md`, `SECURITY.md`, Issue templates + full verification & security audit
