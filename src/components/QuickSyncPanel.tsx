import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { parseJsonSafe } from '../utils/safeJson';

interface Conflict { id: string; connection_id: string; sku: string; internal_value: number; external_value: number }
interface Job { id: string; platform: string; direction: string; status: string; processed_items: number; failed_items: number; created_at: string }

interface Channel { platform: string; label: string; configured: boolean; canCreate: boolean; pricesEnabled: boolean; missingEnv?: string[] }

const button = 'px-4 py-2 rounded-lg text-xs font-bold border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 disabled:opacity-50 cursor-pointer';
const card = 'p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 space-y-3 text-xs text-neutral-700 dark:text-neutral-300';

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/quicksync${path}`, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  const data = await parseJsonSafe<any>(res, {});
  if (!res.ok) throw new ApiError(data?.message || `Request failed (${res.status})`, res.status);
  return data as T;
}

export function QuickSyncPanel() {
  const { logout } = useApp();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [platform, setPlatform] = useState('shopify');
  const channel = channels.find((c) => c.platform === platform);
  const label = channel?.label || platform;
  const ready = Boolean(channel?.configured);
  const [loading, setLoading] = useState(true);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [authError, setAuthError] = useState<{ status: number; message: string } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);

  const handleError = useCallback((e: any): boolean => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      setAuthError({
        status: e.status,
        message:
          e.status === 401
            ? 'Your admin session is missing or expired. Sign out and sign back in with an admin account, then click Retry.'
            : 'Admin access is required to use QuickSync.',
      });
      setChannels([]);
      setConflicts([]);
      setJobs([]);
      setLog([]);
      setMessage('');
      return true;
    }
    setMessage(e?.message || 'QuickSync request failed.');
    return false;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const statusRes = await fetch('/api/quicksync/status', { method: 'GET', cache: 'no-store' });
      const statusData = await parseJsonSafe<any>(statusRes, {});
      if (!statusRes.ok) {
        throw new ApiError(statusData?.message || `Request failed (${statusRes.status})`, statusRes.status);
      }
      const nextChannels = Array.isArray(statusData) ? (statusData as Channel[]) : [];
      const isDbReady = statusRes.headers.get('x-quicksync-db') !== 'unconfigured';
      setChannels(nextChannels);
      setDbConfigured(isDbReady);
      if (!isDbReady) {
        setConflicts([]);
        setJobs([]);
        return;
      }
      const [nextConflicts, nextJobs] = await Promise.all([
        api<Conflict[]>('/conflicts'),
        api<Job[]>('/jobs'),
      ]);
      setConflicts(nextConflicts);
      setJobs(nextJobs);
    } catch (e: any) {
      handleError(e);
    } finally {
      setLoading(false);
    }
  }, [handleError]);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (direction: 'push' | 'import', dryRun: boolean) => {
    if (!dryRun && !window.confirm(direction === 'push'
      ? `Write AMTA prices and stock to ${label}?`
      : `Add new ${label} products to the live AMTA catalog?`)) return;
    setBusy(`${direction}-${dryRun}`);
    setMessage('');
    setLog([]);
    let shouldRefresh = true;
    try {
      let cursor: string | null = null;
      let failed = 0;
      do {
        const r: { changes: string[]; errors: string[]; failed: number; next: string | null } =
          await api(`/${platform}/sync`, { direction, dryRun, cursor });
        setLog((prev) => [...prev, ...r.changes, ...r.errors.map((x) => `ERROR ${x}`)]);
        failed += r.failed;
        cursor = r.next;
      } while (cursor);
      setMessage(`${dryRun ? 'Preview' : 'Sync'} finished${failed ? ` with ${failed} error(s)` : ''}.`);
    } catch (e: any) {
      if (handleError(e)) shouldRefresh = false;
    } finally {
      setBusy('');
      if (shouldRefresh) void refresh();
    }
  };

  const resolve = async (id: string, resolution: 'keep_internal' | 'accept_external') => {
    let shouldRefresh = true;
    try {
      await api(`/conflicts/${id}/resolve`, { resolution });
      setMessage(resolution === 'keep_internal' ? 'Run the push again to apply AMTA stock.' : 'AMTA stock updated.');
    } catch (e: any) {
      if (handleError(e)) shouldRefresh = false;
    }
    if (shouldRefresh) void refresh();
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="text-sm font-black text-neutral-900 dark:text-white">QuickSync</h3>

        {loading && !authError && channels.length === 0 && (
          <p className="text-neutral-500">Checking QuickSync access and channel status...</p>
        )}

        {authError && (
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 space-y-2.5">
            <p className="font-bold">
              {authError.status === 401 ? 'Authentication required' : 'Admin permission required'}
            </p>
            <p>{authError.message}</p>
            {authError.status === 401 && (
              <p className="text-[11px] opacity-80">
                Tip: Set a persistent <span className="font-mono font-bold">SESSION_SECRET</span> (8+ characters) in server environment variables so restarts do not log admins out.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className={button} disabled={loading} onClick={() => void refresh()}>
                {loading ? 'Checking…' : 'Retry'}
              </button>
              {authError.status === 401 && (
                <button
                  type="button"
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 cursor-pointer"
                  onClick={logout}
                >
                  Sign Out &amp; Sign In
                </button>
              )}
            </div>
          </div>
        )}

        {!authError && channels.length > 0 && (
          <>
            {!dbConfigured && (
              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-800/50 bg-blue-50 dark:bg-blue-950/20 text-blue-900 dark:text-blue-200">
                PostgreSQL is not configured yet. Add <span className="font-mono font-bold">DATABASE_URL</span> in server secrets (AI Studio Settings → Secrets or Vercel → Environment Variables) and restart to enable syncing, SKU mappings, conflicts, and history.
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {channels.map((c) => (
                <button key={c.platform} type="button" disabled={!!busy} aria-pressed={c.platform === platform}
                  className={`${button} ${c.platform === platform ? 'bg-neutral-900 !text-white dark:bg-white dark:!text-neutral-950' : ''}`}
                  onClick={() => { setPlatform(c.platform); setLog([]); setMessage(''); }}>
                  {c.label}{c.configured ? '' : ' (not set up)'}
                </button>
              ))}
            </div>
            {!ready && (
              <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 space-y-1">
                <p className="font-bold">
                  {label} is not connected yet — buttons stay disabled until its API keys are added in Settings → Secrets (and the server is restarted).
                </p>
                {channel?.missingEnv && channel.missingEnv.length > 0 ? (
                  <p className="text-[11px] font-mono">
                    Missing: {channel.missingEnv.join(', ')}
                  </p>
                ) : (
                  <p className="text-[11px]">Set this platform&apos;s variables on the server (see docs/QUICKSYNC.md).</p>
                )}
              </div>
            )}
            {ready && !channel?.pricesEnabled && <p>Prices are off: set the {label} price rate. Only stock is pushed.</p>}
            {(['push', 'import'] as const).map((d) => (
              <div key={d} className="flex flex-wrap items-center gap-2">
                <span className="w-40 font-bold">{d === 'push' ? `AMTA → ${label}` : `${label} → AMTA`}</span>
                <button type="button" className={button} disabled={!dbConfigured || !ready || !!busy} onClick={() => void run(d, true)}>Preview</button>
                <button type="button" className={button} disabled={!dbConfigured || !ready || !!busy} onClick={() => void run(d, false)}>
                  {busy === `${d}-false` ? 'Syncing…' : d === 'import' ? 'Import new products' : channel?.canCreate ? 'Push products, price, stock' : 'Push price, stock'}
                </button>
              </div>
            ))}
          </>
        )}

        {message && <p className="font-bold">{message}</p>}
        {log.length > 0 && <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono">{log.join('\n')}</pre>}
      </div>

      {!authError && conflicts.length > 0 && (
        <div className={card}>
          <h3 className="text-sm font-black">Stock conflicts</h3>
          {conflicts.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2">
              <span>{c.connection_id.split(':')[0]} {c.sku}: AMTA {c.internal_value}, channel {c.external_value}</span>
              <button type="button" className={button} onClick={() => void resolve(c.id, 'keep_internal')}>Keep AMTA</button>
              <button type="button" className={button} onClick={() => void resolve(c.id, 'accept_external')}>Use channel stock</button>
            </div>
          ))}
        </div>
      )}

      {!authError && jobs.length > 0 && (
        <div className={card}>
          <h3 className="text-sm font-black">Recent batches</h3>
          {jobs.map((j) => (
            <p key={j.id}>{new Date(j.created_at).toLocaleString()}: {j.platform}, {j.direction}, {j.status}, {j.processed_items} ok / {j.failed_items} failed</p>
          ))}
        </div>
      )}
    </div>
  );
}
