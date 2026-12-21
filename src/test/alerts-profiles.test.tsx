import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_PROFILES,
  DEFAULT_SETTINGS,
  type AlertEvent,
  type HardwareSnapshot,
  type NotchProfile,
} from '../types';
import { I18nProvider } from '../i18n';
import { AlertsTab } from '../studio/AlertsTab';
import { ProfilesTab } from '../studio/ProfilesTab';
import { ExpandedDashboard } from '../notch/ExpandedDashboard';

const TEST_ALERT: AlertEvent = {
  id: 'a1',
  rule_id: 'rule-cpu-temp',
  metric: 'cpu_temp',
  severity: 'critical',
  current_value: 94.0,
  threshold: 92.0,
  unit: '°C',
  title: 'NotchFlow Critical: CPU Temperature',
  message: 'CPU Temperature reached 94.0°C (threshold 92.0°C).',
  temp_expand_notch: true,
  duration_secs: 6,
  triggered_at_ms: 1700000000000,
};

const MIN_SNAPSHOT: HardwareSnapshot = {
  timestamp_ms: 1700000000000,
  demo_mode: true,
  lhm_connected: false,
  cpu: {
    model: 'Demo CPU',
    physical_cores: 8,
    logical_threads: 16,
    total_usage: { value: 50, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    per_core_usage: [50, 50],
    temperature_c: { value: 94, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    package_temperature_c: { value: 95, unit: '°C', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    clock_mhz: { value: 4200, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    base_clock_mhz: { value: 3600, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    max_clock_mhz: { value: 5000, unit: 'MHz', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_watts: { value: 45, unit: 'W', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
  },
  ram: {
    total_bytes: 16 * 1024 ** 3,
    used_bytes: 8 * 1024 ** 3,
    available_bytes: 8 * 1024 ** 3,
    utilization: { value: 50, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    pressure: 'low',
    temperature_c: { value: null, unit: '°C', availability: 'unsupported', source: 'demo', updated_at_ms: 1, error: null },
  },
  gpus: [],
  network_interfaces: [],
  drives: [],
  system: {
    os_version: 'Windows 11',
    uptime_seconds: 1200,
    battery_pct: { value: 90, unit: '%', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    charging: { value: true, unit: '', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    power_mode: 'AC Power',
    fan_speed_rpm: { value: null, unit: 'RPM', availability: 'unavailable', source: 'demo', updated_at_ms: 1, error: null },
    ping_ms: { value: 20, unit: 'ms', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    fps: { value: 60, unit: 'FPS', availability: 'available', source: 'demo', updated_at_ms: 1, error: null },
    battery_time_remaining_secs: { value: null, unit: 's', availability: 'unavailable', source: 'demo', updated_at_ms: 1, error: null },
    battery_rate_watts: { value: null, unit: 'W', availability: 'unavailable', source: 'demo', updated_at_ms: 1, error: null },
    battery_remaining_wh: { value: null, unit: 'Wh', availability: 'unavailable', source: 'demo', updated_at_ms: 1, error: null },
    battery_max_wh: { value: null, unit: 'Wh', availability: 'unavailable', source: 'demo', updated_at_ms: 1, error: null },
  },
  recent_history: [],
};

function ControlledProfiles({ language = 'en' }: { language?: 'en' | 'fa' }) {
  const [profiles, setProfiles] = useState<NotchProfile[]>(DEFAULT_PROFILES);
  const [activeId, setActiveId] = useState('custom');

  return (
    <I18nProvider language={language} applyDocumentDir>
      <ProfilesTab
        settings={{ ...DEFAULT_SETTINGS, active_profile_id: activeId }}
        activeLayout={DEFAULT_LAYOUTS[0]}
        profiles={profiles}
        onApplyProfile={setActiveId}
        onSaveProfile={(p) => setProfiles((prev) => [...prev, p])}
        onDeleteProfile={(id) => setProfiles((prev) => prev.filter((p) => p.id !== id))}
        onExportJson={async (id) => {
          const p = profiles.find((x) => x.id === id);
          return JSON.stringify({ schema_version: 1, exported_at_ms: 1, profile: p }, null, 2);
        }}
        onImportJson={async (raw) => {
          const parsed = JSON.parse(raw);
          if (parsed?.schema_version !== 1 || !parsed?.profile?.name) {
            throw new Error('Invalid profile JSON schema');
          }
          const imported: NotchProfile = { ...parsed.profile, id: 'imported-1', is_builtin: false };
          setProfiles((prev) => [...prev, imported]);
          return imported;
        }}
      />
    </I18nProvider>
  );
}

describe('AlertsTab & Notch Alert Banner', () => {
  it('renders 6 alert rules, recent log, and fires test alert callback', () => {
    const onTest = vi.fn();
    const onClear = vi.fn();
    render(
      <I18nProvider language="en">
        <AlertsTab
          alerts={DEFAULT_SETTINGS.alerts}
          recentAlerts={[TEST_ALERT]}
          onChange={vi.fn()}
          onTestAlert={onTest}
          onClearRecent={onClear}
        />
      </I18nProvider>,
    );

    expect(screen.getByText('CPU Temperature (°C)')).toBeInTheDocument();
    expect(screen.getByText('Disk Free Space Low (%)')).toBeInTheDocument();
    expect(screen.getByTestId('recent-alerts-list')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Send Test Alert/i }));
    expect(onTest).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Clear Log/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('displays dismissible critical alert banner inside ExpandedDashboard', () => {
    const onDismiss = vi.fn();
    render(
      <I18nProvider language="en">
        <ExpandedDashboard
          settings={DEFAULT_SETTINGS}
          snapshot={MIN_SNAPSHOT}
          error={null}
          activeAlert={TEST_ALERT}
          onDismissAlert={onDismiss}
          onToggleKeepOpen={vi.fn()}
          onOpenStudio={vi.fn()}
          onCollapse={vi.fn()}
          onRetry={vi.fn()}
          onEnableDemo={vi.fn()}
        />
      </I18nProvider>,
    );

    const banner = screen.getByTestId('notch-alert-banner');
    expect(within(banner).getByText(/NotchFlow Critical: CPU Temperature/)).toBeInTheDocument();
    fireEvent.click(within(banner).getByRole('button', { name: /Dismiss/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('ProfilesTab', () => {
  it('displays all 7 preset profiles, exports/imports JSON, and rejects malformed JSON', async () => {
    render(<ControlledProfiles />);
    const grid = screen.getByTestId('profiles-grid');
    expect(within(grid).getAllByRole('button', { name: 'Apply' })).toHaveLength(7);

    // Export Gaming JSON
    fireEvent.click(screen.getByRole('button', { name: /Export JSON Gaming/i }));
    const textarea = screen.getByPlaceholderText(/Paste exported NotchFlow/i) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(textarea.value).toContain('"schema_version": 1');
    });

    // Reject bad JSON
    fireEvent.change(textarea, { target: { value: '{broken' } });
    fireEvent.click(screen.getByRole('button', { name: /Import JSON/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    // Save custom profile
    fireEvent.change(screen.getByPlaceholderText(/Profile name/i), { target: { value: 'Streaming' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile/i }));
    expect(within(grid).getByText('Streaming')).toBeInTheDocument();
  });

  it('supports Persian RTL mode in ProfilesTab', () => {
    render(<ControlledProfiles language="fa" />);
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('پروفایل‌ها و پیش‌تنظیم‌ها')).toBeInTheDocument();
  });
});
