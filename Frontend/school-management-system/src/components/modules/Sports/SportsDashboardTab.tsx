import React, { useEffect, useState, useCallback } from 'react';
import {
  Trophy, Users, Shield, UserCheck, Calendar, CheckCircle2, CalendarCheck,
  Award, Package, AlertTriangle, RefreshCw, Activity, TrendingUp, Medal
} from 'lucide-react';
import { fetchSportsDashboardApi } from '../../../api/sports';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';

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
  const [data, setData] = useState<any>(null);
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

  const summary = data?.summary || {};
  const analytics = data?.analytics || {};
  const sections = data?.sections || {};

  const kpiCards = [
    { label: 'Total Sports', value: summary.totalSports ?? 0, icon: Trophy, color: 'bg-sky-500/10 text-sky-600 border-sky-500/20', tab: 'sports-master' },
    { label: 'Registered Students', value: summary.registeredStudents ?? 0, icon: Users, color: 'bg-indigo-500/10 text-indigo-600 border-indigo-500/20', tab: 'sports-registration' },
    { label: 'Active Teams', value: summary.activeTeams ?? 0, icon: Shield, color: 'bg-violet-500/10 text-violet-600 border-violet-500/20', tab: 'sports-teams' },
    { label: 'Total Coaches', value: summary.totalCoaches ?? 0, icon: UserCheck, color: 'bg-cyan-500/10 text-cyan-600 border-cyan-500/20', tab: 'sports-coaches' },
    { label: 'Upcoming Events', value: summary.upcomingEvents ?? 0, icon: Calendar, color: 'bg-amber-500/10 text-amber-600 border-amber-500/20', tab: 'sports-events' },
    { label: 'Completed Events', value: summary.completedEvents ?? 0, icon: CheckCircle2, color: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20', tab: 'sports-events' },
    { label: 'Attendance %', value: `${summary.attendancePercentage ?? 0}%`, icon: CalendarCheck, color: 'bg-teal-500/10 text-teal-600 border-teal-500/20', tab: 'sports-attendance' },
    { label: 'Total Achievements', value: summary.totalAchievements ?? 0, icon: Award, color: 'bg-rose-500/10 text-rose-600 border-rose-500/20', tab: 'sports-results' },
  ];

  const sportWise: any[] = analytics.sportWiseParticipation || [];
  const maxSportCount = Math.max(...sportWise.map((s) => s.count), 1);

  const classWise: any[] = analytics.classWiseParticipation || [];
  const maxClassCount = Math.max(...classWise.map((c) => c.count), 1);

  const genderSplit = analytics.genderSplit || { boys: 0, girls: 0, other: 0 };
  const totalGender = Math.max(genderSplit.boys + genderSplit.girls + genderSplit.other, 1);

  const monthlyAtt: any[] = analytics.monthlyAttendance || [];
  const eventPart: any[] = analytics.eventParticipation || [];
  const medals = analytics.medalDistribution || { gold: 0, silver: 0, bronze: 0, participation: 0 };
  const topStudents: any[] = analytics.topStudents || [];

  const upcomingEvents: any[] = sections.upcomingEvents || [];
  const recentActivities: any[] = sections.recentActivities || [];
  const recentAchievements: any[] = sections.recentAchievements || [];
  const topTeams: any[] = sections.topTeams || [];
  const eqSummary = sections.equipmentSummary || { totalItems: 0, totalUnits: 0, availableUnits: 0, damagedUnits: 0, lowStockItems: [] };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
          Live analytics for <span className="text-slate-800 dark:text-white">{academicYear || 'All Years'}</span>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 rounded-xl btn-glass-secondary text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Dashboard</span>
        </button>
      </div>

      {/* 8 Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateTab(card.tab)}
              className="glass-card border-primary-interactive px-3.5 py-3 rounded-2xl flex items-center justify-between gap-2 text-left transition-all hover:scale-[1.01] cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">
                  {card.label}
                </p>
                <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                  {card.value}
                </div>
              </div>
              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${card.color}`}>
                <Icon className="w-4 h-4 stroke-[2.2]" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Sport-wise Participation */}
        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-500" /> Sport-wise Participation
            </h3>
          </div>
          {sportWise.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No participation records yet.</p>
          ) : (
            <div className="space-y-2.5">
              {sportWise.slice(0, 6).map((s) => (
                <div key={s.sportId} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="truncate text-slate-700 dark:text-slate-200">{s.sportName}</span>
                    <span className="text-sky-600 dark:text-sky-400">{s.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500"
                      style={{ width: `${Math.round((s.count / maxSportCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Class-wise & Gender Participation */}
        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-2.5">
              Boys vs Girls Participation
            </h3>
            <div className="grid grid-cols-2 gap-2 text-center mb-2">
              <div className="p-2.5 rounded-2xl bg-sky-500/10 border border-sky-500/20">
                <div className="text-lg font-black text-sky-600 dark:text-sky-400">{genderSplit.boys}</div>
                <div className="text-[10px] font-bold text-slate-500">Boys ({Math.round((genderSplit.boys / totalGender) * 100)}%)</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-pink-500/10 border border-pink-500/20">
                <div className="text-lg font-black text-pink-600 dark:text-pink-400">{genderSplit.girls}</div>
                <div className="text-[10px] font-bold text-slate-500">Girls ({Math.round((genderSplit.girls / totalGender) * 100)}%)</div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 space-y-2">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Class-wise Participation</h4>
            {classWise.length === 0 ? (
              <p className="text-xs text-slate-400">No class data available.</p>
            ) : (
              classWise.slice(0, 4).map((c) => (
                <div key={c.className} className="flex items-center gap-2 text-xs">
                  <span className="w-20 truncate font-bold text-slate-700 dark:text-slate-300">{c.className}</span>
                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.round((c.count / maxClassCount) * 100)}%` }}
                    />
                  </div>
                  <span className="w-6 text-right font-black text-slate-600 dark:text-slate-300">{c.count}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Medal Distribution & Monthly Attendance */}
        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2 mb-2.5">
              <Medal className="w-4 h-4 text-amber-500" /> Medal Distribution
            </h3>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
                <div className="text-base font-black">{medals.gold}</div>
                <div className="text-[9px] font-bold uppercase">Gold</div>
              </div>
              <div className="p-2 rounded-xl bg-slate-400/15 text-slate-700 dark:text-slate-200">
                <div className="text-base font-black">{medals.silver}</div>
                <div className="text-[9px] font-bold uppercase">Silver</div>
              </div>
              <div className="p-2 rounded-xl bg-orange-500/15 text-orange-700 dark:text-orange-300">
                <div className="text-base font-black">{medals.bronze}</div>
                <div className="text-[9px] font-bold uppercase">Bronze</div>
              </div>
              <div className="p-2 rounded-xl bg-sky-500/10 text-sky-700 dark:text-sky-300">
                <div className="text-base font-black">{medals.participation}</div>
                <div className="text-[9px] font-bold uppercase">Certs</div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 space-y-2">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-teal-500" /> Monthly Sports Attendance
            </h4>
            {monthlyAtt.length === 0 ? (
              <p className="text-xs text-slate-400">No attendance marked yet.</p>
            ) : (
              monthlyAtt.map((m) => (
                <div key={m.month} className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-600 dark:text-slate-300">{m.month}</span>
                  <span className="font-black text-teal-600 dark:text-teal-400">{m.percentage}% ({m.present}/{m.total})</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Event Participation & Top Performing Students */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Upcoming Sports Events & Participation
            </h3>
            <button type="button" onClick={() => onNavigateTab('sports-events')} className="text-xs font-bold text-sky-600 hover:underline cursor-pointer">
              Manage Events
            </button>
          </div>
          {upcomingEvents.length === 0 && eventPart.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No events scheduled yet.</p>
          ) : (
            <div className="space-y-2">
              {upcomingEvents.map((ev) => (
                <div key={ev.eventId} className="p-3 rounded-2xl bg-white/60 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate">{ev.eventName}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {ev.sportName} • {formatToDDMMYYYY(ev.eventDate)} • {ev.venue}
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-xl text-[10px] font-black bg-sky-500/15 text-sky-700 dark:text-sky-300 shrink-0">
                    {ev.participantsCount} Joined
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Top-Performing Students & Recent Achievements
            </h3>
            <button type="button" onClick={() => onNavigateTab('sports-results')} className="text-xs font-bold text-sky-600 hover:underline cursor-pointer">
              All Results
            </button>
          </div>
          {topStudents.length === 0 && recentAchievements.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No student achievements recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {topStudents.map((st, idx) => (
                <div key={st.studentId} className="p-2.5 rounded-2xl bg-white/60 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-amber-500/15 text-amber-600 font-black text-xs flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="text-xs font-black text-slate-900 dark:text-white">{st.studentName}</div>
                      <div className="text-[10px] text-slate-500">{st.className}</div>
                    </div>
                  </div>
                  <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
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
        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Top Performing Teams
          </h3>
          {topTeams.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No teams formed yet.</p>
          ) : (
            topTeams.map((t) => (
              <div key={t.teamId} className="p-2.5 rounded-xl bg-white/50 dark:bg-slate-900/40 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{t.teamName}</div>
                  <div className="text-[10px] text-slate-500">{t.sportName} • {t.membersCount} players</div>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-600 font-black text-[10px]">
                  {t.achievementsCount} Wins
                </span>
              </div>
            ))
          )}
        </div>

        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Recent Sports Activities
          </h3>
          {recentActivities.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No recent activities yet.</p>
          ) : (
            recentActivities.map((act, i) => (
              <div key={i} className="p-2.5 rounded-xl bg-white/50 dark:bg-slate-900/40 flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-slate-700 dark:text-slate-200">{act.title}</span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold shrink-0">{act.status}</span>
              </div>
            ))
          )}
        </div>

        <div className="glass-card p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-emerald-500" /> Equipment Availability
            </h3>
            <button type="button" onClick={() => onNavigateTab('sports-equipment')} className="text-xs font-bold text-sky-600 hover:underline cursor-pointer">
              Stock
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800">
              <div className="font-black text-slate-900 dark:text-white">{eqSummary.totalUnits}</div>
              <div className="text-[10px] text-slate-500">Total</div>
            </div>
            <div className="p-2 rounded-xl bg-emerald-500/10">
              <div className="font-black text-emerald-600">{eqSummary.availableUnits}</div>
              <div className="text-[10px] text-slate-500">Available</div>
            </div>
            <div className="p-2 rounded-xl bg-rose-500/10">
              <div className="font-black text-rose-600">{eqSummary.damagedUnits}</div>
              <div className="text-[10px] text-slate-500">Damaged</div>
            </div>
          </div>
          {(eqSummary.lowStockItems || []).length > 0 && (
            <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 p-2 rounded-xl">
              {eqSummary.lowStockItems.length} low/out-of-stock item(s) need attention.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
