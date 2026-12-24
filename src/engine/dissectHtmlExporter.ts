import type { AppLocale } from '../types/blueprint';
import type { DissectReport } from '../types/dissector';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeHealthScore(report: DissectReport): number {
  if (report.gateReport) {
    const raw = 100 - report.gateReport.errorCount * 20 - report.gateReport.warningCount * 5;
    return Math.max(0, Math.min(100, raw));
  }
  if (report.modelAvailability === 'layout_only_binary_pbix') {
    return 75;
  }
  return 95;
}

function formatAvailabilityLabel(availability: DissectReport['modelAvailability'], isZh: boolean): string {
  switch (availability) {
    case 'pbip_tmdl':
      return isZh ? '完整 PBIP / TMDL 源码' : 'Full PBIP / TMDL Source';
    case 'full_schema':
      return isZh ? '完整模型元数据 (.pbit)' : 'Full Model Schema (.pbit)';
    case 'layout_only_binary_pbix':
      return isZh ? '仅布局视图（二进制 .pbix）' : 'Layout Only (Binary .pbix)';
  }
}

/**
 * Generates a self-contained, zero-CDN, XSS-safe single-file HTML diagnostic & DAX report card.
 */
export function exportDissectReportHtml(
  report: DissectReport,
  options: {
    locale?: AppLocale;
    showAttribution?: boolean;
    title?: string;
  } = {},
): string {
  const locale: AppLocale = options.locale ?? 'en';
  const isZh = locale === 'zh';
  const showAttribution = options.showAttribution !== false;
  const pageTitle = options.title?.trim() || report.sourceName || (isZh ? 'Power BI 诊断报告' : 'Power BI Diagnostic Report');
  const healthScore = computeHealthScore(report);
  const healthTone = healthScore >= 85 ? '#059669' : healthScore >= 60 ? '#D97706' : '#DC2626';

  const copy = {
    subtitle: isZh ? '离线静态拆解诊断与 DAX 指标字典' : 'Offline Diagnostic Report Card & DAX Dictionary',
    health: isZh ? '健康评分' : 'Health Score',
    pages: isZh ? '报表页面' : 'Pages',
    visuals: isZh ? '视觉对象' : 'Visuals',
    tables: isZh ? '数据表' : 'Tables',
    relationships: isZh ? '表关系' : 'Relationships',
    measures: isZh ? 'DAX 度量值' : 'DAX Measures',
    secPages: isZh ? '页面与视觉对象清单' : 'Pages & Visuals Breakdown',
    secModel: isZh ? '数据模型与表关系' : 'Data Model & Relationships',
    secDax: isZh ? '可检索 DAX 指标字典' : 'Searchable DAX Dictionary',
    secGates: isZh ? '静态质量门禁结果 (G1)' : 'Static Quality Gate Findings (G1)',
    hidden: isZh ? '隐藏页' : 'Hidden',
    visible: isZh ? '可见页' : 'Visible',
    noPages: isZh ? '未检测到页面定义。' : 'No pages detected.',
    noTables: isZh ? '当前文件未包含可读表结构（二进制 .pbix 请先在 Power BI Desktop 导出为 .pbit）。' : 'No readable table schema in this file (for binary .pbix, export a .pbit template in Power BI Desktop first).',
    noRels: isZh ? '未检测到模型关系。' : 'No relationships detected.',
    noMeasures: isZh ? '未检测到 DAX 度量值。' : 'No DAX measures detected.',
    searchPlaceholder: isZh ? '按指标名、表名、表达式搜索...' : 'Search by measure name, table, or DAX expression...',
    allFolders: isZh ? '全部目录' : 'All Folders',
    copyBtn: isZh ? '复制 DAX' : 'Copy DAX',
    copiedBtn: isZh ? '已复制' : 'Copied',
    colTable: isZh ? '表名' : 'Table',
    colRole: isZh ? '角色' : 'Role',
    colSource: isZh ? '数据源类型' : 'Source Kind',
    colColumns: isZh ? '字段数' : 'Columns',
    colFrom: isZh ? '源字段 (多端)' : 'From Column',
    colTo: isZh ? '目标字段 (一端)' : 'To Column',
    colActive: isZh ? '状态' : 'Status',
    active: isZh ? '启用' : 'Active',
    inactive: isZh ? '停用' : 'Inactive',
    colRule: isZh ? '规则' : 'Rule',
    colSeverity: isZh ? '级别' : 'Severity',
    colFile: isZh ? '文件' : 'File',
    colMessage: isZh ? '说明' : 'Message',
    bindings: isZh ? '绑定字段' : 'bindings',
    showing: isZh ? '显示' : 'Showing',
    of: isZh ? '共' : 'of',
  };

  const folders = Array.from(
    new Set(report.measures.map((m) => m.displayFolder?.trim()).filter((f): f is string => Boolean(f))),
  ).sort();

  const pagesHtml =
    report.pages.length === 0
      ? `<p class="muted">${escapeHtml(copy.noPages)}</p>`
      : report.pages
          .map((page) => {
            const visualsList = page.visuals
              .map(
                (v) =>
                  `<li><span class="badge badge-soft">${escapeHtml(v.visualType)}</span> <strong>${escapeHtml(
                    v.title || v.id,
                  )}</strong> <span class="muted">(${v.bindings.length} ${escapeHtml(copy.bindings)})</span></li>`,
              )
              .join('');
            return `
              <div class="card">
                <div class="card-head">
                  <h3>${escapeHtml(page.displayName)}</h3>
                  <div class="meta-row">
                    <span class="badge">${escapeHtml(page.width)}&times;${escapeHtml(page.height)}</span>
                    <span class="badge ${page.hidden ? 'badge-warn' : 'badge-ok'}">${escapeHtml(
                      page.hidden ? copy.hidden : copy.visible,
                    )}</span>
                    <span class="badge">${escapeHtml(page.visuals.length)} ${escapeHtml(copy.visuals)}</span>
                  </div>
                </div>
                ${visualsList ? `<ul class="visual-list">${visualsList}</ul>` : ''}
              </div>`;
          })
          .join('\n');

  const tablesHtml =
    report.tables.length === 0
      ? `<p class="muted">${escapeHtml(copy.noTables)}</p>`
      : `<div class="table-wrap"><table>
          <thead><tr>
            <th>${escapeHtml(copy.colTable)}</th>
            <th>${escapeHtml(copy.colRole)}</th>
            <th>${escapeHtml(copy.colSource)}</th>
            <th>${escapeHtml(copy.colColumns)}</th>
          </tr></thead>
          <tbody>
            ${report.tables
              .map(
                (tbl) => `<tr>
                  <td><strong>${escapeHtml(tbl.name)}</strong><div class="col-preview">${tbl.columns
                    .slice(0, 8)
                    .map((c) => `<code>${escapeHtml(c.name)}</code>`)
                    .join(' ')}${tbl.columns.length > 8 ? ` <span class="muted">+${tbl.columns.length - 8}</span>` : ''}</div></td>
                  <td><span class="badge badge-soft">${escapeHtml(tbl.role)}</span></td>
                  <td>${escapeHtml(tbl.sourceKind)}</td>
                  <td>${escapeHtml(tbl.columns.length)}</td>
                </tr>`,
              )
              .join('\n')}
          </tbody>
        </table></div>`;

  const relsHtml =
    report.relationships.length === 0
      ? `<p class="muted">${escapeHtml(copy.noRels)}</p>`
      : `<div class="table-wrap"><table>
          <thead><tr>
            <th>${escapeHtml(copy.colFrom)}</th>
            <th>${escapeHtml(copy.colTo)}</th>
            <th>${escapeHtml(copy.colActive)}</th>
          </tr></thead>
          <tbody>
            ${report.relationships
              .map(
                (rel) => `<tr>
                  <td><code>${escapeHtml(rel.fromTable)}[${escapeHtml(rel.fromColumn)}]</code></td>
                  <td><code>${escapeHtml(rel.toTable)}[${escapeHtml(rel.toColumn)}]</code></td>
                  <td><span class="badge ${rel.isActive ? 'badge-ok' : 'badge-warn'}">${escapeHtml(
                    rel.isActive ? copy.active : copy.inactive,
                  )}</span></td>
                </tr>`,
              )
              .join('\n')}
          </tbody>
        </table></div>`;

  const measuresHtml =
    report.measures.length === 0
      ? `<p class="muted">${escapeHtml(copy.noMeasures)}</p>`
      : report.measures
          .map((m) => {
            const folder = m.displayFolder?.trim() || '';
            const searchHaystack = `${m.name} ${m.table} ${folder} ${m.description ?? ''} ${m.expression}`.toLowerCase();
            return `
              <article class="dax-card" data-folder="${escapeHtml(folder)}" data-search="${escapeHtml(searchHaystack)}">
                <div class="dax-head">
                  <div>
                    <strong>${escapeHtml(m.name)}</strong>
                    <span class="badge badge-soft">${escapeHtml(m.table)}</span>
                    ${folder ? `<span class="badge">${escapeHtml(folder)}</span>` : ''}
                    ${m.formatString ? `<span class="badge badge-mono">${escapeHtml(m.formatString)}</span>` : ''}
                  </div>
                  <button type="button" class="copy-btn">${escapeHtml(copy.copyBtn)}</button>
                </div>
                ${m.description ? `<p class="dax-desc">${escapeHtml(m.description)}</p>` : ''}
                <pre class="dax-code"><code>${escapeHtml(m.expression)}</code></pre>
              </article>`;
          })
          .join('\n');

  const gatesSectionHtml = report.gateReport
    ? `<section class="section">
        <h2>${escapeHtml(copy.secGates)}</h2>
        <p class="gate-summary">
          <span class="badge ${report.gateReport.status === 'PASS' ? 'badge-ok' : 'badge-err'}">${escapeHtml(
            report.gateReport.status,
          )}</span>
          <span>${escapeHtml(report.gateReport.deliveryLabel)}</span>
        </p>
        ${
          report.gateReport.findings.length > 0
            ? `<div class="table-wrap"><table>
                <thead><tr>
                  <th>${escapeHtml(copy.colRule)}</th>
                  <th>${escapeHtml(copy.colSeverity)}</th>
                  <th>${escapeHtml(copy.colFile)}</th>
                  <th>${escapeHtml(copy.colMessage)}</th>
                </tr></thead>
                <tbody>
                  ${report.gateReport.findings
                    .map(
                      (f) => `<tr>
                        <td><code>${escapeHtml(f.ruleId)}</code></td>
                        <td><span class="badge ${
                          f.severity === 'error'
                            ? 'badge-err'
                            : f.severity === 'warning'
                              ? 'badge-warn'
                              : 'badge-soft'
                        }">${escapeHtml(f.severity)}</span></td>
                        <td><code>${escapeHtml(f.file)}</code></td>
                        <td>${escapeHtml(f.message)}</td>
                      </tr>`,
                    )
                    .join('\n')}
                </tbody>
              </table></div>`
            : ''
        }
      </section>`
    : '';

  const footerHtml = showAttribution
    ? `<footer class="footer">Generated by BI Blocks · Open-Source Power BI Studio · https://github.com/chengdesong/bi-blocks</footer>`
    : '';

  return `<!DOCTYPE html>
<html lang="${isZh ? 'zh-CN' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(pageTitle)}</title>
  <style>
    :root {
      --accent: #1D4ED8;
      --accent-soft: #EFF6FF;
      --bg: #F8FAFC;
      --surface: #FFFFFF;
      --border: #E2E8F0;
      --text: #0F172A;
      --muted: #64748B;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 20px 48px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", Roboto, sans-serif;
      line-height: 1.5;
    }
    .wrap { max-width: 1120px; margin: 0 auto; }
    .header {
      background: var(--surface);
      border: 1px solid var(--border);
      border-top: 4px solid var(--accent);
      border-radius: 12px;
      padding: 20px 24px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .header h1 { margin: 0 0 4px; font-size: 22px; }
    .subtitle { margin: 0; color: var(--muted); font-size: 13px; }
    .meta-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
    .health-pill {
      text-align: center;
      padding: 10px 18px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      min-width: 112px;
    }
    .health-score { font-size: 26px; font-weight: 700; color: ${healthTone}; line-height: 1.1; }
    .health-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
      margin: 18px 0 24px;
    }
    .kpi-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px 16px;
    }
    .kpi-val { font-size: 24px; font-weight: 700; color: var(--accent); }
    .kpi-lbl { font-size: 12px; color: var(--muted); }
    .section {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px 24px;
      margin-bottom: 20px;
    }
    .section h2 { margin: 0 0 14px; font-size: 17px; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
    .cards-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
    .card {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      background: #FCFDFE;
    }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .card-head h3 { margin: 0; font-size: 14px; }
    .visual-list { margin: 10px 0 0; padding-left: 18px; font-size: 13px; }
    .visual-list li { margin-bottom: 4px; }
    .table-wrap { overflow-x: auto; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { background: #F1F5F9; font-weight: 600; }
    .col-preview { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 4px; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      background: #F1F5F9;
      padding: 1px 5px;
      border-radius: 4px;
    }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: #E2E8F0;
      color: #334155;
    }
    .badge-primary { background: var(--accent-soft); color: var(--accent); }
    .badge-soft { background: #EEF2FF; color: #3730A3; }
    .badge-ok { background: #DCFCE7; color: #166534; }
    .badge-warn { background: #FEF3C7; color: #92400E; }
    .badge-err { background: #FEE2E2; color: #991B1B; }
    .badge-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .dax-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px; }
    .dax-toolbar input, .dax-toolbar select {
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 13px;
      background: var(--surface);
      color: var(--text);
    }
    .dax-toolbar input { flex: 1 1 260px; }
    .dax-count { font-size: 12px; color: var(--muted); }
    .dax-card {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 10px;
      background: #FCFDFE;
    }
    .dax-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dax-desc { margin: 6px 0 0; font-size: 12px; color: var(--muted); }
    .dax-code {
      margin: 10px 0 0;
      padding: 10px 12px;
      background: #0F172A;
      color: #E2E8F0;
      border-radius: 8px;
      overflow-x: auto;
      font-size: 12px;
    }
    .dax-code code { background: transparent; color: inherit; padding: 0; }
    .copy-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--accent);
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .copy-btn:hover { background: var(--accent-soft); }
    .muted { color: var(--muted); font-size: 13px; }
    .gate-summary { display: flex; gap: 8px; align-items: center; margin: 0 0 12px; }
    .footer {
      text-align: center;
      color: var(--muted);
      font-size: 12px;
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .dax-toolbar, .copy-btn { display: none !important; }
      .section, .header, .kpi-card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="header">
      <div>
        <h1>${escapeHtml(pageTitle)}</h1>
        <p class="subtitle">${escapeHtml(copy.subtitle)}</p>
        <div class="meta-row">
          <span class="badge badge-primary">${escapeHtml(report.sourceFormat.toUpperCase())}</span>
          <span class="badge">${escapeHtml(formatAvailabilityLabel(report.modelAvailability, isZh))}</span>
          ${report.themeName ? `<span class="badge badge-soft">${escapeHtml(report.themeName)}</span>` : ''}
        </div>
      </div>
      <div class="health-pill">
        <div class="health-score">${escapeHtml(healthScore)}</div>
        <div class="health-label">${escapeHtml(copy.health)}</div>
      </div>
    </header>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-val">${escapeHtml(report.stats.pageCount)}</div><div class="kpi-lbl">${escapeHtml(copy.pages)}</div></div>
      <div class="kpi-card"><div class="kpi-val">${escapeHtml(report.stats.visualCount)}</div><div class="kpi-lbl">${escapeHtml(copy.visuals)}</div></div>
      <div class="kpi-card"><div class="kpi-val">${escapeHtml(report.stats.tableCount)}</div><div class="kpi-lbl">${escapeHtml(copy.tables)}</div></div>
      <div class="kpi-card"><div class="kpi-val">${escapeHtml(report.stats.relationshipCount)}</div><div class="kpi-lbl">${escapeHtml(copy.relationships)}</div></div>
      <div class="kpi-card"><div class="kpi-val">${escapeHtml(report.stats.measureCount)}</div><div class="kpi-lbl">${escapeHtml(copy.measures)}</div></div>
    </div>

    <section class="section">
      <h2>${escapeHtml(copy.secPages)}</h2>
      <div class="cards-grid">${pagesHtml}</div>
    </section>

    <section class="section">
      <h2>${escapeHtml(copy.secModel)}</h2>
      ${tablesHtml}
      ${relsHtml}
    </section>

    <section class="section">
      <h2>${escapeHtml(copy.secDax)}</h2>
      ${
        report.measures.length > 0
          ? `<div class="dax-toolbar">
              <input id="dax-search" type="search" placeholder="${escapeHtml(copy.searchPlaceholder)}" />
              <select id="dax-folder">
                <option value="">${escapeHtml(copy.allFolders)}</option>
                ${folders.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('')}
              </select>
              <span id="dax-count" class="dax-count" data-showing="${escapeHtml(copy.showing)}" data-of="${escapeHtml(copy.of)}">${escapeHtml(
                `${copy.showing} ${report.measures.length} ${copy.of} ${report.measures.length}`,
              )}</span>
            </div>`
          : ''
      }
      <div id="dax-list" data-copy-label="${escapeHtml(copy.copyBtn)}" data-copied-label="${escapeHtml(copy.copiedBtn)}">
        ${measuresHtml}
      </div>
    </section>

    ${gatesSectionHtml}
    ${footerHtml}
  </div>
  <script>
    (function () {
      var searchInput = document.getElementById('dax-search');
      var folderSelect = document.getElementById('dax-folder');
      var countEl = document.getElementById('dax-count');
      var listEl = document.getElementById('dax-list');
      var cards = listEl ? Array.prototype.slice.call(listEl.querySelectorAll('.dax-card')) : [];

      function filterCards() {
        var q = searchInput ? searchInput.value.trim().toLowerCase() : '';
        var folder = folderSelect ? folderSelect.value : '';
        var shown = 0;
        for (var i = 0; i < cards.length; i++) {
          var card = cards[i];
          var hay = card.getAttribute('data-search') || '';
          var cf = card.getAttribute('data-folder') || '';
          var match = (!q || hay.indexOf(q) !== -1) && (!folder || cf === folder);
          card.style.display = match ? '' : 'none';
          if (match) shown++;
        }
        if (countEl) {
          var sLbl = countEl.getAttribute('data-showing') || 'Showing';
          var oLbl = countEl.getAttribute('data-of') || 'of';
          countEl.textContent = sLbl + ' ' + shown + ' ' + oLbl + ' ' + cards.length;
        }
      }

      if (searchInput) searchInput.addEventListener('input', filterCards);
      if (folderSelect) folderSelect.addEventListener('change', filterCards);

      if (listEl) {
        var copyLabel = listEl.getAttribute('data-copy-label') || 'Copy DAX';
        var copiedLabel = listEl.getAttribute('data-copied-label') || 'Copied';
        listEl.addEventListener('click', function (ev) {
          var btn = ev.target && ev.target.closest ? ev.target.closest('.copy-btn') : null;
          if (!btn) return;
          var card = btn.closest('.dax-card');
          var codeEl = card ? card.querySelector('.dax-code code') : null;
          if (!codeEl) return;
          var text = codeEl.textContent || '';
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
              btn.textContent = copiedLabel;
              setTimeout(function () { btn.textContent = copyLabel; }, 1400);
            });
          }
        });
      }
    })();
  </script>
</body>
</html>
`;
}
