import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar, Plus, Search, Edit2, Trash2, Users, MapPin, Clock, Download, UserPlus, X
} from 'lucide-react';
import {
  EventParticipantDto,
  SportDisciplineDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsTeamDto,
  addEventParticipantApi,
  createSportsEventApi,
  deleteSportsEventApi,
  fetchEventParticipantsApi,
  fetchSportsEventsApi,
  fetchSportsTeamsApi,
  removeEventParticipantApi,
  updateEventParticipantAttendanceApi,
  updateSportsEventApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { TimeInput } from '../../common/TimeInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { exportToExcel } from '../../../utils/excelExport';

interface SportsEventsTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canManage: boolean;
  canRegisterParticipant: boolean;
  onChanged?: () => void;
}

const LEVELS = ['Intra-School', 'Inter-School', 'District', 'State', 'National'] as const;
const EVENT_TYPES = ['Sports Day', 'Tournament', 'Competition'] as const;

export const SportsEventsTab: React.FC<SportsEventsTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
  canManage,
  canRegisterParticipant,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsEventDto[]>([]);
  const [teams, setTeams] = useState<SportsTeamDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SportsEventDto | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<SportsEventDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Participants & Fixtures drawer/modal
  const [participantEvent, setParticipantEvent] = useState<SportsEventDto | null>(null);
  const [participants, setParticipants] = useState<EventParticipantDto[]>([]);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [pType, setPType] = useState<'Individual' | 'Team'>('Individual');
  const [pStudentId, setPStudentId] = useState('');
  const [pTeamId, setPTeamId] = useState('');
  const [pRound, setPRound] = useState('Round 1 / Heats');
  const [pRemarks, setPRemarks] = useState('');

  const [form, setForm] = useState({
    eventName: '',
    academicYear: academicYear || lookups.academicYears[0] || '2026-27',
    eventType: 'Tournament' as 'Sports Day' | 'Tournament' | 'Competition',
    sportId: '',
    competitionLevel: 'Intra-School' as 'Intra-School' | 'Inter-School' | 'District' | 'State' | 'National',
    eventDate: new Date().toISOString().split('T')[0],
    startTime: '09:00',
    endTime: '16:00',
    venue: 'Main Sports Ground',
    eligibleClasses: [] as string[],
    genderCategory: 'Both' as 'Boys' | 'Girls' | 'Both',
    ageCategory: 'Open / U-17',
    maxParticipants: '100',
    registrationStartDate: new Date().toISOString().split('T')[0],
    registrationDeadline: '',
    eventCoordinator: '',
    assignedCoachId: '',
    eventDescription: '',
    eventStatus: 'Upcoming' as 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [evRes, tmRes] = await Promise.all([
        fetchSportsEventsApi({
          academicYear: ayFilter,
          sportId: sportFilter ? Number(sportFilter) : undefined,
          level: levelFilter,
          status: statusFilter,
          search,
          branch,
          page,
          pageSize,
        }),
        fetchSportsTeamsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 200 }),
      ]);
      setItems(Array.isArray(evRes?.data) ? evRes.data : []);
      setTotal(Number(evRes?.total || 0));
      setTeams(Array.isArray(tmRes?.data) ? tmRes.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sports events.', 'error');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, levelFilter, statusFilter, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const sportOptions = useMemo(
    () => disciplines.map((d) => ({ value: String(d.sportId), label: d.sportName })),
    [disciplines],
  );

  const coachOptions = useMemo(
    () => coaches.map((c) => ({ value: String(c.coachId), label: `${c.coachName} (${c.designation})` })),
    [coaches],
  );

  const studentOptions = useMemo(
    () =>
      lookups.students.map((s) => ({
        value: String(s.studentId),
        label: `${s.studentName} (${s.admissionNumber}) - ${s.className} ${s.sectionName}`,
      })),
    [lookups.students],
  );

  const openCreate = () => {
    setEditingEvent(null);
    setFormError(null);
    setForm({
      eventName: '',
      academicYear: ayFilter || academicYear || lookups.academicYears[0] || '2026-27',
      eventType: 'Tournament',
      sportId: disciplines[0] ? String(disciplines[0].sportId) : '',
      competitionLevel: 'Intra-School',
      eventDate: new Date().toISOString().split('T')[0],
      startTime: '09:00',
      endTime: '16:00',
      venue: 'Main Sports Ground',
      eligibleClasses: [],
      genderCategory: 'Both',
      ageCategory: 'Open',
      maxParticipants: '100',
      registrationStartDate: new Date().toISOString().split('T')[0],
      registrationDeadline: '',
      eventCoordinator: '',
      assignedCoachId: '',
      eventDescription: '',
      eventStatus: 'Upcoming',
    });
    setIsModalOpen(true);
  };

  const openEdit = (ev: SportsEventDto) => {
    setEditingEvent(ev);
    setFormError(null);
    setForm({
      eventName: ev.eventName,
      academicYear: ev.academicYear,
      eventType: ev.eventType,
      sportId: String(ev.sportId),
      competitionLevel: ev.competitionLevel,
      eventDate: ev.eventDate ? String(ev.eventDate).split('T')[0] : '',
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '16:00',
      venue: ev.venue || '',
      eligibleClasses: ev.eligibleClasses || [],
      genderCategory: ev.genderCategory || 'Both',
      ageCategory: ev.ageCategory || '',
      maxParticipants: String(ev.maxParticipants || 100),
      registrationStartDate: ev.registrationStartDate ? String(ev.registrationStartDate).split('T')[0] : '',
      registrationDeadline: ev.registrationDeadline ? String(ev.registrationDeadline).split('T')[0] : '',
      eventCoordinator: ev.eventCoordinator || '',
      assignedCoachId: ev.assignedCoachId ? String(ev.assignedCoachId) : '',
      eventDescription: ev.eventDescription || '',
      eventStatus: ev.eventStatus,
    });
    setIsModalOpen(true);
  };

  const toggleEligibleClass = (cls: string) => {
    setForm((prev) => ({
      ...prev,
      eligibleClasses: prev.eligibleClasses.includes(cls)
        ? prev.eligibleClasses.filter((c) => c !== cls)
        : [...prev.eligibleClasses, cls],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.eventName.trim()) {
      setFormError('Event name is required.');
      return;
    }
    if (!form.sportId) {
      setFormError('Please select a sport.');
      return;
    }
    if (!form.eventDate) {
      setFormError('Event date is required.');
      return;
    }
    if (
      form.registrationStartDate &&
      form.registrationDeadline &&
      form.registrationDeadline < form.registrationStartDate
    ) {
      setFormError('Registration deadline cannot be earlier than registration start date.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        eventName: form.eventName.trim(),
        academicYear: form.academicYear,
        eventType: form.eventType,
        sportId: Number(form.sportId),
        competitionLevel: form.competitionLevel,
        eventDate: form.eventDate,
        startTime: form.startTime,
        endTime: form.endTime,
        venue: form.venue.trim(),
        eligibleClasses: form.eligibleClasses,
        genderCategory: form.genderCategory,
        ageCategory: form.ageCategory.trim() || null,
        maxParticipants: Number(form.maxParticipants) || 100,
        registrationStartDate: form.registrationStartDate || null,
        registrationDeadline: form.registrationDeadline || null,
        eventCoordinator: form.eventCoordinator.trim() || null,
        assignedCoachId: form.assignedCoachId ? Number(form.assignedCoachId) : null,
        eventDescription: form.eventDescription.trim() || null,
        eventStatus: form.eventStatus,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      if (editingEvent) {
        await updateSportsEventApi(editingEvent.eventId, payload);
        addToast('Event updated successfully.', 'success');
      } else {
        await createSportsEventApi(payload);
        addToast('Sports event created.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingEvent) return;
    setSaving(true);
    try {
      await deleteSportsEventApi(deletingEvent.eventId);
      addToast('Event deleted.', 'success');
      setDeletingEvent(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete event.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openParticipantsModal = async (ev: SportsEventDto) => {
    setParticipantEvent(ev);
    setPType('Individual');
    setPStudentId('');
    setPTeamId('');
    setPRound('Round 1 / Heats');
    setPRemarks('');
    setLoadingParticipants(true);
    try {
      const res = await fetchEventParticipantsApi(ev.eventId);
      setParticipants(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load participant list.', 'error');
    } finally {
      setLoadingParticipants(false);
    }
  };

  const isPastDeadline = (ev: SportsEventDto) => {
    if (!ev.registrationDeadline) return false;
    const deadline = new Date(ev.registrationDeadline);
    deadline.setHours(23, 59, 59, 999);
    return new Date() > deadline;
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!participantEvent) return;

    if (pType === 'Individual' && !pStudentId) {
      addToast('Please select a student.', 'warning');
      return;
    }
    if (pType === 'Team' && !pTeamId) {
      addToast('Please select a team.', 'warning');
      return;
    }

    try {
      await addEventParticipantApi(participantEvent.eventId, {
        participantType: pType,
        studentId: pType === 'Individual' ? Number(pStudentId) : null,
        teamId: pType === 'Team' ? Number(pTeamId) : null,
        matchRound: pRound.trim() || null,
        remarks: pRemarks.trim() || null,
      });
      addToast('Participant registered to event.', 'success');
      setPStudentId('');
      setPTeamId('');
      setPRemarks('');
      const res = await fetchEventParticipantsApi(participantEvent.eventId);
      setParticipants(Array.isArray(res?.data) ? res.data : []);
      await loadData();
    } catch (err: any) {
      addToast(err?.message || 'Registration failed.', 'error');
    }
  };

  const handleAttendanceUpdate = async (participantId: number, status: string) => {
    if (!participantEvent) return;
    try {
      await updateEventParticipantAttendanceApi(participantEvent.eventId, participantId, status);
      setParticipants((prev) =>
        prev.map((p) => (p.participantId === participantId ? { ...p, attendanceStatus: status } : p)),
      );
      addToast(`Marked ${status}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to update event attendance.', 'error');
    }
  };

  const handleRemoveParticipant = async (participantId: number) => {
    if (!participantEvent) return;
    try {
      await removeEventParticipantApi(participantEvent.eventId, participantId);
      setParticipants((prev) => prev.filter((p) => p.participantId !== participantId));
      addToast('Participant removed.', 'success');
      await loadData();
    } catch (err: any) {
      addToast(err?.message || 'Failed to remove participant.', 'error');
    }
  };

  const exportParticipantList = () => {
    if (!participantEvent || participants.length === 0) return;
    const rows = participants.map((p, idx) => ({
      'S.No': idx + 1,
      Type: p.participantType,
      Name: p.participantType === 'Team' ? p.teamName : p.studentName,
      'Admission No': p.admissionNumber || '-',
      Class: p.className || '-',
      'Match / Round / Heat': p.matchRound || '-',
      'Registered Date': formatToDDMMYYYY(p.registrationDate),
      Attendance: p.attendanceStatus,
      Remarks: p.remarks || '',
    }));
    exportToExcel(rows, `${participantEvent.eventCode}_Participants`, 'Participants');
  };

  const statusColor = (status: string) => {
    if (status === 'Upcoming') return 'bg-blue-50 text-blue-700 border-blue-200';
    if (status === 'Ongoing') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (status === 'Completed') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    return 'bg-red-50 text-red-700 border-red-200';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search event, venue, code..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <select
            value={ayFilter}
            onChange={(e) => { setAyFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            value={sportFilter}
            onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Sports</option>
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
            ))}
          </select>
          <select
            value={levelFilter}
            onChange={(e) => { setLevelFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Levels</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Statuses</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Ongoing">Ongoing</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>

        {canManage && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" /> Create Event
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Sports Events..." />
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 dark:text-white">No Sports Events Found</h3>
          <p className="text-xs text-slate-500 mt-1">Schedule Sports Day, inter-school tournaments, matches, and fixtures.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((ev) => (
              <div
                key={ev.eventId}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between shadow-sm"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {ev.eventCode}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                          {ev.competitionLevel}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">{ev.eventName}</h4>
                      <p className="text-xs text-slate-500">{ev.sportName} • {ev.eventType} • {ev.genderCategory}</p>
                    </div>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusColor(ev.eventStatus)}`}>
                      {ev.eventStatus}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{formatToDDMMYYYY(ev.eventDate)}</span>
                      <Clock className="w-3.5 h-3.5 text-blue-500 ml-2" />
                      <span>{ev.startTime} - {ev.endTime}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-rose-500" />
                      <span className="truncate">{ev.venue}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <Users className="w-3.5 h-3.5" /> Participants
                      </span>
                      <span className="font-bold text-slate-800 dark:text-white">
                        {ev.participantsCount} / {ev.maxParticipants}
                      </span>
                    </div>
                    {ev.registrationDeadline && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Reg. Deadline</span>
                        <span className={isPastDeadline(ev) ? 'text-red-600 font-semibold' : 'text-slate-700 dark:text-slate-300'}>
                          {formatToDDMMYYYY(ev.registrationDeadline)}{isPastDeadline(ev) ? ' (Closed)' : ''}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => openParticipantsModal(ev)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300 rounded-xl transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" /> Participants & Fixtures
                  </button>
                  {canManage && (
                    <>
                      <button
                        onClick={() => openEdit(ev)}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-xl"
                        title="Edit Event"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingEvent(ev)}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-xl"
                        title="Delete Event"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Pagination
            currentPage={page}
            totalItems={total}
            itemsPerPage={pageSize}
            onPageChange={setPage}
            label="events"
          />
        </>
      )}

      {/* Participants, Fixtures & Event Attendance Modal */}
      {participantEvent && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {participantEvent.eventName} — Participants & Match Fixtures
                </h3>
                <p className="text-xs text-slate-500">
                  {participantEvent.sportName} • {formatToDDMMYYYY(participantEvent.eventDate)} • {participantEvent.venue}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {participants.length > 0 && (
                  <button
                    onClick={exportParticipantList}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 rounded-xl"
                  >
                    <Download className="w-3.5 h-3.5" /> Export List
                  </button>
                )}
                <button onClick={() => setParticipantEvent(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {canRegisterParticipant && (
                <form onSubmit={handleAddParticipant} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Register Individual / Team & Assign Fixture
                    </h4>
                    {isPastDeadline(participantEvent) && (
                      <span className="text-[11px] font-semibold text-red-600">
                        Registration deadline ({formatToDDMMYYYY(participantEvent.registrationDeadline!)}) has passed
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Type</label>
                      <select
                        value={pType}
                        onChange={(e) => setPType(e.target.value as any)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        <option value="Individual">Individual Student</option>
                        <option value="Team">Team / Squad</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">
                        {pType === 'Individual' ? 'Student *' : 'Team *'}
                      </label>
                      {pType === 'Individual' ? (
                        <SearchableSelect
                          options={studentOptions}
                          value={pStudentId}
                          onChange={setPStudentId}
                          placeholder="Search student..."
                        />
                      ) : (
                        <select
                          value={pTeamId}
                          onChange={(e) => setPTeamId(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="">-- Select Team --</option>
                          {teams
                            .filter((t) => t.sportId === participantEvent.sportId)
                            .map((t) => (
                              <option key={t.teamId} value={t.teamId}>
                                {t.teamName} ({t.teamCode})
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Match / Round / Heat</label>
                      <input
                        type="text"
                        value={pRound}
                        onChange={(e) => setPRound(e.target.value)}
                        placeholder="e.g. Quarter-Final Match 1"
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={pRemarks}
                      onChange={(e) => setPRemarks(e.target.value)}
                      placeholder="Optional fixture notes / lane / court..."
                      className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      disabled={isPastDeadline(participantEvent)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Add Participant
                    </button>
                  </div>
                </form>
              )}

              {loadingParticipants ? (
                <LoadingSpinner text="Loading participants..." />
              ) : participants.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">No participants registered for this event yet.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                      <tr>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5">Participant / Team</th>
                        <th className="px-3 py-2.5">Class / Adm No</th>
                        <th className="px-3 py-2.5">Match / Round</th>
                        <th className="px-3 py-2.5">Event Attendance</th>
                        {canManage && <th className="px-3 py-2.5 text-right">Remove</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {participants.map((p) => (
                        <tr key={p.participantId}>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              p.participantType === 'Team' ? 'bg-indigo-50 text-indigo-700' : 'bg-blue-50 text-blue-700'
                            }`}>{p.participantType}</span>
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                            {p.participantType === 'Team' ? p.teamName : p.studentName}
                          </td>
                          <td className="px-3 py-2 text-slate-500">
                            {p.participantType === 'Individual' ? `${p.className || ''} (${p.admissionNumber || ''})` : 'Squad Entry'}
                          </td>
                          <td className="px-3 py-2">{p.matchRound || '—'}</td>
                          <td className="px-3 py-2">
                            {canManage ? (
                              <select
                                value={p.attendanceStatus}
                                onChange={(e) => handleAttendanceUpdate(p.participantId, e.target.value)}
                                className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                              >
                                <option value="Registered">Registered</option>
                                <option value="Present">Present</option>
                                <option value="Absent">Absent</option>
                              </select>
                            ) : (
                              <span>{p.attendanceStatus}</span>
                            )}
                          </td>
                          {canManage && (
                            <td className="px-3 py-2 text-right">
                              <button
                                onClick={() => handleRemoveParticipant(p.participantId)}
                                className="p-1 text-red-500 hover:bg-red-50 rounded-lg"
                              >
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
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Create / Edit Event Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[92vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingEvent ? `Edit Event — ${editingEvent.eventCode}` : 'Create Sports Event / Competition'}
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

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Event Name *</label>
                  <input
                    type="text"
                    value={form.eventName}
                    onChange={(e) => setForm({ ...form, eventName: e.target.value })}
                    placeholder="e.g. Annual Inter-House Athletics Meet 2026"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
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
                  <label className="block text-xs font-semibold mb-1">Event Type</label>
                  <select
                    value={form.eventType}
                    onChange={(e) => setForm({ ...form, eventType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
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
                  <label className="block text-xs font-semibold mb-1">Competition Level</label>
                  <select
                    value={form.competitionLevel}
                    onChange={(e) => setForm({ ...form, competitionLevel: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Event Date *</label>
                  <DateInput value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Start Time</label>
                  <TimeInput value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End Time</label>
                  <TimeInput value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Venue / Ground *</label>
                  <input
                    type="text"
                    value={form.venue}
                    onChange={(e) => setForm({ ...form, venue: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Gender Category</label>
                  <select
                    value={form.genderCategory}
                    onChange={(e) => setForm({ ...form, genderCategory: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Both">Both</option>
                    <option value="Boys">Boys</option>
                    <option value="Girls">Girls</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Age Category</label>
                  <input
                    type="text"
                    value={form.ageCategory}
                    onChange={(e) => setForm({ ...form, ageCategory: e.target.value })}
                    placeholder="e.g. U-14 / U-17"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Max Participants</label>
                  <input
                    type="number"
                    min={1}
                    value={form.maxParticipants}
                    onChange={(e) => setForm({ ...form, maxParticipants: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Registration Start Date</label>
                  <DateInput
                    value={form.registrationStartDate}
                    onChange={(e) => setForm({ ...form, registrationStartDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Registration Deadline</label>
                  <DateInput
                    value={form.registrationDeadline}
                    onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Event Coordinator</label>
                  <input
                    type="text"
                    value={form.eventCoordinator}
                    onChange={(e) => setForm({ ...form, eventCoordinator: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Assigned Coach</label>
                  <SearchableSelect
                    options={coachOptions}
                    value={form.assignedCoachId}
                    onChange={(val) => setForm({ ...form, assignedCoachId: val })}
                    placeholder="Select coach"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Event Status</label>
                  <select
                    value={form.eventStatus}
                    onChange={(e) => setForm({ ...form, eventStatus: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Upcoming">Upcoming</option>
                    <option value="Ongoing">Ongoing</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Eligible Classes (Multi-select)</label>
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 max-h-28 overflow-y-auto">
                  {lookups.classes.map((cl) => {
                    const active = form.eligibleClasses.includes(cl.className);
                    return (
                      <button
                        type="button"
                        key={cl.classId}
                        onClick={() => toggleEligibleClass(cl.className)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {cl.className}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Event Description / Rules</label>
                <textarea
                  rows={2}
                  value={form.eventDescription}
                  onChange={(e) => setForm({ ...form, eventDescription: e.target.value })}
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
                  {saving ? 'Saving...' : editingEvent ? 'Update Event' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingEvent}
        title="Delete Sports Event"
        message={`Are you sure you want to delete "${deletingEvent?.eventName}"?`}
        confirmLabel="Delete Event"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingEvent(null)}
      />
    </div>
  );
};
