import React, { useRef, memo } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Bell,
  IndianRupee,
  Receipt,
  CreditCard,
  Bus,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useRevealOnScroll } from '../hooks/useRevealOnScroll';

interface FeatureModuleConfig {
  id: string;
  badge: string;
  badgeIcon: React.ElementType;
  titlePrefix: string;
  titleAccent: string;
  description: string;
  highlights: string[];
  card: {
    icon: React.ElementType;
    title: string;
    subtitle: string;
    statusLabel: string;
    statusTone: 'emerald' | 'ocean';
    footerIcon: React.ElementType;
    footerIconColor: string;
    footerText: string;
    body: React.ReactNode;
  };
}

const FEATURE_MODULES: FeatureModuleConfig[] = [
  {
    id: 'attendance-feature',
    badge: 'Attendance',
    badgeIcon: CalendarCheck,
    titlePrefix: 'Every attendance mark.',
    titleAccent: 'Instant & Synced.',
    description:
      'Capture daily student and staff attendance in seconds, sync biometric check-ins, and notify parents automatically when a student is marked absent or late.',
    highlights: [
      'Class & section daily roll call',
      'Automated parent absentee alerts',
      'Staff & driver biometric logs',
      'Monthly attendance registers',
    ],
    card: {
      icon: CalendarCheck,
      title: 'Daily Attendance Register',
      subtitle: 'Real-time classroom & parent sync',
      statusLabel: 'Live Sync',
      statusTone: 'emerald',
      footerIcon: Bell,
      footerIconColor: 'text-[#087bae]',
      footerText: 'Parent notification triggers automatically upon roll-call submission.',
      body: (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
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
      ),
    },
  },
  {
    id: 'finance-feature',
    badge: 'Finance & Payroll',
    badgeIcon: IndianRupee,
    titlePrefix: 'Every fee receipt.',
    titleAccent: 'Automated & Auditable.',
    description:
      'Manage fee structures, online and counter collections, scholarship concessions, refunds, and staff payroll with full role-based financial controls.',
    highlights: [
      'Automated receipt generation',
      'Concession & refund approvals',
      'Student fee ledger history',
      'Integrated staff payroll & payslips',
    ],
    card: {
      icon: IndianRupee,
      title: 'Fee Collection & Ledgers',
      subtitle: 'Receipts, concessions & refunds',
      statusLabel: 'Audit Ready',
      statusTone: 'ocean',
      footerIcon: ShieldCheck,
      footerIconColor: 'text-[#10b981]',
      footerText: 'Role-based approvals with full audit trail & staff payroll sync.',
      body: (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
            {[
              { title: 'Installment Plans', sub: 'Term & monthly schedules', icon: CreditCard },
              { title: 'Instant PDF Receipts', sub: 'Automated numbering & print', icon: Receipt },
            ].map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.title} className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-3.5">
                  <Icon className="h-4 w-4 text-[#087bae]" />
                  <div className="mt-2 text-sm font-semibold text-[#172334]">{c.title}</div>
                  <div className="mt-0.5 text-xs text-[#64748b]">{c.sub}</div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['Tuition Fee', 'Transport Fee', 'Hostel Fee', 'Exam Fee', 'Uniform'].map((head) => (
              <span
                key={head}
                className="rounded-full border border-[#d9e7f0] bg-[#f0f9fd] px-2.5 py-0.5 text-[11px] font-medium text-[#087bae]"
              >
                {head}
              </span>
            ))}
          </div>
        </div>
      ),
    },
  },
  {
    id: 'transport-feature',
    badge: 'Transport & Fleet GPS',
    badgeIcon: Bus,
    titlePrefix: 'Every school bus.',
    titleAccent: 'Tracked & Connected.',
    description:
      'Coordinate vehicles, routes, pickup stops, and driver portals while giving parents transparent visibility into school transport schedules.',
    highlights: [
      'Route & stop point mapping',
      'Vehicle & driver assignment',
      'Dedicated driver portal view',
      'Parent bus info & route updates',
    ],
    card: {
      icon: Bus,
      title: 'Campus Route & GPS Overview',
      subtitle: 'Vehicles, stops & driver coordination',
      statusLabel: 'GPS Active',
      statusTone: 'ocean',
      footerIcon: ShieldCheck,
      footerIconColor: 'text-[#10b981]',
      footerText: 'Linked directly to Student Profiles and Transport Fee Heads.',
      body: (
        <div className="flex items-center justify-between gap-1 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] px-2.5 py-3 sm:gap-2 sm:px-4 sm:py-4">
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
      ),
    },
  },
];

/**
 * Dedicated Attendance, Finance & Transport two-column feature sections
 * with uniform Left-Copy / Right-Preview alignment and consistent card anatomy.
 */
export const KineticManifesto: React.FC = memo(() => {
  const containerRef = useRef<HTMLDivElement>(null);
  useRevealOnScroll(containerRef, '.feature-row');

  return (
    <div ref={containerRef} className="relative mx-auto max-w-[1440px] space-y-6 px-3 py-4 sm:space-y-8 sm:px-5 sm:py-6 lg:px-6">
      {FEATURE_MODULES.map((mod) => {
        const BadgeIcon = mod.badgeIcon;
        const CardIcon = mod.card.icon;
        const FooterIcon = mod.card.footerIcon;
        const statusBadgeCls =
          mod.card.statusTone === 'emerald'
            ? 'border-[#a7f3d0]/70 bg-[#ecfdf5] text-[#059669]'
            : 'border-[#d9e7f0] bg-[#e5f5fc] text-[#087bae]';

        return (
          <div
            key={mod.id}
            id={mod.id}
            className="feature-row pirnav-reveal rounded-[24px] border border-[#dceaf2]/90 bg-white/65 p-5 shadow-[0_2px_14px_rgba(15,23,42,0.03)] backdrop-blur-[2px] sm:p-8 lg:p-10"
          >
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
              {/* Consistent Left Column: Module Description & Highlights */}
              <div className="lg:col-span-6">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3.5 py-1 text-xs font-semibold text-[#087bae]">
                  <BadgeIcon className="h-3.5 w-3.5" />
                  {mod.badge}
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-[#172334] sm:text-3xl md:text-4xl">
                  {mod.titlePrefix}{' '}
                  <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
                    {mod.titleAccent}
                  </span>
                </h2>
                <p className="mt-4 text-base leading-relaxed text-[#64748b]">
                  {mod.description}
                </p>
                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {mod.highlights.map((item) => (
                    <div key={item} className="flex items-center gap-2.5 text-sm font-medium text-[#172334]">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Consistent Right Column: Unified Preview Card */}
              <div className="lg:col-span-6">
                <div className="relative rounded-[20px] border border-[#dceaf2] bg-white p-4 shadow-[0_4px_16px_rgba(15,23,42,0.06)] sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dceaf2] pb-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
                        <CardIcon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#172334]">{mod.card.title}</div>
                        <div className="text-xs text-[#64748b]">{mod.card.subtitle}</div>
                      </div>
                    </div>
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusBadgeCls}`}>
                      {mod.card.statusLabel}
                    </span>
                  </div>

                  <div className="mt-5">{mod.card.body}</div>

                  <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-3.5">
                    <FooterIcon className={`h-4 w-4 shrink-0 ${mod.card.footerIconColor}`} />
                    <span className="text-xs text-[#64748b]">{mod.card.footerText}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
});
