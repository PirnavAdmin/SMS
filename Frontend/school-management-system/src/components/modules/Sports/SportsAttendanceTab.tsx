import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CalendarCheck, CheckSquare, Save, BarChart3, CheckCircle2, XCircle, Clock
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsAttendanceDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsTimetableDto,
  fetchSportsAttendanceApi,
  fetchSportsAttendanceSummaryApi,
  fetchSportsEventsApi,
  fetchSportsRegistrationsApi,
  fetchSportsTimetableApi,
  saveBulkSportsAttendanceApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { DateInput } from '../../common/DateInput';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';

interface SportsAttendanceTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canMark: boolean;
  onChanged?: () => void;
}

type AttStatus = 'Present' | 'Absent' | 'Late' | 'Excused';

interface RosterRow {
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  selected: boolean;
  attendanceStatus: AttStatus;
  remarks: string;
}

export const SportsAttendanceTab: React.FC<SportsAttendanceTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
  canMark,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [subTab, setSubTab] = useState<'mark' | 'summary' | 'history'>('mark');

  const [selAy, setSelAy] = useState(academicYear || lookups.academicYears[0] || '2026-27');
  const [selDate, setSelDate] = useState(new Date().toISOString().split('T')[0]);
  const [selSportId, setSelSportId] = useState(disciplines[0] ? String(disciplines[0].sportId) : '');
  const [sessionType, setSessionType] = useState('Practice');
  const [selTimetableId, setSelTimetableId] = useState('');
  const [selEventId, setSelEventId] = useState('');
  const [selCoachId, setSelCoachId] = useState('');
  const [selClass, setSelClass] = useState('All');
  const [selSection, setSelSection] = useState('All');

  const [timetables, setTimetables] = useState<SportsTimetableDto[]>([]);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [saving, setSaving] = useState(false);

  // History & Summary state
  const [historyRecords, setHistoryRecords] = useState<SportsAttendanceDto[]>([]);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  useEffect(() => {
    if (!selSportId && disciplines.length > 0) {
      setSelSportId(String(disciplines[0].sportId));
    }
  }, [disciplines, selSportId]);

  useEffect(() => {
    const loadDropdowns = async () => {
      try {
        const [ttRes, evRes] = await Promise.all([
          fetchSportsTimetableApi({ academicYear: selAy, branch }),
          fetchSportsEventsApi({ academicYear: selAy, branch, page: 1, pageSize: 100 }),
        ]);
        setTimetables(Array.isArray(ttRes?.data) ? ttRes.data : []);
        setEvents(Array.isArray(evRes?.data) ? evRes.data : []);
      } catch {
        // Ignore dropdown preload errors; roster will still load
      }
    };
    loadDropdowns();
  }, [selAy, branch]);

  const loadRoster = useCallback(async () => {
    if (!selSportId || !selDate) return;
    setLoadingRoster(true);
    try {
      const [regRes, existingRes] = await Promise.all([
        fetchSportsRegistrationsApi({
          academicYear: selAy,
          sportId: Number(selSportId),
          status: 'Approved',
          className: selClass,
          section: selSection,
          branch,
          page: 1,
          pageSize: 300,
        }),
        fetchSportsAttendanceApi({
          academicYear: selAy,
          sportId: Number(selSportId),
          date: selDate,
          className: selClass,
          section: selSection,
          branch,
          page: 1,
          pageSize: 300,
        }),
      ]);

      const regs: any[] = Array.isArray(regRes?.data) ? regRes.data : [];
      const existing: SportsAttendanceDto[] = Array.isArray(existingRes?.data) ? existingRes.data : [];
      const existingMap = new Map<number, SportsAttendanceDto>();
      existing.forEach((a) => existingMap.set(a.studentId, a));

      // Combine approved sports registrants + fallback filtered students if no registrations match class filter
      const sourceStudents =
        regs.length > 0
          ? regs.map((r) => ({
              studentId: r.studentId,
              admissionNumber: r.admissionNumber,
              studentName: r.studentName,
              className: r.className,
              sectionName: r.sectionName,
            }))
          : lookups.students.filter(
              (s) =>
                (selClass === 'All' || s.className === selClass) &&
                (selSection === 'All' || s.sectionName === selSection),
            );

      const rows: RosterRow[] = sourceStudents.map((st) => {
        const saved = existingMap.get(st.studentId);
        return {
          studentId: st.studentId,
          admissionNumber: st.admissionNumber,
          studentName: st.studentName,
          className: st.className,
          sectionName: st.sectionName,
          selected: true,
          attendanceStatus: (saved?.attendanceStatus as AttStatus) || 'Present',
          remarks: saved?.remarks || '',
        };
      });

      setRoster(rows);
      setHistoryRecords(existing);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load student roster.', 'error');
    } finally {
      setLoadingRoster(false);
    }
  }, [selAy, selDate, selSportId, selClass, selSection, branch, lookups.students, addToast]);

  useEffect(() => {
    if (subTab === 'mark' || subTab === 'history') {
      loadRoster();
    }
  }, [subTab, loadRoster]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const res = await fetchSportsAttendanceSummaryApi({
        academicYear: selAy,
        sportId: selSportId ? Number(selSportId) : undefined,
        branch,
      });
      setSummaryData(res?.data ?? res);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load attendance summary.', 'error');
    } finally {
      setLoadingSummary(false);
    }
  }, [selAy, selSportId, branch, addToast]);

  useEffect(() => {
    if (subTab === 'summary') {
      loadSummary();
    }
  }, [subTab, loadSummary]);

  const allSelected = useMemo(
    () => roster.length > 0 && roster.every((r) => r.selected),
    [roster],
  );

  const toggleSelectAll = () => {
    const nextVal = !allSelected;
    setRoster((prev) => prev.map((r) => ({ ...r, selected: nextVal })));
  };

  const applyBulkStatus = (status: AttStatus) => {
    setRoster((prev) =>
      prev.map((r) => (r.selected ? { ...r, attendanceStatus: status } : r)),
    );
  };

  const handleSaveBulk = async () => {
    if (!selSportId) {
      addToast('Please select a sport.', 'warning');
      return;
    }
    const entries = roster.filter((r) => r.selected);
    if (entries.length === 0) {
      addToast('Select at least one student to mark attendance.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await saveBulkSportsAttendanceApi({
        academicYear: selAy,
        attendanceDate: selDate,
        sportId: Number(selSportId),
        sessionType,
        timetableId: selTimetableId ? Number(selTimetableId) : null,
        eventId: selEventId ? Number(selEventId) : null,
        coachId: selCoachId ? Number(selCoachId) : null,
        className: selClass !== 'All' ? selClass : null,
        sectionName: selSection !== 'All' ? selSection : null,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
        entries: entries.map((e) => ({
          studentId: e.studentId,
          attendanceStatus: e.attendanceStatus,
          remarks: e.remarks || null,
        })),
      });
      addToast(`Saved sports attendance for ${entries.length} students.`, 'success');
      await loadRoster();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to save sports attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const sectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === selClass);
    const secs = cls ? lookups.sections.filter((s) => s.classId === cls.classId) : lookups.sections;
    return Array.from(new Set(secs.map((s) => s.sectionName)));
  }, [lookups.classes, lookups.sections, selClass]);

  const counts = useMemo(() => {
    const c = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
    roster.forEach((r) => { c[r.attendanceStatus] = (c[r.attendanceStatus] || 0) + 1; });
    return c;
  }, [roster]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-emerald-600" /> Dedicated Sports Attendance
          </h3>
          <p className="text-[11px] text-slate-500">Tracked separately from academic attendance for practice sessions, coaching, and tournaments.</p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {[
            { id: 'mark', label: 'Mark Bulk Attendance' },
            { id: 'history', label: 'Attendance Register' },
            { id: 'summary', label: 'Daily / Monthly / Coach Summary' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                subTab === t.id ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Academic Year</label>
          <select
            value={selAy}
            onChange={(e) => setSelAy(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
          <DateInput value={selDate} onChange={(e) => setSelDate(e.target.value)} />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sport</label>
          <select
            value={selSportId}
            onChange={(e) => setSelSportId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Session Type</label>
          <select
            value={sessionType}
            onChange={(e) => setSessionType(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="Practice">Practice</option>
            <option value="Training">Training</option>
            <option value="Competition">Competition</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Timetable Slot</label>
          <select
            value={selTimetableId}
            onChange={(e) => setSelTimetableId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">Optional Slot</option>
            {timetables
              .filter((t) => !selSportId || String(t.sportId) === selSportId)
              .map((t) => (
                <option key={t.timetableId} value={t.timetableId}>
                  {t.dayOfWeek} {t.startTime} ({t.groundVenue})
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Coach</label>
          <select
            value={selCoachId}
            onChange={(e) => setSelCoachId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Coaches</option>
            {coaches.map((c) => (
              <option key={c.coachId} value={c.coachId}>{c.coachName}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Class</label>
          <select
            value={selClass}
            onChange={(e) => { setSelClass(e.target.value); setSelSection('All'); }}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Classes</option>
            {lookups.classes.map((c) => (
              <option key={c.classId} value={c.className}>{c.className}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Section</label>
          <select
            value={selSection}
            onChange={(e) => setSelSection(e.target.value)}
            className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Sections</option>
            {sectionOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {subTab === 'mark' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">Present: {counts.Present}</span>
              <span className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 font-semibold">Absent: {counts.Absent}</span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold">Late: {counts.Late}</span>
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold">Excused: {counts.Excused}</span>
            </div>

            {canMark && roster.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl"
                >
                  <CheckSquare className="w-3.5 h-3.5" /> {allSelected ? 'Deselect All' : 'Select All'}
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus('Present')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Present
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus('Absent')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-700 hover:bg-red-100 rounded-xl"
                >
                  <XCircle className="w-3.5 h-3.5" /> Mark Absent
                </button>
                <button
                  type="button"
                  onClick={handleSaveBulk}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Attendance'}
                </button>
              </div>
            )}
          </div>

          {loadingRoster ? (
            <LoadingSpinner text="Loading student roster..." />
          ) : roster.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No approved athletes or students found for the selected filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5 w-10">
                      <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="rounded" />
                    </th>
                    <th className="px-4 py-2.5">Admission No</th>
                    <th className="px-4 py-2.5">Student Name</th>
                    <th className="px-4 py-2.5">Class & Section</th>
                    <th className="px-4 py-2.5">Attendance Status</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {roster.map((row, idx) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => {
                            const next = [...roster];
                            next[idx] = { ...next[idx], selected: e.target.checked };
                            setRoster(next);
                          }}
                          className="rounded"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono">{row.admissionNumber}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{row.studentName}</td>
                      <td className="px-4 py-2.5">{row.className} {row.sectionName}</td>
                      <td className="px-4 py-2.5">
                        <div className="inline-flex gap-1">
                          {(['Present', 'Absent', 'Late', 'Excused'] as AttStatus[]).map((st) => {
                            const active = row.attendanceStatus === st;
                            const activeCls =
                              st === 'Present' ? 'bg-emerald-600 text-white border-emerald-600' :
                              st === 'Absent' ? 'bg-red-600 text-white border-red-600' :
                              st === 'Late' ? 'bg-amber-500 text-white border-amber-500' :
                              'bg-blue-600 text-white border-blue-600';
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={!canMark}
                                onClick={() => {
                                  const next = [...roster];
                                  next[idx] = { ...next[idx], attendanceStatus: st };
                                  setRoster(next);
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                                  active ? activeCls : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                } disabled:opacity-60`}
                              >
                                {st}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          disabled={!canMark}
                          value={row.remarks}
                          placeholder="Optional note..."
                          onChange={(e) => {
                            const next = [...roster];
                            next[idx] = { ...next[idx], remarks: e.target.value };
                            setRoster(next);
                          }}
                          className="w-full min-w-[140px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {historyRecords.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No saved attendance records for {formatToDDMMYYYY(selDate)} and the selected sport.
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Att. ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Sport / Session</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Coach</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Marked By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyRecords.map((rec) => (
                  <tr key={rec.attendanceId}>
                    <td className="px-4 py-2.5 font-mono">{rec.attendanceCode}</td>
                    <td className="px-4 py-2.5">{formatToDDMMYYYY(rec.attendanceDate)}</td>
                    <td className="px-4 py-2.5">{rec.sportName} ({rec.sessionType})</td>
                    <td className="px-4 py-2.5 font-semibold">{rec.studentName} ({rec.admissionNumber})</td>
                    <td className="px-4 py-2.5">{rec.className || '—'} {rec.sectionName || ''}</td>
                    <td className="px-4 py-2.5">{rec.coachName || '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        rec.attendanceStatus === 'Present' ? 'bg-emerald-50 text-emerald-700' :
                        rec.attendanceStatus === 'Absent' ? 'bg-red-50 text-red-700' :
                        'bg-amber-50 text-amber-700'
                      }`}>{rec.attendanceStatus}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{rec.markedBy || 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subTab === 'summary' && (
        <div className="space-y-4">
          {loadingSummary ? (
            <LoadingSpinner text="Loading Attendance Summaries..." />
          ) : !summaryData ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-400">
              No attendance analytics data available yet.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" /> Monthly Attendance Summary
                  </h4>
                  {(summaryData.monthly || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No monthly attendance logged.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {summaryData.monthly.map((m: any) => (
                        <div key={m.month} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between">
                          <span className="font-semibold">{m.month}</span>
                          <span>Present {m.present} / {m.total}</span>
                          <span className="font-bold text-emerald-600">{m.percentage}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-blue-600" /> Coach-Wise Attendance Summary
                  </h4>
                  {(summaryData.byCoach || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No coach-tagged sessions yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {summaryData.byCoach.map((c: any) => (
                        <div key={c.coachName} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between">
                          <span className="font-semibold">{c.coachName}</span>
                          <span>{c.present} / {c.total} attended</span>
                          <span className="font-bold text-blue-600">{c.percentage}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Student-Wise Attendance Summary
                </h4>
                {(summaryData.byStudent || []).length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No student attendance records.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                        <tr>
                          <th className="px-3 py-2">Adm No</th>
                          <th className="px-3 py-2">Student Name</th>
                          <th className="px-3 py-2">Class</th>
                          <th className="px-3 py-2">Sessions</th>
                          <th className="px-3 py-2">Present</th>
                          <th className="px-3 py-2">Attendance %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {summaryData.byStudent.map((s: any) => (
                          <tr key={s.studentId}>
                            <td className="px-3 py-2 font-mono">{s.admissionNumber}</td>
                            <td className="px-3 py-2 font-semibold">{s.studentName}</td>
                            <td className="px-3 py-2">{s.className}</td>
                            <td className="px-3 py-2">{s.total}</td>
                            <td className="px-3 py-2 text-emerald-700 font-semibold">{s.present}</td>
                            <td className="px-3 py-2 font-bold">{s.percentage}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
