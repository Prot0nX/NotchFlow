import type { DragEvent, ReactNode } from 'react';
import { ArrowLeft, ArrowRight, EyeOff, GripVertical } from 'lucide-react';
import type { AnalyticsWidgetHeight, AnalyticsWidgetWidth } from '../../types';
import { useI18n } from '../../i18n';

interface DraggableWidgetShellProps {
  id: string;
  title: string;
  editing: boolean;
  colSpanClass: string;
  heightClass: string;
  width: AnalyticsWidgetWidth;
  height: AnalyticsWidgetHeight;
  isDragging: boolean;
  isDragOver: boolean;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  onDragStart: (id: string, e: DragEvent<HTMLDivElement>) => void;
  onDragOver: (id: string, e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (id: string) => void;
  onDrop: (id: string, e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onMoveEarlier: (id: string) => void;
  onMoveLater: (id: string) => void;
  onChangeWidth: (id: string, width: AnalyticsWidgetWidth) => void;
  onChangeHeight: (id: string, height: AnalyticsWidgetHeight) => void;
  onHide: (id: string) => void;
  children: ReactNode;
}

const WIDTH_ORDER: AnalyticsWidgetWidth[] = ['third', 'half', 'two_thirds', 'full'];
const HEIGHT_ORDER: AnalyticsWidgetHeight[] = ['compact', 'standard', 'tall'];

export function DraggableWidgetShell({
  id,
  title,
  editing,
  colSpanClass,
  heightClass,
  width,
  height,
  isDragging,
  isDragOver,
  canMoveEarlier,
  canMoveLater,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMoveEarlier,
  onMoveLater,
  onChangeWidth,
  onChangeHeight,
  onHide,
  children,
}: DraggableWidgetShellProps) {
  const { t } = useI18n();

  const widthLabel = (w: AnalyticsWidgetWidth): string => {
    switch (w) {
      case 'third':
        return t.analytics.widthThird;
      case 'half':
        return t.analytics.widthHalf;
      case 'two_thirds':
        return t.analytics.widthTwoThirds;
      case 'full':
        return t.analytics.widthFull;
    }
  };

  const heightLabel = (h: AnalyticsWidgetHeight): string => {
    switch (h) {
      case 'compact':
        return t.analytics.heightCompact;
      case 'standard':
        return t.analytics.heightStandard;
      case 'tall':
        return t.analytics.heightTall;
    }
  };

  if (!editing) {
    return (
      <div
        className={`flex min-w-0 flex-col ${colSpanClass} ${heightClass}`}
        data-testid={`analytics-widget-${id}`}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      data-testid={`analytics-widget-${id}`}
      draggable={editing}
      onDragStart={(e) => onDragStart(id, e)}
      onDragOver={(e) => onDragOver(id, e)}
      onDragLeave={() => onDragLeave(id)}
      onDrop={(e) => onDrop(id, e)}
      onDragEnd={onDragEnd}
      className={`group relative flex min-w-0 flex-col rounded-[calc(var(--ws-radius-card)+4px)] border-2 border-dashed p-1.5 transition-colors ${colSpanClass} ${heightClass} ${
        isDragOver
          ? 'border-[var(--ws-accent-bright)] bg-[var(--ws-accent-soft)] ring-2 ring-[var(--ws-accent-bright)]/40'
          : 'border-[var(--ws-border-strong)] bg-[var(--ws-tile)]/40'
      } ${isDragging ? 'opacity-50' : 'opacity-100'}`}
    >
      {/* FamiliYar Control Center–style widget editing toolbar */}
      <div className="mb-1.5 flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-card-elevated)] px-2.5 py-1.5 text-[10.5px] shadow-sm">
        <div className="flex min-w-0 cursor-grab items-center gap-1.5 active:cursor-grabbing">
          <GripVertical
            size={13}
            className="shrink-0 text-[var(--ws-accent-bright)]"
            aria-hidden="true"
          />
          <span className="truncate font-bold text-[var(--ws-text-primary)]">{title}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {/* Reorder prev/next arrows (visual direction matches LTR/RTL) */}
          <div className="inline-flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5">
            <button
              type="button"
              disabled={!canMoveEarlier}
              aria-label={`${t.analytics.moveEarlier}: ${title}`}
              title={t.analytics.moveEarlier}
              onClick={() => onMoveEarlier(id)}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowLeft size={11} className="rtl:rotate-180" />
            </button>
            <button
              type="button"
              disabled={!canMoveLater}
              aria-label={`${t.analytics.moveLater}: ${title}`}
              title={t.analytics.moveLater}
              onClick={() => onMoveLater(id)}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowRight size={11} className="rtl:rotate-180" />
            </button>
          </div>

          {/* Width segmented pill: 1/3 | 1/2 | 2/3 | Full */}
          <div
            role="group"
            aria-label={`${t.analytics.widgetWidth}: ${title}`}
            className="inline-flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5"
          >
            {WIDTH_ORDER.map((w) => {
              const active = width === w;
              const lbl = widthLabel(w);
              return (
                <button
                  key={w}
                  type="button"
                  data-testid={`resize-width-${id}-${w}`}
                  aria-pressed={active}
                  aria-label={`${t.analytics.widgetWidth} ${lbl}: ${title}`}
                  onClick={() => onChangeWidth(id, w)}
                  className={`min-h-[24px] cursor-pointer rounded-full px-2 text-[10px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--ws-accent)] text-[var(--ws-accent-fg)] shadow-sm'
                      : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          {/* Height segmented pill: S | M | L */}
          <div
            role="group"
            aria-label={`${t.analytics.widgetHeight}: ${title}`}
            className="inline-flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5"
          >
            {HEIGHT_ORDER.map((h) => {
              const active = height === h;
              const lbl = heightLabel(h);
              return (
                <button
                  key={h}
                  type="button"
                  data-testid={`resize-height-${id}-${h}`}
                  aria-pressed={active}
                  aria-label={`${t.analytics.widgetHeight} ${lbl}: ${title}`}
                  onClick={() => onChangeHeight(id, h)}
                  className={`min-h-[24px] cursor-pointer rounded-full px-1.5 text-[10px] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)] shadow-sm'
                      : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          {/* Hide widget button */}
          <button
            type="button"
            aria-label={`${t.analytics.hideWidget}: ${title}`}
            title={t.analytics.hideWidget}
            onClick={() => onHide(id)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-rose-text)] hover:border-rose-500/50 hover:bg-rose-500/15"
          >
            <EyeOff size={12} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
