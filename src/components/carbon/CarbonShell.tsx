import { useState, type ReactNode } from 'react';
import { Bell, Check, Layers, Search, Thermometer } from 'lucide-react';
import type { AppSettings, HardwareSnapshot, StudioSkin } from '../../types';
import { formatTemperature } from '../../lib/format';
import { useI18n } from '../../i18n';
import { CarbonSidebar, type CarbonPageId } from './CarbonSidebar';

interface CarbonShellProps {
  page: CarbonPageId;
  onSelectPage: (page: CarbonPageId) => void;
  settings: AppSettings;
  snapshot: HardwareSnapshot | null;
  effectiveTheme: 'dark' | 'light';
  statusMsg: { kind: 'ok' | 'err'; text: string } | null;
  onToggleSkin: (next: StudioSkin) => void;
  onToggleTheme: (next: 'dark' | 'light') => void;
  onToggleLanguage: (next: 'en' | 'fa') => void;
  children: ReactNode;
}

/**
 * Full-height second skin shell (.skin-carbon) featuring a narrow 64px sidebar,
 * minimalist top search bar, live temperature pill, and skin switcher.
 */
export function CarbonShell({
  page,
  onSelectPage,
  settings,
  snapshot,
  effectiveTheme,
  statusMsg,
  onToggleSkin,
  onToggleTheme,
  onToggleLanguage,
  children,
}: CarbonShellProps) {
  const { t, dir } = useI18n();
  const [search, setSearch] = useState('');

  const handleSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    if (q.includes('design') || q.includes('layout') || q.includes('widget') || q.includes('color') || q.includes('theme')) {
      onSelectPage('design');
    } else if (q.includes('sys') || q.includes('alert') || q.includes('profile') || q.includes('ping') || q.includes('top')) {
      onSelectPage('system');
    } else {
      onSelectPage('analytics');
    }
  };

  const cpuTemp = snapshot?.cpu.temperature_c.value ?? null;

  return (
    <div
      dir={dir}
      data-testid="carbon-shell"
      className={`skin-carbon ${effectiveTheme} ws-shell flex h-screen w-full overflow-hidden`}
    >
      <CarbonSidebar
        activePage={page}
        onSelectPage={onSelectPage}
        skin={settings.studio_skin}
        onToggleSkin={() => onToggleSkin('syntrix')}
        themeMode={effectiveTheme}
        onToggleTheme={() => onToggleTheme(effectiveTheme === 'dark' ? 'light' : 'dark')}
        language={settings.language}
        onToggleLanguage={() => onToggleLanguage(settings.language === 'en' ? 'fa' : 'en')}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Minimal Carbon Topbar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:px-5">
          <label className="relative flex w-full max-w-xs items-center">
            <Search
              size={14}
              className="pointer-events-none absolute start-3 text-[var(--ws-text-muted)]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKey}
              placeholder={t.carbon.searchPlaceholder}
              className="studio-control min-h-[34px] w-full rounded-full ps-9 pe-3 text-xs placeholder:text-[var(--ws-text-muted)]"
            />
          </label>

          <div className="flex items-center gap-2">
            {statusMsg && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  statusMsg.kind === 'ok'
                    ? 'border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-bright)]'
                    : 'border-rose-500/35 bg-rose-500/15 text-[var(--ws-rose-text)]'
                }`}
              >
                {statusMsg.kind === 'ok' && <Check size={11} />}
                {statusMsg.text}
              </span>
            )}

            <button
              type="button"
              onClick={() => onSelectPage('system')}
              aria-label={t.tabs.alerts}
              className="ws-pill-btn flex h-[34px] w-[34px] min-h-[34px] min-w-[34px] items-center justify-center border border-[var(--ws-border)] bg-[var(--ws-control-bg)]"
            >
              <Bell size={14} />
            </button>

            <span className="telemetry-value inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--ws-border)] bg-[var(--ws-control-bg)] px-3 text-xs font-semibold text-[var(--ws-text-primary)]">
              <Thermometer size={13} className="text-[var(--ws-accent-bright)]" />
              {formatTemperature(cpuTemp, settings.temp_unit)}
            </span>

            <button
              type="button"
              data-testid="skin-switcher-btn"
              onClick={() => onToggleSkin('syntrix')}
              className="ws-pill-btn inline-flex min-h-[34px] items-center gap-1.5 border border-[var(--ws-border-strong)] bg-[var(--ws-accent-soft)] px-3 text-xs font-semibold text-[var(--ws-accent-bright)]"
            >
              <Layers size={13} />
              <span>{t.carbon.skinSyntrix}</span>
            </button>
          </div>
        </header>

        {/* Main zero-scroll content area */}
        <main className="mx-auto flex min-h-0 w-full max-w-[1720px] flex-1 flex-col px-4 pb-3.5 lg:px-5">
          {children}
        </main>
      </div>
    </div>
  );
}
