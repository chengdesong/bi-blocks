# Contributing to BI Blocks

Thank you for contributing to **BI Blocks**! Every bug report, feature idea, template, DAX recipe, and pull request helps make offline-first Power BI engineering better for everyone.

## Principles

1. **Zero Data Leakage**: Never commit real spreadsheets, `.pbix`/`.pbit` files from employers or clients, personal absolute paths (`/Users/...`, `C:\Users\...`), company names, or credentials. Always use synthetic fixtures.
2. **Engine Purity**: Keep everything under `src/engine/` 100% pure TypeScript with **zero DOM dependencies** so the same engine powers the Web Playground, Tauri Desktop App, `bi-blocks` CLI, and upcoming `@bi-blocks/mcp` server.
3. **Honest Verification**: Static G1 validation proves structural integrity only — never describe static checks as runtime Power BI Desktop verification unless you actually opened and verified the output in Power BI Desktop.
4. **Preserve Dual-Culture Support**: Changes to profiling, M generation, TMDL compilation, or static gates must keep both `en-US` and `zh-CN` workflows passing.

## Local Setup

```bash
git clone https://github.com/ryangucheng2022-sudo/bi-blocks.git
cd bi-blocks
npm install
```

### Common Commands

```bash
npm run dev         # Start browser playground at http://localhost:1420
npm run build:cli   # Bundle standalone CLI -> dist-cli/bi-blocks.mjs
npm test            # Run all Vitest suites (engine, dissector, preview, AI, CLI)
npm run build       # TypeScript check (tsc --noEmit) + Vite production build
npm run tauri:dev   # Run desktop shell (requires Rust toolchain)
```

## Pull Request Checklist

- [ ] `npm run build:cli && npm test` passes locally.
- [ ] `npm run build` completes with 0 TypeScript or Vite errors.
- [ ] New dirty-data rules, DAX recipes, or gate checks include unit tests with synthetic fixtures.
- [ ] UI text updates are added to both `src/i18n/en.ts` and `src/i18n/zh.ts`.
- [ ] No personal paths, secrets, or proprietary data appear in diffs.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
