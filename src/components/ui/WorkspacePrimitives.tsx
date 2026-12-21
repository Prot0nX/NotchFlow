import { memo, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { Language } from '../../types';
import { useI18n } from '../../i18n';

export type GlowTone = 'none' | 'emerald' | 'amber' | 'cyan' | 'blue' | 'violet' | 'rose';

const GLOW_CLASS: Record<GlowTone, string> = {
  none: '',
  emerald: 'ws-glow-emerald',
  amber: 'ws-glow-amber',
  cyan: 'ws-glow-cyan',
  blue: 'ws-glow-blue',
  violet: 'ws-glow-violet',
  rose: 'ws-glow-rose',
};

interface BentoCardProps {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
  glow?: GlowTone;
  className?: string;
  bodyClassName?: string;
  testId?: string;
  children: ReactNode;
}

export const BentoCard = memo(function BentoCard({
  title,
  subtitle,
  icon,
  action,
  glow = 'none',
  className = '',
  bodyClassName = '',
  testId,
  children,
}: BentoCardProps) {
  return (
    <section
      data-testid={testId}
      className={`ws-card flex min-h-0 flex-col p-4 ${GLOW_CLASS[glow]} ${className}`}
    >
      {(title || action) && (
        <header className="mb-3 flex shrink-0 items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {icon && (
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] text-[var(--ws-text-primary)]"
                aria-hidden="true"
              >
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {title && (
                <h2 className="truncate text-[13px] font-semibold tracking-tight text-[var(--ws-text-primary)]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="truncate text-[10.5px] text-[var(--ws-text-muted)]">{subtitle}</p>
              )}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={`min-w-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
});

interface KpiTileProps {
  label: string;
  value: string;
  subValue?: string;
  glow?: GlowTone;
  accentColor?: string;
  className?: string;
}

export const KpiTile = memo(function KpiTile({
  label,
  value,
  subValue,
  glow = 'none',
  accentColor,
  className = '',
}: KpiTileProps) {
  return (
    <div className={`ws-tile flex flex-col justify-between gap-1 p-2.5 ${GLOW_CLASS[glow]} ${className}`}>
      <span className="truncate text-[10px] font-medium text-[var(--ws-text-secondary)]">
        {label}
      </span>
      <div
        className="telemetry-value text-base font-bold leading-tight text-[var(--ws-text-primary)]"
        style={accentColor ? { color: accentColor } : undefined}
      >
        {value}
      </div>
      {subValue && (
        <span className="telemetry-value truncate text-[10px] font-medium text-[var(--ws-text-muted)]">
          {subValue}
        </span>
      )}
    </div>
  );
});

interface HatchedProgressBarProps {
  label: string;
  valueText: string;
  percent: number | null;
  color: string;
  subLabel?: string;
  onClick?: () => void;
}

export const HatchedProgressBar = memo(function HatchedProgressBar({
  label,
  valueText,
  percent,
  color,
  subLabel,
  onClick,
}: HatchedProgressBarProps) {
  const clamped = percent !== null && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const content = (
    <>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--ws-text-secondary)]">
          <span className="truncate">{label}</span>
          {subLabel && (
            <span className="telemetry-value shrink-0 text-[10px] text-[var(--ws-text-muted)]">
              {subLabel}
            </span>
          )}
        </span>
        <span className="telemetry-value shrink-0 font-semibold text-[var(--ws-text-primary)]">
          {valueText}
        </span>
      </div>
      <div className="ws-hatched-track relative h-2.5 w-full overflow-hidden rounded-full border border-[var(--ws-border)]">
        <div
          className="h-full rounded-full"
          style={{
            width: `${clamped}%`,
            backgroundColor: color,
            boxShadow: `0 0 12px ${color}40`,
            transitionProperty: 'width',
            transitionDuration: '280ms',
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full cursor-pointer rounded-[12px] p-1 text-start focus-visible:outline-2 focus-visible:outline-[var(--ws-accent-bright)]"
      >
        {content}
      </button>
    );
  }
  return <div className="w-full">{content}</div>;
});

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

/** Custom pill toggle switch replacing native browser checkboxes. */
export const ToggleSwitch = memo(function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full border p-0.5 disabled:cursor-not-allowed disabled:opacity-45 ${
        checked
          ? 'border-transparent bg-[var(--ws-accent)]'
          : 'border-[var(--ws-border-strong)] bg-[var(--ws-control-bg)]'
      }`}
      style={{
        transitionProperty: 'background-color, border-color',
        transitionDuration: '160ms',
        transitionTimingFunction: 'ease-out',
      }}
    >
      <span
        aria-hidden="true"
        className={`h-[16px] w-[16px] rounded-full shadow-sm ${
          checked
            ? 'translate-x-[18px] rtl:-translate-x-[18px] bg-[var(--ws-accent-fg)]'
            : 'translate-x-0 bg-[var(--ws-text-secondary)]'
        }`}
        style={{
          transitionProperty: 'transform, background-color',
          transitionDuration: '180ms',
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </button>
  );
});

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedPillProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedPill<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className = '',
}: SegmentedPillProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`cursor-pointer rounded-full font-semibold whitespace-nowrap ${
              size === 'sm' ? 'min-h-[28px] px-2.5 text-[11px]' : 'min-h-[34px] px-3.5 text-xs'
            } ${
              active
                ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)] shadow-sm'
                : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
            }`}
            style={{
              transitionProperty: 'background-color, color, box-shadow',
              transitionDuration: '150ms',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface ThemeModeSwitchProps {
  mode: 'dark' | 'light';
  onChange: (next: 'dark' | 'light') => void;
}

export const ThemeModeSwitch = memo(function ThemeModeSwitch({
  mode,
  onChange,
}: ThemeModeSwitchProps) {
  const { t } = useI18n();
  return (
    <div
      data-testid="workspace-theme-switch"
      className="flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5"
      role="group"
      aria-label={t.studio.theme}
    >
      <button
        type="button"
        aria-label={t.workspace.switchToDark}
        aria-pressed={mode === 'dark'}
        title={t.workspace.themeDarkLabel}
        onClick={() => onChange('dark')}
        className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full ${
          mode === 'dark'
            ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-accent-bright)] shadow-sm'
            : 'text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)]'
        }`}
        style={{
          transitionProperty: 'background-color, color, transform',
          transitionDuration: '150ms',
        }}
      >
        <Moon size={14} />
      </button>
      <button
        type="button"
        aria-label={t.workspace.switchToLight}
        aria-pressed={mode === 'light'}
        title={t.workspace.themeLightLabel}
        onClick={() => onChange('light')}
        className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full ${
          mode === 'light'
            ? 'bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)] shadow-sm'
            : 'text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)]'
        }`}
        style={{
          transitionProperty: 'background-color, color, transform',
          transitionDuration: '150ms',
        }}
      >
        <Sun size={14} />
      </button>
    </div>
  );
});

interface LanguagePillProps {
  language: Language;
  onChange: (lang: Language) => void;
}

export const LanguagePill = memo(function LanguagePill({
  language,
  onChange,
}: LanguagePillProps) {
  return (
    <div className="flex items-center rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] p-0.5">
      {(['en', 'fa'] as const).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => onChange(lang)}
          className={`min-h-[32px] min-w-[40px] cursor-pointer rounded-full px-2.5 text-xs font-semibold ${
            language === lang
              ? 'bg-[var(--ws-accent)] text-[var(--ws-accent-fg)]'
              : 'text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)]'
          }`}
          style={{
            transitionProperty: 'background-color, color',
            transitionDuration: '150ms',
          }}
        >
          {lang === 'en' ? 'EN' : 'فارسی'}
        </button>
      ))}
    </div>
  );
});
