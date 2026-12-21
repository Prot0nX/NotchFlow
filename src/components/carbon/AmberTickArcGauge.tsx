import { memo, useId } from 'react';
import { Minus, Plus } from 'lucide-react';

interface AmberTickArcGaugeProps {
  value: number | null;
  unit: string;
  label: string;
  onStepDown?: () => void;
  onStepUp?: () => void;
  size?: number;
}

const TICK_COUNT = 38;
const START_DEG = -220;
const SWEEP_DEG = 260;

/** Semicircular amber tick-arc dial inspired by the Carbon Amber reference image. */
export const AmberTickArcGauge = memo(function AmberTickArcGauge({
  value,
  unit,
  label,
  onStepDown,
  onStepUp,
  size = 186,
}: AmberTickArcGaugeProps) {
  const uid = useId().replace(/:/g, '');
  const glowId = `amber-arc-glow-${uid}`;

  const safeVal = value !== null && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  const pct = safeVal ?? 0;
  const activeTicks = safeVal === null ? 0 : Math.round((pct / 100) * TICK_COUNT);

  const cx = 100;
  const cy = 104;
  const innerR = 66;
  const outerR = 78;

  // Triangle pointer along the active end of the arc
  const pointerDeg = START_DEG + (pct / 100) * SWEEP_DEG;
  const pointerRad = (pointerDeg * Math.PI) / 180;
  const px = cx + (outerR + 8) * Math.cos(pointerRad);
  const py = cy + (outerR + 8) * Math.sin(pointerRad);

  return (
    <div
      className="relative mx-auto flex flex-col items-center justify-center"
      style={{ width: size, height: Math.round(size * 0.84) }}
      data-testid="amber-tick-arc-gauge"
    >
      <svg viewBox="0 0 200 170" className="h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {Array.from({ length: TICK_COUNT }).map((_, i) => {
          const deg = START_DEG + (i / (TICK_COUNT - 1)) * SWEEP_DEG;
          const rad = (deg * Math.PI) / 180;
          const x1 = cx + innerR * Math.cos(rad);
          const y1 = cy + innerR * Math.sin(rad);
          const x2 = cx + outerR * Math.cos(rad);
          const y2 = cy + outerR * Math.sin(rad);
          const lit = i < activeTicks;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={lit ? 'var(--ws-accent)' : 'var(--ws-gauge-tick)'}
              strokeWidth={lit ? 2.6 : 1.8}
              strokeLinecap="round"
              opacity={lit ? 0.95 : 0.45}
            />
          );
        })}

        {safeVal !== null && safeVal > 0 && (
          <circle
            cx={px}
            cy={py}
            r="3.8"
            fill="var(--ws-accent-bright)"
            filter={`url(#${glowId})`}
          />
        )}
      </svg>

      {/* Center value & stepper buttons */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-4 text-center">
        <span className="text-[10px] font-medium text-[var(--ws-text-muted)]">{label}</span>
        <span className="telemetry-value mt-0.5 text-2xl font-bold tracking-tight text-[var(--ws-text-primary)]">
          {safeVal === null ? 'N/A' : `${safeVal.toFixed(1)}${unit}`}
        </span>
        {(onStepDown || onStepUp) && (
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onStepDown}
              aria-label="Decrease range"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-primary)] hover:border-[var(--ws-border-strong)]"
            >
              <Minus size={11} />
            </button>
            <button
              type="button"
              onClick={onStepUp}
              aria-label="Increase range"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-primary)] hover:border-[var(--ws-border-strong)]"
            >
              <Plus size={11} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
