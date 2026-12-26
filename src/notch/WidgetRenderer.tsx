import { memo, type ReactNode } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  Clock,
  Cpu,
  Fan,
  Gauge,
  HardDrive,
  MemoryStick,
  Monitor,
  Thermometer,
  Zap,
} from 'lucide-react';
import {
  WIDGET_CATALOG,
  type AppSettings,
  type HardwareSnapshot,
  type NetworkPopoverDirection,
  type RamCleanUiState,
  type SensorAvailability,
  type WidgetItem,
} from '../types';
import {
  availabilityLabel,
  formatBytes,
  formatClock,
  formatCompactSpeed,
  formatPowerWatts,
  formatTemperature,
  formatUptime,
} from '../lib/format';
import { useI18n } from '../i18n';
import { ProgressRing } from './ProgressRing';

interface WidgetRendererProps {
  item: WidgetItem;
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  vertical: boolean;
  ramCleanState?: RamCleanUiState;
  onCleanRam?: () => void;
  onNetWidgetHover?: (direction: NetworkPopoverDirection | null) => void;
}

interface ResolvedMetric {
  label: string;
  valueText: string;
  percent: number | null;
  secondary: string | null;
  availability: SensorAvailability;
  icon: ReactNode;
  color: string;
  supportsRing: boolean;
}

function sizeToRingPx(size: WidgetItem['size'], vertical: boolean): number {
  if (size === 'sm') return vertical ? 36 : 32;
  if (size === 'lg') return vertical ? 50 : 44;
  return vertical ? 44 : 38;
}

function resolveMetric(
  item: WidgetItem,
  settings: AppSettings,
  snapshot: HardwareSnapshot | null,
): ResolvedMetric {
  const iconSize = Math.max(8, Math.min(18, settings.appearance.icon_size));
  const entry = WIDGET_CATALOG.find((w) => w.type === item.widget_type);
  const color = item.accent_color ?? settings.sensor_colors[entry?.colorKey ?? 'cpu'];

  const gpu = snapshot?.gpus[settings.selected_gpu_index] ?? snapshot?.gpus[0] ?? null;
  const net =
    snapshot?.network_interfaces.find((n) => n.name === settings.selected_network_interface) ??
    snapshot?.network_interfaces[0] ??
    null;
  const drive =
    snapshot?.drives.find((d) => d.mount_point === settings.selected_drive_mount) ??
    snapshot?.drives[0] ??
    null;

  switch (item.widget_type) {
    case 'cpu_usage': {
      const val = snapshot?.cpu.total_usage.value ?? null;
      const temp = snapshot?.cpu.temperature_c.value;
      return {
        label: 'CPU',
        valueText: val !== null ? `${Math.round(val)}%` : 'N/A',
        percent: val,
        secondary:
          item.show_secondary && temp != null ? formatTemperature(temp, settings.temp_unit) : null,
        availability: snapshot?.cpu.total_usage.availability ?? 'unavailable',
        icon: <Cpu size={iconSize} />,
        color,
        supportsRing: true,
      };
    }
    case 'cpu_temp': {
      const val = snapshot?.cpu.temperature_c.value ?? null;
      return {
        label: 'CPU°',
        valueText: formatTemperature(val, settings.temp_unit),
        percent: null,
        secondary: null,
        availability: snapshot?.cpu.temperature_c.availability ?? 'unavailable',
        icon: <Thermometer size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'cpu_freq': {
      const val = snapshot?.cpu.clock_mhz.value ?? null;
      return {
        label: 'CLK',
        valueText: formatClock(val),
        percent: null,
        secondary: null,
        availability: snapshot?.cpu.clock_mhz.availability ?? 'unavailable',
        icon: <Gauge size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'ram_usage': {
      const val = snapshot?.ram.utilization.value ?? null;
      return {
        label: 'RAM',
        valueText: val !== null ? `${Math.round(val)}%` : 'N/A',
        percent: val,
        secondary: item.show_secondary && snapshot ? formatBytes(snapshot.ram.used_bytes) : null,
        availability: snapshot?.ram.utilization.availability ?? 'unavailable',
        icon: <MemoryStick size={iconSize} />,
        color,
        supportsRing: true,
      };
    }
    case 'gpu_usage': {
      const val = gpu?.utilization.value ?? null;
      const temp = gpu?.temperature_c.value;
      return {
        label: 'GPU',
        valueText: val !== null ? `${Math.round(val)}%` : 'N/A',
        percent: val,
        secondary:
          item.show_secondary && temp != null ? formatTemperature(temp, settings.temp_unit) : null,
        availability: gpu?.utilization.availability ?? 'unavailable',
        icon: <Monitor size={iconSize} />,
        color,
        supportsRing: true,
      };
    }
    case 'gpu_temp': {
      const val = gpu?.temperature_c.value ?? null;
      return {
        label: 'GPU°',
        valueText: formatTemperature(val, settings.temp_unit),
        percent: null,
        secondary: null,
        availability: gpu?.temperature_c.availability ?? 'unavailable',
        icon: <Thermometer size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'vram_usage': {
      const val = gpu?.memory_utilization.value ?? null;
      return {
        label: 'VRAM',
        valueText: val !== null ? `${Math.round(val)}%` : 'N/A',
        percent: val,
        secondary: null,
        availability: gpu?.memory_utilization.availability ?? 'unavailable',
        icon: <Monitor size={iconSize} />,
        color,
        supportsRing: true,
      };
    }
    case 'net_down': {
      const val = net?.download_bps.value ?? null;
      return {
        label: 'DN',
        valueText: formatCompactSpeed(val, settings.network_unit),
        percent: null,
        secondary: null,
        availability: net?.download_bps.availability ?? 'unavailable',
        icon: <ArrowDown size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'net_up': {
      const val = net?.upload_bps.value ?? null;
      return {
        label: 'UP',
        valueText: formatCompactSpeed(val, settings.network_unit),
        percent: null,
        secondary: null,
        availability: net?.upload_bps.availability ?? 'unavailable',
        icon: <ArrowUp size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'ping': {
      const val = snapshot?.system.ping_ms?.value ?? null;
      return {
        label: 'PING',
        valueText: val !== null ? `${Math.round(val)}ms` : 'N/A',
        percent: null,
        secondary: null,
        availability: snapshot?.system.ping_ms?.availability ?? 'unavailable',
        icon: <Activity size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'disk_usage': {
      const val = drive?.usage_pct.value ?? null;
      return {
        label: 'DISK',
        valueText: val !== null ? `${Math.round(val)}%` : 'N/A',
        percent: val,
        secondary: item.show_secondary && drive ? formatBytes(drive.free_bytes) : null,
        availability: drive?.usage_pct.availability ?? 'unavailable',
        icon: <HardDrive size={iconSize} />,
        color,
        supportsRing: true,
      };
    }
    case 'disk_rw': {
      const r = drive?.read_bps.value ?? null;
      const w = drive?.write_bps.value ?? null;
      const hasAny = r !== null || w !== null;
      return {
        label: 'R/W',
        valueText: hasAny
          ? `${formatCompactSpeed(r, 'bytes_per_sec')}/${formatCompactSpeed(w, 'bytes_per_sec')}`
          : 'N/A',
        percent: null,
        secondary: null,
        availability: drive?.read_bps.availability ?? 'unavailable',
        icon: <HardDrive size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'battery': {
      const val = snapshot?.system.battery_pct.value ?? null;
      const remSecs = snapshot?.system.battery_time_remaining_secs?.value ?? null;
      return {
        label: 'BAT',
        valueText: val !== null ? `${Math.round(val)}%` : 'N/A',
        percent: val,
        secondary: item.show_secondary && remSecs !== null ? formatUptime(remSecs) : null,
        availability: snapshot?.system.battery_pct.availability ?? 'unsupported',
        icon: <BatteryCharging size={iconSize} />,
        color,
        supportsRing: true,
      };
    }
    case 'system_uptime': {
      const val = snapshot?.system.uptime_seconds ?? null;
      return {
        label: 'UPT',
        valueText: val !== null ? formatUptime(val) : 'N/A',
        percent: null,
        secondary: null,
        availability: snapshot ? 'available' : 'unavailable',
        icon: <Clock size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'fan_speed': {
      const rpm = snapshot?.system.fan_speed_rpm.value ?? null;
      const gpuFanPct = gpu?.fan_speed_pct.value ?? null;
      return {
        label: 'FAN',
        valueText:
          rpm !== null ? `${Math.round(rpm)}` : gpuFanPct !== null ? `${Math.round(gpuFanPct)}%` : 'N/A',
        percent: null,
        secondary: null,
        availability:
          rpm !== null || gpuFanPct !== null
            ? 'available'
            : (snapshot?.system.fan_speed_rpm.availability ?? 'unavailable'),
        icon: <Fan size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'fps': {
      const val = snapshot?.system.fps?.value ?? null;
      return {
        label: 'FPS',
        valueText: val !== null ? `${Math.round(val)}` : 'N/A',
        percent: null,
        secondary: null,
        availability: snapshot?.system.fps?.availability ?? 'unavailable',
        icon: <Activity size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
    case 'power_usage': {
      const cpuW = snapshot?.cpu.power_watts.value ?? null;
      const gpuW = gpu?.power_watts.value ?? null;
      const total =
        cpuW !== null || gpuW !== null ? (cpuW ?? 0) + (gpuW ?? 0) : null;
      return {
        label: 'PWR',
        valueText: formatPowerWatts(total),
        percent: null,
        secondary: null,
        availability: total !== null ? 'available' : 'unavailable',
        icon: <Zap size={iconSize} />,
        color,
        supportsRing: false,
      };
    }
  }
}

export const WidgetRenderer = memo(function WidgetRenderer({
  item,
  settings,
  snapshot,
  vertical,
  ramCleanState,
  onCleanRam,
  onNetWidgetHover,
}: WidgetRendererProps) {
  const { t } = useI18n();
  const metric = resolveMetric(item, settings, snapshot);
  const fontSize = Math.max(9, Math.min(16, settings.appearance.font_size));
  const isRamInteractive = item.widget_type === 'ram_usage' && Boolean(onCleanRam);
  const netDirection: NetworkPopoverDirection | null =
    item.widget_type === 'net_down'
      ? 'download'
      : item.widget_type === 'net_up'
        ? 'upload'
        : null;
  const netHoverProps =
    netDirection && onNetWidgetHover
      ? {
          onMouseEnter: () => onNetWidgetHover(netDirection),
          onMouseLeave: () => onNetWidgetHover(null),
        }
      : {};
  const isCleaning = isRamInteractive && Boolean(ramCleanState?.cleaning);
  const isCooldown = isRamInteractive && Boolean(ramCleanState?.cooldownActive);
  const lastCleanResult = isRamInteractive ? ramCleanState?.lastResult ?? null : null;

  const feedbackText = isCleaning
    ? t.ramClean.cleaningShort
    : lastCleanResult
      ? lastCleanResult.freed_bytes >= 1024 * 1024
        ? `-${formatBytes(lastCleanResult.freed_bytes)}`
        : t.ramClean.optimized
      : null;

  const displaySubLabel = feedbackText ?? metric.secondary;
  const highlightSubLabel = Boolean(feedbackText && !isCleaning);

  const baseTooltip =
    metric.valueText === 'N/A'
      ? `${metric.label}: N/A (${availabilityLabel(metric.availability)})`
      : `${metric.label}: ${metric.valueText}${metric.secondary ? ` · ${metric.secondary}` : ''}`;

  const tooltip = isRamInteractive
    ? `${baseTooltip} — ${
        isCleaning
          ? t.ramClean.cleaning
          : isCooldown
            ? t.ramClean.cooldown
            : t.ramClean.tooltip
      }`
    : baseTooltip;

  const wrapInteractive = (content: ReactNode) => {
    if (!isRamInteractive || !onCleanRam) return content;
    return (
      <button
        type="button"
        data-testid="ram-clean-trigger"
        disabled={isCleaning || isCooldown}
        title={tooltip}
        aria-label={tooltip}
        onClick={(e) => {
          e.stopPropagation();
          onCleanRam();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        className={`rounded-[var(--radius-inner)] border-0 bg-transparent p-0 text-left transition-transform focus-visible:outline-2 focus-visible:outline-[var(--accent-ram,var(--accent-cpu))] ${
          isCleaning || isCooldown
            ? 'cursor-wait opacity-80'
            : 'cursor-pointer hover:opacity-90 active:scale-95'
        }`}
      >
        {content}
      </button>
    );
  };

  if (item.style === 'ring' && metric.supportsRing) {
    return wrapInteractive(
      <div data-testid={`widget-${item.widget_type}`} data-style="ring" {...netHoverProps}>
        <ProgressRing
          label={item.show_label ? metric.label : ''}
          value={metric.percent}
          availability={metric.availability}
          color={metric.color}
          icon={item.show_icon ? metric.icon : undefined}
          subLabel={displaySubLabel}
          size={sizeToRingPx(item.size, vertical)}
          spinning={isCleaning}
          highlightSubLabel={highlightSubLabel}
        />
      </div>,
    );
  }

  if (item.style === 'bar' && metric.supportsRing) {
    const barW = item.size === 'sm' ? 44 : item.size === 'lg' ? 76 : 58;
    const pct = metric.percent !== null ? Math.max(0, Math.min(100, metric.percent)) : 0;
    return wrapInteractive(
      <div
        data-testid={`widget-${item.widget_type}`}
        data-style="bar"
        title={isRamInteractive ? undefined : tooltip}
        aria-label={isRamInteractive ? undefined : tooltip}
        {...netHoverProps}
        className="flex flex-col items-center gap-0.5"
        style={{ width: barW }}
      >
        <div className="flex w-full items-center justify-between gap-1 leading-none">
          <span className="flex items-center gap-0.5 text-[9px] font-medium uppercase text-[var(--text-muted)]">
            {item.show_icon && (
              <span
                className={isCleaning ? 'inline-flex animate-spin' : undefined}
                style={{ color: metric.color }}
              >
                {metric.icon}
              </span>
            )}
            {item.show_label && metric.label}
          </span>
          <span
            className={`telemetry-value font-semibold ${
              highlightSubLabel ? 'text-emerald-400' : 'text-[var(--text-primary)]'
            }`}
            style={{ fontSize }}
          >
            {feedbackText ?? metric.valueText}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.12]">
          <div
            className={`h-full rounded-full ${isCleaning ? 'animate-pulse' : ''}`}
            style={{
              width: `${metric.percent !== null ? pct : 0}%`,
              backgroundColor: metric.color,
              transitionProperty: 'width',
              transitionDuration: `${settings.appearance.animation_duration_ms}ms`,
            }}
          />
        </div>
      </div>,
    );
  }

  // Compact value chip
  return wrapInteractive(
    <div
      data-testid={`widget-${item.widget_type}`}
      data-style="value"
      title={isRamInteractive ? undefined : tooltip}
      aria-label={isRamInteractive ? undefined : tooltip}
      {...netHoverProps}
      className={`flex items-center gap-1 leading-none ${vertical ? 'flex-col' : 'flex-row'}`}
    >
      <span
        className="flex items-center gap-0.5 font-medium uppercase tracking-wider text-[var(--text-muted)]"
        style={{ fontSize: Math.max(8, fontSize - 2) }}
      >
        {item.show_icon && (
          <span
            className={isCleaning ? 'inline-flex animate-spin' : undefined}
            style={{ color: metric.color }}
          >
            {metric.icon}
          </span>
        )}
        {item.show_label && metric.label}
      </span>
      <span
        className={`telemetry-value font-semibold ${
          highlightSubLabel ? 'text-emerald-400' : 'text-[var(--text-primary)]'
        }`}
        style={{
          fontSize,
          color: highlightSubLabel
            ? undefined
            : metric.valueText === 'N/A'
              ? 'var(--text-muted)'
              : undefined,
        }}
      >
        {feedbackText ?? metric.valueText}
      </span>
    </div>,
  );
});
