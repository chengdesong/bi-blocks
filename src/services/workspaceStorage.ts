import type { DbConnectionProfile } from '../types/connectors';
import type {
  DissectionRecord,
  DissectionRecordSummary,
  WorkspaceProjectDocument,
  WorkspaceProjectSummary,
} from '../types/workspace';
import { isTauriRuntime } from './platform';

const IDB_NAME = 'bi_blocks_workspace_v1';
const IDB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_DISSECTIONS = 'dissections';
const STORE_CONNECTIONS = 'connections';

const memProjects = new Map<string, WorkspaceProjectDocument>();
const memDissections = new Map<string, DissectionRecord>();
const memConnections = new Map<string, DbConnectionProfile>();

let dbPromise: Promise<IDBDatabase> | null = null;

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function cloneSerializable<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function extractProjectSummary(doc: WorkspaceProjectDocument): WorkspaceProjectSummary {
  return {
    id: doc.id,
    name: doc.name,
    updatedAt: doc.updatedAt,
    createdAt: doc.createdAt,
    themeId: doc.themeId,
    pageCount: doc.pageCount,
    tableCount: doc.tableCount,
    measureCount: doc.measureCount,
    sourceOrigin: doc.sourceOrigin,
  };
}

function extractDissectionSummary(record: DissectionRecord): DissectionRecordSummary {
  return {
    id: record.id,
    sourceName: record.sourceName,
    sourceFormat: record.sourceFormat,
    archivedAt: record.archivedAt,
    pageCount: record.pageCount,
    visualCount: record.visualCount,
    tableCount: record.tableCount,
    measureCount: record.measureCount,
    hasPreservedSemanticFiles: record.hasPreservedSemanticFiles,
  };
}

function sortByIsoDesc<T>(items: T[], selector: (item: T) => string): T[] {
  return [...items].sort((a, b) => selector(b).localeCompare(selector(a)));
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DISSECTIONS)) {
        db.createObjectStore(STORE_DISSECTIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CONNECTIONS)) {
        db.createObjectStore(STORE_CONNECTIONS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open workspace IndexedDB'));
    };
  });
  return dbPromise;
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openWorkspaceDb();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error(`IndexedDB getAll failed for ${storeName}`));
  });
}

async function idbGet<T>(storeName: string, id: string): Promise<T | null> {
  const db = await openWorkspaceDb();
  return new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error(`IndexedDB get failed for ${storeName}`));
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openWorkspaceDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onerror = () => {
      const err = req.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage quota exceeded. Delete older projects or dissections and retry.'));
      } else {
        reject(err ?? new Error(`IndexedDB put failed for ${storeName}`));
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => {
      const err = tx.error;
      if (err && err.name === 'QuotaExceededError') {
        reject(new Error('Browser storage quota exceeded. Delete older projects or dissections and retry.'));
      } else {
        reject(err ?? new Error(`IndexedDB transaction failed for ${storeName}`));
      }
    };
  });
}

async function idbDelete(storeName: string, id: string): Promise<void> {
  const db = await openWorkspaceDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`IndexedDB delete failed for ${storeName}`));
  });
}

export async function listProjects(): Promise<WorkspaceProjectSummary[]> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string>('list_workspace_projects');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? (parsed as WorkspaceProjectSummary[]) : [];
    return sortByIsoDesc(list, (item) => item.updatedAt ?? '');
  }
  if (hasIndexedDb()) {
    const docs = await idbGetAll<WorkspaceProjectDocument>(STORE_PROJECTS);
    return sortByIsoDesc(docs.map(extractProjectSummary), (item) => item.updatedAt ?? '');
  }
  return sortByIsoDesc(
    [...memProjects.values()].map(extractProjectSummary),
    (item) => item.updatedAt ?? '',
  );
}

export async function loadProject(id: string): Promise<WorkspaceProjectDocument | null> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string | null>('load_workspace_project', { id });
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceProjectDocument;
  }
  if (hasIndexedDb()) {
    const doc = await idbGet<WorkspaceProjectDocument>(STORE_PROJECTS, id);
    return doc ? cloneSerializable(doc) : null;
  }
  const found = memProjects.get(id);
  return found ? cloneSerializable(found) : null;
}

export async function saveProject(doc: WorkspaceProjectDocument): Promise<void> {
  const clean = cloneSerializable(doc);
  const summary = extractProjectSummary(clean);
  if (isTauriRuntime()) {
    await tauriInvoke('save_workspace_project', {
      id: clean.id,
      summaryJson: JSON.stringify(summary),
      docJson: JSON.stringify(clean),
    });
    return;
  }
  if (hasIndexedDb()) {
    await idbPut(STORE_PROJECTS, clean);
    return;
  }
  memProjects.set(clean.id, clean);
}

export async function deleteProject(id: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('delete_workspace_project', { id });
    return;
  }
  if (hasIndexedDb()) {
    await idbDelete(STORE_PROJECTS, id);
    return;
  }
  memProjects.delete(id);
}

export async function listDissections(): Promise<DissectionRecordSummary[]> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string>('list_dissection_records');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? (parsed as DissectionRecordSummary[]) : [];
    return sortByIsoDesc(list, (item) => item.archivedAt ?? '');
  }
  if (hasIndexedDb()) {
    const records = await idbGetAll<DissectionRecord>(STORE_DISSECTIONS);
    return sortByIsoDesc(records.map(extractDissectionSummary), (item) => item.archivedAt ?? '');
  }
  return sortByIsoDesc(
    [...memDissections.values()].map(extractDissectionSummary),
    (item) => item.archivedAt ?? '',
  );
}

export async function loadDissection(id: string): Promise<DissectionRecord | null> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string | null>('load_dissection_record', { id });
    if (!raw) return null;
    return JSON.parse(raw) as DissectionRecord;
  }
  if (hasIndexedDb()) {
    const rec = await idbGet<DissectionRecord>(STORE_DISSECTIONS, id);
    return rec ? cloneSerializable(rec) : null;
  }
  const found = memDissections.get(id);
  return found ? cloneSerializable(found) : null;
}

export async function saveDissection(record: DissectionRecord): Promise<void> {
  const clean = cloneSerializable(record);
  const summary = extractDissectionSummary(clean);
  if (isTauriRuntime()) {
    await tauriInvoke('save_dissection_record', {
      id: clean.id,
      summaryJson: JSON.stringify(summary),
      recordJson: JSON.stringify(clean),
    });
    return;
  }
  if (hasIndexedDb()) {
    await idbPut(STORE_DISSECTIONS, clean);
    return;
  }
  memDissections.set(clean.id, clean);
}

export async function deleteDissection(id: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('delete_dissection_record', { id });
    return;
  }
  if (hasIndexedDb()) {
    await idbDelete(STORE_DISSECTIONS, id);
    return;
  }
  memDissections.delete(id);
}

export function sanitizeConnectionProfile(
  profile: DbConnectionProfile & { password?: unknown; sqliteFilePath?: unknown },
): DbConnectionProfile {
  return {
    id: profile.id,
    name: profile.name,
    driver: profile.driver,
    host: profile.host,
    port: profile.port,
    database: profile.database,
    username: profile.username,
    sslMode: profile.sslMode,
    ...(profile.sqliteFileName ? { sqliteFileName: profile.sqliteFileName } : {}),
    updatedAt: profile.updatedAt,
  };
}

export async function listDbConnections(): Promise<DbConnectionProfile[]> {
  if (isTauriRuntime()) {
    const raw = await tauriInvoke<string>('list_db_connections');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? (parsed as DbConnectionProfile[]) : [];
    return sortByIsoDesc(list.map(sanitizeConnectionProfile), (item) => item.updatedAt ?? '');
  }
  if (hasIndexedDb()) {
    const list = await idbGetAll<DbConnectionProfile>(STORE_CONNECTIONS);
    return sortByIsoDesc(list.map(sanitizeConnectionProfile), (item) => item.updatedAt ?? '');
  }
  return sortByIsoDesc(
    [...memConnections.values()].map(sanitizeConnectionProfile),
    (item) => item.updatedAt ?? '',
  );
}

export async function saveDbConnection(
  profile: DbConnectionProfile & { password?: unknown; sqliteFilePath?: unknown },
): Promise<DbConnectionProfile> {
  const clean = sanitizeConnectionProfile(cloneSerializable(profile));
  if (isTauriRuntime()) {
    await tauriInvoke('save_db_connection', {
      id: clean.id,
      summaryJson: JSON.stringify(clean),
      docJson: JSON.stringify(clean),
    });
    return clean;
  }
  if (hasIndexedDb()) {
    await idbPut(STORE_CONNECTIONS, clean);
    return clean;
  }
  memConnections.set(clean.id, clean);
  return clean;
}

export async function deleteDbConnection(id: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke('delete_db_connection', { id });
    return;
  }
  if (hasIndexedDb()) {
    await idbDelete(STORE_CONNECTIONS, id);
    return;
  }
  memConnections.delete(id);
}

export function resetInMemoryWorkspaceStorage(): void {
  memProjects.clear();
  memDissections.clear();
  memConnections.clear();
}
