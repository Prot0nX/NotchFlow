import { Palette, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { AppSettings, AppearanceStyle } from '../types';
import { useI18n } from '../i18n';
import { BentoCard } from '../components/ui/WorkspacePrimitives';

interface AppearanceTabProps {
  settings: AppSettings;
  onPatch: (partial: Partial<AppSettings>) => void;
}

export function AppearanceTab({ settings, onPatch }: AppearanceTabProps) {
  const { t } = useI18n();
  const ap = settings.appearance;

  const patchAp = (partial: Partial<AppearanceStyle>) => {
    onPatch({ appearance: { ...ap, ...partial } });
  };

  return (
    <div className="grid h-full min-h-0 gap-3.5 lg:grid-cols-12" data-testid="appearance-tab">
      {/* Left 4 cols: Surface Theme + Sensor Accent Colors */}
      <div className="flex min-h-0 flex-col gap-3.5 lg:col-span-4">
        <BentoCard
          title={t.studio.theme}
          subtitle={t.workspace.notchSurfaceTheme}
          icon={<Palette size={14} />}
          className="shrink-0"
        >
          <div className="flex gap-1.5">
            {(['dark', 'light', 'system'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onPatch({ theme: mode })}
                className={`studio-control min-h-[36px] flex-1 px-2 text-xs font-semibold ${
                  settings.theme === mode
                    ? 'border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-bright)]'
                    : 'text-[var(--ws-text-secondary)]'
                }`}
              >
                {mode === 'dark'
                  ? t.studio.themeDark
                  : mode === 'light'
                    ? t.studio.themeLight
                    : t.studio.themeSystem}
              </button>
            ))}
          </div>

          <div className="mt-2.5 grid gap-2">
            <div className="ws-tile flex min-h-[42px] items-center justify-between gap-2 px-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--ws-text-primary)]">
                <input
                  type="checkbox"
                  checked={ap.custom_bg_color !== null}
                  onChange={(e) =>
                    patchAp({ custom_bg_color: e.target.checked ? '#09090B' : null })
                  }
                  className="h-4 w-4 accent-emerald-500"
                />
                <span>{t.studio.customBg}</span>
              </label>
              <input
                type="color"
                disabled={ap.custom_bg_color === null}
                value={ap.custom_bg_color ?? '#09090B'}
                onChange={(e) => patchAp({ custom_bg_color: e.target.value })}
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent disabled:opacity-40"
              />
            </div>

            <label className="ws-tile flex min-h-[42px] items-center justify-between gap-2 px-3 text-xs">
              <span className="font-medium text-[var(--ws-text-primary)]">
                {t.studio.globalAccent}
              </span>
              <input
                type="color"
                value={ap.accent_color}
                onChange={(e) => patchAp({ accent_color: e.target.value })}
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              />
            </label>
          </div>
        </BentoCard>

        <BentoCard
          title={t.studio.sensorColors}
          icon={<Sparkles size={14} />}
          className="min-h-0 flex-1"
        >
          <div className="grid grid-cols-2 gap-2">
            {(['cpu', 'ram', 'gpu', 'network', 'temperature', 'disk'] as const).map((key) => (
              <label
                key={key}
                className="ws-tile flex min-h-[44px] items-center justify-between px-3 text-xs font-semibold text-[var(--ws-text-primary)]"
              >
                <span className="uppercase">{key}</span>
                <input
                  type="color"
                  value={settings.sensor_colors[key]}
                  onChange={(e) =>
                    onPatch({
                      sensor_colors: {
                        ...settings.sensor_colors,
                        [key]: e.target.value,
                      },
                    })
                  }
                  className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
                />
              </label>
            ))}
          </div>
        </BentoCard>
      </div>

      {/* Right 8 cols: 10 Geometry Sliders + Dimension Overrides */}
      <BentoCard
        title={t.tabs.appearance}
        icon={<SlidersHorizontal size={14} />}
        className="min-h-0 lg:col-span-8"
        bodyClassName="flex min-h-0 flex-col justify-between gap-3"
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.scale}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {Math.round(settings.scale * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0.7}
              max={1.6}
              step={0.05}
              value={settings.scale}
              onChange={(e) => onPatch({ scale: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.opacity}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {Math.round(settings.opacity * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0.4}
              max={1}
              step={0.02}
              value={settings.opacity}
              onChange={(e) => onPatch({ opacity: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.blurIntensity}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.blur_intensity}px
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={32}
              step={1}
              value={ap.blur_intensity}
              onChange={(e) => patchAp({ blur_intensity: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.borderRadius}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.border_radius}px
              </span>
            </span>
            <input
              type="range"
              min={8}
              max={32}
              step={1}
              value={ap.border_radius}
              onChange={(e) => patchAp({ border_radius: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.shadowIntensity}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {Math.round(ap.shadow_intensity * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={ap.shadow_intensity}
              onChange={(e) => patchAp({ shadow_intensity: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.animationDuration}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.animation_duration_ms}ms
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={600}
              step={20}
              value={ap.animation_duration_ms}
              onChange={(e) => patchAp({ animation_duration_ms: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.padding}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.padding}px
              </span>
            </span>
            <input
              type="range"
              min={4}
              max={20}
              step={1}
              value={ap.padding}
              onChange={(e) => patchAp({ padding: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.spacing}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.spacing}px
              </span>
            </span>
            <input
              type="range"
              min={4}
              max={20}
              step={1}
              value={ap.spacing}
              onChange={(e) => patchAp({ spacing: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.fontSize}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.font_size}px
              </span>
            </span>
            <input
              type="range"
              min={9}
              max={16}
              step={1}
              value={ap.font_size}
              onChange={(e) => patchAp({ font_size: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="ws-tile space-y-1.5 p-2.5 text-xs">
            <span className="flex justify-between text-[var(--ws-text-secondary)]">
              <span>{t.studio.iconSize}</span>
              <span className="telemetry-value font-semibold text-[var(--ws-text-primary)]">
                {ap.icon_size}px
              </span>
            </span>
            <input
              type="range"
              min={8}
              max={18}
              step={1}
              value={ap.icon_size}
              onChange={(e) => patchAp({ icon_size: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>
        </div>

        <div className="grid gap-3 border-t border-[var(--ws-border)] pt-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="text-[var(--ws-text-secondary)]">{t.studio.widthOverride}</span>
            <input
              type="number"
              min={60}
              max={480}
              placeholder={t.studio.autoSize}
              value={ap.notch_width_override ?? ''}
              onChange={(e) =>
                patchAp({
                  notch_width_override: e.target.value ? Number(e.target.value) : null,
                })
              }
              className="studio-control min-h-[38px] w-full px-3 text-sm"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-[var(--ws-text-secondary)]">{t.studio.heightOverride}</span>
            <input
              type="number"
              min={40}
              max={600}
              placeholder={t.studio.autoSize}
              value={ap.notch_height_override ?? ''}
              onChange={(e) =>
                patchAp({
                  notch_height_override: e.target.value ? Number(e.target.value) : null,
                })
              }
              className="studio-control min-h-[38px] w-full px-3 text-sm"
            />
          </label>
        </div>
      </BentoCard>
    </div>
  );
}
