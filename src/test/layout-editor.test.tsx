import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_SETTINGS,
  WIDGET_CATALOG,
  type HardwareSnapshot,
  type NotchLayout,
} from '../types';
import { I18nProvider } from '../i18n';
import { WidgetRenderer } from '../notch/WidgetRenderer';
import { CompactNotch } from '../notch/CompactNotch';
import { LayoutEditorTab } from '../studio/LayoutEditorTab';

const SNAPSHOT: HardwareSnapshot = {
  timestamp_ms: 1700000000000,
  demo_mode: true,
  lhm_connected: false,
  cpu: {
    model: 'Demo CPU',
    physical_cores: 8,
    logical_threads: 16,
    total_usage: { value: 45, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    per_core_usage: [30, 50],
    temperature_c: { value: 60, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    package_temperature_c: { value: 62, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    clock_mhz: { value: 4100, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    base_clock_mhz: { value: 3600, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    max_clock_mhz: { value: 5000, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_watts: { value: 38, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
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
      name: 'Demo RTX',
      vendor: 'NVIDIA',
      utilization: { value: 55, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      temperature_c: { value: 58, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      memory_utilization: { value: 40, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      vram_used_bytes: { value: 4 * 1024 ** 3, unit: 'B', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      vram_total_bytes: { value: 12 * 1024 ** 3, unit: 'B', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      shared_memory_bytes: { value: 8 * 1024 ** 3, unit: 'B', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      core_clock_mhz: { value: 1950, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      memory_clock_mhz: { value: 10501, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      power_watts: { value: 110, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      fan_speed_pct: { value: 42, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    },
  ],
  network_interfaces: [
    {
      name: 'Wi-Fi',
      interface_type: 'Wi-Fi',
      connected: true,
      download_bps: { value: 3 * 1024 ** 2, unit: 'B/s', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      upload_bps: { value: 512 * 1024, unit: 'B/s', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      total_downloaded_bytes: 1000,
      total_uploaded_bytes: 500,
      utilization_pct: { value: 20, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    },
  ],
  drives: [
    {
      mount_point: 'C:\\',
      name: 'SSD',
      file_system: 'NTFS',
      total_bytes: 500 * 1024 ** 3,
      used_bytes: 250 * 1024 ** 3,
      free_bytes: 250 * 1024 ** 3,
      usage_pct: { value: 50, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      read_bps: { value: 12 * 1024 ** 2, unit: 'B/s', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      write_bps: { value: 4 * 1024 ** 2, unit: 'B/s', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      activity_pct: { value: 15, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
      temperature_c: { value: 40, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    },
  ],
  system: {
    os_version: 'Windows 11',
    uptime_seconds: 7200,
    battery_pct: { value: 88, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    charging: { value: true, unit: '', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_mode: 'AC Power',
    fan_speed_rpm: { value: 1450, unit: 'RPM', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    ping_ms: { value: 19, unit: 'ms', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    fps: { value: 120, unit: 'FPS', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_time_remaining_secs: { value: 13500, unit: 's', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_rate_watts: { value: 38.5, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_remaining_wh: { value: 47.6, unit: 'Wh', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_max_wh: { value: 56.0, unit: 'Wh', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
  },
  recent_history: [],
};

function ControlledEditor({ language = 'en' }: { language?: 'en' | 'fa' }) {
  const [layouts, setLayouts] = useState<NotchLayout[]>(DEFAULT_LAYOUTS);
  const [activeId, setActiveId] = useState<string>('minimal');
  const active = layouts.find((l) => l.id === activeId) ?? layouts[0];

  return (
    <I18nProvider language={language} applyDocumentDir>
      <LayoutEditorTab
        settings={DEFAULT_SETTINGS}
        snapshot={SNAPSHOT}
        layouts={layouts}
        activeLayout={active}
        onSelectLayout={setActiveId}
        onSaveLayout={(next) =>
          setLayouts((prev) =>
            prev.some((l) => l.id === next.id)
              ? prev.map((l) => (l.id === next.id ? next : l))
              : [...prev, next],
          )
        }
        onDeleteLayout={(id) => {
          setLayouts((prev) => prev.filter((l) => l.id !== id));
          setActiveId('default');
        }}
      />
    </I18nProvider>
  );
}

describe('WidgetRenderer (all 17 widgets)', () => {
  it('renders every catalog widget with live data and honest N/A without snapshot', () => {
    expect(WIDGET_CATALOG).toHaveLength(17);
    for (const entry of WIDGET_CATALOG) {
      const { unmount } = render(
        <WidgetRenderer
          item={{
            id: `w-${entry.type}`,
            widget_type: entry.type,
            size: 'md',
            style: entry.defaultStyle,
            accent_color: null,
            show_icon: true,
            show_label: true,
            show_secondary: false,
          }}
          settings={DEFAULT_SETTINGS}
          snapshot={SNAPSHOT}
          vertical={false}
        />,
      );
      expect(screen.getByTestId(`widget-${entry.type}`)).toBeInTheDocument();
      unmount();

      const naRender = render(
        <WidgetRenderer
          item={{
            id: `w-na-${entry.type}`,
            widget_type: entry.type,
            size: 'sm',
            style: 'value',
            accent_color: null,
            show_icon: true,
            show_label: true,
            show_secondary: false,
          }}
          settings={DEFAULT_SETTINGS}
          snapshot={null}
          vertical
        />,
      );
      expect(naRender.getByText('N/A')).toBeInTheDocument();
      naRender.unmount();
    }
  });
});

describe('CompactNotch layout orientation & empty state', () => {
  it('respects explicit layout orientation and renders empty prompt when no widgets exist', () => {
    const emptyLayout: NotchLayout = {
      ...DEFAULT_LAYOUTS[0],
      id: 'empty',
      widgets: [],
      orientation: 'horizontal',
    };
    const { rerender } = render(
      <I18nProvider language="en">
        <CompactNotch
          settings={{ ...DEFAULT_SETTINGS, position: 'right_edge' }}
          snapshot={SNAPSHOT}
          layout={emptyLayout}
          onExpand={() => {}}
          onOpenStudio={() => {}}
        />
      </I18nProvider>,
    );
    expect(screen.getByText('No indicators enabled.')).toBeInTheDocument();

    rerender(
      <I18nProvider language="en">
        <CompactNotch
          settings={{ ...DEFAULT_SETTINGS, position: 'right_edge' }}
          snapshot={SNAPSHOT}
          layout={{ ...DEFAULT_LAYOUTS[1], orientation: 'horizontal' }}
          onExpand={() => {}}
          onOpenStudio={() => {}}
        />
      </I18nProvider>,
    );
    expect(screen.getByTestId('compact-notch')).toHaveAttribute('data-orientation', 'horizontal');
  });
});

describe('LayoutEditorTab interactions', () => {
  it('adds, reorders, customizes, deletes widgets, creates new layout, and updates live preview', () => {
    render(<ControlledEditor />);
    const lib = screen.getByTestId('widget-library');
    const preview = screen.getByTestId('layout-live-preview');

    // Add Ping widget from library
    fireEvent.click(within(lib).getByRole('button', { name: /Ping \/ Latency/i }));
    expect(within(preview).getByTestId('widget-ping')).toBeInTheDocument();

    // Change orientation to vertical and check preview sync
    fireEvent.change(screen.getByLabelText('Orientation'), { target: { value: 'vertical' } });
    expect(within(preview).getByTestId('compact-notch')).toHaveAttribute('data-orientation', 'vertical');

    // Reorder selected widget (Ping) up once
    const list = screen.getByTestId('active-widget-list');
    const upButtons = within(list).getAllByRole('button', { name: 'Move Up' });
    fireEvent.click(upButtons[2]);
    expect(within(list).getAllByText(/Ping \/ Latency/i).length).toBeGreaterThan(0);

    // Create a new layout
    fireEvent.click(screen.getByRole('button', { name: /New/i }));
    expect(screen.getByLabelText('Layout Name')).toHaveValue('Custom 4');

    // Remove a widget
    const removeButtons = within(screen.getByTestId('active-widget-list')).getAllByRole('button', {
      name: 'Remove',
    });
    fireEvent.click(removeButtons[0]);
    expect(screen.getByText(/Active Widgets \(1\/17\)/)).toBeInTheDocument();
  });

  it('supports Persian RTL labels in LayoutEditorTab', () => {
    render(<ControlledEditor language="fa" />);
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('پیش‌نمایش زنده')).toBeInTheDocument();
    expect(screen.getByText('کتابخانه ویجت‌ها (۱۷)')).toBeInTheDocument();
  });
});
