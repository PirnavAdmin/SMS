import React, { useRef, useEffect, memo } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MagneticButton } from '../components/MagneticButton';
import { ArrowRight, LogIn } from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import pirnavLogo from '../../../../../assets/pirnav-school-logo.png';

gsap.registerPlugin(ScrollTrigger);

interface ConvergenceProps {
  onLoginClick: (role?: string) => void;
  logoUrl?: string;
  companyName?: string;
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
          className="conv-card relative z-10 w-full max-w-5xl rounded-[24px] border border-[#dceaf2] bg-white px-6 py-14 text-center shadow-[0_10px_32px_rgba(15,23,42,0.07)] sm:px-12"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 15%, rgba(24,188,239,0.09) 0%, transparent 40%), radial-gradient(circle at 88% 85%, rgba(8,123,174,0.08) 0%, transparent 45%)',
          }}
        >
          <h2 className="text-3xl font-bold tracking-tight text-[#172334] sm:text-4xl md:text-5xl">
            Transform Your School.{' '}
            <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
              Simplify Everything.
            </span>
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base text-[#64748b] sm:text-lg">
            Unify admissions, attendance, academics, finance, transport, and hostel operations under one reliable platform.
          </p>

          {/* CTA Buttons */}
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <MagneticButton variant="primary" size="lg" onClick={() => onLoginClick()}>
              Get Started <ArrowRight className="h-4 w-4" />
            </MagneticButton>
            <MagneticButton variant="glass" size="lg" onClick={() => onLoginClick()}>
              <LogIn className="h-4 w-4" /> Login
            </MagneticButton>
          </div>

          {/* Portal role pills */}
          <div className="mt-10">
            <div className="mb-3 text-xs font-semibold uppercase tracking-widest text-[#64748b]">
              Choose your portal
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              {PORTAL_ROLES.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  className="group flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#f5f9fc] px-4 py-2 text-sm font-semibold text-[#172334] transition-all duration-200 hover:border-[#087bae] hover:bg-[#e5f5fc] hover:text-[#087bae]"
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

      {/* PeopleHRSync-aligned Footer */}
      <footer className="relative z-10 border-t border-[#dceaf2] bg-white">
        <div className="mx-auto flex max-w-[1400px] flex-col items-center justify-between gap-6 px-4 py-8 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-1">
              <img
                src={logoUrl || pirnavLogo}
                alt={companyName || 'Pirnav SMS'}
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="text-sm font-bold text-[#172334]">
                {companyName || 'Pirnav SMS'}
              </div>
              <div className="text-xs text-[#64748b]">
                Enterprise School Management System
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#64748b]">
            <button type="button" onClick={() => scrollTo('attendance-feature')} className="hover:text-[#087bae]">
              Attendance
            </button>
            <button type="button" onClick={() => scrollTo('finance-feature')} className="hover:text-[#087bae]">
              Finance
            </button>
            <button type="button" onClick={() => scrollTo('transport-feature')} className="hover:text-[#087bae]">
              Transport
            </button>
            <button type="button" onClick={() => scrollTo('modules')} className="hover:text-[#087bae]">
              Modules
            </button>
            <button type="button" onClick={() => onLoginClick()} className="font-semibold text-[#087bae] hover:underline">
              Portal Login
            </button>
          </div>

          <div className="text-xs text-[#94a3b8]">
            © {new Date().getFullYear()} {companyName || 'Pirnav SMS'}. All rights reserved.
          </div>
        </div>
      </footer>
    </>
  );
});
