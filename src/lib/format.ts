import type { NetworkUnit, SensorAvailability, TempUnit } from '../types';

export function formatPercent(value: number | null | undefined, precision = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${value.toFixed(precision)}%`;
}

export function formatTemperature(
  celsius: number | null | undefined,
  unit: TempUnit,
): string {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) {
    return 'N/A';
  }
  if (unit === 'fahrenheit') {
    return `${Math.round((celsius * 9) / 5 + 32)}°F`;
  }
  return `${Math.round(celsius)}°C`;
}

export function formatClock(mhz: number | null | undefined): string {
  if (mhz === null || mhz === undefined || !Number.isFinite(mhz) || mhz <= 0) {
    return 'N/A';
  }
  if (mhz >= 1000) {
    return `${(mhz / 1000).toFixed(2)} GHz`;
  }
  return `${Math.round(mhz)} MHz`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) {
    return 'N/A';
  }
  if (bytes >= 1024 ** 3) {
    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  }
  if (bytes >= 1024 ** 2) {
    return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

export function formatNetworkSpeed(
  bytesPerSec: number | null | undefined,
  unit: NetworkUnit,
): string {
  if (bytesPerSec === null || bytesPerSec === undefined || !Number.isFinite(bytesPerSec)) {
    return 'N/A';
  }
  const safeBytes = Math.max(0, bytesPerSec);
  if (unit === 'bits_per_sec') {
    const bits = safeBytes * 8;
    if (bits >= 1_000_000_000) {
      const gbps = bits / 1_000_000_000;
      return `${gbps >= 10 ? gbps.toFixed(1) : gbps.toFixed(2)} Gbps`;
    }
    if (bits >= 1_000_000) {
      const mbps = bits / 1_000_000;
      return `${mbps >= 10 ? mbps.toFixed(1) : mbps.toFixed(2)} Mbps`;
    }
    if (bits >= 1_000) {
      const kbps = bits / 1_000;
      return `${kbps >= 10 ? Math.round(kbps) : kbps.toFixed(1)} Kbps`;
    }
    return `${Math.round(bits)} bps`;
  }
  if (safeBytes >= 1024 ** 3) {
    const gbs = safeBytes / 1024 ** 3;
    return `${gbs >= 10 ? gbs.toFixed(1) : gbs.toFixed(2)} GB/s`;
  }
  if (safeBytes >= 1024 ** 2) {
    const mbs = safeBytes / 1024 ** 2;
    return `${mbs >= 10 ? mbs.toFixed(1) : mbs.toFixed(2)} MB/s`;
  }
  if (safeBytes >= 1024) {
    const kbs = safeBytes / 1024;
    return `${kbs >= 10 ? Math.round(kbs) : kbs.toFixed(1)} KB/s`;
  }
  return `${Math.round(safeBytes)} B/s`;
}

export function formatCompactSpeed(
  bytesPerSec: number | null | undefined,
  unit: NetworkUnit,
): string {
  if (bytesPerSec === null || bytesPerSec === undefined || !Number.isFinite(bytesPerSec)) {
    return 'N/A';
  }
  const safeBytes = Math.max(0, bytesPerSec);
  if (unit === 'bits_per_sec') {
    const bits = safeBytes * 8;
    if (bits >= 1_000_000_000) {
      const g = bits / 1_000_000_000;
      return `${g >= 10 ? g.toFixed(1) : g.toFixed(2)}Gb`;
    }
    if (bits >= 1_000_000) {
      const m = bits / 1_000_000;
      return `${m >= 10 ? m.toFixed(1) : m.toFixed(2)}Mb`;
    }
    if (bits >= 1_000) {
      const k = bits / 1_000;
      return `${k >= 10 ? Math.round(k) : k.toFixed(1)}Kb`;
    }
    return `${Math.round(bits)}b`;
  }
  if (safeBytes >= 1024 ** 3) {
    const g = safeBytes / 1024 ** 3;
    return `${g >= 10 ? g.toFixed(1) : g.toFixed(2)}GB`;
  }
  if (safeBytes >= 1024 ** 2) {
    const m = safeBytes / 1024 ** 2;
    return `${m >= 10 ? m.toFixed(1) : m.toFixed(2)}MB`;
  }
  if (safeBytes >= 1024) {
    const k = safeBytes / 1024;
    return `${k >= 10 ? Math.round(k) : k.toFixed(1)}KB`;
  }
  return `${Math.round(safeBytes)}B`;
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatPowerWatts(watts: number | null | undefined): string {
  if (watts === null || watts === undefined || !Number.isFinite(watts)) {
    return 'N/A';
  }
  return `${watts.toFixed(1)} W`;
}

export function formatBatteryRate(watts: number | null | undefined): string {
  if (watts === null || watts === undefined || !Number.isFinite(watts) || watts === 0) {
    return 'N/A';
  }
  const sign = watts > 0 ? '+' : '';
  return `${sign}${watts.toFixed(1)} W`;
}

export function availabilityLabel(availability: SensorAvailability): string {
  switch (availability) {
    case 'available':
      return 'Available';
    case 'unsupported':
      return 'Unsupported by hardware';
    case 'unavailable':
      return 'Unavailable without sensor bridge';
    case 'permission_denied':
      return 'Permission denied';
    case 'temporarily_failed':
      return 'Temporarily failed';
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isVerticalPosition(position: string): boolean {
  return position === 'left_edge' || position === 'right_edge';
}
