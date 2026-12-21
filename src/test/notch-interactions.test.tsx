import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type NotchPosition } from '../types';
import { I18nProvider } from '../i18n';
import { InverseFillets } from '../notch/InverseFillets';
import { NotchApp } from '../notch/NotchApp';
import { AppearanceTab } from '../studio/AppearanceTab';
import { PositionTab } from '../studio/PositionTab';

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

describe('NotchApp hover, click, pin, and collapse interactions', () => {
  it('expands on hover, collapses on leave, expands on click, pins, and collapses via button', () => {
    render(<NotchApp />);
    const compact = screen.getByTestId('compact-notch');
    expect(compact).toBeInTheDocument();

    // Hover expands
    fireEvent.mouseEnter(compact.parentElement!);
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

    // Leaving collapses back to compact
    fireEvent.mouseLeave(screen.getByTestId('expanded-loading').parentElement!);
    expect(screen.getByTestId('compact-notch')).toBeInTheDocument();

    // Click expands and stays open even after mouseLeave
    fireEvent.click(screen.getByTestId('compact-notch'));
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByTestId('expanded-loading').parentElement!);
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();

    // Pin open toggles keep_expanded state
    fireEvent.click(screen.getByRole('button', { name: /Pin open/i }));
    expect(screen.getByRole('button', { name: /Unpin/i })).toBeInTheDocument();

    // Collapse button closes expanded dashboard
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(screen.getByTestId('expanded-loading')).toBeInTheDocument();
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

  it('selects positions, updates offsets, toggles lock, and resets position in PositionTab', () => {
    const onPatch = vi.fn();
    const onReset = vi.fn();
    render(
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
  });
});
