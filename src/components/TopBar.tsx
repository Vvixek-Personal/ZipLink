import React from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import type { ThemePreference } from '../shared/types.ts';
import { ThemeSelector } from './ThemeSelector.tsx';

interface TopBarProps {
  activeRoute: 'upload' | 'share' | 'delete';
  onNavigateHome: () => void;
  themePreference: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
  wideContainer?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeRoute,
  onNavigateHome,
  themePreference,
  onThemeChange,
  wideContainer = false,
}) => {
  const handleHomeClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigateHome();
  };

  return (
    <header className="sticky top-0 z-20 border-b border-[color-mix(in_srgb,var(--line)_78%,transparent)] bg-[color-mix(in_srgb,var(--page)_88%,transparent)] backdrop-blur-md">
      <div
        className={`mx-auto flex min-h-[68px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-7 ${
          wideContainer ? 'max-w-[1460px]' : 'max-w-[1220px]'
        }`}
      >
        <a
          href="/"
          onClick={handleHomeClick}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 text-[17px] font-bold tracking-[-0.04em] text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--green)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <span
            aria-hidden="true"
            className="grid h-8 w-8 place-items-center rounded-[10px] bg-[var(--green)] text-[var(--page)] transition-transform duration-200 hover:-rotate-6"
          >
            <Link2 className="h-[17px] w-[17px]" strokeWidth={2.2} />
          </span>
          <span>
            ZipLink<span className="text-[var(--lime)]">.</span>
          </span>
        </a>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-8 text-[13px] font-medium text-[var(--muted)]"
        >
          <a
            href="/"
            onClick={handleHomeClick}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[var(--ink)] hover:underline underline-offset-4 ${
              activeRoute === 'upload' ? 'text-[var(--ink)]' : ''
            }`}
          >
            Upload
          </a>
          <a
            href="/#how-it-works"
            onClick={(e) => {
              if (activeRoute !== 'upload') {
                e.preventDefault();
                onNavigateHome();
                setTimeout(() => {
                  document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
                }, 50);
              }
            }}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--ink)] hover:underline underline-offset-4"
          >
            How it works
          </a>
          <a
            href="/#limits"
            onClick={(e) => {
              if (activeRoute !== 'upload') {
                e.preventDefault();
                onNavigateHome();
                setTimeout(() => {
                  document.getElementById('limits')?.scrollIntoView({ behavior: 'smooth' });
                }, 50);
              }
            }}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[var(--ink)] hover:underline underline-offset-4"
          >
            Privacy &amp; limits
          </a>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeSelector value={themePreference} onChange={onThemeChange} />
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-[11px] bg-[var(--green)] px-3.5 py-2 text-xs font-semibold text-[var(--page)] transition-all duration-150 hover:-translate-y-px hover:bg-[var(--green-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--green)]"
          >
            <span>{activeRoute === 'upload' ? 'Share a file' : 'New upload'}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};
