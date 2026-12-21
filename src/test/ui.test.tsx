import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type HardwareSnapshot } from '../types';
import { I18nProvider } from '../i18n';
import { ProgressRing } from '../notch/ProgressRing';
import { CompactNotch } from '../notch/CompactNotch';
import { ExpandedDashboard } from '../notch/ExpandedDashboard';
import { StudioApp } from '../studio/StudioApp';

const SAMPLE_SNAPSHOT: HardwareSnapshot = {
  timestamp_ms: 1700000000000,
  demo_mode: true,
  lhm_connected: false,
  cpu: {
    model: 'Demo Core Ultra 7',
    physical_cores: 8,
    logical_threads: 16,
    total_usage: { value: 38.4, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    per_core_usage: [20, 40, 60, 30, 50, 15, 70, 25],
    temperature_c: { value: 62.0, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    package_temperature_c: { value: 63.0, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    clock_mhz: { value: 4200, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    base_clock_mhz: { value: 3600, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    max_clock_mhz: { value: 5200, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_watts: { value: 45.0, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
  },
  ram: {
    total_bytes: 32 * 1024 ** 3,
    used_bytes: 16 * 1024 ** 3,
    available_bytes: 16 * 1024 ** 3,
    utilization: { value: 50.0, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    pressure: 'low',
    temperature_c: { value: null, unit: '°C', availability: 'unsupported', source: 'demo', updated_at_ms: 1, error: null },
  },
  gpus: [
    {
      index: 0,
      name: 'Intel UHD Graphics',
      vendor: 'Intel',
      utilization: { value: 24.0, unit: '%', availability: 'available', source: 'pdh', updated_at_ms: 1, error: null },
      temperature_c: { value: null, unit: '°C', availability: 'unavailable', source: 'libre_hardware_monitor', updated_at_ms: 1, error: null },
      memory_utilization: { value: null, unit: '%', availability: 'unavailable', source: 'dxgi', updated_at_ms: 1, error: null },
      vram_used_bytes: { value: null, unit: 'B', availability: 'unavailable', source: 'dxgi', updated_at_ms: 1, error: null },
      vram_total_bytes: { value: 1024 ** 3, unit: 'B', availability: 'available', source: 'dxgi', updated_at_ms: 1, error: null },
      shared_memory_bytes: { value: 8 * 1024 ** 3, unit: 'B', availability: 'available', source: 'dxgi', updated_at_ms: 1, error: null },
      core_clock_mhz: { value: null, unit: 'MHz', availability: 'unavailable', source: 'nvml', updated_at_ms: 1, error: null },
      memory_clock_mhz: { value: null, unit: 'MHz', availability: 'unavailable', source: 'nvml', updated_at_ms: 1, error: null },
      power_watts: { value: null, unit: 'W', availability: 'unavailable', source: 'nvml', updated_at_ms: 1, error: null },
      fan_speed_pct: { value: null, unit: '%', availability: 'unsupported', source: 'nvml', updated_at_ms: 1, error: null },
    },
  ],
  network_interfaces: [
    {
      name: 'Wi-Fi 6E',
      interface_type: 'Wi-Fi',
      connected: true,
      download_bps: { value: 2.5 * 1024 ** 2, unit: 'B/s', availability: 'available', source: 'sysinfo', updated_at_ms: 1, error: null },
      upload_bps: { value: 512 * 1024, unit: 'B/s', availability: 'available', source: 'sysinfo', updated_at_ms: 1, error: null },
      total_downloaded_bytes: 1000,
      total_uploaded_bytes: 500,
      utilization_pct: { value: null, unit: '%', availability: 'unavailable', source: 'sysinfo', updated_at_ms: 1, error: null },
    },
  ],
  drives: [
    {
      mount_point: 'C:\\',
      name: 'OS SSD',
      file_system: 'NTFS',
      total_bytes: 500 * 1024 ** 3,
      used_bytes: 250 * 1024 ** 3,
      free_bytes: 250 * 1024 ** 3,
      usage_pct: { value: 50.0, unit: '%', availability: 'available', source: 'sysinfo', updated_at_ms: 1, error: null },
      read_bps: { value: 1024 * 1024, unit: 'B/s', availability: 'available', source: 'pdh', updated_at_ms: 1, error: null },
      write_bps: { value: 512 * 1024, unit: 'B/s', availability: 'available', source: 'pdh', updated_at_ms: 1, error: null },
      activity_pct: { value: 12.0, unit: '%', availability: 'available', source: 'pdh', updated_at_ms: 1, error: null },
      temperature_c: { value: null, unit: '°C', availability: 'unavailable', source: 'libre_hardware_monitor', updated_at_ms: 1, error: null },
    },
  ],
  system: {
    os_version: 'Windows 11 Pro',
    uptime_seconds: 3660,
    battery_pct: { value: 85, unit: '%', availability: 'available', source: 'win32_api', updated_at_ms: 1, error: null },
    charging: { value: true, unit: '', availability: 'available', source: 'win32_api', updated_at_ms: 1, error: null },
    power_mode: 'AC Power',
    fan_speed_rpm: { value: null, unit: 'RPM', availability: 'unavailable', source: 'libre_hardware_monitor', updated_at_ms: 1, error: null },
    ping_ms: { value: 21, unit: 'ms', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    fps: { value: 60, unit: 'FPS', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_time_remaining_secs: { value: 7200, unit: 's', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_rate_watts: { value: -18.4, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_remaining_wh: { value: 42.0, unit: 'Wh', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_max_wh: { value: 50.0, unit: 'Wh', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
  },
  recent_history: [
    { timestamp_ms: 1, cpu_pct: 30, ram_pct: 48, gpu_pct: 20, cpu_temp_c: 60, gpu_temp_c: null, net_down_bps: 1024, net_up_bps: 512 },
    { timestamp_ms: 2, cpu_pct: 38, ram_pct: 50, gpu_pct: 24, cpu_temp_c: 62, gpu_temp_c: null, net_down_bps: 2048, net_up_bps: 1024 },
  ],
};

describe('ProgressRing', () => {
  it('renders rounded percentage with tabular numeric class', () => {
    render(<ProgressRing label="CPU" value={38.6} color="#38BDF8" />);
    const pct = screen.getByText('39%');
    expect(pct).toBeInTheDocument();
    expect(pct).toHaveClass('telemetry-value');
  });

  it('renders honest N/A when sensor reading is missing', () => {
    render(<ProgressRing label="GPU" value={null} color="#34D399" availability="permission_denied" />);
    expect(screen.getByText('N/A')).toBeInTheDocument();
    expect(screen.getByLabelText(/Permission denied/i)).toBeInTheDocument();
  });
});

describe('CompactNotch', () => {
  it('switches orientation between vertical side edges and horizontal top edge', () => {
    const { rerender } = render(
      <I18nProvider language="en">
        <CompactNotch
          settings={{ ...DEFAULT_SETTINGS, position: 'right_edge' }}
          snapshot={SAMPLE_SNAPSHOT}
          onExpand={vi.fn()}
          onOpenStudio={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId('compact-notch')).toHaveAttribute('data-orientation', 'vertical');

    rerender(
      <I18nProvider language="en">
        <CompactNotch
          settings={{ ...DEFAULT_SETTINGS, position: 'top_center' }}
          snapshot={SAMPLE_SNAPSHOT}
          onExpand={vi.fn()}
          onOpenStudio={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId('compact-notch')).toHaveAttribute('data-orientation', 'horizontal');
  });
});

describe('ExpandedDashboard states', () => {
  it('shows loading skeleton, error recovery, and partial N/A telemetry', () => {
    const baseProps = {
      settings: DEFAULT_SETTINGS,
      onToggleKeepOpen: vi.fn(),
      onOpenStudio: vi.fn(),
      onCollapse: vi.fn(),
      onRetry: vi.fn(),
      onEnableDemo: vi.fn(),
    };

    const { rerender } = render(
      <I18nProvider language="en">
        <ExpandedDashboard {...baseProps} snapshot={null} error={null} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

    rerender(
      <I18nProvider language="en">
        <ExpandedDashboard {...baseProps} snapshot={null} error="IPC timeout" />
      </I18nProvider>,
    );
    expect(screen.getByTestId('expanded-error')).toBeInTheDocument();
    expect(screen.getByText('IPC timeout')).toBeInTheDocument();

    rerender(
      <I18nProvider language="en">
        <ExpandedDashboard {...baseProps} snapshot={SAMPLE_SNAPSHOT} error={null} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('expanded-dashboard')).toBeInTheDocument();
    expect(screen.getByText('Intel UHD Graphics')).toBeInTheDocument();
    expect(screen.getByText('21ms')).toBeInTheDocument();
    expect(screen.getByText(/-18\.4 W · 42\.0\/50 Wh/)).toBeInTheDocument();
    expect(screen.getAllByText('N/A').length).toBeGreaterThan(0);
  });
});

describe('StudioApp bilingual RTL switching', () => {
  it('switches direction to RTL when Persian is selected', () => {
    render(<StudioApp />);
    const faBtn = screen.getByRole('button', { name: 'فارسی' });
    fireEvent.click(faBtn);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
    expect(screen.getByText('استودیو NotchFlow')).toBeInTheDocument();
  });
});
