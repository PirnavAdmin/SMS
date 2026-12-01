import React, { useRef, useEffect, memo } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MagneticButton } from '../components/MagneticButton';
import { LogIn, MapPin, Phone, Mail, Globe, ShieldCheck } from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import pirnavLogo from '../../../../../assets/pirnav-school-logo.png';

gsap.registerPlugin(ScrollTrigger);

interface ConvergenceProps {
  onLoginClick: (role?: string) => void;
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
  logoUrl,
  companyName,
  tagline,
  address,
  supportEmail,
  supportPhone,
  websiteUrl,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !containerRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.conv-card',
        { y: 36, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.75,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: containerRef.current,
            start: 'top 75%',
            toggleActions: 'play none none reverse',
          },
        },
      );
    }, containerRef);

    return () => ctx.revert();
  }, [reduced]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <div
        ref={containerRef}
        className="relative overflow-hidden flex items-center justify-center px-4 py-8 sm:px-6 lg:px-8"
      >
        {/* Subtle PeopleHRSync-aligned convergence card */}
        <div
          className="conv-card relative z-10 w-full max-w-5xl rounded-[24px] border border-[#dceaf2] bg-white px-5 py-8 text-center shadow-[0_10px_32px_rgba(15,23,42,0.07)] sm:px-12 sm:py-12"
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
          <div className="mt-6 flex justify-center sm:mt-7">
            <MagneticButton variant="primary" size="lg" onClick={() => onLoginClick()}>
              <LogIn className="h-4 w-4" />
              Login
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
                  className="group flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#f5f9fc] px-3.5 py-1.5 text-xs font-semibold text-[#172334] transition-all duration-200 hover:border-[#087bae] hover:bg-[#e5f5fc] hover:text-[#087bae] cursor-pointer sm:px-4 sm:py-2 sm:text-sm"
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
        <div className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-12">
            {/* Company Branding & Contact Details */}
            <div className="col-span-2 space-y-4 md:col-span-6 lg:col-span-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.05)]">
                  <img
                    src={logoUrl || pirnavLogo}
                    alt={companyName || 'Pirnav SMS'}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="break-words text-base font-bold tracking-tight text-[#172334]">
                    {companyName || 'Pirnav SMS'}
                  </div>
                  <div className="break-words text-xs font-medium text-[#087bae]">
                    {tagline || 'Enterprise School Management System'}
                  </div>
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
                <li>
                  <button
                    type="button"
                    onClick={() => onLoginClick()}
                    className="font-semibold text-[#087bae] hover:underline cursor-pointer"
                  >
                    Portal Login
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 border-t border-[#eef4f8] pt-6 text-center text-xs text-[#94a3b8] sm:text-left">
            © {new Date().getFullYear()} {companyName || 'Pirnav SMS'}. All rights reserved.
          </div>
        </div>
      </footer>
    </>
  );
});
