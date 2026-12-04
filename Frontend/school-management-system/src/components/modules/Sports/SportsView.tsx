import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutDashboard, Trophy, UserPlus, Shield, UserCheck, Calendar,
  Clock, CalendarCheck, Award, Package, FileBarChart2, RefreshCw, ChevronRight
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
import { SportsDashboardTab } from './SportsDashboardTab';
import { SportsMasterTab } from './SportsMasterTab';
import { SportsRegistrationTab } from './SportsRegistrationTab';
import { SportsTeamsTab } from './SportsTeamsTab';
import { SportsCoachesTab } from './SportsCoachesTab';
import { SportsEventsTab } from './SportsEventsTab';
import { SportsTimetableTab } from './SportsTimetableTab';
import { SportsAttendanceTab } from './SportsAttendanceTab';
import { SportsResultsTab } from './SportsResultsTab';
import { SportsEquipmentTab } from './SportsEquipmentTab';
import { SportsReportsTab } from './SportsReportsTab';

export interface SportsViewProps {
  initialTab?: string;
  onTabChange?: (tabId: string) => void;
}

const SPORTS_TABS = [
  { id: 'sports-dashboard', label: 'Sports Dashboard', icon: LayoutDashboard },
  { id: 'sports-master', label: 'Sports Master', icon: Trophy },
  { id: 'sports-registration', label: 'Student Registration', icon: UserPlus },
  { id: 'sports-teams', label: 'Team Management', icon: Shield },
  { id: 'sports-coaches', label: 'Coach & Faculty', icon: UserCheck },
  { id: 'sports-events', label: 'Sports Events', icon: Calendar },
  { id: 'sports-timetable', label: 'Sports Timetable', icon: Clock },
  { id: 'sports-attendance', label: 'Sports Attendance', icon: CalendarCheck },
  { id: 'sports-results', label: 'Results & Achievements', icon: Award },
  { id: 'sports-equipment', label: 'Equipment Management', icon: Package },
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
  const canRegisterStudent = isAdminOrHod || isCoach || isTeacher || isStudentOrParent;
  const canApproveRegistration = isAdminOrHod || isCoach;
  const canManageTeamsAndEvents = isAdminOrHod || isCoach;
  const canManageCoaches = isAdminOrHod;
  const canManageTimetable = isAdminOrHod || isCoach;
  const canMarkAttendance = isAdminOrHod || isCoach || isTeacher;
  const canManageResults = isAdminOrHod || isCoach;
  const canEditCompletedResults = isAdminOrHod;
  const canManageEquipment = isAdminOrHod || isCoach;

  const activeTabMeta = SPORTS_TABS.find((t) => t.id === activeTab) || SPORTS_TABS[0];

  return (
    <div className="space-y-4">
      {/* Header & Breadcrumb */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <span>SMS</span>
              <ChevronRight className="w-3 h-3" />
              <span>Sports Management</span>
              <ChevronRight className="w-3 h-3" />
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{activeTabMeta.label}</span>
            </div>
            <div className="flex items-center gap-2.5 mt-1">
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600">
                <activeTabMeta.icon className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                  {activeTabMeta.label}
                </h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeAcademicYear && (
              <span className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                AY: {activeAcademicYear}
              </span>
            )}
            <button
              onClick={() => loadSharedData(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync
            </button>
          </div>
        </div>

        {/* Submodule Navigation Bar */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto pb-1">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleSelectTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      {bootLoading ? (
        <LoadingSpinner text="Loading Sports Management Module..." />
      ) : bootError ? (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-red-700 dark:text-red-300">{bootError}</p>
          <button
            onClick={() => loadSharedData(false)}
            className="px-4 py-2 text-xs font-semibold bg-red-600 text-white rounded-xl hover:bg-red-700"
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
          {activeTab === 'sports-registration' && (
            <SportsRegistrationTab
              lookups={lookups}
              disciplines={disciplines}
              coaches={coaches}
              academicYear={activeAcademicYear}
              branch={activeBranch}
              canApprove={canApproveRegistration}
              canRegister={canRegisterStudent}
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
          {activeTab === 'sports-coaches' && (
            <SportsCoachesTab
              lookups={lookups}
              disciplines={disciplines}
              branch={activeBranch}
              canManage={canManageCoaches}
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
