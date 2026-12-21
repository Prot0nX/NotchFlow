import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type AnalyticsPayload } from '../types';
import { AnalyticsApp } from '../analytics/AnalyticsApp';

const SAMPLE_PAYLOAD: AnalyticsPayload = {
  range: 'five_min',
  retention_hours: 24,
  history_enabled: true,
  points: [
    {
      timestamp_ms: 1700000000000,
      cpu_pct: 32,
      ram_pct: 58,
      gpu_pct: 24,
      cpu_temp_c: null,
      gpu_temp_c: null,
      net_down_bps: 2 * 1024 ** 2,
      net_up_bps: 512 * 1024,
    },
    {
      timestamp_ms: 1700000005000,
      cpu_pct: 48,
      ram_pct: 62,
      gpu_pct: 36,
      cpu_temp_c: null,
      gpu_temp_c: null,
      net_down_bps: 4 * 1024 ** 2,
      net_up_bps: 1024 ** 2,
    },
  ],
  summary: {
    sample_count: 2,
    avg_cpu_pct: 40,
    max_cpu_pct: 48,
    avg_ram_pct: 60,
    max_ram_pct: 62,
    avg_gpu_pct: 30,
    max_gpu_pct: 36,
    max_cpu_temp_c: null,
    max_gpu_temp_c: null,
    peak_net_down_bps: 4 * 1024 ** 2,
    peak_net_up_bps: 1024 ** 2,
  },
};

describe('AnalyticsApp', () => {
  it('renders 5 time ranges, summary KPIs, and thermal hint when temps are unavailable', () => {
    render(<AnalyticsApp initialSettings={DEFAULT_SETTINGS} initialPayload={SAMPLE_PAYLOAD} />);

    for (const label of ['1m', '5m', '30m', '1h', '24h']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }

    const summary = screen.getByTestId('analytics-summary');
    expect(within(summary).getByText('40.0%')).toBeInTheDocument();
    expect(within(summary).getByText('60.0%')).toBeInTheDocument();
    expect(within(summary).getByText('30.0%')).toBeInTheDocument();

    // Temperature chart explicitly shows honest unavailable hint
    expect(
      screen.getByText(/Temperature data requires NVML or optional LibreHardwareMonitor bridge/i),
    ).toBeInTheDocument();

    // Switch active time-range tab
    const dayTab = screen.getByRole('tab', { name: '24h' });
    fireEvent.click(dayTab);
    expect(dayTab).toHaveAttribute('aria-selected', 'true');
  });

  it('requires two-step confirmation before clearing history and shows empty state afterwards', () => {
    render(<AnalyticsApp initialSettings={DEFAULT_SETTINGS} initialPayload={SAMPLE_PAYLOAD} />);

    fireEvent.click(screen.getByRole('button', { name: /Clear History/i }));
    expect(screen.getByRole('button', { name: /Confirm Clear/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Clear/i }));

    // Switch to 3x2 Charts view to verify all detailed charts show empty state
    fireEvent.click(screen.getByRole('button', { name: 'Charts' }));
    expect(screen.getAllByText(/No historical samples recorded/i).length).toBeGreaterThanOrEqual(5);
  });

  it('switches to Persian RTL layout cleanly', () => {
    render(<AnalyticsApp initialSettings={DEFAULT_SETTINGS} initialPayload={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'فارسی' }));
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('fa');
    expect(screen.getByText('تحلیل و تاریخچه NotchFlow')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '۲۴ ساعت' })).toBeInTheDocument();
  });
});
