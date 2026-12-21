import { memo, useMemo, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Cpu,
  HardDrive,
  Info,
  MemoryStick,
  MonitorUp,
  Network,
  Search,
  Server,
} from 'lucide-react';
import type {
  AppSettings,
  HardwareSnapshot,
  SensorAvailability,
  SensorSource,
} from '../../types';
import {
  formatBatteryRate,
  formatBytes,
  formatClock,
  formatNetworkSpeed,
  formatPercent,
  formatPowerWatts,
  formatTemperature,
  formatUptime,
} from '../../lib/format';
import { useI18n } from '../../i18n';
import { BentoCard, HatchedProgressBar } from '../ui/WorkspacePrimitives';

// ===== HELPERS =====
function coreColor(pct: number, fallback: string): string {
  if (pct >= 85) return 'var(--ws-rose-text)';
  if (pct >= 65) return 'var(--ws-amber-text)';
  return fallback;
}

function availabilityBadgeClass(avail: SensorAvailability): string {
  if (avail === 'available') {
    return 'bg-[var(--ws-accent-soft)] text-[var(--ws-emerald-text)]';
  }
  if (avail === 'temporarily_failed' || avail === 'permission_denied') {
    return 'bg-amber-500/15 text-[var(--ws-amber-text)]';
  }
  return 'bg-[var(--ws-control-bg)] text-[var(--ws-text-muted)]';
}

function sourceShortLabel(source: SensorSource | string): string {
  switch (source) {
    case 'libre_hardware_monitor':
      return 'LHM';
    case 'win32_api':
      return 'Win32';
    case 'sysinfo':
      return 'sysinfo';
    case 'dxgi':
      return 'DXGI';
    case 'nvml':
      return 'NVML';
    case 'pdh':
      return 'PDH';
    case 'wmi':
      return 'WMI';
    case 'demo':
      return 'Demo';
    default:
      return source;
  }
}

// ===== 1. CPU CORES & CLOCKS WIDGET =====
export const CpuCoresWidget = memo(function CpuCoresWidget({
  snapshot,
  settings,
}: {
  snapshot: HardwareSnapshot | null;
  settings: AppSettings;
}) {
  const { t } = useI18n();
  const cpu = snapshot?.cpu;
  const cores = cpu?.per_core_usage ?? [];

  return (
    <BentoCard
      title={t.analytics.cpuCoresTitle}
      subtitle={cpu?.model || '—'}
      icon={<Cpu size={14} />}
      className="h-full"
      bodyClassName="flex min-h-0 flex-col gap-3"
      testId="widget-cpu-cores"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="ws-tile px-2.5 py-2">
          <div className="text-[9.5px] text-[var(--ws-text-muted)]">{t.analytics.coresLabel} / {t.analytics.threadsLabel}</div>
          <div className="telemetry-value mt-0.5 text-xs font-bold text-[var(--ws-text-primary)]">
            {cpu ? `${cpu.physical_cores}C / ${cpu.logical_threads}T` : 'N/A'}
          </div>
        </div>
        <div className="ws-tile px-2.5 py-2">
          <div className="text-[9.5px] text-[var(--ws-text-muted)]">{t.analytics.clockLabel}</div>
          <div className="telemetry-value mt-0.5 text-xs font-bold text-[var(--ws-text-primary)]">
            {formatClock(cpu?.clock_mhz.value)}
          </div>
        </div>
        <div className="ws-tile px-2.5 py-2">
          <div className="text-[9.5px] text-[var(--ws-text-muted)]">{t.analytics.cpuTemp}</div>
          <div className="telemetry-value mt-0.5 text-xs font-bold text-[var(--ws-text-primary)]">
            {formatTemperature(cpu?.package_temperature_c.value ?? cpu?.temperature_c.value, settings.temp_unit)}
          </div>
        </div>
        <div className="ws-tile px-2.5 py-2">
          <div className="text-[9.5px] text-[var(--ws-text-muted)]">{t.power}</div>
          <div className="telemetry-value mt-0.5 text-xs font-bold text-[var(--ws-text-primary)]">
            {formatPowerWatts(cpu?.power_watts.value)}
          </div>
        </div>
      </div>

      {cores.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--ws-text-muted)]">{t.na}</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-3 gap-y-2 overflow-y-auto pe-1 sm:grid-cols-4">
          {cores.map((pct, idx) => {
            const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
            const fill = coreColor(safe, settings.sensor_colors.cpu);
            return (
              <div key={`core-${idx}`} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-[var(--ws-text-secondary)]">C{idx}</span>
                  <span className="telemetry-value font-bold text-[var(--ws-text-primary)]">
                    {Math.round(safe)}%
                  </span>
                </div>
                <div className="ws-hatched-track h-1.5 w-full overflow-hidden rounded-full border border-[var(--ws-border)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${safe}%`,
                      backgroundColor: fill,
                      transitionProperty: 'width',
                      transitionDuration: '240ms',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </BentoCard>
  );
});

// ===== 2. MEMORY, VRAM & DRIVES BREAKDOWN WIDGET =====
export const StorageMemoryWidget = memo(function StorageMemoryWidget({
  snapshot,
  settings,
}: {
  snapshot: HardwareSnapshot | null;
  settings: AppSettings;
}) {
  const { t } = useI18n();
  const ram = snapshot?.ram;
  const gpus = snapshot?.gpus ?? [];
  const drives = snapshot?.drives ?? [];

  return (
    <BentoCard
      title={t.analytics.storageMemoryTitle}
      icon={<MemoryStick size={14} />}
      className="h-full"
      bodyClassName="flex min-h-0 flex-col gap-3 overflow-y-auto pe-1"
      testId="widget-storage-memory"
    >
      {/* RAM Breakdown */}
      <div className="ws-tile space-y-1.5 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[var(--ws-text-primary)]">{t.ram}</span>
          <div className="flex items-center gap-1.5">
            {ram && (
              <span className="rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] px-2 py-0.5 text-[9.5px] font-semibold uppercase text-[var(--ws-text-secondary)]">
                {t.analytics.pressureLabel}: {ram.pressure}
              </span>
            )}
            <span className="telemetry-value text-[10px] font-semibold text-[var(--ws-text-secondary)]">
              {ram ? `${formatBytes(ram.used_bytes)} / ${formatBytes(ram.total_bytes)}` : 'N/A'}
            </span>
          </div>
        </div>
        <HatchedProgressBar
          label={ram ? `${formatBytes(ram.available_bytes)} free` : t.na}
          valueText={formatPercent(ram?.utilization.value, 0)}
          percent={ram?.utilization.value ?? 0}
          color={settings.sensor_colors.ram}
        />
      </div>

      {/* GPU(s) VRAM & Clocks */}
      {gpus.map((gpu) => {
        const vramUsed = gpu.vram_used_bytes.value;
        const vramTotal = gpu.vram_total_bytes.value;
        const vramPct =
          vramUsed !== null && vramTotal !== null && vramTotal > 0
            ? (vramUsed / vramTotal) * 100
            : gpu.memory_utilization.value;
        return (
          <div key={`gpu-mem-${gpu.index}`} className="ws-tile space-y-1.5 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ws-text-primary)]">
                <MonitorUp size={12} className="shrink-0 text-[var(--ws-emerald-text)]" />
                <span className="truncate">{gpu.name}</span>
              </span>
              <span className="telemetry-value text-[10px] text-[var(--ws-text-muted)]">
                {formatClock(gpu.core_clock_mhz.value)} · {formatPowerWatts(gpu.power_watts.value)}
              </span>
            </div>
            <HatchedProgressBar
              label={
                vramUsed !== null && vramTotal !== null
                  ? `${t.analytics.vramLabel}: ${formatBytes(vramUsed)} / ${formatBytes(vramTotal)}`
                  : t.analytics.vramLabel
              }
              valueText={formatPercent(vramPct, 0)}
              percent={vramPct ?? 0}
              color={settings.sensor_colors.gpu}
            />
          </div>
        );
      })}

      {/* Drives quick bars */}
      {drives.slice(0, 3).map((drive) => (
        <div key={`drv-ov-${drive.mount_point}`} className="ws-tile space-y-1.5 p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ws-text-primary)]">
              <HardDrive size={12} className="shrink-0 text-[var(--ws-blue-text)]" />
              <span className="truncate">
                {drive.mount_point} {drive.name ? `(${drive.name})` : ''}
              </span>
            </span>
            <span className="telemetry-value shrink-0 text-[10px] text-[var(--ws-text-muted)]">
              R {formatNetworkSpeed(drive.read_bps.value, 'bytes_per_sec')} · W{' '}
              {formatNetworkSpeed(drive.write_bps.value, 'bytes_per_sec')}
            </span>
          </div>
          <HatchedProgressBar
            label={`${formatBytes(drive.used_bytes)} / ${formatBytes(drive.total_bytes)}`}
            valueText={formatPercent(drive.usage_pct.value, 0)}
            percent={drive.usage_pct.value ?? 0}
            color={settings.sensor_colors.disk}
          />
        </div>
      ))}
    </BentoCard>
  );
});

// ===== 3. SYSTEM & HARDWARE PROFILE WIDGET (Sensors View) =====
export const HardwareSpecsWidget = memo(function HardwareSpecsWidget({
  snapshot,
  settings,
}: {
  snapshot: HardwareSnapshot | null;
  settings: AppSettings;
}) {
  const { t } = useI18n();
  const sys = snapshot?.system;
  const cpu = snapshot?.cpu;
  const primaryGpu = snapshot?.gpus[0];

  const items = [
    {
      label: 'OS',
      value: sys?.os_version || 'Windows',
      icon: Server,
    },
    {
      label: t.analytics.uptimeLabel,
      value: sys ? formatUptime(sys.uptime_seconds) : 'N/A',
      icon: Info,
    },
    {
      label: t.cpu,
      value: cpu ? `${cpu.model} (${cpu.physical_cores}C/${cpu.logical_threads}T)` : 'N/A',
      icon: Cpu,
    },
    {
      label: t.gpu,
      value: primaryGpu ? `${primaryGpu.name} (${primaryGpu.vendor})` : 'N/A',
      icon: MonitorUp,
    },
    {
      label: t.analytics.powerModeLabel,
      value:
        sys?.battery_pct.value !== null && sys?.battery_pct.value !== undefined
          ? `${sys.power_mode} · ${Math.round(sys.battery_pct.value)}%`
          : sys?.power_mode || 'N/A',
      icon: BatteryCharging,
    },
    {
      label: t.analytics.lhmStatusLabel,
      value: snapshot?.lhm_connected
        ? t.analytics.connected
        : settings.lhm_enabled
          ? t.analytics.disconnected
          : 'Off',
      icon: Activity,
    },
  ];

  return (
    <BentoCard
      title={t.analytics.hardwareSpecsTitle}
      icon={<Server size={14} />}
      className="h-full"
      bodyClassName="grid grid-cols-2 gap-2 md:grid-cols-3"
      testId="widget-hardware-specs"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.label} className="ws-tile flex items-start gap-2 p-2.5">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-accent-bright)]">
              <Icon size={12} />
            </span>
            <div className="min-w-0">
              <div className="text-[9.5px] font-medium text-[var(--ws-text-muted)]">{item.label}</div>
              <div className="telemetry-value truncate text-[11px] font-semibold text-[var(--ws-text-primary)]" title={item.value}>
                {item.value}
              </div>
            </div>
          </div>
        );
      })}
    </BentoCard>
  );
});

// ===== 4. COMPLETE SEARCHABLE SENSOR MATRIX (HWiNFO-style) =====
type SensorCat = 'all' | 'cpu' | 'ram' | 'gpu' | 'storage' | 'network' | 'system';

interface SensorMatrixEntry {
  id: string;
  category: Exclude<SensorCat, 'all'>;
  name: string;
  value: string;
  source: SensorSource;
  availability: SensorAvailability;
  color: string;
}

export const CompleteSensorMatrixWidget = memo(function CompleteSensorMatrixWidget({
  snapshot,
  settings,
}: {
  snapshot: HardwareSnapshot | null;
  settings: AppSettings;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<SensorCat>('all');

  const entries = useMemo<SensorMatrixEntry[]>(() => {
    if (!snapshot) return [];
    const list: SensorMatrixEntry[] = [];
    const sc = settings.sensor_colors;

    // CPU
    list.push({
      id: 'cpu-load',
      category: 'cpu',
      name: `${t.cpu} Utilization`,
      value: formatPercent(snapshot.cpu.total_usage.value, 1),
      source: snapshot.cpu.total_usage.source,
      availability: snapshot.cpu.total_usage.availability,
      color: sc.cpu,
    });
    list.push({
      id: 'cpu-temp',
      category: 'cpu',
      name: t.analytics.cpuTemp,
      value: formatTemperature(snapshot.cpu.temperature_c.value, settings.temp_unit),
      source: snapshot.cpu.temperature_c.source,
      availability: snapshot.cpu.temperature_c.availability,
      color: sc.temperature,
    });
    list.push({
      id: 'cpu-pkg-temp',
      category: 'cpu',
      name: `${t.cpu} Package Temp`,
      value: formatTemperature(snapshot.cpu.package_temperature_c.value, settings.temp_unit),
      source: snapshot.cpu.package_temperature_c.source,
      availability: snapshot.cpu.package_temperature_c.availability,
      color: sc.temperature,
    });
    list.push({
      id: 'cpu-clock',
      category: 'cpu',
      name: `${t.cpu} ${t.analytics.clockLabel}`,
      value: formatClock(snapshot.cpu.clock_mhz.value),
      source: snapshot.cpu.clock_mhz.source,
      availability: snapshot.cpu.clock_mhz.availability,
      color: sc.cpu,
    });
    list.push({
      id: 'cpu-power',
      category: 'cpu',
      name: `${t.cpu} ${t.power}`,
      value: formatPowerWatts(snapshot.cpu.power_watts.value),
      source: snapshot.cpu.power_watts.source,
      availability: snapshot.cpu.power_watts.availability,
      color: sc.cpu,
    });

    // RAM
    list.push({
      id: 'ram-load',
      category: 'ram',
      name: `${t.ram} Utilization`,
      value: formatPercent(snapshot.ram.utilization.value, 1),
      source: snapshot.ram.utilization.source,
      availability: snapshot.ram.utilization.availability,
      color: sc.ram,
    });
    list.push({
      id: 'ram-temp',
      category: 'ram',
      name: `${t.ram} Temp`,
      value: formatTemperature(snapshot.ram.temperature_c.value, settings.temp_unit),
      source: snapshot.ram.temperature_c.source,
      availability: snapshot.ram.temperature_c.availability,
      color: sc.temperature,
    });

    // GPUs
    snapshot.gpus.forEach((gpu) => {
      const pfx = snapshot.gpus.length > 1 ? `GPU${gpu.index} ` : 'GPU ';
      list.push({
        id: `gpu-${gpu.index}-load`,
        category: 'gpu',
        name: `${pfx}Utilization`,
        value: formatPercent(gpu.utilization.value, 1),
        source: gpu.utilization.source,
        availability: gpu.utilization.availability,
        color: sc.gpu,
      });
      list.push({
        id: `gpu-${gpu.index}-temp`,
        category: 'gpu',
        name: `${pfx}Temp`,
        value: formatTemperature(gpu.temperature_c.value, settings.temp_unit),
        source: gpu.temperature_c.source,
        availability: gpu.temperature_c.availability,
        color: sc.temperature,
      });
      list.push({
        id: `gpu-${gpu.index}-vram`,
        category: 'gpu',
        name: `${pfx}${t.analytics.vramLabel}`,
        value:
          gpu.vram_used_bytes.value !== null && gpu.vram_total_bytes.value !== null
            ? `${formatBytes(gpu.vram_used_bytes.value)} / ${formatBytes(gpu.vram_total_bytes.value)}`
            : formatPercent(gpu.memory_utilization.value, 0),
        source: gpu.vram_used_bytes.source,
        availability: gpu.vram_used_bytes.availability,
        color: sc.gpu,
      });
      list.push({
        id: `gpu-${gpu.index}-core-clk`,
        category: 'gpu',
        name: `${pfx}Core Clock`,
        value: formatClock(gpu.core_clock_mhz.value),
        source: gpu.core_clock_mhz.source,
        availability: gpu.core_clock_mhz.availability,
        color: sc.gpu,
      });
      list.push({
        id: `gpu-${gpu.index}-power`,
        category: 'gpu',
        name: `${pfx}${t.power}`,
        value: formatPowerWatts(gpu.power_watts.value),
        source: gpu.power_watts.source,
        availability: gpu.power_watts.availability,
        color: sc.gpu,
      });
      list.push({
        id: `gpu-${gpu.index}-fan`,
        category: 'gpu',
        name: `${pfx}Fan`,
        value: formatPercent(gpu.fan_speed_pct.value, 0),
        source: gpu.fan_speed_pct.source,
        availability: gpu.fan_speed_pct.availability,
        color: sc.gpu,
      });
    });

    // Drives
    snapshot.drives.forEach((drv) => {
      list.push({
        id: `drv-${drv.mount_point}-use`,
        category: 'storage',
        name: `${drv.mount_point} Usage`,
        value: formatPercent(drv.usage_pct.value, 0),
        source: drv.usage_pct.source,
        availability: drv.usage_pct.availability,
        color: sc.disk,
      });
      list.push({
        id: `drv-${drv.mount_point}-rw`,
        category: 'storage',
        name: `${drv.mount_point} R/W`,
        value: `${formatNetworkSpeed(drv.read_bps.value, 'bytes_per_sec')} / ${formatNetworkSpeed(drv.write_bps.value, 'bytes_per_sec')}`,
        source: drv.read_bps.source,
        availability: drv.read_bps.availability,
        color: sc.disk,
      });
      list.push({
        id: `drv-${drv.mount_point}-temp`,
        category: 'storage',
        name: `${drv.mount_point} Temp`,
        value: formatTemperature(drv.temperature_c.value, settings.temp_unit),
        source: drv.temperature_c.source,
        availability: drv.temperature_c.availability,
        color: sc.temperature,
      });
    });

    // Network
    const net =
      snapshot.network_interfaces.find((n) => n.name === settings.selected_network_interface) ??
      snapshot.network_interfaces.find((n) => n.connected) ??
      snapshot.network_interfaces[0];
    if (net) {
      list.push({
        id: 'net-dl',
        category: 'network',
        name: `${t.analytics.download} (${net.name})`,
        value: formatNetworkSpeed(net.download_bps.value, settings.network_unit),
        source: net.download_bps.source,
        availability: net.download_bps.availability,
        color: sc.network,
      });
      list.push({
        id: 'net-ul',
        category: 'network',
        name: `${t.analytics.upload} (${net.name})`,
        value: formatNetworkSpeed(net.upload_bps.value, settings.network_unit),
        source: net.upload_bps.source,
        availability: net.upload_bps.availability,
        color: sc.network,
      });
    }
    list.push({
      id: 'sys-ping',
      category: 'network',
      name: t.widgets.ping,
      value: snapshot.system.ping_ms.value !== null ? `${Math.round(snapshot.system.ping_ms.value)} ms` : 'N/A',
      source: snapshot.system.ping_ms.source,
      availability: snapshot.system.ping_ms.availability,
      color: sc.network,
    });

    // System
    list.push({
      id: 'sys-fps',
      category: 'system',
      name: t.fps,
      value: snapshot.system.fps.value !== null ? `${Math.round(snapshot.system.fps.value)} FPS` : 'N/A',
      source: snapshot.system.fps.source,
      availability: snapshot.system.fps.availability,
      color: sc.gpu,
    });
    list.push({
      id: 'sys-fan',
      category: 'system',
      name: t.widgets.fan_speed,
      value:
        snapshot.system.fan_speed_rpm.value !== null
          ? `${Math.round(snapshot.system.fan_speed_rpm.value)} RPM`
          : 'N/A',
      source: snapshot.system.fan_speed_rpm.source,
      availability: snapshot.system.fan_speed_rpm.availability,
      color: sc.temperature,
    });
    list.push({
      id: 'sys-bat',
      category: 'system',
      name: t.widgets.battery,
      value: formatPercent(snapshot.system.battery_pct.value, 0),
      source: snapshot.system.battery_pct.source,
      availability: snapshot.system.battery_pct.availability,
      color: sc.gpu,
    });
    list.push({
      id: 'sys-bat-rate',
      category: 'system',
      name: 'Battery Rate',
      value: formatBatteryRate(snapshot.system.battery_rate_watts.value),
      source: snapshot.system.battery_rate_watts.source,
      availability: snapshot.system.battery_rate_watts.availability,
      color: sc.network,
    });

    return list;
  }, [snapshot, settings, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (cat !== 'all' && entry.category !== cat) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.category.includes(q) ||
        entry.source.toLowerCase().includes(q)
      );
    });
  }, [entries, cat, query]);

  const categories: { id: SensorCat; label: string }[] = [
    { id: 'all', label: t.layoutEditor.allCategories },
    { id: 'cpu', label: t.cpu },
    { id: 'ram', label: t.ram },
    { id: 'gpu', label: t.gpu },
    { id: 'storage', label: t.storage },
    { id: 'network', label: t.network },
    { id: 'system', label: t.categories.system },
  ];

  return (
    <BentoCard
      title={t.analytics.sensorMatrixTitle}
      icon={<Activity size={14} />}
      className="h-full"
      bodyClassName="flex min-h-0 flex-col gap-2.5"
      testId="widget-sensor-matrix"
      action={
        <div className="relative flex items-center">
          <Search size={12} className="pointer-events-none absolute start-2.5 text-[var(--ws-text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.analytics.searchSensors}
            aria-label={t.analytics.searchSensors}
            className="min-h-[30px] w-40 rounded-full border border-[var(--ws-border)] bg-[var(--ws-input-bg)] ps-7 pe-2.5 text-[11px] text-[var(--ws-text-primary)] placeholder:text-[var(--ws-text-muted)] focus:border-[var(--ws-border-strong)] focus:outline-none sm:w-48"
          />
        </div>
      }
    >
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={`min-h-[24px] cursor-pointer rounded-full px-2.5 text-[10px] font-semibold ${
              cat === c.id
                ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)]'
                : 'border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pe-1">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--ws-text-muted)]">
            {t.analytics.noMatchingSensors}
          </p>
        ) : (
          <table className="w-full border-collapse text-start text-[11px]">
            <thead className="sticky top-0 z-10 bg-[var(--ws-card-elevated)] text-[9.5px] uppercase tracking-wider text-[var(--ws-text-muted)]">
              <tr className="border-b border-[var(--ws-border)]">
                <th className="py-1.5 ps-2 text-start font-semibold">{t.analytics.sensorCol}</th>
                <th className="py-1.5 text-start font-semibold">{t.analytics.currentCol}</th>
                <th className="hidden py-1.5 text-start font-semibold sm:table-cell">{t.analytics.sourceCol}</th>
                <th className="py-1.5 pe-2 text-end font-semibold">{t.analytics.statusCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ws-border)]/60">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-[var(--ws-tile)]/60">
                  <td className="py-1.5 ps-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ws-text-primary)]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: row.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{row.name}</span>
                    </span>
                  </td>
                  <td className="telemetry-value py-1.5 font-semibold text-[var(--ws-text-primary)]">
                    {row.value}
                  </td>
                  <td className="hidden py-1.5 sm:table-cell">
                    <span className="rounded-md border border-[var(--ws-border)] bg-[var(--ws-tile)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--ws-text-secondary)]">
                      {sourceShortLabel(row.source)}
                    </span>
                  </td>
                  <td className="py-1.5 pe-2 text-end">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${availabilityBadgeClass(
                        row.availability,
                      )}`}
                    >
                      {row.availability === 'available' ? 'OK' : row.availability}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </BentoCard>
  );
});

// ===== 5. DRIVES & NETWORK INTERFACES DETAIL WIDGET =====
export const DrivesNetworkDetailWidget = memo(function DrivesNetworkDetailWidget({
  snapshot,
  settings,
}: {
  snapshot: HardwareSnapshot | null;
  settings: AppSettings;
}) {
  const { t } = useI18n();
  const drives = snapshot?.drives ?? [];
  const ifaces = snapshot?.network_interfaces ?? [];

  return (
    <BentoCard
      title={t.analytics.drivesNetworkTitle}
      icon={<Network size={14} />}
      className="h-full"
      bodyClassName="grid min-h-0 gap-3 overflow-y-auto pe-1 md:grid-cols-2"
      testId="widget-drives-network"
    >
      <div className="space-y-2">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
          {t.storage} ({drives.length})
        </div>
        {drives.length === 0 ? (
          <p className="text-xs text-[var(--ws-text-muted)]">{t.na}</p>
        ) : (
          drives.map((drv) => (
            <div key={`drv-det-${drv.mount_point}`} className="ws-tile space-y-1 p-2.5 text-[10.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ws-text-primary)]">
                  {drv.mount_point} {drv.name ? `· ${drv.name}` : ''}
                </span>
                <span className="rounded bg-[var(--ws-control-bg)] px-1.5 py-0.5 text-[9px] text-[var(--ws-text-muted)]">
                  {drv.file_system}
                </span>
              </div>
              <HatchedProgressBar
                label={`${formatBytes(drv.used_bytes)} / ${formatBytes(drv.total_bytes)}`}
                valueText={formatPercent(drv.usage_pct.value, 0)}
                percent={drv.usage_pct.value ?? 0}
                color={settings.sensor_colors.disk}
              />
              <div className="telemetry-value flex justify-between text-[9.5px] text-[var(--ws-text-muted)]">
                <span>R: {formatNetworkSpeed(drv.read_bps.value, 'bytes_per_sec')}</span>
                <span>W: {formatNetworkSpeed(drv.write_bps.value, 'bytes_per_sec')}</span>
                <span>{formatTemperature(drv.temperature_c.value, settings.temp_unit)}</span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ws-text-muted)]">
          {t.network} ({ifaces.length})
        </div>
        {ifaces.length === 0 ? (
          <p className="text-xs text-[var(--ws-text-muted)]">{t.na}</p>
        ) : (
          ifaces.map((ifc) => (
            <div key={`net-det-${ifc.name}`} className="ws-tile space-y-1 p-2.5 text-[10.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ws-text-primary)]">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      ifc.connected ? 'bg-[var(--ws-emerald-text)]' : 'bg-[var(--ws-text-muted)]'
                    }`}
                  />
                  <span className="truncate">{ifc.name}</span>
                </span>
                <span className="text-[9px] text-[var(--ws-text-muted)]">{ifc.interface_type}</span>
              </div>
              <div className="telemetry-value flex justify-between text-[10px] font-semibold text-[var(--ws-text-primary)]">
                <span>↓ {formatNetworkSpeed(ifc.download_bps.value, settings.network_unit)}</span>
                <span>↑ {formatNetworkSpeed(ifc.upload_bps.value, settings.network_unit)}</span>
              </div>
              <div className="telemetry-value flex justify-between text-[9.5px] text-[var(--ws-text-muted)]">
                <span>
                  {t.analytics.rxTotal}: {formatBytes(ifc.total_downloaded_bytes)}
                </span>
                <span>
                  {t.analytics.txTotal}: {formatBytes(ifc.total_uploaded_bytes)}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </BentoCard>
  );
});
