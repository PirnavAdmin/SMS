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
    subtitle: 'Live medical telemetry, checkup compliance, and clinical trends',
    tabs: [{ id: 'health-dashboard', label: 'Health Dashboard' }],
  },
  profiles: {
    title: 'Health Profiles & Growth',
    subtitle: 'Student & staff health profiles, blood group verification, and pediatric growth monitoring',
    tabs: [
      { id: 'health-students', label: 'Student Health Profiles' },
      { id: 'health-staff', label: 'Staff Health Profiles' },
      { id: 'health-blood-groups', label: 'Blood Group Records' },
      { id: 'health-growth', label: 'Height & Weight Monitoring' },
    ],
  },
  clinical: {
    title: 'Medical & Clinical Care',
    subtitle: 'Medical visits, periodic health checkups, prescriptions, medication & referrals',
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
    subtitle: 'Parent notifications, confidential medical documents, 16 exports & privacy policy',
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
    <div className="space-y-2.5 p-1 sm:p-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-gradient-to-r from-sky-50/70 to-white px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#172334]">{groupConfig.title}</h1>
            <p className="text-xs text-slate-500">{groupConfig.subtitle}</p>
          </div>
        </div>
      </div>

      {groupConfig.tabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-2">
          {groupConfig.tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[var(--primary-color)] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div>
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
