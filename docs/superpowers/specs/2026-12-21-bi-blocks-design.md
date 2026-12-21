# 报表积木 · BI Blocks（独立 Power BI 桌面工具）设计文档

- **日期**：2026-12-21
- **产品名称**：报表积木 · BI Blocks（App ID：`com.biblocks.studio`，安装程序名：`BI Blocks`）
- **定位**：面向 Windows 端财务、运营、数据分析师及学生群体的 9.9 元独立离线桌面工具
- **独立仓库**：`/Users/songchengde/Documents/pbi-studio`（完全独立 Git 仓库，与公司内部仓库 100% 物理与代码隔离）
- **授权模式**：免激活、免登录、开箱即用

---

## 一、意图与产品定位（Intent & Why）

Power BI Desktop 的最大痛点在于「脏 Excel 清洗 → 星型建模 → 写 DAX 度量值 → 专业排版」四道高门槛，以及老手接手存量 `.pbix` 时拆解公式、复用好版式的低效。

**报表积木 · BI Blocks** 将确定性 PBIP 编译引擎、实时离线数据预览、可视化积木微调、老报表拆解吸收、BYOK（自带模型 API）AI 副驾驶整合为 10–15 MB 级 Windows 离线桌面软件：
- **零环境配置**：双击安装即用，不依赖 Python/Node/Git；
- **零强制 AI 费用**：不配任何 API Key 也能通过本地规则跑通全部 A/B/C 流程；
- **100% 数据隐私**：Excel 原始数据纯本机内存计算，永不上传服务器；启用 BYOK AI 时仅发送脱敏的表结构元数据（表名/列名/类型/基数）或选中的 DAX 源码，严禁发送业务明细行；
- **开箱 10 秒惊艳体验**：内置脱敏「星河零售财务经营」演示数据集（含 7 类典型脏数据），新买家打开点一下「载入演示数据」即可完整体验清洗、预览、改图到导出 `.pbip`。

---

## 二、目标、非目标与反目标

### 目标（Goals）
1. **模块 A · 智能新建积木向导**：支持同时拖入单个或多个 `.xlsx`/`.xls`/`.csv` 文件（自动识别多 Sheet 及 UTF-8/UTF-8-SIG/GB18030）→ 自动体检 7 类脏数据并可勾选修复 + 清洗前后样本对比 → 自动识别事实/维度表、生成星型模型与 7 组财务/经营 DAX 配方 → 选母版与商业配色 → 导出完整 `.pbip` 目录（及 `.zip`），跑完 G1 静态体检并支持 Windows 一键唤起 Power BI Desktop，附带「首次打开 Power BI 开启 PBIR/PBIP 3 步图文指引」。
2. **模块 B · 真实数据离线预览与可视化微调画布**：在工具内 16:9（1600×900 等比缩放）实时渲染买家清洗后的真实数据（ECharts 图表、防折叠 KPI 卡、联动筛选切片器、原生风格汇总表与多视角切换器）；支持多页增删排序、一键切模板/配色、点选槽位改标题/图表类型/指标绑定/数字格式/显隐；所有修改双向绑定同一份 `report_blueprint.json` IR，做到「所见即所编译」。
3. **模块 C · 老报表拆解体检与个人模板吸收器**：拖入 `.pbip` 目录、`.pbit` 模板或 `.pbix` 文件，免开 Power BI 即可查看页面/视觉对象、字段引用、表关系与全量 DAX 清单（支持搜索、导出 Markdown/CSV 说明书、BYOK AI 白话解读），并支持一键「脱敏吸收为个人模板」沉淀至本机模板库，直接在模块 A/B 复用。
4. **模块 D · 模板库**：管理 6 套内置商业母版 + 个人吸收模板（带 SVG 线框缩略图），支持按模板新建、重命名/删除与导入/导出脱敏模板包（`.biblocks-tpl.zip`）。
5. **BYOK AI 副驾驶**：内置 DeepSeek、通义千问、Kimi、智谱 GLM、OpenAI、Anthropic Claude、本地 Ollama 与自定义 OpenAI 兼容端点预设（API Key 仅存本机，支持一键测速/连通性校验），赋能三处场景：① 智能规划看板蓝图；② 自然语言修改画布（生成受 Schema 校验的 Blueprint Patch，预览差异后一键应用/撤销）；③ 老报表 DAX 白话解读与优化建议。

### 非目标（Non-goals）
- 不做账号系统、云同步、在线卡密鉴权服务器；
- 不做企业内网数据库（SQL Server/数仓）直连；
- 不做像素级自由拖拽重叠画布（保持 1600×900 网格槽位与零重叠护栏，防止新手把报表拖乱导致 Power BI 排版翻车）；
- 不在前端内嵌微软专有 VertiPaq 二进制解码引擎（二进制 `.pbix` 的 `DataModel` 通过诚实提示引导在 Desktop 一步导出 `.pbit` 解决）。

### 反目标（Anti-goals）
- **零公司资产污染**：严禁出现任何公司内部名称、业务规则、数仓表名、内网地址或品牌色硬编码；
- **零伪验收**：静态体检通过仅标「结构校验通过（待 Power BI Desktop 打开验证）」；
- **零账实不符**：预览引擎与生成的 Power Query M 遵循同一套清洗与聚合语义。

---

## 三、技术路线选型（Approaches & Pick）

| 路线 | 结论 | 关键权衡 |
| :--- | :---: | :--- |
| 1. 纯前端静态网页版 | 放弃 | 零安装但国内大模型 API 受浏览器 CORS 限制，且无法一键唤起本机 Power BI Desktop |
| **2. Tauri v2 + React + TS 独立桌面软件** | **已选定** | **安装包仅 ~10–15 MB（复用 Windows 自带 WebView2），原生目录读写 + Rust 无 CORS 代理任意大模型 + 一键打开 Power BI Desktop；95% 核心代码在纯浏览器 dev 模式即可运行与单测** |
| 3. Python FastAPI + PyInstaller | 放弃 | Windows 打包 70–120 MB 且极易被 360/Windows Defender 误杀，9.9 元零售售后风险过高 |

---

## 四、核心引擎与契约规范（100% 纯 TypeScript，无 DOM 依赖）

1. **多表输入、星型建模与 7 类脏数据清洗一致性语义**（`profiler.ts` + `mCleaner.ts`）
   - `header_offset` / `merged_cells` / `wide_period_columns`（`Table.UnpivotOtherColumns`） / `subtotal_rows` / `dirty_numeric_columns` / `date_columns` / `duplicate_keys`（仅 `Dim_*` 去重，`Fact_*` 绝不静默去重）。
   - 双导出数据模式：`local_folder`（`DataFolder = "DATA_FOLDER_PATH"` + 相对文件名）与 `inline_embedded`（前 500 行清洗后数据编译为 `#table({...}, {...})` + `Table.TransformColumnTypes`）。
2. **7 组财务/经营 DAX 配方与离线预览求值边界**（`daxRecipes.ts` + `previewEvaluator.ts`）
   - 基础聚合与安全比率、时间智能、预算/目标偏差、财务利润与期初/期末、排名与结构、原生微图 SVG、认证版 `HTML Content Secure` 复合视觉 + `raw_dax` 逃生舱（预览诚实标示未求值）。
3. **6 套内置商业母版 × 6 套商业配色**（`templates.ts` + `themes.ts`）
   - `cover` / `executive_overview` / `variance_diagnosis` / `financial_matrix` / `china_multiview`（标注首次加载需联网获取微软认证 `HTML Content Secure`）/ `detail_drillthrough`。
   - `ocean_slate` / `emerald_ledger` / `tech_indigo` / `warm_amber` / `crimson_ink` / `morandi_mist`。
4. **TMDL & PBIR 锁定版本与桌面真机铁律**（`modelCompiler.ts` + `pbirCompiler.ts` + `gates.ts`）
   - `compatibilityLevel: 1601`（UDF 时 `1702`）、`sourceQueryCulture: zh-CN`、column-0 `ref table` / `ref cultureInfo zh-CN`、成对 `cultures/zh-CN.tmdl`、`_Measures` `Dummy` 带 `sourceColumn: [Dummy]`、同行三反引号多行 DAX、`v` 前缀 `VAR`、`DIVIDE()`、schema-pinned PBIR JSON、经典 `card` 防折叠、下拉/横向磁贴 `slicer`、UTF-8 无 BOM。
5. **老报表拆解与严格脱敏吸收**（`dissector.ts` + `harvester.ts`）
   - `.pbip`/`.pbit`/`.pbix` 全量或诚实降级解析、DAX 导出 Markdown/CSV、脱敏剥离数据字段/筛选器/文案/凭据/路径、拦截非认证 HTML 与 `<script|iframe|object|embed` 与非白名单外网 URL。

---

## 五、Tauri v2 架构与出包策略

- 前端栈：React 19 + Vite 6 + TypeScript 5 + Tailwind CSS v4 + Zustand + ECharts + SheetJS (`xlsx`) + JSZip + `lucide-react` + Vitest。
- 平台适配层 `src/services/platform.ts`：自动识别 `window.__TAURI_INTERNALS__`，桌面端调用 5 个窄 Rust 命令，浏览器 dev 模式自动降级。
- Windows 自动出包：`.github/workflows/build-windows.yml` 在 `windows-latest` Runner 自动构建 NSIS `.exe` 与 `.msi`。

---

## 六、验收标准
1. Vitest 全量通过；
2. 零公司品牌词与个人路径残留；
3. `npm run build` 0 TS/Vite 错误；
4. 真实浏览器端到端走查通过；
5. `src-tauri/` 与 GitHub Actions CI 就绪。
