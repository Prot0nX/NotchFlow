import { describe, expect, it } from 'vitest';
import {
  availabilityLabel,
  formatBatteryRate,
  formatBytes,
  formatClock,
  formatCompactSpeed,
  formatNetworkSpeed,
  formatPercent,
  formatPowerWatts,
  formatTemperature,
  formatUptime,
  isVerticalPosition,
} from '../lib/format';

describe('format helpers', () => {
  it('formats percentages safely and handles missing values', () => {
    expect(formatPercent(42.4)).toBe('42%');
    expect(formatPercent(42.46, 1)).toBe('42.5%');
    expect(formatPercent(null)).toBe('N/A');
    expect(formatPercent(Number.NaN)).toBe('N/A');
  });

  it('formats temperatures in Celsius and Fahrenheit', () => {
    expect(formatTemperature(50, 'celsius')).toBe('50°C');
    expect(formatTemperature(0, 'fahrenheit')).toBe('32°F');
    expect(formatTemperature(100, 'fahrenheit')).toBe('212°F');
    expect(formatTemperature(undefined, 'celsius')).toBe('N/A');
  });

  it('formats clocks, bytes, and uptimes', () => {
    expect(formatClock(850)).toBe('850 MHz');
    expect(formatClock(3600)).toBe('3.60 GHz');
    expect(formatClock(0)).toBe('N/A');
    expect(formatClock(null)).toBe('N/A');

    expect(formatBytes(512 * 1024)).toBe('512 KB');
    expect(formatBytes(48 * 1024 ** 2)).toBe('48 MB');
    expect(formatBytes(12.5 * 1024 ** 3)).toBe('12.5 GB');
    expect(formatBytes(null)).toBe('N/A');

    expect(formatUptime(3660)).toBe('1h 1m');
    expect(formatUptime(90_000)).toBe('1d 1h');
  });

  it('formats network speeds accurately from B/bps up to GB/s and Gbps', () => {
    expect(formatNetworkSpeed(0, 'bytes_per_sec')).toBe('0 B/s');
    expect(formatNetworkSpeed(500, 'bytes_per_sec')).toBe('500 B/s');
    expect(formatNetworkSpeed(2048, 'bytes_per_sec')).toBe('2.0 KB/s');
    expect(formatNetworkSpeed(24 * 1024, 'bytes_per_sec')).toBe('24 KB/s');
    expect(formatNetworkSpeed(2.5 * 1024 ** 2, 'bytes_per_sec')).toBe('2.50 MB/s');
    expect(formatNetworkSpeed(45.6 * 1024 ** 2, 'bytes_per_sec')).toBe('45.6 MB/s');
    expect(formatNetworkSpeed(1.25 * 1024 ** 3, 'bytes_per_sec')).toBe('1.25 GB/s');
    expect(formatNetworkSpeed(100, 'bits_per_sec')).toBe('800 bps');
    expect(formatNetworkSpeed(450, 'bits_per_sec')).toBe('3.6 Kbps');
    expect(formatNetworkSpeed(50_000, 'bits_per_sec')).toBe('400 Kbps');
    expect(formatNetworkSpeed(2_000_000, 'bits_per_sec')).toBe('16.0 Mbps');
    expect(formatNetworkSpeed(250_000_000, 'bits_per_sec')).toBe('2.00 Gbps');
    expect(formatNetworkSpeed(null, 'bytes_per_sec')).toBe('N/A');

    expect(formatCompactSpeed(0, 'bytes_per_sec')).toBe('0B');
    expect(formatCompactSpeed(480, 'bytes_per_sec')).toBe('480B');
    expect(formatCompactSpeed(2457, 'bytes_per_sec')).toBe('2.4KB');
    expect(formatCompactSpeed(512 * 1024, 'bytes_per_sec')).toBe('512KB');
    expect(formatCompactSpeed(2 * 1024 ** 2, 'bytes_per_sec')).toBe('2.00MB');
    expect(formatCompactSpeed(128.4 * 1024 ** 2, 'bytes_per_sec')).toBe('128.4MB');
    expect(formatCompactSpeed(1.35 * 1024 ** 3, 'bytes_per_sec')).toBe('1.35GB');
    expect(formatCompactSpeed(0, 'bits_per_sec')).toBe('0b');
    expect(formatCompactSpeed(100, 'bits_per_sec')).toBe('800b');
    expect(formatCompactSpeed(500, 'bits_per_sec')).toBe('4.0Kb');
    expect(formatCompactSpeed(50_000, 'bits_per_sec')).toBe('400Kb');
    expect(formatCompactSpeed(2_000_000, 'bits_per_sec')).toBe('16.0Mb');
    expect(formatCompactSpeed(250_000_000, 'bits_per_sec')).toBe('2.00Gb');
    expect(formatCompactSpeed(null, 'bits_per_sec')).toBe('N/A');
  });

  it('covers all 5 availability labels and vertical position check', () => {
    expect(availabilityLabel('available')).toBe('Available');
    expect(availabilityLabel('unsupported')).toMatch(/Unsupported/i);
    expect(availabilityLabel('unavailable')).toMatch(/Unavailable/i);
    expect(availabilityLabel('permission_denied')).toMatch(/Permission denied/i);
    expect(availabilityLabel('temporarily_failed')).toMatch(/Temporarily failed/i);

    expect(isVerticalPosition('left_edge')).toBe(true);
    expect(isVerticalPosition('right_edge')).toBe(true);
    expect(isVerticalPosition('top_center')).toBe(false);
    expect(isVerticalPosition('custom_floating')).toBe(false);
  });

  it('formats total power watts and signed battery charge/discharge rate', () => {
    expect(formatPowerWatts(45.26)).toBe('45.3 W');
    expect(formatPowerWatts(null)).toBe('N/A');
    expect(formatBatteryRate(38.5)).toBe('+38.5 W');
    expect(formatBatteryRate(-14.2)).toBe('-14.2 W');
    expect(formatBatteryRate(0)).toBe('N/A');
    expect(formatBatteryRate(null)).toBe('N/A');
  });
});
