import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  FolderClosed,
  Monitor,
  Moon,
  Sun,
} from 'lucide-react';
import type { ThemePreference } from '../shared/types.ts';
import { BrandMark } from './Illustrations.tsx';

interface TopBarProps {
  activeRoute: 'upload' | 'share' | 'delete';
  onNavigateHome: () => void;
  onOpenHowItWorks: () => void;
  themePreference: ThemePreference;
  effectiveTheme: 'light' | 'dark';
  onThemeChange: (next: ThemePreference) => void;
  wideContainer?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeRoute,
  onNavigateHome,
  onOpenHowItWorks,
  themePreference,
  effectiveTheme,
  onThemeChange,
  wideContainer = false,
}) => {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [themeMenuOpen]);

  const handleHomeClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onNavigateHome();
  };

  return (
    <header className="topbar">
      <div className={`topbar-inner ${wideContainer ? 'is-wide' : ''}`}>
        <a href="/" onClick={handleHomeClick} className="brand">
          <BrandMark />
          <span>ZipLink</span>
        </a>

        <span className="brand-divider" aria-hidden="true" />

        <nav aria-label="Primary" className="primary-nav">
          <a
            href="/"
            onClick={handleHomeClick}
            className={activeRoute === 'upload' ? 'nav-active' : undefined}
          >
            <FolderClosed size={16} />
            <span>Workspace</span>
          </a>
        </nav>

        <div className="topbar-actions">
          <button type="button" className="help-link" onClick={onOpenHowItWorks}>
            <CircleHelp size={16} />
            <span>How it works</span>
          </button>

          {activeRoute !== 'upload' && (
            <button
              type="button"
              onClick={onNavigateHome}
              className="primary-button !min-h-[34px] !px-3 !py-1.5 !text-xs"
            >
              <span>New upload</span>
              <ArrowUpRight size={14} />
            </button>
          )}

          <span className="action-divider" aria-hidden="true" />

          <div className="theme-control" ref={themeRef}>
            <button
              type="button"
              className="theme-button"
              title="Appearance"
              aria-label="Choose appearance"
              aria-haspopup="menu"
              aria-expanded={themeMenuOpen}
              onClick={() => setThemeMenuOpen((prev) => !prev)}
            >
              {themePreference === 'system' ? (
                <Monitor size={17} />
              ) : effectiveTheme === 'dark' ? (
                <Moon size={17} />
              ) : (
                <Sun size={18} />
              )}
              <ChevronDown size={12} />
            </button>

            {themeMenuOpen && (
              <div className="theme-menu" role="menu">
                <p>APPEARANCE</p>
                {(['light', 'dark', 'system'] as ThemePreference[]).map((opt) => {
                  const Icon = opt === 'light' ? Sun : opt === 'dark' ? Moon : Monitor;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="menuitemradio"
                      aria-checked={themePreference === opt}
                      onClick={() => {
                        onThemeChange(opt);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <Icon size={15} />
                      <span>{opt[0].toUpperCase() + opt.slice(1)}</span>
                      {themePreference === opt && <Check className="theme-check" size={14} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
