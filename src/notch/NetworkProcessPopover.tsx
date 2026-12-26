import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Shield,
  ShieldAlert,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  type NetworkActionResult,
  type NetworkPopoverDirection,
  type NetworkPopoverSortMode,
  type NetworkProcessEntry,
  type NetworkProcessSnapshot,
  type NetworkUnit,
  type NotchPosition,
} from '../types';
import { formatBytes, formatCompactSpeed, isTauriRuntime } from '../lib/format';
import { useI18n } from '../i18n';

// ===== TYPES / INTERFACES =====
export interface PopoverHitRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

interface AnchorBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface NetworkProcessPopoverProps {
  open: boolean;
  direction: NetworkPopoverDirection;
  position: NotchPosition;
  anchorRect: AnchorBounds | null;
  viewportSize: { width: number; height: number };
  networkUnit: NetworkUnit;
  demoMode: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onDirectionChange: (dir: NetworkPopoverDirection) => void;
  onHitRectChange: (rect: PopoverHitRect | null) => void;
}

// ===== CONFIGURATION =====
const POLL_INTERVAL_MS = 1000;
const CONFIRM_TIMEOUT_MS = 3000;
const POPOVER_GAP_PX = 8;
const EDGE_PADDING_PX = 6;

// ===== HELPERS =====
export function createPreviewProcesses(tick: number): NetworkProcessEntry[] {
  const wave = 0.85 + (tick % 4) * 0.1;
  return [
    {
      app_key: 'c:\\program files\\google\\chrome\\application\\chrome.exe',
      display_name: 'Chrome',
      exe_name: 'chrome.exe',
      exe_path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      pids: [4120, 4288, 5104],
      download_bps: 2_150_000 * wave,
      upload_bps: 140_000 * wave,
      total_download_bytes: 460_000_000 + tick * 2_000_000,
      total_upload_bytes: 44_000_000 + tick * 140_000,
      active_connections: 24,
      is_protected: false,
      is_blocked: false,
    },
    {
      app_key: 'c:\\program files (x86)\\steam\\steam.exe',
      display_name: 'Steam',
      exe_name: 'steam.exe',
      exe_path: 'C:\\Program Files (x86)\\Steam\\steam.exe',
      pids: [8840],
      download_bps: 4_800_000 * wave,
      upload_bps: 58_000 * wave,
      total_download_bytes: 1_120_000_000 + tick * 4_500_000,
      total_upload_bytes: 16_000_000 + tick * 55_000,
      active_connections: 9,
      is_protected: false,
      is_blocked: false,
    },
    {
      app_key: 'c:\\users\\demo\\appdata\\local\\discord\\discord.exe',
      display_name: 'Discord',
      exe_name: 'discord.exe',
      exe_path: 'C:\\Users\\Demo\\AppData\\Local\\Discord\\Discord.exe',
      pids: [7200, 7480],
      download_bps: 380_000 * wave,
      upload_bps: 920_000 * wave,
      total_download_bytes: 120_000_000 + tick * 380_000,
      total_upload_bytes: 210_000_000 + tick * 900_000,
      active_connections: 12,
      is_protected: false,
      is_blocked: false,
    },
    {
      app_key: 'c:\\windows\\system32\\svchost.exe',
      display_name: 'Svchost',
      exe_name: 'svchost.exe',
      exe_path: 'C:\\Windows\\System32\\svchost.exe',
      pids: [1104, 1280],
      download_bps: 15_000,
      upload_bps: 5_000,
      total_download_bytes: 19_000_000,
      total_upload_bytes: 4_500_000,
      active_connections: 5,
      is_protected: true,
      is_blocked: false,
    },
  ];
}

export function sortNetworkProcesses(
  entries: NetworkProcessEntry[],
  direction: NetworkPopoverDirection,
  sortMode: NetworkPopoverSortMode,
  hasTrafficStats: boolean,
): NetworkProcessEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (!hasTrafficStats) {
      if (b.active_connections !== a.active_connections) {
        return b.active_connections - a.active_connections;
      }
      return a.display_name.localeCompare(b.display_name);
    }

    const primaryVal = (e: NetworkProcessEntry) => {
      if (sortMode === 'total') {
        return direction === 'download' ? e.total_download_bytes : e.total_upload_bytes;
      }
      return direction === 'download' ? e.download_bps : e.upload_bps;
    };

    const secondaryVal = (e: NetworkProcessEntry) => {
      if (sortMode === 'total') {
        return direction === 'download' ? e.download_bps : e.upload_bps;
      }
      return direction === 'download' ? e.total_download_bytes : e.total_upload_bytes;
    };

    const diff = primaryVal(b) - primaryVal(a);
    if (diff !== 0) return diff;
    const secDiff = secondaryVal(b) - secondaryVal(a);
    if (secDiff !== 0) return secDiff;
    if (b.active_connections !== a.active_connections) {
      return b.active_connections - a.active_connections;
    }
    return a.display_name.localeCompare(b.display_name);
  });
  return copy;
}

function computePopoverStyle(
  position: NotchPosition,
  anchor: AnchorBounds | null,
  viewport: { width: number; height: number },
): React.CSSProperties {
  const isSide = position === 'right_edge' || position === 'left_edge';
  const maxWidth = isSide
    ? Math.max(220, Math.min(296, viewport.width - (anchor?.width ?? 72) - POPOVER_GAP_PX - EDGE_PADDING_PX * 2))
    : Math.max(240, Math.min(312, viewport.width - EDGE_PADDING_PX * 2));

  if (!anchor) {
    return {
      position: 'absolute',
      top: EDGE_PADDING_PX,
      left: EDGE_PADDING_PX,
      width: maxWidth,
      maxHeight: Math.max(200, Math.min(360, viewport.height - EDGE_PADDING_PX * 2)),
    };
  }

  const maxHeight = Math.max(180, Math.min(360, viewport.height - EDGE_PADDING_PX * 2));
  const anchorCenterY = anchor.top + anchor.height / 2;
  const anchorCenterX = anchor.left + anchor.width / 2;

  if (position === 'right_edge') {
    const rightPx = Math.max(EDGE_PADDING_PX, viewport.width - anchor.left + POPOVER_GAP_PX);
    const estTop = Math.max(
      EDGE_PADDING_PX,
      Math.min(anchorCenterY - 120, viewport.height - maxHeight - EDGE_PADDING_PX),
    );
    return {
      position: 'absolute',
      right: rightPx,
      top: estTop,
      width: maxWidth,
      maxHeight,
    };
  }

  if (position === 'left_edge') {
    const leftPx = Math.max(EDGE_PADDING_PX, anchor.right + POPOVER_GAP_PX);
    const estTop = Math.max(
      EDGE_PADDING_PX,
      Math.min(anchorCenterY - 120, viewport.height - maxHeight - EDGE_PADDING_PX),
    );
    return {
      position: 'absolute',
      left: leftPx,
      top: estTop,
      width: maxWidth,
      maxHeight,
    };
  }

  const clampedLeft = Math.max(
    EDGE_PADDING_PX,
    Math.min(anchorCenterX - maxWidth / 2, viewport.width - maxWidth - EDGE_PADDING_PX),
  );

  if (position.startsWith('top_')) {
    const topPx = Math.max(EDGE_PADDING_PX, anchor.bottom + POPOVER_GAP_PX);
    return {
      position: 'absolute',
      left: clampedLeft,
      top: topPx,
      width: maxWidth,
      maxHeight: Math.max(160, Math.min(340, viewport.height - topPx - EDGE_PADDING_PX)),
    };
  }

  if (position.startsWith('bottom_')) {
    const bottomPx = Math.max(EDGE_PADDING_PX, viewport.height - anchor.top + POPOVER_GAP_PX);
    return {
      position: 'absolute',
      left: clampedLeft,
      bottom: bottomPx,
      width: maxWidth,
      maxHeight: Math.max(160, Math.min(340, viewport.height - bottomPx - EDGE_PADDING_PX)),
    };
  }

  // custom_floating: place below if more room below, otherwise above.
  const spaceBelow = viewport.height - anchor.bottom - POPOVER_GAP_PX - EDGE_PADDING_PX;
  const spaceAbove = anchor.top - POPOVER_GAP_PX - EDGE_PADDING_PX;
  if (spaceBelow >= spaceAbove) {
    return {
      position: 'absolute',
      left: clampedLeft,
      top: anchor.bottom + POPOVER_GAP_PX,
      width: maxWidth,
      maxHeight: Math.max(160, Math.min(340, spaceBelow)),
    };
  }
  return {
    position: 'absolute',
    left: clampedLeft,
    bottom: viewport.height - anchor.top + POPOVER_GAP_PX,
    width: maxWidth,
    maxHeight: Math.max(160, Math.min(340, spaceAbove)),
  };
}

// ===== COMPONENT =====
export function NetworkProcessPopover({
  open,
  direction,
  position,
  anchorRect,
  viewportSize,
  networkUnit,
  demoMode,
  onMouseEnter,
  onMouseLeave,
  onDirectionChange,
  onHitRectChange,
}: NetworkProcessPopoverProps) {
  const { t, dir } = useI18n();
  const [sortMode, setSortMode] = useState<NetworkPopoverSortMode>('total');
  const [snapshot, setSnapshot] = useState<NetworkProcessSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [confirmKillKey, setConfirmKillKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [elevating, setElevating] = useState(false);

  const popoverRef = useRef<HTMLDivElement | null>(null);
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
    if (!open) {
      clearConfirm();
      setActionError(null);
      return;
    }
    setLoading(true);
    fetchSnapshot();
    const id = window.setInterval(fetchSnapshot, POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(id);
      clearConfirm();
    };
  }, [clearConfirm, fetchSnapshot, open]);

  const reportHitRect = useCallback(() => {
    if (!open) {
      onHitRectChange(null);
      return;
    }
    const el = popoverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    onHitRectChange({
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      dpr: window.devicePixelRatio || 1,
    });
  }, [onHitRectChange, open]);

  useLayoutEffect(() => {
    reportHitRect();
  }, [open, anchorRect, viewportSize, snapshot, direction, sortMode, reportHitRect]);

  useEffect(() => {
    if (!open) {
      onHitRectChange(null);
      return;
    }
    const el = popoverRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => reportHitRect());
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [onHitRectChange, open, reportHitRect]);

  useEffect(() => () => onHitRectChange(null), [onHitRectChange]);

  const hasTrafficStats = Boolean(snapshot && (snapshot.elevated || snapshot.etw_active || demoMode));

  const sortedProcesses = useMemo(() => {
    if (!snapshot) return [];
    return sortNetworkProcesses(snapshot.processes, direction, sortMode, hasTrafficStats);
  }, [direction, hasTrafficStats, snapshot, sortMode]);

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

  if (!open) return null;

  const popoverStyle = computePopoverStyle(position, anchorRect, viewportSize);
  const blockedApps = snapshot?.blocked_apps ?? [];
  const showAdminBanner = Boolean(snapshot && !snapshot.elevated && !demoMode);

  return (
    <div
      ref={popoverRef}
      data-testid="network-process-popover"
      data-direction={direction}
      data-sort-mode={sortMode}
      dir={dir}
      style={popoverStyle}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="z-50 flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-notch)]/95 text-[var(--text-primary)] shadow-[0_18px_40px_rgba(0,0,0,0.65)] backdrop-blur-xl"
    >
      {/* Header: Direction & Sort Controls */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-2.5 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="net-dir-download"
            aria-pressed={direction === 'download'}
            onClick={() => onDirectionChange('download')}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
              direction === 'download'
                ? 'border-amber-400/50 bg-amber-400/20 text-amber-300'
                : 'border-white/[0.08] bg-white/[0.03] text-[var(--text-muted)] hover:bg-white/[0.08]'
            }`}
          >
            <ArrowDown size={10} />
            <span>{t.netProcesses.download}</span>
          </button>
          <button
            type="button"
            data-testid="net-dir-upload"
            aria-pressed={direction === 'upload'}
            onClick={() => onDirectionChange('upload')}
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
              direction === 'upload'
                ? 'border-amber-400/50 bg-amber-400/20 text-amber-300'
                : 'border-white/[0.08] bg-white/[0.03] text-[var(--text-muted)] hover:bg-white/[0.08]'
            }`}
          >
            <ArrowUp size={10} />
            <span>{t.netProcesses.upload}</span>
          </button>
          {demoMode && (
            <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[8px] font-bold tracking-wider text-amber-300">
              {t.netProcesses.demoBadge}
            </span>
          )}
        </div>

        {hasTrafficStats && (
          <div className="flex items-center gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.04] p-0.5">
            <button
              type="button"
              data-testid="net-sort-total"
              aria-pressed={sortMode === 'total'}
              onClick={() => setSortMode('total')}
              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                sortMode === 'total'
                  ? 'bg-white/[0.16] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.netProcesses.sortTotal}
            </button>
            <button
              type="button"
              data-testid="net-sort-live"
              aria-pressed={sortMode === 'live'}
              onClick={() => setSortMode('live')}
              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                sortMode === 'live'
                  ? 'bg-white/[0.16] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.netProcesses.sortLive}
            </button>
          </div>
        )}
      </div>

      {/* Elevation Notice */}
      {showAdminBanner && (
        <div
          data-testid="net-admin-banner"
          className="flex items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5"
        >
          <div className="flex items-center gap-1.5 text-[10px] leading-tight text-amber-200">
            <ShieldAlert size={13} className="shrink-0 text-amber-400" />
            <span>{t.netProcesses.adminBanner}</span>
          </div>
          <button
            type="button"
            data-testid="net-relaunch-admin-btn"
            disabled={elevating}
            onClick={handleRelaunchAdmin}
            className="shrink-0 rounded-md border border-amber-400/50 bg-amber-400/20 px-2 py-0.5 text-[9px] font-semibold text-amber-100 transition-colors hover:bg-amber-400/30 disabled:opacity-60"
          >
            {elevating ? '…' : t.netProcesses.relaunchAdmin}
          </button>
        </div>
      )}

      {/* Action Error Notice */}
      {actionError && (
        <div
          role="alert"
          data-testid="net-action-error"
          className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[10px] text-rose-200"
        >
          <span className="truncate">{actionError}</span>
          <button
            type="button"
            aria-label="dismiss"
            onClick={() => setActionError(null)}
            className="shrink-0 text-rose-200/80 hover:text-rose-100"
          >
            <X size={11} />
          </button>
        </div>
      )}

      {/* Process List */}
      <div className="flex-1 overflow-y-auto px-1.5 py-1.5">
        {loading && !snapshot ? (
          <div className="flex items-center justify-center gap-1.5 py-5 text-[11px] text-[var(--text-muted)]">
            <Loader2 size={12} className="animate-spin" />
            <span>{t.netProcesses.loading}</span>
          </div>
        ) : sortedProcesses.length === 0 ? (
          <div className="py-5 text-center text-[11px] text-[var(--text-muted)]">
            {t.netProcesses.emptyState}
          </div>
        ) : (
          <ul className="space-y-1">
            {sortedProcesses.map((entry) => {
              const totalBytes =
                direction === 'download' ? entry.total_download_bytes : entry.total_upload_bytes;
              const liveBps = direction === 'download' ? entry.download_bps : entry.upload_bps;
              const primaryText = hasTrafficStats
                ? sortMode === 'total'
                  ? formatBytes(totalBytes)
                  : formatCompactSpeed(liveBps, networkUnit)
                : `${entry.active_connections} ${t.netProcesses.connections}`;
              const secondaryText = hasTrafficStats
                ? sortMode === 'total'
                  ? formatCompactSpeed(liveBps, networkUnit)
                  : formatBytes(totalBytes)
                : null;

              const isConfirming = confirmKillKey === entry.app_key;
              const isKilling = actionBusyKey === `kill:${entry.app_key}`;
              const isBlocking = actionBusyKey === `block:${entry.app_key}`;
              const disconnectDisabled =
                entry.is_protected || isBlocking || (!snapshot?.elevated && !demoMode);
              const disconnectTitle = entry.is_protected
                ? t.netProcesses.protectedTooltip
                : !snapshot?.elevated && !demoMode
                  ? t.netProcesses.adminRequiredTooltip
                  : t.netProcesses.disconnectTooltip;
              const killTitle = entry.is_protected
                ? t.netProcesses.protectedTooltip
                : isConfirming
                  ? t.netProcesses.confirmKill
                  : t.netProcesses.kill;

              return (
                <li
                  key={entry.app_key}
                  data-testid={`net-proc-row-${entry.exe_name.toLowerCase()}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.04] bg-white/[0.03] px-2 py-1.5 transition-colors hover:bg-white/[0.06]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      {entry.is_protected && (
                        <span title={t.netProcesses.protectedTooltip} className="inline-flex">
                          <Shield size={10} className="shrink-0 text-sky-400" />
                        </span>
                      )}
                      <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                        {entry.display_name}
                      </span>
                      {entry.pids.length > 1 && (
                        <span
                          title={t.netProcesses.processesTooltip}
                          className="shrink-0 rounded bg-white/[0.08] px-1 text-[8px] font-semibold text-[var(--text-muted)]"
                        >
                          ×{entry.pids.length}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="text-right leading-tight">
                      <div className="telemetry-value text-[10px] font-semibold text-[var(--text-primary)]">
                        {primaryText}
                      </div>
                      {secondaryText && (
                        <div className="telemetry-value text-[9px] text-[var(--text-muted)]">
                          {secondaryText}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`net-disconnect-${entry.exe_name.toLowerCase()}`}
                        disabled={disconnectDisabled}
                        title={disconnectTitle}
                        aria-label={`${t.netProcesses.disconnect} ${entry.display_name}`}
                        onClick={() => handleDisconnectClick(entry)}
                        className="inline-flex h-5 w-5 items-center justify-center rounded border border-amber-400/25 bg-amber-400/10 text-amber-300 transition-colors hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:border-white/[0.06] disabled:bg-white/[0.02] disabled:text-[var(--text-muted)]/40"
                      >
                        {isBlocking ? (
                          <Loader2 size={10} className="animate-spin" />
                        ) : (
                          <WifiOff size={10} />
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid={`net-kill-${entry.exe_name.toLowerCase()}`}
                        disabled={entry.is_protected || isKilling}
                        title={killTitle}
                        aria-label={`${killTitle} ${entry.display_name}`}
                        onClick={() => handleKillClick(entry)}
                        className={`inline-flex h-5 items-center justify-center rounded border px-1 text-[9px] font-semibold transition-colors disabled:cursor-not-allowed disabled:border-white/[0.06] disabled:bg-white/[0.02] disabled:text-[var(--text-muted)]/40 ${
                          isConfirming
                            ? 'border-rose-400 bg-rose-500/40 text-white'
                            : 'border-rose-400/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25'
                        }`}
                      >
                        {isKilling ? (
                          <Loader2 size={10} className="animate-spin" />
                        ) : isConfirming ? (
                          t.netProcesses.confirmKill
                        ) : (
                          <X size={10} />
                        )}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Blocked Apps Section */}
        {blockedApps.length > 0 && (
          <div
            data-testid="net-blocked-section"
            className="mt-2 border-t border-amber-500/25 pt-2"
          >
            <div className="mb-1 flex items-center gap-1 px-1 text-[9px] font-semibold uppercase tracking-wider text-amber-300">
              <WifiOff size={10} />
              <span>
                {t.netProcesses.blockedSection} ({blockedApps.length})
              </span>
            </div>
            <ul className="space-y-1">
              {blockedApps.map((entry) => {
                const isUnblocking = actionBusyKey === `unblock:${entry.app_key}`;
                return (
                  <li
                    key={entry.app_key}
                    data-testid={`net-blocked-row-${entry.exe_name.toLowerCase()}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-2 py-1"
                  >
                    <span className="truncate text-[11px] font-medium text-amber-100">
                      {entry.display_name}
                    </span>
                    <button
                      type="button"
                      data-testid={`net-unblock-${entry.exe_name.toLowerCase()}`}
                      disabled={isUnblocking}
                      onClick={() => handleUnblockClick(entry)}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/35 disabled:opacity-60"
                    >
                      {isUnblocking ? (
                        <Loader2 size={9} className="animate-spin" />
                      ) : (
                        <Wifi size={9} />
                      )}
                      <span>{t.netProcesses.unblock}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
