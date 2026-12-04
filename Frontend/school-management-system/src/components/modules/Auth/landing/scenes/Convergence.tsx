import React, { useRef, useEffect, useState, memo } from 'react';
import { createPortal } from 'react-dom';
import { MagneticButton } from '../components/MagneticButton';
import { ArrowRight, MapPin, Phone, Mail, Globe, ShieldCheck, X, Building2 } from 'lucide-react';
import { useRevealOnScroll } from '../hooks/useRevealOnScroll';

interface ConvergenceProps {
  onLoginClick: (role?: string) => void;
  onPreloadLogin?: () => void;
  isNavigatingToLogin?: boolean;
  logoUrl?: string;
  companyName?: string;
  tagline?: string;
  address?: string;
  supportEmail?: string;
  supportPhone?: string;
  websiteUrl?: string;
}

const PORTAL_ROLES = [
  { id: 'Admin', label: 'Administrator', color: '#087bae' },
  { id: 'Teacher', label: 'Faculty', color: '#18bcef' },
  { id: 'Parent', label: 'Parent', color: '#10b981' },
  { id: 'Student', label: 'Student', color: '#0284c7' },
  { id: 'Hostel Warden', label: 'Warden', color: '#06283d' },
];

export const Convergence: React.FC<ConvergenceProps> = memo(({
  onLoginClick,
  onPreloadLogin,
  isNavigatingToLogin = false,
  logoUrl,
  companyName,
  tagline,
  address,
  supportEmail,
  supportPhone,
  websiteUrl,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  useEffect(() => {
    if (!showPrivacyModal) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPrivacyModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showPrivacyModal]);

  useRevealOnScroll(containerRef, '.conv-card');

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <div
        ref={containerRef}
        className="relative overflow-hidden flex items-center justify-center px-3 py-5 sm:px-5 lg:px-6"
      >
        {/* Subtle PeopleHRSync-aligned convergence card */}
        <div
          className="conv-card pirnav-reveal relative z-10 w-full max-w-5xl rounded-[24px] border border-[#dceaf2] bg-white px-5 py-8 text-center shadow-[0_10px_32px_rgba(15,23,42,0.07)] sm:px-12 sm:py-12"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 15%, rgba(24,188,239,0.09) 0%, transparent 40%), radial-gradient(circle at 88% 85%, rgba(8,123,174,0.08) 0%, transparent 45%)',
          }}
        >
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3.5 py-1 text-[11px] font-semibold text-[#087bae]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#087bae]" />
            Unified Campus Access
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-[#172334] sm:text-4xl">
            Transform Your School.{' '}
            <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
              Simplify Everything.
            </span>
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-[#64748b] sm:text-base">
            Unify admissions, attendance, academics, finance, transport, and hostel operations under one reliable platform.
          </p>

          {/* Single Primary Portal Login CTA */}
          <div className="mt-5 flex justify-center sm:mt-6">
            <MagneticButton
              variant="primary"
              size="lg"
              loading={isNavigatingToLogin}
              onMouseEnter={() => onPreloadLogin?.()}
              onClick={() => onLoginClick()}
              className="min-w-[175px] px-7 py-2.5 sm:px-8 sm:py-3"
            >
              <span>Login to Portal</span>
              {isNavigatingToLogin ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />
              ) : (
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              )}
            </MagneticButton>
          </div>

          {/* Portal role shortcuts */}
          <div className="mt-7 border-t border-[#eef4f8] pt-5 sm:mt-8 sm:pt-6">
            <div className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-[#64748b]">
              Choose your portal
            </div>
            <div className="flex flex-wrap justify-center gap-2 sm:gap-2.5">
              {PORTAL_ROLES.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  disabled={isNavigatingToLogin}
                  className="group flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#f5f9fc] px-3.5 py-1.5 text-xs font-semibold text-[#172334] transition-[transform,background-color,border-color,color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-[#087bae] hover:bg-[#e5f5fc] hover:text-[#087bae] hover:shadow-[0_4px_12px_rgba(8,123,174,0.12)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-75 cursor-pointer sm:px-4 sm:py-2 sm:text-sm"
                  onMouseEnter={() => onPreloadLogin?.()}
                  onClick={() => onLoginClick(role.id)}
                >
                  <span
                    className="h-2 w-2 rounded-full transition-transform group-hover:scale-125"
                    style={{ backgroundColor: role.color }}
                  />
                  {role.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* PeopleHRSync-aligned Footer with Dynamic Company Details */}
      <footer id="contact" className="relative z-10 border-t border-[#dceaf2] bg-white">
        <div className="mx-auto max-w-[1440px] px-3 py-7 sm:px-5 lg:px-6">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-12">
            {/* Company Branding & Contact Details */}
            <div className="col-span-2 space-y-4 md:col-span-6 lg:col-span-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.05)] overflow-hidden">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={companyName || 'Platform Logo'}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Building2 className="h-5 w-5 text-[#087bae]" />
                  )}
                </div>
                <div className="min-w-0">
                  {companyName && (
                    <div className="break-words text-base font-bold tracking-tight text-[#172334]">
                      {companyName}
                    </div>
                  )}
                  {tagline && (
                    <div className="break-words text-xs font-medium text-[#087bae]">
                      {tagline}
                    </div>
                  )}
                </div>
              </div>

              {(address || supportPhone || supportEmail || websiteUrl) && (
                <div className="space-y-2.5 pt-1 text-xs text-[#475569]">
                  {address && (
                    <div className="flex items-start gap-2.5">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#087bae]" />
                      <span className="break-words leading-relaxed">{address}</span>
                    </div>
                  )}
                  {supportPhone && (
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 shrink-0 text-[#087bae]" />
                      <a
                        href={`tel:${supportPhone.replace(/\s+/g, '')}`}
                        className="break-all font-medium text-[#172334] transition-colors hover:text-[#087bae]"
                      >
                        {supportPhone}
                      </a>
                    </div>
                  )}
                  {supportEmail && (
                    <div className="flex items-center gap-2.5">
                      <Mail className="h-4 w-4 shrink-0 text-[#087bae]" />
                      <a
                        href={`mailto:${supportEmail}`}
                        className="break-all font-medium text-[#172334] transition-colors hover:text-[#087bae]"
                      >
                        {supportEmail}
                      </a>
                    </div>
                  )}
                  {websiteUrl && (
                    <div className="flex items-center gap-2.5">
                      <Globe className="h-4 w-4 shrink-0 text-[#087bae]" />
                      <a
                        href={websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-0 truncate font-medium text-[#172334] transition-colors hover:text-[#087bae]"
                      >
                        {websiteUrl}
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Platform Navigation */}
            <div className="col-span-1 md:col-span-3 lg:col-span-3 lg:col-start-7">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#172334]">
                Platform
              </h3>
              <ul className="space-y-2 text-xs font-medium text-[#64748b]">
                <li>
                  <button type="button" onClick={() => scrollTo('attendance-feature')} className="hover:text-[#087bae] cursor-pointer">
                    Attendance
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollTo('finance-feature')} className="hover:text-[#087bae] cursor-pointer">
                    Finance
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollTo('transport-feature')} className="hover:text-[#087bae] cursor-pointer">
                    Transport
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollTo('modules')} className="hover:text-[#087bae] cursor-pointer">
                    Modules
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollTo('subscriptions')} className="hover:text-[#087bae] cursor-pointer">
                    Subscriptions
                  </button>
                </li>
              </ul>
            </div>

            {/* Portal Access */}
            <div className="col-span-1 md:col-span-3 lg:col-span-3">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#172334]">
                Portal Access
              </h3>
              <ul className="space-y-2 text-xs font-medium text-[#64748b]">
                {PORTAL_ROLES.map((role) => (
                  <li key={role.id}>
                    <button
                      type="button"
                      onClick={() => onLoginClick(role.id)}
                      className="hover:text-[#087bae] cursor-pointer"
                    >
                      {role.label} Portal
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-8 border-t border-[#eef4f8] pt-6 flex flex-col items-center justify-between gap-3 text-xs text-[#94a3b8] sm:flex-row">
            <p className="text-center sm:text-left">
              © {new Date().getFullYear()} {companyName ? `${companyName}. ` : ''}All rights reserved.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-5 text-xs">
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="font-medium text-[#64748b] transition-colors hover:text-[#087bae] cursor-pointer"
              >
                Privacy Policy
              </button>
              <span className="text-[#94a3b8]">Terms of Service</span>
              <span className="text-[#94a3b8]">Cookie Policy</span>
            </div>
          </div>
        </div>
      </footer>

      {showPrivacyModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-lenis-prevent
            className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0f172a]/50 p-4 backdrop-blur-sm overscroll-contain"
            onClick={() => setShowPrivacyModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="privacy-policy-title"
              data-lenis-prevent
              className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#dceaf2] bg-white shadow-[0_24px_60px_rgba(15,23,42,0.18)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#eef4f8] px-5 py-4 sm:px-6">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 id="privacy-policy-title" className="text-base font-bold text-[#172334] sm:text-lg">
                      Privacy Policy
                    </h3>
                    <p className="text-xs text-[#64748b]">
                      {companyName || 'Pirnav SMS'} • Institutional Data Protection
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  aria-label="Close Privacy Policy"
                  className="rounded-lg p-1.5 text-[#64748b] transition-colors hover:bg-[#f0f9fd] hover:text-[#172334] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div
                data-lenis-prevent
                className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5 text-xs leading-relaxed text-[#475569] sm:px-6 sm:text-sm"
              >
                <p>
                  {companyName || 'Pirnav SMS'} respects the privacy of students, parents, faculty, and school administrators. This Privacy Policy explains how institutional information is collected, processed, and safeguarded within the platform.
                </p>

                <div>
                  <h4 className="mb-1 text-sm font-bold text-[#172334]">1. Information We Collect</h4>
                  <p>
                    We store only institutionally authorized records required for school operations, including student and guardian profiles, admissions data, attendance registers, academic evaluations, fee ledgers, transport routes, hostel allocations, and staff HR details.
                  </p>
                </div>

                <div>
                  <h4 className="mb-1 text-sm font-bold text-[#172334]">2. How Information Is Used</h4>
                  <p>
                    Collected data is used strictly to deliver school management workflows such as daily attendance notifications, exam report generation, fee receipt processing, campus safety communication, and academic administration. We never sell or share student or institutional data with third-party advertisers.
                  </p>
                </div>

                <div>
                  <h4 className="mb-1 text-sm font-bold text-[#172334]">3. Data Security & Role-Based Access</h4>
                  <p>
                    Access to all portals is governed by strict role-based permissions, encrypted HTTPS transmission, authenticated session tokens, and multi-branch isolation so users only view records relevant to their assigned role.
                  </p>
                </div>

                <div>
                  <h4 className="mb-1 text-sm font-bold text-[#172334]">4. Data Ownership & Contact</h4>
                  <p>
                    Each participating school retains full ownership and control over its institutional records. For privacy inquiries or record correction requests, please contact your school administration
                    {supportEmail ? ` or write to ${supportEmail}` : ''}.
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 justify-end border-t border-[#eef4f8] bg-[#f8fbfd] px-5 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  className="rounded-xl bg-[#087bae] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#076996] cursor-pointer sm:text-sm"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
});
