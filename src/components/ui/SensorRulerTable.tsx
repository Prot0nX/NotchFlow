import { memo } from 'react';

export interface SensorRulerRow {
  id: string;
  label: string;
  currentText: string;
  peakText: string;
  ratio: number; // 0..100 for ruler tick fill
  dotColor: string;
  alert?: boolean;
  onClick?: () => void;
}

interface SensorRulerTableProps {
  rows: SensorRulerRow[];
  colSensor: string;
  colCurrent: string;
  colPeak: string;
  selectedId?: string | null;
}

const RULER_TICKS = 36;

export const SensorRulerTable = memo(function SensorRulerTable({
  rows,
  colSensor,
  colCurrent,
  colPeak,
  selectedId,
}: SensorRulerTableProps) {
  return (
    <div className="flex flex-col gap-1" data-testid="sensor-ruler-table">
      <div className="grid grid-cols-[1.4fr_0.9fr_0.9fr] gap-2 border-b border-[var(--ws-border)] px-2 pb-1.5 text-[10px] font-medium text-[var(--ws-text-muted)]">
        <span>{colSensor}</span>
        <span className="text-center">{colCurrent}</span>
        <span className="text-end">{colPeak}</span>
      </div>

      <div className="flex flex-col gap-1">
        {rows.map((row) => {
          const isSelected = selectedId === row.id;
          const clampedRatio = Math.max(0, Math.min(100, row.ratio));
          const highlightBg = row.alert
            ? 'var(--ws-row-active-bg)'
            : isSelected
              ? 'var(--ws-row-selected-bg)'
              : 'transparent';

          return (
            <button
              key={row.id}
              type="button"
              onClick={row.onClick}
              aria-pressed={isSelected}
              className="group w-full cursor-pointer rounded-[10px] border border-transparent px-1 py-0.5 text-start hover:border-[var(--ws-border)] focus-visible:outline-2 focus-visible:outline-[var(--ws-accent-bright)]"
              style={{
                background: isSelected ? 'var(--ws-tile)' : 'transparent',
                transitionProperty: 'background-color, border-color, transform',
                transitionDuration: '150ms',
              }}
            >
              <div
                className="grid grid-cols-[1.4fr_0.9fr_0.9fr] items-center gap-2 rounded-[8px] px-1.5 py-1 text-[11px]"
                style={{ background: highlightBg }}
              >
                <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ws-text-primary)]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: row.dotColor,
                      boxShadow: `0 0 8px ${row.dotColor}80`,
                    }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{row.label}</span>
                </span>
                <span className="telemetry-value text-center font-bold text-[var(--ws-text-primary)]">
                  {row.currentText}
                </span>
                <span className="telemetry-value text-end font-medium text-[var(--ws-text-secondary)]">
                  {row.peakText}
                </span>
              </div>

              {/* Fine vertical ruler-tick scale bar */}
              <div
                className="mt-1 flex items-end justify-between gap-[2px] px-1.5"
                aria-hidden="true"
              >
                {Array.from({ length: RULER_TICKS }).map((_, idx) => {
                  const pct = (idx / (RULER_TICKS - 1)) * 100;
                  const active = pct <= clampedRatio;
                  const isMajor = idx % 6 === 0;
                  return (
                    <span
                      key={idx}
                      className="w-[1.5px] rounded-full"
                      style={{
                        height: isMajor ? '6px' : '4px',
                        backgroundColor: active
                          ? row.alert
                            ? 'var(--ws-rose-text)'
                            : row.dotColor
                          : 'var(--ws-gauge-tick)',
                        opacity: active ? 0.95 : 0.45,
                      }}
                    />
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
});
