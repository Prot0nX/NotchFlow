import { memo, type ReactNode } from 'react';
import { ToggleSwitch } from '../ui/WorkspacePrimitives';

interface SubsystemDeviceCardProps {
  title: string;
  subtitle: string;
  metricValue: string;
  badgeText: string;
  badgeColor: string;
  icon: ReactNode;
  accentColor: string;
  active: boolean;
  onToggle: () => void;
  sparkValues: (number | null)[];
}

function MiniWaveSparkline({ values, color }: { values: (number | null)[]; color: string }) {
  const valid = values
    .slice(-18)
    .map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0));
  const series = valid.length >= 2 ? valid : [18, 28, 22, 42, 30, 56, 44, 62, 48, 52];
  const max = Math.max(...series, 1);
  const w = 140;
  const h = 28;
  const pts = series
    .map((v, idx) => {
      const x = (idx / (series.length - 1)) * w;
      const y = h - (v / max) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.88"
      />
    </svg>
  );
}

/** Upright hardware card matching the "Your Device" strip in the Carbon Amber reference. */
export const SubsystemDeviceCard = memo(function SubsystemDeviceCard({
  title,
  subtitle,
  metricValue,
  badgeText,
  badgeColor,
  icon,
  accentColor,
  active,
  onToggle,
  sparkValues,
}: SubsystemDeviceCardProps) {
  return (
    <div
      className="ws-tile flex h-full min-h-0 flex-col justify-between gap-2 p-3"
      style={{
        borderColor: active ? `${accentColor}4d` : 'var(--ws-border)',
        backgroundImage: active
          ? `radial-gradient(ellipse 90% 52% at 50% 42%, ${accentColor}16 0%, transparent 72%)`
          : undefined,
      }}
    >
      {/* Top row: label + amber toggle */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-[var(--ws-text-primary)]">{title}</div>
          <div className="truncate text-[10px] text-[var(--ws-text-muted)]">{subtitle}</div>
        </div>
        <ToggleSwitch ariaLabel={title} checked={active} onChange={onToggle} />
      </div>

      {/* Center glowing icon showcase */}
      <div className="flex flex-1 flex-col items-center justify-center gap-1.5 py-1">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ws-border)]"
          style={{
            background: `radial-gradient(circle at 50% 35%, ${accentColor}30, var(--ws-card) 85%)`,
            color: active ? accentColor : 'var(--ws-text-muted)',
            boxShadow: active ? `0 0 22px ${accentColor}30` : 'none',
          }}
        >
          {icon}
        </div>
        <span
          className="telemetry-value inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
          style={{ backgroundColor: `${badgeColor}1c`, color: badgeColor }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: badgeColor }}
            aria-hidden="true"
          />
          {badgeText}
        </span>
      </div>

      {/* Bottom metric + mini waveform */}
      <div className="space-y-1">
        <div className="telemetry-value text-center text-xs font-bold text-[var(--ws-text-primary)]">
          {metricValue}
        </div>
        <MiniWaveSparkline values={sparkValues} color={active ? accentColor : 'var(--ws-text-muted)'} />
      </div>
    </div>
  );
});
