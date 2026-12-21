import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_SETTINGS,
  type HardwareSnapshot,
  type RamCleanResult,
} from '../types';
import { I18nProvider } from '../i18n';
import { CompactNotch } from '../notch/CompactNotch';
import { ExpandedDashboard } from '../notch/ExpandedDashboard';
import { NotchApp } from '../notch/NotchApp';
import { BehaviorTab } from '../studio/BehaviorTab';

function makeSnapshot(ramPct = 50): HardwareSnapshot {
  const reading = <T,>(value: T, unit: string) => ({
    value,
    unit,
    availability: 'available' as const,
    source: 'demo' as const,
    updated_at_ms: Date.now(),
    error: null,
  });

  return {
    timestamp_ms: Date.now(),
    demo_mode: true,
    lhm_connected: false,
    cpu: {
      model: 'Test CPU',
      physical_cores: 8,
      logical_threads: 16,
      total_usage: reading(32, '%'),
      per_core_usage: [20, 40, 30, 35],
      temperature_c: reading(55, '°C'),
      package_temperature_c: reading(56, '°C'),
      clock_mhz: reading(3800, 'MHz'),
      base_clock_mhz: reading(3200, 'MHz'),
      max_clock_mhz: reading(4800, 'MHz'),
      power_watts: reading(45, 'W'),
    },
    ram: {
      total_bytes: 32 * 1024 ** 3,
      used_bytes: Math.round((ramPct / 100) * 32 * 1024 ** 3),
      available_bytes: Math.round(((100 - ramPct) / 100) * 32 * 1024 ** 3),
      utilization: reading(ramPct, '%'),
      pressure: ramPct >= 85 ? 'high' : 'low',
      temperature_c: {
        value: null,
        unit: '°C',
        availability: 'unsupported',
        source: 'win32_api',
        updated_at_ms: Date.now(),
        error: null,
      },
    },
    gpus: [],
    network_interfaces: [],
    drives: [],
    system: {
      os_version: 'Windows 11',
      uptime_seconds: 3600,
      battery_pct: reading(88, '%'),
      charging: reading(true, ''),
      power_mode: 'Balanced',
      fan_speed_rpm: reading(1400, 'RPM'),
      ping_ms: reading(18, 'ms'),
      fps: reading(120, 'fps'),
      battery_time_remaining_secs: reading(7200, 's'),
      battery_rate_watts: reading(12, 'W'),
      battery_remaining_wh: reading(48, 'Wh'),
      battery_max_wh: reading(60, 'Wh'),
    },
    recent_history: [],
  };
}

const sampleResult: RamCleanResult = {
  before_used_bytes: 16 * 1024 ** 3,
  after_used_bytes: Math.round(14.8 * 1024 ** 3),
  freed_bytes: Math.round(1.2 * 1024 ** 3),
  trimmed_processes: 14,
  standby_purged: false,
  elevated: false,
  duration_ms: 95,
  triggered_by: 'manual',
  timestamp_ms: Date.now(),
};

describe('RAM clean interaction & feedback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('triggers RAM clean on single click without expanding CompactNotch', () => {
    const onExpand = vi.fn();
    const onCleanRam = vi.fn();
    render(
      <I18nProvider language="en">
        <CompactNotch
          settings={DEFAULT_SETTINGS}
          snapshot={makeSnapshot(50)}
          layout={DEFAULT_LAYOUTS[0]}
          onExpand={onExpand}
          onCleanRam={onCleanRam}
          onOpenStudio={vi.fn()}
        />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId('ram-clean-trigger'));
    expect(onCleanRam).toHaveBeenCalledTimes(1);
    expect(onExpand).not.toHaveBeenCalled();

    // Clicking another widget (CPU) still expands the notch
    fireEvent.click(screen.getByTestId('widget-cpu_usage'));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it('shows freed bytes feedback, disables during cleaning/cooldown, and clears after 3s', () => {
    vi.useFakeTimers();
    render(<NotchApp />);

    const trigger = screen.getByTestId('ram-clean-trigger');
    expect(trigger).not.toBeDisabled();

    // Single click cleans RAM and keeps Notch compact (does not expand)
    act(() => {
      fireEvent.click(trigger);
    });
    expect(screen.queryByTestId('expanded-loading')).not.toBeInTheDocument();
    expect(screen.queryByTestId('expanded-dashboard')).not.toBeInTheDocument();
    expect(screen.getByTestId('ram-clean-trigger')).toBeDisabled();
    expect(screen.getByText('-1.2 GB')).toBeInTheDocument();

    // After 3s feedback clears, cooldown remains active until 5s
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('-1.2 GB')).not.toBeInTheDocument();
    expect(screen.getByTestId('ram-clean-trigger')).toBeDisabled();

    // After total 5s cooldown clears and button re-enables
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('ram-clean-trigger')).not.toBeDisabled();
  });

  it('shows Optimized label when freed bytes are under 1 MB', () => {
    render(
      <I18nProvider language="en">
        <CompactNotch
          settings={DEFAULT_SETTINGS}
          snapshot={makeSnapshot(50)}
          layout={DEFAULT_LAYOUTS[0]}
          ramCleanState={{
            cleaning: false,
            cooldownActive: true,
            lastResult: { ...sampleResult, freed_bytes: 0 },
          }}
          onExpand={vi.fn()}
          onCleanRam={vi.fn()}
          onOpenStudio={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByText('Optimized')).toBeInTheDocument();
    expect(screen.getByTestId('ram-clean-trigger')).toBeDisabled();
  });

  it('triggers RAM clean and displays freed badge in ExpandedDashboard', () => {
    const onCleanRam = vi.fn();
    render(
      <I18nProvider language="en">
        <ExpandedDashboard
          settings={DEFAULT_SETTINGS}
          snapshot={makeSnapshot(68)}
          error={null}
          ramCleanState={{
            cleaning: false,
            cooldownActive: false,
            lastResult: sampleResult,
          }}
          onCleanRam={onCleanRam}
          onToggleKeepOpen={vi.fn()}
          onOpenStudio={vi.fn()}
          onCollapse={vi.fn()}
          onRetry={vi.fn()}
          onEnableDemo={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByTestId('expanded-ram-clean-badge')).toHaveTextContent('-1.2 GB');
    fireEvent.click(screen.getByTestId('expanded-ram-clean-btn'));
    expect(onCleanRam).toHaveBeenCalledTimes(1);
  });

  it('disables auto-clean slider and cooldown controls until enabled in BehaviorTab', () => {
    const onPatch = vi.fn();
    const { rerender } = render(
      <I18nProvider language="en">
        <BehaviorTab settings={DEFAULT_SETTINGS} onPatch={onPatch} />
      </I18nProvider>,
    );

    const toggle = screen.getByLabelText(/Enable Automatic RAM Cleanup/i);
    const slider = screen.getByLabelText(/Trigger Threshold/i);
    expect(slider).toBeDisabled();

    fireEvent.click(toggle);
    expect(onPatch).toHaveBeenCalledWith({ ram_auto_clean_enabled: true });

    rerender(
      <I18nProvider language="en">
        <BehaviorTab
          settings={{ ...DEFAULT_SETTINGS, ram_auto_clean_enabled: true }}
          onPatch={onPatch}
        />
      </I18nProvider>,
    );

    const enabledSlider = screen.getByLabelText(/Trigger Threshold/i);
    expect(enabledSlider).not.toBeDisabled();
    fireEvent.change(enabledSlider, { target: { value: '90' } });
    expect(onPatch).toHaveBeenCalledWith({ ram_auto_clean_threshold_pct: 90 });

    fireEvent.click(screen.getByRole('button', { name: '300s' }));
    expect(onPatch).toHaveBeenCalledWith({ ram_auto_clean_cooldown_secs: 300 });
  });
});
