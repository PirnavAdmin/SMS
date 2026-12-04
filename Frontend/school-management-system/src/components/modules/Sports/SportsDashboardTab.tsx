import React, { useEffect, useState, useCallback } from 'react';
import {
  Trophy, Users, Shield, UserCheck, Calendar, CheckCircle2, CalendarCheck,
  Award, Package, AlertTriangle, RefreshCw, Activity, TrendingUp, Medal
} from 'lucide-react';
import { fetchSportsDashboardApi, SportsDashboardData } from '../../../api/sports';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { StatCard } from '../../common/StatCard';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { SPORTS_UI } from './sportsStyles';

interface SportsDashboardTabProps {
  academicYear: string;
  branch: string;
  onNavigateTab: (tabId: string) => void;
}

export const SportsDashboardTab: React.FC<SportsDashboardTabProps> = ({
  academicYear,
  branch,
  onNavigateTab,
}) => {
  const [data, setData] = useState<SportsDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSportsDashboardApi({ academicYear, branch });
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load sports dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [academicYear, branch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return <LoadingSpinner text="Loading Sports Analytics..." />;
  }

  if (error) {
    return (
      <div className="glass-card p-8 rounded-3xl border border-rose-500/20 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 rounded-xl btn-glass-primary text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const summary = data?.summary || {
    totalSports: 0,
    registeredStudents: 0,
    activeTeams: 0,
    totalCoaches: 0,
    upcomingEvents: 0,
    completedEvents: 0,
    attendancePercentage: 0,
    totalAchievements: 0,
    totalMedals: 0,
    availableEquipment: 0,
  };
  const analytics = data?.analytics || {
    sportWiseParticipation: [],
    classWiseParticipation: [],
    genderSplit: { boys: 0, girls: 0, other: 0 },
    monthlyAttendance: [],
    eventParticipation: [],
    medalDistribution: { gold: 0, silver: 0, bronze: 0, participation: 0 },
    topStudents: [],
    coachStudentAllocation: [],
  };
  const sections = data?.sections || {
    upcomingEvents: [],
    recentActivities: [],
    recentAchievements: [],
    topTeams: [],
    equipmentSummary: { totalItems: 0, totalUnits: 0, availableUnits: 0, damagedUnits: 0, lowStockItems: [] },
  };

  const kpiCards = [
    { label: 'Total Sports', value: summary.totalSports, icon: Trophy, color: 'sky' as const, tab: 'sports-master' },
    { label: 'Registered Students', value: summary.registeredStudents, icon: Users, color: 'indigo' as const, tab: 'sports-registration' },
    { label: 'Active Teams', value: summary.activeTeams, icon: Shield, color: 'purple' as const, tab: 'sports-teams' },
    { label: 'Total Coaches', value: summary.totalCoaches, icon: UserCheck, color: 'sky' as const, tab: 'sports-coaches' },
    { label: 'Upcoming Events', value: summary.upcomingEvents, icon: Calendar, color: 'amber' as const, tab: 'sports-events' },
    { label: 'Completed Events', value: summary.completedEvents, icon: CheckCircle2, color: 'emerald' as const, tab: 'sports-events' },
    { label: 'Total Medals', value: summary.totalMedals, icon: Award, color: 'rose' as const, tab: 'sports-results' },
    { label: 'Available Equipment', value: summary.availableEquipment, icon: Package, color: 'emerald' as const, tab: 'sports-equipment' },
  ];

  const sportWise = analytics.sportWiseParticipation || [];
  const maxSportCount = Math.max(...sportWise.map((s) => s.count), 1);

  const classWise = analytics.classWiseParticipation || [];
  const maxClassCount = Math.max(...classWise.map((c) => c.count), 1);

  const genderSplit = analytics.genderSplit || { boys: 0, girls: 0, other: 0 };
  const totalGender = Math.max(genderSplit.boys + genderSplit.girls + genderSplit.other, 1);

  const monthlyAtt = analytics.monthlyAttendance || [];
  const eventPart = analytics.eventParticipation || [];
  const medals = analytics.medalDistribution || { gold: 0, silver: 0, bronze: 0, participation: 0 };
  const topStudents = analytics.topStudents || [];
  const coachAlloc = analytics.coachStudentAllocation || [];

  const upcomingEvents = sections.upcomingEvents || [];
  const recentActivities = sections.recentActivities || [];
  const recentAchievements = sections.recentAchievements || [];
  const topTeams = sections.topTeams || [];
  const eqSummary = sections.equipmentSummary || { totalItems: 0, totalUnits: 0, availableUnits: 0, damagedUnits: 0, lowStockItems: [] };

  return (
    <div className="space-y-5 animate-in fade-in">
      {/* Toolbar */}
      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span>
            Live analytics for <span className="font-bold text-slate-900 dark:text-white">{academicYear || 'All Years'}</span>
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('sports-attendance')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25 text-[11px] font-bold cursor-pointer hover:bg-sky-500/20 transition-colors"
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            Attendance: {summary.attendancePercentage}%
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('sports-results')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25 text-[11px] font-bold cursor-pointer hover:bg-rose-500/20 transition-colors"
          >
            <Award className="w-3.5 h-3.5" />
            Achievements: {summary.totalAchievements}
          </button>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className={SPORTS_UI.btnSecondary}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Dashboard</span>
        </button>
      </div>

      {/* 8 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => (
          <StatCard
            key={card.label}
            title={card.label}
            value={card.value}
            icon={card.icon}
            color={card.color}
            onClick={() => onNavigateTab(card.tab)}
          />
        ))}
      </div>

      {/* Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Sport-wise Participation */}
        <div className={`${SPORTS_UI.card} p-5 space-y-3.5`}>
          <div className="flex items-center justify-between">
            <h3 className={SPORTS_UI.sectionTitle}>
              <Activity className="w-5 h-5 text-sky-500 shrink-0" /> Sport-wise Participation
            </h3>
          </div>
          {sportWise.length === 0 ? (
            <p className="text-xs text-slate-400 font-medium py-6 text-center">No participation records yet.</p>
          ) : (
            <div className="space-y-3">
              {sportWise.slice(0, 6).map((s) => (
                <div key={s.sportId} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="truncate text-slate-800 dark:text-slate-200">{s.sportName}</span>
                    <span className="text-sky-600 dark:text-sky-400 font-mono">{s.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-500"
                      style={{ width: `${Math.round((s.count / maxSportCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Class-wise & Gender Participation */}
        <div className={`${SPORTS_UI.card} p-5 space-y-4`}>
          <div>
            <h3 className={`${SPORTS_UI.sectionTitle} mb-3`}>
              Boys vs Girls Participation
            </h3>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800">
                <div className="text-xl font-black text-sky-600 dark:text-sky-400 font-mono">{genderSplit.boys}</div>
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">Boys ({Math.round((genderSplit.boys / totalGender) * 100)}%)</div>
              </div>
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800">
                <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono">{genderSplit.girls}</div>
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">Girls ({Math.round((genderSplit.girls / totalGender) * 100)}%)</div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800 space-y-2.5">
            <h4 className={SPORTS_UI.groupLabel}>Class-wise Participation</h4>
            {classWise.length === 0 ? (
              <p className="text-xs text-slate-400 font-medium">No class data available.</p>
            ) : (
              classWise.slice(0, 4).map((c) => (
                <div key={c.className} className="flex items-center gap-2 text-xs">
                  <span className="w-20 truncate font-bold text-slate-700 dark:text-slate-300">{c.className}</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-500 transition-all duration-500"
                      style={{ width: `${Math.round((c.count / maxClassCount) * 100)}%` }}
                    />
                  </div>
                  <span className="w-6 text-right font-mono font-extrabold text-slate-700 dark:text-slate-300">{c.count}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Medal Distribution & Monthly Attendance */}
        <div className={`${SPORTS_UI.card} p-5 space-y-4`}>
          <div>
            <h3 className={`${SPORTS_UI.sectionTitle} mb-3`}>
              <Medal className="w-5 h-5 text-amber-500 shrink-0" /> Medal Distribution
            </h3>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800 text-amber-700 dark:text-amber-300">
                <div className="text-base font-black font-mono">{medals.gold}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider mt-0.5">Gold</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                <div className="text-base font-black font-mono">{medals.silver}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider mt-0.5">Silver</div>
              </div>
              <div className="p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/50 border border-orange-200/80 dark:border-orange-800 text-orange-700 dark:text-orange-300">
                <div className="text-base font-black font-mono">{medals.bronze}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider mt-0.5">Bronze</div>
              </div>
              <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800 text-sky-700 dark:text-sky-300">
                <div className="text-base font-black font-mono">{medals.participation}</div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider mt-0.5">Certs</div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className={`${SPORTS_UI.groupLabel} flex items-center gap-1.5`}>
                <TrendingUp className="w-3.5 h-3.5 text-sky-500" /> Monthly Sports Attendance
              </h4>
              <span className="text-[11px] font-extrabold text-sky-600 dark:text-sky-400">
                Overall: {summary.attendancePercentage}%
              </span>
            </div>
            {monthlyAtt.length === 0 ? (
              <p className="text-xs text-slate-400 font-medium">No attendance marked yet.</p>
            ) : (
              monthlyAtt.map((m) => (
                <div key={m.month} className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">{m.month}</span>
                  <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">{m.percentage}% ({m.present}/{m.total})</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Event Participation & Top Performing Students */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${SPORTS_UI.card} p-5 space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className={SPORTS_UI.sectionTitle}>
              <Calendar className="w-5 h-5 text-sky-500 shrink-0" /> Upcoming Sports Events & Participation
            </h3>
            <button type="button" onClick={() => onNavigateTab('sports-events')} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
              Manage Events
            </button>
          </div>
          {upcomingEvents.length === 0 && eventPart.length === 0 ? (
            <p className="text-xs text-slate-400 font-medium py-6 text-center">No events scheduled yet.</p>
          ) : (
            <div className="space-y-2.5">
              {upcomingEvents.map((ev) => (
                <div key={ev.eventId} className={`${SPORTS_UI.subPanel} flex items-center justify-between gap-3`}>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{ev.eventName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
                      {ev.sportName} • {formatToDDMMYYYY(ev.eventDate)} • {ev.venue}
                    </div>
                  </div>
                  <Badge variant="info" size="sm" showDot={false}>
                    {ev.participantsCount} Joined
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${SPORTS_UI.card} p-5 space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className={SPORTS_UI.sectionTitle}>
              <Award className="w-5 h-5 text-amber-500 shrink-0" /> Top-Performing Students & Achievements
            </h3>
            <button type="button" onClick={() => onNavigateTab('sports-results')} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
              All Results
            </button>
          </div>
          {topStudents.length === 0 && recentAchievements.length === 0 ? (
            <p className="text-xs text-slate-400 font-medium py-6 text-center">No student achievements recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {topStudents.map((st, idx) => (
                <div key={st.studentId} className={`${SPORTS_UI.subPanel} flex items-center justify-between gap-3`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25 font-black font-mono text-xs flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{st.studentName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{st.className}</div>
                    </div>
                  </div>
                  <div className="text-xs font-bold font-mono text-amber-600 dark:text-amber-400 shrink-0">
                    {st.goldCount}G • {st.silverCount}S • {st.bronzeCount}B
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Top Teams, Recent Activities, Equipment Availability */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className={`${SPORTS_UI.card} p-5 space-y-3`}>
          <h3 className={SPORTS_UI.sectionTitle}>
            <Shield className="w-5 h-5 text-indigo-500 shrink-0" /> Top Performing Teams
          </h3>
          {topTeams.length === 0 ? (
            <p className="text-xs text-slate-400 font-medium py-4 text-center">No teams formed yet.</p>
          ) : (
            <div className="space-y-2">
              {topTeams.map((t) => (
                <div key={t.teamId} className={`${SPORTS_UI.subPanel} p-3 flex items-center justify-between text-xs gap-2`}>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{t.teamName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.sportName} • {t.membersCount} players</div>
                  </div>
                  <Badge variant="purple" size="sm" showDot={false}>
                    {t.achievementsCount} Wins
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${SPORTS_UI.card} p-5 space-y-3`}>
          <h3 className={SPORTS_UI.sectionTitle}>
            <Activity className="w-5 h-5 text-sky-500 shrink-0" /> Recent Sports Activities
          </h3>
          {recentActivities.length === 0 ? (
            <p className="text-xs text-slate-400 font-medium py-4 text-center">No recent activities yet.</p>
          ) : (
            <div className="space-y-2">
              {recentActivities.map((act, i) => (
                <div key={i} className={`${SPORTS_UI.subPanel} p-3 flex items-center justify-between gap-2 text-xs`}>
                  <span className="truncate font-semibold text-slate-800 dark:text-slate-200">{act.title}</span>
                  <Badge variant="neutral" size="sm" showDot={false}>{act.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${SPORTS_UI.card} p-5 space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className={SPORTS_UI.sectionTitle}>
              <Package className="w-5 h-5 text-emerald-500 shrink-0" /> Equipment Availability
            </h3>
            <button type="button" onClick={() => onNavigateTab('sports-equipment')} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
              Stock
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <div className="text-lg font-black font-mono text-slate-900 dark:text-white">{eqSummary.totalUnits}</div>
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mt-0.5">Total</div>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800">
              <div className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">{eqSummary.availableUnits}</div>
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mt-0.5">Available</div>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800">
              <div className="text-lg font-black font-mono text-rose-600 dark:text-rose-400">{eqSummary.damagedUnits}</div>
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mt-0.5">Damaged</div>
            </div>
          </div>
          {(eqSummary.lowStockItems || []).length > 0 && (
            <div className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2.5 rounded-xl flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>{eqSummary.lowStockItems.length} low/out-of-stock item(s) need attention.</span>
            </div>
          )}
        </div>
      </div>

      {/* Coach-wise Student Allocation */}
      <div className={`${SPORTS_UI.card} p-5 space-y-3`}>
        <div className="flex items-center justify-between">
          <h3 className={SPORTS_UI.sectionTitle}>
            <UserCheck className="w-5 h-5 text-sky-500 shrink-0" /> Coach-wise Student Allocation
          </h3>
          <button type="button" onClick={() => onNavigateTab('sports-coaches')} className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer">
            Manage Coaches
          </button>
        </div>
        {coachAlloc.length === 0 ? (
          <p className="text-xs text-slate-400 font-medium py-4 text-center">No coach allocations recorded yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {coachAlloc.slice(0, 8).map((c) => (
              <div key={c.coachId} className={`${SPORTS_UI.subPanel} space-y-2`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{c.coachName}</div>
                  <Badge variant="info" size="sm" showDot={false}>
                    {c.activeTeams} teams
                  </Badge>
                </div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{c.designation || 'Sports Coach'}</div>
                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                  <span className="text-slate-500 dark:text-slate-400">Registrants: <strong className="text-slate-900 dark:text-white font-mono">{c.registeredStudents}</strong></span>
                  <span className="text-slate-500 dark:text-slate-400">Squad: <strong className="text-sky-600 dark:text-sky-400 font-mono">{c.teamPlayers}</strong></span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
