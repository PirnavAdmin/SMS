import React, { useState, useEffect, memo } from 'react';
import { Menu, X, LogIn } from 'lucide-react';
import { subscribeScrollProgress } from '../hooks/useScrollProgress';
import pirnavLogo from '../../../../../assets/pirnav-school-logo.png';

interface FloatingNavProps {
  onLoginClick: (role?: string) => void;
  onPreloadLogin?: () => void;
  isNavigatingToLogin?: boolean;
  logoUrl?: string;
  companyName?: string;
  tagline?: string;
}

const LINKS = [
  { label: 'Home', id: 'hero' },
  { label: 'Features', id: 'features' },
  { label: 'Modules', id: 'modules' },
  { label: 'Workspace', id: 'product-showcase' },
  { label: 'Subscriptions', id: 'subscriptions' },
  { label: 'Contact', id: 'contact' },
];

export const FloatingNav: React.FC<FloatingNavProps> = memo(({
  onLoginClick,
  onPreloadLogin,
  isNavigatingToLogin = false,
  logoUrl,
  companyName,
  tagline,
}) => {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    return subscribeScrollProgress((_p, scrollY) => {
      const next = scrollY > 20;
      setScrolled((prev) => (prev === next ? prev : next));
    });
  }, []);

  const scrollToSection = (id: string) => {
    setOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const displayLogo = logoUrl || pirnavLogo;

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-[60] transition-all duration-300 ${
          scrolled
            ? 'bg-[#f4fbfa]/95 backdrop-blur-md border-b border-[#dceaf2] shadow-[0_2px_8px_rgba(15,23,42,0.06)]'
            : 'bg-[#f4fbfa]/85 backdrop-blur-sm border-b border-[#dceaf2]/70'
        }`}
      >
        <nav className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-3 py-2 sm:gap-4 sm:px-5 sm:py-2.5 lg:px-6">
          {/* Pirnav Logo */}
          <a
            href="#hero"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 lg:flex-initial group"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.06)] border border-[#dceaf2] transition-transform duration-300 group-hover:scale-105 sm:h-10 sm:w-10">
              <img
                src={displayLogo}
                alt={companyName || 'Pirnav Schools'}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-bold tracking-tight text-[#172334] sm:text-base">
                {companyName || 'Pirnav SMS'}
              </span>
              <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-[#087bae]">
                {tagline || 'School Management'}
              </span>
            </div>
          </a>

          {/* Desktop Navigation Links */}
          <div className="hidden items-center gap-6 lg:flex">
            {LINKS.map((l) => (
              <button
                key={l.id}
                type="button"
                className="text-sm font-medium text-[#64748b] transition-colors hover:text-[#087bae] cursor-pointer"
                onClick={() => scrollToSection(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>

          {/* Action Buttons */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              disabled={isNavigatingToLogin}
              className="hidden sm:inline-flex min-w-[96px] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)] transition-[transform,box-shadow,filter,opacity] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(8,123,174,0.3)] hover:brightness-105 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-80 cursor-pointer sm:px-5 sm:text-sm"
              style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
              onMouseEnter={() => onPreloadLogin?.()}
              onFocus={() => onPreloadLogin?.()}
              onClick={() => onLoginClick()}
            >
              {isNavigatingToLogin ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/35 border-t-white" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              <span>Login</span>
            </button>

            {/* Mobile / Tablet Menu Toggle */}
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-lg border border-[#d9e7f0] bg-white p-2 text-[#172334] lg:hidden cursor-pointer"
              onClick={() => setOpen(!open)}
              aria-label="Toggle navigation menu"
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </nav>
      </header>

      {open && (
        <div className="fixed inset-0 z-[55] flex flex-col items-center justify-center gap-4 overflow-y-auto bg-[#f5f9fc]/98 px-6 pt-20 pb-8 backdrop-blur-md lg:hidden">
          {LINKS.map((l) => (
            <button
              key={l.id}
              type="button"
              className="text-base font-semibold text-[#172334] transition-colors hover:text-[#087bae] cursor-pointer sm:text-lg"
              onClick={() => scrollToSection(l.id)}
            >
              {l.label}
            </button>
          ))}
          <div className="mt-3 flex w-full max-w-xs flex-col gap-3">
            <button
              type="button"
              disabled={isNavigatingToLogin}
              className="flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-semibold text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)] transition-[transform,box-shadow,filter,opacity] duration-200 ease-out hover:brightness-105 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-80 cursor-pointer"
              style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
              onMouseEnter={() => onPreloadLogin?.()}
              onClick={() => {
                setOpen(false);
                onLoginClick();
              }}
            >
              {isNavigatingToLogin ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              <span>Login</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
});
