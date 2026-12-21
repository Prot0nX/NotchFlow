import { memo } from 'react';
import {
  BarChart3,
  Globe,
  Layers,
  Moon,
  Palette,
  Sliders,
  Sun,
} from 'lucide-react';
import type { Language, StudioSkin } from '../../types';
import { useI18n } from '../../i18n';

export type CarbonPageId = 'analytics' | 'design' | 'system';

interface CarbonSidebarProps {
  activePage: CarbonPageId;
  onSelectPage: (page: CarbonPageId) => void;
  skin: StudioSkin;
  onToggleSkin: () => void;
  themeMode: 'dark' | 'light';
  onToggleTheme: () => void;
  language: Language;
  onToggleLanguage: () => void;
}

/** Narrow 64px left/start icon rail matching the Carbon Amber reference shell. */
export const CarbonSidebar = memo(function CarbonSidebar({
  activePage,
  onSelectPage,
  skin,
  onToggleSkin,
  themeMode,
  onToggleTheme,
  language,
  onToggleLanguage,
}: CarbonSidebarProps) {
  const { t } = useI18n();

  const mainItems: { id: CarbonPageId; label: string; icon: typeof BarChart3 }[] = [
    { id: 'analytics', label: t.tabs.analytics, icon: BarChart3 },
    { id: 'design', label: t.tabs.design, icon: Palette },
    { id: 'system', label: t.tabs.system, icon: Sliders },
  ];

  return (
    <aside
      className="flex w-[64px] shrink-0 flex-col items-center justify-between border-e border-[var(--ws-border)] bg-[var(--ws-nav-bg)] py-3"
      aria-label="Studio navigation"
    >
      <div className="flex flex-col items-center gap-4">
        {/* Brand emblem */}
        <div
          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-bright)]"
          title={t.studioTitle}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="2" fill="currentColor" opacity="0.95" />
            <rect x="14" y="3" width="7" height="7" rx="2" fill="currentColor" opacity="0.45" />
            <rect x="3" y="14" width="7" height="7" rx="2" fill="currentColor" opacity="0.55" />
            <rect x="14" y="14" width="7" height="7" rx="2" fill="currentColor" opacity="0.9" />
          </svg>
        </div>

        {/* MAIN group */}
        <nav className="flex flex-col items-center gap-1.5" aria-label="Main pages">
          <span className="mb-0.5 text-[9px] font-bold tracking-widest text-[var(--ws-text-muted)]">
            {t.carbon.mainGroup}
          </span>
          {mainItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                title={item.label}
                onClick={() => onSelectPage(item.id)}
                className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border ${
                  active
                    ? 'border-[var(--ws-border-strong)] bg-[var(--ws-nav-active-bg)] text-[var(--ws-nav-active-fg)] shadow-sm'
                    : 'border-transparent text-[var(--ws-text-muted)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)]'
                }`}
                style={{
                  transitionProperty: 'background-color, border-color, color',
                  transitionDuration: '150ms',
                }}
              >
                <Icon size={18} />
              </button>
            );
          })}
        </nav>

        {/* SETUP group */}
        <div className="flex flex-col items-center gap-1.5 border-t border-[var(--ws-border)] pt-3">
          <span className="mb-0.5 text-[9px] font-bold tracking-widest text-[var(--ws-text-muted)]">
            {t.carbon.setupGroup}
          </span>
          <button
            type="button"
            aria-label={t.carbon.switchSkin}
            title={`${t.carbon.switchSkin} (${skin})`}
            onClick={onToggleSkin}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[var(--ws-accent-bright)] hover:bg-[var(--ws-control-hover)]"
          >
            <Layers size={17} />
          </button>
          <button
            type="button"
            aria-label={themeMode === 'dark' ? t.workspace.switchToLight : t.workspace.switchToDark}
            title={themeMode === 'dark' ? t.workspace.themeLightLabel : t.workspace.themeDarkLabel}
            onClick={onToggleTheme}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)]"
          >
            {themeMode === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            aria-label={language === 'en' ? 'فارسی' : 'EN'}
            title={language === 'en' ? 'فارسی' : 'EN'}
            onClick={onToggleLanguage}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[var(--ws-text-secondary)] hover:bg-[var(--ws-control-hover)] hover:text-[var(--ws-text-primary)]"
          >
            <Globe size={17} />
          </button>
        </div>
      </div>

      {/* Bottom status monogram */}
      <div
        className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] text-[11px] font-extrabold text-[var(--ws-accent-bright)]"
        title={t.appName}
      >
        NF
      </div>
    </aside>
  );
});
