import { memo } from 'react';
import {
  DEFAULT_LAYOUTS,
  type AppSettings,
  type HardwareSnapshot,
  type LayoutAlignment,
  type NetworkPopoverDirection,
  type NotchLayout,
  type RamCleanUiState,
} from '../types';
import { isVerticalPosition } from '../lib/format';
import { useI18n } from '../i18n';
import { WidgetRenderer } from './WidgetRenderer';

interface CompactNotchProps {
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  layout?: NotchLayout;
  ramCleanState?: RamCleanUiState;
  draggable?: boolean;
  dragging?: boolean;
  onCleanRam?: () => void;
  onNetWidgetHover?: (direction: NetworkPopoverDirection | null) => void;
  onExpand: () => void;
  onOpenStudio: () => void;
}

function alignmentClass(alignment: LayoutAlignment): string {
  switch (alignment) {
    case 'start':
      return 'justify-start';
    case 'end':
      return 'justify-end';
    case 'space_between':
      return 'justify-between';
    case 'center':
    default:
      return 'justify-center';
  }
}

export const CompactNotch = memo(function CompactNotch({
  settings,
  snapshot,
  layout,
  ramCleanState,
  draggable = false,
  dragging = false,
  onCleanRam,
  onNetWidgetHover,
  onExpand,
  onOpenStudio,
}: CompactNotchProps) {
  const { t } = useI18n();
  const activeLayout = layout ?? DEFAULT_LAYOUTS[0];

  const vertical =
    activeLayout.orientation === 'vertical'
      ? true
      : activeLayout.orientation === 'horizontal'
        ? false
        : isVerticalPosition(settings.position);

  if (activeLayout.widgets.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-3 py-3 text-center">
        <span className="text-[11px] text-[var(--text-secondary)]">{t.emptyIndicators}</span>
        <button
          type="button"
          onClick={onOpenStudio}
          className="notch-btn px-2 text-[10px] text-[var(--accent-cpu)]"
        >
          {t.openStudio}
        </button>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onExpand}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onExpand();
        }
      }}
      data-testid="compact-notch"
      data-orientation={vertical ? 'vertical' : 'horizontal'}
      data-layout-id={activeLayout.id}
      style={{
        padding: settings.appearance.padding,
        gap: settings.appearance.spacing,
        width: settings.appearance.notch_width_override ?? undefined,
        height: settings.appearance.notch_height_override ?? undefined,
      }}
      className={`flex border-0 bg-transparent text-left focus-visible:outline-2 focus-visible:outline-[var(--accent-cpu)] ${
        dragging ? 'cursor-grabbing select-none' : draggable ? 'cursor-grab' : 'cursor-pointer'
      } ${
        vertical ? 'flex-col items-center' : 'flex-row items-center'
      } ${alignmentClass(activeLayout.alignment)}`}
    >
      {snapshot?.demo_mode && (
        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[8px] font-bold tracking-widest text-amber-300">
          {t.demoBadge}
        </span>
      )}

      {activeLayout.widgets.map((item) => (
        <WidgetRenderer
          key={item.id}
          item={item}
          settings={settings}
          snapshot={snapshot}
          vertical={vertical}
          ramCleanState={ramCleanState}
          onCleanRam={onCleanRam}
          onNetWidgetHover={onNetWidgetHover}
        />
      ))}
    </div>
  );
});
