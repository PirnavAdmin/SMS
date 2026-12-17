import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  CalendarCheck,
  CheckSquare,
  Save,
  BarChart3,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
} from "lucide-react";
import {
  SportDisciplineDto,
  SportsAttendanceDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsRegistrationDto,
  SportsTimetableDto,
  fetchSportsAttendanceApi,
  fetchSportsAttendanceSummaryApi,
  fetchSportsEventsApi,
  fetchSportsRegistrationsApi,
  fetchSportsTimetableApi,
  getLocalTodayIso,
  saveBulkSportsAttendanceApi,
} from "../../../api/sports";
import { useToast } from "../../../context/ToastContext";
import { DateInput } from "../../common/DateInput";
import { LoadingSpinner } from "../../common/LoadingSpinner";
import { Badge } from "../../common/Badge";
import { formatToDDMMYYYY } from "../../../utils/dateValidation";
import { SPORTS_UI } from "./sportsStyles";

interface SportsAttendanceTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canMark: boolean;
  onChanged?: () => void;
}

type AttStatus = "Present" | "Absent" | "Late" | "Excused";

interface RosterRow {
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  selected: boolean;
  attendanceStatus: AttStatus | "";
  remarks: string;
}

interface AttendanceSummaryPayload {
  monthly: Array<{
    month: string;
    present: number;
    total: number;
    percentage: number;
  }>;
  byCoach: Array<{
    coachName: string;
    present: number;
    total: number;
    percentage: number;
  }>;
  byStudent: Array<{
    studentId: number;
    admissionNumber: string;
    studentName: string;
    className: string;
    total: number;
    present: number;
    percentage: number;
  }>;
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
  const [subTab, setSubTab] = useState<"mark" | "summary" | "history">("mark");

  const [selAy, setSelAy] = useState(
    academicYear || lookups.academicYears[0] || "",
  );
  const [selDate, setSelDate] = useState(getLocalTodayIso());
  const [selSportId, setSelSportId] = useState("");
  const [sessionType, setSessionType] = useState("");
  const [selTimetableId, setSelTimetableId] = useState("");
  const [selEventId, setSelEventId] = useState("");
  const [selCoachId, setSelCoachId] = useState("");
  const [selClass, setSelClass] = useState("All");
  const [selSection, setSelSection] = useState("All");

  const [timetables, setTimetables] = useState<SportsTimetableDto[]>([]);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [saving, setSaving] = useState(false);

  const [historyRecords, setHistoryRecords] = useState<SportsAttendanceDto[]>(
    [],
  );
  const [summaryData, setSummaryData] =
    useState<AttendanceSummaryPayload | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  useEffect(() => {
    if (academicYear) {
      setSelAy(academicYear);
    } else if (!selAy && lookups.academicYears.length > 0) {
      setSelAy(lookups.academicYears[0]);
    }
  }, [academicYear, lookups.academicYears, selAy]);

  useEffect(() => {
    const loadDropdowns = async () => {
      try {
        const [ttRes, evRes] = await Promise.all([
          fetchSportsTimetableApi({ academicYear: selAy, branch, includeAcademic: false }),
          fetchSportsEventsApi({
            academicYear: selAy,
            branch,
            page: 1,
            pageSize: 100,
          }),
        ]);
        setTimetables(Array.isArray(ttRes?.data) ? ttRes.data : []);
        setEvents(Array.isArray(evRes?.data) ? evRes.data : []);
      } catch {
        // Optional session selectors stay empty on failure
      }
    };
    loadDropdowns();
  }, [selAy, branch]);

  const loadRoster = useCallback(async () => {
    if (!selSportId || !selDate) {
      setRoster([]);
      setHistoryRecords([]);
      return;
    }
    setLoadingRoster(true);
    try {
      const [regRes, existingRes] = await Promise.all([
        fetchSportsRegistrationsApi({
          academicYear: selAy,
          sportId: Number(selSportId),
          status: "Approved",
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
          sessionType,
          timetableId: selTimetableId ? Number(selTimetableId) : undefined,
          eventId: selEventId ? Number(selEventId) : undefined,
          className: selClass,
          section: selSection,
          branch,
          page: 1,
          pageSize: 300,
        }),
      ]);

      // STRICT: Only load students with Approved sports registrations (NO fallback to all students)
      const regs: SportsRegistrationDto[] = Array.isArray(regRes?.data)
        ? regRes.data
        : [];
      const existing: SportsAttendanceDto[] = Array.isArray(existingRes?.data)
        ? existingRes.data
        : [];
      const existingMap = new Map<number, SportsAttendanceDto>();
      existing.forEach((a) => existingMap.set(a.studentId, a));

      const rows: RosterRow[] = regs.map((st) => {
        const saved = existingMap.get(st.studentId);
        return {
          studentId: st.studentId,
          admissionNumber: st.admissionNumber,
          studentName: st.studentName,
          className: st.className,
          sectionName: st.sectionName,
          selected: false,
          attendanceStatus: saved ? (saved.attendanceStatus as AttStatus) : "",
          remarks: saved?.remarks || "",
        };
      });

      setRoster(rows);
      setHistoryRecords(existing);
    } catch (err: any) {
      addToast(
        err?.message || "Failed to load approved sports roster.",
        "error",
      );
    } finally {
      setLoadingRoster(false);
    }
  }, [
    selAy,
    selDate,
    selSportId,
    sessionType,
    selTimetableId,
    selEventId,
    selClass,
    selSection,
    branch,
    addToast,
  ]);

  useEffect(() => {
    if (subTab === "mark" || subTab === "history") {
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
      addToast(err?.message || "Failed to load attendance summary.", "error");
    } finally {
      setLoadingSummary(false);
    }
  }, [selAy, selSportId, branch, addToast]);

  useEffect(() => {
    if (subTab === "summary") {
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
    const hasSelected = roster.some((r) => r.selected);
    if (!hasSelected) {
      addToast("Select at least one student row first.", "warning");
      return;
    }
    setRoster((prev) =>
      prev.map((r) => (r.selected ? { ...r, attendanceStatus: status } : r)),
    );
  };

  const handleSaveBulk = async () => {
    if (saving) return;
    if (!selSportId) {
      addToast("Please select a sport.", "warning");
      return;
    }
    if (!sessionType) {
      addToast("Please select a session type.", "warning");
      return;
    }
    if (sessionType === "Competition" && !selEventId && events.length > 0) {
      addToast(
        "Please link the competition event for Competition attendance.",
        "warning",
      );
      return;
    }
    const entries = roster.filter((r) => r.selected);
    if (entries.length === 0) {
      addToast("Select at least one student to mark attendance.", "warning");
      return;
    }
    const unmarked = entries.filter((e) => !e.attendanceStatus);
    if (unmarked.length > 0) {
      addToast(
        `Please explicitly mark Present, Absent, Late, or Excused for all ${unmarked.length} selected student(s).`,
        "warning",
      );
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
        className: selClass !== "All" ? selClass : null,
        sectionName: selSection !== "All" ? selSection : null,
        branchName: branch && branch !== "All Branches" ? branch : undefined,
        entries: entries.map((e) => ({
          studentId: e.studentId,
          attendanceStatus: e.attendanceStatus,
          remarks: e.remarks || null,
        })),
      });
      addToast(
        `Saved sports attendance for ${entries.length} student(s).`,
        "success",
      );
      await loadRoster();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || "Failed to save sports attendance.", "error");
    } finally {
      setSaving(false);
    }
  };

  const sectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === selClass);
    const secs = cls
      ? lookups.sections.filter((s) => s.classId === cls.classId)
      : lookups.sections;
    return Array.from(new Set(secs.map((s) => s.sectionName)));
  }, [lookups.classes, lookups.sections, selClass]);

  const counts = useMemo(() => {
    const c = { Present: 0, Absent: 0, Late: 0, Excused: 0, Unmarked: 0 };
    roster.forEach((r) => {
      if (!r.attendanceStatus) c.Unmarked += 1;
      else c[r.attendanceStatus] = (c[r.attendanceStatus] || 0) + 1;
    });
    return c;
  }, [roster]);

  return (
    <div className="space-y-4">
      <div
        className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}
      >
        <div>
          <h3 className={SPORTS_UI.sectionTitle}>
            <CalendarCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />{" "}
            Dedicated Sports Attendance
          </h3>
        </div>

        <div className={SPORTS_UI.subTabBar}>
          {[
            { id: "mark", label: "Mark Bulk Attendance" },
            { id: "history", label: "Session Register" },
            { id: "summary", label: "Summaries" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={SPORTS_UI.subTabBtn(subTab === t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters Bar */}
      <div
        className={`${SPORTS_UI.panel} grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3`}
      >
        <div>
          <label className={SPORTS_UI.filterLabel}>Academic Year</label>
          <select
            value={selAy}
            onChange={(e) => setSelAy(e.target.value)}
            className={SPORTS_UI.select}
          >
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>Date</label>
          <DateInput
            value={selDate}
            onChange={(e) => setSelDate(e.target.value)}
            className={`${SPORTS_UI.input} font-mono`}
          />
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>Sport</label>
          <select
            value={selSportId}
            onChange={(e) => {
              setSelSportId(e.target.value);
              setSelTimetableId("");
              setSelEventId("");
            }}
            className={SPORTS_UI.select}
          >
            <option value="">Select Sport</option>
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>
                {d.sportName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>Session Type</label>
          <select
            value={sessionType}
            onChange={(e) => {
              const nextType = e.target.value;
              setSessionType(nextType);
              if (nextType === "Competition") {
                setSelTimetableId("");
              } else {
                setSelEventId("");
              }
            }}
            className={SPORTS_UI.select}
          >
            <option value="">Select Session Type</option>
            <option value="Practice">Practice</option>
            <option value="Training">Training</option>
            <option value="Competition">Competition</option>
          </select>
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>
            {sessionType === "Competition" ? "Linked Event" : "Timetable Slot"}
          </label>
          {sessionType === "Competition" ? (
            <select
              value={selEventId}
              onChange={(e) => setSelEventId(e.target.value)}
              className={SPORTS_UI.select}
            >
              <option value="">Select Event</option>
              {events
                .filter(
                  (ev) => !selSportId || String(ev.sportId) === selSportId,
                )
                .map((ev) => (
                  <option key={ev.eventId} value={ev.eventId}>
                    {ev.eventName}
                  </option>
                ))}
            </select>
          ) : (
            <select
              value={selTimetableId}
              onChange={(e) => setSelTimetableId(e.target.value)}
              className={SPORTS_UI.select}
            >
              <option value="">Select Slot</option>
              {timetables
                .filter((t) => !selSportId || String(t.sportId) === selSportId)
                .map((t) => (
                  <option key={t.timetableId} value={t.timetableId}>
                    {t.dayOfWeek} {t.startTime} ({t.groundVenue})
                  </option>
                ))}
            </select>
          )}
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>Coach</label>
          <select
            value={selCoachId}
            onChange={(e) => setSelCoachId(e.target.value)}
            className={SPORTS_UI.select}
          >
            <option value="">Select Coach</option>
            {coaches.map((c) => (
              <option key={c.coachId} value={c.coachId}>
                {c.coachName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>Class</label>
          <select
            value={selClass}
            onChange={(e) => {
              setSelClass(e.target.value);
              setSelSection("All");
            }}
            className={SPORTS_UI.select}
          >
            <option value="All">Select Class</option>
            {lookups.classes.map((c) => (
              <option key={c.classId} value={c.className}>
                {c.className}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={SPORTS_UI.filterLabel}>Section</label>
          <select
            value={selSection}
            onChange={(e) => setSelSection(e.target.value)}
            className={SPORTS_UI.select}
          >
            <option value="All">Select Section</option>
            {sectionOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {subTab === "mark" && (
        <div className={SPORTS_UI.tableWrapper}>
          <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge size="sm" variant="success">
                Present: {counts.Present}
              </Badge>
              <Badge size="sm" variant="danger">
                Absent: {counts.Absent}
              </Badge>
              <Badge size="sm" variant="warning">
                Late: {counts.Late}
              </Badge>
              <Badge size="sm" variant="info">
                Excused: {counts.Excused}
              </Badge>
              {counts.Unmarked > 0 && (
                <Badge size="sm" variant="neutral">
                  Unmarked: {counts.Unmarked}
                </Badge>
              )}
            </div>

            {canMark && roster.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className={`${SPORTS_UI.btnSecondary} px-3 py-1.5`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />{" "}
                  {allSelected ? "Clear Selection" : "Select All"}
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus("Present")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 rounded-xl cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Present
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus("Absent")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 hover:bg-rose-100 rounded-xl cursor-pointer transition-colors"
                >
                  <XCircle className="w-3.5 h-3.5" /> Absent
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus("Late")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 hover:bg-amber-100 rounded-xl cursor-pointer transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" /> Late
                </button>
                <button
                  type="button"
                  onClick={() => applyBulkStatus("Excused")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 hover:bg-sky-100 rounded-xl cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> Excused
                </button>
                <button
                  type="button"
                  onClick={handleSaveBulk}
                  disabled={saving}
                  className={`${SPORTS_UI.btnPrimary} py-1.5`}
                >
                  <Save className="w-3.5 h-3.5" />{" "}
                  {saving ? "Saving..." : "Save Selected"}
                </button>
              </div>
            )}
          </div>

          {loadingRoster ? (
            <LoadingSpinner text="Loading approved sports registrants..." />
          ) : !selSportId ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 font-medium">
              Select a <strong className="text-slate-800 dark:text-white">Sport</strong> above to load approved registered students for attendance.
            </div>
          ) : roster.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 font-medium">
              No students have an{" "}
              <strong className="text-slate-800 dark:text-white">
                Approved
              </strong>{" "}
              sports registration for this sport and filter. Approve student
              registrations first before marking sports attendance.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={SPORTS_UI.table}>
                <thead>
                  <tr className={SPORTS_UI.theadTr}>
                    <th className={`${SPORTS_UI.th} w-10`}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        className="rounded cursor-pointer"
                      />
                    </th>
                    <th className={SPORTS_UI.th}>Admission No</th>
                    <th className={SPORTS_UI.th}>Student Name</th>
                    <th className={SPORTS_UI.th}>Class & Section</th>
                    <th className={SPORTS_UI.th}>
                      Attendance Status <span className="text-rose-500">*</span>
                    </th>
                    <th className={SPORTS_UI.th}>Remarks</th>
                  </tr>
                </thead>
                <tbody className={SPORTS_UI.tbody}>
                  {roster.map((row, idx) => (
                    <tr key={row.studentId} className={SPORTS_UI.tr}>
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) => {
                            const next = [...roster];
                            next[idx] = {
                              ...next[idx],
                              selected: e.target.checked,
                            };
                            setRoster(next);
                          }}
                          className="rounded cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold">
                        {row.admissionNumber}
                      </td>
                      <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">
                        {row.studentName}
                      </td>
                      <td className="py-2.5 px-4">
                        {row.className} {row.sectionName}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="inline-flex gap-1">
                          {(
                            [
                              "Present",
                              "Absent",
                              "Late",
                              "Excused",
                            ] as AttStatus[]
                          ).map((st) => {
                            const active = row.attendanceStatus === st;
                            const activeCls =
                              st === "Present"
                                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                : st === "Absent"
                                  ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                                  : st === "Late"
                                    ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                                    : "bg-sky-600 text-white border-sky-600 shadow-xs";
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={!canMark}
                                onClick={() => {
                                  const next = [...roster];
                                  next[idx] = {
                                    ...next[idx],
                                    selected: true,
                                    attendanceStatus: st,
                                  };
                                  setRoster(next);
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                                  active
                                    ? activeCls
                                    : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                                } disabled:opacity-60`}
                              >
                                {st}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          disabled={!canMark}
                          value={row.remarks}
                          placeholder="Optional note..."
                          onChange={(e) => {
                            const next = [...roster];
                            next[idx] = {
                              ...next[idx],
                              remarks: e.target.value,
                            };
                            setRoster(next);
                          }}
                          className="w-full min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-sky-500"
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

      {subTab === "history" && (
        <div className={SPORTS_UI.tableWrapper}>
          {historyRecords.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400 font-medium">
              {!selSportId
                ? "Select a Sport above to view saved attendance records."
                : `No saved attendance records for ${formatToDDMMYYYY(selDate)}${sessionType ? ` (${sessionType})` : ""}.`}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={SPORTS_UI.table}>
                <thead>
                  <tr className={SPORTS_UI.theadTr}>
                    <th className={SPORTS_UI.th}>Att. ID</th>
                    <th className={SPORTS_UI.th}>Date</th>
                    <th className={SPORTS_UI.th}>Sport / Session</th>
                    <th className={SPORTS_UI.th}>Student</th>
                    <th className={SPORTS_UI.th}>Class</th>
                    <th className={SPORTS_UI.th}>Coach</th>
                    <th className={SPORTS_UI.th}>Status</th>
                    <th className={SPORTS_UI.th}>Marked By</th>
                  </tr>
                </thead>
                <tbody className={SPORTS_UI.tbody}>
                  {historyRecords.map((rec) => (
                    <tr key={rec.attendanceId} className={SPORTS_UI.tr}>
                      <td className={`${SPORTS_UI.td} font-mono font-semibold`}>
                        {rec.attendanceCode}
                      </td>
                      <td className={SPORTS_UI.td}>
                        {formatToDDMMYYYY(rec.attendanceDate)}
                      </td>
                      <td className={SPORTS_UI.td}>
                        {rec.sportName} ({rec.sessionType})
                      </td>
                      <td
                        className={`${SPORTS_UI.td} font-bold text-slate-900 dark:text-white`}
                      >
                        {rec.studentName} ({rec.admissionNumber})
                      </td>
                      <td className={SPORTS_UI.td}>
                        {rec.className || "—"} {rec.sectionName || ""}
                      </td>
                      <td className={SPORTS_UI.td}>{rec.coachName || "—"}</td>
                      <td className={SPORTS_UI.td}>
                        <Badge
                          size="sm"
                          variant={
                            rec.attendanceStatus === "Present"
                              ? "success"
                              : rec.attendanceStatus === "Absent"
                                ? "danger"
                                : "warning"
                          }
                          showDot
                        >
                          {rec.attendanceStatus}
                        </Badge>
                      </td>
                      <td
                        className={`${SPORTS_UI.td} text-slate-500 dark:text-slate-400`}
                      >
                        {rec.markedBy || "System"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === "summary" && (
        <div className="space-y-4">
          {loadingSummary ? (
            <LoadingSpinner text="Loading Attendance Summaries..." />
          ) : !summaryData ? (
            <div
              className={`${SPORTS_UI.card} p-8 text-center text-xs text-slate-400 font-medium`}
            >
              No attendance analytics data available yet.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={`${SPORTS_UI.card} p-4 sm:p-5`}>
                  <h4
                    className={`${SPORTS_UI.groupLabel} mb-3 flex items-center gap-1.5`}
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />{" "}
                    Monthly Attendance Summary
                  </h4>
                  {(summaryData.monthly || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center font-medium">
                      No monthly attendance logged.
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {summaryData.monthly.map((m) => (
                        <div
                          key={m.month}
                          className={`${SPORTS_UI.subPanel} flex items-center justify-between`}
                        >
                          <span className="font-bold text-slate-900 dark:text-white">
                            {m.month}
                          </span>
                          <span className="font-medium text-slate-600 dark:text-slate-300">
                            Present {m.present} / {m.total}
                          </span>
                          <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                            {m.percentage}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className={`${SPORTS_UI.card} p-4 sm:p-5`}>
                  <h4
                    className={`${SPORTS_UI.groupLabel} mb-3 flex items-center gap-1.5`}
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />{" "}
                    Coach-Wise Attendance Summary
                  </h4>
                  {(summaryData.byCoach || []).length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center font-medium">
                      No coach-tagged sessions yet.
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {summaryData.byCoach.map((c) => (
                        <div
                          key={c.coachName}
                          className={`${SPORTS_UI.subPanel} flex items-center justify-between`}
                        >
                          <span className="font-bold text-slate-900 dark:text-white">
                            {c.coachName}
                          </span>
                          <span className="font-medium text-slate-600 dark:text-slate-300">
                            {c.present} / {c.total} attended
                          </span>
                          <span className="font-extrabold text-sky-600 dark:text-sky-400">
                            {c.percentage}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className={`${SPORTS_UI.card} p-4 sm:p-5`}>
                <h4 className={`${SPORTS_UI.groupLabel} mb-3`}>
                  Student-Wise Attendance Summary
                </h4>
                {(summaryData.byStudent || []).length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center font-medium">
                    No student attendance records.
                  </p>
                ) : (
                  <div className={SPORTS_UI.tableWrapper}>
                    <div className="overflow-x-auto">
                      <table className={SPORTS_UI.table}>
                        <thead>
                          <tr className={SPORTS_UI.theadTr}>
                            <th className={SPORTS_UI.th}>Adm No</th>
                            <th className={SPORTS_UI.th}>Student Name</th>
                            <th className={SPORTS_UI.th}>Class</th>
                            <th className={SPORTS_UI.th}>Sessions</th>
                            <th className={SPORTS_UI.th}>Present</th>
                            <th className={SPORTS_UI.th}>Attendance %</th>
                          </tr>
                        </thead>
                        <tbody className={SPORTS_UI.tbody}>
                          {summaryData.byStudent.map((s) => (
                            <tr key={s.studentId} className={SPORTS_UI.tr}>
                              <td className="py-2.5 px-4 font-mono font-semibold">
                                {s.admissionNumber}
                              </td>
                              <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">
                                {s.studentName}
                              </td>
                              <td className="py-2.5 px-4">{s.className}</td>
                              <td className="py-2.5 px-4">{s.total}</td>
                              <td className="py-2.5 px-4 text-emerald-700 dark:text-emerald-400 font-bold">
                                {s.present}
                              </td>
                              <td className="py-2.5 px-4 font-extrabold text-slate-900 dark:text-white">
                                {s.percentage}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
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
