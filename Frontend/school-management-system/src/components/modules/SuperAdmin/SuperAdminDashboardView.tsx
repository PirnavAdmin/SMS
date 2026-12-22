import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Users,
  IndianRupee,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  CreditCard,
  TrendingUp,
  Bell,
  CalendarCheck,
  Mail,
  Phone,
  Clock,
  X,
  Eye,
} from 'lucide-react';
import { Pagination } from '../../common/Pagination';
import {
  SuperAdminDashboardSummary,
  fetchSuperAdminDashboardApi,
  fetchSchoolsApi,
  fetchPackagesApi,
  fetchDemoRequestsApi,
  updateDemoRequestStatusApi,
  PackagePlan,
  SchoolItem,
  DemoRequestItem,
} from '../../../api/superadmin';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { DashboardShimmer } from '../../common/DashboardShimmer';

interface SuperAdminDashboardViewProps {
  onNavigate: (module: string) => void;
}

const resolveSchoolPlan = (
  school: SchoolItem,
  packages: PackagePlan[],
): { pkg?: PackagePlan; rate: number } => {
  const sp = (school.planName || '').toLowerCase().trim();
  if (!sp) return { rate: 0 };
  const matched = packages.find((p) => {
    const pn = p.name.toLowerCase().trim();
    return pn === sp || sp.includes(pn) || pn.includes(sp);
  });
  if (!matched) return { rate: 0 };
  const isYearly = (school.planType || '').toLowerCase() === 'yearly';
  const rate = isYearly
    ? matched.yearlyPrice > 0
      ? Math.round(matched.yearlyPrice / 12)
      : matched.monthlyPrice || 0
    : matched.monthlyPrice > 0
      ? matched.monthlyPrice
      : Math.round((matched.yearlyPrice || 0) / 12);
  return { pkg: matched, rate };
};

export const SuperAdminDashboardView: React.FC<SuperAdminDashboardViewProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [summary, setSummary] = useState<SuperAdminDashboardSummary | null>(null);
  const [schools, setSchools] = useState<SchoolItem[]>([]);
  const [packages, setPackages] = useState<PackagePlan[]>([]);
  const [demoRequests, setDemoRequests] = useState<DemoRequestItem[]>([]);
  const [demoStatusFilter, setDemoStatusFilter] = useState<'All' | DemoRequestItem['status']>('All');
  const [demoPage, setDemoPage] = useState(1);
  const [demoRowsPerPage, setDemoRowsPerPage] = useState(10);
  const [selectedDemo, setSelectedDemo] = useState<DemoRequestItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [dashData, schoolsData, pkgsData, demosData] = await Promise.all([
        fetchSuperAdminDashboardApi().catch(() => null),
        fetchSchoolsApi().catch(() => []),
        fetchPackagesApi().catch(() => []),
        fetchDemoRequestsApi().catch(() => []),
      ]);
      if (dashData) setSummary(dashData);
      if (schoolsData) setSchools(schoolsData);
      if (pkgsData) setPackages(pkgsData);
      if (demosData) setDemoRequests(demosData);
    } catch (err) {
      console.error('Failed to load superadmin dashboard data', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    const syncDemoRequests = () => {
      fetchDemoRequestsApi()
        .then((items) => setDemoRequests(items))
        .catch(() => {});
    };
    window.addEventListener('demo_requests_updated', syncDemoRequests);
    return () => window.removeEventListener('demo_requests_updated', syncDemoRequests);
  }, []);

  // 1. Primary Metrics
  const totalSchools = summary?.totalSchools ?? schools.length;
  const activeSchools =
    summary?.activeSchools ?? schools.filter((s) => s.status?.toLowerCase() === 'active').length;
  const totalSubscribers =
    summary != null
      ? (summary.totalStudents || 0) + (summary.totalStaff || 0) + (summary.totalTeachers || 0)
      : schools.reduce((acc, s) => acc + (s.totalUsersCount || 0), 0);

  const newSchoolsToday = useMemo(() => {
    const today = new Date().toDateString();
    return schools.filter((s) => s.createdAt && new Date(s.createdAt).toDateString() === today).length;
  }, [schools]);

  // Live Monthly Recurring Revenue (MRR) from active schools
  const totalRevenue = useMemo(() => {
    return schools.reduce((sum, s) => {
      if (s.status?.toLowerCase() !== 'active') return sum;
      return sum + resolveSchoolPlan(s, packages).rate;
    }, 0);
  }, [schools, packages]);

  // 2. Weekly Registrations (Monday to Sunday)
  const weeklyData = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    schools.forEach((s) => {
      if (s.createdAt) {
        const d = new Date(s.createdAt).getDay();
        counts[d]++;
      }
    });
    const maxCount = Math.max(...counts, 1);

    const ordered = [
      { day: 'Mon', short: 'M', count: counts[1] },
      { day: 'Tue', short: 'T', count: counts[2] },
      { day: 'Wed', short: 'W', count: counts[3] },
      { day: 'Thu', short: 'T', count: counts[4] },
      { day: 'Fri', short: 'F', count: counts[5] },
      { day: 'Sat', short: 'S', count: counts[6] },
      { day: 'Sun', short: 'S', count: counts[0] },
    ];

    return ordered.map((item) => ({
      ...item,
      height: item.count > 0 ? Math.max(18, Math.round((item.count / maxCount) * 100)) : 0,
    }));
  }, [schools]);

  const schoolsThisMonth = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    return schools.filter((s) => {
      if (!s.createdAt) return false;
      const d = new Date(s.createdAt);
      return d.getFullYear() === curYear && d.getMonth() === curMonth;
    }).length;
  }, [schools]);

  // 3. Monthly Onboarding / Growth Chart
  const monthlyGrowthData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyCounts: Record<string, number> = {};
    months.forEach((m) => {
      monthlyCounts[m] = 0;
    });

    if (summary?.growthAnalytics && summary.growthAnalytics.length > 0) {
      summary.growthAnalytics.forEach((g) => {
        const key = g.month.slice(0, 3);
        if (monthlyCounts[key] !== undefined) {
          monthlyCounts[key] += g.count;
        }
      });
    } else {
      schools.forEach((s) => {
        if (s.createdAt) {
          const m = new Date(s.createdAt).toLocaleString('default', { month: 'short' });
          if (monthlyCounts[m] !== undefined) {
            monthlyCounts[m]++;
          }
        }
      });
    }

    const maxVal = Math.max(...Object.values(monthlyCounts), 1);

    return months.map((m) => {
      const count = monthlyCounts[m] || 0;
      const height = count > 0 ? Math.max(18, Math.round((count / maxVal) * 100)) : 0;
      return { m, count, height };
    });
  }, [summary, schools]);

  // 4. Top Plans Donut Breakdown
  const planDistribution = useMemo(() => {
    if (packages.length === 0) {
      return { items: [], total: 0 };
    }

    const counts: Record<string, number> = {};
    packages.forEach((p) => {
      counts[p.name] = 0;
    });

    let matched = 0;
    schools.forEach((s) => {
      const { pkg } = resolveSchoolPlan(s, packages);
      if (pkg) {
        counts[pkg.name] = (counts[pkg.name] || 0) + 1;
        matched++;
      }
    });

    const palette = [
      'var(--primary-color)',
      'var(--color-sky-400)',
      'var(--secondary-color)',
      '#10b981',
      '#8b5cf6',
      '#ec4899',
    ];
    let runningAngle = 0;

    const items = packages.map((p, idx) => {
      const count = counts[p.name] || 0;
      const pct = matched > 0 ? Math.round((count / matched) * 100) : 0;
      const angle = (pct / 100) * 360;
      const item = {
        name: p.name,
        count,
        pct,
        color: palette[idx % palette.length],
        startAngle: runningAngle,
      };
      runningAngle += angle;
      return item;
    });

    return { items, total: matched };
  }, [schools, packages]);

  // 5. Recent Transactions
  const dynamicTransactions = useMemo(() => {
    return schools.slice(0, 5).map((s) => {
      const { rate } = resolveSchoolPlan(s, packages);
      const formattedDate = s.createdAt
        ? new Date(s.createdAt).toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : 'Recent';

      return {
        id: `TX-${s.schoolId.toString().padStart(5, '0')}`,
        schoolName: s.schoolName,
        planName: s.planName ? `${s.planName} (${s.planType || 'Monthly'})` : 'Unassigned',
        amount: rate,
        date: formattedDate,
        status: s.status === 'Active' ? 'Paid' : 'Pending',
      };
    });
  }, [schools, packages]);

  // 6. Renewal / Expiry Alerts
  const dynamicRenewalAlerts = useMemo(() => {
    return schools
      .filter((s) => s.status?.toLowerCase() === 'inactive' || s.planType === 'Monthly')
      .slice(0, 5)
      .map((s) => ({
        id: `SCH-${s.schoolId}`,
        name: s.schoolName,
        plan: s.planName ? `${s.planName} (${s.planType || 'Monthly'})` : 'Unassigned',
        status: s.status,
        date: s.createdAt ? new Date(s.createdAt).toLocaleDateString() : 'N/A',
      }));
  }, [schools]);

  const handleSendReminder = (schoolName: string) => {
    addToast('success', 'Reminder Dispatched', `Subscription notification sent to ${schoolName}.`);
  };

  // 7. Booked Demo Requests
  const openDemoCount = useMemo(
    () => demoRequests.filter((d) => (d.status || 'Open') === 'Open').length,
    [demoRequests],
  );

  const filteredDemoRequests = useMemo(() => {
    if (demoStatusFilter === 'All') return demoRequests;
    return demoRequests.filter((d) => (d.status || 'Open') === demoStatusFilter);
  }, [demoRequests, demoStatusFilter]);

  const paginatedDemoRequests = useMemo(() => {
    const start = (demoPage - 1) * demoRowsPerPage;
    return filteredDemoRequests.slice(start, start + demoRowsPerPage);
  }, [filteredDemoRequests, demoPage, demoRowsPerPage]);

  const handleUpdateDemoStatus = async (
    demo: DemoRequestItem,
    nextStatus: DemoRequestItem['status'],
  ) => {
    await updateDemoRequestStatusApi(demo.id, nextStatus);
    setDemoRequests((prev) =>
      prev.map((item) => (String(item.id) === String(demo.id) ? { ...item, status: nextStatus } : item)),
    );
    if (selectedDemo && String(selectedDemo.id) === String(demo.id)) {
      setSelectedDemo({ ...selectedDemo, status: nextStatus });
    }
    addToast('success', 'Demo Status Updated', `${demo.schoolName} (${demo.referenceNo}) marked as ${nextStatus}.`);
  };

  const scrollToDemoRequests = () => {
    const el = document.getElementById('demo-requests-panel');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading) {
    return <DashboardShimmer />;
  }

  const activeRate = totalSchools > 0 ? Math.round((activeSchools / totalSchools) * 100) : 100;

  return (
    <div className="space-y-3.5 animate-in fade-in duration-300 pb-8">
      {/* Full-Width Top Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-sky-700 via-sky-500 to-sky-400 p-3.5 sm:p-4 text-white shadow-md shadow-sky-900/15">
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/15 blur-2xl" />
        <div className="pointer-events-none absolute right-36 -bottom-14 h-32 w-32 rounded-full bg-sky-200/25 blur-2xl" />

        <div className="relative z-10 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
              Welcome Back, {user?.name || 'Administrator'}
            </h1>
            <p className="text-xs font-medium text-sky-50/90">
              {newSchoolsToday} New Schools Subscribed Today &bull; {activeSchools} of {totalSchools} Institutions Active
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              title="Refresh Dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition-all hover:bg-white/20 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('superadmin-schools')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold text-sky-700 shadow-sm transition-all hover:bg-sky-50 active:scale-95 cursor-pointer"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Schools</span>
            </button>
            <button
              type="button"
              onClick={scrollToDemoRequests}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-slate-900/25 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-sm transition-all hover:bg-slate-900/35 active:scale-95 cursor-pointer"
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              <span>Demo Requests</span>
              {openDemoCount > 0 && (
                <span className="ml-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black leading-none text-slate-950">
                  {openDemoCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('superadmin-subscriptions')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-slate-900/25 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-sm transition-all hover:bg-slate-900/35 active:scale-95 cursor-pointer"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Subscriptions</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Metric Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Total Schools */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-sm transition-all hover:border-sky-400/50 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                <ArrowUpRight className="h-3 w-3" /> Live Tenants
              </span>
              <h2 className="mt-1.5 text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {totalSchools}
              </h2>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Total Schools
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 transition-transform group-hover:scale-105 dark:bg-sky-950/50 dark:text-sky-400">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
        </div>

        {/* Card 2: Active Schools */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-sm transition-all hover:border-emerald-400/50 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                {activeRate}% Active
              </span>
              <h2 className="mt-1.5 text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {activeSchools}
              </h2>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Active Schools
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-transform group-hover:scale-105 dark:bg-emerald-950/50 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
        </div>

        {/* Card 3: Total Subscribers */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-sm transition-all hover:border-sky-400/50 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                Students + Staff
              </span>
              <h2 className="mt-1.5 text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {totalSubscribers.toLocaleString('en-IN')}
              </h2>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Total Subscribers
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 transition-transform group-hover:scale-105 dark:bg-sky-950/50 dark:text-sky-400">
              <Users className="h-4 w-4" />
            </div>
          </div>
        </div>

        {/* Card 4: Monthly Recurring Revenue */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-3.5 shadow-sm transition-all hover:border-amber-400/50 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                Live MRR
              </span>
              <h2 className="mt-1.5 text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                ₹{totalRevenue.toLocaleString('en-IN')}
              </h2>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Monthly Revenue
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 transition-transform group-hover:scale-105 dark:bg-amber-950/50 dark:text-amber-400">
              <IndianRupee className="h-4 w-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row Charts */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
        {/* Chart 1: Weekly School Registrations */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Schools</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Weekly onboarding activity</p>
            </div>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              This Week
            </span>
          </div>

          <div className="flex h-36 items-end justify-between gap-2 px-1 pt-2">
            {weeklyData.map((bar, i) => (
              <div
                key={i}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                title={`${bar.day}: ${bar.count} schools`}
              >
                <span
                  className={`text-[10px] font-bold transition-colors ${
                    bar.count > 0 ? 'text-sky-600 dark:text-sky-400' : 'text-slate-300 dark:text-slate-600'
                  }`}
                >
                  {bar.count}
                </span>
                <div className="flex h-full w-full items-end justify-center">
                  {bar.count > 0 ? (
                    <div
                      className="w-full max-w-[26px] rounded-t-lg bg-gradient-to-t from-sky-700 to-sky-400 shadow-sm transition-all duration-300 group-hover:brightness-110"
                      style={{ height: `${bar.height}%` }}
                    />
                  ) : (
                    <div className="h-1.5 w-full max-w-[26px] rounded-full bg-slate-100 dark:bg-slate-800" />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {bar.short}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              +{schoolsThisMonth}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Schools registered this month
            </span>
          </div>
        </div>

        {/* Chart 2: Monthly Revenue & Onboarding Growth */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1.5 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Revenue & Growth</h3>
              <p className="mt-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                {activeSchools > 0
                  ? `${activeSchools} Active Billing ${activeSchools === 1 ? 'Tenancy' : 'Tenancies'}`
                  : 'No Active Billing Tenancies'}
              </p>
            </div>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {new Date().getFullYear()}
            </span>
          </div>

          <div className="mb-1.5 flex items-baseline gap-1.5">
            <span className="text-lg font-black text-slate-900 dark:text-white">
              ₹{totalRevenue.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] font-medium text-slate-400">/ month MRR</span>
          </div>

          <div className="flex h-28 items-end justify-between gap-1.5 pt-1">
            {monthlyGrowthData.map((bar, i) => (
              <div
                key={i}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                title={`${bar.m}: ${bar.count} ${bar.count === 1 ? 'School' : 'Schools'}`}
              >
                <div className="flex h-full w-full items-end justify-center">
                  {bar.count > 0 ? (
                    <div
                      className="w-full max-w-[20px] rounded-t-md bg-gradient-to-t from-sky-700 to-sky-400 transition-all duration-300 group-hover:brightness-110"
                      style={{ height: `${bar.height}%` }}
                    />
                  ) : (
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800" />
                  )}
                </div>
                <span className="text-[10px] font-medium text-slate-400">{bar.m}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <span>Monthly Tenant Onboarding</span>
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {totalSchools} Total
            </span>
          </div>
        </div>

        {/* Chart 3: Top Plans Donut Chart */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Top Plans</h3>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Active Mix
            </span>
          </div>

          <div className="flex items-center justify-center py-1">
            <div className="relative h-28 w-28">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="13"
                  className="dark:stroke-slate-800"
                />
                {planDistribution.total > 0 &&
                  planDistribution.items.map(
                    (item) =>
                      item.pct > 0 && (
                        <circle
                          key={item.name}
                          cx="50"
                          cy="50"
                          r="38"
                          fill="transparent"
                          stroke={item.color}
                          strokeWidth="13"
                          strokeDasharray="238.76"
                          strokeDashoffset={238.76 * (1 - item.pct / 100)}
                          style={{
                            transform: `rotate(${item.startAngle}deg)`,
                            transformOrigin: '50% 50%',
                          }}
                          className="transition-all duration-700"
                        />
                      ),
                  )}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[11px] font-semibold text-slate-400">Assigned</span>
                <span className="text-xl font-black text-slate-900 dark:text-white">
                  {planDistribution.total}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            {planDistribution.items.length === 0 ? (
              <div className="py-2 text-center text-xs text-slate-400">
                <span>No packages configured yet.</span>
                <button
                  type="button"
                  onClick={() => onNavigate('superadmin-subscriptions')}
                  className="mx-auto mt-1 block font-semibold text-sky-600 hover:underline cursor-pointer"
                >
                  Configure Subscriptions
                </button>
              </div>
            ) : (
              planDistribution.items.map((item) => (
                <div key={item.name} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate text-slate-600 dark:text-slate-400">
                      {item.name} ({item.count})
                    </span>
                  </div>
                  <span className="shrink-0 font-bold text-slate-900 dark:text-white">
                    {item.pct}%
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom 3 Cards */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
        {/* Box 1: Recent Transactions */}
        <div className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('superadmin-transactions')}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800">
            {dynamicTransactions.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No subscription billing records yet.
              </div>
            ) : (
              dynamicTransactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-2.5 py-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-xs font-bold text-sky-600 dark:bg-sky-950/50 dark:text-sky-400">
                      {tx.schoolName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {tx.schoolName}
                      </p>
                      <p className="truncate text-[10.5px] text-slate-400">
                        {tx.id} &bull; {tx.date}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                      +₹{tx.amount.toLocaleString('en-IN')}
                    </span>
                    <p className="text-[10px] text-slate-400">{tx.planName}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Box 2: Recently Registered Schools */}
        <div className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Recently Registered</h3>
            <button
              type="button"
              onClick={() => onNavigate('superadmin-schools')}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800">
            {schools.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No schools registered yet.
              </div>
            ) : (
              schools.slice(0, 5).map((sc) => (
                <div key={sc.schoolId} className="flex items-center justify-between gap-2.5 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {sc.schoolName}
                    </p>
                    <p className="truncate text-[10.5px] text-slate-400">
                      {sc.planName
                        ? `${sc.planName} (${sc.planType || 'Monthly'})`
                        : 'No Plan Assigned'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {sc.totalUsersCount || 0} Users
                    </span>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {sc.schoolCode}.sms.portal
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Box 3: Subscription Renewal Alerts */}
        <div className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1.5 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Renewal Alerts</h3>
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
              {dynamicRenewalAlerts.length} Due
            </span>
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800">
            {dynamicRenewalAlerts.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                All school subscription plans are in good standing.
              </div>
            ) : (
              dynamicRenewalAlerts.map((exp) => (
                <div key={exp.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {exp.name}
                    </p>
                    <p className="text-[10.5px] text-slate-400">
                      {exp.id} &bull; {exp.date}
                    </p>
                    <p className="truncate text-[10.5px] font-medium text-sky-600 dark:text-sky-400">{exp.plan}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendReminder(exp.name)}
                    className="no-glass inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-50/70 px-2.5 py-1.5 text-[11px] font-bold text-sky-700 transition-colors hover:bg-sky-600 hover:text-white cursor-pointer dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-600"
                  >
                    <Bell className="h-3 w-3" />
                    <span>Remind</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Booked Demo Requests Section */}
      <div
        id="demo-requests-panel"
        className="scroll-mt-20 rounded-2xl border border-slate-200/80 bg-white p-3.5 sm:p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-3 flex flex-col gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400">
              <CalendarCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Booked Demo Requests
                </h3>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                  {openDemoCount} Open
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Walkthroughs scheduled from the landing page Book a Demo form
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {(['All', 'Open', 'In Progress', 'Resolved'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setDemoStatusFilter(status);
                    setDemoPage(1);
                  }}
                  className={`no-glass rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    demoStatusFilter === status
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('superadmin-tickets')}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-sky-600 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open in Tickets
            </button>
          </div>
        </div>

        {filteredDemoRequests.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            {demoRequests.length === 0
              ? 'No demo requests booked yet. Submissions from the landing page Book a Demo form will appear here.'
              : `No ${demoStatusFilter.toLowerCase()} demo requests found.`}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-center border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800">
                    <th className="py-2.5 px-3 text-center">Ref #</th>
                    <th className="py-2.5 px-3 text-center">School / Institution</th>
                    <th className="py-2.5 px-3 text-center">Requester</th>
                    <th className="py-2.5 px-3 text-center">Contact</th>
                    <th className="py-2.5 px-3 text-center">Preferred Slot</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedDemoRequests.map((demo) => {
                    const status = demo.status || 'Open';
                    const statusBadge =
                      status === 'Resolved' || status === 'Closed'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : status === 'In Progress'
                          ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
                    const isLongNotes = Boolean(demo.notes && demo.notes.length > 30);
                    const displayNotes = demo.notes
                      ? isLongNotes
                        ? `${demo.notes.slice(0, 30)}...`
                        : demo.notes
                      : '';

                    return (
                      <tr
                        key={demo.id}
                        className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                          {demo.referenceNo}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <p className="font-bold text-slate-900 dark:text-white">{demo.schoolName}</p>
                          {displayNotes && (
                            isLongNotes ? (
                              <button
                                type="button"
                                onClick={() => setSelectedDemo(demo)}
                                title="Click to view full details"
                                className="mx-auto block text-[10.5px] text-slate-400 hover:text-sky-600 underline decoration-dotted cursor-pointer"
                              >
                                {displayNotes}
                              </button>
                            ) : (
                              <p className="text-[10.5px] text-slate-400">{displayNotes}</p>
                            )
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <p className="font-semibold text-slate-800 dark:text-slate-200">{demo.fullName}</p>
                          <p className="text-[10.5px] text-slate-400">{demo.userRole}</p>
                        </td>
                        <td className="py-2.5 px-3 text-center text-[11px] text-slate-600 dark:text-slate-300">
                          <div className="flex items-center justify-center gap-1">
                            <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                            <span className="truncate max-w-[160px]">{demo.email}</span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-center gap-1 text-slate-500">
                            <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                            <span>{demo.phone}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {demo.preferredDate || 'Flexible Date'}
                          </div>
                          <div className="mt-0.5 flex items-center justify-center gap-1 text-[10.5px] text-slate-400">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>{demo.preferredTimeSlot || 'Morning (9 AM - 12 PM)'}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusBadge}`}>
                              {status}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedDemo(demo)}
                              title="View Demo Details"
                              aria-label={`View details for ${demo.referenceNo}`}
                              className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-sky-600 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {status !== 'Resolved' && status !== 'Closed' && (
                              <button
                                type="button"
                                onClick={() => handleUpdateDemoStatus(demo, 'Resolved')}
                                title="Mark as Resolved"
                                aria-label={`Mark ${demo.referenceNo} as resolved`}
                                className="inline-flex items-center justify-center rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="text-xs text-slate-400">Rows per page:</span>
                <select
                  value={demoRowsPerPage}
                  onChange={(e) => {
                    setDemoRowsPerPage(Number(e.target.value));
                    setDemoPage(1);
                  }}
                  className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg outline-none dark:text-white font-medium cursor-pointer"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>
              <div className="flex-1 min-w-[260px]">
                <Pagination
                  currentPage={demoPage}
                  totalItems={filteredDemoRequests.length}
                  itemsPerPage={demoRowsPerPage}
                  onPageChange={setDemoPage}
                  label="entries"
                  showBorder={false}
                  className="pt-0 pb-0"
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Demo Request Details Modal */}
      {selectedDemo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-in fade-in"
          onClick={() => setSelectedDemo(null)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                  {selectedDemo.referenceNo}
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedDemo.schoolName}
                </h3>
                <p className="text-xs text-slate-500">
                  Requested by {selectedDemo.fullName} ({selectedDemo.userRole})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDemo(null)}
                aria-label="Close demo details"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <p><strong>Email:</strong> {selectedDemo.email}</p>
              <p><strong>Phone:</strong> {selectedDemo.phone}</p>
              <p>
                <strong>Preferred Slot:</strong>{' '}
                {selectedDemo.preferredDate || 'Flexible Date'} ({selectedDemo.preferredTimeSlot || 'Morning (9 AM - 12 PM)'})
              </p>
              <p><strong>Status:</strong> {selectedDemo.status || 'Open'}</p>
              <p><strong>Submitted On:</strong> {selectedDemo.createdAt ? new Date(selectedDemo.createdAt).toLocaleString() : '-'}</p>
              <p><strong>Notes / Requirements:</strong> {selectedDemo.notes || 'None provided'}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <a
                href={`mailto:${selectedDemo.email}?subject=${encodeURIComponent(`Your Pirnav SMS Live Demo (${selectedDemo.referenceNo})`)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-sky-600 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Email Requester</span>
              </a>
              <div className="flex items-center gap-2">
                {selectedDemo.status === 'Open' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateDemoStatus(selectedDemo, 'In Progress')}
                    className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 cursor-pointer dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                  >
                    Mark In Progress
                  </button>
                )}
                {selectedDemo.status !== 'Resolved' && selectedDemo.status !== 'Closed' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateDemoStatus(selectedDemo, 'Resolved')}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
