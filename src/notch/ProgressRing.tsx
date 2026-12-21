import { memo, type ReactNode } from 'react';
import type { SensorAvailability } from '../types';
import { availabilityLabel } from '../lib/format';

interface ProgressRingProps {
  label: string;
  value: number | null | undefined;
  color: string;
  availability?: SensorAvailability;
  subLabel?: string | null;
  icon?: ReactNode;
  size?: number;
  strokeWidth?: number;
  compact?: boolean;
  spinning?: boolean;
  highlightSubLabel?: boolean;
}

export const ProgressRing = memo(function ProgressRing({
  label,
  value,
  color,
  availability = value === null || value === undefined ? 'unavailable' : 'available',
  subLabel,
  icon,
  size = 44,
  strokeWidth = 3.5,
  compact = true,
  spinning = false,
  highlightSubLabel = false,
}: ProgressRingProps) {
  const hasValue = value !== null && value !== undefined && Number.isFinite(value);
  const clamped = hasValue ? Math.max(0, Math.min(100, value)) : 0;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const tooltip = hasValue
    ? `${label}: ${Math.round(clamped)}%${subLabel ? ` · ${subLabel}` : ''}`
    : `${label}: N/A (${availabilityLabel(availability)})`;

  return (
    <div
      className={`flex items-center ${compact ? 'flex-col gap-0.5' : 'flex-row gap-2'}`}
      title={tooltip}
      aria-label={tooltip}
    >
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className={spinning ? 'animate-spin' : '-rotate-90'}
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth={strokeWidth}
          />
          {hasValue && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                transitionProperty: 'stroke-dashoffset, stroke',
                transitionDuration: '280ms',
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className="telemetry-value text-[11px] font-semibold tracking-tight text-[var(--text-primary)]">
            {hasValue ? `${Math.round(clamped)}%` : 'N/A'}
          </span>
        </div>
      </div>

      <div className={`flex items-center gap-1 leading-none ${compact ? 'flex-col' : 'flex-col items-start'}`}>
        <span className="flex items-center gap-0.5 text-[9px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
          {icon && <span className="opacity-80">{icon}</span>}
          {label}
        </span>
        {subLabel && (
          <span
            className={`telemetry-value text-[9px] ${
              highlightSubLabel
                ? 'font-semibold text-emerald-400'
                : 'font-medium text-[var(--text-secondary)]'
            }`}
          >
            {subLabel}
          </span>
        )}
      </div>
    </div>
  );
});
