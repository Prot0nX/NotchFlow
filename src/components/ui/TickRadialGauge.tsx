import { memo, useId } from 'react';

interface TickRadialGaugeProps {
  value: number | null;
  statusLabel: string;
  size?: number;
  subLabel?: string;
}

const TICK_COUNT = 60;
const LABEL_TICKS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90];

export const TickRadialGauge = memo(function TickRadialGauge({
  value,
  statusLabel,
  size = 196,
  subLabel,
}: TickRadialGaugeProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `ws-gauge-grad-${uid}`;
  const glowId = `ws-gauge-glow-${uid}`;

  const safeVal = value !== null && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
  const pct = safeVal ?? 0;

  const cx = 120;
  const cy = 120;
  const outerTickR1 = 104;
  const outerTickR2 = 113;
  const progressR = 92;
  const innerDialR = 76;
  const circumference = 2 * Math.PI * progressR;
  const dashOffset = circumference * (1 - pct / 100);

  // Active arc endpoint dot coordinates (starting from top -90deg)
  const endAngle = ((pct / 100) * 360 - 90) * (Math.PI / 180);
  const dotX = cx + progressR * Math.cos(endAngle);
  const dotY = cy + progressR * Math.sin(endAngle);

  return (
    <div className="mx-auto flex flex-col items-center gap-1.5" data-testid="tick-radial-gauge">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg viewBox="0 0 240 240" className="h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--ws-accent-bright)" />
              <stop offset="100%" stopColor="var(--ws-accent)" />
            </linearGradient>
            <filter id={glowId} x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer radial tick dial */}
          {Array.from({ length: TICK_COUNT }).map((_, i) => {
            const angle = ((i / TICK_COUNT) * 360 - 90) * (Math.PI / 180);
            const isMajor = i % 6 === 0;
            const isLit = safeVal !== null && (i / TICK_COUNT) * 100 <= pct;
            const r1 = isMajor ? outerTickR1 - 2 : outerTickR1;
            const x1 = cx + r1 * Math.cos(angle);
            const y1 = cy + r1 * Math.sin(angle);
            const x2 = cx + outerTickR2 * Math.cos(angle);
            const y2 = cy + outerTickR2 * Math.sin(angle);
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isLit ? 'var(--ws-accent-bright)' : 'var(--ws-gauge-tick)'}
                strokeWidth={isMajor ? 2 : 1.1}
                strokeLinecap="round"
                opacity={isLit ? 0.92 : 0.65}
              />
            );
          })}

          {/* Inner dial surface */}
          <circle
            cx={cx}
            cy={cy}
            r={innerDialR}
            fill="var(--ws-gauge-inner)"
            stroke="var(--ws-border)"
            strokeWidth="1"
          />

          {/* Progress track */}
          <circle
            cx={cx}
            cy={cy}
            r={progressR}
            fill="none"
            stroke="var(--ws-gauge-track)"
            strokeWidth="11"
          />

          {/* Progress arc */}
          {safeVal !== null && safeVal > 0 && (
            <circle
              cx={cx}
              cy={cy}
              r={progressR}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
              filter={`url(#${glowId})`}
              style={{
                transitionProperty: 'stroke-dashoffset',
                transitionDuration: '320ms',
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          )}

          {/* Scale numbers positioned tightly near the inner bezel */}
          {LABEL_TICKS.map((num) => {
            const angle = ((num / 100) * 360 - 90) * (Math.PI / 180);
            const lr = innerDialR - 11;
            const lx = cx + lr * Math.cos(angle);
            const ly = cy + lr * Math.sin(angle);
            return (
              <text
                key={num}
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="8.5"
                fontWeight="600"
                fill="var(--ws-text-muted)"
                className="telemetry-value"
              >
                {num}
              </text>
            );
          })}

          {/* End marker dot */}
          {safeVal !== null && safeVal > 0 && (
            <g>
              <circle cx={dotX} cy={dotY} r="6.5" fill="var(--ws-gauge-inner)" stroke="var(--ws-accent-bright)" strokeWidth="2.4" />
              <circle cx={dotX} cy={dotY} r="2.6" fill="var(--ws-accent-bright)" />
            </g>
          )}
        </svg>

        {/* Clean center readout — no overlap with bezel numbers */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="telemetry-value text-2xl font-extrabold leading-none tracking-tight text-[var(--ws-text-primary)]">
            {safeVal === null ? 'N/A' : `${Math.round(safeVal)}%`}
          </span>
          <span className="mt-1 text-[11px] font-semibold leading-none text-[var(--ws-text-secondary)]">
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Sublabel placed cleanly below the dial instead of colliding with 40/50/60 */}
      {subLabel && (
        <span className="text-[11px] font-medium text-[var(--ws-text-muted)]">{subLabel}</span>
      )}
    </div>
  );
});
