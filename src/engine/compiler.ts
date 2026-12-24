import JSZip from 'jszip';
import type { CleanedTableData, CompileResult, ReportBlueprint, TemplateManifest } from '../types/blueprint';
import { runStaticGates } from './gates';
import { compileSemanticModelFiles } from './modelCompiler';
import { compileReportFiles } from './pbirCompiler';
import { getThemeById } from './themes';

/**
 * End-to-end deterministic compilation:
 * ReportBlueprint + CleanedTables -> TMDL SemanticModel + PBIR Report + G1 GateReport + ZIP archive.
 */
export async function compileProjectBundle(
  blueprint: ReportBlueprint,
  cleanedTables: Record<string, CleanedTableData>,
  options: { userTemplates?: TemplateManifest[] } = {},
): Promise<CompileResult> {
  const theme = getThemeById(blueprint.themeId);
  const modelFiles = compileSemanticModelFiles(blueprint, cleanedTables, theme);
  const { files: reportFiles, visualCount, pageCount, usedHtmlVisual } = compileReportFiles(blueprint, {
    theme,
    userTemplates: options.userTemplates,
  });

  const merged = new Map<string, string | Uint8Array>();
  for (const [k, v] of modelFiles.entries()) merged.set(k, v);
  for (const [k, v] of reportFiles.entries()) merged.set(k, v);

  const gateReport = runStaticGates(merged, { locale: blueprint.culture === 'zh-CN' ? 'zh' : 'en' });

  const zip = new JSZip();
  for (const [relPath, content] of merged.entries()) {
    zip.file(relPath, content);
  }
  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

  return {
    projectName: blueprint.projectName,
    files: merged,
    zipBytes,
    gateReport,
    stats: {
      tableCount: blueprint.model.tables.length + 1, // + _Measures
      relationshipCount: blueprint.model.relationships.length,
      measureCount: blueprint.measures.filter((m) => m.enabled).length,
      pageCount,
      visualCount,
      fileCount: merged.size,
      requiresOnlineHtmlVisual: usedHtmlVisual,
    },
  };
}
