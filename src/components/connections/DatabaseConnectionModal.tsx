import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FolderOpen,
  Info,
  Loader2,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { defaultPortForDriver, validateReadOnlySql } from '../../engine/sqlGuard';
import { useI18n } from '../../i18n';
import {
  dbListTables,
  dbPreviewQuery,
  dbTestConnection,
  isTauriRuntime,
  pickSqliteFile,
} from '../../services/platform';
import { useStudioStore } from '../../store/useStudioStore';
import type {
  DbConnectionProfile,
  DbConnectionRuntimeInput,
  DbDriver,
  DbQueryPreviewResult,
  DbSslMode,
  DbTableSummary,
} from '../../types/connectors';

const DRIVER_OPTIONS: Array<{ id: DbDriver; label: string; hint: string }> = [
  { id: 'sqlserver', label: 'SQL Server', hint: 'TDS / Port 1433' },
  { id: 'postgres', label: 'PostgreSQL', hint: 'Port 5432' },
  { id: 'mysql', label: 'MySQL', hint: 'Port 3306' },
  { id: 'sqlite', label: 'SQLite', hint: 'Local .db/.sqlite' },
];

const SAMPLE_DB_PREVIEW: DbQueryPreviewResult = {
  columns: [
    { name: 'OrderDate', dbType: 'DATE', inferredType: 'dateTime' },
    { name: 'Region', dbType: 'VARCHAR', inferredType: 'string' },
    { name: 'Category', dbType: 'VARCHAR', inferredType: 'string' },
    { name: 'Revenue', dbType: 'DECIMAL', inferredType: 'decimal' },
    { name: 'Budget', dbType: 'DECIMAL', inferredType: 'decimal' },
    { name: 'Cost', dbType: 'DECIMAL', inferredType: 'decimal' },
  ],
  rows: [
    ['2025-01-15', 'North America', 'Hardware', 128400, 120000, 79600],
    ['2025-02-15', 'Europe', 'Software', 94200, 90000, 31200],
    ['2025-03-15', 'APAC', 'Services', 76500, 82000, 41000],
  ],
  truncated: false,
  elapsedMs: 1,
  executedSql: 'SELECT * FROM analytics.fact_sales LIMIT 2000',
};

export function DatabaseConnectionModal() {
  const {
    dbModalOpen,
    editingConnectionId,
    dbConnections,
    setDbModalOpen,
    saveDbConnectionProfile,
    deleteDbConnectionProfile,
    ingestDatabaseTables,
    showToast,
  } = useStudioStore();
  const { tr } = useI18n();

  const isDesktop = isTauriRuntime();

  const [connId, setConnId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [driver, setDriver] = useState<DbDriver>('postgres');
  const [host, setHost] = useState('localhost');
  const [port, setPort] = useState(5432);
  const [database, setDatabase] = useState('analytics');
  const [username, setUsername] = useState('readonly_user');
  const [password, setPassword] = useState('');
  const [sslMode, setSslMode] = useState<DbSslMode>('prefer');
  const [sqliteFileName, setSqliteFileName] = useState('');
  const [sqliteFilePath, setSqliteFilePath] = useState('');

  const [testing, setTesting] = useState(false);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [loadingTables, setLoadingTables] = useState(false);
  const [tables, setTables] = useState<DbTableSummary[]>([]);
  const [tableFilter, setTableFilter] = useState('');
  const [selectedTableKeys, setSelectedTableKeys] = useState<string[]>([]);

  const [customSqlMode, setCustomSqlMode] = useState(false);
  const [customSql, setCustomSql] = useState('SELECT * FROM fact_sales LIMIT 2000');
  const [customTableName, setCustomTableName] = useState('Fact_CustomQuery');
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<DbQueryPreviewResult | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!dbModalOpen) return;
    setTestBanner(null);
    setPreview(null);
    setTables([]);
    setSelectedTableKeys([]);
    setPassword('');
    setSqliteFilePath('');

    const existing = editingConnectionId
      ? dbConnections.find((c) => c.id === editingConnectionId)
      : undefined;
    if (existing) {
      setConnId(existing.id);
      setName(existing.name);
      setDriver(existing.driver);
      setHost(existing.host);
      setPort(existing.port);
      setDatabase(existing.database);
      setUsername(existing.username);
      setSslMode(existing.sslMode);
      setSqliteFileName(existing.sqliteFileName ?? '');
    } else {
      setConnId(undefined);
      setName('');
      setDriver('postgres');
      setHost('localhost');
      setPort(5432);
      setDatabase('analytics');
      setUsername('');
      setSslMode('prefer');
      setSqliteFileName('');
    }
  }, [dbModalOpen, editingConnectionId, dbConnections]);

  const sqlValidation = useMemo(() => validateReadOnlySql(customSql), [customSql]);

  const filteredTables = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter(
      (t) => t.name.toLowerCase().includes(q) || t.schema.toLowerCase().includes(q),
    );
  }, [tables, tableFilter]);

  if (!dbModalOpen) return null;

  const handleDriverChange = (next: DbDriver) => {
    setDriver(next);
    setPort(defaultPortForDriver(next));
    setTestBanner(null);
    setTables([]);
    setSelectedTableKeys([]);
    setPreview(null);
  };

  const buildRuntimeInput = (): DbConnectionRuntimeInput => ({
    id: connId ?? 'tmp',
    name: name.trim() || `${driver.toUpperCase()} (${driver === 'sqlite' ? sqliteFileName || 'local' : database || host})`,
    driver,
    host: host.trim(),
    port: Number(port) || defaultPortForDriver(driver),
    database: database.trim(),
    username: username.trim(),
    sslMode,
    ...(sqliteFileName ? { sqliteFileName } : {}),
    ...(password ? { password } : {}),
    ...(sqliteFilePath ? { sqliteFilePath } : {}),
    updatedAt: new Date().toISOString(),
  });

  const handlePickSqlite = async () => {
    const picked = await pickSqliteFile();
    if (!picked) return;
    setSqliteFileName(picked.fileName);
    setSqliteFilePath(picked.filePath);
    if (!name.trim()) setName(picked.fileName.replace(/\.[^.]+$/, ''));
  };

  const handleTestAndLoadTables = async () => {
    setTesting(true);
    setTestBanner(null);
    try {
      const runtime = buildRuntimeInput();
      const res = await dbTestConnection(runtime);
      setTestBanner({
        ok: true,
        text: `${tr('db.connectedOk')} ${res.serverVersion} (${res.elapsedMs}ms)`,
      });
      setLoadingTables(true);
      const list = await dbListTables(runtime);
      setTables(list);
    } catch (err) {
      setTestBanner({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
      setLoadingTables(false);
    }
  };

  const handlePreview = async () => {
    setPreviewing(true);
    setTestBanner(null);
    try {
      const runtime = buildRuntimeInput();
      if (customSqlMode) {
        if (!sqlValidation.ok) {
          setTestBanner({ ok: false, text: sqlValidation.error ?? tr('db.sqlInvalid') });
          return;
        }
        const res = await dbPreviewQuery({
          connection: runtime,
          customSql: sqlValidation.normalizedSql,
          limit: 50,
        });
        setPreview(res);
      } else {
        const firstKey = selectedTableKeys[0];
        if (!firstKey) return;
        const tbl = tables.find((t) => `${t.schema}.${t.name}` === firstKey);
        if (!tbl) return;
        const res = await dbPreviewQuery({
          connection: runtime,
          schema: tbl.schema,
          table: tbl.name,
          limit: 50,
        });
        setPreview(res);
      }
    } catch (err) {
      setTestBanner({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setPreviewing(false);
    }
  };

  const handleSaveProfileOnly = async () => {
    const saved = await saveDbConnectionProfile({
      id: connId,
      name:
        name.trim() ||
        `${driver.toUpperCase()} (${driver === 'sqlite' ? sqliteFileName || 'local' : database || host})`,
      driver,
      host,
      port: Number(port) || defaultPortForDriver(driver),
      database,
      username,
      sslMode,
      ...(sqliteFileName ? { sqliteFileName } : {}),
    });
    setConnId(saved.id);
    showToast(tr('db.profileSaved'));
  };

  const handleImport = async () => {
    setImporting(true);
    setTestBanner(null);
    try {
      const savedProfile: DbConnectionProfile = await saveDbConnectionProfile({
        id: connId,
        name:
          name.trim() ||
          `${driver.toUpperCase()} (${driver === 'sqlite' ? sqliteFileName || 'local' : database || host})`,
        driver,
        host,
        port: Number(port) || defaultPortForDriver(driver),
        database,
        username,
        sslMode,
        ...(sqliteFileName ? { sqliteFileName } : {}),
      });
      setConnId(savedProfile.id);

      if (!isDesktop) {
        // Web Playground: design-only G1-validated M schema import using sample schema
        const sql = customSqlMode && sqlValidation.ok ? sqlValidation.normalizedSql : undefined;
        ingestDatabaseTables(savedProfile, [
          {
            tableName: customSqlMode
              ? customTableName.trim() || 'Fact_Query'
              : database.trim()
                ? `Fact_${database.trim()}`
                : 'Fact_Sales',
            schema: driver === 'sqlserver' ? 'dbo' : driver === 'postgres' ? 'public' : undefined,
            objectName: customSqlMode ? undefined : 'fact_sales',
            customSql: sql,
            useNativeQuery: Boolean(sql),
            preview: SAMPLE_DB_PREVIEW,
          },
        ]);
        return;
      }

      const runtime = buildRuntimeInput();
      if (customSqlMode) {
        if (!sqlValidation.ok) {
          setTestBanner({ ok: false, text: sqlValidation.error ?? tr('db.sqlInvalid') });
          return;
        }
        const res = await dbPreviewQuery({
          connection: runtime,
          customSql: sqlValidation.normalizedSql,
          limit: 2000,
        });
        ingestDatabaseTables(savedProfile, [
          {
            tableName: customTableName.trim() || 'Fact_CustomQuery',
            customSql: sqlValidation.normalizedSql,
            useNativeQuery: true,
            preview: res,
          },
        ]);
      } else {
        const pickedTables = tables.filter((t) => selectedTableKeys.includes(`${t.schema}.${t.name}`));
        if (pickedTables.length === 0) return;
        const results = [];
        for (const tbl of pickedTables) {
          const res = await dbPreviewQuery({
            connection: runtime,
            schema: tbl.schema,
            table: tbl.name,
            limit: 2000,
          });
          results.push({
            tableName: tbl.name,
            schema: tbl.schema,
            objectName: tbl.name,
            preview: res,
          });
        }
        ingestDatabaseTables(savedProfile, results);
      }
    } catch (err) {
      setTestBanner({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setImporting(false);
    }
  };

  const toggleTableSelection = (key: string) => {
    setSelectedTableKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const canImport = isDesktop
    ? customSqlMode
      ? sqlValidation.ok
      : selectedTableKeys.length > 0
    : !customSqlMode || sqlValidation.ok;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{tr('db.modalTitle')}</h2>
              <p className="text-[11px] text-slate-500">{tr('db.modalSubtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDbModalOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!isDesktop && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold">{tr('db.webNoticeTitle')}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed">{tr('db.webNoticeDesc')}</p>
              </div>
            </div>
          )}

          {/* Security Notice */}
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>{tr('db.securityNotice')}</span>
          </div>

          {/* Driver Selector */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DRIVER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleDriverChange(opt.id)}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  driver === opt.id
                    ? 'border-blue-600 bg-blue-50/70 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold">{opt.label}</div>
                <div className="text-[10px] text-slate-500">{opt.hint}</div>
              </button>
            ))}
          </div>

          {/* Connection Form */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                {tr('db.connName')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Analytics Warehouse"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
              />
            </div>

            {driver === 'sqlite' ? (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  {tr('db.sqliteFile')}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={sqliteFileName || tr('db.noFileSelected')}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600"
                  />
                  {isDesktop && (
                    <button
                      type="button"
                      onClick={() => void handlePickSqlite()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      {tr('db.browse')}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      {tr('db.host')}
                    </label>
                    <input
                      type="text"
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="w-24">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      {tr('db.port')}
                    </label>
                    <input
                      type="number"
                      value={port}
                      onChange={(e) => setPort(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {tr('db.database')}
                  </label>
                  <input
                    type="text"
                    value={database}
                    onChange={(e) => setDatabase(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {tr('db.username')}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {tr('db.password')}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr('db.passwordPlaceholder')}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {tr('db.sslMode')}
                  </label>
                  <select
                    value={sslMode}
                    onChange={(e) => setSslMode(e.target.value as DbSslMode)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500"
                  >
                    <option value="prefer">Prefer (default)</option>
                    <option value="require">Require TLS</option>
                    <option value="disable">Disable</option>
                  </select>
                </div>
              </>
            )}
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isDesktop && (
                <button
                  type="button"
                  disabled={testing || loadingTables}
                  onClick={() => void handleTestAndLoadTables()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {testing || loadingTables ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {tr('db.testAndBrowse')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveProfileOnly()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {tr('db.saveProfile')}
              </button>
              {connId && (
                <button
                  type="button"
                  onClick={() => {
                    void deleteDbConnectionProfile(connId).then(() => {
                      setConnId(undefined);
                      showToast(tr('db.profileDeleted'));
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {tr('sidebar.delete')}
                </button>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCustomSqlMode(false)}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  !customSqlMode ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {tr('db.modeTables')}
              </button>
              <button
                type="button"
                onClick={() => setCustomSqlMode(true)}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  customSqlMode ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {tr('db.modeSql')}
              </button>
            </div>
          </div>

          {testBanner && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                testBanner.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {testBanner.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span className="min-w-0 flex-1 break-words">{testBanner.text}</span>
            </div>
          )}

          {/* Mode Body */}
          {customSqlMode ? (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-slate-700">
                  {tr('db.sqlLabel')}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customTableName}
                    onChange={(e) => setCustomTableName(e.target.value)}
                    placeholder="Fact_CustomQuery"
                    className="rounded-md border border-slate-200 px-2 py-1 text-[11px] outline-none focus:border-blue-500"
                  />
                  {isDesktop && (
                    <button
                      type="button"
                      disabled={!sqlValidation.ok || previewing}
                      onClick={() => void handlePreview()}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                    >
                      {previewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                      {tr('db.previewBtn')}
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={4}
                value={customSql}
                onChange={(e) => setCustomSql(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-900 p-2.5 font-mono text-xs text-emerald-300 outline-none focus:border-blue-500"
              />
              {sqlValidation.ok ? (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {tr('db.sqlValid')}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-rose-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {sqlValidation.error}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={tableFilter}
                    onChange={(e) => setTableFilter(e.target.value)}
                    placeholder={tr('db.searchTables')}
                    className="w-full rounded-lg border border-slate-200 py-1 pr-2.5 pl-8 text-xs outline-none focus:border-blue-500"
                  />
                </div>
                {isDesktop && selectedTableKeys.length > 0 && (
                  <button
                    type="button"
                    disabled={previewing}
                    onClick={() => void handlePreview()}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    {previewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Table2 className="h-3 w-3" />}
                    {tr('db.previewBtn')}
                  </button>
                )}
              </div>

              {filteredTables.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                  {isDesktop ? tr('db.noTablesHint') : tr('db.webSampleReady')}
                </div>
              ) : (
                <div className="max-h-44 space-y-1 overflow-y-auto">
                  {filteredTables.map((t) => {
                    const key = `${t.schema}.${t.name}`;
                    const checked = selectedTableKeys.includes(key);
                    return (
                      <label
                        key={key}
                        className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                          checked ? 'border-blue-300 bg-blue-50/70' : 'border-transparent hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTableSelection(key)}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <Table2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-800">
                            {t.schema ? `${t.schema}.${t.name}` : t.name}
                          </span>
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          {t.kind}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Data Preview Table */}
          {preview && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
                <span className="font-semibold">
                  {tr('db.previewHeader', { rows: preview.rows.length, ms: preview.elapsedMs })}
                </span>
                {preview.truncated && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    {tr('db.truncated')}
                  </span>
                )}
              </div>
              <div className="max-h-44 overflow-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-slate-200">
                      {preview.columns.map((c) => (
                        <th key={c.name} className="px-2.5 py-1.5 font-semibold whitespace-nowrap text-slate-700">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 12).map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-slate-100">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="max-w-44 truncate px-2.5 py-1 text-slate-600">
                            {cell === null || cell === undefined ? '' : String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => setDbModalOpen(false)}
            className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {tr('app.close')}
          </button>
          <button
            type="button"
            disabled={!canImport || importing}
            onClick={() => void handleImport()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isDesktop ? tr('db.importBtn') : tr('db.importSampleBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
