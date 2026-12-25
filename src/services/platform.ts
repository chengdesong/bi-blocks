import type { AiConfig } from '../types/ai';
import type { TemplateManifest } from '../types/blueprint';
import type {
  DbConnectionRuntimeInput,
  DbQueryPreviewResult,
  DbTableSummary,
  DbTestResult,
} from '../types/connectors';

const TEMPLATES_STORAGE_KEY = 'biblocks_user_templates_v1';
const AI_CONFIG_STORAGE_KEY = 'biblocks_ai_config_v1';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function triggerBrowserDownload(fileName: string, data: Uint8Array | string, mimeType = 'application/octet-stream'): void {
  const blob =
    typeof data === 'string'
      ? new Blob([data], { type: mimeType })
      : new Blob([new Uint8Array(data)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves compiled PBIP directory natively in Tauri (or downloads ZIP in browser dev mode).
 */
export async function savePbipToDiskOrZip(
  projectName: string,
  files: Map<string, string | Uint8Array>,
  zipBytes: Uint8Array,
): Promise<{ mode: 'directory' | 'zip' | 'cancelled'; path: string }> {
  if (isTauriRuntime()) {
    const baseDir = await tauriInvoke<string | null>('pick_output_directory');
    if (!baseDir) {
      return { mode: 'cancelled', path: '' };
    }
    const entries = [...files.entries()].map(([path, content]) =>
      typeof content === 'string'
        ? { path, content, isBase64: false }
        : { path, content: bytesToBase64(content), isBase64: true },
    );
    const pbipPath = await tauriInvoke<string>('write_pbip_directory', {
      baseDir,
      projectName,
      entries,
    });
    return { mode: 'directory', path: pbipPath };
  }
  const fileName = `${projectName}_pbip.zip`;
  triggerBrowserDownload(fileName, zipBytes, 'application/zip');
  return { mode: 'zip', path: fileName };
}

export async function openPathInDefaultApp(targetPath: string): Promise<{ ok: boolean; message: string }> {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      message: 'You are in Web Playground mode. Unzip the downloaded .pbip.zip and double-click the .pbip file to open it in Power BI Desktop.',
    };
  }
  try {
    await tauriInvoke('open_in_default_app', { path: targetPath });
    return { ok: true, message: 'Attempted to open the project in the default system app.' };
  } catch (err) {
    return { ok: false, message: `Failed to open: ${String(err)}` };
  }
}

export async function proxyHttpJson(req: {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body: string;
}): Promise<{ status: number; text: string }> {
  if (isTauriRuntime()) {
    return tauriInvoke<{ status: number; text: string }>('proxy_ai_request', {
      url: req.url,
      method: req.method ?? 'POST',
      headers: req.headers,
      body: req.body,
    });
  }
  const res = await fetch(req.url, {
    method: req.method ?? 'POST',
    headers: req.headers,
    body: req.body,
  });
  const text = await res.text();
  return { status: res.status, text };
}

export async function pickLocalFiles(options: {
  title: string;
  filterName: string;
  extensions: string[];
  multiple: boolean;
}): Promise<{ cancelled: boolean; files: Array<{ name: string; bytes: Uint8Array }> } | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const picked = await tauriInvoke<Array<{ path: string; content: string; isBase64: boolean }> | null>(
    'pick_files_with_bytes',
    {
      title: options.title,
      filterName: options.filterName,
      extensions: options.extensions,
      multiple: options.multiple,
    },
  );
  if (!picked) {
    return { cancelled: true, files: [] };
  }
  return {
    cancelled: false,
    files: picked.map((e) => ({
      name: e.path,
      bytes: base64ToBytes(e.content),
    })),
  };
}

export async function pickLocalDirectoryFiles(): Promise<{
  dirName: string;
  files: Map<string, string | Uint8Array>;
} | null> {
  if (isTauriRuntime()) {
    const picked = await tauriInvoke<{ dirName: string; entries: Array<{ path: string; content: string; isBase64: boolean }> } | null>(
      'pick_and_read_dir_files',
    );
    if (!picked) return null;
    const map = new Map<string, string | Uint8Array>();
    for (const e of picked.entries) {
      map.set(e.path, e.isBase64 ? base64ToBytes(e.content) : e.content);
    }
    return { dirName: picked.dirName, files: map };
  }
  return null;
}

export async function loadUserTemplates(): Promise<TemplateManifest[]> {
  if (isTauriRuntime()) {
    try {
      const jsonStr = await tauriInvoke<string>('load_user_templates_file');
      const parsed = JSON.parse(jsonStr);
      return Array.isArray(parsed) ? (parsed as TemplateManifest[]) : [];
    } catch {
      return [];
    }
  }
  try {
    const raw = localStorage.getItem(TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TemplateManifest[]) : [];
  } catch {
    return [];
  }
}

export async function saveUserTemplates(list: TemplateManifest[]): Promise<void> {
  const serialized = JSON.stringify(list);
  if (isTauriRuntime()) {
    try {
      await tauriInvoke('save_user_templates_file', { content: serialized });
      return;
    } catch {
      // fall back
    }
  }
  try {
    localStorage.setItem(TEMPLATES_STORAGE_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
}

export function loadAiConfig(): AiConfig {
  const fallback: AiConfig = {
    enabled: false,
    presetId: 'deepseek',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  };
  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<AiConfig>) };
  } catch {
    return fallback;
  }
}

export function saveAiConfig(cfg: AiConfig): void {
  try {
    localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export async function dbTestConnection(req: DbConnectionRuntimeInput): Promise<DbTestResult> {
  if (!isTauriRuntime()) {
    throw new Error('Live database connections require the BI Blocks Desktop app (browsers cannot open raw TCP sockets).');
  }
  return tauriInvoke<DbTestResult>('db_test_connection', { req });
}

export async function dbListTables(req: DbConnectionRuntimeInput): Promise<DbTableSummary[]> {
  if (!isTauriRuntime()) {
    throw new Error('Live database schema browsing requires the BI Blocks Desktop app.');
  }
  return tauriInvoke<DbTableSummary[]>('db_list_tables', { req });
}

export async function dbPreviewQuery(req: {
  connection: DbConnectionRuntimeInput;
  schema?: string;
  table?: string;
  customSql?: string;
  limit?: number;
}): Promise<DbQueryPreviewResult> {
  if (!isTauriRuntime()) {
    throw new Error('Live database queries require the BI Blocks Desktop app.');
  }
  return tauriInvoke<DbQueryPreviewResult>('db_preview_query', { req });
}

export async function pickSqliteFile(): Promise<{ fileName: string; filePath: string } | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<{ fileName: string; filePath: string } | null>('pick_sqlite_file');
}

export async function pickFolderDataFiles(extensions: string[] = ['xlsx', 'xls', 'csv']): Promise<{
  folderName: string;
  files: Array<{ name: string; bytes: Uint8Array }>;
  skippedFiles: string[];
} | null> {
  if (!isTauriRuntime()) return null;
  const picked = await tauriInvoke<{
    folderName: string;
    entries: Array<{ path: string; content: string; isBase64: boolean }>;
    skippedFiles: string[];
  } | null>('pick_folder_data_files', { extensions });
  if (!picked) return null;
  return {
    folderName: picked.folderName,
    files: picked.entries.map((e) => ({ name: e.path, bytes: base64ToBytes(e.content) })),
    skippedFiles: picked.skippedFiles,
  };
}
