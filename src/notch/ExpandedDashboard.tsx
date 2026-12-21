import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BatteryCharging,
  Cpu,
  HardDrive,
  MemoryStick,
  Monitor,
  Pin,
  PinOff,
  Settings,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import type { AlertEvent, AppSettings, HardwareSnapshot, RamCleanUiState } from '../types';
import {
  availabilityLabel,
  formatBatteryRate,
  formatBytes,
  formatClock,
  formatNetworkSpeed,
  formatPercent,
  formatTemperature,
  formatUptime,
} from '../lib/format';
import { useI18n } from '../i18n';

interface ExpandedDashboardProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  error: string | null;
  activeAlert?: AlertEvent | null;
  ramCleanState?: RamCleanUiState;
  onCleanRam?: () => void;
  onDismissAlert?: () => void;
  onToggleKeepOpen: () => void;
  onOpenStudio: () => void;
  onOpenAnalytics?: () => void;
  onCollapse: () => void;
  onRetry: () => void;
  onEnableDemo: () => void;
}

function MiniSparkline({
  values,
  color,
  max = 100,
}: {
  values: (number | null)[];
  color: string;
  max?: number;
}) {
  const valid = values.map((v) => (v === null || !Number.isFinite(v) ? 0 : Math.max(0, v)));
  if (valid.length < 2) {
    return <div className="h-7 w-full rounded bg-white/[0.03]" />;
  }
  const peak = Math.max(max, ...valid, 1);
  const w = 180;
  const h = 28;
  const points = valid
    .map((v, i) => {
      const x = (i / (valid.length - 1)) * w;
      const y = h - (v / peak) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const area = `0,${h} ${points} ${w},${h}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={area} fill={color} fillOpacity={0.14} />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ExpandedDashboard({
  settings,
  snapshot,
  error,
  activeAlert,
  ramCleanState,
  onCleanRam,
  onDismissAlert,
  onToggleKeepOpen,
  onOpenStudio,
  onOpenAnalytics,
  onCollapse,
  onRetry,
  onEnableDemo,
}: ExpandedDashboardProps) {
  const { t } = useI18n();

  const header = (
    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: settings.sensor_colors.gpu }} />
        <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
          {t.appName}
        </span>
        {snapshot?.demo_mode && (
          <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
            {t.demoBadge}
          </span>
        )}
      </div>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onToggleKeepOpen}
          className="notch-btn"
          title={settings.keep_expanded ? t.unpin : t.keepOpen}
          aria-label={settings.keep_expanded ? t.unpin : t.keepOpen}
        >
          {settings.keep_expanded ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
        {onOpenAnalytics && (
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="notch-btn"
            title={t.studio.openAnalytics}
            aria-label={t.studio.openAnalytics}
          >
            <BarChart3 size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenStudio}
          className="notch-btn"
          title={t.openStudio}
          aria-label={t.openStudio}
        >
          <Settings size={14} />
        </button>
        <button
          type="button"
          onClick={onCollapse}
          className="notch-btn"
          aria-label="Collapse"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );

  // Error state
  if (error) {
    return (
      <div className="w-[340px]" data-testid="expanded-error">
        {header}
        <div className="flex flex-col items-center gap-3 p-5 text-center">
          <AlertTriangle size={22} className="text-rose-400" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-primary)]">{t.errorTitle}</p>
            <p className="text-[11px] text-[var(--text-secondary)]">{error}</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onRetry} className="studio-control px-3 text-xs">
              {t.retry}
            </button>
            <button
              type="button"
              onClick={onEnableDemo}
              className="studio-control px-3 text-xs text-amber-300"
            >
              {t.enableDemo}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Loading state (stable skeleton without layout shift)
  if (!snapshot) {
    return (
      <div className="w-[340px]" data-testid="expanded-loading">
        {header}
        <div className="space-y-2.5 p-3">
          <p className="text-[11px] text-[var(--text-muted)]">{t.loading}</p>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-shimmer h-14 rounded-[var(--radius-inner)] bg-white/[0.06]" />
          ))}
        </div>
      </div>
    );
  }

  const gpu = snapshot.gpus[settings.selected_gpu_index] ?? snapshot.gpus[0];
  const net =
    snapshot.network_interfaces.find(
      (n) => n.name === settings.selected_network_interface,
    ) ?? snapshot.network_interfaces[0];
  const drive =
    snapshot.drives.find((d) => d.mount_point === settings.selected_drive_mount) ??
    snapshot.drives[0];

  const missingThermals =
    snapshot.cpu.temperature_c.value === null && !snapshot.demo_mode && !snapshot.lhm_connected;

  return (
    <div className="w-[340px]" data-testid="expanded-dashboard">
      {header}

      <div className="max-h-[540px] space-y-2 overflow-y-auto p-2.5">
        {activeAlert && (
          <div
            role="alert"
            data-testid="notch-alert-banner"
            className={`flex items-start justify-between gap-2 rounded-[var(--radius-inner)] border px-2.5 py-2 text-[11px] ${
              activeAlert.severity === 'critical'
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-100'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-100'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle size={12} />
                <span className="truncate">{activeAlert.title}</span>
              </div>
              <p className="telemetry-value text-[10px] opacity-90">{activeAlert.message}</p>
            </div>
            {onDismissAlert && (
              <button
                type="button"
                onClick={onDismissAlert}
                aria-label={t.alerts.dismiss}
                className="notch-btn shrink-0"
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}
        {/* CPU Section */}
        <section className="rounded-[var(--radius-inner)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Cpu size={13} style={{ color: settings.sensor_colors.cpu }} />
              <span className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                {t.cpu}
              </span>
              <span className="truncate text-[10px] text-[var(--text-muted)]">{snapshot.cpu.model}</span>
            </div>
            <span
              className="telemetry-value text-xs font-bold"
              style={{ color: settings.sensor_colors.cpu }}
            >
              {formatPercent(snapshot.cpu.total_usage.value)}
            </span>
          </div>

          <div className="mt-1.5 flex items-center gap-3 text-[10px] text-[var(--text-secondary)]">
            <span
              className="telemetry-value"
              title={availabilityLabel(snapshot.cpu.temperature_c.availability)}
            >
              {formatTemperature(snapshot.cpu.temperature_c.value, settings.temp_unit)}
            </span>
            <span className="telemetry-value">{formatClock(snapshot.cpu.clock_mhz.value)}</span>
            <span className="telemetry-value">
              {snapshot.cpu.power_watts.value !== null
                ? `${snapshot.cpu.power_watts.value.toFixed(1)} W`
                : 'N/A'}
            </span>
          </div>

          {snapshot.cpu.per_core_usage.length > 0 && (
            <div className="mt-2 grid grid-cols-8 gap-1" aria-label="Per-core CPU activity">
              {snapshot.cpu.per_core_usage.slice(0, 16).map((usage, i) => (
                <div
                  key={i}
                  className="flex h-6 items-end overflow-hidden rounded-[3px] bg-white/[0.06]"
                  title={`Core ${i}: ${Math.round(usage)}%`}
                >
                  <div
                    className="w-full rounded-[3px]"
                    style={{
                      height: `${Math.max(8, Math.min(100, usage))}%`,
                      backgroundColor: settings.sensor_colors.cpu,
                      opacity: 0.55 + (usage / 100) * 0.45,
                      transitionProperty: 'height, opacity',
                      transitionDuration: '240ms',
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* RAM Section */}
        <section className="rounded-[var(--radius-inner)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <MemoryStick size={13} style={{ color: settings.sensor_colors.ram }} />
              <span className="text-[11px] font-semibold">{t.ram}</span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] uppercase text-[var(--text-muted)]">
                {snapshot.ram.pressure}
              </span>
              {ramCleanState?.lastResult && (
                <span
                  data-testid="expanded-ram-clean-badge"
                  className="telemetry-value rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300"
                >
                  {ramCleanState.lastResult.freed_bytes >= 1024 * 1024
                    ? `-${formatBytes(ramCleanState.lastResult.freed_bytes)}`
                    : t.ramClean.optimized}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {onCleanRam && (
                <button
                  type="button"
                  data-testid="expanded-ram-clean-btn"
                  disabled={Boolean(ramCleanState?.cleaning || ramCleanState?.cooldownActive)}
                  onClick={onCleanRam}
                  title={
                    ramCleanState?.cleaning
                      ? t.ramClean.cleaning
                      : ramCleanState?.cooldownActive
                        ? t.ramClean.cooldown
                        : t.ramClean.tooltip
                  }
                  aria-label={t.ramClean.action}
                  className="flex items-center gap-1 rounded-[6px] border border-white/[0.08] bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-white/[0.1] hover:text-[var(--text-primary)] disabled:cursor-wait disabled:opacity-60"
                >
                  <Sparkles
                    size={10}
                    className={ramCleanState?.cleaning ? 'animate-spin text-emerald-400' : undefined}
                    style={!ramCleanState?.cleaning ? { color: settings.sensor_colors.ram } : undefined}
                  />
                  <span>{ramCleanState?.cleaning ? t.ramClean.cleaningShort : t.ramClean.action}</span>
                </button>
              )}
              <span
                className="telemetry-value text-xs font-bold"
                style={{ color: settings.sensor_colors.ram }}
              >
                {formatPercent(snapshot.ram.utilization.value)}
              </span>
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
            <span className="telemetry-value">
              {formatBytes(snapshot.ram.used_bytes)} / {formatBytes(snapshot.ram.total_bytes)}
            </span>
            <span className="telemetry-value">
              {t.available}: {formatBytes(snapshot.ram.available_bytes)}
            </span>
          </div>
          <div className="mt-1.5">
            <MiniSparkline
              values={snapshot.recent_history.map((p) => p.ram_pct)}
              color={settings.sensor_colors.ram}
            />
          </div>
        </section>

        {/* GPU Section */}
        <section className="rounded-[var(--radius-inner)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Monitor size={13} style={{ color: settings.sensor_colors.gpu }} />
              <span className="truncate text-[11px] font-semibold">{t.gpu}</span>
              <span className="truncate text-[10px] text-[var(--text-muted)]">
                {gpu?.name ?? t.na}
              </span>
            </div>
            <span
              className="telemetry-value text-xs font-bold"
              style={{ color: settings.sensor_colors.gpu }}
            >
              {formatPercent(gpu?.utilization.value)}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-4 gap-2 text-[10px] text-[var(--text-secondary)]">
            <div>
              <div className="text-[9px] text-[var(--text-muted)]">Temp</div>
              <div className="telemetry-value">
                {formatTemperature(gpu?.temperature_c.value, settings.temp_unit)}
              </div>
            </div>
            <div>
              <div className="text-[9px] text-[var(--text-muted)]">{t.vram}</div>
              <div className="telemetry-value">
                {gpu?.vram_used_bytes.value != null
                  ? `${formatBytes(gpu.vram_used_bytes.value)}`
                  : formatBytes(gpu?.vram_total_bytes.value)}
              </div>
            </div>
            <div>
              <div className="text-[9px] text-[var(--text-muted)]">{t.power}</div>
              <div className="telemetry-value">
                {gpu?.power_watts.value != null ? `${gpu.power_watts.value.toFixed(0)} W` : t.na}
              </div>
            </div>
            <div>
              <div className="text-[9px] text-[var(--text-muted)]">{t.fps}</div>
              <div className="telemetry-value">
                {snapshot.system.fps?.value != null ? `${Math.round(snapshot.system.fps.value)}` : t.na}
              </div>
            </div>
          </div>
        </section>

        {/* Network Section */}
        <section className="rounded-[var(--radius-inner)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Wifi size={13} style={{ color: settings.sensor_colors.network }} />
              <span className="truncate text-[11px] font-semibold">{t.network}</span>
              <span className="truncate text-[10px] text-[var(--text-muted)]">
                {net?.name ?? t.na}
              </span>
              {snapshot.system.ping_ms?.value != null && (
                <span className="telemetry-value shrink-0 rounded bg-white/[0.06] px-1 py-0.5 text-[9px] text-[var(--text-secondary)]">
                  {Math.round(snapshot.system.ping_ms.value)}ms
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px]">
              <span
                className="telemetry-value flex items-center gap-0.5 font-semibold"
                style={{ color: settings.sensor_colors.network }}
              >
                <ArrowDown size={10} />
                {formatNetworkSpeed(net?.download_bps.value, settings.network_unit)}
              </span>
              <span className="telemetry-value flex items-center gap-0.5 text-[var(--text-secondary)]">
                <ArrowUp size={10} />
                {formatNetworkSpeed(net?.upload_bps.value, settings.network_unit)}
              </span>
            </div>
          </div>
          <div className="mt-1.5">
            <MiniSparkline
              values={snapshot.recent_history.map((p) => p.net_down_bps)}
              color={settings.sensor_colors.network}
              max={1024 * 1024}
            />
          </div>
        </section>

        {/* Storage & System footer row */}
        <div className="grid grid-cols-2 gap-2">
          <section className="rounded-[var(--radius-inner)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[10px] font-semibold">
                <HardDrive size={11} style={{ color: settings.sensor_colors.disk }} />
                {drive?.mount_point ?? t.storage}
              </span>
              <span className="telemetry-value text-[10px] font-bold" style={{ color: settings.sensor_colors.disk }}>
                {formatPercent(drive?.usage_pct.value)}
              </span>
            </div>
            <div className="telemetry-value mt-1 text-[10px] text-[var(--text-secondary)]">
              {t.free}: {formatBytes(drive?.free_bytes)}
            </div>
            <div className="telemetry-value mt-0.5 text-[9px] text-[var(--text-muted)]">
              R {formatNetworkSpeed(drive?.read_bps.value, 'bytes_per_sec')} · W{' '}
              {formatNetworkSpeed(drive?.write_bps.value, 'bytes_per_sec')}
            </div>
          </section>

          <section className="rounded-[var(--radius-inner)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[10px] font-semibold">
                <BatteryCharging size={11} className="text-emerald-400" />
                {t.battery}
              </span>
              <span className="telemetry-value text-[10px] font-bold text-emerald-400">
                {formatPercent(snapshot.system.battery_pct.value)}
              </span>
            </div>
            <div className="telemetry-value mt-1 text-[10px] text-[var(--text-secondary)]">
              {snapshot.system.battery_time_remaining_secs?.value != null
                ? `${t.remaining}: ${formatUptime(snapshot.system.battery_time_remaining_secs.value)}`
                : `${t.uptime}: ${formatUptime(snapshot.system.uptime_seconds)}`}
            </div>
            <div className="telemetry-value mt-0.5 truncate text-[9px] text-[var(--text-muted)]">
              {snapshot.system.battery_rate_watts?.value != null
                ? `${formatBatteryRate(snapshot.system.battery_rate_watts.value)}${
                    snapshot.system.battery_remaining_wh?.value != null &&
                    snapshot.system.battery_max_wh?.value != null
                      ? ` · ${snapshot.system.battery_remaining_wh.value.toFixed(1)}/${snapshot.system.battery_max_wh.value.toFixed(0)} Wh`
                      : ''
                  }`
                : snapshot.system.fan_speed_rpm?.value != null
                  ? `${Math.round(snapshot.system.fan_speed_rpm.value)} RPM`
                  : snapshot.system.power_mode}
            </div>
          </section>
        </div>

        {/* Permission / optional LHM hint */}
        {missingThermals && (
          <div className="rounded-[var(--radius-inner)] border border-sky-500/20 bg-sky-500/[0.06] px-2.5 py-2 text-[10px] text-sky-200/90">
            {t.permissionHint}
          </div>
        )}
      </div>
    </div>
  );
}
