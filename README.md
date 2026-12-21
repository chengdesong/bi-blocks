# 报表积木 · BI Blocks

面向财务、运营、数据分析师与学生群体的独立离线 Power BI 桌面工具（Tauri v2 + React + TypeScript）。

## 核心功能
- **新建看板（5 步向导）**：拖入单/多个 `.xlsx` / `.xls` / `.csv`（自动识别 UTF-8 / UTF-8-SIG / GB18030），自动体检 **7 类脏数据**（表头偏移、纵向合并单元格、横排宽表期间、合计汇总行、脏数值文本、日期格式、重复主键），自动星型建模并生成 **7 组财务/经营 DAX 配方**，支持「免刷新即开预览（内嵌前 500 行）」与「本地文件夹刷新」双导出模式。
- **画布预览与微调（16:9 实时联动）**：基于清洗后的真实内存数据驱动 ECharts 图表、KPI 卡片、下拉/横向磁贴切片器联动筛选与多页管理，点击任意积木实时微调，修改严格双向绑定底层 `report_blueprint.json` IR。
- **老报表拆解与脱敏模板吸收**：导入 `.pbix` / `.pbit` / `.pbip`，浏览页面布局、模型关系与全量 DAX（支持导出 Markdown/CSV），一键脱敏吸收为个人可复用模板并严格拦截不安全标签与外网链接。
- **模板库管理**：6 套内置商业母版 × 6 套原创配色 + 个人模板导入/导出（`.biblocks-tpl.zip`）。
- **BYOK AI 副驾驶（可选）**：不配 API 也可 100% 离线跑通全部流程；填入自己的 DeepSeek / 通义千问 / Kimi / 智谱 / OpenAI / Claude / 本地 Ollama Key 后解锁智能改图与 DAX 白话解读（仅发送脱敏表结构元数据，绝不上传原始行数据）。

## 本地开发与验证
```bash
npm install
npm test        # Vitest 自动化回归测试
npm run build   # TypeScript 校验 + Vite 生产构建
npm run dev     # 启动浏览器预览（http://localhost:1420）
```

## Windows 安装包构建
- 方式一（推荐）：推送至 GitHub 后，触发 `.github/workflows/build-windows.yml`，自动在 `windows-latest` Runner 构建 `.msi` 与 NSIS `.exe` 安装包。
- 方式二：在已安装 Rust + WebView2 的 Windows 电脑执行 `npm run tauri:build`。

## 诚实说明
- 静态体检通过仅代表「结构校验通过（待 Power BI Desktop 打开验证）」。
- 「单页多视角中国式分析」母版使用微软 AppSource 认证视觉对象 `HTML Content Secure`，首次在 Power BI Desktop 打开时需保持联网自动加载。
- 压缩二进制 `.pbix` 不含明文 `DataModelSchema` 时，界面将诚实提示在 Power BI Desktop 一步导出 `.pbit` 后重新拆解以查看全量 DAX。
