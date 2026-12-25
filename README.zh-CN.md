# BI Blocks（报表积木）

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/chengdesong/bi-blocks/actions/workflows/ci.yml/badge.svg)](https://github.com/chengdesong/bi-blocks/actions/workflows/ci.yml)
[![Web Playground](https://img.shields.io/badge/在线体验-Web%20Playground-0F766E)](https://chengdesong.github.io/bi-blocks/?lang=zh)
[![Platforms](https://img.shields.io/badge/平台-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Web%20%7C%20CLI-4338CA)](#快速上手)
[![Version](https://img.shields.io/badge/Version-2.1.0-059669)](#路线图)

[English](./README.md) | **简体中文**

> **BI Blocks（报表积木）** 是一款开源、离线优先、原生面向 AI 的 **Power BI（PBIP / TMDL / PBIR）工作台、编译器与静态检查器**，同时支持 macOS、Windows、Linux、浏览器与 CI 流水线。

拖入杂乱的 Excel / CSV → 自动体检并修复 **7 类高频脏数据** → 构建星型模型与安全 DAX 配方 → 16:9 真实数据交互预览 → 导出通过静态门禁检查、可直接用 Power BI Desktop 打开并纳入 Git 管理的 `.pbip` 工程。

---

### [立即在线体验 Web Playground →](https://chengdesong.github.io/bi-blocks/?lang=zh)
**零安装、100% 浏览器本地计算、免登录、无后端、数据绝不上传服务器。**

![BI Blocks v2.1 — 三栏 Power BI IDE 演示](./docs/assets/bi-blocks-demo.gif)

---

## 架构总览

一套纯 TypeScript 核心引擎（`src/engine/`，零 DOM 依赖）统一驱动全部形态：

```text
                ┌──────────────────────────────────────────┐
                │  src/engine/ (100% 纯 TS，零 DOM 依赖)   │
                │  profiler · mCleaner · daxRecipes        │
                │  modelCompiler · pbirCompiler · gates    │
                │  dissector · harvester · previewEval     │
                └───────┬───────────────┬──────────────┬───┘
                        │               │              │
         ┌──────────────▼──┐   ┌────────▼────────┐   ┌─▼───────────────────┐
         │ Web Playground  │   │ Tauri v2 桌面端  │   │ CLI (v2.0) 与       │
         │ (GitHub Pages)  │   │ Win / Mac / Lin │   │ MCP Server (v2.1)   │
         │ 100% 客户端运行  │   │ 磁盘直写/无跨域  │   │ esbuild ESM 单文件   │
         └─────────────────┘   └─────────────────┘   └─────────────────────┘
```

---

## 快速上手

### 1. 在线 Web Playground（10 秒体验）
打开 **[https://chengdesong.github.io/bi-blocks/?lang=zh](https://chengdesong.github.io/bi-blocks/?lang=zh)**，点击加载内置演示样本（包含表头偏移、纵向合并、横排期间宽表、合计行、脏数值等全部问题），体验 16:9 切片器联动预览并一键导出 `.pbip` ZIP。

### 2. 桌面客户端（macOS / Windows / Linux）
前往 [GitHub Releases](https://github.com/chengdesong/bi-blocks/releases) 下载：
- **Windows**：`.msi` / NSIS `.exe`
- **macOS（Apple Silicon & Intel 通用包）**：`.dmg`
- **Linux**：`.AppImage` / `.deb`

> **macOS 首次打开提示（未签名开源包）：** 如遇 Gatekeeper 提示无法验证开发者或应用已损坏，将 **BI Blocks.app** 拖入 `/Applications` 后执行：
> ```bash
> xattr -cr /Applications/"BI Blocks".app
> ```

### 3. 独立 Node CLI（`bi-blocks`）
需要 Node 20+：

```bash
git clone https://github.com/chengdesong/bi-blocks.git
cd bi-blocks
npm install && npm run build:cli

# 1. 生成演示 PBIP 工程（支持目录或 .zip）并运行 G1 静态门禁
node dist-cli/bi-blocks.mjs demo --out ./DemoProj --lang zh --theme ocean_slate

# 2. 体检 Excel/CSV 并导出清洗计划 JSON
node dist-cli/bi-blocks.mjs profile sales.xlsx --json --out plan.json

# 3. 端到端将脏表格编译为通过门禁的 PBIP 工程
node dist-cli/bi-blocks.mjs build sales.xlsx --out ./SalesBI --culture zh-CN --data-mode inline --strict

# 4. 在 CI 中静态检查任意 PBIP 目录或 ZIP（发现错误退出码为 1，加 --strict 时警告也阻断）
node dist-cli/bi-blocks.mjs validate ./SalesBI --strict

# 5. 免 Power BI Desktop 拆解页面、视觉对象、关系、M 源与 DAX 度量值
node dist-cli/bi-blocks.mjs dissect ./SalesBI --format md --out ./report-docs.md
```

---

## 核心能力

### 7 类脏 Excel 自动检测与修复
| # | 问题类型 | 自动检测与 Power Query M 生成 |
| :-: | :--- | :--- |
| 1 | **表头偏移** | 自动识别真实表头上方标题/说明行并跳过 |
| 2 | **纵向合并单元格** | 识别合并区域并安全生成 `Table.FillDown` |
| 3 | **横排期间宽表** | 识别 `2025年1月`、`Jan 2025`、`2025-Jan`、`FY25 Q1`、`Q1 2025`、`M01` 等横排期间并逆透视为长表 |
| 4 | **合计/汇总行** | 识别 `合计`、`小计`、`Grand Total`、`Subtotal`、`Summary` 等汇总行，避免重复汇总 |
| 5 | **脏数值文本** | 自动清洗 `$`/`€`/`£`/`¥`/`￥` 货币符、会计负数括号 `($1,250.50)`、百分比、千分位及 `-`/`N/A`/`#DIV/0!` |
| 6 | **日期字段识别** | 识别日期列并自动关联共享日期维表 `Dim_Date`（`dataCategory: Time`） |
| 7 | **重复主键** | 识别维度表候选主键重复记录并提供去重步骤 |

### G1 静态门禁规则（CI 可集成）
覆盖编码、安全、TMDL 语法、M 语法、DAX 安全、认证 HTML 视觉与 1600×900 几何防重叠：
- **编码与安全**：`G-ENC-01`（禁止 UTF-8 BOM）、`G-SEC-01`（禁止个人绝对路径）、`G-SEC-02`（疑似明文凭据）
- **TMDL / M / DAX**：`G-TMDL-01`（顶格 `ref` 与成对 `cultures/<culture>.tmdl`）、`G-TMDL-02`（列必须含 `sourceColumn:`）、`G-M-01`（禁止不兼容 `type table [...]`）、`G-DAX-01`（禁止裸除号 `/`）、`G-DAX-02`（警惕 DAX 保留字 `VAR`）
- **HTML 与 PBIR 几何**：`G-HTML-01`（仅允许微软认证 `HTML Content Secure`）、`G-HTML-02`（禁用 `<script>`/`<iframe>`/`<object>`/`<embed>`）、`G-HTML-03`（非白名单外网链接告警）、`G-HTML-04`（强制绑定 `content` 角色）、`G-PBIR-01`（JSON 合法性）、`G-GEO-01`（视觉对象零重叠）、`G-GEO-02`（画布边界检查）

### 模板、主题与辅助能力
- **6 套商业母版**：`cover`（封面首页）、`executive_overview`（管理层经营总览）、`variance_diagnosis`（预算/目标偏差诊断）、`financial_matrix`（财务报表矩阵）、`china_multiview`（单页多视角中国式分析 / HTML Secure）、`detail_drillthrough`（明细穿透与隐藏导出页）
- **6 套原创配色**：`ocean_slate`、`emerald_ledger`、`tech_indigo`、`warm_amber`、`crimson_ink`、`morandi_mist`
- **老报表拆解与模板吸收**：支持 `.pbip` / `.pbit` / `.pbix` 浏览与导出 DAX（Markdown/CSV），一键脱敏吸收为个人可复用模板包（`.biblocks-tpl.zip`）
- **BYOK AI 副驾驶（可选）**：不配 Key 亦可 100% 离线使用；填入自己的 API Key 后仅发送脱敏元数据（绝不上传原始行数据）。静态网页版受浏览器 CORS 限制，桌面版无跨域限制。
- **双语双 Culture**：默认英文界面与 `en-US`，支持顶部一键 `EN / 中文` 切换并完整保留 `zh-CN` 中文 Excel 与 TMDL 工作流。

---

## 配套工具：Power BI 开源套件

BI Blocks 与 [**powerbi-agent-kit**](https://github.com/chengdesong/powerbi-agent-kit)（`pbi-kit`）组成互补的双仓 Power BI 开源工作流：

- **`bi-blocks`（可视化工作台与编译器）**：负责从脏 Excel/CSV 0→1 清洗建模、星型模型与 DAX 配方、6 套模板×6 套主题、16:9 离线预览及 G1 静态检查。
- **`powerbi-agent-kit`（Agent 技能与真机验收套件）**：负责二进制 `.pbix` 深度解析（`pbixray`）、AI Agent 规范（`SKILL.md`）与行号索引（`pbi-kit map`）、企业级建模与 SQL 安全门禁（`pbi-kit gate`），以及 Power BI Desktop 真机 DAX 实时对账（`pbi-kit dax`）与多页自动截图（`pbi-kit capture`）。

```bash
# 1. 用 BI Blocks 将脏表格编译为通过静态门禁的 PBIP 工程
node dist-cli/bi-blocks.mjs build sales.xlsx --out ./SalesBI --strict

# 2. 用 powerbi-agent-kit 运行企业级星型模型、DAX 与安全门禁
pbi-kit gate ./SalesBI --fail-on-warning

# 3. 执行真机 DAX 对账与多页截图验收（Windows 原生或 --ssh-host）
pbi-kit capture ./SalesBI --pages 2 --out ./verify_shots
```

---

## 路线图

- **v2.2（已完成本地实现）**：原生 Rust 只读数据库连接器（`SQL Server` / `PostgreSQL` / `MySQL` / `SQLite`，双层 `SELECT`/`WITH` 只读 SQL 守卫、零凭据落盘）与 `Folder.Files` 文件夹批量合并（覆盖桌面端、Web 体验版与 CLI `--merge-folder`）。
- **v2.1（已发布）**：Antigravity 风格三栏 IDE 工作台、多项目工作区持久化（Tauri Rust + 浏览器 IndexedDB）、拆解档案库与跨版本 Diff、老报表一键翻新（`.pbip` 原样保模与 `.pbit` TMDL 合成）、零 CDN 单文件 HTML 诊断与 DAX 报告卡（可开关引流角标），以及零 Key 离线确定性 Copilot 快捷规划。
- **v2.0（已发布）**：英文优先全量 i18n、国际化脏数据引擎、双 TMDL Culture（`en-US` / `zh-CN`）、GitHub Pages 在线体验版、Win/Mac/Linux 桌面发布矩阵、独立 `bi-blocks` CLI、G1 静态检查器与 MIT 开源社区文档。
- **v2.3+（规划中）**：
  - `@bi-blocks/mcp`（Stdio MCP Server），为 Claude Code / Cursor / Codex / Antigravity 提供原生 Power BI 工具。
  - 评估可选轻量插件/Sidecar 支持压缩二进制 `.pbix` 的 `DataModel` 提取。

---

## 诚实说明与免责声明

- **静态校验 ≠ Desktop 运行时验证**：门禁通过仅代表「结构校验通过（待 Power BI Desktop 打开验证）」，请务必在 Power BI Desktop 中实际打开确认。如需自动化实时 DAX 对账与 Power BI Desktop 多页截图验收，可搭配 [powerbi-agent-kit](https://github.com/chengdesong/powerbi-agent-kit)（`pbi-kit dax` / `pbi-kit capture`）。
- **认证 HTML 视觉对象**：`china_multiview` 母版使用微软 AppSource 认证视觉对象 `HTML Content Secure`，首次在 Power BI Desktop 打开需联网自动加载；其余 5 套母版均为 100% 原生离线视觉对象。
- **二进制 `.pbix` 限制**：若 `.pbix` 仅含压缩二进制 VertiPaq `DataModel` 而无明文 `DataModelSchema`，本工具会完成页面布局与字段引用拆解，并诚实提示在 Power BI Desktop 中导出 `.pbit` 后重新导入以查看全量关系与 DAX。如需免 Power BI Desktop 的二进制 `.pbix` DataModel/DAX/M 深度解析，可使用 [powerbi-agent-kit](https://github.com/chengdesong/powerbi-agent-kit) 的 `pbi-kit inspect`。
- **非官方声明**：BI Blocks 为独立开源项目，与 Microsoft Corporation 无隶属、背书或赞助关系。

---

## 开源协议与作者

基于 [MIT License](./LICENSE) 开源 — Copyright (c) 2026 **Ryan Song (宋承德)**。
