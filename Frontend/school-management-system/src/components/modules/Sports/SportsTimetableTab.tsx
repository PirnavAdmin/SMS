import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock, Plus, Edit2, Trash2, CalendarDays, List, MapPin, UserCheck, X
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsLookupsResponse,
  SportsTimetableDto,
  createSportsTimetableApi,
  deleteSportsTimetableApi,
  fetchSportsTimetableApi,
  updateSportsTimetableApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { TimeInput } from '../../common/TimeInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { LoadingSpinner } from '../../common/LoadingSpinner';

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
const SESSION_TYPES = ['Practice', 'Training', 'Competition'] as const;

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
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [coachFilter, setCoachFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [dayFilter, setDayFilter] = useState('All');
  const [groundFilter, setGroundFilter] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SportsTimetableDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportsTimetableDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYear: academicYear || lookups.academicYears[0] || '2026-27',
    sportId: '',
    classId: '',
    className: '',
    sectionName: '',
    coachId: '',
    dayOfWeek: 'Monday',
    startTime: '07:00',
    endTime: '08:00',
    groundVenue: 'Main Sports Ground',
    sessionType: 'Practice' as 'Practice' | 'Training' | 'Competition',
    maxStudents: '30',
    remarks: '',
    status: 'Active' as 'Active' | 'Inactive',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsTimetableApi({
        academicYear: ayFilter,
        sportId: sportFilter ? Number(sportFilter) : undefined,
        coachId: coachFilter ? Number(coachFilter) : undefined,
        className: classFilter,
        dayOfWeek: dayFilter,
        ground: groundFilter || undefined,
        branch,
      });
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sports timetable.', 'error');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, coachFilter, classFilter, dayFilter, groundFilter, branch, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const groundsList = useMemo(
    () => Array.from(new Set(items.map((i) => i.groundVenue).filter(Boolean))),
    [items],
  );

  const sportOptions = useMemo(
    () => disciplines.map((d) => ({ value: String(d.sportId), label: d.sportName })),
    [disciplines],
  );

  const coachOptions = useMemo(
    () => coaches.map((c) => ({ value: String(c.coachId), label: `${c.coachName} (${c.designation})` })),
    [coaches],
  );

  const sectionOptions = useMemo(() => {
    const cls = lookups.classes.find((c) => c.className === form.className);
    const secs = cls ? lookups.sections.filter((s) => s.classId === cls.classId) : lookups.sections;
    return Array.from(new Set(secs.map((s) => s.sectionName))).map((n) => ({ value: n, label: n }));
  }, [lookups.classes, lookups.sections, form.className]);

  const openCreate = (presetDay?: string) => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      academicYear: ayFilter || academicYear || lookups.academicYears[0] || '2026-27',
      sportId: disciplines[0] ? String(disciplines[0].sportId) : '',
      classId: '',
      className: '',
      sectionName: '',
      coachId: '',
      dayOfWeek: presetDay || 'Monday',
      startTime: '07:00',
      endTime: '08:00',
      groundVenue: 'Main Sports Ground',
      sessionType: 'Practice',
      maxStudents: '30',
      remarks: '',
      status: 'Active',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: SportsTimetableDto) => {
    setEditingItem(item);
    setFormError(null);
    setForm({
      academicYear: item.academicYear,
      sportId: String(item.sportId),
      classId: item.classId ? String(item.classId) : '',
      className: item.className || '',
      sectionName: item.sectionName || '',
      coachId: item.coachId ? String(item.coachId) : '',
      dayOfWeek: item.dayOfWeek,
      startTime: item.startTime,
      endTime: item.endTime,
      groundVenue: item.groundVenue,
      sessionType: item.sessionType,
      maxStudents: String(item.maxStudents || 30),
      remarks: item.remarks || '',
      status: item.status,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.sportId) {
      setFormError('Sport is required.');
      return;
    }
    if (!form.groundVenue.trim()) {
      setFormError('Ground / Venue is required.');
      return;
    }
    if (form.endTime <= form.startTime) {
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
        academicYear: form.academicYear,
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

  const sessionColor = (type: string) => {
    if (type === 'Competition') return 'border-l-rose-500 bg-rose-50/70 dark:bg-rose-900/15';
    if (type === 'Training') return 'border-l-indigo-500 bg-indigo-50/70 dark:bg-indigo-900/15';
    return 'border-l-emerald-500 bg-emerald-50/70 dark:bg-emerald-900/15';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <select
            value={ayFilter}
            onChange={(e) => setAyFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            value={sportFilter}
            onChange={(e) => setSportFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Sports</option>
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
            ))}
          </select>
          <select
            value={coachFilter}
            onChange={(e) => setCoachFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Coaches</option>
            {coaches.map((c) => (
              <option key={c.coachId} value={c.coachId}>{c.coachName}</option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Classes</option>
            {lookups.classes.map((c) => (
              <option key={c.classId} value={c.className}>{c.className}</option>
            ))}
          </select>
          <select
            value={dayFilter}
            onChange={(e) => setDayFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Days</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          {groundsList.length > 0 && (
            <select
              value={groundFilter}
              onChange={(e) => setGroundFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="">All Grounds / Venues</option>
              {groundsList.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                viewMode === 'calendar' ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" /> Weekly Grid
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                viewMode === 'list' ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>
          {canManage && (
            <button
              onClick={() => openCreate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add Session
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
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col min-h-[260px]"
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-800 dark:text-white">{day}</span>
                  <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600">
                    {daySlots.length}
                  </span>
                </div>
                <div className="space-y-2 flex-1">
                  {daySlots.length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-6">No sessions</p>
                  ) : (
                    daySlots.map((slot) => (
                      <div
                        key={slot.timetableId}
                        className={`p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 border-l-4 ${sessionColor(slot.sessionType)} space-y-1`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-slate-900 dark:text-white truncate">{slot.sportName}</span>
                          {canManage && (
                            <div className="flex items-center gap-0.5">
                              <button onClick={() => openEdit(slot)} className="p-0.5 text-blue-600 hover:bg-blue-100 rounded">
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button onClick={() => setDeletingItem(slot)} className="p-0.5 text-red-600 hover:bg-red-100 rounded">
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <Clock className="w-3 h-3" /> {slot.startTime} - {slot.endTime}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate">
                          <MapPin className="w-3 h-3" /> {slot.groundVenue}
                        </div>
                        {slot.coachName && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate">
                            <UserCheck className="w-3 h-3" /> {slot.coachName}
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[10px] pt-1">
                          <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 font-semibold">
                            {slot.className || 'Open'} {slot.sectionName || ''}
                          </span>
                          <span className="text-slate-500">{slot.sessionType}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                {canManage && (
                  <button
                    onClick={() => openCreate(day)}
                    className="mt-2 w-full py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 rounded-xl border border-dashed border-emerald-300"
                  >
                    + Add {day.slice(0, 3)} Slot
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
          No timetable sessions found matching the selected filters.
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Day & Time</th>
                <th className="px-4 py-3">Sport</th>
                <th className="px-4 py-3">Class / Section</th>
                <th className="px-4 py-3">Coach</th>
                <th className="px-4 py-3">Ground / Venue</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Status</th>
                {canManage && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.timetableId} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono font-semibold">{item.timetableCode}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-800 dark:text-white">{item.dayOfWeek}</div>
                    <div className="text-slate-500">{item.startTime} - {item.endTime}</div>
                  </td>
                  <td className="px-4 py-3 font-semibold">{item.sportName}</td>
                  <td className="px-4 py-3">{item.className || 'Open'} {item.sectionName || ''}</td>
                  <td className="px-4 py-3">{item.coachName || '—'}</td>
                  <td className="px-4 py-3">{item.groundVenue}</td>
                  <td className="px-4 py-3">{item.sessionType}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      item.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                    }`}>{item.status}</span>
                  </td>
                  {canManage && (
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => openEdit(item)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg mr-1">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setDeletingItem(item)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingItem ? `Edit Schedule — ${editingItem.timetableCode}` : 'Add Sports Timetable Slot'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Academic Year *</label>
                  <select
                    value={form.academicYear}
                    onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {lookups.academicYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sport *</label>
                  <SearchableSelect
                    options={sportOptions}
                    value={form.sportId}
                    onChange={(val) => setForm({ ...form, sportId: val })}
                    placeholder="Select sport"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Class</label>
                  <select
                    value={form.className}
                    onChange={(e) => setForm({ ...form, className: e.target.value, sectionName: '' })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">All / Open Group</option>
                    {lookups.classes.map((c) => (
                      <option key={c.classId} value={c.className}>{c.className}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Section</label>
                  <SearchableSelect
                    options={sectionOptions}
                    value={form.sectionName}
                    onChange={(val) => setForm({ ...form, sectionName: val })}
                    placeholder="Optional section"
                    allowCustom
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Coach</label>
                  <SearchableSelect
                    options={coachOptions}
                    value={form.coachId}
                    onChange={(val) => setForm({ ...form, coachId: val })}
                    placeholder="Select coach"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Day of Week *</label>
                  <select
                    value={form.dayOfWeek}
                    onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Start Time *</label>
                  <TimeInput value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End Time *</label>
                  <TimeInput value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Ground / Venue *</label>
                  <input
                    type="text"
                    value={form.groundVenue}
                    onChange={(e) => setForm({ ...form, groundVenue: e.target.value })}
                    placeholder="e.g. Cricket Ground A, Indoor Hall"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Session Type</label>
                  <select
                    value={form.sessionType}
                    onChange={(e) => setForm({ ...form, sessionType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {SESSION_TYPES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Maximum Students</label>
                  <input
                    type="number"
                    min={1}
                    value={form.maxStudents}
                    onChange={(e) => setForm({ ...form, maxStudents: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Remarks</label>
                <input
                  type="text"
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Optional drills or ground preparation notes..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50"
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
