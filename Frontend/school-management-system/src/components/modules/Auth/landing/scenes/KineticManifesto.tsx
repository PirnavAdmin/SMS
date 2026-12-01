import React, { useRef, useEffect, memo } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  CalendarCheck,
  CheckCircle2,
  Bell,
  IndianRupee,
  Receipt,
  CreditCard,
  Bus,
  MapPin,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { useReducedMotion } from '../hooks/useReducedMotion';

gsap.registerPlugin(ScrollTrigger);

/**
 * Dedicated Attendance, Finance & Transport two-column feature sections
 * styled with the exact PeopleHRSync light-surface, ocean-blue & cyan palette.
 */
export const KineticManifesto: React.FC = memo(() => {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !containerRef.current) return;

    const ctx = gsap.context(() => {
      const blocks = containerRef.current!.querySelectorAll('.feature-row');
      blocks.forEach((row) => {
        gsap.fromTo(
          row,
          { y: 32, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.7,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: row,
              start: 'top 82%',
              toggleActions: 'play none none reverse',
            },
          },
        );
      });
    }, containerRef);

    return () => ctx.revert();
  }, [reduced]);

  return (
    <div ref={containerRef} className="relative mx-auto max-w-[1400px] space-y-10 px-4 py-6 sm:space-y-12 sm:px-6 sm:py-8 lg:px-8">
      {/* 1. ATTENDANCE SECTION */}
      <div
        id="attendance-feature"
        className="feature-row grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10"
      >
        <div className="lg:col-span-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3.5 py-1 text-xs font-semibold text-[#087bae]">
            <CalendarCheck className="h-3.5 w-3.5" />
            Attendance & Biometrics
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-[#172334] sm:text-3xl md:text-4xl">
            Every attendance mark.{' '}
            <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
              Instant & Synced.
            </span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#64748b]">
            Capture daily student and staff attendance in seconds, sync biometric check-ins, and notify parents automatically when a student is marked absent or late.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              'Class & section daily roll call',
              'Automated parent absentee alerts',
              'Staff & driver biometric logs',
              'Monthly attendance registers',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm font-medium text-[#172334]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative rounded-[20px] border border-[#dceaf2] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.06)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dceaf2] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
                  <CalendarCheck className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#172334]">Daily Attendance Register</div>
                  <div className="text-xs text-[#64748b]">Real-time classroom & parent sync</div>
                </div>
              </div>
              <span className="rounded-full bg-[#ecfdf5] px-3 py-1 text-xs font-semibold text-[#059669]">
                Live Sync
              </span>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { label: 'Present', badge: 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]' },
                { label: 'Absent', badge: 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]' },
                { label: 'Late', badge: 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]' },
              ].map((st) => (
                <div key={st.label} className={`rounded-xl border px-2 py-2.5 text-center text-xs font-semibold sm:p-3 ${st.badge}`}>
                  {st.label}
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-3.5">
              <Bell className="h-4 w-4 shrink-0 text-[#087bae]" />
              <span className="text-xs text-[#64748b]">
                Parent notification triggers automatically upon roll-call submission.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. FINANCE SECTION */}
      <div
        id="finance-feature"
        className="feature-row grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10"
      >
        <div className="order-2 lg:order-1 lg:col-span-6">
          <div className="relative rounded-[20px] border border-[#dceaf2] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.06)] sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-[#dceaf2] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
                  <IndianRupee className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#172334]">Fee Collection & Ledgers</div>
                  <div className="text-xs text-[#64748b]">Receipts, concessions & refunds</div>
                </div>
              </div>
              <Receipt className="h-5 w-5 shrink-0 text-[#18bcef]" />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              {[
                { title: 'Installment Plans', sub: 'Term & monthly schedules', icon: CreditCard },
                { title: 'Instant PDF Receipts', sub: 'Automated numbering & print', icon: Receipt },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.title} className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
                    <Icon className="h-4 w-4 text-[#087bae]" />
                    <div className="mt-2 text-sm font-semibold text-[#172334]">{c.title}</div>
                    <div className="mt-0.5 text-xs text-[#64748b]">{c.sub}</div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {['Tuition Fee', 'Transport Fee', 'Hostel Fee', 'Exam Fee', 'Uniform'].map((head) => (
                <span
                  key={head}
                  className="rounded-full border border-[#d9e7f0] bg-[#f0f9fd] px-3 py-1 text-xs font-medium text-[#087bae]"
                >
                  {head}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="order-1 lg:order-2 lg:col-span-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3.5 py-1 text-xs font-semibold text-[#087bae]">
            <IndianRupee className="h-3.5 w-3.5" />
            Finance & Payroll
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-[#172334] sm:text-3xl md:text-4xl">
            Every fee receipt.{' '}
            <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
              Automated & Auditable.
            </span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#64748b]">
            Manage fee structures, online and counter collections, scholarship concessions, refunds, and staff payroll with full role-based financial controls.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              'Automated receipt generation',
              'Concession & refund approvals',
              'Student fee ledger history',
              'Integrated staff payroll & payslips',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm font-medium text-[#172334]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. TRANSPORT SECTION */}
      <div
        id="transport-feature"
        className="feature-row grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10"
      >
        <div className="lg:col-span-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3.5 py-1 text-xs font-semibold text-[#087bae]">
            <Bus className="h-3.5 w-3.5" />
            Transport & Fleet GPS
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-[#172334] sm:text-3xl md:text-4xl">
            Every school bus.{' '}
            <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
              Tracked & Connected.
            </span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#64748b]">
            Coordinate vehicles, routes, pickup stops, and driver portals while giving parents transparent visibility into school transport schedules.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              'Route & stop point mapping',
              'Vehicle & driver assignment',
              'Dedicated driver portal view',
              'Parent bus info & route updates',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm font-medium text-[#172334]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative rounded-[20px] border border-[#dceaf2] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.06)] sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-[#dceaf2] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
                  <Bus className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#172334]">Campus Route & GPS Overview</div>
                  <div className="text-xs text-[#64748b]">Vehicles, stops & driver coordination</div>
                </div>
              </div>
              <Navigation className="h-4 w-4 shrink-0 text-[#087bae]" />
            </div>

            <div className="mt-5 flex items-center justify-between gap-1 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] px-2.5 py-3 sm:gap-2 sm:px-4 sm:py-4">
              {['Depot', 'Stop 01', 'Stop 02', 'Campus'].map((stop, idx) => (
                <React.Fragment key={stop}>
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-full ${
                        idx === 3 ? 'bg-[#087bae] text-white' : 'bg-[#e5f5fc] text-[#087bae]'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-[10px] font-semibold text-[#172334] sm:text-[11px]">{stop}</span>
                  </div>
                  {idx < 3 && (
                    <div className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-[#087bae] to-[#18bcef]" />
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-2 text-xs text-[#64748b]">
              <ShieldCheck className="h-4 w-4 text-[#10b981]" />
              <span>Linked directly to Student Profiles and Transport Fee Heads.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
