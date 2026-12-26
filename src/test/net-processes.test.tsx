import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LAYOUTS,
  DEFAULT_SETTINGS,
  type NetworkProcessSnapshot,
} from '../types';
import { I18nProvider } from '../i18n';
import { CompactNotch } from '../notch/CompactNotch';
import {
  NetworkProcessPopover,
  sortNetworkProcesses,
} from '../notch/NetworkProcessPopover';
import { NotchApp } from '../notch/NotchApp';
import { BehaviorTab } from '../studio/BehaviorTab';
import { AnalyticsApp } from '../analytics/AnalyticsApp';
import { NetworkProcessesPanel } from '../components/analytics/NetworkProcessesPanel';

function makeProcessSnapshot(overrides?: Partial<NetworkProcessSnapshot>): NetworkProcessSnapshot {
  return {
    elevated: true,
    etw_active: true,
    processes: [
      {
        app_key: 'c:\\apps\\steam.exe',
        display_name: 'Steam',
        exe_name: 'steam.exe',
        exe_path: 'C:\\Apps\\steam.exe',
        pids: [1001],
        download_bps: 5_000_000,
        upload_bps: 50_000,
        total_download_bytes: 200_000_000,
        total_upload_bytes: 10_000_000,
        active_connections: 6,
        is_protected: false,
        is_blocked: false,
      },
      {
        app_key: 'c:\\apps\\chrome.exe',
        display_name: 'Chrome',
        exe_name: 'chrome.exe',
        exe_path: 'C:\\Apps\\chrome.exe',
        pids: [2001, 2002, 2003],
        download_bps: 1_000_000,
        upload_bps: 300_000,
        total_download_bytes: 800_000_000,
        total_upload_bytes: 90_000_000,
        active_connections: 18,
        is_protected: false,
        is_blocked: false,
      },
      {
        app_key: 'c:\\windows\\system32\\svchost.exe',
        display_name: 'Svchost',
        exe_name: 'svchost.exe',
        exe_path: 'C:\\Windows\\System32\\svchost.exe',
        pids: [400, 401],
        download_bps: 10_000,
        upload_bps: 2_000,
        total_download_bytes: 5_000_000,
        total_upload_bytes: 1_000_000,
        active_connections: 4,
        is_protected: true,
        is_blocked: false,
      },
    ],
    blocked_apps: [],
    timestamp_ms: Date.now(),
    ...overrides,
  };
}

describe('NetworkProcessPopover & DN/UP widget integration', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it('sorts processes by total vs live and download vs upload', () => {
    const snap = makeProcessSnapshot();

    const dnTotal = sortNetworkProcesses(snap.processes, 'download', 'total', true);
    expect(dnTotal.map((p) => p.exe_name)).toEqual(['chrome.exe', 'steam.exe', 'svchost.exe']);

    const dnLive = sortNetworkProcesses(snap.processes, 'download', 'live', true);
    expect(dnLive.map((p) => p.exe_name)).toEqual(['steam.exe', 'chrome.exe', 'svchost.exe']);

    const upTotal = sortNetworkProcesses(snap.processes, 'upload', 'total', true);
    expect(upTotal[0].exe_name).toBe('chrome.exe');

    const nonElevated = sortNetworkProcesses(snap.processes, 'download', 'total', false);
    expect(nonElevated[0].exe_name).toBe('chrome.exe'); // 18 connections
  });

  it('fires hover callback with download/upload direction on net widgets', () => {
    const onNetWidgetHover = vi.fn();
    render(
      <I18nProvider language="en">
        <CompactNotch
          settings={DEFAULT_SETTINGS}
          snapshot={null}
          layout={DEFAULT_LAYOUTS[0]}
          onNetWidgetHover={onNetWidgetHover}
          onExpand={vi.fn()}
          onOpenStudio={vi.fn()}
        />
      </I18nProvider>,
    );

    const dn = screen.getByTestId('widget-net_down');
    const up = screen.getByTestId('widget-net_up');

    fireEvent.mouseEnter(dn);
    expect(onNetWidgetHover).toHaveBeenLastCalledWith('download');
    fireEvent.mouseLeave(dn);
    expect(onNetWidgetHover).toHaveBeenLastCalledWith(null);

    fireEvent.mouseEnter(up);
    expect(onNetWidgetHover).toHaveBeenLastCalledWith('upload');
  });

  it('opens popover on DN hover and pauses expand_on_hover in NotchApp', () => {
    vi.useFakeTimers();
    render(<NotchApp />);

    const shell = screen.getByTestId('notch-shell');
    const dn = screen.getByTestId('widget-net_down');

    fireEvent.mouseEnter(dn);
    fireEvent.mouseEnter(shell);

    expect(screen.getByTestId('network-process-popover')).toHaveAttribute(
      'data-direction',
      'download',
    );

    act(() => {
      vi.advanceTimersByTime(600);
    });
    // Compact notch stays visible instead of expanding to dashboard.
    expect(screen.getByTestId('compact-notch')).toBeInTheDocument();
    expect(screen.getByTestId('network-process-popover')).toBeInTheDocument();
  });

  it('enforces 2-click inline kill confirmation, disables actions on protected apps, and toggles sort mode', async () => {
    const invokeMock = vi.fn(async (cmd: string, _args?: Record<string, unknown>) => {
      if (cmd === 'get_network_processes') return makeProcessSnapshot();
      return { success: true, message: 'ok', affected_pids: 3, dropped_connections: 0, firewall_applied: false };
    });
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = { invoke: invokeMock };

    render(
      <I18nProvider language="en">
        <NetworkProcessPopover
          open
          direction="download"
          position="right_edge"
          anchorRect={{ left: 300, top: 100, right: 380, bottom: 260, width: 80, height: 160 }}
          viewportSize={{ width: 380, height: 640 }}
          networkUnit="bytes_per_sec"
          demoMode={false}
          onMouseEnter={vi.fn()}
          onMouseLeave={vi.fn()}
          onDirectionChange={vi.fn()}
          onHitRectChange={vi.fn()}
        />
      </I18nProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('net-proc-row-chrome.exe')).toBeInTheDocument());

    // Default sort mode is total
    const popover = screen.getByTestId('network-process-popover');
    expect(popover).toHaveAttribute('data-sort-mode', 'total');
    fireEvent.click(screen.getByTestId('net-sort-live'));
    expect(popover).toHaveAttribute('data-sort-mode', 'live');

    // Protected process has disabled buttons
    expect(screen.getByTestId('net-kill-svchost.exe')).toBeDisabled();
    expect(screen.getByTestId('net-disconnect-svchost.exe')).toBeDisabled();

    // First click on Kill shows inline confirmation without invoking backend kill
    const chromeKill = screen.getByTestId('net-kill-chrome.exe');
    fireEvent.click(chromeKill);
    expect(chromeKill).toHaveTextContent('Confirm?');
    expect(invokeMock).not.toHaveBeenCalledWith('kill_network_process', expect.anything());

    // Second click executes kill
    fireEvent.click(chromeKill);
    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          ([cmd, args]) => cmd === 'kill_network_process' && args?.appKey === 'c:\\apps\\chrome.exe',
        ),
      ).toBe(true),
    );

    // Disconnect executes immediately (1 click, reversible)
    fireEvent.click(screen.getByTestId('net-disconnect-steam.exe'));
    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          ([cmd, args]) =>
            cmd === 'disconnect_network_process' && args?.appKey === 'c:\\apps\\steam.exe',
        ),
      ).toBe(true),
    );
  });

  it('shows admin banner when non-elevated and renders blocked apps with unblock button', async () => {
    const blockedEntry = {
      app_key: 'c:\\apps\\discord.exe',
      display_name: 'Discord',
      exe_name: 'discord.exe',
      exe_path: 'C:\\Apps\\discord.exe',
      pids: [],
      download_bps: 0,
      upload_bps: 0,
      total_download_bytes: 0,
      total_upload_bytes: 0,
      active_connections: 0,
      is_protected: false,
      is_blocked: true,
    };

    const invokeMock = vi.fn(async (cmd: string, _args?: Record<string, unknown>) => {
      if (cmd === 'get_network_processes') {
        return makeProcessSnapshot({
          elevated: false,
          etw_active: false,
          blocked_apps: [blockedEntry],
        });
      }
      return { success: true, message: 'ok', affected_pids: 0, dropped_connections: 0, firewall_applied: false };
    });
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = { invoke: invokeMock };

    render(
      <I18nProvider language="en">
        <NetworkProcessPopover
          open
          direction="upload"
          position="left_edge"
          anchorRect={{ left: 0, top: 100, right: 80, bottom: 260, width: 80, height: 160 }}
          viewportSize={{ width: 380, height: 640 }}
          networkUnit="bytes_per_sec"
          demoMode={false}
          onMouseEnter={vi.fn()}
          onMouseLeave={vi.fn()}
          onDirectionChange={vi.fn()}
          onHitRectChange={vi.fn()}
        />
      </I18nProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('net-admin-banner')).toBeInTheDocument());
    expect(screen.getByTestId('net-disconnect-chrome.exe')).toBeDisabled();
    expect(screen.getByTestId('net-blocked-section')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('net-unblock-discord.exe'));
    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          ([cmd, args]) =>
            cmd === 'unblock_network_process' && args?.appKey === 'c:\\apps\\discord.exe',
        ),
      ).toBe(true),
    );

    fireEvent.click(screen.getByTestId('net-relaunch-admin-btn'));
    await waitFor(() =>
      expect(invokeMock.mock.calls.some(([cmd]) => cmd === 'relaunch_as_admin')).toBe(true),
    );
  });

  it('toggles persist_network_blocks in BehaviorTab', () => {
    const onPatch = vi.fn();
    render(
      <I18nProvider language="en">
        <BehaviorTab settings={DEFAULT_SETTINGS} onPatch={onPatch} />
      </I18nProvider>,
    );

    const toggle = screen.getByLabelText('Keep Network Blocks After Exit');
    expect(toggle).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(onPatch).toHaveBeenCalledWith({ persist_network_blocks: true });
  });

  it('opens Network management sub-tab in AnalyticsApp and hides Customize Layout button', async () => {
    render(<AnalyticsApp initialSettings={DEFAULT_SETTINGS} initialPayload={null} />);

    expect(screen.getByTestId('analytics-customize-btn')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('analytics-subtab-network'));

    await waitFor(() =>
      expect(screen.getByTestId('network-processes-panel')).toBeInTheDocument(),
    );
    expect(screen.queryByTestId('analytics-customize-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('analytics-net-row-chrome.exe')).toBeInTheDocument();
  });

  it('supports search, filter pills, 2-click kill, disconnect, unblock, admin banner, and persist toggle in NetworkProcessesPanel', async () => {
    const blockedEntry = {
      app_key: 'c:\\apps\\discord.exe',
      display_name: 'Discord',
      exe_name: 'discord.exe',
      exe_path: 'C:\\Apps\\discord.exe',
      pids: [],
      download_bps: 0,
      upload_bps: 0,
      total_download_bytes: 0,
      total_upload_bytes: 0,
      active_connections: 0,
      is_protected: false,
      is_blocked: true,
    };

    const invokeMock = vi.fn(async (cmd: string, _args?: Record<string, unknown>) => {
      if (cmd === 'get_network_processes') {
        return makeProcessSnapshot({
          elevated: false,
          etw_active: false,
          blocked_apps: [blockedEntry],
        });
      }
      return {
        success: true,
        message: 'ok',
        affected_pids: 1,
        dropped_connections: 2,
        firewall_applied: true,
      };
    });
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = { invoke: invokeMock };

    const onUpdateSettings = vi.fn();
    render(
      <I18nProvider language="en">
        <NetworkProcessesPanel
          settings={DEFAULT_SETTINGS}
          demoMode={false}
          onUpdateSettings={onUpdateSettings}
        />
      </I18nProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId('analytics-net-row-chrome.exe')).toBeInTheDocument(),
    );

    // Non-elevated banner visible & Disconnect disabled
    expect(screen.getByTestId('analytics-net-admin-banner')).toBeInTheDocument();
    expect(screen.getByTestId('analytics-net-disconnect-chrome.exe')).toBeDisabled();

    // Protected process cannot be killed or disconnected
    expect(screen.getByTestId('analytics-net-kill-svchost.exe')).toBeDisabled();
    expect(screen.getByTestId('analytics-net-disconnect-svchost.exe')).toBeDisabled();

    // Search filters rows
    fireEvent.change(screen.getByTestId('analytics-net-search'), { target: { value: 'steam' } });
    expect(screen.getByTestId('analytics-net-row-steam.exe')).toBeInTheDocument();
    expect(screen.queryByTestId('analytics-net-row-chrome.exe')).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId('analytics-net-search'), { target: { value: '' } });

    // Filter to Blocked shows only Discord with Unblock button
    fireEvent.click(screen.getByRole('button', { name: /Blocked \(1\)/i }));
    expect(screen.getByTestId('analytics-net-blocked-discord.exe')).toBeInTheDocument();
    expect(screen.queryByTestId('analytics-net-row-chrome.exe')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('analytics-net-unblock-discord.exe'));
    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          ([cmd, args]) =>
            cmd === 'unblock_network_process' && args?.appKey === 'c:\\apps\\discord.exe',
        ),
      ).toBe(true),
    );

    // Switch back to Active and test 2-click kill confirmation
    fireEvent.click(screen.getByRole('button', { name: /Active \(3\)/i }));
    const killBtn = screen.getByTestId('analytics-net-kill-chrome.exe');
    fireEvent.click(killBtn);
    expect(killBtn).toHaveTextContent('Confirm?');
    expect(invokeMock.mock.calls.some(([cmd]) => cmd === 'kill_network_process')).toBe(false);

    fireEvent.click(killBtn);
    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          ([cmd, args]) => cmd === 'kill_network_process' && args?.appKey === 'c:\\apps\\chrome.exe',
        ),
      ).toBe(true),
    );

    // Persist blocks toggle updates settings
    fireEvent.click(screen.getByLabelText('Keep Network Blocks After Exit'));
    expect(onUpdateSettings).toHaveBeenCalledWith({
      ...DEFAULT_SETTINGS,
      persist_network_blocks: true,
    });
  });
});
