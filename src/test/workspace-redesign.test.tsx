import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type HardwareSnapshot } from '../types';
import { I18nProvider } from '../i18n';
import { StudioApp } from '../studio/StudioApp';
import { AnalyticsApp } from '../analytics/AnalyticsApp';
import { TickRadialGauge } from '../components/ui/TickRadialGauge';
import { HardwareTopologyCanvas } from '../components/ui/HardwareTopologyCanvas';
import { SensorRulerTable } from '../components/ui/SensorRulerTable';
import { AmberTickArcGauge } from '../components/carbon/AmberTickArcGauge';
import { NotchAiCard } from '../components/carbon/NotchAiCard';

const SNAPSHOT: HardwareSnapshot = {
  timestamp_ms: 1700000000000,
  demo_mode: true,
  lhm_connected: false,
  cpu: {
    model: 'Core Ultra 7',
    physical_cores: 8,
    logical_threads: 16,
    total_usage: { value: 42, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    per_core_usage: [40, 44],
    temperature_c: { value: 64, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    package_temperature_c: { value: 65, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    clock_mhz: { value: 4200, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    base_clock_mhz: { value: 3600, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    max_clock_mhz: { value: 5200, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_watts: { value: 38.5, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
  },
  ram: {
    total_bytes: 32 * 1024 ** 3,
    used_bytes: 16 * 1024 ** 3,
    available_bytes: 16 * 1024 ** 3,
    utilization: { value: 50, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    pressure: 'low',
    temperature_c: { value: null, unit: '°C', availability: 'unsupported', source: 'demo', updated_at_ms: 1, error: null },
  },
  gpus: [
    {
      index: 0,
      name: 'Intel UHD',
      vendor: 'Intel',
      utilization: { value: 28, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      temperature_c: { value: 55, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      memory_utilization: { value: 30, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      vram_used_bytes: { value: 1024 ** 3, unit: 'B', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      vram_total_bytes: { value: 4 * 1024 ** 3, unit: 'B', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      shared_memory_bytes: { value: 8 * 1024 ** 3, unit: 'B', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      core_clock_mhz: { value: 1200, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      memory_clock_mhz: { value: 2400, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      power_watts: { value: 12.0, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      fan_speed_pct: { value: null, unit: '%', availability: 'unsupported', source: 'demo', updated_at_ms: 1, error: null },
    },
  ],
  network_interfaces: [],
  drives: [
    {
      mount_point: 'C:\\',
      name: 'OS NVMe',
      file_system: 'NTFS',
      total_bytes: 512 * 1024 ** 3,
      used_bytes: 256 * 1024 ** 3,
      free_bytes: 256 * 1024 ** 3,
      usage_pct: { value: 50, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      read_bps: { value: 1024 ** 2, unit: 'B/s', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      write_bps: { value: 512 * 1024, unit: 'B/s', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      activity_pct: { value: 8, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      temperature_c: { value: 42, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    },
  ],
  system: {
    os_version: 'Windows 11',
    uptime_seconds: 3600,
    battery_pct: { value: 88, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    charging: { value: true, unit: '', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_mode: 'AC Power',
    fan_speed_rpm: { value: 1600, unit: 'RPM', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    ping_ms: { value: 24, unit: 'ms', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    fps: { value: 60, unit: 'FPS', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_time_remaining_secs: { value: 7200, unit: 's', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_rate_watts: { value: 15.2, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_remaining_wh: { value: 44, unit: 'Wh', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_max_wh: { value: 50, unit: 'Wh', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
  },
  recent_history: [],
};

describe('Workspace Redesign Dual-Colorway Components', () => {
  it('toggles Studio workspace theme independently from notch surface theme', () => {
    const { container } = render(<StudioApp />);
    const root = container.querySelector('.ws-shell');
    expect(root).toHaveClass('dark');
    // Default landing page is full-width Analytics with no side rail
    expect(screen.getByTestId('analytics-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('studio-live-rail')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Switch to Light theme/i }));
    expect(root).toHaveClass('light');

    // Switch to Design page and confirm independent notch surface theme remains Dark
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    expect(screen.getByTestId('design-page')).toBeInTheDocument();
    expect(screen.getByTestId('appearance-tab')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dark' })).toBeInTheDocument();
  });

  it('navigates all 3 unified Studio pages (Analytics, Design, System) cleanly', () => {
    render(<StudioApp />);
    expect(screen.getByTestId('analytics-tab')).toBeInTheDocument();
    expect(screen.getByTestId('hardware-topology-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('analytics-summary')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    expect(screen.getByTestId('design-page')).toBeInTheDocument();
    expect(screen.getByTestId('layout-live-preview')).toBeInTheDocument();
    expect(screen.getByTestId('widget-library')).toBeInTheDocument();
    expect(screen.getByTestId('appearance-tab')).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Studio navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'System' }));
    expect(screen.getByTestId('system-page')).toBeInTheDocument();
    expect(screen.getByTestId('profiles-grid')).toBeInTheDocument();
    expect(screen.getByTestId('behavior-card')).toBeInTheDocument();
  });

  it('renders TickRadialGauge and SensorRulerTable cleanly', () => {
    render(
      <I18nProvider language="en">
        <TickRadialGauge value={74.6} statusLabel="Moderate" subLabel="System Load" />
        <SensorRulerTable
          rows={[
            {
              id: 'cpu',
              label: 'CPU Temp',
              currentText: '64°C',
              peakText: '90°C',
              ratio: 64,
              dotColor: '#fb7185',
              alert: false,
            },
          ]}
          colSensor="Sensor"
          colCurrent="Current"
          colPeak="Peak"
        />
      </I18nProvider>,
    );
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('Moderate')).toBeInTheDocument();
    expect(screen.getByText('CPU Temp')).toBeInTheDocument();
  });

  it('renders HardwareTopologyCanvas and toggles focused node on click', () => {
    const onSelect = vi.fn();
    render(
      <I18nProvider language="en">
        <HardwareTopologyCanvas snapshot={SNAPSHOT} selectedNode="all" onSelectNode={onSelect} />
      </I18nProvider>,
    );
    const cpuNode = screen.getByTestId('topology-node-cpu');
    fireEvent.click(cpuNode);
    expect(onSelect).toHaveBeenCalledWith('cpu');
  });

  it('supports dual theme toggle and RTL layout in redesigned AnalyticsApp', () => {
    const { container } = render(
      <AnalyticsApp initialSettings={DEFAULT_SETTINGS} initialSnapshot={SNAPSHOT} />,
    );
    const root = container.querySelector('.ws-shell');
    expect(root).toHaveClass('dark');
    expect(screen.getByTestId('hardware-topology-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('sensor-ruler-table')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Switch to Light theme/i }));
    expect(root).toHaveClass('light');

    fireEvent.click(screen.getByRole('button', { name: 'فارسی' }));
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('نمای کلی ظرفیت')).toBeInTheDocument();

    fireEvent.click(screen.getByText('سنسورها'));
    expect(screen.getByTestId('widget-sensor-matrix')).toBeInTheDocument();
  });

  it('supports Customize Layout mode (hide, restore, reorder, reset) and sensor filtering in Analytics', () => {
    render(
      <AnalyticsApp
        initialSettings={DEFAULT_SETTINGS}
        initialSnapshot={SNAPSHOT}
      />,
    );

    // Rich Overview widgets rendered by default
    expect(screen.getByTestId('widget-cpu-cores')).toBeInTheDocument();
    expect(screen.getByTestId('widget-storage-memory')).toBeInTheDocument();

    // Enter Customize Layout mode
    fireEvent.click(screen.getByTestId('analytics-customize-btn'));
    expect(screen.getByTestId('analytics-edit-bar')).toBeInTheDocument();

    // Hide CPU Cores widget and verify restore chip appears
    fireEvent.click(screen.getByRole('button', { name: /Hide widget: CPU Cores & Clocks/i }));
    expect(screen.queryByTestId('widget-cpu-cores')).not.toBeInTheDocument();
    expect(screen.getByTestId('restore-widget-cpu_cores')).toBeInTheDocument();

    // Restore CPU Cores widget
    fireEvent.click(screen.getByTestId('restore-widget-cpu_cores'));
    expect(screen.getByTestId('widget-cpu-cores')).toBeInTheDocument();

    // Move Topology widget later, resize width/height (FamiliYar-style pills), and Reset Layout
    fireEvent.click(screen.getByRole('button', { name: /Move down: Hardware Topology/i }));
    fireEvent.click(screen.getByTestId('resize-width-cpu_cores-full'));
    expect(screen.getByTestId('resize-width-cpu_cores-full')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('analytics-widget-cpu_cores')).toHaveClass('lg:col-span-12');
    fireEvent.click(screen.getByTestId('resize-height-cpu_cores-compact'));
    expect(screen.getByTestId('resize-height-cpu_cores-compact')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('analytics-reset-layout-btn'));

    // Exit edit mode and test Sensors view search & zero-gap default order
    fireEvent.click(screen.getByTestId('analytics-customize-btn'));
    fireEvent.click(screen.getByRole('button', { name: 'Sensors' }));
    expect(screen.getByTestId('widget-hardware-specs')).toBeInTheDocument();
    expect(screen.getByTestId('widget-sensor-matrix')).toBeInTheDocument();
    expect(screen.getByTestId('widget-drives-network')).toBeInTheDocument();
    // Verify sensor_matrix (8 cols) and alerts_log (4 cols) sit cleanly together on row 2
    expect(screen.getByTestId('analytics-widget-sensor_matrix')).toHaveClass('lg:col-span-8');
    expect(screen.getByTestId('analytics-widget-drives_network')).toHaveClass('lg:col-span-12');

    const search = screen.getByLabelText('Search sensors...');
    fireEvent.change(search, { target: { value: 'nonexistent-sensor-xyz' } });
    expect(screen.getByText('No sensors match your filter.')).toBeInTheDocument();
  });

  it('switches cleanly between Syntrix skin and Carbon Amber second skin (dark & light)', () => {
    render(<StudioApp />);
    expect(screen.getByTestId('analytics-tab')).toBeInTheDocument();

    // Switch to Carbon Amber skin
    fireEvent.click(screen.getByTestId('skin-switcher-btn'));
    const carbonShell = screen.getByTestId('carbon-shell');
    expect(carbonShell).toHaveClass('skin-carbon', 'dark');
    expect(screen.getByTestId('carbon-analytics-view')).toBeInTheDocument();
    expect(screen.getByTestId('amber-tick-arc-gauge')).toBeInTheDocument();
    expect(screen.getByTestId('notch-ai-card')).toBeInTheDocument();

    // Toggle Carbon Amber light mode (Warm Sand & Ivory)
    fireEvent.click(screen.getByRole('button', { name: /Switch to Light theme/i }));
    expect(carbonShell).toHaveClass('skin-carbon', 'light');

    // Switch back to Syntrix skin
    fireEvent.click(screen.getByTestId('skin-switcher-btn'));
    expect(screen.getByTestId('analytics-tab')).toBeInTheDocument();
  });

  it('renders AmberTickArcGauge and NotchAiCard recommendations', () => {
    const onApply = vi.fn();
    render(
      <I18nProvider language="en">
        <AmberTickArcGauge value={64.2} unit="°C" label="Peak Thermal" />
        <NotchAiCard
          snapshot={{
            ...SNAPSHOT,
            cpu: {
              ...SNAPSHOT.cpu,
              temperature_c: { ...SNAPSHOT.cpu.temperature_c, value: 86 },
            },
          }}
          demoMode={false}
          onToggleDemo={vi.fn()}
          onApplySuggestedProfile={onApply}
        />
      </I18nProvider>,
    );
    expect(screen.getByText('64.2°C')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Apply · temperature/i }));
    expect(onApply).toHaveBeenCalledWith('temperature');
  });
});
