import React, { useState, useEffect, memo } from 'react';
import { Menu, X, ArrowRight, LogIn } from 'lucide-react';
import { subscribeScrollProgress } from '../hooks/useScrollProgress';
import pirnavLogo from '../../../../../assets/pirnav-school-logo.png';

interface FloatingNavProps {
  onLoginClick: (role?: string) => void;
  logoUrl?: string;
  companyName?: string;
}

const LINKS = [
  { label: 'Attendance', id: 'attendance-feature' },
  { label: 'Finance', id: 'finance-feature' },
  { label: 'Transport', id: 'transport-feature' },
  { label: 'Modules', id: 'modules' },
  { label: 'Product', id: 'product-showcase' },
  { label: 'Ecosystem', id: 'ecosystem' },
];

export const FloatingNav: React.FC<FloatingNavProps> = memo(({ onLoginClick, logoUrl, companyName }) => {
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
        <nav className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          {/* Pirnav Logo */}
          <a
            href="#hero"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex shrink-0 items-center gap-3 group"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.06)] border border-[#dceaf2] transition-transform duration-300 group-hover:scale-105">
              <img
                src={displayLogo}
                alt={companyName || 'Pirnav Schools'}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight text-[#172334] sm:text-base">
                {companyName || 'Pirnav SMS'}
              </span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-[#087bae] sm:block">
                School Management
              </span>
            </div>
          </a>

          {/* Desktop Navigation Links */}
          <div className="hidden items-center gap-6 lg:flex">
            {LINKS.map((l) => (
              <button
                key={l.id}
                type="button"
                className="text-sm font-medium text-[#64748b] transition-colors hover:text-[#087bae]"
                onClick={() => scrollToSection(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>

          {/* Desktop Buttons — Exact PeopleHRSync style */}
          <div className="hidden shrink-0 items-center gap-3 md:flex">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-5 py-2 text-sm font-semibold text-[#087bae] transition-colors hover:bg-[#d7effa]"
              onClick={() => onLoginClick()}
            >
              <LogIn className="h-3.5 w-3.5" />
              Login
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)] transition-all hover:brightness-105"
              style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
              onClick={() => onLoginClick()}
            >
              Get Started
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border border-[#d9e7f0] bg-white p-2 text-[#172334] md:hidden"
            onClick={() => setOpen(!open)}
            aria-label="Toggle navigation menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </nav>
      </header>

      {open && (
        <div className="fixed inset-0 z-[55] flex flex-col items-center justify-center gap-5 bg-[#f5f9fc]/98 px-6 backdrop-blur-md md:hidden">
          {LINKS.map((l) => (
            <button
              key={l.id}
              type="button"
              className="text-lg font-semibold text-[#172334] transition-colors hover:text-[#087bae]"
              onClick={() => scrollToSection(l.id)}
            >
              {l.label}
            </button>
          ))}
          <div className="mt-4 flex w-full max-w-xs flex-col gap-3">
            <button
              type="button"
              className="flex w-full items-center justify-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-6 py-3 text-base font-semibold text-[#087bae]"
              onClick={() => {
                setOpen(false);
                onLoginClick();
              }}
            >
              <LogIn className="h-4 w-4" />
              Login
            </button>
            <button
              type="button"
              className="flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-semibold text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)]"
              style={{ background: 'linear-gradient(135deg, #087bae 0%, #18bcef 100%)' }}
              onClick={() => {
                setOpen(false);
                onLoginClick();
              }}
            >
              Get Started
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
});
