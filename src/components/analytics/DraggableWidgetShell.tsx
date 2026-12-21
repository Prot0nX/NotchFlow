import type { DragEvent, ReactNode } from 'react';
import { ArrowDown, ArrowUp, EyeOff, GripVertical } from 'lucide-react';
import { useI18n } from '../../i18n';

interface DraggableWidgetShellProps {
  id: string;
  title: string;
  editing: boolean;
  colSpanClass: string;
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
  onHide: (id: string) => void;
  children: ReactNode;
}

export function DraggableWidgetShell({
  id,
  title,
  editing,
  colSpanClass,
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
  onHide,
  children,
}: DraggableWidgetShellProps) {
  const { t } = useI18n();

  if (!editing) {
    return (
      <div className={`flex min-h-0 min-w-0 flex-col ${colSpanClass}`} data-testid={`analytics-widget-${id}`}>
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
      className={`group relative flex min-h-0 min-w-0 flex-col rounded-[calc(var(--ws-radius-card)+4px)] border-2 border-dashed p-1.5 transition-colors ${colSpanClass} ${
        isDragOver
          ? 'border-[var(--ws-accent-bright)] bg-[var(--ws-accent-soft)] ring-2 ring-[var(--ws-accent-bright)]/40'
          : 'border-[var(--ws-border-strong)] bg-[var(--ws-tile)]/40'
      } ${isDragging ? 'opacity-50' : 'opacity-100'}`}
    >
      <div className="mb-1.5 flex shrink-0 items-center justify-between gap-2 rounded-full border border-[var(--ws-border)] bg-[var(--ws-card-elevated)] px-2.5 py-1 text-[10.5px]">
        <div className="flex min-w-0 cursor-grab items-center gap-1.5 active:cursor-grabbing">
          <GripVertical size={13} className="shrink-0 text-[var(--ws-accent-bright)]" aria-hidden="true" />
          <span className="truncate font-semibold text-[var(--ws-text-primary)]">{title}</span>
          <span className="hidden truncate text-[9.5px] text-[var(--ws-text-muted)] sm:inline">
            · {t.analytics.dragToReorder}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={!canMoveEarlier}
            aria-label={`${t.analytics.moveEarlier}: ${title}`}
            title={t.analytics.moveEarlier}
            onClick={() => onMoveEarlier(id)}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowUp size={11} />
          </button>
          <button
            type="button"
            disabled={!canMoveLater}
            aria-label={`${t.analytics.moveLater}: ${title}`}
            title={t.analytics.moveLater}
            onClick={() => onMoveLater(id)}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowDown size={11} />
          </button>
          <button
            type="button"
            aria-label={`${t.analytics.hideWidget}: ${title}`}
            title={t.analytics.hideWidget}
            onClick={() => onHide(id)}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-rose-text)] hover:border-rose-500/50 hover:bg-rose-500/15"
          >
            <EyeOff size={11} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
