import type { ComponentType, ReactNode } from 'react';
import type { Language } from '../../types';
import { LanguagePill, ThemeModeSwitch } from './WorkspacePrimitives';

export interface TopNavItem<T extends string> {
  id: T;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
}

interface TopPillNavProps<T extends string> {
  brandTitle: string;
  brandSubtitle?: string;
  navLabel: string;
  items: TopNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  actions?: ReactNode;
  cta?: {
    label: string;
    icon: ComponentType<{ size?: number; className?: string }>;
    onClick: () => void;
  };
  themeMode: 'dark' | 'light';
  onThemeChange: (next: 'dark' | 'light') => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
}

export function TopPillNav<T extends string>({
  brandTitle,
  brandSubtitle,
  navLabel,
  items,
  activeId,
  onSelect,
  actions,
  cta,
  themeMode,
  onThemeChange,
  language,
  onLanguageChange,
}: TopPillNavProps<T>) {
  const CtaIcon = cta?.icon;

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-4 py-2 lg:px-5">
      {/* Brand mark */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ws-border)] bg-[var(--ws-nav-bg)] text-[var(--ws-accent-bright)] shadow-[var(--ws-shadow-pill)]"
          aria-hidden="true"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="3" width="7" height="7" rx="2" fill="currentColor" opacity="0.95" />
            <rect x="14" y="3" width="7" height="7" rx="2" fill="currentColor" opacity="0.45" />
            <rect x="3" y="14" width="7" height="7" rx="2" fill="currentColor" opacity="0.55" />
            <rect x="14" y="14" width="7" height="7" rx="2" fill="currentColor" opacity="0.9" />
          </svg>
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold leading-tight tracking-tight text-[var(--ws-text-primary)]">
            {brandTitle}
          </h1>
          {brandSubtitle && (
            <p className="truncate text-[10px] leading-tight text-[var(--ws-text-muted)]">
              {brandSubtitle}
            </p>
          )}
        </div>
      </div>

      {/* Center expandable icon-pill navigation */}
      <nav
        aria-label={navLabel}
        className="ws-pill-bar flex flex-wrap items-center gap-1 p-1"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              title={item.label}
              onClick={() => onSelect(item.id)}
              className={`ws-pill-btn inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 text-xs font-semibold ${
                active
                  ? 'bg-[var(--ws-nav-active-bg)] px-3.5 text-[var(--ws-nav-active-fg)] shadow-sm'
                  : 'w-9 px-0 text-[var(--ws-text-secondary)]'
              }`}
            >
              <Icon size={15} />
              {active && <span className="whitespace-nowrap">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Right utility & theme cluster */}
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {cta && CtaIcon && (
          <button
            type="button"
            onClick={cta.onClick}
            className="ws-cta-btn inline-flex items-center gap-1.5 px-4 text-xs font-bold"
          >
            <CtaIcon size={14} />
            <span>{cta.label}</span>
          </button>
        )}
        <ThemeModeSwitch mode={themeMode} onChange={onThemeChange} />
        <LanguagePill language={language} onChange={onLanguageChange} />
      </div>
    </header>
  );
}
