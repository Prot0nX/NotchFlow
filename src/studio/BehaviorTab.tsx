import { Sliders } from 'lucide-react';
import type { AppSettings } from '../types';
import { useI18n } from '../i18n';
import { BentoCard, ToggleSwitch } from '../components/ui/WorkspacePrimitives';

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
    ['hide_on_fullscreen', t.studio.hideFullscreen],
    ['auto_hide', t.studio.autoHide],
    ['click_through_mode', t.studio.clickThrough],
    ['start_with_windows', t.studio.startWindows],
  ] as const;

  return (
    <BentoCard
      title={t.tabs.behavior}
      subtitle={t.studio.subtitle}
      icon={<Sliders size={14} />}
      testId="behavior-tab"
      className="h-full"
    >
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
    </BentoCard>
  );
}
