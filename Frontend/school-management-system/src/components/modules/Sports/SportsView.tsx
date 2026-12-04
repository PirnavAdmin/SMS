import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutDashboard, Trophy, UserCheck, UserPlus, Shield, Calendar,
  Clock, CalendarCheck, Award, Package, ShieldAlert, FileBarChart2, RefreshCw, ChevronRight
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { hasModuleAccess, normalizeRoleForRbac } from '../../../utils/rbac';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsLookupsResponse,
  fetchSportsCoachesApi,
  fetchSportsDisciplinesApi,
  fetchSportsLookupsApi,
} from '../../../api/sports';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { SPORTS_UI } from './sportsStyles';
import { SportsDashboardTab } from './SportsDashboardTab';
import { SportsMasterTab } from './SportsMasterTab';
import { SportsCoachesTab } from './SportsCoachesTab';
import { SportsRegistrationTab } from './SportsRegistrationTab';
import { SportsTeamsTab } from './SportsTeamsTab';
import { SportsEventsTab } from './SportsEventsTab';
import { SportsTimetableTab } from './SportsTimetableTab';
import { SportsAttendanceTab } from './SportsAttendanceTab';
import { SportsResultsTab } from './SportsResultsTab';
import { SportsEquipmentTab } from './SportsEquipmentTab';
import { SportsIncidentsTab } from './SportsIncidentsTab';
import { SportsReportsTab } from './SportsReportsTab';

export interface SportsViewProps {
  initialTab?: string;
  onTabChange?: (tabId: string) => void;
}

const SPORTS_TABS = [
  { id: 'sports-dashboard', label: 'Sports Dashboard', icon: LayoutDashboard },
  { id: 'sports-master', label: 'Sports Master', icon: Trophy },
  { id: 'sports-coaches', label: 'Coach Management', icon: UserCheck },
  { id: 'sports-registration', label: 'Student Registration', icon: UserPlus },
  { id: 'sports-teams', label: 'Team Management', icon: Shield },
  { id: 'sports-events', label: 'Sports Events', icon: Calendar },
  { id: 'sports-timetable', label: 'Sports Timetable', icon: Clock },
  { id: 'sports-attendance', label: 'Sports Attendance', icon: CalendarCheck },
  { id: 'sports-results', label: 'Results & Achievements', icon: Award },
  { id: 'sports-equipment', label: 'Equipment Management', icon: Package },
  { id: 'sports-incidents', label: 'Injury & Safety', icon: ShieldAlert },
  { id: 'sports-reports', label: 'Sports Reports', icon: FileBarChart2 },
] as const;

const EMPTY_LOOKUPS: SportsLookupsResponse = {
  students: [],
  staff: [],
  academicYears: [],
  classes: [],
  sections: [],
  branches: [],
};

export const SportsView: React.FC<SportsViewProps> = ({ initialTab, onTabChange }) => {
  const { role, selectedBranch, selectedAcademicYear } = useAuth();
  const normalizedRole = useMemo(() => normalizeRoleForRbac(role), [role]);

  const visibleTabs = useMemo(
    () => SPORTS_TABS.filter((t) => hasModuleAccess(role, t.id)),
    [role],
  );

  const normalizeTab = useCallback(
    (raw?: string) => {
      const candidate = raw && raw !== 'sports' ? raw : 'sports-dashboard';
      if (visibleTabs.some((t) => t.id === candidate)) return candidate;
      return visibleTabs[0]?.id || 'sports-dashboard';
    },
    [visibleTabs],
  );

  const [activeTab, setActiveTab] = useState<string>(() => normalizeTab(initialTab));

  useEffect(() => {
    setActiveTab(normalizeTab(initialTab));
  }, [initialTab, normalizeTab]);

  const [lookups, setLookups] = useState<SportsLookupsResponse>(EMPTY_LOOKUPS);
  const [disciplines, setDisciplines] = useState<SportDisciplineDto[]>([]);
  const [coaches, setCoaches] = useState<SportsCoachDto[]>([]);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const activeBranch = selectedBranch || '';
  const activeAcademicYear = selectedAcademicYear || lookups.academicYears[0] || '';

  const loadSharedData = useCallback(async (silent = false) => {
    if (!silent) setBootLoading(true);
    setBootError(null);
    try {
      const [lk, discRes, coachRes] = await Promise.all([
        fetchSportsLookupsApi({ branch: activeBranch, academicYear: selectedAcademicYear || '' }),
        fetchSportsDisciplinesApi({ branch: activeBranch, page: 1, pageSize: 200 }),
        fetchSportsCoachesApi({ branch: activeBranch, page: 1, pageSize: 200 }),
      ]);
      setLookups(lk || EMPTY_LOOKUPS);
      setDisciplines(Array.isArray(discRes?.data) ? discRes.data : []);
      setCoaches(Array.isArray(coachRes?.data) ? coachRes.data : []);
    } catch (err: any) {
      setBootError(err?.message || 'Failed to load Sports Management data.');
    } finally {
      if (!silent) setBootLoading(false);
    }
  }, [activeBranch, selectedAcademicYear]);

  useEffect(() => {
    loadSharedData(false);
  }, [loadSharedData]);

  const refreshSharedLookups = useCallback(() => {
    loadSharedData(true);
  }, [loadSharedData]);

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    onTabChange?.(tabId);
  };

  // RBAC capabilities
  const isAdminOrHod = ['Super Admin', 'Admin', 'School Admin', 'Principal', 'Sports HOD'].includes(normalizedRole);
  const isCoach = normalizedRole === 'Sports Coach';
  const isTeacher = normalizedRole === 'Teacher';
  const isStudentOrParent = ['Student', 'Parent'].includes(normalizedRole);

  const canManageMaster = isAdminOrHod;
  const canManageCoaches = isAdminOrHod;
  const canRegisterStudent = isAdminOrHod || isCoach || isTeacher || isStudentOrParent;
  const canApproveRegistration = isAdminOrHod || isCoach;
  const canProvideConsent = isAdminOrHod || isCoach || isStudentOrParent;
  const canViewMedical = isAdminOrHod || isCoach || isStudentOrParent;
  const canManageTeamsAndEvents = isAdminOrHod || isCoach;
  const canManageTimetable = isAdminOrHod || isCoach;
  const canMarkAttendance = isAdminOrHod || isCoach || isTeacher;
  const canManageResults = isAdminOrHod || isCoach;
  const canEditCompletedResults = isAdminOrHod;
  const canManageEquipment = isAdminOrHod || isCoach;
  const canLogIncidents = isAdminOrHod || isCoach || isTeacher;
  const canEditIncidents = isAdminOrHod || isCoach;
  const canDeleteIncidents = isAdminOrHod;

  const activeTabMeta = SPORTS_TABS.find((t) => t.id === activeTab) || SPORTS_TABS[0];

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in">
      {/* Header & Breadcrumb */}
      <div className={`${SPORTS_UI.card} p-4 sm:p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex-wrap">
              <span>SMS</span>
              <ChevronRight className="w-3 h-3 shrink-0" />
              <span>Sports Management</span>
              <ChevronRight className="w-3 h-3 shrink-0" />
              <span className="text-sky-600 dark:text-sky-400 font-extrabold">{activeTabMeta.label}</span>
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              <div className="w-10 h-10 rounded-2xl bg-sky-500/10 dark:bg-sky-500/20 border border-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 shadow-xs">
                <activeTabMeta.icon className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <h1 className={SPORTS_UI.pageTitle}>
                  {activeTabMeta.label}
                </h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeAcademicYear && (
              <span className="px-3 py-1.5 text-xs font-extrabold font-mono rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800">
                AY: {activeAcademicYear}
              </span>
            )}
            <button
              type="button"
              onClick={() => loadSharedData(false)}
              className={SPORTS_UI.btnSecondary}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Submodule Navigation Bar */}
        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto tab-scrollbar pb-1.5">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                  active
                    ? 'btn-glass-primary font-bold shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white font-semibold'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      {bootLoading ? (
        <LoadingSpinner text="Loading..." />
      ) : bootError ? (
        <div className={`${SPORTS_UI.card} border-rose-500/25 p-6 sm:p-8 text-center space-y-3`}>
          <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{bootError}</p>
          <button
            type="button"
            onClick={() => loadSharedData(false)}
            className={SPORTS_UI.btnPrimary}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {activeTab === 'sports-dashboard' && (
            <SportsDashboardTab
              academicYear={activeAcademicYear}
              branch={activeBranch}
              onNavigateTab={handleSelectTab}
            />
          )}
          {activeTab === 'sports-master' && (
            <SportsMasterTab
              branch={activeBranch}
              canManage={canManageMaster}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-coaches' && (
            <SportsCoachesTab
              lookups={lookups}
              disciplines={disciplines}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canManage={canManageCoaches}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-registration' && (
            <SportsRegistrationTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canApprove={canApproveRegistration}
              canRegister={canRegisterStudent}
              canProvideConsent={canProvideConsent}
              canViewMedical={canViewMedical}
              isStudentRole={isStudentOrParent}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-teams' && (
            <SportsTeamsTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canManage={canManageTeamsAndEvents}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-events' && (
            <SportsEventsTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canManage={canManageTeamsAndEvents}
              canRegisterParticipant={canRegisterStudent}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-timetable' && (
            <SportsTimetableTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canManage={canManageTimetable}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-attendance' && (
            <SportsAttendanceTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canMark={canMarkAttendance}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-results' && (
            <SportsResultsTab
              lookups={lookups}
              disciplines={disciplines}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canManage={canManageResults}
              canEditCompleted={canEditCompletedResults}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-equipment' && (
            <SportsEquipmentTab
              disciplines={disciplines}
              coaches={coaches}
              branch={activeBranch}
              canManage={canManageEquipment}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-incidents' && (
            <SportsIncidentsTab
              lookups={lookups}
              disciplines={disciplines}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canLog={canLogIncidents}
              canEdit={canEditIncidents}
              canDelete={canDeleteIncidents}
              onChanged={refreshSharedLookups}
            />
          )}
          {activeTab === 'sports-reports' && (
            <SportsReportsTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
            />
          )}
        </>
      )}
    </div>
  );
};

export default SportsView;
