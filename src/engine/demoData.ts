import * as XLSX from 'xlsx';
import type { AppLocale } from '../types/blueprint';

export const DEMO_PROJECT_NAME = '星河零售经营看板';
export const DEMO_FILE_NAME = '星河零售_2025财务经营演示.xlsx';

export const DEMO_PROJECT_NAME_EN = 'Northstar_Retail_Executive';
export const DEMO_FILE_NAME_EN = 'Northstar_Retail_2025_Financial_Sample.xlsx';

export function getDemoMeta(locale: AppLocale = 'en'): { projectName: string; fileName: string } {
  return locale === 'zh'
    ? { projectName: DEMO_PROJECT_NAME, fileName: DEMO_FILE_NAME }
    : { projectName: DEMO_PROJECT_NAME_EN, fileName: DEMO_FILE_NAME_EN };
}

export interface DemoRawSheetDef {
  fileName: string;
  sheetName: string;
  fileFormat: 'xlsx';
  encoding: string;
  matrix: unknown[][];
  verticalMerges: Array<{ startRow: number; endRow: number; col: number }>;
}

const DEMO_SHEETS_DEF: DemoRawSheetDef[] = [
  {
    fileName: DEMO_FILE_NAME,
    sheetName: '销售明细',
    fileFormat: 'xlsx',
    encoding: 'utf-8',
    matrix: [
      ['星河零售股份有限公司 — 2025年销售与成本明细台账（内部演示样本）', '', '', '', '', '', '', ''],
      ['说明：本表为工具内置脱敏演示数据，含表头偏移/合并单元格/合计行/脏数值文本', '', '', '', '', '', '', ''],
      [],
      ['日期', '大区', '渠道', '产品线', '情景', '销售额', '成本金额', '达成率'],
      ['2025-01-15', '华东大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,280,500', '¥742,000', '104.2%'],
      ['2025-01-20', '', '电商旗舰', '智能小家电', 'ACTUAL', '¥960,200', '¥556,900', '98.5%'],
      ['2025-01-22', '', '经销伙伴', '健康护理', 'ACTUAL', '¥640,000', '¥390,400', '101.0%'],
      ['2025-01-15', '华东大区', '直营门店', '智能小家电', 'ACTUAL', '¥128,000', '¥74,200', '104.2%'],
      ['2025-02-12', '华南大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,150,000', '¥667,000', '99.1%'],
      ['2025-02-18', '', '电商旗舰', '影音数码', 'ACTUAL', '¥845,600', '¥515,800', '96.3%'],
      ['2025-02-26', '华北大区', '经销伙伴', '健康护理', 'ACTUAL', '¥730,400', '¥438,200', '102.7%'],
      ['2025-03-10', '华东大区', '直营门店', '影音数码', 'ACTUAL', '¥1,390,800', '¥792,800', '107.8%'],
      ['2025-03-15', '', '电商旗舰', '智能小家电', 'ACTUAL', '¥1,120,000', '¥638,400', '105.4%'],
      ['2025-03-24', '华南大区', '经销伙伴', '健康护理', 'ACTUAL', '¥680,500', '¥408,300', '-'],
      ['2025-04-09', '华北大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,080,000', '¥626,400', '101.5%'],
      ['2025-04-18', '华东大区', '电商旗舰', '健康护理', 'ACTUAL', '¥945,300', '¥548,200', '103.6%'],
      ['2025-04-25', '西南大区', '经销伙伴', '影音数码', 'ACTUAL', '¥590,000', '¥365,800', '95.2%'],
      ['2025-05-11', '华东大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,480,000', '¥843,600', '109.4%'],
      ['2025-05-19', '华南大区', '电商旗舰', '影音数码', 'ACTUAL', '¥1,030,400', '¥607,900', '104.8%'],
      ['2025-05-28', '华北大区', '直营门店', '健康护理', 'ACTUAL', '¥820,000', '¥483,800', '100.2%'],
      ['2025-06-08', '华东大区', '电商旗舰', '智能小家电', 'ACTUAL', '¥1,720,000', '¥963,200', '114.7%'],
      ['2025-06-18', '华南大区', '直营门店', '影音数码', 'ACTUAL', '¥1,340,600', '¥764,100', '110.5%'],
      ['2025-06-25', '西南大区', '经销伙伴', '智能小家电', 'ACTUAL', '¥715,800', '¥429,500', '98.9%'],
      ['2025-01-31', '华东大区', '直营门店', '智能小家电', 'BUDGET', '¥1,220,000', '¥707,600', '100.0%'],
      ['2025-02-28', '华南大区', '直营门店', '智能小家电', 'BUDGET', '¥1,160,000', '¥672,800', '100.0%'],
      ['2025-03-31', '华东大区', '直营门店', '影音数码', 'BUDGET', '¥1,290,000', '¥735,300', '100.0%'],
      ['2025-04-30', '华北大区', '直营门店', '智能小家电', 'BUDGET', '¥1,060,000', '¥614,800', '100.0%'],
      ['2025-05-31', '华东大区', '直营门店', '智能小家电', 'BUDGET', '¥1,350,000', '¥769,500', '100.0%'],
      ['2025-06-30', '华东大区', '电商旗舰', '智能小家电', 'BUDGET', '¥1,500,000', '¥840,000', '100.0%'],
      ['2024-01-15', '华东大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,090,000', '¥654,000', '100.0%'],
      ['2024-02-15', '华南大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,020,000', '¥612,000', '98.0%'],
      ['2024-03-15', '华东大区', '电商旗舰', '影音数码', 'ACTUAL', '¥1,180,000', '¥696,200', '102.0%'],
      ['2024-04-15', '华北大区', '直营门店', '健康护理', 'ACTUAL', '¥910,000', '¥555,100', '97.5%'],
      ['2024-05-15', '华东大区', '直营门店', '智能小家电', 'ACTUAL', '¥1,260,000', '¥743,400', '103.2%'],
      ['2024-06-15', '华南大区', '电商旗舰', '智能小家电', 'ACTUAL', '¥1,410,000', '¥817,800', '106.0%'],
      ['', '合计', '', '', '', '¥32,489,100', '¥19,012,800', 'N/A'],
      ['', '小计', '', '', '', '¥18,240,000', '¥10,590,000', '#DIV/0!'],
    ],
    verticalMerges: [
      { startRow: 4, endRow: 6, col: 1 },
      { startRow: 8, endRow: 9, col: 1 },
      { startRow: 11, endRow: 12, col: 1 },
    ],
  },
  {
    fileName: DEMO_FILE_NAME,
    sheetName: '月度预算宽表',
    fileFormat: 'xlsx',
    encoding: 'utf-8',
    matrix: [
      ['大区', '产品线', '2025年1月', '2025年2月', '2025年3月', '2025年4月', '2025年5月', '2025年6月'],
      ['华东大区', '智能小家电', '1,220,000', '1,180,000', '1,300,000', '1,250,000', '1,380,000', '1,550,000'],
      ['华南大区', '影音数码', '780,000', '820,000', '860,000', '910,000', '980,000', '1,200,000'],
      ['华北大区', '健康护理', '650,000', '710,000', '730,000', '760,000', '810,000', '860,000'],
      ['西南大区', '智能小家电', '520,000', '540,000', '580,000', '600,000', '640,000', '700,000'],
    ],
    verticalMerges: [],
  },
  {
    fileName: DEMO_FILE_NAME,
    sheetName: '产品主数据',
    fileFormat: 'xlsx',
    encoding: 'utf-8',
    matrix: [
      ['产品线', '品类负责人', '毛利目标'],
      ['智能小家电', '陈明', '42%'],
      ['健康护理', '林琳', '38%'],
      ['影音数码', '周航', '41%'],
      ['智能小家电', '陈明', '42%'],
    ],
    verticalMerges: [],
  },
];

const DEMO_SHEETS_EN: DemoRawSheetDef[] = [
  {
    fileName: DEMO_FILE_NAME_EN,
    sheetName: 'Sales_Detail',
    fileFormat: 'xlsx',
    encoding: 'utf-8',
    matrix: [
      ['Northstar Retail Corp. — 2025 Sales & COGS Ledger (Synthetic Sample)', '', '', '', '', '', '', ''],
      ['Note: Built-in sanitized demo covering header offset, vertical merges, accounting negatives, and subtotal rows', '', '', '', '', '', '', ''],
      [],
      ['Date', 'Region', 'Channel', 'ProductLine', 'Scenario', 'Revenue', 'COGS', 'Attainment'],
      ['2025-01-15', 'North America', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,280,500', '$742,000', '104.2%'],
      ['2025-01-20', '', 'E-Commerce', 'Smart Home', 'ACTUAL', '$960,200', '$556,900', '98.5%'],
      ['2025-01-22', '', 'Partner', 'Wellness', 'ACTUAL', '$640,000', '$390,400', '101.0%'],
      ['2025-01-15', 'North America', 'Direct Store', 'Smart Home', 'ACTUAL', '$128,000', '$74,200', '104.2%'],
      ['2025-02-12', 'Europe', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,150,000', '$667,000', '99.1%'],
      ['2025-02-18', '', 'E-Commerce', 'Audio & Video', 'ACTUAL', '$845,600', '$515,800', '96.3%'],
      ['2025-02-26', 'APAC', 'Partner', 'Wellness', 'ACTUAL', '$730,400', '$438,200', '102.7%'],
      ['2025-03-10', 'North America', 'Direct Store', 'Audio & Video', 'ACTUAL', '$1,390,800', '$792,800', '107.8%'],
      ['2025-03-15', '', 'E-Commerce', 'Smart Home', 'ACTUAL', '$1,120,000', '$638,400', '105.4%'],
      ['2025-03-24', 'Europe', 'Partner', 'Wellness', 'ACTUAL', '($48,500)', '$12,300', '-'],
      ['2025-04-09', 'APAC', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,080,000', '$626,400', '101.5%'],
      ['2025-04-18', 'North America', 'E-Commerce', 'Wellness', 'ACTUAL', '$945,300', '$548,200', '103.6%'],
      ['2025-04-25', 'LATAM', 'Partner', 'Audio & Video', 'ACTUAL', '$590,000', '$365,800', '95.2%'],
      ['2025-05-11', 'North America', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,480,000', '$843,600', '109.4%'],
      ['2025-05-19', 'Europe', 'E-Commerce', 'Audio & Video', 'ACTUAL', '$1,030,400', '$607,900', '104.8%'],
      ['2025-05-28', 'APAC', 'Direct Store', 'Wellness', 'ACTUAL', '$820,000', '$483,800', '100.2%'],
      ['2025-06-08', 'North America', 'E-Commerce', 'Smart Home', 'ACTUAL', '$1,720,000', '$963,200', '114.7%'],
      ['2025-06-18', 'Europe', 'Direct Store', 'Audio & Video', 'ACTUAL', '$1,340,600', '$764,100', '110.5%'],
      ['2025-06-25', 'LATAM', 'Partner', 'Smart Home', 'ACTUAL', '$715,800', '$429,500', '98.9%'],
      ['2025-01-31', 'North America', 'Direct Store', 'Smart Home', 'BUDGET', '$1,220,000', '$707,600', '100.0%'],
      ['2025-02-28', 'Europe', 'Direct Store', 'Smart Home', 'BUDGET', '$1,160,000', '$672,800', '100.0%'],
      ['2025-03-31', 'North America', 'Direct Store', 'Audio & Video', 'BUDGET', '$1,290,000', '$735,300', '100.0%'],
      ['2025-04-30', 'APAC', 'Direct Store', 'Smart Home', 'BUDGET', '$1,060,000', '$614,800', '100.0%'],
      ['2025-05-31', 'North America', 'Direct Store', 'Smart Home', 'BUDGET', '$1,350,000', '$769,500', '100.0%'],
      ['2025-06-30', 'North America', 'E-Commerce', 'Smart Home', 'BUDGET', '$1,500,000', '$840,000', '100.0%'],
      ['2024-01-15', 'North America', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,090,000', '$654,000', '100.0%'],
      ['2024-02-15', 'Europe', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,020,000', '$612,000', '98.0%'],
      ['2024-03-15', 'North America', 'E-Commerce', 'Audio & Video', 'ACTUAL', '$1,180,000', '$696,200', '102.0%'],
      ['2024-04-15', 'APAC', 'Direct Store', 'Wellness', 'ACTUAL', '$910,000', '$555,100', '97.5%'],
      ['2024-05-15', 'North America', 'Direct Store', 'Smart Home', 'ACTUAL', '$1,260,000', '$743,400', '103.2%'],
      ['2024-06-15', 'Europe', 'E-Commerce', 'Smart Home', 'ACTUAL', '$1,410,000', '$817,800', '106.0%'],
      ['', 'Grand Total', '', '', '', '$31,760,100', '$18,616,800', 'N/A'],
      ['', 'Subtotal', '', '', '', '$17,910,000', '$10,410,000', '#DIV/0!'],
    ],
    verticalMerges: [
      { startRow: 4, endRow: 6, col: 1 },
      { startRow: 8, endRow: 9, col: 1 },
      { startRow: 11, endRow: 12, col: 1 },
    ],
  },
  {
    fileName: DEMO_FILE_NAME_EN,
    sheetName: 'Monthly_Budget_Wide',
    fileFormat: 'xlsx',
    encoding: 'utf-8',
    matrix: [
      ['Region', 'ProductLine', 'Jan 2025', 'Feb 2025', 'Mar 2025', 'Apr 2025', 'May 2025', 'Jun 2025'],
      ['North America', 'Smart Home', '1,220,000', '1,180,000', '1,300,000', '1,250,000', '1,380,000', '1,550,000'],
      ['Europe', 'Audio & Video', '780,000', '820,000', '860,000', '910,000', '980,000', '1,200,000'],
      ['APAC', 'Wellness', '650,000', '710,000', '730,000', '760,000', '810,000', '860,000'],
      ['LATAM', 'Smart Home', '520,000', '540,000', '580,000', '600,000', '640,000', '700,000'],
    ],
    verticalMerges: [],
  },
  {
    fileName: DEMO_FILE_NAME_EN,
    sheetName: 'Products_Master',
    fileFormat: 'xlsx',
    encoding: 'utf-8',
    matrix: [
      ['ProductLine', 'CategoryLead', 'MarginTarget'],
      ['Smart Home', 'Alex Chen', '42%'],
      ['Wellness', 'Maya Lin', '38%'],
      ['Audio & Video', 'David Park', '41%'],
      ['Smart Home', 'Alex Chen', '42%'],
    ],
    verticalMerges: [],
  },
];

/**
 * Returns cloned raw demo sheets directly (zero XLSX binary encode/decode roundtrip)
 * so instant demo loading works reliably in every WebView2 / browser environment.
 */
export function createDemoRawSheets(locale: AppLocale = 'zh'): DemoRawSheetDef[] {
  const source = locale === 'en' ? DEMO_SHEETS_EN : DEMO_SHEETS_DEF;
  return source.map((s) => ({
    ...s,
    matrix: s.matrix.map((row) => [...row]),
    verticalMerges: s.verticalMerges.map((m) => ({ ...m })),
  }));
}

/**
 * Generates an intentional dirty multi-sheet Excel workbook in memory so new users
 * can experience all 7 dirty-data checks, real-data interactive preview, and PBIP export
 * within 10 seconds of launching the app.
 */
export function createDemoWorkbookBuffer(locale: AppLocale = 'zh'): Uint8Array {
  const source = locale === 'en' ? DEMO_SHEETS_EN : DEMO_SHEETS_DEF;
  const wb = XLSX.utils.book_new();
  for (const sheet of source) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.matrix);
    if (sheet.verticalMerges.length > 0) {
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
        ...sheet.verticalMerges.map((m) => ({
          s: { r: m.startRow, c: m.col },
          e: { r: m.endRow, c: m.col },
        })),
      ];
    }
    XLSX.utils.book_append_sheet(wb, ws, sheet.sheetName);
  }
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}
