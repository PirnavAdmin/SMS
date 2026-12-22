import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  LayoutDashboard, Trophy, UserCheck, UserPlus, Shield, Calendar,
  Clock, CalendarCheck, Award, Package, ShieldAlert, FileBarChart2, RefreshCw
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
  pendingRegisterEventId?: number | null;
  onClearPendingRegisterEventId?: () => void;
}

const SPORTS_TABS = [
  { id: 'sports-dashboard', label: 'Sports Dashboard', icon: LayoutDashboard },
  { id: 'sports-master', label: 'Sports Management', icon: Trophy },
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

export const SportsView: React.FC<SportsViewProps> = ({
  initialTab,
  onTabChange,
  pendingRegisterEventId,
  onClearPendingRegisterEventId,
}) => {
  const { role, selectedBranch, selectedAcademicYear, dynamicPermissions, permissionsLoaded, permissionsFallback } = useAuth();
  const normalizedRole = useMemo(() => normalizeRoleForRbac(role), [role]);

  const visibleTabs = useMemo(
    () => SPORTS_TABS.filter((t) => hasModuleAccess(role, t.id, dynamicPermissions, permissionsLoaded, permissionsFallback)),
    [role, dynamicPermissions, permissionsLoaded, permissionsFallback],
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
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const skipTabStripScrollRef = useRef(false);

  useEffect(() => {
    setActiveTab(normalizeTab(initialTab));
  }, [initialTab, normalizeTab]);

  useEffect(() => {
    if (skipTabStripScrollRef.current) {
      skipTabStripScrollRef.current = false;
      return;
    }

    const rafId = requestAnimationFrame(() => {
      const container = tabStripRef.current;
      if (!container) return;
      const activeBtn = container.querySelector<HTMLButtonElement>(`button[data-tab-id="${activeTab}"]`);
      if (!activeBtn) return;

      const btnLeft = activeBtn.offsetLeft;
      const btnRight = btnLeft + activeBtn.offsetWidth;
      const viewLeft = container.scrollLeft;
      const viewRight = viewLeft + container.clientWidth;

      if (btnRight <= viewLeft || btnLeft >= viewRight) {
        const targetLeft = Math.max(0, btnLeft - (container.clientWidth - activeBtn.offsetWidth) / 2);
        container.scrollTo({ left: targetLeft, behavior: 'smooth' });
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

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

  const handleSelectTab = (tabId: string, fromTabHeader = false) => {
    if (fromTabHeader) {
      skipTabStripScrollRef.current = true;
    }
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
      {/* Top Header Banner matching Events & Holidays */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-500 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-sky-500/10 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 rounded-xl border border-sky-200/80 dark:border-sky-900/50 flex items-center justify-center shrink-0">
            <activeTabMeta.icon className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight truncate">
              {activeTabMeta.label}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => loadSharedData(false)}
            className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-850 dark:text-slate-200 text-xs font-extrabold shadow-sm flex items-center gap-1.5 transition cursor-pointer h-[34px] border border-slate-200/60 dark:border-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync
          </button>
        </div>
      </div>

      {/* Submodule Navigation Bar */}
      <div className="p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-500 shadow-xs overflow-hidden">
        <div ref={tabStripRef} className="relative flex items-center gap-1.5 pb-1.5 overflow-x-auto tab-scrollbar">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                data-tab-id={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id, true)}
                className={`py-2 px-4 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/30'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" /> {tab.label}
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
              pendingRegisterEventId={pendingRegisterEventId}
              onClearPendingRegisterEventId={onClearPendingRegisterEventId}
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
