import { ShieldBan, Sliders, Sparkles } from 'lucide-react';
import type { AppSettings, FullscreenBehavior } from '../types';
import { useI18n } from '../i18n';
import { BentoCard, ToggleSwitch } from '../components/ui/WorkspacePrimitives';

const AUTO_CLEAN_COOLDOWN_OPTIONS = [60, 120, 300, 600] as const;

interface BehaviorTabProps {
  settings: AppSettings;
  onPatch: (partial: Partial<AppSettings>) => void;
}

export function BehaviorTab({ settings, onPatch }: BehaviorTabProps) {
  const { t } = useI18n();

  const toggles = [
    ['always_on_top', t.studio.alwaysOnTop],
    ['expand_on_hover', t.studio.expandHover],
    ['expand_on_click', t.studio.expandClick],
    ['keep_expanded', t.studio.keepExpanded],
    ['auto_hide', t.studio.autoHide],
    ['click_through_mode', t.studio.clickThrough],
    ['start_with_windows', t.studio.startWindows],
  ] as const;

  const fullscreenModes: ReadonlyArray<[FullscreenBehavior, string]> = [
    ['always_show', t.studio.fullscreenAlwaysShow],
    ['auto_hide', t.studio.fullscreenAutoHide],
    ['hide', t.studio.fullscreenHide],
  ];
  const activeFullscreenBehavior: FullscreenBehavior =
    settings.fullscreen_behavior ?? (settings.hide_on_fullscreen ? 'hide' : 'always_show');

  return (
    <BentoCard
      title={t.tabs.behavior}
      subtitle={t.studio.subtitle}
      icon={<Sliders size={14} />}
      testId="behavior-tab"
      className="h-full"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {toggles.map(([key, label]) => {
            const active = settings[key];
            return (
              <div
                key={key}
                className={`ws-tile flex min-h-[56px] items-center justify-between gap-3 px-4 text-sm font-medium text-[var(--ws-text-primary)] ${
                  active ? 'ws-glow-emerald' : ''
                }`}
              >
                <span>{label}</span>
                <ToggleSwitch
                  ariaLabel={label}
                  checked={active}
                  onChange={(checked) => onPatch({ [key]: checked })}
                />
              </div>
            );
          })}
        </div>

        <div
          data-testid="fullscreen-behavior-selector"
          className={`ws-tile flex flex-col gap-2.5 p-4 sm:flex-row sm:items-center sm:justify-between ${
            activeFullscreenBehavior !== 'always_show' ? 'ws-glow-emerald' : ''
          }`}
        >
          <span className="text-sm font-medium text-[var(--ws-text-primary)]">
            {t.studio.fullscreenBehavior}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {fullscreenModes.map(([mode, label]) => {
              const selected = activeFullscreenBehavior === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onPatch({
                      fullscreen_behavior: mode,
                      hide_on_fullscreen: mode !== 'always_show',
                    })
                  }
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-[var(--ws-accent)]/60 bg-[var(--ws-accent)]/20 text-[var(--ws-text-primary)]'
                      : 'border-white/10 bg-white/[0.04] text-[var(--ws-text-secondary)] hover:bg-white/[0.08]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <section
          data-testid="ram-auto-clean-section"
          className={`ws-tile space-y-3 p-4 ${settings.ram_auto_clean_enabled ? 'ws-glow-emerald' : ''}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ws-text-primary)]">
                <Sparkles size={14} className="text-[var(--ws-accent-purple,#A78BFA)]" />
                <span>{t.studio.ramAutoCleanTitle}</span>
              </div>
              <p className="text-xs text-[var(--ws-text-muted)]">{t.studio.ramAutoCleanDesc}</p>
            </div>
            <ToggleSwitch
              ariaLabel={t.studio.ramAutoCleanEnable}
              checked={settings.ram_auto_clean_enabled}
              onChange={(checked) => onPatch({ ram_auto_clean_enabled: checked })}
            />
          </div>

          <div
            className={`grid gap-3 pt-1 sm:grid-cols-2 ${
              settings.ram_auto_clean_enabled ? '' : 'opacity-60'
            }`}
          >
            <label className="space-y-1.5 text-xs font-medium text-[var(--ws-text-secondary)]">
              <div className="flex items-center justify-between">
                <span>{t.studio.ramAutoCleanThreshold}</span>
                <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                  {settings.ram_auto_clean_threshold_pct}%
                </span>
              </div>
              <input
                type="range"
                aria-label={t.studio.ramAutoCleanThreshold}
                min={60}
                max={95}
                step={1}
                disabled={!settings.ram_auto_clean_enabled}
                value={settings.ram_auto_clean_threshold_pct}
                onChange={(e) =>
                  onPatch({ ram_auto_clean_threshold_pct: Number(e.target.value) })
                }
                className="w-full accent-[#A78BFA]"
              />
            </label>

            <div className="space-y-1.5 text-xs font-medium text-[var(--ws-text-secondary)]">
              <span>{t.studio.ramAutoCleanCooldown}</span>
              <div className="flex flex-wrap gap-1.5">
                {AUTO_CLEAN_COOLDOWN_OPTIONS.map((secs) => {
                  const selected = settings.ram_auto_clean_cooldown_secs === secs;
                  return (
                    <button
                      key={secs}
                      type="button"
                      disabled={!settings.ram_auto_clean_enabled}
                      onClick={() => onPatch({ ram_auto_clean_cooldown_secs: secs })}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed ${
                        selected
                          ? 'border-[#A78BFA]/60 bg-[#A78BFA]/20 text-[var(--ws-text-primary)]'
                          : 'border-white/10 bg-white/[0.04] text-[var(--ws-text-secondary)] hover:bg-white/[0.08]'
                      }`}
                    >
                      {secs}s
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <div
          data-testid="persist-network-blocks-setting"
          className={`ws-tile flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 ${
            settings.persist_network_blocks ? 'ws-glow-emerald' : ''
          }`}
        >
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--ws-text-primary)]">
              <ShieldBan size={14} className="text-amber-400" />
              <span>{t.studio.persistNetworkBlocks}</span>
            </div>
            <p className="text-xs text-[var(--ws-text-muted)]">
              {t.studio.persistNetworkBlocksDesc}
            </p>
          </div>
          <ToggleSwitch
            ariaLabel={t.studio.persistNetworkBlocks}
            checked={Boolean(settings.persist_network_blocks)}
            onChange={(checked) => onPatch({ persist_network_blocks: checked })}
          />
        </div>
      </div>
    </BentoCard>
  );
}
