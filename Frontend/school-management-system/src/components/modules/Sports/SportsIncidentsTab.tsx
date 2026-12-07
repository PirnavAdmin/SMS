import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldAlert, Plus, Search, Edit2, Trash2, HeartPulse, Bell, Hospital, X
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsEventDto,
  SportsIncidentDto,
  SportsLookupsResponse,
  SportsTimetableDto,
  createSportsIncidentApi,
  deleteSportsIncidentApi,
  fetchSportsEventsApi,
  fetchSportsIncidentsApi,
  fetchSportsTimetableApi,
  getLocalTodayIso,
  updateSportsIncidentApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { SPORTS_UI } from './sportsStyles';

interface SportsIncidentsTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  academicYear: string;
  branch: string;
  canLog: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onChanged?: () => void;
}

const INJURY_TYPES = ['Sprain', 'Fracture', 'Abrasion', 'Muscle Pull', 'Concussion', 'Heat Exhaustion', 'Other'] as const;
const SEVERITIES = ['Minor', 'Moderate', 'Severe', 'Critical'] as const;
const RECOVERY_STATUSES = ['Under Observation', 'Resting', 'Recovering', 'Cleared to Play'] as const;

export const SportsIncidentsTab: React.FC<SportsIncidentsTabProps> = ({
  lookups,
  disciplines,
  academicYear,
  branch,
  canLog,
  canEdit,
  canDelete,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsIncidentDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [timetables, setTimetables] = useState<SportsTimetableDto[]>([]);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [recoveryFilter, setRecoveryFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SportsIncidentDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportsIncidentDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYear: '',
    studentId: '',
    sportId: '',
    sessionContext: '' as '' | 'practice' | 'event',
    eventId: '',
    timetableId: '',
    incidentDate: '',
    incidentTime: '',
    injuryDescription: '',
    injuryType: '',
    customInjuryType: '',
    severity: '' as '' | SportsIncidentDto['severity'],
    firstAidProvided: false,
    firstAidDetails: '',
    hospitalReferral: false,
    hospitalDetails: '',
    parentNotified: false,
    recoveryStatus: '' as '' | SportsIncidentDto['recoveryStatus'],
    followUpRemarks: '',
  });

  useEffect(() => {
    setAyFilter(academicYear || '');
  }, [academicYear]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [incRes, evRes, ttRes] = await Promise.all([
        fetchSportsIncidentsApi({
          academicYear: ayFilter,
          sportId: sportFilter ? Number(sportFilter) : undefined,
          severity: severityFilter,
          recoveryStatus: recoveryFilter,
          search,
          branch,
          page,
          pageSize,
        }),
        fetchSportsEventsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 100 }),
        fetchSportsTimetableApi({ academicYear: ayFilter, branch }),
      ]);
      setItems(Array.isArray(incRes?.data) ? incRes.data : []);
      setTotal(Number(incRes?.total || 0));
      setEvents(Array.isArray(evRes?.data) ? evRes.data : []);
      setTimetables(Array.isArray(ttRes?.data) ? ttRes.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load injury & safety incidents.', 'error');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, severityFilter, recoveryFilter, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const studentOptions = useMemo(
    () =>
      lookups.students.map((s) => ({
        value: String(s.studentId),
        label: `${s.studentName} (${s.admissionNumber}) - ${s.className} ${s.sectionName}`,
      })),
    [lookups.students],
  );

  const openCreate = () => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      academicYear: '',
      studentId: '',
      sportId: '',
      sessionContext: '',
      eventId: '',
      timetableId: '',
      incidentDate: '',
      incidentTime: '',
      injuryDescription: '',
      injuryType: '',
      customInjuryType: '',
      severity: '',
      firstAidProvided: false,
      firstAidDetails: '',
      hospitalReferral: false,
      hospitalDetails: '',
      parentNotified: false,
      recoveryStatus: '',
      followUpRemarks: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (item: SportsIncidentDto) => {
    setEditingItem(item);
    setFormError(null);
    const dtParts = (item.incidentDateTime || '').split('T');
    setForm({
      academicYear: item.academicYear,
      studentId: String(item.studentId),
      sportId: String(item.sportId),
      sessionContext: item.eventId ? 'event' : 'practice',
      eventId: item.eventId ? String(item.eventId) : '',
      timetableId: item.timetableId ? String(item.timetableId) : '',
      incidentDate: dtParts[0] || getLocalTodayIso(),
      incidentTime: dtParts[1] ? dtParts[1].slice(0, 5) : '10:00',
      injuryDescription: item.injuryDescription,
      injuryType: item.injuryType,
      customInjuryType: '',
      severity: item.severity,
      firstAidProvided: item.firstAidProvided,
      firstAidDetails: item.firstAidDetails || '',
      hospitalReferral: item.hospitalReferral,
      hospitalDetails: item.hospitalDetails || '',
      parentNotified: item.parentNotified,
      recoveryStatus: item.recoveryStatus,
      followUpRemarks: item.followUpRemarks || '',
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!form.academicYear || !form.studentId || !form.sportId) {
      setFormError('Academic Year, Student, and Sport are required.');
      return;
    }
    if (!form.incidentDate) {
      setFormError('Incident Date is required.');
      return;
    }
    const resolvedInjuryType = (form.injuryType === 'Other' ? form.customInjuryType : form.injuryType).trim();
    if (!resolvedInjuryType || !form.severity || !form.recoveryStatus) {
      setFormError('Please enter or select Injury Type, Severity, and Recovery Status.');
      return;
    }
    if (!form.injuryDescription.trim()) {
      setFormError('Please provide an injury description.');
      return;
    }

    setSaving(true);
    try {
      const incidentDateTime = `${form.incidentDate}T${form.incidentTime || '09:00'}:00`;
      const payload = {
        academicYear: form.academicYear,
        studentId: Number(form.studentId),
        sportId: Number(form.sportId),
        eventId: form.sessionContext === 'event' && form.eventId ? Number(form.eventId) : null,
        timetableId: form.sessionContext === 'practice' && form.timetableId ? Number(form.timetableId) : null,
        incidentDateTime,
        injuryDescription: form.injuryDescription.trim(),
        injuryType: resolvedInjuryType,
        severity: form.severity,
        firstAidProvided: form.firstAidProvided,
        firstAidDetails: form.firstAidDetails.trim() || null,
        hospitalReferral: form.hospitalReferral,
        hospitalDetails: form.hospitalDetails.trim() || null,
        parentNotified: form.parentNotified,
        recoveryStatus: form.recoveryStatus,
        followUpRemarks: form.followUpRemarks.trim() || null,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      if (editingItem) {
        const res = await updateSportsIncidentApi(editingItem.incidentId, payload);
        if (res?.notification?.portalSent) {
          window.dispatchEvent(new Event('chat_unread_updated'));
        }
        addToast(res?.message || 'Incident record updated.', 'success');
      } else {
        const res = await createSportsIncidentApi(payload);
        if (res?.notification?.portalSent) {
          window.dispatchEvent(new Event('chat_unread_updated'));
        }
        addToast(res?.message || 'Sports safety incident logged.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save incident.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    setSaving(true);
    try {
      await deleteSportsIncidentApi(deletingItem.incidentId);
      addToast('Incident removed.', 'success');
      setDeletingItem(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete incident.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const severityVariant = (s: string): 'danger' | 'warning' | 'info' => {
    if (s === 'Critical' || s === 'Severe') return 'danger';
    if (s === 'Moderate') return 'warning';
    return 'info';
  };

  return (
    <div className="space-y-4">
      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student, incident code, notes..."
              className={SPORTS_UI.searchInput}
            />
          </div>
          <select value={ayFilter} onChange={(e) => { setAyFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <select value={sportFilter} onChange={(e) => { setSportFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="">All Sports</option>
            {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
          </select>
          <select value={severityFilter} onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Severities</option>
            {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={recoveryFilter} onChange={(e) => { setRecoveryFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Recovery Statuses</option>
            {RECOVERY_STATUSES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>

        {canLog && (
          <button
            onClick={openCreate}
            className={SPORTS_UI.btnPrimary}
          >
            <Plus className="w-4 h-4" /> Log Injury / Incident
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Injury & Safety Logs..." />
      ) : items.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Safety Incidents Logged</h3>
          <p className={SPORTS_UI.emptyText}>Track sports injuries, first aid, hospital referrals, parent notifications, and recovery clearance.</p>
        </div>
      ) : (
        <>
          <div className={SPORTS_UI.tableWrapper}>
            <div className="overflow-x-auto">
              <table className={SPORTS_UI.table}>
                <thead>
                  <tr className={SPORTS_UI.theadTr}>
                    <th className={SPORTS_UI.th}>Incident ID</th>
                    <th className={SPORTS_UI.th}>Student</th>
                    <th className={SPORTS_UI.th}>Sport & Context</th>
                    <th className={SPORTS_UI.th}>Date & Time</th>
                    <th className={SPORTS_UI.th}>Injury & Severity</th>
                    <th className={SPORTS_UI.th}>Safety Action</th>
                    <th className={SPORTS_UI.th}>Recovery</th>
                    {(canEdit || canDelete) && <th className={`${SPORTS_UI.th} text-right`}>Actions</th>}
                  </tr>
                </thead>
                <tbody className={SPORTS_UI.tbody}>
                  {items.map((inc) => (
                    <tr key={inc.incidentId} className={SPORTS_UI.tr}>
                      <td className={`${SPORTS_UI.td} font-mono font-semibold text-slate-900 dark:text-white`}>{inc.incidentCode}</td>
                      <td className={SPORTS_UI.td}>
                        <div className="font-bold text-slate-900 dark:text-white">{inc.studentName}</div>
                        <div className="text-[11px] text-slate-400 font-medium">{inc.admissionNumber} • {inc.className} {inc.sectionName}</div>
                      </td>
                      <td className={SPORTS_UI.td}>
                        <div className="font-bold text-slate-900 dark:text-white">{inc.sportName}</div>
                        <div className="text-[11px] text-slate-400 font-medium">
                          {inc.eventName ? `Event: ${inc.eventName}` : inc.timetableSummary ? `Practice: ${inc.timetableSummary}` : 'General Session'}
                        </div>
                      </td>
                      <td className={`${SPORTS_UI.td} whitespace-nowrap`}>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{formatToDDMMYYYY(inc.incidentDateTime)}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{(inc.incidentDateTime || '').split('T')[1]?.slice(0, 5) || ''}</div>
                      </td>
                      <td className={SPORTS_UI.td}>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white">{inc.injuryType}</span>
                          <Badge size="sm" variant={severityVariant(inc.severity)}>{inc.severity}</Badge>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs truncate mt-0.5">{inc.injuryDescription}</div>
                      </td>
                      <td className={SPORTS_UI.td}>
                        <div className="flex flex-wrap gap-1">
                          {inc.firstAidProvided && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold">
                              <HeartPulse className="w-3 h-3" /> First Aid
                            </span>
                          )}
                          {inc.hospitalReferral && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 text-[10px] font-bold">
                              <Hospital className="w-3 h-3" /> Hospital
                            </span>
                          )}
                          {inc.parentNotified && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 text-[10px] font-bold">
                              <Bell className="w-3 h-3" /> Parent Notified
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={SPORTS_UI.td}>
                        <Badge
                          size="sm"
                          variant={inc.recoveryStatus === 'Cleared to Play' ? 'success' : inc.recoveryStatus === 'Under Observation' ? 'warning' : 'info'}
                          showDot
                        >
                          {inc.recoveryStatus}
                        </Badge>
                      </td>
                      {(canEdit || canDelete) && (
                        <td className={`${SPORTS_UI.td} text-right whitespace-nowrap`}>
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button onClick={() => openEdit(inc)} className={SPORTS_UI.iconBtnEdit}>
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button onClick={() => setDeletingItem(inc)} className={SPORTS_UI.iconBtnDelete}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination currentPage={page} totalItems={total} itemsPerPage={pageSize} onPageChange={setPage} label="incidents" />
        </>
      )}

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-3xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>
                {editingItem ? `Edit Incident — ${editingItem.incidentCode}` : 'Log Injury / Safety Incident'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && <div className={SPORTS_UI.formError}>{formError}</div>}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className={SPORTS_UI.label}>Academic Year <span className="text-rose-500">*</span></label>
                  <select value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className={SPORTS_UI.select} required>
                    <option value="">Select Academic Year</option>
                    {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={SPORTS_UI.label}>Student <span className="text-rose-500">*</span></label>
                  <SearchableSelect options={studentOptions} value={form.studentId} onChange={(val) => setForm({ ...form, studentId: val })} placeholder="Search student..." />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Sport <span className="text-rose-500">*</span></label>
                  <select value={form.sportId} onChange={(e) => setForm({ ...form, sportId: e.target.value })} className={SPORTS_UI.select} required>
                    <option value="">Select Sport</option>
                    {disciplines.map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Session Context</label>
                  <select value={form.sessionContext} onChange={(e) => setForm({ ...form, sessionContext: e.target.value as any })} className={SPORTS_UI.select}>
                    <option value="">Select Session Context</option>
                    <option value="practice">Practice / Training Session</option>
                    <option value="event">Sports Event / Match</option>
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>{form.sessionContext === 'event' ? 'Event' : 'Timetable Session'}</label>
                  {form.sessionContext === 'event' ? (
                    <select value={form.eventId} onChange={(e) => setForm({ ...form, eventId: e.target.value })} className={SPORTS_UI.select}>
                      <option value="">Select Event</option>
                      {events.map((ev) => <option key={ev.eventId} value={ev.eventId}>{ev.eventName}</option>)}
                    </select>
                  ) : (
                    <select value={form.timetableId} onChange={(e) => setForm({ ...form, timetableId: e.target.value })} className={SPORTS_UI.select}>
                      <option value="">Select Timetable Slot</option>
                      {timetables.map((tt) => <option key={tt.timetableId} value={tt.timetableId}>{tt.sportName} ({tt.dayOfWeek} {tt.startTime})</option>)}
                    </select>
                  )}
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Incident Date <span className="text-rose-500">*</span></label>
                  <input type="date" value={form.incidentDate} onChange={(e) => setForm({ ...form, incidentDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} required />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Incident Time</label>
                  <input type="time" value={form.incidentTime} onChange={(e) => setForm({ ...form, incidentTime: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Injury Type <span className="text-rose-500">*</span></label>
                  <SearchableSelect
                    options={[...INJURY_TYPES]}
                    value={form.injuryType}
                    onChange={(val) =>
                      setForm((prev) => ({
                        ...prev,
                        injuryType: val,
                        customInjuryType: val === 'Other' ? prev.customInjuryType : '',
                      }))
                    }
                    placeholder="Select or type Injury Type..."
                    searchPlaceholder="Search or type custom injury type..."
                    allowCustom
                  />
                  {form.injuryType === 'Other' && (
                    <input
                      type="text"
                      value={form.customInjuryType}
                      onChange={(e) => setForm({ ...form, customInjuryType: e.target.value })}
                      placeholder="Specify custom injury type..."
                      className={`${SPORTS_UI.input} mt-2`}
                      required
                    />
                  )}
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Severity</label>
                  <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as any })} className={SPORTS_UI.select} required>
                    <option value="">Select Severity</option>
                    {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Recovery Status</label>
                  <select value={form.recoveryStatus} onChange={(e) => setForm({ ...form, recoveryStatus: e.target.value as any })} className={SPORTS_UI.select} required>
                    <option value="">Select Recovery Status</option>
                    {RECOVERY_STATUSES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className={SPORTS_UI.label}>Injury Description <span className="text-rose-500">*</span></label>
                <textarea rows={2} value={form.injuryDescription} onChange={(e) => setForm({ ...form, injuryDescription: e.target.value })} placeholder="Describe how the injury occurred and affected area..." className={SPORTS_UI.input} required />
              </div>

              <div className={`${SPORTS_UI.subPanel} space-y-2`}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={form.firstAidProvided} onChange={(e) => setForm({ ...form, firstAidProvided: e.target.checked })} className="rounded cursor-pointer" />
                    <span>First Aid Provided</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={form.hospitalReferral} onChange={(e) => setForm({ ...form, hospitalReferral: e.target.checked })} className="rounded cursor-pointer" />
                    <span>Hospital Referral Required</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={form.parentNotified} onChange={(e) => setForm({ ...form, parentNotified: e.target.checked })} className="rounded cursor-pointer" />
                    <span>Parent / Guardian Notified</span>
                  </label>
                </div>
                {!editingItem && (
                  <p className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                    When saved, the injured student&apos;s parent/guardian will be notified automatically via Email, SMS, and SMS Portal.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className={SPORTS_UI.label}>First Aid Details</label>
                  <input type="text" value={form.firstAidDetails} onChange={(e) => setForm({ ...form, firstAidDetails: e.target.value })} placeholder="Ice pack, bandage, rest..." className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Hospital / Doctor Details</label>
                  <input type="text" value={form.hospitalDetails} onChange={(e) => setForm({ ...form, hospitalDetails: e.target.value })} placeholder="Clinic / Hospital name if referred" className={SPORTS_UI.input} />
                </div>
              </div>

              <div>
                <label className={SPORTS_UI.label}>Follow-up Remarks</label>
                <input type="text" value={form.followUpRemarks} onChange={(e) => setForm({ ...form, followUpRemarks: e.target.value })} placeholder="Medical clearance notes, rest period..." className={SPORTS_UI.input} />
              </div>

              <div className={SPORTS_UI.modalFooter}>
                <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
                  {saving ? 'Saving...' : editingItem ? 'Update Incident' : 'Save Incident'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingItem}
        title="Delete Incident Record"
        message={`Delete safety incident record "${deletingItem?.incidentCode}"?`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
};
