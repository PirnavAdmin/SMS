import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar, Plus, Search, Edit2, Trash2, Users, MapPin, Clock, Download, UserPlus, Trophy, Swords, X, CheckCircle2
} from 'lucide-react';
import {
  CompetitionMatchDto,
  EventParticipantDto,
  SportDisciplineDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsRegistrationDto,
  SportsTeamDto,
  addEventParticipantApi,
  createCompetitionMatchApi,
  createSportsEventApi,
  deleteCompetitionMatchApi,
  deleteSportsEventApi,
  fetchCompetitionMatchesApi,
  fetchEventParticipantsApi,
  fetchSportsEventsApi,
  fetchSportsRegistrationsApi,
  fetchSportsTeamsApi,
  getClassOrderRank,
  getLocalTodayIso,
  removeEventParticipantApi,
  sortClassesAscending,
  updateCompetitionMatchApi,
  updateEventParticipantAttendanceApi,
  updateSportsEventApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { TimeInput, timeToMinutes } from '../../common/TimeInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { exportToExcel } from '../../../utils/excelExport';
import { SPORTS_UI } from './sportsStyles';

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
  const [viewerRegistrations, setViewerRegistrations] = useState<SportsRegistrationDto[]>([]);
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

  // Participants modal
  const [participantEvent, setParticipantEvent] = useState<SportsEventDto | null>(null);
  const [participants, setParticipants] = useState<EventParticipantDto[]>([]);
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [submittingParticipant, setSubmittingParticipant] = useState(false);
  const [pStudentId, setPStudentId] = useState('');
  const [pRound, setPRound] = useState('');
  const [pRemarks, setPRemarks] = useState('');

  // Inter-School Competition Fixtures & Matches modal
  const [matchesEvent, setMatchesEvent] = useState<SportsEventDto | null>(null);
  const [matches, setMatches] = useState<CompetitionMatchDto[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [editingMatch, setEditingMatch] = useState<CompetitionMatchDto | null>(null);
  const [matchForm, setMatchForm] = useState({
    matchTitle: '',
    matchRound: '',
    opponentSchool: '',
    opponentDetails: '',
    teamId: '',
    matchDate: getLocalTodayIso(),
    matchTime: '',
    venue: '',
    teamScore: '',
    opponentScore: '',
    winnerName: '',
    runnerUpName: '',
    status: 'Scheduled' as CompetitionMatchDto['status'],
    remarks: '',
  });

  const [form, setForm] = useState({
    eventName: '',
    academicYear: '',
    eventType: '',
    sportId: '',
    competitionLevel: '' as '' | 'Intra-School' | 'Inter-School' | 'District' | 'State' | 'National',
    participantType: '' as '' | 'Individual' | 'Team',
    eventDate: '',
    startTime: '',
    endTime: '',
    venue: '',
    eligibleClasses: [] as string[],
    genderCategory: '' as '' | 'Boys' | 'Girls' | 'Both',
    ageCategory: '',
    maxParticipants: '',
    registrationStartDate: '',
    registrationDeadline: '',
    participatingSchoolsText: '',
    winnerName: '',
    runnerUpName: '',
    assignedCoachId: '',
    eventDescription: '',
    eventStatus: '' as '' | 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled',
  });

  useEffect(() => {
    setAyFilter(academicYear || '');
  }, [academicYear]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [evRes, tmRes, regRes] = await Promise.all([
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
        !canManage
          ? fetchSportsRegistrationsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 200 })
          : Promise.resolve(null),
      ]);
      setItems(Array.isArray(evRes?.data) ? evRes.data : []);
      setTotal(Number(evRes?.total ?? (Array.isArray(evRes?.data) ? evRes.data.length : 0)));
      setTeams(Array.isArray(tmRes?.data) ? tmRes.data : []);
      if (regRes && Array.isArray(regRes?.data)) {
        setViewerRegistrations(regRes.data);
      } else if (canManage) {
        setViewerRegistrations([]);
      }
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sports events.', 'error');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, levelFilter, statusFilter, search, branch, page, addToast, canManage]);

  useEffect(() => {
    loadData();
    const onRegSync = () => loadData();
    window.addEventListener('sports_registrations_updated', onRegSync);
    window.addEventListener('sports_events_updated', onRegSync);
    return () => {
      window.removeEventListener('sports_registrations_updated', onRegSync);
      window.removeEventListener('sports_events_updated', onRegSync);
    };
  }, [loadData]);

  const viewerRegStatusByEventId = useMemo(() => {
    const map = new Map<number, SportsRegistrationDto>();
    for (const r of viewerRegistrations) {
      if (r.eventId && !map.has(r.eventId)) {
        map.set(r.eventId, r);
      }
    }
    return map;
  }, [viewerRegistrations]);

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
      academicYear: '',
      eventType: '',
      sportId: '',
      competitionLevel: '',
      participantType: '',
      eventDate: '',
      startTime: '',
      endTime: '',
      venue: '',
      eligibleClasses: [],
      genderCategory: '',
      ageCategory: '',
      maxParticipants: '',
      registrationStartDate: '',
      registrationDeadline: '',
      participatingSchoolsText: '',
      winnerName: '',
      runnerUpName: '',
      assignedCoachId: '',
      eventDescription: '',
      eventStatus: '',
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
      participantType: ev.participantType === 'Team' ? 'Team' : 'Individual',
      eventDate: ev.eventDate ? String(ev.eventDate).split('T')[0] : '',
      startTime: ev.startTime || '',
      endTime: ev.endTime || '',
      venue: ev.venue || '',
      eligibleClasses: ev.eligibleClasses || [],
      genderCategory: ev.genderCategory || '',
      ageCategory: ev.ageCategory || '',
      maxParticipants: ev.maxParticipants ? String(ev.maxParticipants) : '',
      registrationStartDate: ev.registrationStartDate ? String(ev.registrationStartDate).split('T')[0] : '',
      registrationDeadline: ev.registrationDeadline ? String(ev.registrationDeadline).split('T')[0] : '',
      participatingSchoolsText: (ev.participatingSchools || []).join(', '),
      winnerName: ev.winnerName || '',
      runnerUpName: ev.runnerUpName || '',
      assignedCoachId: ev.assignedCoachId ? String(ev.assignedCoachId) : '',
      eventDescription: ev.eventDescription || '',
      eventStatus: ev.eventStatus,
    });
    setIsModalOpen(true);
  };

  const sortedClasses = useMemo(
    () => sortClassesAscending(lookups.classes),
    [lookups.classes],
  );

  const toggleEligibleClass = (cls: string) => {
    setForm((prev) => ({
      ...prev,
      eligibleClasses: prev.eligibleClasses.includes(cls)
        ? prev.eligibleClasses.filter((c) => c !== cls)
        : [...prev.eligibleClasses, cls].sort((a, b) => {
            const diff = getClassOrderRank(a) - getClassOrderRank(b);
            return diff !== 0 ? diff : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
          }),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!form.eventName.trim()) {
      setFormError('Event name is required.');
      return;
    }
    if (!form.academicYear) {
      setFormError('Please select Academic Year.');
      return;
    }
    if (!form.eventType.trim() || !form.competitionLevel || !form.participantType || !form.eventStatus) {
      setFormError('Please select or enter Event Type, Event Format (Individual / Team), Competition Level, and Event Status.');
      return;
    }
    if (form.eventType.trim().length > 40) {
      setFormError('Event Type must be 40 characters or fewer.');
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
    if (form.startTime && form.endTime) {
      const startMinutes = timeToMinutes(form.startTime);
      const endMinutes = timeToMinutes(form.endTime);
      if (startMinutes < 0 || endMinutes < 0) {
        setFormError('Please enter valid Start Time and End Time (e.g., 11:00 AM).');
        return;
      }
      if (endMinutes <= startMinutes) {
        setFormError('Event end time must be after start time.');
        return;
      }
    }
    if (form.registrationStartDate && form.registrationDeadline && form.registrationDeadline < form.registrationStartDate) {
      setFormError('Registration deadline cannot be earlier than registration start date.');
      return;
    }
    if (form.registrationDeadline && form.registrationDeadline > form.eventDate) {
      setFormError('Registration deadline cannot be after the event date.');
      return;
    }

    setSaving(true);
    try {
      const participatingSchools = form.participatingSchoolsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        eventName: form.eventName.trim(),
        academicYear: form.academicYear,
        eventType: form.eventType.trim(),
        sportId: Number(form.sportId),
        competitionLevel: form.competitionLevel,
        participantType: form.participantType,
        eventDate: form.eventDate,
        startTime: form.startTime,
        endTime: form.endTime,
        venue: form.venue.trim(),
        eligibleClasses: form.eligibleClasses,
        genderCategory: form.genderCategory || 'Both',
        ageCategory: form.ageCategory.trim() || null,
        maxParticipants: form.maxParticipants ? Number(form.maxParticipants) : 100,
        registrationStartDate: form.registrationStartDate || null,
        registrationDeadline: form.registrationDeadline || null,
        participatingSchools,
        winnerName: form.winnerName.trim() || null,
        runnerUpName: form.runnerUpName.trim() || null,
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
        window.dispatchEvent(new CustomEvent('circulars_updated'));
        window.dispatchEvent(new CustomEvent('notifications_updated'));
      }
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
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
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
      setDeletingEvent(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete event.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const eligibleStudentOptions = useMemo(() => {
    const eligible = Array.isArray(participantEvent?.eligibleClasses)
      ? participantEvent!.eligibleClasses.map((c) => c.trim().toLowerCase()).filter(Boolean)
      : [];
    const filtered = eligible.length > 0
      ? lookups.students.filter((s) => eligible.includes((s.className || '').trim().toLowerCase()))
      : lookups.students;
    return filtered.map((s) => ({
      value: String(s.studentId),
      label: `${s.studentName} (${s.admissionNumber}) - ${s.className} ${s.sectionName}`,
    }));
  }, [lookups.students, participantEvent]);

  const isAlreadyRegisteredSelection = useMemo(() => {
    if (!participantEvent) return false;
    const targetStudentId = Number(pStudentId || 0);
    if (!targetStudentId) return false;
    return participants.some(
      (p) =>
        p.participantType === 'Individual' &&
        Number(p.studentId || 0) === targetStudentId &&
        p.approvalStatus !== 'Rejected',
    );
  }, [participantEvent, pStudentId, participants]);

  const openParticipantsModal = useCallback(async (ev: SportsEventDto) => {
    setParticipantEvent(ev);
    const eligible = Array.isArray(ev.eligibleClasses)
      ? ev.eligibleClasses.map((c) => c.trim().toLowerCase()).filter(Boolean)
      : [];
    const matchingStudents = eligible.length > 0
      ? lookups.students.filter((s) => eligible.includes((s.className || '').trim().toLowerCase()))
      : lookups.students;
    setPStudentId(!canManage && matchingStudents.length === 1 ? String(matchingStudents[0].studentId) : '');
    setPRound('');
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
  }, [addToast, canManage, lookups.students]);

  const isOutsideRegWindow = (ev: SportsEventDto) => {
    const today = getLocalTodayIso();
    const start = ev.registrationStartDate ? String(ev.registrationStartDate).split('T')[0] : '';
    const deadline = ev.registrationDeadline ? String(ev.registrationDeadline).split('T')[0] : '';
    if (start && today < start) return `Opens ${formatToDDMMYYYY(start)}`;
    if (deadline && today > deadline) return `Closed ${formatToDDMMYYYY(deadline)}`;
    return null;
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!participantEvent || submittingParticipant || isAlreadyRegisteredSelection) return;
    if (!pStudentId) {
      addToast('Please select a student.', 'warning');
      return;
    }

    setSubmittingParticipant(true);
    try {
      const addRes = await addEventParticipantApi(participantEvent.eventId, {
        participantType: 'Individual',
        studentId: Number(pStudentId),
        teamId: null,
        matchRound: pRound.trim() || null,
        remarks: pRemarks.trim() || null,
      });
      addToast(addRes?.message || 'Participant registered to event.', 'success');
      window.dispatchEvent(new CustomEvent('sports_registrations_updated'));
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
      if (canManage || eligibleStudentOptions.length !== 1) {
        setPStudentId('');
      }
      setPRemarks('');
      const res = await fetchEventParticipantsApi(participantEvent.eventId);
      setParticipants(Array.isArray(res?.data) ? res.data : []);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Registration failed.', 'error');
    } finally {
      setSubmittingParticipant(false);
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

  const handleRemoveParticipant = async (participantId: number, registrationId?: number) => {
    if (!participantEvent) return;
    try {
      const res = await removeEventParticipantApi(participantEvent.eventId, participantId, registrationId);
      setParticipants((prev) =>
        prev.filter((p) =>
          participantId > 0
            ? p.participantId !== participantId
            : p.registrationId !== registrationId,
        ),
      );
      if (participantId > 0) {
        setParticipantEvent((prev) =>
          prev ? { ...prev, participantsCount: Math.max(0, (prev.participantsCount || 0) - 1) } : prev,
        );
      }
      addToast(res?.message || 'Unregistered from event.', 'success');
      window.dispatchEvent(new CustomEvent('sports_registrations_updated'));
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to cancel registration.', 'error');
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
      'Match / Round': p.matchRound || '-',
      'Registered Date': formatToDDMMYYYY(p.registrationDate),
      Attendance: p.attendanceStatus,
      Remarks: p.remarks || '',
    }));
    exportToExcel(rows, `${participantEvent.eventCode}_Participants`, 'Participants');
  };

  const resetMatchForm = useCallback((ev: SportsEventDto) => {
    setMatchForm({
      matchTitle: `${ev.sportName} Match`,
      matchRound: '',
      opponentSchool: '',
      opponentDetails: '',
      teamId: '',
      matchDate: ev.eventDate ? String(ev.eventDate).split('T')[0] : getLocalTodayIso(),
      matchTime: ev.startTime || '',
      venue: ev.venue || '',
      teamScore: '',
      opponentScore: '',
      winnerName: '',
      runnerUpName: '',
      status: 'Scheduled',
      remarks: '',
    });
  }, []);

  // Competition Matches Handlers
  const openMatchesModal = async (ev: SportsEventDto) => {
    setMatchesEvent(ev);
    setEditingMatch(null);
    resetMatchForm(ev);
    setLoadingMatches(true);
    try {
      const res = await fetchCompetitionMatchesApi(ev.eventId);
      setMatches(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load competition matches.', 'error');
    } finally {
      setLoadingMatches(false);
    }
  };

  const handleSaveMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchesEvent || !matchForm.matchTitle.trim()) return;
    if (matchesEvent.competitionLevel === 'Intra-School' && matchForm.teamId && matchForm.opponentSchool) {
      const selectedTeam1 = teams.find((t) => String(t.teamId) === matchForm.teamId);
      if (selectedTeam1 && selectedTeam1.teamName === matchForm.opponentSchool) {
        addToast('Please select two different teams for an Intra-School match.', 'warning');
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        matchTitle: matchForm.matchTitle.trim(),
        matchRound: matchForm.matchRound.trim() || null,
        opponentSchool: matchForm.opponentSchool.trim() || null,
        opponentDetails: matchForm.opponentDetails.trim() || null,
        teamId: matchForm.teamId ? Number(matchForm.teamId) : null,
        matchDate: matchForm.matchDate || undefined,
        matchTime: matchForm.matchTime || null,
        venue: matchForm.venue.trim() || null,
        teamScore: matchForm.teamScore.trim() || null,
        opponentScore: matchForm.opponentScore.trim() || null,
        winnerName: matchForm.winnerName.trim() || null,
        runnerUpName: matchForm.runnerUpName.trim() || null,
        status: matchForm.status,
        remarks: matchForm.remarks.trim() || null,
      };
      if (editingMatch) {
        await updateCompetitionMatchApi(matchesEvent.eventId, editingMatch.matchId, payload);
        addToast('Match fixture updated.', 'success');
      } else {
        await createCompetitionMatchApi(matchesEvent.eventId, payload);
        addToast('Match fixture added.', 'success');
      }
      setEditingMatch(null);
      resetMatchForm(matchesEvent);
      const res = await fetchCompetitionMatchesApi(matchesEvent.eventId);
      setMatches(Array.isArray(res?.data) ? res.data : []);
      await loadData();
    } catch (err: any) {
      addToast(err?.message || 'Failed to save match.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMatch = async (matchId: number) => {
    if (!matchesEvent) return;
    try {
      await deleteCompetitionMatchApi(matchesEvent.eventId, matchId);
      setMatches((prev) => prev.filter((m) => m.matchId !== matchId));
      addToast('Fixture removed.', 'success');
      await loadData();
    } catch (err: any) {
      addToast(err?.message || 'Failed to remove fixture.', 'error');
    }
  };

  const statusVariant = (status: string): 'info' | 'warning' | 'success' | 'danger' => {
    if (status === 'Upcoming') return 'info';
    if (status === 'Ongoing') return 'warning';
    if (status === 'Completed') return 'success';
    return 'danger';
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
              placeholder="Search event, venue, code..."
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
          <select value={levelFilter} onChange={(e) => { setLevelFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Levels</option>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Statuses</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Ongoing">Ongoing</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>

        {canManage && (
          <button onClick={openCreate} className={SPORTS_UI.btnPrimary}>
            <Plus className="w-4 h-4" /> Create Event
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Sports Events..." />
      ) : items.length === 0 ? (
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <Calendar className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Sports Events Found</h3>
          <p className={SPORTS_UI.emptyText}>Schedule Sports Day, inter-school tournaments, opponent fixtures, and results.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((ev) => {
              const regClosedLabel = isOutsideRegWindow(ev);
              const myReg = !canManage ? viewerRegStatusByEventId.get(ev.eventId) : undefined;
              const isTeamEvent = ev.participantType === 'Team';
              return (
                <div key={ev.eventId} className={`${SPORTS_UI.card} p-4 sm:p-5 flex flex-col justify-between transition-all hover:shadow-md`}>
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={SPORTS_UI.codePill}>{ev.eventCode}</span>
                          <Badge size="sm" variant="purple">{ev.competitionLevel}</Badge>
                          <Badge size="sm" variant={isTeamEvent ? 'info' : 'neutral'}>{isTeamEvent ? 'Team' : 'Individual'}</Badge>
                          {myReg && (
                            <Badge
                              size="sm"
                              variant={
                                myReg.registrationStatus === 'Approved' ? 'success' :
                                myReg.registrationStatus === 'Rejected' ? 'danger' : 'warning'
                              }
                            >
                              My Status: {myReg.registrationStatus}
                            </Badge>
                          )}
                        </div>
                        <h4 className={`${SPORTS_UI.cardHeading} mt-2`}>{ev.eventName}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">{ev.sportName} • {ev.eventType} • {ev.genderCategory}</p>
                      </div>
                      <Badge variant={statusVariant(ev.eventStatus)} showDot>{ev.eventStatus}</Badge>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2 font-medium">
                        <Calendar className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>{formatToDDMMYYYY(ev.eventDate)}</span>
                        <Clock className="w-3.5 h-3.5 text-sky-500 ml-2 shrink-0" />
                        <span>{ev.startTime} - {ev.endTime}</span>
                      </div>
                      <div className="flex items-center gap-2 font-medium">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span className="truncate">{ev.venue}</span>
                      </div>
                      {ev.assignedCoachName && (
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400 font-medium">Coach Coordinator</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200">{ev.assignedCoachName}</span>
                        </div>
                      )}
                      {(ev.winnerName || ev.runnerUpName) && (
                        <div className="flex items-center justify-between text-[11px] text-amber-700 dark:text-amber-400">
                          <span className="flex items-center gap-1 font-semibold"><Trophy className="w-3 h-3" /> Winner</span>
                          <span className="font-bold">{ev.winnerName || '—'} {ev.runnerUpName ? `| 2nd: ${ev.runnerUpName}` : ''}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-500 dark:text-slate-400 font-medium">
                          {isTeamEvent ? 'Fixtures' : 'Participants'}
                        </span>
                        <span className="font-extrabold text-slate-900 dark:text-white">
                          {isTeamEvent
                            ? `${ev.matchesCount || 0} Fixtures`
                            : `${ev.participantsCount}/${ev.maxParticipants}`}
                        </span>
                      </div>
                      {ev.registrationDeadline && (
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400 font-medium">Reg. Window</span>
                          <span className={regClosedLabel ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-700 dark:text-slate-300 font-semibold'}>
                            {regClosedLabel || `Until ${formatToDDMMYYYY(ev.registrationDeadline)}`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5">
                    {isTeamEvent ? (
                      <button onClick={() => openMatchesModal(ev)} className={`${SPORTS_UI.btnSecondary} flex-1 py-1.5 px-2.5 text-sky-700 dark:text-sky-400`}>
                        <Swords className="w-3.5 h-3.5" /> Fixtures
                      </button>
                    ) : (
                      <button onClick={() => openParticipantsModal(ev)} className={`${SPORTS_UI.btnSecondary} flex-1 py-1.5 px-2.5 text-emerald-700 dark:text-emerald-400`}>
                        <Users className="w-3.5 h-3.5" /> Participants
                      </button>
                    )}
                    {canManage && (
                      <>
                        <button onClick={() => openEdit(ev)} className={SPORTS_UI.iconBtnEdit} title="Edit Event">
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => setDeletingEvent(ev)} className={SPORTS_UI.iconBtnDelete} title="Delete Event">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <Pagination currentPage={page} totalItems={total} itemsPerPage={pageSize} onPageChange={setPage} label="events" />
        </>
      )}

      {/* Participants Modal */}
      {participantEvent && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-4xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <div>
                <h3 className={SPORTS_UI.modalTitle}>{participantEvent.eventName} — Participants</h3>
                <p className={SPORTS_UI.modalSubtitle}>{participantEvent.sportName} • {formatToDDMMYYYY(participantEvent.eventDate)} • {participantEvent.venue}</p>
              </div>
              <div className="flex items-center gap-2">
                {participants.length > 0 && (
                  <button onClick={exportParticipantList} className={SPORTS_UI.btnSecondary}>
                    <Download className="w-3.5 h-3.5" /> Export
                  </button>
                )}
                <button onClick={() => setParticipantEvent(null)} className={SPORTS_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
              </div>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
              {canRegisterParticipant && (
                <form onSubmit={handleAddParticipant} className={`${SPORTS_UI.subPanel} space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className={SPORTS_UI.groupLabel}>Register Individual Student</h4>
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                        {participantEvent.participantsCount}/{participantEvent.maxParticipants} Approved
                      </span>
                      {Array.isArray(participantEvent.eligibleClasses) && participantEvent.eligibleClasses.length > 0 && (
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Eligible: {participantEvent.eligibleClasses.join(', ')}
                        </span>
                      )}
                    </div>
                    {isOutsideRegWindow(participantEvent) && (
                      <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{isOutsideRegWindow(participantEvent)}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className={SPORTS_UI.filterLabel}>Student <span className="text-rose-500">*</span></label>
                      <SearchableSelect options={eligibleStudentOptions} value={pStudentId} onChange={setPStudentId} placeholder="Search eligible student..." />
                    </div>
                    <div>
                      <label className={SPORTS_UI.filterLabel}>Match / Round / Heat</label>
                      <input type="text" value={pRound} onChange={(e) => setPRound(e.target.value)} className={SPORTS_UI.input} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input type="text" value={pRemarks} onChange={(e) => setPRemarks(e.target.value)} placeholder="Optional lane / jersey note..." className={`${SPORTS_UI.input} flex-1 min-w-[200px]`} />
                    <button
                      type="submit"
                      disabled={!!isOutsideRegWindow(participantEvent) || isAlreadyRegisteredSelection || submittingParticipant}
                      className={`${SPORTS_UI.btnPrimary} disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      {isAlreadyRegisteredSelection ? <CheckCircle2 className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      {isAlreadyRegisteredSelection ? 'Registered' : submittingParticipant ? 'Registering...' : 'Add Participant'}
                    </button>
                  </div>
                </form>
              )}

              {loadingParticipants ? (
                <LoadingSpinner text="Loading participants..." />
              ) : participants.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6 font-medium">No participants registered for this event yet.</p>
              ) : (
                <div className={SPORTS_UI.tableWrapper}>
                  <div className="overflow-x-auto">
                    <table className={SPORTS_UI.table}>
                      <thead>
                        <tr className={SPORTS_UI.theadTr}>
                          <th className={SPORTS_UI.th}>Type</th>
                          <th className={SPORTS_UI.th}>Participant / Team</th>
                          <th className={SPORTS_UI.th}>Class / Adm No</th>
                          <th className={SPORTS_UI.th}>Match / Round</th>
                          <th className={SPORTS_UI.th}>Status</th>
                          <th className={SPORTS_UI.th}>Event Attendance</th>
                          {(canManage || canRegisterParticipant) && <th className={`${SPORTS_UI.th} text-right`}>Action</th>}
                        </tr>
                      </thead>
                      <tbody className={SPORTS_UI.tbody}>
                        {participants.map((p) => {
                          const isApprovedParticipant = p.participantId > 0 && p.approvalStatus !== 'Pending' && p.approvalStatus !== 'Rejected';
                          const statusLabel = p.approvalStatus || (p.participantId > 0 ? 'Approved' : 'Pending');
                          const canCancelThisRow =
                            participantEvent.eventStatus !== 'Completed' &&
                            participantEvent.eventStatus !== 'Cancelled' &&
                            p.approvalStatus !== 'Rejected';
                          return (
                            <tr key={p.participantId > 0 ? `p-${p.participantId}` : `reg-${p.registrationId ?? p.studentId}`} className={SPORTS_UI.tr}>
                              <td className={SPORTS_UI.td}>{p.participantType}</td>
                              <td className={`${SPORTS_UI.td} font-bold text-slate-900 dark:text-white`}>{p.participantType === 'Team' ? p.teamName : p.studentName}</td>
                              <td className={`${SPORTS_UI.td} text-slate-500 dark:text-slate-400`}>{p.participantType === 'Individual' ? `${p.className || ''} (${p.admissionNumber || ''})` : 'Squad Entry'}</td>
                              <td className={SPORTS_UI.td}>{p.matchRound || '—'}</td>
                              <td className={SPORTS_UI.td}>
                                <Badge
                                  size="sm"
                                  variant={statusLabel === 'Approved' ? 'success' : statusLabel === 'Rejected' ? 'danger' : 'warning'}
                                >
                                  {statusLabel}
                                </Badge>
                              </td>
                              <td className={SPORTS_UI.td}>
                                {!isApprovedParticipant ? (
                                  <span className="text-xs font-semibold text-slate-400">
                                    {p.approvalStatus === 'Rejected' ? 'Not Eligible' : 'Awaiting Approval'}
                                  </span>
                                ) : canManage ? (
                                  <select value={p.attendanceStatus} onChange={(e) => handleAttendanceUpdate(p.participantId, e.target.value)} className="px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-sky-500 cursor-pointer">
                                    <option value="Registered">Registered</option>
                                    <option value="Present">Present</option>
                                    <option value="Absent">Absent</option>
                                  </select>
                                ) : (
                                  <Badge size="sm" variant={p.attendanceStatus === 'Present' ? 'success' : p.attendanceStatus === 'Absent' ? 'danger' : 'neutral'}>
                                    {p.attendanceStatus}
                                  </Badge>
                                )}
                              </td>
                              {(canManage || canRegisterParticipant) && (
                                <td className={`${SPORTS_UI.td} text-right`}>
                                  {canManage ? (
                                    isApprovedParticipant ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveParticipant(p.participantId, p.registrationId)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-[11px] font-bold transition-colors cursor-pointer"
                                        title="Cancel / Unregister Participant"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" /> Cancel
                                      </button>
                                    ) : p.registrationId ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveParticipant(0, p.registrationId)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-[11px] font-bold transition-colors cursor-pointer"
                                        title="Cancel Pending Registration"
                                      >
                                        <X className="w-3.5 h-3.5" /> Cancel
                                      </button>
                                    ) : (
                                      <span className="text-[10px] font-semibold text-slate-400">Review in Student Reg.</span>
                                    )
                                  ) : canCancelThisRow ? (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveParticipant(p.participantId, p.registrationId)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-[11px] font-bold transition-colors cursor-pointer"
                                      title="Cancel registration and unregister from event"
                                    >
                                      <X className="w-3.5 h-3.5" /> Cancel
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-semibold text-slate-400">—</span>
                                  )}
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
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Inter-School Competition Match Fixtures & Scores Modal */}
      {matchesEvent && (() => {
        const isIntraSchoolMatch = matchesEvent.competitionLevel === 'Intra-School';
        const eventTeams = teams.filter(
          (t) => t.sportId === matchesEvent.sportId && t.teamStatus !== 'Archived',
        );
        const selectedTeam1Name =
          eventTeams.find((t) => String(t.teamId) === matchForm.teamId)?.teamName || '';
        const hasCustomOpponentOption =
          isIntraSchoolMatch &&
          !!matchForm.opponentSchool &&
          !eventTeams.some((t) => t.teamName === matchForm.opponentSchool);

        return createPortal(
          <div className={SPORTS_UI.modalBackdrop}>
            <div className={`${SPORTS_UI.modalBox} max-w-4xl`}>
              <div className={SPORTS_UI.modalHeader}>
                <div>
                  <h3 className={SPORTS_UI.modalTitle}>Match Fixtures & Scores — {matchesEvent.eventName}</h3>
                  <p className={SPORTS_UI.modalSubtitle}>
                    {matchesEvent.competitionLevel} • {matchesEvent.participatingSchools?.length ? `Schools: ${matchesEvent.participatingSchools.join(', ')}` : matchesEvent.venue}
                  </p>
                </div>
                <button onClick={() => setMatchesEvent(null)} className={SPORTS_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
                {canManage && (
                  <form onSubmit={handleSaveMatch} className={`${SPORTS_UI.subPanel} space-y-3`}>
                    <h4 className={SPORTS_UI.groupLabel}>
                      {editingMatch ? `Edit Fixture (${editingMatch.matchCode})` : 'Add Competition Match / Fixture'}
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className={SPORTS_UI.filterLabel}>Match Title <span className="text-rose-500">*</span></label>
                        <input type="text" value={matchForm.matchTitle} onChange={(e) => setMatchForm({ ...matchForm, matchTitle: e.target.value })} className={SPORTS_UI.input} required />
                      </div>
                      <div>
                        <label className={SPORTS_UI.filterLabel}>Round</label>
                        <input type="text" value={matchForm.matchRound} onChange={(e) => setMatchForm({ ...matchForm, matchRound: e.target.value })} placeholder="Enter match round" className={SPORTS_UI.input} />
                      </div>
                      {isIntraSchoolMatch ? (
                        <div className="md:col-span-2">
                          <label className={SPORTS_UI.filterLabel}>Team vs Team</label>
                          <div className="flex items-center gap-2">
                            <select
                              value={matchForm.teamId}
                              onChange={(e) => {
                                const nextTeamId = e.target.value;
                                const nextTeam = eventTeams.find((t) => String(t.teamId) === nextTeamId);
                                setMatchForm((prev) => ({
                                  ...prev,
                                  teamId: nextTeamId,
                                  opponentSchool:
                                    nextTeam && prev.opponentSchool === nextTeam.teamName ? '' : prev.opponentSchool,
                                }));
                              }}
                              className={SPORTS_UI.select}
                            >
                              <option value="">-- Select Team 1 --</option>
                              {eventTeams.map((t) => (
                                <option key={t.teamId} value={t.teamId}>{t.teamName}</option>
                              ))}
                            </select>
                            <span className="text-[11px] font-black uppercase text-slate-400 shrink-0">vs</span>
                            <select
                              value={matchForm.opponentSchool}
                              onChange={(e) => setMatchForm({ ...matchForm, opponentSchool: e.target.value })}
                              className={SPORTS_UI.select}
                            >
                              <option value="">-- Select Team 2 --</option>
                              {hasCustomOpponentOption && (
                                <option value={matchForm.opponentSchool}>{matchForm.opponentSchool}</option>
                              )}
                              {eventTeams
                                .filter((t) => !matchForm.teamId || String(t.teamId) !== matchForm.teamId)
                                .map((t) => (
                                  <option key={t.teamId} value={t.teamName}>{t.teamName}</option>
                                ))}
                            </select>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className={SPORTS_UI.filterLabel}>School Team</label>
                            <select value={matchForm.teamId} onChange={(e) => setMatchForm({ ...matchForm, teamId: e.target.value })} className={SPORTS_UI.select}>
                              <option value="">-- Optional Team --</option>
                              {eventTeams.map((t) => <option key={t.teamId} value={t.teamId}>{t.teamName}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className={SPORTS_UI.filterLabel}>Opponent School / Team</label>
                            <input type="text" value={matchForm.opponentSchool} onChange={(e) => setMatchForm({ ...matchForm, opponentSchool: e.target.value })} placeholder="e.g. St. Xavier High" className={SPORTS_UI.input} />
                          </div>
                        </>
                      )}
                      <div>
                        <label className={SPORTS_UI.filterLabel}>Match Date</label>
                        <DateInput value={matchForm.matchDate} onChange={(e) => setMatchForm({ ...matchForm, matchDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                      </div>
                      <div>
                        <label className={SPORTS_UI.filterLabel}>
                          {isIntraSchoolMatch ? (selectedTeam1Name ? `${selectedTeam1Name} Score` : 'Team 1 Score') : 'School Score'}
                        </label>
                        <input type="text" value={matchForm.teamScore} onChange={(e) => setMatchForm({ ...matchForm, teamScore: e.target.value })} placeholder="e.g. 145/4" className={SPORTS_UI.input} />
                      </div>
                      <div>
                        <label className={SPORTS_UI.filterLabel}>
                          {isIntraSchoolMatch ? (matchForm.opponentSchool ? `${matchForm.opponentSchool} Score` : 'Team 2 Score') : 'Opponent Score'}
                        </label>
                        <input type="text" value={matchForm.opponentScore} onChange={(e) => setMatchForm({ ...matchForm, opponentScore: e.target.value })} placeholder="e.g. 132/8" className={SPORTS_UI.input} />
                      </div>
                      <div>
                        <label className={SPORTS_UI.filterLabel}>Match Status</label>
                        <select value={matchForm.status} onChange={(e) => setMatchForm({ ...matchForm, status: e.target.value as any })} className={SPORTS_UI.select}>
                          <option value="Scheduled">Scheduled</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                      <div>
                        <label className={SPORTS_UI.filterLabel}>Winner</label>
                        <input type="text" value={matchForm.winnerName} onChange={(e) => setMatchForm({ ...matchForm, winnerName: e.target.value })} className={SPORTS_UI.input} />
                      </div>
                      <div>
                        <label className={SPORTS_UI.filterLabel}>Runner-Up</label>
                        <input type="text" value={matchForm.runnerUpName} onChange={(e) => setMatchForm({ ...matchForm, runnerUpName: e.target.value })} className={SPORTS_UI.input} />
                      </div>
                      <div className="flex justify-end gap-2">
                        {editingMatch && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMatch(null);
                              resetMatchForm(matchesEvent);
                            }}
                            className={SPORTS_UI.btnSecondary}
                          >
                            Reset
                          </button>
                        )}
                        <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
                          {editingMatch ? 'Update Fixture' : 'Add Fixture'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {loadingMatches ? (
                  <LoadingSpinner text="Loading match fixtures..." />
                ) : matches.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6 font-medium">No match fixtures added yet.</p>
                ) : (
                  <div className={SPORTS_UI.tableWrapper}>
                    <div className="overflow-x-auto">
                      <table className={SPORTS_UI.table}>
                        <thead>
                          <tr className={SPORTS_UI.theadTr}>
                            <th className={SPORTS_UI.th}>Fixture</th>
                            <th className={SPORTS_UI.th}>{isIntraSchoolMatch ? 'Matchup' : 'Opponent'}</th>
                            <th className={SPORTS_UI.th}>Scoreboard</th>
                            <th className={SPORTS_UI.th}>Winner / Runner-Up</th>
                            <th className={SPORTS_UI.th}>Status</th>
                            {canManage && <th className={`${SPORTS_UI.th} text-right`}>Actions</th>}
                          </tr>
                        </thead>
                        <tbody className={SPORTS_UI.tbody}>
                          {matches.map((m) => (
                            <tr key={m.matchId} className={SPORTS_UI.tr}>
                              <td className={SPORTS_UI.td}>
                                <div className="font-bold text-slate-900 dark:text-white">{m.matchTitle}</div>
                                <div className="text-[11px] text-slate-400 font-medium">{m.matchRound} • {formatToDDMMYYYY(m.matchDate)}</div>
                              </td>
                              <td className={SPORTS_UI.td}>
                                {isIntraSchoolMatch
                                  ? (m.teamName && m.opponentSchool
                                      ? `${m.teamName} vs ${m.opponentSchool}`
                                      : m.teamName || m.opponentSchool || m.opponentDetails || 'Intra-School')
                                  : (m.opponentSchool || m.opponentDetails || 'Intra-School')}
                              </td>
                              <td className={`${SPORTS_UI.td} font-mono font-semibold`}>{m.teamScore || '—'} vs {m.opponentScore || '—'}</td>
                              <td className={SPORTS_UI.td}>
                                <div className="font-bold text-emerald-700 dark:text-emerald-400">{m.winnerName || 'TBD'}</div>
                                {m.runnerUpName && <div className="text-[11px] text-slate-400 font-medium">2nd: {m.runnerUpName}</div>}
                              </td>
                              <td className={SPORTS_UI.td}>
                                <Badge
                                  size="sm"
                                  variant={m.status === 'Completed' ? 'success' : m.status === 'In Progress' ? 'warning' : m.status === 'Cancelled' ? 'danger' : 'info'}
                                >
                                  {m.status}
                                </Badge>
                              </td>
                              {canManage && (
                                <td className={`${SPORTS_UI.td} text-right whitespace-nowrap`}>
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      onClick={() => {
                                        setEditingMatch(m);
                                        setMatchForm({
                                          matchTitle: m.matchTitle,
                                          matchRound: m.matchRound || '',
                                          opponentSchool: m.opponentSchool || '',
                                          opponentDetails: m.opponentDetails || '',
                                          teamId: m.teamId ? String(m.teamId) : '',
                                          matchDate: m.matchDate ? String(m.matchDate).split('T')[0] : getLocalTodayIso(),
                                          matchTime: m.matchTime || '10:00',
                                          venue: m.venue || '',
                                          teamScore: m.teamScore || '',
                                          opponentScore: m.opponentScore || '',
                                          winnerName: m.winnerName || '',
                                          runnerUpName: m.runnerUpName || '',
                                          status: m.status,
                                          remarks: m.remarks || '',
                                        });
                                      }}
                                      className={SPORTS_UI.iconBtnEdit}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button onClick={() => handleDeleteMatch(m.matchId)} className={SPORTS_UI.iconBtnDelete}><Trash2 className="w-3.5 h-3.5" /></button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        );
      })()}

      {/* Create / Edit Event Modal */}
      {isModalOpen && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-4xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>
                {editingEvent ? `Edit Event — ${editingEvent.eventCode}` : 'Create Sports Event / Competition'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleSave} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && <div className={SPORTS_UI.formError}>{formError}</div>}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className={SPORTS_UI.label}>Event Name <span className="text-rose-500">*</span></label>
                  <input type="text" value={form.eventName} onChange={(e) => setForm({ ...form, eventName: e.target.value })} placeholder="Enter event name" className={SPORTS_UI.input} required />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Academic Year <span className="text-rose-500">*</span></label>
                  <select value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className={SPORTS_UI.select} required>
                    <option value="">Select Academic Year</option>
                    {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>

                <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className={SPORTS_UI.label}>Event Type</label>
                    <SearchableSelect
                      options={[...EVENT_TYPES]}
                      value={form.eventType}
                      onChange={(val) => setForm({ ...form, eventType: val })}
                      placeholder="Select or type event type"
                      searchPlaceholder="Search or type custom event type..."
                      allowCustom
                    />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Event Format <span className="text-rose-500">*</span></label>
                    <select value={form.participantType} onChange={(e) => setForm({ ...form, participantType: e.target.value as any })} className={SPORTS_UI.select} required>
                      <option value="">Select Format</option>
                      <option value="Individual">Individual (Participants)</option>
                      <option value="Team">Team (Fixtures)</option>
                    </select>
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Sport <span className="text-rose-500">*</span></label>
                    <SearchableSelect options={sportOptions} value={form.sportId} onChange={(val) => setForm({ ...form, sportId: val })} placeholder="Select sport" />
                  </div>
                  <div>
                    <label className={SPORTS_UI.label}>Competition Level</label>
                    <select value={form.competitionLevel} onChange={(e) => setForm({ ...form, competitionLevel: e.target.value as any })} className={SPORTS_UI.select} required>
                      <option value="">Select Competition Level</option>
                      {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Event Date <span className="text-rose-500">*</span></label>
                  <DateInput value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Start Time</label>
                  <TimeInput value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>End Time</label>
                  <TimeInput value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Venue / Ground <span className="text-rose-500">*</span></label>
                  <input type="text" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} className={SPORTS_UI.input} required />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Assigned Coach / Coordinator</label>
                  <SearchableSelect options={coachOptions} value={form.assignedCoachId} onChange={(val) => setForm({ ...form, assignedCoachId: val })} placeholder="Select coach" />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Gender / Age Category</label>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={form.genderCategory} onChange={(e) => setForm({ ...form, genderCategory: e.target.value as any })} className={SPORTS_UI.select}>
                      <option value="">Select Gender</option>
                      <option value="Both">Both</option>
                      <option value="Boys">Boys</option>
                      <option value="Girls">Girls</option>
                    </select>
                    <input type="text" value={form.ageCategory} onChange={(e) => setForm({ ...form, ageCategory: e.target.value })} placeholder="U-14 / U-17" className={SPORTS_UI.input} />
                  </div>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>{form.participantType === 'Team' ? 'Max Teams' : 'Max Participants'}</label>
                  <input type="number" min={1} value={form.maxParticipants} onChange={(e) => setForm({ ...form, maxParticipants: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Registration Start Date</label>
                  <DateInput value={form.registrationStartDate} onChange={(e) => setForm({ ...form, registrationStartDate: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Registration Deadline</label>
                  <DateInput value={form.registrationDeadline} onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })} className={`${SPORTS_UI.input} font-mono`} />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Event Status</label>
                  <select value={form.eventStatus} onChange={(e) => setForm({ ...form, eventStatus: e.target.value as any })} className={SPORTS_UI.select} required>
                    <option value="">Select Status</option>
                    <option value="Upcoming">Upcoming</option>
                    <option value="Ongoing">Ongoing</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Winner (Optional)</label>
                  <input type="text" value={form.winnerName} onChange={(e) => setForm({ ...form, winnerName: e.target.value })} placeholder="Overall winner" className={SPORTS_UI.input} />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Runner-Up (Optional)</label>
                  <input type="text" value={form.runnerUpName} onChange={(e) => setForm({ ...form, runnerUpName: e.target.value })} placeholder="Runner-up" className={SPORTS_UI.input} />
                </div>
              </div>

              <div>
                <label className={SPORTS_UI.label}>Participating Schools (Comma-separated for Inter-School)</label>
                <input type="text" value={form.participatingSchoolsText} onChange={(e) => setForm({ ...form, participatingSchoolsText: e.target.value })} placeholder="e.g. Pirnav High, Delhi Public School, Oakridge International" className={SPORTS_UI.input} />
              </div>

              <div>
                <label className={`${SPORTS_UI.label} mb-1.5`}>Eligible Classes (Multi-select)</label>
                <div className="flex flex-wrap gap-1.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 max-h-28 overflow-y-auto">
                  {sortedClasses.map((cl) => {
                    const active = form.eligibleClasses.includes(cl.className);
                    return (
                      <button
                        type="button"
                        key={cl.classId}
                        onClick={() => toggleEligibleClass(cl.className)}
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                          active ? 'bg-sky-600 text-white border-sky-600 shadow-xs' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-300'
                        }`}
                      >
                        {cl.className}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className={SPORTS_UI.label}>Event Description / Rules</label>
                <textarea rows={2} value={form.eventDescription} onChange={(e) => setForm({ ...form, eventDescription: e.target.value })} className={SPORTS_UI.input} />
              </div>

              <div className={SPORTS_UI.modalFooter}>
                <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>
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
