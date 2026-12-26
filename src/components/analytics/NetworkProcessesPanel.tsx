import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldBan,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  NetworkActionResult,
  NetworkProcessEntry,
  NetworkProcessSnapshot,
} from '../../types';
import { formatBytes, formatNetworkSpeed, isTauriRuntime } from '../../lib/format';
import { useI18n } from '../../i18n';
import { createPreviewProcesses } from '../../notch/NetworkProcessPopover';
import {
  BentoCard,
  KpiTile,
  SegmentedPill,
  ToggleSwitch,
} from '../ui/WorkspacePrimitives';

// ===== TYPES =====
type NetFilterMode = 'all' | 'active' | 'blocked';
type NetSortKey =
  | 'combined_total'
  | 'down_total'
  | 'up_total'
  | 'down_live'
  | 'up_live'
  | 'connections';

interface NetworkProcessesPanelProps {
  settings: AppSettings;
  demoMode: boolean;
  onUpdateSettings?: (next: AppSettings) => void;
}

// ===== CONFIGURATION =====
const POLL_INTERVAL_MS = 1000;
const CONFIRM_TIMEOUT_MS = 3000;

// ===== HELPERS =====
function sortEntries(
  entries: NetworkProcessEntry[],
  sortKey: NetSortKey,
  hasTrafficStats: boolean,
): NetworkProcessEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (!hasTrafficStats || sortKey === 'connections') {
      if (b.active_connections !== a.active_connections) {
        return b.active_connections - a.active_connections;
      }
      return a.display_name.localeCompare(b.display_name);
    }

    let diff = 0;
    switch (sortKey) {
      case 'down_total':
        diff = b.total_download_bytes - a.total_download_bytes;
        break;
      case 'up_total':
        diff = b.total_upload_bytes - a.total_upload_bytes;
        break;
      case 'down_live':
        diff = b.download_bps - a.download_bps;
        break;
      case 'up_live':
        diff = b.upload_bps - a.upload_bps;
        break;
      case 'combined_total':
      default:
        diff =
          b.total_download_bytes +
          b.total_upload_bytes -
          (a.total_download_bytes + a.total_upload_bytes);
        break;
    }

    if (diff !== 0) return diff;
    if (b.active_connections !== a.active_connections) {
      return b.active_connections - a.active_connections;
    }
    return a.display_name.localeCompare(b.display_name);
  });
  return copy;
}

// ===== COMPONENT =====
export function NetworkProcessesPanel({
  settings,
  demoMode,
  onUpdateSettings,
}: NetworkProcessesPanelProps) {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<NetworkProcessSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<NetFilterMode>('all');
  const [sortKey, setSortKey] = useState<NetSortKey>('combined_total');
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [confirmKillKey, setConfirmKillKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [elevating, setElevating] = useState(false);

  const inFlightRef = useRef(false);
  const confirmTimerRef = useRef<number | null>(null);
  const previewTickRef = useRef(0);
  const previewKilledRef = useRef<Set<string>>(new Set());
  const previewBlockedRef = useRef<Set<string>>(new Set());

  const clearConfirm = useCallback(() => {
    setConfirmKillKey(null);
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }, []);

  const fetchSnapshot = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      if (isTauriRuntime()) {
        const data = await invoke<NetworkProcessSnapshot>('get_network_processes');
        setSnapshot(data);
      } else {
        previewTickRef.current += 1;
        const all = createPreviewProcesses(previewTickRef.current);
        const processes: NetworkProcessEntry[] = [];
        const blocked_apps: NetworkProcessEntry[] = [];
        for (const item of all) {
          if (previewKilledRef.current.has(item.app_key)) continue;
          if (previewBlockedRef.current.has(item.app_key)) {
            blocked_apps.push({
              ...item,
              download_bps: 0,
              upload_bps: 0,
              active_connections: 0,
              pids: [],
              is_blocked: true,
            });
          } else {
            processes.push(item);
          }
        }
        setSnapshot({
          elevated: true,
          etw_active: true,
          processes,
          blocked_apps,
          timestamp_ms: Date.now(),
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSnapshot();
    if (paused) return () => clearConfirm();
    const id = window.setInterval(fetchSnapshot, POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(id);
      clearConfirm();
    };
  }, [clearConfirm, fetchSnapshot, paused]);

  const hasTrafficStats = Boolean(
    snapshot && (snapshot.elevated || snapshot.etw_active || demoMode),
  );
  const showAdminBanner = Boolean(snapshot && !snapshot.elevated && !demoMode);

  const totals = useMemo(() => {
    const procs = snapshot?.processes ?? [];
    const blocked = snapshot?.blocked_apps ?? [];
    let totalDown = 0;
    let totalUp = 0;
    let liveDown = 0;
    let liveUp = 0;
    let totalConns = 0;
    for (const p of procs) {
      totalDown += p.total_download_bytes;
      totalUp += p.total_upload_bytes;
      liveDown += p.download_bps;
      liveUp += p.upload_bps;
      totalConns += p.active_connections;
    }
    return {
      totalDown,
      totalUp,
      liveDown,
      liveUp,
      activeCount: procs.length,
      blockedCount: blocked.length,
      totalConns,
      maxDown: procs.reduce((m, p) => Math.max(m, p.total_download_bytes), 0),
      maxUp: procs.reduce((m, p) => Math.max(m, p.total_upload_bytes), 0),
    };
  }, [snapshot]);

  const displayedRows = useMemo(() => {
    const active = snapshot?.processes ?? [];
    const blocked = snapshot?.blocked_apps ?? [];
    const query = search.trim().toLowerCase();

    const matches = (entry: NetworkProcessEntry) => {
      if (!query) return true;
      return (
        entry.display_name.toLowerCase().includes(query) ||
        entry.exe_name.toLowerCase().includes(query) ||
        (entry.exe_path?.toLowerCase().includes(query) ?? false)
      );
    };

    const sortedActive =
      filterMode === 'blocked'
        ? []
        : sortEntries(active.filter(matches), sortKey, hasTrafficStats);
    const filteredBlocked =
      filterMode === 'active'
        ? []
        : [...blocked]
            .filter(matches)
            .sort((a, b) => a.display_name.localeCompare(b.display_name));

    return [...sortedActive, ...filteredBlocked];
  }, [filterMode, hasTrafficStats, search, snapshot, sortKey]);

  const handleKillClick = useCallback(
    async (entry: NetworkProcessEntry) => {
      if (entry.is_protected || actionBusyKey) return;
      if (confirmKillKey !== entry.app_key) {
        clearConfirm();
        setConfirmKillKey(entry.app_key);
        confirmTimerRef.current = window.setTimeout(() => {
          setConfirmKillKey(null);
          confirmTimerRef.current = null;
        }, CONFIRM_TIMEOUT_MS);
        return;
      }

      clearConfirm();
      setActionError(null);
      setActionBusyKey(`kill:${entry.app_key}`);
      try {
        if (isTauriRuntime()) {
          await invoke<NetworkActionResult>('kill_network_process', {
            appKey: entry.app_key,
          });
        } else {
          previewKilledRef.current.add(entry.app_key);
        }
        await fetchSnapshot();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
      } finally {
        setActionBusyKey(null);
      }
    },
    [actionBusyKey, clearConfirm, confirmKillKey, fetchSnapshot],
  );

  const handleDisconnectClick = useCallback(
    async (entry: NetworkProcessEntry) => {
      if (entry.is_protected || actionBusyKey) return;
      if (!snapshot?.elevated && !demoMode) return;

      clearConfirm();
      setActionError(null);
      setActionBusyKey(`block:${entry.app_key}`);
      try {
        if (isTauriRuntime()) {
          await invoke<NetworkActionResult>('disconnect_network_process', {
            appKey: entry.app_key,
          });
        } else {
          previewBlockedRef.current.add(entry.app_key);
        }
        await fetchSnapshot();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
      } finally {
        setActionBusyKey(null);
      }
    },
    [actionBusyKey, clearConfirm, demoMode, fetchSnapshot, snapshot?.elevated],
  );

  const handleUnblockClick = useCallback(
    async (entry: NetworkProcessEntry) => {
      if (actionBusyKey) return;
      setActionError(null);
      setActionBusyKey(`unblock:${entry.app_key}`);
      try {
        if (isTauriRuntime()) {
          await invoke<NetworkActionResult>('unblock_network_process', {
            appKey: entry.app_key,
          });
        } else {
          previewBlockedRef.current.delete(entry.app_key);
        }
        await fetchSnapshot();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
      } finally {
        setActionBusyKey(null);
      }
    },
    [actionBusyKey, fetchSnapshot],
  );

  const handleRelaunchAdmin = useCallback(async () => {
    if (elevating) return;
    setElevating(true);
    setActionError(null);
    try {
      if (isTauriRuntime()) {
        await invoke('relaunch_as_admin');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      setElevating(false);
    }
  }, [elevating]);

  return (
    <div
      data-testid="network-processes-panel"
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pe-1"
    >
      {/* KPI Summary Row */}
      <section className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          label={t.netProcesses.sessionDownload}
          value={hasTrafficStats ? formatBytes(totals.totalDown) : '—'}
          subValue={
            hasTrafficStats
              ? `↓ ${formatNetworkSpeed(totals.liveDown, settings.network_unit)}`
              : t.netProcesses.standardBadge
          }
          glow="blue"
          accentColor={settings.sensor_colors.network}
        />
        <KpiTile
          label={t.netProcesses.sessionUpload}
          value={hasTrafficStats ? formatBytes(totals.totalUp) : '—'}
          subValue={
            hasTrafficStats
              ? `↑ ${formatNetworkSpeed(totals.liveUp, settings.network_unit)}`
              : t.netProcesses.standardBadge
          }
          glow="violet"
          accentColor={settings.sensor_colors.ram}
        />
        <KpiTile
          label={t.netProcesses.activeApps}
          value={String(totals.activeCount)}
          subValue={`${totals.totalConns} ${t.netProcesses.connections}`}
          glow="emerald"
        />
        <KpiTile
          label={t.netProcesses.blockedApps}
          value={String(totals.blockedCount)}
          subValue={
            snapshot?.elevated || demoMode
              ? t.netProcesses.elevatedBadge
              : t.netProcesses.standardBadge
          }
          glow={totals.blockedCount > 0 ? 'amber' : 'cyan'}
        />
      </section>

      {/* Elevation Notice */}
      {showAdminBanner && (
        <div
          data-testid="analytics-net-admin-banner"
          className="ws-card flex shrink-0 flex-wrap items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 px-4 py-2.5"
        >
          <div className="flex items-center gap-2 text-xs text-[var(--ws-amber-text)]">
            <ShieldAlert size={16} className="shrink-0" />
            <span>{t.netProcesses.adminBanner}</span>
          </div>
          <button
            type="button"
            data-testid="analytics-net-relaunch-admin-btn"
            disabled={elevating}
            onClick={handleRelaunchAdmin}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/20 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-400/30 disabled:opacity-60"
          >
            {elevating ? <Loader2 size={12} className="animate-spin" /> : <ShieldAlert size={12} />}
            <span>{t.netProcesses.relaunchAdmin}</span>
          </button>
        </div>
      )}

      {/* Action Error Notice */}
      {actionError && (
        <div
          role="alert"
          data-testid="analytics-net-action-error"
          className="ws-card flex shrink-0 items-center justify-between gap-2 border-rose-500/35 bg-rose-500/15 px-4 py-2 text-xs text-[var(--ws-rose-text)]"
        >
          <span className="truncate">{actionError}</span>
          <button
            type="button"
            aria-label="dismiss"
            onClick={() => setActionError(null)}
            className="shrink-0 cursor-pointer opacity-80 hover:opacity-100"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Main Management Card */}
      <BentoCard
        title={t.netProcesses.title}
        subtitle={t.netProcesses.panelSubtitle}
        icon={<Wifi size={14} />}
        testId="analytics-net-card"
        className="flex min-h-[340px] flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col gap-3"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {onUpdateSettings && (
              <div className="flex items-center gap-2 rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--ws-text-secondary)]">
                <ShieldBan size={12} className="text-amber-400" />
                <span>{t.studio.persistNetworkBlocks}</span>
                <ToggleSwitch
                  ariaLabel={t.studio.persistNetworkBlocks}
                  checked={Boolean(settings.persist_network_blocks)}
                  onChange={(checked) =>
                    onUpdateSettings({ ...settings, persist_network_blocks: checked })
                  }
                />
              </div>
            )}

            <button
              type="button"
              data-testid="analytics-net-pause-btn"
              onClick={() => setPaused((p) => !p)}
              className="studio-control inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-full px-3 text-[11px] font-medium"
            >
              {paused ? <Play size={12} /> : <Pause size={12} />}
              <span>{paused ? t.netProcesses.resumePolling : t.netProcesses.pausePolling}</span>
            </button>

            <button
              type="button"
              data-testid="analytics-net-refresh-btn"
              onClick={() => void fetchSnapshot()}
              className="studio-control inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-full px-3 text-[11px] font-medium"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>{t.netProcesses.refresh}</span>
            </button>
          </div>
        }
      >
        {/* Filter & Sort Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search
              size={13}
              className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-[var(--ws-text-muted)]"
            />
            <input
              type="text"
              data-testid="analytics-net-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.netProcesses.searchPlaceholder}
              className="w-full rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] py-1.5 ps-8 pe-3 text-xs text-[var(--ws-text-primary)] placeholder:text-[var(--ws-text-muted)] focus:border-[var(--ws-border-strong)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedPill
              value={filterMode}
              onChange={setFilterMode}
              options={[
                { value: 'all', label: `${t.netProcesses.filterAll} (${totals.activeCount + totals.blockedCount})` },
                { value: 'active', label: `${t.netProcesses.filterActive} (${totals.activeCount})` },
                { value: 'blocked', label: `${t.netProcesses.filterBlocked} (${totals.blockedCount})` },
              ]}
            />

            <select
              aria-label="Sort network applications"
              data-testid="analytics-net-sort"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as NetSortKey)}
              className="rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ws-text-primary)] focus:border-[var(--ws-border-strong)] focus:outline-none"
            >
              <option value="combined_total">{t.netProcesses.sortCombined}</option>
              <option value="down_total">{t.netProcesses.sortDownTotal}</option>
              <option value="up_total">{t.netProcesses.sortUpTotal}</option>
              <option value="down_live">{t.netProcesses.sortDownLive}</option>
              <option value="up_live">{t.netProcesses.sortUpLive}</option>
              <option value="connections">{t.netProcesses.sortConnections}</option>
            </select>
          </div>
        </div>

        {/* Process Table */}
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--ws-border)]">
          {loading && !snapshot ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--ws-text-muted)]">
              <Loader2 size={14} className="animate-spin" />
              <span>{t.netProcesses.loading}</span>
            </div>
          ) : displayedRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--ws-text-muted)]">
              {filterMode === 'blocked' && !search.trim()
                ? t.netProcesses.noBlockedApps
                : search.trim()
                  ? t.netProcesses.noSearchMatches
                  : t.netProcesses.emptyState}
            </div>
          ) : (
            <table className="w-full min-w-[680px] border-collapse text-start text-xs">
              <thead className="sticky top-0 z-10 border-b border-[var(--ws-border)] bg-[var(--ws-tile)] text-[10.5px] font-semibold uppercase tracking-wide text-[var(--ws-text-muted)]">
                <tr>
                  <th className="px-3.5 py-2.5 text-start">{t.netProcesses.colApp}</th>
                  <th className="px-3 py-2.5 text-start">
                    <span className="inline-flex items-center gap-1">
                      <ArrowDown size={11} />
                      {t.netProcesses.colDownload}
                    </span>
                  </th>
                  <th className="px-3 py-2.5 text-start">
                    <span className="inline-flex items-center gap-1">
                      <ArrowUp size={11} />
                      {t.netProcesses.colUpload}
                    </span>
                  </th>
                  <th className="px-3 py-2.5 text-center">{t.netProcesses.colConnections}</th>
                  <th className="px-3.5 py-2.5 text-end">{t.netProcesses.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ws-border)]">
                {displayedRows.map((entry) => {
                  const downShare =
                    hasTrafficStats && totals.maxDown > 0
                      ? Math.min(100, Math.round((entry.total_download_bytes / totals.maxDown) * 100))
                      : 0;
                  const upShare =
                    hasTrafficStats && totals.maxUp > 0
                      ? Math.min(100, Math.round((entry.total_upload_bytes / totals.maxUp) * 100))
                      : 0;

                  const isConfirming = confirmKillKey === entry.app_key;
                  const isKilling = actionBusyKey === `kill:${entry.app_key}`;
                  const isBlocking = actionBusyKey === `block:${entry.app_key}`;
                  const isUnblocking = actionBusyKey === `unblock:${entry.app_key}`;
                  const disconnectDisabled =
                    entry.is_protected || isBlocking || (!snapshot?.elevated && !demoMode);

                  return (
                    <tr
                      key={entry.app_key}
                      data-testid={
                        entry.is_blocked
                          ? `analytics-net-blocked-${entry.exe_name.toLowerCase()}`
                          : `analytics-net-row-${entry.exe_name.toLowerCase()}`
                      }
                      className={`transition-colors ${
                        entry.is_blocked
                          ? 'bg-amber-500/[0.06] hover:bg-amber-500/[0.11]'
                          : 'hover:bg-[var(--ws-tile)]'
                      }`}
                    >
                      {/* App Info */}
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--ws-text-primary)]">
                            {entry.display_name}
                          </span>
                          {entry.pids.length > 1 && (
                            <span
                              title={t.netProcesses.processesTooltip}
                              className="rounded bg-[var(--ws-control-bg)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--ws-text-muted)]"
                            >
                              ×{entry.pids.length}
                            </span>
                          )}
                          {entry.is_protected && (
                            <span
                              title={t.netProcesses.protectedTooltip}
                              className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-400"
                            >
                              <Shield size={10} />
                            </span>
                          )}
                          {entry.is_blocked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[9.5px] font-semibold text-[var(--ws-amber-text)]">
                              <WifiOff size={9} />
                              {t.netProcesses.blockedSection}
                            </span>
                          )}
                        </div>
                        {entry.exe_path && (
                          <div className="mt-0.5 max-w-[360px] truncate text-[10px] text-[var(--ws-text-muted)]">
                            {entry.exe_path}
                          </div>
                        )}
                      </td>

                      {/* Download */}
                      <td className="px-3 py-2.5">
                        {hasTrafficStats ? (
                          <div className="min-w-[120px] space-y-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                                {formatBytes(entry.total_download_bytes)}
                              </span>
                              <span className="telemetry-value text-[10px] text-[var(--ws-text-muted)]">
                                {formatNetworkSpeed(entry.download_bps, settings.network_unit)}
                              </span>
                            </div>
                            <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--ws-control-bg)]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${downShare}%`,
                                  backgroundColor: settings.sensor_colors.network,
                                }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-[var(--ws-text-muted)]">—</span>
                        )}
                      </td>

                      {/* Upload */}
                      <td className="px-3 py-2.5">
                        {hasTrafficStats ? (
                          <div className="min-w-[120px] space-y-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                                {formatBytes(entry.total_upload_bytes)}
                              </span>
                              <span className="telemetry-value text-[10px] text-[var(--ws-text-muted)]">
                                {formatNetworkSpeed(entry.upload_bps, settings.network_unit)}
                              </span>
                            </div>
                            <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--ws-control-bg)]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${upShare}%`,
                                  backgroundColor: settings.sensor_colors.ram,
                                }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-[var(--ws-text-muted)]">—</span>
                        )}
                      </td>

                      {/* Connections */}
                      <td className="px-3 py-2.5 text-center">
                        <span className="telemetry-value rounded-md bg-[var(--ws-control-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ws-text-secondary)]">
                          {entry.active_connections}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-3.5 py-2.5 text-end">
                        {entry.is_blocked ? (
                          <button
                            type="button"
                            data-testid={`analytics-net-unblock-${entry.exe_name.toLowerCase()}`}
                            disabled={isUnblocking}
                            onClick={() => handleUnblockClick(entry)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-[var(--ws-emerald-text)] transition-colors hover:bg-emerald-500/30 disabled:opacity-60"
                          >
                            {isUnblocking ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Wifi size={11} />
                            )}
                            <span>{t.netProcesses.unblock}</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`analytics-net-disconnect-${entry.exe_name.toLowerCase()}`}
                              disabled={disconnectDisabled}
                              title={
                                entry.is_protected
                                  ? t.netProcesses.protectedTooltip
                                  : !snapshot?.elevated && !demoMode
                                    ? t.netProcesses.adminRequiredTooltip
                                    : t.netProcesses.disconnectTooltip
                              }
                              onClick={() => handleDisconnectClick(entry)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-[var(--ws-amber-text)] transition-colors hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:border-[var(--ws-border)] disabled:bg-[var(--ws-control-bg)] disabled:text-[var(--ws-text-muted)] disabled:opacity-50"
                            >
                              {isBlocking ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <WifiOff size={11} />
                              )}
                              <span>{t.netProcesses.disconnect}</span>
                            </button>

                            <button
                              type="button"
                              data-testid={`analytics-net-kill-${entry.exe_name.toLowerCase()}`}
                              disabled={entry.is_protected || isKilling}
                              title={
                                entry.is_protected
                                  ? t.netProcesses.protectedTooltip
                                  : isConfirming
                                    ? t.netProcesses.confirmKill
                                    : t.netProcesses.kill
                              }
                              onClick={() => handleKillClick(entry)}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:border-[var(--ws-border)] disabled:bg-[var(--ws-control-bg)] disabled:text-[var(--ws-text-muted)] disabled:opacity-50 ${
                                isConfirming
                                  ? 'border-rose-400 bg-rose-500/40 text-white'
                                  : 'border-rose-400/35 bg-rose-500/15 text-[var(--ws-rose-text)] hover:bg-rose-500/25'
                              }`}
                            >
                              {isKilling ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <X size={11} />
                              )}
                              <span>
                                {isConfirming ? t.netProcesses.confirmKill : t.netProcesses.kill}
                              </span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </BentoCard>
    </div>
  );
}
