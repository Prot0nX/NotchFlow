import { memo } from 'react';
import { Sparkles } from 'lucide-react';
import type { HardwareSnapshot } from '../../types';
import { formatPercent } from '../../lib/format';
import { useI18n } from '../../i18n';
import { ToggleSwitch } from '../ui/WorkspacePrimitives';

interface NotchAiCardProps {
  snapshot: HardwareSnapshot | null;
  demoMode: boolean;
  onToggleDemo: () => void;
  onApplySuggestedProfile: (profileId: string) => void;
}

/**
 * Local rule-based system advisor card inspired by the "Hi, I'm NERO" panel.
 * Performs zero external requests; reacts strictly to live hardware telemetry.
 */
export const NotchAiCard = memo(function NotchAiCard({
  snapshot,
  demoMode,
  onToggleDemo,
  onApplySuggestedProfile,
}: NotchAiCardProps) {
  const { t } = useI18n();

  const cpuTemp = snapshot?.cpu.temperature_c.value ?? null;
  const gpuTemp = snapshot?.gpus[0]?.temperature_c.value ?? null;
  const ramPct = snapshot?.ram.utilization.value ?? null;
  const pingMs = snapshot?.system.ping_ms.value ?? null;
  const batPct = snapshot?.system.battery_pct.value ?? null;

  let message = t.carbon.msgOptimal;
  let suggestedProfile: string | null = null;
  let healthPct = 96;

  if ((cpuTemp !== null && cpuTemp >= 82) || (gpuTemp !== null && gpuTemp >= 80)) {
    message = t.carbon.msgHighTemp;
    suggestedProfile = 'temperature';
    healthPct = 74;
  } else if (ramPct !== null && ramPct >= 82) {
    message = t.carbon.msgHighRam;
    suggestedProfile = 'minimal';
    healthPct = 80;
  } else if (pingMs !== null && pingMs >= 130) {
    message = t.carbon.msgHighPing;
    suggestedProfile = 'network';
    healthPct = 84;
  } else if (batPct !== null && batPct <= 25 && !snapshot?.system.charging.value) {
    message = t.carbon.msgLowBat;
    suggestedProfile = 'minimal';
    healthPct = Math.round(batPct);
  } else if (batPct !== null) {
    healthPct = Math.round(batPct);
  }

  return (
    <section
      className="ws-card flex h-full min-h-0 flex-col justify-between gap-2.5 p-4"
      data-testid="notch-ai-card"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium text-[var(--ws-text-secondary)]">
            {t.carbon.assistantGreeting}
          </p>
          <h3 className="text-lg font-extrabold leading-tight tracking-tight text-[var(--ws-accent-bright)]">
            {t.carbon.assistantName}
          </h3>
        </div>
        <ToggleSwitch
          ariaLabel={t.carbon.demoQuick}
          checked={demoMode}
          onChange={onToggleDemo}
        />
      </div>

      {/* Insight copy + optional one-click recommendation */}
      <div className="space-y-2">
        <p className="text-[11.5px] leading-relaxed text-[var(--ws-text-primary)]">{message}</p>
        {suggestedProfile && (
          <button
            type="button"
            onClick={() => onApplySuggestedProfile(suggestedProfile)}
            className="ws-cta-btn inline-flex min-h-[30px] items-center gap-1.5 px-3 text-[11px] font-bold"
          >
            <Sparkles size={12} />
            {t.carbon.applySuggestion} · {suggestedProfile}
          </button>
        )}
      </div>

      {/* Minimal SVG robot emblem + live health/battery badge */}
      <div className="relative flex min-h-[88px] flex-1 items-end justify-between rounded-[14px] border border-[var(--ws-border)] px-3 pb-2.5 pt-2"
        style={{ background: 'radial-gradient(circle at 50% 60%, rgba(245, 166, 35, 0.14), transparent 72%)' }}
      >
        <svg viewBox="0 0 96 86" className="h-[78px] w-[86px] shrink-0" aria-hidden="true">
          {/* Antenna */}
          <line x1="48" y1="6" x2="48" y2="18" stroke="var(--ws-accent)" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="48" cy="5" r="3.5" fill="var(--ws-accent-bright)" />
          {/* Head */}
          <rect x="20" y="18" width="56" height="36" rx="14" fill="var(--ws-card-elevated)" stroke="var(--ws-accent)" strokeWidth="2" />
          {/* Visor */}
          <rect x="28" y="27" width="40" height="18" rx="9" fill="#0d0d0d" />
          {/* Eyes */}
          <circle cx="39" cy="36" r="4.5" fill="var(--ws-cyan-text)" />
          <circle cx="57" cy="36" r="4.5" fill="var(--ws-cyan-text)" />
          <circle cx="37.5" cy="34.5" r="1.5" fill="#ffffff" />
          <circle cx="55.5" cy="34.5" r="1.5" fill="#ffffff" />
          {/* Ears */}
          <rect x="13" y="30" width="6" height="12" rx="3" fill="var(--ws-accent)" />
          <rect x="77" y="30" width="6" height="12" rx="3" fill="var(--ws-accent)" />
          {/* Shoulders/Chest */}
          <rect x="29" y="58" width="38" height="22" rx="9" fill="var(--ws-card-elevated)" stroke="var(--ws-border-strong)" strokeWidth="1.6" />
          <circle cx="48" cy="69" r="4.5" fill="var(--ws-accent)" opacity="0.9" />
        </svg>

        <div className="flex flex-col items-end gap-1 text-end">
          <span className="telemetry-value inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-bold text-[var(--ws-emerald-text)]">
            <span className="h-2 w-3 rounded-[2px] border border-current bg-current/30" aria-hidden="true" />
            {formatPercent(healthPct, 0)}
          </span>
          <span className="text-[9.5px] text-[var(--ws-text-muted)]">
            {batPct !== null ? t.battery : t.workspace.systemHealth}
          </span>
        </div>
      </div>
    </section>
  );
});
