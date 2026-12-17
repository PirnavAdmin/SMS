import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock, Plus, Edit2, Trash2, CalendarDays, List, MapPin, UserCheck, X, CalendarRange
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsTimetableDto,
  createSportsTimetableApi,
  deleteSportsTimetableApi,
  fetchSportsEventsApi,
  fetchSportsTimetableApi,
  updateSportsTimetableApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { TimeInput, timeToMinutes } from '../../common/TimeInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { SPORTS_UI } from './sportsStyles';

interface SportsTimetableTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canManage: boolean;
  onChanged?: () => void;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const SESSION_TYPES = ['Sports Day', 'Tournament', 'Practice', 'Training', 'Competition'] as const;

const getDayNameFromIso = (isoDate: string): string => {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return dayNames[dt.getDay()] || '';
};

const formatDateRangeLabel = (from?: string, to?: string): string => {
  if (!from && !to) return '';
  const fromIso = from ? String(from).split('T')[0] : '';
  const toIso = to ? String(to).split('T')[0] : '';
  if (fromIso && toIso && fromIso !== toIso) {
    return `${formatToDDMMYYYY(fromIso)} – ${formatToDDMMYYYY(toIso)}`;
  }
  return formatToDDMMYYYY(fromIso || toIso);
};

export const SportsTimetableTab: React.FC<SportsTimetableTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
  canManage,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsTimetableDto[]>([]);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');

  const [sportFilter, setSportFilter] = useState('');
  const [coachFilter, setCoachFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [sessionTypeFilter, setSessionTypeFilter] = useState('All');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SportsTimetableDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportsTimetableDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYear: '',
    sportId: '',
    classId: '',
    className: '',
    sectionName: '',
    coachId: '',
    dayOfWeek: '',
    startTime: '',
    endTime: '',
    groundVenue: '',
    sessionType: '' as '' | 'Sports Day' | 'Tournament' | 'Practice' | 'Training' | 'Competition',
    sessionTitle: '',
    isTemporary: true,
    effectiveFrom: '',
    effectiveTo: '',
    eventId: '',
    maxStudents: '',
    remarks: '',
    status: '' as '' | 'Active' | 'Inactive',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsTimetableApi({
        academicYear: academicYear || '',
        sportId: sportFilter ? Number(sportFilter) : undefined,
        coachId: coachFilter ? Number(coachFilter) : undefined,
        className: classFilter,
        sectionName: sectionFilter,
        sessionType: sessionTypeFilter,
        branch,
        includeAcademic: false,
      });
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sports timetable.', 'error');
    } finally {
      setLoading(false);
    }
  }, [academicYear, sportFilter, coachFilter, classFilter, sectionFilter, sessionTypeFilter, branch, addToast]);

  const loadEvents = useCallback(async () => {
    try {
      const res = await fetchSportsEventsApi({ branch, page: 1, pageSize: 200 });
      setEvents(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setEvents([]);
    }
  }, [branch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const sportOptions = useMemo(
    () => disciplines.map((d) => ({ value: String(d.sportId), label: d.sportName })),
    [disciplines],
  );

  const coachOptions = useMemo(
    () => coaches.map((c) => ({ value: String(c.coachId), label: `${c.coachName} (${c.designation})` })),
    [coaches],
  );

  const filterSectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === classFilter);
    const secs = cls ? lookups.sections.filter((s) => s.classId === cls.classId) : lookups.sections;
    return Array.from(new Set(secs.map((s) => s.sectionName)));
  }, [lookups.classes, lookups.sections, classFilter]);

  const sectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === form.className);
    const secs = cls ? lookups.sections.filter((s) => s.classId === cls.classId) : lookups.sections;
    return Array.from(new Set(secs.map((s) => s.sectionName))).map((n) => ({ value: n, label: n }));
  }, [lookups.classes, lookups.sections, form.className]);

  const selectableEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (ev.eventStatus === 'Cancelled') return false;
        if (form.academicYear && ev.academicYear && ev.academicYear !== form.academicYear) return false;
        if (form.sportId && String(ev.sportId) !== form.sportId) return false;
        return true;
      }),
    [events, form.academicYear, form.sportId],
  );

  const openCreate = (presetDay?: string) => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      academicYear: academicYear || lookups.academicYears[0] || '',
      sportId: '',
      classId: '',
      className: '',
      sectionName: '',
      coachId: '',
      dayOfWeek: presetDay || '',
      startTime: '',
      endTime: '',
      groundVenue: '',
      sessionType: '',
      sessionTitle: '',
      isTemporary: true,
      effectiveFrom: '',
      effectiveTo: '',
      eventId: '',
      maxStudents: '',
      remarks: '',
      status: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: SportsTimetableDto) => {
    if (item.isReadOnly || item.source === 'Academic') return;
    setEditingItem(item);
    setFormError(null);
    setForm({
      academicYear: item.academicYear || academicYear || lookups.academicYears[0] || '',
      sportId: String(item.sportId),
      classId: item.classId ? String(item.classId) : '',
      className: item.className || '',
      sectionName: item.sectionName || '',
      coachId: item.coachId ? String(item.coachId) : '',
      dayOfWeek: item.dayOfWeek,
      startTime: item.startTime,
      endTime: item.endTime,
      groundVenue: item.groundVenue,
      sessionType: item.sessionType as any,
      sessionTitle: item.sessionTitle || '',
      isTemporary: item.isTemporary ?? true,
      effectiveFrom: item.effectiveFrom ? String(item.effectiveFrom).split('T')[0] : '',
      effectiveTo: item.effectiveTo ? String(item.effectiveTo).split('T')[0] : '',
      eventId: item.eventId ? String(item.eventId) : '',
      maxStudents: String(item.maxStudents || 30),
      remarks: item.remarks || '',
      status: item.status as any,
    });
    setIsModalOpen(true);
  };

  const handleEventLinkChange = (nextEventId: string) => {
    if (!nextEventId) {
      setForm((prev) => ({ ...prev, eventId: '' }));
      return;
    }
    const ev = events.find((item) => String(item.eventId) === nextEventId);
    if (!ev) {
      setForm((prev) => ({ ...prev, eventId: nextEventId }));
      return;
    }
    const evDate = ev.eventDate ? String(ev.eventDate).split('T')[0] : '';
    const evDay = evDate ? getDayNameFromIso(evDate) : '';
    const mappedSessionType =
      ev.eventType === 'Sports Day'
        ? 'Sports Day'
        : ev.eventType === 'Tournament'
          ? 'Tournament'
          : 'Competition';

    setForm((prev) => ({
      ...prev,
      eventId: nextEventId,
      academicYear: prev.academicYear || ev.academicYear || '',
      sportId: prev.sportId || String(ev.sportId),
      sessionTitle: prev.sessionTitle || ev.eventName || '',
      sessionType: prev.sessionType || mappedSessionType,
      groundVenue: prev.groundVenue || ev.venue || '',
      startTime: prev.startTime || ev.startTime || '',
      endTime: prev.endTime || ev.endTime || '',
      isTemporary: true,
      effectiveFrom: prev.effectiveFrom || evDate,
      effectiveTo: prev.effectiveTo || evDate,
      dayOfWeek: prev.dayOfWeek || evDay,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const resolvedAcademicYear = form.academicYear || academicYear || lookups.academicYears[0] || '';
    if (!resolvedAcademicYear) {
      setFormError('Active Academic Year is required.');
      return;
    }
    if (!form.sportId) {
      setFormError('Sport is required.');
      return;
    }
    if (form.isTemporary && !form.effectiveFrom) {
      setFormError('Effective From date is required for a temporary schedule.');
      return;
    }
    if (form.isTemporary && form.effectiveFrom && form.effectiveTo && form.effectiveTo < form.effectiveFrom) {
      setFormError('Effective To date cannot be earlier than Effective From date.');
      return;
    }
    if (!form.dayOfWeek) {
      setFormError('Day of Week is required.');
      return;
    }
    if (!form.startTime || !form.endTime) {
      setFormError('Start Time and End Time are required.');
      return;
    }
    if (!form.groundVenue.trim()) {
      setFormError('Ground / Venue is required.');
      return;
    }
    if (!form.sessionType || !form.status) {
      setFormError('Session Type and Status are required.');
      return;
    }
    const startMinutes = timeToMinutes(form.startTime);
    const endMinutes = timeToMinutes(form.endTime);
    if (startMinutes < 0 || endMinutes < 0) {
      setFormError('Please enter valid Start Time and End Time (e.g., 07:00 AM).');
      return;
    }
    if (endMinutes <= startMinutes) {
      setFormError('End time must be after start time.');
      return;
    }

    setSaving(true);
    try {
      const clsObj = lookups.classes.find((c) => c.className === form.className);
      const secObj = lookups.sections.find(
        (s) => s.sectionName === form.sectionName && (!clsObj || s.classId === clsObj.classId),
      );
      const payload = {
        academicYear: resolvedAcademicYear,
        sportId: Number(form.sportId),
        classId: clsObj ? clsObj.classId : null,
        className: form.className || null,
        sectionId: secObj ? secObj.sectionId : null,
        sectionName: form.sectionName || null,
        coachId: form.coachId ? Number(form.coachId) : null,
        dayOfWeek: form.dayOfWeek,
        startTime: form.startTime,
        endTime: form.endTime,
        groundVenue: form.groundVenue.trim(),
        sessionType: form.sessionType,
        sessionTitle: form.sessionTitle.trim() || null,
        isTemporary: form.isTemporary,
        effectiveFrom: form.isTemporary && form.effectiveFrom ? form.effectiveFrom : null,
        effectiveTo: form.isTemporary && (form.effectiveTo || form.effectiveFrom) ? (form.effectiveTo || form.effectiveFrom) : null,
        eventId: form.eventId ? Number(form.eventId) : null,
        maxStudents: Number(form.maxStudents) || 30,
        remarks: form.remarks.trim() || null,
        status: form.status,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      if (editingItem) {
        await updateSportsTimetableApi(editingItem.timetableId, payload);
        addToast('Schedule updated.', 'success');
      } else {
        await createSportsTimetableApi(payload);
        addToast('Schedule slot added.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save schedule slot.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    setSaving(true);
    try {
      await deleteSportsTimetableApi(deletingItem.timetableId);
      addToast('Timetable slot removed.', 'success');
      setDeletingItem(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete schedule slot.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const sessionColor = (slot: SportsTimetableDto) => {
    if (slot.sessionType === 'Sports Day') return 'border-l-amber-500 bg-amber-50/70 dark:bg-amber-950/25';
    if (slot.sessionType === 'Tournament' || slot.sessionType === 'Competition') return 'border-l-rose-500 bg-rose-50/70 dark:bg-rose-950/25';
    if (slot.sessionType === 'Training') return 'border-l-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/25';
    return 'border-l-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/25';
  };

  return (
    <div className="space-y-4">
      <div className={`${SPORTS_UI.panel} flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <select
            value={sportFilter}
            onChange={(e) => setSportFilter(e.target.value)}
            className={SPORTS_UI.filterSelect}
          >
            <option value="">All Sports</option>
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
            ))}
          </select>
          <select
            value={coachFilter}
            onChange={(e) => setCoachFilter(e.target.value)}
            className={SPORTS_UI.filterSelect}
          >
            <option value="">All Coaches</option>
            {coaches.map((c) => (
              <option key={c.coachId} value={c.coachId}>{c.coachName}</option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setSectionFilter('All');
            }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Classes</option>
            {lookups.classes.map((c) => (
              <option key={c.classId} value={c.className}>{c.className}</option>
            ))}
          </select>
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Sections</option>
            {filterSectionOptions.map((sec) => (
              <option key={sec} value={sec}>{sec}</option>
            ))}
          </select>
          <select
            value={sessionTypeFilter}
            onChange={(e) => setSessionTypeFilter(e.target.value)}
            className={SPORTS_UI.filterSelect}
          >
            <option value="All">All Session Types</option>
            {SESSION_TYPES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          <div className={SPORTS_UI.subTabBar}>
            <button
              onClick={() => setViewMode('calendar')}
              className={SPORTS_UI.subTabBtn(viewMode === 'calendar')}
            >
              <CalendarDays className="w-3.5 h-3.5" /> Weekly Grid
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={SPORTS_UI.subTabBtn(viewMode === 'list')}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>
          {canManage && (
            <button
              onClick={() => openCreate()}
              className={`${SPORTS_UI.btnPrimary} whitespace-nowrap`}
            >
              <Plus className="w-4 h-4" /> Add Temporary / Sports Slot
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Sports Timetable..." />
      ) : viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {DAYS.map((day) => {
            const daySlots = items.filter((i) => i.dayOfWeek === day);
            return (
              <div
                key={day}
                className={`${SPORTS_UI.card} p-3 flex flex-col min-h-[260px]`}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">{day}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {daySlots.length}
                  </span>
                </div>
                <div className="space-y-2 flex-1">
                  {daySlots.length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-6 font-medium">No sessions</p>
                  ) : (
                    daySlots.map((slot) => {
                      const dateRange = formatDateRangeLabel(slot.effectiveFrom, slot.effectiveTo);
                      return (
                        <div
                          key={slot.timetableId}
                          className={`p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 border-l-4 ${sessionColor(slot)} space-y-1`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">{slot.sportName}</span>
                            {canManage && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button onClick={() => openEdit(slot)} className="p-1 text-sky-600 hover:bg-sky-100 dark:hover:bg-sky-900/40 rounded-md cursor-pointer" title="Edit">
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button onClick={() => setDeletingItem(slot)} className="p-1 text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-md cursor-pointer" title="Delete">
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                          {(slot.sessionTitle || slot.eventName) && (
                            <div className="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate">
                              {slot.sessionTitle || slot.eventName}
                            </div>
                          )}
                          <div className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                            <Clock className="w-3 h-3 shrink-0" /> {slot.startTime} - {slot.endTime}
                          </div>
                          {dateRange && (
                            <div className="flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300 font-bold">
                              <CalendarRange className="w-3 h-3 shrink-0" /> {dateRange}
                            </div>
                          )}
                          <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium">
                            <MapPin className="w-3 h-3 shrink-0" /> {slot.groundVenue}
                          </div>
                          {slot.coachName && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium">
                              <UserCheck className="w-3 h-3 shrink-0" /> {slot.coachName}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] pt-1">
                            <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300">
                              {slot.className || 'Open'} {slot.sectionName || ''}
                            </span>
                            <span className="px-1.5 py-0.5 rounded font-bold bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {slot.sessionType}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                {canManage && (
                  <button
                    onClick={() => openCreate(day)}
                    className="mt-2 w-full py-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-xl border border-dashed border-sky-300 dark:border-sky-800 cursor-pointer transition-colors"
                  >
                    + Add {day.slice(0, 3)} Slot
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : items.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <CalendarDays className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Sessions Found</h3>
          <p className={SPORTS_UI.emptyText}>No timetable sessions found matching the selected filters.</p>
        </div>
      ) : (
        <div className={SPORTS_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={SPORTS_UI.table}>
              <thead>
                <tr className={SPORTS_UI.theadTr}>
                  <th className={SPORTS_UI.th}>Code</th>
                  <th className={SPORTS_UI.th}>Schedule Basis</th>
                  <th className={SPORTS_UI.th}>Day & Time</th>
                  <th className={SPORTS_UI.th}>Sport</th>
                  <th className={SPORTS_UI.th}>Class / Section</th>
                  <th className={SPORTS_UI.th}>Coach</th>
                  <th className={SPORTS_UI.th}>Ground / Venue</th>
                  <th className={SPORTS_UI.th}>Session</th>
                  <th className={SPORTS_UI.th}>Status</th>
                  {canManage && <th className={`${SPORTS_UI.th} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody className={SPORTS_UI.tbody}>
                {items.map((item) => {
                  const dateRange = formatDateRangeLabel(item.effectiveFrom, item.effectiveTo);
                  return (
                    <tr key={item.timetableId} className={SPORTS_UI.tr}>
                      <td className={`${SPORTS_UI.td} font-mono font-semibold text-slate-900 dark:text-white`}>{item.timetableCode}</td>
                      <td className={SPORTS_UI.td}>
                        <Badge size="sm" variant={item.isTemporary ? 'warning' : 'neutral'} showDot={false}>
                          {item.isTemporary ? 'Temporary' : 'Recurring'}
                        </Badge>
                        {dateRange && (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">{dateRange}</div>
                        )}
                      </td>
                      <td className={SPORTS_UI.td}>
                        <div className="font-bold text-slate-900 dark:text-white">{item.dayOfWeek}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{item.startTime} - {item.endTime}</div>
                      </td>
                      <td className={SPORTS_UI.td}>
                        <div className="font-bold text-slate-900 dark:text-white">{item.sportName}</div>
                        {(item.sessionTitle || item.eventName) && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.sessionTitle || item.eventName}</div>
                        )}
                      </td>
                      <td className={SPORTS_UI.td}>{item.className || 'Open'} {item.sectionName || ''}</td>
                      <td className={SPORTS_UI.td}>{item.coachName || '—'}</td>
                      <td className={SPORTS_UI.td}>{item.groundVenue}</td>
                      <td className={SPORTS_UI.td}>{item.sessionType}</td>
                      <td className={SPORTS_UI.td}>
                        <Badge size="sm" variant={item.status === 'Active' ? 'success' : item.status === 'Draft' ? 'warning' : 'neutral'} showDot>
                          {item.status}
                        </Badge>
                      </td>
                      {canManage && (
                        <td className={`${SPORTS_UI.td} text-right`}>
                          <div className="inline-flex items-center gap-1">
                            <button onClick={() => openEdit(item)} className={SPORTS_UI.iconBtnEdit}>
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => setDeletingItem(item)} className={SPORTS_UI.iconBtnDelete}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-2xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>
                {editingItem ? `Edit Sports Schedule — ${editingItem.timetableCode}` : 'Configure Temporary / Sports Timetable'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className={SPORTS_UI.formError}>
                  {formError}
                </div>
              )}

              <div className={`${SPORTS_UI.subPanel} grid grid-cols-1 md:grid-cols-2 gap-3`}>
                <div>
                  <label className={SPORTS_UI.label}>Schedule Basis</label>
                  <select
                    value={form.isTemporary ? 'temporary' : 'recurring'}
                    onChange={(e) => {
                      const temp = e.target.value === 'temporary';
                      setForm((prev) => ({
                        ...prev,
                        isTemporary: temp,
                        effectiveFrom: temp ? prev.effectiveFrom : '',
                        effectiveTo: temp ? prev.effectiveTo : '',
                      }));
                    }}
                    className={SPORTS_UI.select}
                  >
                    <option value="temporary">Temporary (Sports Day / Tournament / Practice)</option>
                    <option value="recurring">Recurring Weekly Sports Schedule</option>
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Linked Sports Event (Optional)</label>
                  <select
                    value={form.eventId}
                    onChange={(e) => handleEventLinkChange(e.target.value)}
                    className={SPORTS_UI.select}
                  >
                    <option value="">-- No Linked Event --</option>
                    {selectableEvents.map((ev) => (
                      <option key={ev.eventId} value={ev.eventId}>
                        {ev.eventName} ({ev.sportName} • {formatToDDMMYYYY(ev.eventDate)})
                      </option>
                    ))}
                  </select>
                </div>
                {form.isTemporary && (
                  <>
                    <div>
                      <label className={SPORTS_UI.label}>Effective From Date <span className="text-rose-500">*</span></label>
                      <DateInput
                        value={form.effectiveFrom}
                        onChange={(e) => {
                          const nextFrom = e.target.value;
                          const derivedDay = nextFrom ? getDayNameFromIso(nextFrom) : '';
                          setForm((prev) => ({
                            ...prev,
                            effectiveFrom: nextFrom,
                            effectiveTo: prev.effectiveTo && prev.effectiveTo >= nextFrom ? prev.effectiveTo : nextFrom,
                            dayOfWeek: derivedDay || prev.dayOfWeek,
                          }));
                        }}
                        className={`${SPORTS_UI.input} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={SPORTS_UI.label}>Effective To Date</label>
                      <DateInput
                        value={form.effectiveTo}
                        onChange={(e) => setForm((prev) => ({ ...prev, effectiveTo: e.target.value }))}
                        className={`${SPORTS_UI.input} font-mono`}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div>
                  <label className={SPORTS_UI.label}>Session / Occasion Title</label>
                  <input
                    type="text"
                    value={form.sessionTitle}
                    onChange={(e) => setForm({ ...form, sessionTitle: e.target.value })}
                    placeholder="e.g. Annual Sports Day, Inter-House Practice"
                    className={SPORTS_UI.input}
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Session Type <span className="text-rose-500">*</span></label>
                  <select
                    value={form.sessionType}
                    onChange={(e) => setForm({ ...form, sessionType: e.target.value as any })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Session Type</option>
                    {SESSION_TYPES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Sport <span className="text-rose-500">*</span></label>
                  <SearchableSelect
                    options={sportOptions}
                    value={form.sportId}
                    onChange={(val) => setForm({ ...form, sportId: val })}
                    placeholder="Select sport"
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Coach</label>
                  <SearchableSelect
                    options={coachOptions}
                    value={form.coachId}
                    onChange={(val) => setForm({ ...form, coachId: val })}
                    placeholder="Select coach"
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Class</label>
                  <select
                    value={form.className}
                    onChange={(e) => setForm({ ...form, className: e.target.value, sectionName: '' })}
                    className={SPORTS_UI.select}
                  >
                    <option value="">Select Class</option>
                    {lookups.classes.map((c) => (
                      <option key={c.classId} value={c.className}>{c.className}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Section</label>
                  <SearchableSelect
                    options={sectionOptions}
                    value={form.sectionName}
                    onChange={(val) => setForm({ ...form, sectionName: val })}
                    placeholder="Optional section"
                    allowCustom
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Day of Week <span className="text-rose-500">*</span></label>
                  <select
                    value={form.dayOfWeek}
                    onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Day</option>
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Ground / Venue <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    value={form.groundVenue}
                    onChange={(e) => setForm({ ...form, groundVenue: e.target.value })}
                    placeholder="e.g. Cricket Ground A, Indoor Hall"
                    className={SPORTS_UI.input}
                    required
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Start Time <span className="text-rose-500">*</span></label>
                  <TimeInput value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>End Time <span className="text-rose-500">*</span></label>
                  <TimeInput value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Maximum Students</label>
                  <input
                    type="number"
                    min={1}
                    value={form.maxStudents}
                    onChange={(e) => setForm({ ...form, maxStudents: e.target.value })}
                    placeholder="Max students"
                    className={SPORTS_UI.input}
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Status <span className="text-rose-500">*</span></label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Status</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className={SPORTS_UI.label}>Remarks</label>
                <input
                  type="text"
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Optional drills or ground preparation notes..."
                  className={SPORTS_UI.input}
                />
              </div>

              <div className={SPORTS_UI.modalFooter}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className={SPORTS_UI.btnSecondary}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={SPORTS_UI.btnPrimary}
                >
                  {saving ? 'Saving...' : editingItem ? 'Update Slot' : 'Save Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingItem}
        title="Delete Timetable Slot"
        message={`Remove ${deletingItem?.sportName} (${deletingItem?.dayOfWeek} ${deletingItem?.startTime}-${deletingItem?.endTime}) from timetable?`}
        confirmLabel="Remove"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
};
