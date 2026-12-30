import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, CheckCircle2, AlertTriangle, Loader2, Trash2, Eye, EyeOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { parseJsonSafe } from '../utils/safeJson';

interface Conflict { id: string; connection_id: string; sku: string; internal_value: number; external_value: number }
interface Job { id: string; platform: string; direction: string; status: string; processed_items: number; failed_items: number; created_at: string }

interface CredentialField {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  placeholder: string;
  helpText?: string;
  type?: 'text' | 'password' | 'number' | 'select';
  options?: Array<{ value: string; label: string }>;
  defaultValue?: string;
}

interface Channel {
  platform: string;
  label: string;
  configured: boolean;
  canCreate: boolean;
  pricesEnabled: boolean;
  keySource?: 'seller' | 'env';
  missingEnv?: string[];
  missingFields?: string[];
  needsReentry?: boolean;
  config?: Record<string, string>;
  secretHints?: Record<string, string>;
  fields?: CredentialField[];
  updatedAt?: string | null;
  encryptionPersistent?: boolean;
}

interface QuickSyncPanelProps {
  /** 'admin' uses platform server env vars; 'seller' uses each seller's own encrypted marketplace API keys. */
  mode?: 'admin' | 'seller';
}

const button = 'px-4 py-2 rounded-lg text-xs font-bold border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800 transition';
const primaryButton = 'px-4 py-2 rounded-lg text-xs font-bold bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:opacity-90 transition';
const card = 'p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 space-y-4 text-xs text-neutral-700 dark:text-neutral-300';
const inputCls = 'w-full px-3 py-2 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-neutral-900/20 dark:focus:ring-white/20';

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function QuickSyncPanel({ mode = 'admin' }: QuickSyncPanelProps) {
  const { logout, showToast } = useApp();
  const isSellerMode = mode === 'seller';
  const scopeQuery = isSellerMode ? '?scope=seller' : '';

  const [channels, setChannels] = useState<Channel[]>([]);
  const [platform, setPlatform] = useState('shopify');
  const channel = useMemo(() => channels.find((c) => c.platform === platform), [channels, platform]);
  const label = channel?.label || platform;
  const ready = Boolean(channel?.configured);

  const [loading, setLoading] = useState(true);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [authError, setAuthError] = useState<{ status: number; message: string } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);

  // Seller API key form state
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [revealedFields, setRevealedFields] = useState<Record<string, boolean>>({});
  const [savingKeys, setSavingKeys] = useState(false);
  const [deletingKeys, setDeletingKeys] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  // In-app confirmation for live push/import (avoids window.confirm inside iFrames)
  const [pendingSync, setPendingSync] = useState<{ direction: 'push' | 'import' } | null>(null);

  const api = useCallback(async <T,>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown): Promise<T> => {
    const sep = path.includes('?') ? '&' : '?';
    const url = `/api/quicksync${path}${isSellerMode ? `${sep}scope=seller` : ''}`;
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      ...(body !== undefined
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {}),
    });
    const data = await parseJsonSafe<any>(res, {});
    if (!res.ok) throw new ApiError(data?.message || `Request failed (${res.status})`, res.status);
    return data as T;
  }, [isSellerMode]);

  const handleError = useCallback((e: any): boolean => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      setAuthError({
        status: e.status,
        message:
          e.status === 401
            ? `Your ${isSellerMode ? 'seller' : 'admin'} session is missing or expired. Sign out and sign back in, then click Retry.`
            : isSellerMode
              ? 'Seller or admin access is required to configure QuickSync keys.'
              : 'Admin access is required to use platform QuickSync.',
      });
      setChannels([]);
      setConflicts([]);
      setJobs([]);
      setLog([]);
      setMessage('');
      setErrorMsg('');
      return true;
    }
    setErrorMsg(e?.message || 'QuickSync request failed.');
    return false;
  }, [isSellerMode]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const statusRes = await fetch(`/api/quicksync/status${scopeQuery}`, { method: 'GET', cache: 'no-store' });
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
      setConflicts(Array.isArray(nextConflicts) ? nextConflicts : []);
      setJobs(Array.isArray(nextJobs) ? nextJobs : []);
    } catch (e: any) {
      handleError(e);
    } finally {
      setLoading(false);
    }
  }, [api, handleError, scopeQuery]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Populate non-secret fields whenever selected platform or channel config updates
  useEffect(() => {
    if (!isSellerMode || !channel) return;
    const next: Record<string, string> = {};
    for (const f of channel.fields || []) {
      if (f.secret) {
        next[f.key] = '';
      } else {
        next[f.key] = channel.config?.[f.key] ?? f.defaultValue ?? '';
      }
    }
    setFormValues(next);
    setRevealedFields({});
    setConfirmDisconnect(false);
    setShowKeyForm(!channel.configured || Boolean(channel.needsReentry));
  }, [isSellerMode, platform, channel?.configured, channel?.needsReentry, channel?.updatedAt]);

  const saveSellerKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channel) return;
    setSavingKeys(true);
    setErrorMsg('');
    setMessage('');
    try {
      const payload: Record<string, string> = {};
      for (const f of channel.fields || []) {
        const val = (formValues[f.key] ?? '').trim();
        if (f.secret) {
          if (val) payload[f.key] = val;
        } else {
          payload[f.key] = val;
        }
      }
      const res = await api<{ message?: string }>(`/credentials/${platform}`, 'PUT', payload);
      setMessage(res.message || `${label} API keys saved. QuickSync is now enabled.`);
      showToast({
        type: 'success',
        title: `${label} Connected`,
        message: `Your API keys are encrypted and saved. Preview and Push/Import are now enabled.`,
      });
      await refresh();
      setShowKeyForm(false);
    } catch (err: any) {
      if (!handleError(err)) {
        showToast({
          type: 'error',
          title: 'Could Not Save Keys',
          message: err?.message || `Failed to save ${label} API keys.`,
        });
      }
    } finally {
      setSavingKeys(false);
    }
  };

  const disconnectSellerKeys = async () => {
    if (!channel) return;
    setDeletingKeys(true);
    setErrorMsg('');
    setMessage('');
    try {
      const res = await api<{ message?: string }>(`/credentials/${platform}`, 'DELETE');
      setConfirmDisconnect(false);
      setMessage(res.message || `${label} API keys disconnected.`);
      setLog([]);
      showToast({
        type: 'info',
        title: `${label} Disconnected`,
        message: `QuickSync buttons for ${label} are now disabled until you submit new keys.`,
      });
      await refresh();
    } catch (err: any) {
      handleError(err);
    } finally {
      setDeletingKeys(false);
    }
  };

  const executeSync = async (direction: 'push' | 'import', dryRun: boolean) => {
    setPendingSync(null);
    setBusy(`${direction}-${dryRun}`);
    setMessage('');
    setErrorMsg('');
    setLog([]);
    let shouldRefresh = true;
    try {
      let cursor: string | null = null;
      let failed = 0;
      do {
        const r: { changes: string[]; errors: string[]; failed: number; next: string | null } =
          await api(`/${platform}/sync`, 'POST', { direction, dryRun, cursor, ...(isSellerMode ? { scope: 'seller' } : {}) });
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

  const run = (direction: 'push' | 'import', dryRun: boolean) => {
    if (!dryRun) {
      setPendingSync({ direction });
      return;
    }
    void executeSync(direction, true);
  };

  const resolve = async (id: string, resolution: 'keep_internal' | 'accept_external') => {
    let shouldRefresh = true;
    setErrorMsg('');
    try {
      await api(`/conflicts/${id}/resolve`, 'POST', { resolution, ...(isSellerMode ? { scope: 'seller' } : {}) });
      setMessage(resolution === 'keep_internal' ? 'Run the push again to apply your store stock.' : 'Store stock updated.');
    } catch (e: any) {
      if (handleError(e)) shouldRefresh = false;
    }
    if (shouldRefresh) void refresh();
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-neutral-900 dark:text-white flex items-center gap-2">
              QuickSync
              {isSellerMode && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                  <ShieldCheck className="h-3 w-3" />
                  Per-Seller Keys
                </span>
              )}
            </h3>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              {isSellerMode
                ? 'Connect your own marketplace API keys to enable Preview, Push, and Import for your seller listings only.'
                : 'Synchronize catalog prices and stock across connected marketplaces.'}
            </p>
          </div>
          {!loading && !authError && (
            <button type="button" className={button} onClick={() => void refresh()} disabled={!!busy}>
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </span>
            </button>
          )}
        </div>

        {loading && !authError && channels.length === 0 && (
          <p className="text-neutral-500 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking QuickSync access and channel status...
          </p>
        )}

        {authError && (
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 space-y-2.5">
            <p className="font-bold">
              {authError.status === 401 ? 'Authentication required' : 'Permission required'}
            </p>
            <p>{authError.message}</p>
            {authError.status === 401 && (
              <p className="text-[11px] opacity-80">
                Tip: Set a persistent <span className="font-mono font-bold">SESSION_SECRET</span> (8+ characters) in server environment variables so restarts do not log users out.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" className={button} disabled={loading} onClick={() => void refresh()}>
                {loading ? 'Checking…' : 'Retry'}
              </button>
              {authError.status === 401 && (
                <button type="button" className={primaryButton} onClick={logout}>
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
                PostgreSQL is not configured yet. Add <span className="font-mono font-bold">DATABASE_URL</span> in server secrets and restart to enable saving keys, syncing, SKU mappings, conflicts, and history.
              </div>
            )}

            {/* Marketplace Selector */}
            <div className="flex flex-wrap gap-2">
              {channels.map((c) => {
                const selected = c.platform === platform;
                return (
                  <button
                    key={c.platform}
                    type="button"
                    disabled={!!busy}
                    aria-pressed={selected}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition cursor-pointer inline-flex items-center gap-2 ${
                      selected
                        ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950 dark:border-white'
                        : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                    }`}
                    onClick={() => {
                      setPlatform(c.platform);
                      setLog([]);
                      setMessage('');
                      setErrorMsg('');
                      setPendingSync(null);
                    }}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        c.configured
                          ? 'bg-emerald-500'
                          : c.needsReentry
                            ? 'bg-red-500'
                            : 'bg-amber-400'
                      }`}
                    />
                    <span>{c.label}</span>
                    <span className={`text-[10px] font-mono font-normal ${selected ? 'opacity-80' : 'text-neutral-400'}`}>
                      {c.configured ? 'connected' : c.needsReentry ? 're-enter keys' : 'not set up'}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Seller API Key Management Section */}
            {isSellerMode && channel && (
              <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-800/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-neutral-600 dark:text-neutral-300" />
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {label} API Credentials
                    </span>
                    {ready ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="h-3 w-3" />
                        Saved &amp; Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full">
                        <AlertTriangle className="h-3 w-3" />
                        {channel.needsReentry ? 'Re-entry Needed' : 'Keys Required'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={button}
                      onClick={() => setShowKeyForm((v) => !v)}
                    >
                      {showKeyForm ? 'Hide Keys Form' : ready ? 'Update API Keys' : 'Enter API Keys'}
                    </button>
                    {(ready || channel.needsReentry) && !confirmDisconnect && (
                      <button
                        type="button"
                        className="px-3 py-2 rounded-lg text-xs font-bold border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition cursor-pointer inline-flex items-center gap-1"
                        onClick={() => setConfirmDisconnect(true)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>

                {confirmDisconnect && (
                  <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/20 flex flex-wrap items-center justify-between gap-2 text-red-900 dark:text-red-200">
                    <span>Disconnect your saved {label} API keys? This disables QuickSync for {label}.</span>
                    <div className="flex gap-2">
                      <button type="button" className={button} onClick={() => setConfirmDisconnect(false)} disabled={deletingKeys}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void disconnectSellerKeys()}
                        disabled={deletingKeys}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50"
                      >
                        {deletingKeys ? 'Removing…' : 'Confirm Disconnect'}
                      </button>
                    </div>
                  </div>
                )}

                {channel.needsReentry && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    Your previously saved {label} keys could not be decrypted after a server restart. Please re-enter and save them below.
                  </p>
                )}

                {channel.encryptionPersistent === false && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Note: Keys are encrypted with a temporary runtime key because <span className="font-mono font-bold">QUICKSYNC_ENCRYPTION_KEY</span> or <span className="font-mono font-bold">SESSION_SECRET</span> is not set on the server. Set one in Settings → Secrets so saved keys remain readable after server restarts.
                  </p>
                )}

                {showKeyForm && (
                  <form onSubmit={(e) => void saveSellerKeys(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-700">
                    {(channel.fields || []).map((field) => {
                      const savedHint = field.secret ? channel.secretHints?.[field.key] : '';
                      const isRevealed = Boolean(revealedFields[field.key]);
                      return (
                        <div key={field.key} className="space-y-1">
                          <label className="block text-[11px] font-bold text-neutral-700 dark:text-neutral-200">
                            {field.label}
                            {field.required && !savedHint && <span className="text-red-500 ml-0.5">*</span>}
                          </label>
                          {field.type === 'select' && field.options ? (
                            <select
                              value={formValues[field.key] ?? field.defaultValue ?? ''}
                              onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                              className={inputCls}
                            >
                              {field.options.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="relative">
                              <input
                                type={
                                  field.secret
                                    ? isRevealed ? 'text' : 'password'
                                    : field.type === 'number' ? 'number' : 'text'
                                }
                                step={field.type === 'number' ? 'any' : undefined}
                                min={field.type === 'number' ? '0' : undefined}
                                autoComplete="off"
                                value={formValues[field.key] ?? ''}
                                onChange={(e) => setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                                placeholder={savedHint ? `Saved (${savedHint}) — leave blank to keep` : field.placeholder}
                                className={`${inputCls} ${field.secret ? 'pr-9 font-mono' : ''}`}
                              />
                              {field.secret && (
                                <button
                                  type="button"
                                  onClick={() => setRevealedFields((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                                  title={isRevealed ? 'Hide value' : 'Show value'}
                                >
                                  {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                </button>
                              )}
                            </div>
                          )}
                          {savedHint && (
                            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                              Saved: {savedHint} (leave blank to keep existing key)
                            </p>
                          )}
                          {field.helpText && (
                            <p className="text-[10px] text-neutral-500">{field.helpText}</p>
                          )}
                        </div>
                      );
                    })}

                    <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2">
                      <p className="text-[10px] text-neutral-500">
                        Keys are encrypted with AES-256-GCM on the server and never returned to the browser.
                      </p>
                      <button
                        type="submit"
                        disabled={!dbConfigured || savingKeys}
                        className={primaryButton}
                        id={`btn-save-quicksync-keys-${platform}`}
                      >
                        {savingKeys ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Saving Keys…
                          </span>
                        ) : (
                          `Save ${label} Keys & Enable QuickSync`
                        )}
                      </button>
                    </div>
                  </form>
                )}

                {ready && channel.updatedAt && !showKeyForm && (
                  <p className="text-[10px] text-neutral-500">
                    Last updated {new Date(channel.updatedAt).toLocaleString()}.
                    {channel.config?.storeDomain ? ` Store: ${channel.config.storeDomain}.` : ''}
                    {channel.config?.url ? ` Store: ${channel.config.url}.` : ''}
                    {channel.config?.sellerId ? ` Seller ID: ${channel.config.sellerId}.` : ''}
                  </p>
                )}
              </div>
            )}

            {/* Admin mode missing env banner (unchanged behavior) */}
            {!isSellerMode && !ready && (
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

            {isSellerMode && !ready && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                QuickSync buttons for {label} are disabled until you submit valid API keys above.
              </p>
            )}

            {ready && !channel?.pricesEnabled && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Prices are off: {isSellerMode ? `add a Price Conversion Rate in your ${label} keys` : `set the ${label} price rate`}. Only stock is pushed.
              </p>
            )}

            {/* Existing Preview & Push / Import Controls */}
            <div className="space-y-2.5 pt-1">
              {(['push', 'import'] as const).map((d) => (
                <div key={d} className="flex flex-wrap items-center gap-2">
                  <span className="w-40 font-bold">{d === 'push' ? `AMTA → ${label}` : `${label} → AMTA`}</span>
                  <button
                    type="button"
                    className={button}
                    disabled={!dbConfigured || !ready || !!busy}
                    onClick={() => run(d, true)}
                    id={`btn-quicksync-preview-${d}-${platform}`}
                  >
                    {busy === `${d}-true` ? 'Previewing…' : 'Preview'}
                  </button>
                  <button
                    type="button"
                    className={ready ? primaryButton : button}
                    disabled={!dbConfigured || !ready || !!busy}
                    onClick={() => run(d, false)}
                    id={`btn-quicksync-run-${d}-${platform}`}
                  >
                    {busy === `${d}-false`
                      ? 'Syncing…'
                      : d === 'import'
                        ? 'Import new products'
                        : channel?.canCreate
                          ? 'Push products, price, stock'
                          : 'Push price, stock'}
                  </button>
                </div>
              ))}
            </div>

            {pendingSync && (
              <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-amber-950 dark:text-amber-100">
                <span className="font-bold">
                  {pendingSync.direction === 'push'
                    ? `Write ${isSellerMode ? 'your product' : 'AMTA'} prices and stock to ${label}?`
                    : `Add new ${label} products to ${isSellerMode ? 'your seller catalog' : 'the live AMTA catalog'}?`}
                </span>
                <div className="flex gap-2">
                  <button type="button" className={button} onClick={() => setPendingSync(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={primaryButton}
                    onClick={() => void executeSync(pendingSync.direction, false)}
                  >
                    Confirm {pendingSync.direction === 'push' ? 'Push' : 'Import'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 font-semibold">
            {errorMsg}
          </div>
        )}
        {message && <p className="font-bold text-emerald-700 dark:text-emerald-300">{message}</p>}
        {log.length > 0 && (
          <pre className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[11px]">
            {log.join('\n')}
          </pre>
        )}
      </div>

      {!authError && conflicts.length > 0 && (
        <div className={card}>
          <h3 className="text-sm font-black text-neutral-900 dark:text-white">Stock conflicts</h3>
          {conflicts.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2">
              <span>{c.connection_id.includes(':') ? c.connection_id.split(':').find((seg) => ['shopify', 'woocommerce', 'amazon', 'flipkart'].includes(seg)) : c.connection_id} {c.sku}: AMTA {c.internal_value}, channel {c.external_value}</span>
              <button type="button" className={button} onClick={() => void resolve(c.id, 'keep_internal')}>Keep AMTA</button>
              <button type="button" className={button} onClick={() => void resolve(c.id, 'accept_external')}>Use channel stock</button>
            </div>
          ))}
        </div>
      )}

      {!authError && jobs.length > 0 && (
        <div className={card}>
          <h3 className="text-sm font-black text-neutral-900 dark:text-white">Recent batches</h3>
          {jobs.map((j) => (
            <p key={j.id}>{new Date(j.created_at).toLocaleString()}: {j.platform}, {j.direction}, {j.status}, {j.processed_items} ok / {j.failed_items} failed</p>
          ))}
        </div>
      )}
    </div>
  );
}
