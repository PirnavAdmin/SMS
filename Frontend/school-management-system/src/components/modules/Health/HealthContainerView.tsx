import React, { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import {
  HealthDashboardView,
  InfirmaryVisitsView,
  StaffHealthProfilesView,
  StudentHealthProfilesView,
} from './HealthCoreViews';
import {
  BloodGroupRecordsView,
  HealthReportsView,
  HealthSettingsView,
  HeightWeightMonitoringView,
  MedicalListsView,
  PeriodicCheckupsView,
  PrescriptionsView,
} from './HealthOperationsViews';

const HEALTH_GROUPS = {
  dashboard: {
    title: 'Health Dashboard',
    tabs: [{ id: 'health-dashboard', label: 'Health Dashboard' }],
  },
  profiles: {
    title: 'Health Profiles & Growth',
    tabs: [
      { id: 'health-students', label: 'Student Health Profiles' },
      { id: 'health-staff', label: 'Staff Health Profiles' },
      { id: 'health-blood-groups', label: 'Blood Group Records' },
      { id: 'health-growth', label: 'Height & Weight Monitoring' },
    ],
  },
  clinical: {
    title: 'Medical & Clinical Care',
    tabs: [
      { id: 'health-visits', label: 'Medical Visits' },
      { id: 'health-checkups', label: 'Periodic Health Checkups' },
      { id: 'health-assessments', label: 'Medical Assessments' },
      { id: 'health-prescriptions', label: 'Prescription Management' },
      { id: 'health-medications', label: 'Medicine Administration' },
      { id: 'health-first-aid', label: 'First Aid & Treatment' },
      { id: 'health-referrals', label: 'Medical Referrals' },
    ],
  },
  admin: {
    title: 'Communication, Reports & Settings',
    tabs: [
      { id: 'health-notifications', label: 'Parent Notifications' },
      { id: 'health-documents', label: 'Health Documents' },
      { id: 'health-reports', label: 'Health Reports' },
      { id: 'health-settings', label: 'Health Settings' },
    ],
  },
} as const;

type GroupKey = keyof typeof HEALTH_GROUPS;

function resolveGroupAndTab(tabOrGroup: string): { group: GroupKey; tab: string } {
  if (tabOrGroup === 'health' || tabOrGroup === 'health-dashboard') {
    return { group: 'dashboard', tab: 'health-dashboard' };
  }
  if (tabOrGroup === 'health-profiles' || ['health-students', 'health-staff', 'health-blood-groups', 'health-growth'].includes(tabOrGroup)) {
    return { group: 'profiles', tab: tabOrGroup === 'health-profiles' ? 'health-students' : tabOrGroup };
  }
  if (tabOrGroup === 'health-clinical' || ['health-visits', 'health-checkups', 'health-assessments', 'health-prescriptions', 'health-medications', 'health-first-aid', 'health-referrals'].includes(tabOrGroup)) {
    return { group: 'clinical', tab: tabOrGroup === 'health-clinical' ? 'health-visits' : tabOrGroup };
  }
  if (tabOrGroup === 'health-admin' || ['health-notifications', 'health-documents', 'health-reports', 'health-settings'].includes(tabOrGroup)) {
    return { group: 'admin', tab: tabOrGroup === 'health-admin' ? 'health-notifications' : tabOrGroup };
  }
  return { group: 'dashboard', tab: 'health-dashboard' };
}

export const HealthContainerView: React.FC<{
  initialTab?: string;
  onTabChange?: (tab: string) => void;
}> = ({ initialTab = 'health-dashboard', onTabChange }) => {
  const initial = resolveGroupAndTab(initialTab);
  const [activeTab, setActiveTab] = useState(initial.tab);

  useEffect(() => {
    const resolved = resolveGroupAndTab(initialTab);
    setActiveTab(resolved.tab);
  }, [initialTab]);

  const { group } = resolveGroupAndTab(activeTab);
  const groupConfig = HEALTH_GROUPS[group];

  const switchTab = (tab: string) => {
    const resolved = resolveGroupAndTab(tab);
    setActiveTab(resolved.tab);
    onTabChange?.(resolved.tab);
  };

  return (
    <div className="space-y-3 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary-color)]/15 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <HeartPulse className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">{groupConfig.title}</h1>
        </div>
      </div>

      {groupConfig.tabs.length > 1 && (
        <div className="w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-1.5 flex-nowrap sm:flex-wrap min-w-max sm:min-w-0">
            {groupConfig.tabs.map((t) => {
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id)}
                  className={`inline-flex items-center justify-center rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[var(--primary-color)] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-[var(--primary-color)]/8 hover:text-[var(--primary-color)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="min-w-0 w-full">
        {activeTab === 'health-dashboard' && <HealthDashboardView onNavigateTab={switchTab} />}
        {activeTab === 'health-visits' && <InfirmaryVisitsView />}
        {activeTab === 'health-students' && <StudentHealthProfilesView />}
        {activeTab === 'health-staff' && <StaffHealthProfilesView />}
        {activeTab === 'health-blood-groups' && <BloodGroupRecordsView />}
        {activeTab === 'health-growth' && <HeightWeightMonitoringView />}
        {activeTab === 'health-checkups' && <PeriodicCheckupsView />}
        {activeTab === 'health-assessments' && <MedicalListsView mode="assessments" />}
        {activeTab === 'health-prescriptions' && <PrescriptionsView />}
        {activeTab === 'health-medications' && <MedicalListsView mode="medications" />}
        {activeTab === 'health-first-aid' && <MedicalListsView mode="first-aid" />}
        {activeTab === 'health-referrals' && <MedicalListsView mode="referrals" />}
        {activeTab === 'health-notifications' && <MedicalListsView mode="notifications" />}
        {activeTab === 'health-documents' && <MedicalListsView mode="documents" />}
        {activeTab === 'health-reports' && <HealthReportsView />}
        {activeTab === 'health-settings' && <HealthSettingsView />}
      </div>
    </div>
  );
};
