import React, { useState, useRef, useEffect, memo } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  GraduationCap,
  Users,
  CalendarCheck,
  IndianRupee,
  BookOpen,
  UserCheck,
  CheckCircle2,
  Clock,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { GlassCard } from '../components/GlassCard';
import { useReducedMotion } from '../hooks/useReducedMotion';

gsap.registerPlugin(ScrollTrigger);

type ShowcaseModuleId =
  | 'admissions'
  | 'students'
  | 'attendance'
  | 'finance'
  | 'academics'
  | 'staff';

interface ShowcaseModule {
  id: ShowcaseModuleId;
  label: string;
  routeHint: string;
  accent: string;
  icon: React.ElementType;
  summary: string;
}

const SHOWCASE_MODULES: ShowcaseModule[] = [
  {
    id: 'admissions',
    label: 'Admissions',
    routeHint: 'pirnav.app/admissions',
    accent: '#10b981',
    icon: GraduationCap,
    summary: 'Application pipeline, document verification, and automated class allocation.',
  },
  {
    id: 'students',
    label: 'Student Management',
    routeHint: 'pirnav.app/students',
    accent: '#087bae',
    icon: Users,
    summary: 'Unified student directory, academic history, promotions, and transfer certificates.',
  },
  {
    id: 'attendance',
    label: 'Attendance',
    routeHint: 'pirnav.app/attendance',
    accent: '#18bcef',
    icon: CalendarCheck,
    summary: 'Daily class-wise marking, biometric sync, and instant parent notifications.',
  },
  {
    id: 'finance',
    label: 'Finance',
    routeHint: 'pirnav.app/finance/fee-collection',
    accent: '#f59e0b',
    icon: IndianRupee,
    summary: 'Fee structures, installment ledgers, receipts, concessions, and refund tracking.',
  },
  {
    id: 'academics',
    label: 'Academic Management',
    routeHint: 'pirnav.app/academics',
    accent: '#0284c7',
    icon: BookOpen,
    summary: 'Classes, sections, subject-teacher mapping, and dynamic timetable publishing.',
  },
  {
    id: 'staff',
    label: 'Faculty & Staff',
    routeHint: 'pirnav.app/staff',
    accent: '#06283d',
    icon: UserCheck,
    summary: 'Teaching & non-teaching HR directory, leave approvals, and digital payslips.',
  },
];

const ModuleWindowBody: React.FC<{ id: ShowcaseModuleId }> = ({ id }) => {
  switch (id) {
    case 'admissions':
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {['Enquiry & Draft', 'Document Review', 'Enrolled to Class'].map((stage, idx) => (
              <div key={stage} className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
                <div className="flex items-center justify-between text-xs text-[#64748b]">
                  <span>Stage 0{idx + 1}</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981]" />
                </div>
                <div className="mt-2 text-sm font-semibold text-[#172334]">{stage}</div>
                <div className="mt-1 text-xs text-[#64748b]">Automated workflow</div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#172334]">
              <span>Application Checklist</span>
              <span className="rounded-full bg-[#ecfdf5] px-2.5 py-0.5 text-[#059669]">Ready for Verification</span>
            </div>
            <div className="grid grid-cols-1 gap-2 text-xs text-[#172334] sm:grid-cols-2 md:grid-cols-4">
              {['Student Profile', 'Guardian KYC', 'Previous TC', 'Class Assignment'].map((item) => (
                <div key={item} className="flex items-center gap-2 rounded-lg border border-[#dceaf2] bg-white px-3 py-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10b981]" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      );

    case 'students':
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { title: 'Student Directory', desc: 'Class & section filtering with full profiles' },
              { title: 'Student Promotion', desc: 'Bulk academic year progression' },
              { title: 'Certificates & Alumni', desc: 'Transfer, bonafide & alumni records' },
            ].map((card) => (
              <div key={card.title} className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
                <div className="text-sm font-semibold text-[#172334]">{card.title}</div>
                <div className="mt-1.5 text-xs leading-relaxed text-[#64748b]">{card.desc}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
            {['Admission No.', 'Academic History', 'Guardian Contacts', 'Hostel & Transport Link', 'Fee Ledger'].map((tag) => (
              <span key={tag} className="rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-3 py-1 text-xs font-semibold text-[#087bae]">
                {tag}
              </span>
            ))}
          </div>
        </div>
      );

    case 'attendance':
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
              <div className="flex items-center justify-between text-xs text-[#64748b]">
                <span>Daily Roll Call</span>
                <Clock className="h-3.5 w-3.5 text-[#087bae]" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  { label: 'Present', cls: 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]' },
                  { label: 'Absent', cls: 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]' },
                  { label: 'Late', cls: 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]' },
                ].map((status) => (
                  <span key={status.label} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${status.cls}`}>
                    {status.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
              <div className="text-xs text-[#64748b]">Parent Sync</div>
              <div className="mt-2 text-sm font-semibold text-[#172334]">Automated Absentee Alerts</div>
              <div className="mt-1 text-xs text-[#64748b]">Instant SMS & portal updates for guardians</div>
            </div>
          </div>
        </div>
      );

    case 'finance':
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { title: 'Fee Collection', tag: 'Online & Counter' },
              { title: 'Receipts & Ledgers', tag: 'Automated PDF' },
              { title: 'Concessions & Refunds', tag: 'Approval Workflow' },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
                <div className="text-xs font-semibold text-[#d97706]">{item.tag}</div>
                <div className="mt-1.5 text-sm font-semibold text-[#172334]">{item.title}</div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#172334]">
              <span>Integrated Fee Heads</span>
              <span className="text-[#087bae]">Role-Based Access</span>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-[#172334]">
              {['Tuition', 'Transport', 'Hostel', 'Examination', 'Uniform'].map((head) => (
                <span key={head} className="rounded-lg border border-[#dceaf2] bg-white px-3 py-1.5 font-medium">
                  {head}
                </span>
              ))}
            </div>
          </div>
        </div>
      );

    case 'academics':
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
              <div className="text-sm font-semibold text-[#172334]">Class Management Workspace</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {['Sections', 'Subjects', 'Class Teacher', 'Subject Mapping', 'Timetable'].map((tab) => (
                  <span key={tab} className="rounded-md border border-[#d9e7f0] bg-[#e5f5fc] px-2.5 py-1 text-xs font-medium text-[#087bae]">
                    {tab}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
              <div className="text-sm font-semibold text-[#172334]">Examinations & Report Cards</div>
              <div className="mt-1.5 text-xs text-[#64748b]">
                Marks entry, grade computation, and printable report cards linked to each term.
              </div>
            </div>
          </div>
        </div>
      );

    case 'staff':
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { title: 'Staff Directory', icon: UserCheck, sub: 'Teaching & non-teaching' },
              { title: 'Leave & Attendance', icon: CalendarCheck, sub: 'Requests & approvals' },
              { title: 'Payroll & Letters', icon: FileText, sub: 'Payslips & HR letters' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4">
                  <Icon className="h-4 w-4 text-[#087bae]" />
                  <div className="mt-2 text-sm font-semibold text-[#172334]">{item.title}</div>
                  <div className="mt-1 text-xs text-[#64748b]">{item.sub}</div>
                </div>
              );
            })}
          </div>
        </div>
      );
  }
};

export const LiveDemos: React.FC = memo(() => {
  const [activeId, setActiveId] = useState<ShowcaseModuleId>('admissions');
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const activeModule = SHOWCASE_MODULES.find((m) => m.id === activeId) ?? SHOWCASE_MODULES[0];
  const ActiveIcon = activeModule.icon;

  useEffect(() => {
    if (reduced || !containerRef.current) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.showcase-window',
        { y: 36, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.75,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: '.showcase-window',
            start: 'top 82%',
            toggleActions: 'play none none reverse',
          },
        },
      );
    }, containerRef);

    return () => ctx.revert();
  }, [reduced]);

  return (
    <div ref={containerRef} className="relative overflow-hidden mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="relative z-10 mx-auto max-w-3xl text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#d9e7f0] bg-[#e5f5fc] px-4 py-1.5 text-xs font-semibold text-[#087bae]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Real Pirnav Workspace
        </div>
        <h2 className="text-3xl font-bold tracking-tight text-[#172334] sm:text-4xl">
          Built for every{' '}
          <span className="bg-gradient-to-r from-[#087bae] to-[#18bcef] bg-clip-text text-transparent">
            school workflow.
          </span>
        </h2>
        <p className="mt-3 text-base text-[#64748b] sm:text-lg">
          Explore the core Pirnav modules inside interactive workspace windows.
        </p>
      </div>

      <div className="relative z-10 mt-6 flex flex-wrap justify-center gap-2 sm:mt-8">
        {SHOWCASE_MODULES.map((mod) => {
          const Icon = mod.icon;
          const isActive = mod.id === activeId;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setActiveId(mod.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-300 cursor-pointer sm:gap-2 sm:px-4 sm:py-2 sm:text-sm ${
                isActive
                  ? 'border-[#087bae] bg-[#087bae] text-white shadow-[0_4px_12px_rgba(8,123,174,0.22)]'
                  : 'border-[#dceaf2] bg-white text-[#64748b] hover:border-[#087bae]/40 hover:text-[#172334]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" style={{ color: isActive ? '#ffffff' : mod.accent }} />
              {mod.label}
            </button>
          );
        })}
      </div>

      <div className="showcase-window relative z-10 mx-auto mt-6 max-w-5xl sm:mt-8">
        <GlassCard tilt glow={activeModule.accent} className="overflow-hidden border-[#dceaf2] bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-[#dceaf2] bg-[#f2f8fc] px-3.5 py-2.5 sm:px-5 sm:py-3.5">
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]/70" />
            </div>
            <div className="min-w-0 max-w-[200px] truncate rounded-md border border-[#d9e7f0] bg-white px-2.5 py-1 font-mono text-[11px] text-[#64748b] sm:max-w-none sm:px-3 sm:text-xs">
              {activeModule.routeHint}
            </div>
            <div className="hidden shrink-0 items-center gap-1.5 text-xs font-semibold text-[#087bae] sm:flex">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeModule.accent }} />
              Live Module View
            </div>
          </div>

          <div className="p-4 sm:p-8">
            <div className="mb-4 flex flex-col justify-between gap-3 border-b border-[#dceaf2] pb-4 sm:mb-6 sm:flex-row sm:items-center sm:gap-4 sm:pb-6">
              <div className="flex items-center gap-3 sm:gap-4">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#d9e7f0] bg-[#e5f5fc] sm:h-12 sm:w-12"
                >
                  <ActiveIcon className="h-5 w-5 sm:h-6 sm:w-6" style={{ color: activeModule.accent }} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[#172334] sm:text-xl">{activeModule.label}</h3>
                  <p className="mt-0.5 text-xs text-[#64748b] sm:text-sm">{activeModule.summary}</p>
                </div>
              </div>
            </div>

            <ModuleWindowBody id={activeId} />
          </div>
        </GlassCard>
      </div>
    </div>
  );
});
