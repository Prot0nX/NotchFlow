import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type NotchPosition } from '../types';
import { HOVER_EXPAND_DELAY_MS } from '../lib/edgePosition';
import { I18nProvider } from '../i18n';
import { InverseFillets } from '../notch/InverseFillets';
import { NotchApp } from '../notch/NotchApp';
import { AppearanceTab } from '../studio/AppearanceTab';
import { BehaviorTab } from '../studio/BehaviorTab';
import { PositionTab } from '../studio/PositionTab';

afterEach(() => {
  vi.useRealTimers();
});

describe('InverseFillets', () => {
  it('renders 2 concave SVG fillets for edge-docked positions and none for custom_floating', () => {
    const docked: NotchPosition[] = [
      'right_edge',
      'left_edge',
      'top_center',
      'bottom_center',
    ];
    for (const pos of docked) {
      const { container, unmount } = render(<InverseFillets position={pos} />);
      expect(container.querySelectorAll('svg')).toHaveLength(2);
      unmount();
    }

    const { container } = render(<InverseFillets position="custom_floating" />);
    expect(container.querySelectorAll('svg')).toHaveLength(0);
  });
});

describe('NotchApp hover, click, pin, drag, and collapse interactions', () => {
  it('delays hover expand, collapses on leave, expands on click, pins, and collapses via button', () => {
    vi.useFakeTimers();
    render(<NotchApp />);
    const compact = screen.getByTestId('compact-notch');
    const shell = screen.getByTestId('notch-shell');
    expect(compact).toBeInTheDocument();

    // Hover waits for hover-intent delay before expanding
    fireEvent.mouseEnter(shell);
    expect(screen.getByTestId('compact-notch')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(HOVER_EXPAND_DELAY_MS + 20);
    });
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

    // Leaving collapses back to compact
    fireEvent.mouseLeave(shell);
    expect(screen.getByTestId('compact-notch')).toBeInTheDocument();

    // Click expands and stays open even after mouseLeave
    fireEvent.click(screen.getByTestId('compact-notch'));
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();
    fireEvent.mouseLeave(shell);
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

    // Pin open toggles keep_expanded state
    fireEvent.click(screen.getByRole('button', { name: /Pin open/i }));
    expect(screen.getByRole('button', { name: /Unpin/i })).toBeInTheDocument();

    // Collapse button closes expanded dashboard
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();
  });

  it('drags compact notch along vertical edge, cancels hover expand, and suppresses click expand', () => {
    vi.useFakeTimers();
    render(<NotchApp />);
    const shell = screen.getByTestId('notch-shell');
    const initialRatio = Number(shell.getAttribute('data-edge-ratio'));

    const dispatchPointer = (type: string, opts: MouseEventInit & { pointerId: number }) => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, ...opts });
      Object.defineProperty(ev, 'pointerId', { value: opts.pointerId });
      act(() => {
        shell.dispatchEvent(ev);
      });
    };

    fireEvent.mouseEnter(shell);
    dispatchPointer('pointerdown', { button: 0, pointerId: 1, clientX: 300, clientY: 200 });
    dispatchPointer('pointermove', { pointerId: 1, clientX: 300, clientY: 420 });
    expect(shell.getAttribute('data-dragging')).toBe('true');

    // Hover-expand timer must have been cancelled by pointerDown/drag
    act(() => {
      vi.advanceTimersByTime(HOVER_EXPAND_DELAY_MS + 100);
    });
    expect(screen.getByTestId('compact-notch')).toBeInTheDocument();

    dispatchPointer('pointerup', { pointerId: 1, clientX: 300, clientY: 420 });
    expect(shell.getAttribute('data-dragging')).toBe('false');
    const updatedRatio = Number(shell.getAttribute('data-edge-ratio'));
    expect(updatedRatio).toBeGreaterThan(initialRatio);

    // Click emitted right after drag release must NOT expand the notch
    fireEvent.click(screen.getByTestId('compact-notch'));
    expect(screen.getByTestId('compact-notch')).toBeInTheDocument();
  });

  it('does not drag when lock_position is enabled via settings event', async () => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: vi.fn().mockImplementation(async (cmd: string) => {
          if (cmd === 'get_settings') return { ...DEFAULT_SETTINGS, lock_position: true };
          if (cmd === 'get_snapshot') return null;
          if (cmd === 'list_layouts') return [];
          return null;
        }),
        transformCallback: () => 0,
      },
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    });

    const { unmount } = render(<NotchApp />);
    try {
      const shell = screen.getByTestId('notch-shell');
      await act(async () => {
        await Promise.resolve();
      });

      fireEvent.pointerDown(shell, { button: 0, pointerId: 2, clientX: 200, clientY: 200 });
      fireEvent.pointerMove(shell, { pointerId: 2, clientX: 200, clientY: 360 });
      expect(shell.getAttribute('data-dragging')).toBe('false');
    } finally {
      unmount();
      await act(async () => {
        await Promise.resolve();
      });
      delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
      delete (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__;
    }
  });
});

describe('AppearanceTab and PositionTab', () => {
  it('updates theme, custom surface background, and dimension overrides in AppearanceTab', () => {
    const onPatch = vi.fn();
    render(
      <I18nProvider language="en">
        <AppearanceTab settings={DEFAULT_SETTINGS} onPatch={onPatch} />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(onPatch).toHaveBeenCalledWith({ theme: 'light' });

    fireEvent.change(screen.getAllByPlaceholderText('Auto')[0], { target: { value: '240' } });
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({
        appearance: expect.objectContaining({ notch_width_override: 240 }),
      }),
    );

    fireEvent.click(screen.getByLabelText(/Custom Surface Color/i));
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({
        appearance: expect.objectContaining({ custom_bg_color: '#09090B' }),
      }),
    );
  });

  it('selects positions, updates edge slider and offsets, toggles lock, and resets position in PositionTab', () => {
    const onPatch = vi.fn();
    const onReset = vi.fn();
    const { rerender } = render(
      <I18nProvider language="en">
        <PositionTab
          settings={DEFAULT_SETTINGS}
          monitors={[
            {
              name: 'DISPLAY1',
              x: 0,
              y: 0,
              width: 1920,
              height: 1080,
              work_x: 0,
              work_y: 0,
              work_width: 1920,
              work_height: 1032,
              scale_factor: 1.5,
              is_primary: true,
            },
          ]}
          onPatch={onPatch}
          onResetPosition={onReset}
        />
      </I18nProvider>,
    );

    const slider = screen.getByLabelText(/Position Along Edge/i);
    expect(slider).toHaveValue('50');
    fireEvent.change(slider, { target: { value: '20' } });
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({
        position_offsets: expect.objectContaining({
          'primary::right_edge': expect.objectContaining({ edge_ratio: 0.2 }),
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Top Center' }));
    expect(onPatch).toHaveBeenCalledWith({ position: 'top_center' });

    fireEvent.change(screen.getByLabelText(/Horizontal Offset/i), { target: { value: '24' } });
    expect(onPatch).toHaveBeenCalledWith(
      expect.objectContaining({
        position_offsets: expect.objectContaining({
          'primary::right_edge': expect.objectContaining({ offset_x: 24 }),
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset Position/i }));
    expect(onReset).toHaveBeenCalledTimes(1);

    // Custom floating hides the edge position slider
    rerender(
      <I18nProvider language="en">
        <PositionTab
          settings={{ ...DEFAULT_SETTINGS, position: 'custom_floating' }}
          monitors={[]}
          onPatch={onPatch}
          onResetPosition={onReset}
        />
      </I18nProvider>,
    );
    expect(screen.queryByLabelText(/Position Along Edge/i)).not.toBeInTheDocument();
  });

  it('switches between the 3 fullscreen behavior modes in BehaviorTab', () => {
    const onPatch = vi.fn();
    render(
      <I18nProvider language="en">
        <BehaviorTab settings={DEFAULT_SETTINGS} onPatch={onPatch} />
      </I18nProvider>,
    );

    expect(screen.getByRole('button', { name: 'Auto-Hide (Hover)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Always Show' }));
    expect(onPatch).toHaveBeenCalledWith({
      fullscreen_behavior: 'always_show',
      hide_on_fullscreen: false,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hide Completely' }));
    expect(onPatch).toHaveBeenCalledWith({
      fullscreen_behavior: 'hide',
      hide_on_fullscreen: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Auto-Hide (Hover)' }));
    expect(onPatch).toHaveBeenCalledWith({
      fullscreen_behavior: 'auto_hide',
      hide_on_fullscreen: true,
    });
  });
});

describe('NotchApp fullscreen auto-hide behavior', () => {
  it('auto-hides on fullscreen (even with keep_expanded), shows on hover, and expands on temp_expand_notch alert', async () => {
    vi.useFakeTimers();
    const handlers = new Map<string, (ev: { payload: unknown }) => void>();
    const callbacks = new Map<number, (ev: { payload: unknown }) => void>();
    let nextCbId = 1;

    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: vi.fn().mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
          if (cmd === 'get_settings') {
            return {
              ...DEFAULT_SETTINGS,
              fullscreen_behavior: 'auto_hide',
              hide_on_fullscreen: true,
              keep_expanded: true,
            };
          }
          if (cmd === 'get_snapshot') return null;
          if (cmd === 'list_layouts') return [];
          if (cmd === 'plugin:event|listen') {
            const eventName = String(args?.event ?? '');
            const handlerId = Number(args?.handler ?? 0);
            const cb = callbacks.get(handlerId);
            if (cb) handlers.set(eventName, cb);
            return handlerId;
          }
          return null;
        }),
        transformCallback: (fn: (ev: { payload: unknown }) => void) => {
          const id = nextCbId++;
          callbacks.set(id, fn);
          return id;
        },
      },
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    });

    const { unmount } = render(<NotchApp />);
    try {
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const shell = screen.getByTestId('notch-shell');
      expect(shell.getAttribute('data-auto-hidden')).toBe('false');
      expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

      // Enter fullscreen -> auto-hides and folds even with keep_expanded enabled
      act(() => {
        handlers.get('window://fullscreen')?.({ payload: true });
      });
      expect(shell.getAttribute('data-auto-hidden')).toBe('true');
      expect(screen.getByTestId('compact-notch')).toBeInTheDocument();

      // Cursor enters notch zone -> reveals immediately
      act(() => {
        handlers.get('window://notch-hover')?.({ payload: true });
      });
      expect(shell.getAttribute('data-auto-hidden')).toBe('false');

      // Mouse enter expands after delay
      fireEvent.mouseEnter(shell);
      act(() => {
        vi.advanceTimersByTime(HOVER_EXPAND_DELAY_MS + 20);
      });
      expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

      // Leaving hides it again
      fireEvent.mouseLeave(shell);
      act(() => {
        handlers.get('window://notch-hover')?.({ payload: false });
      });
      expect(shell.getAttribute('data-auto-hidden')).toBe('true');

      // Alert with temp_expand_notch temporarily reveals and expands
      act(() => {
        handlers.get('alerts://triggered')?.({
          payload: {
            id: 'a1',
            rule_id: 'r1',
            metric: 'cpu_temp',
            severity: 'warning',
            current_value: 85,
            threshold: 80,
            unit: '°C',
            title: 'CPU Temp',
            message: 'High temp',
            temp_expand_notch: true,
            duration_secs: 3,
            triggered_at_ms: Date.now(),
          },
        });
      });
      expect(shell.getAttribute('data-auto-hidden')).toBe('false');
      expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

      // After alert duration ends, notch hides again
      act(() => {
        vi.advanceTimersByTime(3100);
      });
      expect(shell.getAttribute('data-auto-hidden')).toBe('true');
    } finally {
      unmount();
      await act(async () => {
        await Promise.resolve();
      });
      delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
      delete (window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__;
    }
  });
});
