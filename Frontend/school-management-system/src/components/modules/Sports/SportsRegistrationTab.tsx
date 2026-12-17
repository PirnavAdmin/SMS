import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  UserPlus, Search, CheckCircle2, XCircle, History, Trash2, X, Edit2, FileCheck, ShieldCheck, Upload
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsCoachDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsRegistrationDto,
  createSportsRegistrationApi,
  deleteSportsRegistrationApi,
  fetchSportsEventsApi,
  fetchSportsRegistrationsApi,
  fetchStudentSportsHistoryApi,
  getLocalTodayIso,
  updateRegistrationConsentApi,
  updateRegistrationStatusApi,
  updateSportsRegistrationApi,
  uploadSportsFileApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { SPORTS_UI } from './sportsStyles';

interface SportsRegistrationTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  coaches: SportsCoachDto[];
  academicYear: string;
  branch: string;
  canApprove: boolean;
  canRegister: boolean;
  canProvideConsent: boolean;
  canViewMedical: boolean;
  isStudentRole?: boolean;
  pendingRegisterEventId?: number | null;
  onClearPendingRegisterEventId?: () => void;
  onChanged?: () => void;
}

interface StudentHistoryPayload {
  registrations: Array<{
    registrationId: number;
    registrationCode: string;
    academicYear: string;
    sportName: string;
    skillLevel: string;
    registrationStatus: string;
    medicalFitnessStatus?: string;
    medicalRestrictions?: string;
    emergencyContact?: string;
    parentConsent: boolean;
    consentStatus?: string;
    coachName?: string;
    registrationDate: string;
  }>;
  achievements: Array<{
    achievementId: number;
    achievementTitle: string;
    sportName: string;
    eventName?: string;
    medalType: string;
    position: string;
    competitionLevel: string;
  }>;
  incidents: Array<{
    incidentId: number;
    incidentCode: string;
    sportName: string;
    injuryType: string;
    severity: string;
    recoveryStatus: string;
    incidentDateTime: string;
    injuryDescription: string;
  }>;
}

function isEventOpenForStudentRegistration(
  ev: SportsEventDto,
  today: string,
  studentClassLower: string,
  registeredEventIds: Set<number>,
  academicYearFilter?: string,
  sportIdFilter?: string,
): boolean {
  const status = (ev.eventStatus || '').trim();
  if (status === 'Completed' || status === 'Cancelled') return false;
  if (academicYearFilter && ev.academicYear && ev.academicYear !== academicYearFilter) return false;
  if (sportIdFilter && Number(sportIdFilter) !== ev.sportId) return false;
  if (registeredEventIds.has(ev.eventId)) return false;

  const start = ev.registrationStartDate ? String(ev.registrationStartDate).split('T')[0] : '';
  const deadline = ev.registrationDeadline ? String(ev.registrationDeadline).split('T')[0] : '';
  const eventDate = ev.eventDate ? String(ev.eventDate).split('T')[0] : '';
  if (start && today < start) return false;
  if (deadline && today > deadline) return false;
  if (!deadline && eventDate && today > eventDate) return false;
  if (
    ev.participantType !== 'Team' &&
    typeof ev.maxParticipants === 'number' &&
    typeof ev.participantsCount === 'number' &&
    ev.participantsCount >= ev.maxParticipants
  ) {
    return false;
  }
  const eligible = Array.isArray(ev.eligibleClasses)
    ? ev.eligibleClasses.map((c) => c.trim().toLowerCase()).filter(Boolean)
    : [];
  if (eligible.length > 0 && (!studentClassLower || !eligible.includes(studentClassLower))) {
    return false;
  }
  return true;
}

export const SportsRegistrationTab: React.FC<SportsRegistrationTabProps> = ({
  lookups,
  disciplines,
  coaches,
  academicYear,
  branch,
  canApprove,
  canRegister,
  canProvideConsent,
  canViewMedical,
  isStudentRole = false,
  pendingRegisterEventId,
  onClearPendingRegisterEventId,
  onChanged,
}) => {
  const { addToast } = useToast();
  const [items, setItems] = useState<SportsRegistrationDto[]>([]);
  const [knownRegistrations, setKnownRegistrations] = useState<SportsRegistrationDto[]>([]);
  const [knownRegsLoading, setKnownRegsLoading] = useState<boolean>(isStudentRole);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SportsRegistrationDto | null>(null);
  const [deletingItem, setDeletingItem] = useState<SportsRegistrationDto | null>(null);
  const [consentModalItem, setConsentModalItem] = useState<SportsRegistrationDto | null>(null);
  const [historyStudent, setHistoryStudent] = useState<{ name: string; data: StudentHistoryPayload } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState<'medical' | 'consent' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [consentForm, setConsentForm] = useState({
    consentStatus: 'Provided' as 'Provided' | 'Declined',
    consentDocumentUrl: '',
    remarks: '',
  });

  const [form, setForm] = useState({
    academicYear: '',
    studentId: '',
    sportId: '',
    eventId: '',
    registrationDate: '',
    participationCategory: '',
    skillLevel: '' as '' | 'Beginner' | 'Intermediate' | 'Advanced',
    previousExperience: '',
    previousAchievements: '',
    medicalFitnessStatus: '',
    medicalCertificateUrl: '',
    medicalRestrictions: '',
    emergencyContact: '',
    fitnessAssessmentDate: '',
    parentConsent: false,
    consentStatus: 'Pending' as 'Pending' | 'Provided' | 'Declined',
    consentDocumentUrl: '',
    assignedCoachId: '',
    registrationStatus: 'Pending' as 'Pending' | 'Approved' | 'Rejected',
    remarks: '',
  });

  useEffect(() => {
    setAyFilter(academicYear || '');
  }, [academicYear]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSportsRegistrationsApi({
        academicYear: ayFilter,
        sportId: sportFilter,
        className: classFilter,
        section: sectionFilter,
        status: statusFilter,
        search,
        branch,
        page,
        pageSize,
      });
      setItems(res?.data || []);
      setTotal(res?.total ?? (res?.data?.length || 0));
    } catch (err: any) {
      addToast('error', 'Failed', err?.message || 'Could not load sports registrations.');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, classFilter, sectionFilter, statusFilter, search, branch, page, addToast]);

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const res = await fetchSportsEventsApi({ branch, page: 1, pageSize: 200 });
      setEvents(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setEvents([]);
    } finally {
      setEventsLoading(false);
    }
  }, [branch]);

  const loadKnownRegistrations = useCallback(async () => {
    if (!isStudentRole) {
      setKnownRegsLoading(false);
      return;
    }
    setKnownRegsLoading(true);
    try {
      const res = await fetchSportsRegistrationsApi({ branch, page: 1, pageSize: 200 });
      setKnownRegistrations(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setKnownRegistrations([]);
    } finally {
      setKnownRegsLoading(false);
    }
  }, [branch, isStudentRole]);

  useEffect(() => {
    loadData();
    const handleRegSync = () => loadData();
    window.addEventListener('sports_registrations_updated', handleRegSync);
    return () => window.removeEventListener('sports_registrations_updated', handleRegSync);
  }, [loadData]);

  useEffect(() => {
    loadEvents();
    loadKnownRegistrations();
    const handleEventsSync = () => loadEvents();
    const handleKnownRegsSync = () => {
      loadEvents();
      loadKnownRegistrations();
    };
    window.addEventListener('sports_events_updated', handleEventsSync);
    window.addEventListener('sports_registrations_updated', handleKnownRegsSync);
    return () => {
      window.removeEventListener('sports_events_updated', handleEventsSync);
      window.removeEventListener('sports_registrations_updated', handleKnownRegsSync);
    };
  }, [loadEvents, loadKnownRegistrations]);

  const isSingleStudentSelfView = isStudentRole && lookups.students.length <= 1;

  const studentOptions = useMemo(
    () =>
      (lookups.students || []).map((s) => ({
        value: String(s.studentId),
        label: s.studentName,
        code: s.admissionNumber,
        sublabel: `${s.className}-${s.sectionName} • ${s.gender || 'N/A'}`,
      })),
    [lookups.students],
  );

  const selectedStudentObj = useMemo(
    () => lookups.students.find((s) => String(s.studentId) === form.studentId) || null,
    [lookups.students, form.studentId],
  );

  const registeredEventIdsForTarget = useMemo(() => {
    const targetId = selectedStudentObj?.studentId ?? (lookups.students.length === 1 ? lookups.students[0].studentId : null);
    if (!targetId) return new Set<number>();
    const sourceList = isStudentRole ? knownRegistrations : items;
    const ids = new Set<number>();
    for (const r of sourceList) {
      if (r.studentId === targetId && r.eventId != null && r.registrationStatus !== 'Rejected') {
        ids.add(r.eventId);
      }
    }
    return ids;
  }, [selectedStudentObj, lookups.students, isStudentRole, knownRegistrations, items]);

  const selectableEvents = useMemo(() => {
    const today = getLocalTodayIso();
    const targetStudent =
      selectedStudentObj || (lookups.students.length === 1 ? lookups.students[0] : null);
    const studentClass = (targetStudent?.className || '').trim().toLowerCase();

    return events.filter((ev) => {
      if (editingItem?.eventId === ev.eventId) return true;
      if (registeredEventIdsForTarget.has(ev.eventId)) return false;
      if (isStudentRole) {
        return isEventOpenForStudentRegistration(
          ev,
          today,
          studentClass,
          registeredEventIdsForTarget,
          form.academicYear,
          form.sportId,
        );
      }
      if (form.eventId && Number(form.eventId) === ev.eventId) return true;
      const status = (ev.eventStatus || '').trim();
      if (status === 'Completed' || status === 'Cancelled') return false;
      if (form.academicYear && ev.academicYear && ev.academicYear !== form.academicYear) return false;
      if (form.sportId && Number(form.sportId) !== ev.sportId) return false;
      return true;
    });
  }, [
    events,
    editingItem,
    registeredEventIdsForTarget,
    form.eventId,
    form.academicYear,
    form.sportId,
    isStudentRole,
    selectedStudentObj,
    lookups.students,
  ]);

  const hasAvailableEventsForSelf = useMemo(() => {
    if (!isSingleStudentSelfView) return true;
    const today = getLocalTodayIso();
    const selfStudent = lookups.students[0] || null;
    const studentClass = (selfStudent?.className || '').trim().toLowerCase();
    const defaultAy = academicYear || lookups.academicYears[0] || '';
    return events.some((ev) =>
      isEventOpenForStudentRegistration(ev, today, studentClass, registeredEventIdsForTarget, defaultAy),
    );
  }, [isSingleStudentSelfView, lookups.students, lookups.academicYears, events, registeredEventIdsForTarget, academicYear]);

  useEffect(() => {
    if (isModalOpen && !editingItem && form.eventId && registeredEventIdsForTarget.has(Number(form.eventId))) {
      setForm((p) => ({
        ...p,
        eventId: '',
        ...(isStudentRole ? { sportId: '', assignedCoachId: '', participationCategory: '' } : {}),
      }));
    }
  }, [isModalOpen, editingItem, form.eventId, registeredEventIdsForTarget, isStudentRole]);

  useEffect(() => {
    if (isModalOpen && !editingItem && !form.studentId && lookups.students.length === 1) {
      setForm((p) => ({ ...p, studentId: String(lookups.students[0].studentId) }));
    }
  }, [isModalOpen, editingItem, form.studentId, lookups.students]);

  const openAdd = useCallback(() => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      academicYear: isStudentRole ? (academicYear || lookups.academicYears[0] || '') : '',
      studentId: lookups.students.length === 1 ? String(lookups.students[0].studentId) : '',
      sportId: '',
      eventId: '',
      registrationDate: isStudentRole ? getLocalTodayIso() : '',
      participationCategory: '',
      skillLevel: '',
      previousExperience: '',
      previousAchievements: '',
      medicalFitnessStatus: '',
      medicalCertificateUrl: '',
      medicalRestrictions: '',
      emergencyContact: '',
      fitnessAssessmentDate: '',
      parentConsent: false,
      consentStatus: 'Pending',
      consentDocumentUrl: '',
      assignedCoachId: '',
      registrationStatus: 'Pending',
      remarks: '',
    });
    setIsModalOpen(true);
  }, [academicYear, isStudentRole, lookups.academicYears, lookups.students]);

  const openAddForEvent = useCallback((ev: SportsEventDto) => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      academicYear: ev.academicYear || academicYear || lookups.academicYears[0] || '',
      studentId: lookups.students.length === 1 ? String(lookups.students[0].studentId) : '',
      sportId: String(ev.sportId),
      eventId: String(ev.eventId),
      registrationDate: getLocalTodayIso(),
      participationCategory: ev.eventName || '',
      skillLevel: '',
      previousExperience: '',
      previousAchievements: '',
      medicalFitnessStatus: '',
      medicalCertificateUrl: '',
      medicalRestrictions: '',
      emergencyContact: '',
      fitnessAssessmentDate: '',
      parentConsent: false,
      consentStatus: 'Pending',
      consentDocumentUrl: '',
      assignedCoachId: ev.assignedCoachId ? String(ev.assignedCoachId) : '',
      registrationStatus: 'Pending',
      remarks: '',
    });
    setIsModalOpen(true);
  }, [academicYear, lookups.academicYears, lookups.students]);

  const tryOpenPendingEventRegistration = useCallback(async (targetIdRaw?: number | string | null) => {
    const targetId = targetIdRaw != null ? Number(targetIdRaw) : 0;
    if (!targetId || eventsLoading) return;

    let match = events.find((ev) => ev.eventId === targetId);
    if (!match) {
      try {
        const res = await fetchSportsEventsApi({ branch, page: 1, pageSize: 200 });
        const allItems: SportsEventDto[] = Array.isArray(res?.data) ? res.data : [];
        if (allItems.length > 0) setEvents(allItems);
        match = allItems.find((ev) => ev.eventId === targetId);
      } catch {
        // Ignore lookup fallback errors
      }
    }

    if (match) {
      onClearPendingRegisterEventId?.();
      if (isSingleStudentSelfView && registeredEventIdsForTarget.has(match.eventId)) {
        addToast('info', 'Already Registered', `You have already registered for ${match.eventName}.`);
        return;
      }
      if (canRegister) {
        openAddForEvent(match);
      }
    }
  }, [addToast, branch, canRegister, events, eventsLoading, isSingleStudentSelfView, onClearPendingRegisterEventId, openAddForEvent, registeredEventIdsForTarget]);

  useEffect(() => {
    if (pendingRegisterEventId) {
      tryOpenPendingEventRegistration(pendingRegisterEventId);
    }
  }, [pendingRegisterEventId, tryOpenPendingEventRegistration]);

  useEffect(() => {
    const onOpenEventReg = (e: Event) => {
      const detailId = (e as CustomEvent<{ eventId?: number }>)?.detail?.eventId;
      if (detailId) {
        tryOpenPendingEventRegistration(detailId);
      }
    };
    window.addEventListener('open_sports_event_registration', onOpenEventReg);
    return () => window.removeEventListener('open_sports_event_registration', onOpenEventReg);
  }, [tryOpenPendingEventRegistration]);

  const openEdit = (reg: SportsRegistrationDto) => {
    setEditingItem(reg);
    setFormError(null);
    setForm({
      academicYear: reg.academicYear,
      studentId: String(reg.studentId),
      sportId: String(reg.sportId),
      eventId: reg.eventId ? String(reg.eventId) : '',
      registrationDate: reg.registrationDate ? reg.registrationDate.split('T')[0] : '',
      participationCategory: reg.participationCategory || '',
      skillLevel: reg.skillLevel,
      previousExperience: reg.previousExperience || '',
      previousAchievements: reg.previousAchievements || '',
      medicalFitnessStatus: reg.medicalFitnessStatus || 'Pending Check',
      medicalCertificateUrl: reg.medicalCertificateUrl || '',
      medicalRestrictions: reg.medicalRestrictions || '',
      emergencyContact: reg.emergencyContact || '',
      fitnessAssessmentDate: reg.fitnessAssessmentDate ? reg.fitnessAssessmentDate.split('T')[0] : '',
      parentConsent: reg.parentConsent,
      consentStatus: reg.consentStatus || (reg.parentConsent ? 'Provided' : 'Pending'),
      consentDocumentUrl: reg.consentDocumentUrl || '',
      assignedCoachId: reg.assignedCoachId ? String(reg.assignedCoachId) : '',
      registrationStatus: reg.registrationStatus,
      remarks: reg.remarks || '',
    });
    setIsModalOpen(true);
  };

  const handleFileUpload = async (type: 'medical' | 'consent', file: File) => {
    setUploadingDoc(type);
    try {
      const url = await uploadSportsFileApi(file, type === 'medical' ? 'medical-certs' : 'consent-forms');
      if (type === 'medical') {
        setForm((p) => ({ ...p, medicalCertificateUrl: url }));
      } else if (consentModalItem) {
        setConsentForm((p) => ({ ...p, consentDocumentUrl: url }));
      } else {
        setForm((p) => ({ ...p, consentDocumentUrl: url }));
      }
      addToast('success', 'Uploaded', 'Document uploaded successfully.');
    } catch (err: any) {
      addToast('error', 'Upload Failed', err?.message || 'File upload failed.');
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleEventSelectChange = (eventIdStr: string) => {
    const selectedEv = events.find((ev) => String(ev.eventId) === eventIdStr);
    if (!selectedEv) {
      setForm((p) => ({
        ...p,
        eventId: '',
        ...(isStudentRole ? { sportId: '', assignedCoachId: '', participationCategory: '' } : {}),
      }));
      return;
    }
    setForm((p) => ({
      ...p,
      eventId: eventIdStr,
      academicYear: selectedEv.academicYear || p.academicYear,
      sportId: String(selectedEv.sportId),
      participationCategory: selectedEv.eventName || p.participationCategory,
      assignedCoachId: isStudentRole
        ? (selectedEv.assignedCoachId ? String(selectedEv.assignedCoachId) : '')
        : (p.assignedCoachId || (selectedEv.assignedCoachId ? String(selectedEv.assignedCoachId) : '')),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const effectiveStudentId =
      form.studentId || (lookups.students.length === 1 ? String(lookups.students[0].studentId) : '');
    const selectedEv = form.eventId ? events.find((ev) => String(ev.eventId) === form.eventId) : undefined;
    const effectiveAcademicYear = form.academicYear || selectedEv?.academicYear || academicYear || lookups.academicYears[0] || '';
    const effectiveSportId = form.sportId || (selectedEv ? String(selectedEv.sportId) : '');
    if (isStudentRole && !form.eventId) {
      setFormError('Please select a Sports Event.');
      return;
    }
    if (!effectiveAcademicYear || !effectiveStudentId || !effectiveSportId) {
      setFormError(
        isSingleStudentSelfView
          ? 'Unable to resolve active Academic Year or Sports Event.'
          : isStudentRole
            ? 'Please select Student and Sports Event.'
            : 'Please select Academic Year, Student, and Sport.',
      );
      return;
    }
    if (!form.skillLevel) {
      setFormError('Please select Skill Level.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        academicYear: effectiveAcademicYear,
        studentId: Number(effectiveStudentId),
        sportId: Number(effectiveSportId),
        eventId: form.eventId ? Number(form.eventId) : undefined,
        registrationDate: form.registrationDate || (isStudentRole ? getLocalTodayIso() : undefined),
        participationCategory: form.participationCategory,
        skillLevel: form.skillLevel,
        previousExperience: form.previousExperience,
        previousAchievements: form.previousAchievements,
        medicalFitnessStatus: form.medicalFitnessStatus || 'Pending Check',
        medicalCertificateUrl: form.medicalCertificateUrl || undefined,
        medicalRestrictions: form.medicalRestrictions || undefined,
        emergencyContact: form.emergencyContact || undefined,
        fitnessAssessmentDate: form.fitnessAssessmentDate || undefined,
        parentConsent: isStudentRole ? false : form.parentConsent,
        consentStatus: isStudentRole ? 'Pending' : (form.parentConsent ? 'Provided' : form.consentStatus),
        consentDocumentUrl: form.consentDocumentUrl || undefined,
        assignedCoachId: form.assignedCoachId ? Number(form.assignedCoachId) : undefined,
        registrationStatus: form.registrationStatus,
        remarks: form.remarks,
        branchName: branch,
      };
      if (editingItem) {
        await updateSportsRegistrationApi(editingItem.registrationId, payload);
        addToast('success', 'Registration Updated', 'Student registration saved.');
      } else {
        await createSportsRegistrationApi(payload);
        addToast('success', 'Student Registered', 'Sports registration submitted for approval.');
      }
      setIsModalOpen(false);
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
      window.dispatchEvent(new CustomEvent('sports_registrations_updated'));
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Registration failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (reg: SportsRegistrationDto, status: 'Approved' | 'Rejected') => {
    if (
      status === 'Approved' &&
      reg.eventId &&
      reg.eventMaxParticipants != null &&
      (reg.eventApprovedCount ?? 0) >= reg.eventMaxParticipants
    ) {
      addToast(
        'error',
        'Maximum Limit Reached',
        `Event "${reg.eventName}" allows a maximum of ${reg.eventMaxParticipants} approved student(s). No further approvals are allowed.`,
      );
      return;
    }
    try {
      await updateRegistrationStatusApi(reg.registrationId, { status });
      addToast('success', `Registration ${status}`, `${reg.studentName} (${reg.eventName || reg.sportName}) marked ${status}.`);
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
      window.dispatchEvent(new CustomEvent('sports_registrations_updated'));
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Action Failed', err?.message || 'Could not update status.');
    }
  };

  const openConsentModal = (reg: SportsRegistrationDto) => {
    setConsentModalItem(reg);
    setConsentForm({
      consentStatus: reg.consentStatus === 'Declined' ? 'Declined' : 'Provided',
      consentDocumentUrl: reg.consentDocumentUrl || '',
      remarks: reg.remarks || '',
    });
  };

  const handleSaveConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentModalItem || saving) return;
    setSaving(true);
    try {
      await updateRegistrationConsentApi(consentModalItem.registrationId, {
        parentConsent: consentForm.consentStatus === 'Provided',
        consentStatus: consentForm.consentStatus,
        consentDocumentUrl: consentForm.consentDocumentUrl || undefined,
        remarks: consentForm.remarks || undefined,
      });
      addToast('success', 'Consent Recorded', `Parent consent updated to ${consentForm.consentStatus}.`);
      setConsentModalItem(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Failed', err?.message || 'Could not update parent consent.');
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (studentId: number, name: string) => {
    try {
      const res = await fetchStudentSportsHistoryApi(studentId);
      setHistoryStudent({ name, data: res?.data });
    } catch (err: any) {
      addToast('error', 'Error', err?.message || 'Could not load student sports history.');
    }
  };

  const handleDelete = async () => {
    if (!deletingItem) return;
    try {
      await deleteSportsRegistrationApi(deletingItem.registrationId);
      addToast('info', 'Registration Cancelled', 'Student unregistered successfully.');
      window.dispatchEvent(new CustomEvent('sports_events_updated'));
      window.dispatchEvent(new CustomEvent('sports_registrations_updated'));
      setDeletingItem(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast('error', 'Cancel Failed', err?.message || 'Failed to cancel registration.');
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      {/* Filters */}
      <div className={`${SPORTS_UI.panel} flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3`}>
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] xl:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student, admission no, sport..."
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

          <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Classes</option>
            {lookups.classes.map((c) => <option key={c.classId} value={c.className}>{c.className}</option>)}
          </select>

          <select value={sectionFilter} onChange={(e) => { setSectionFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Sections</option>
            {Array.from(new Set(lookups.sections.map((s) => s.sectionName))).map((sec) => <option key={sec} value={sec}>{sec}</option>)}
          </select>

          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className={SPORTS_UI.filterSelect}>
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        {canRegister && (!isSingleStudentSelfView || (!eventsLoading && !knownRegsLoading && hasAvailableEventsForSelf)) && (
          <button type="button" onClick={openAdd} className={SPORTS_UI.btnPrimary}>
            <UserPlus className="w-4 h-4" />
            <span>Register Student</span>
          </button>
        )}
      </div>

      {isStudentRole && !loading && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800 text-xs">
          <span className="font-extrabold text-slate-700 dark:text-slate-200 mr-1">Registration Status:</span>
          <Badge variant="neutral" size="sm" showDot={false}>Total: {items.length}</Badge>
          <Badge variant="success" size="sm">Approved: {items.filter((i) => i.registrationStatus === 'Approved').length}</Badge>
          <Badge variant="warning" size="sm">Pending: {items.filter((i) => i.registrationStatus === 'Pending').length}</Badge>
          {items.some((i) => i.registrationStatus === 'Rejected') && (
            <Badge variant="danger" size="sm">Rejected: {items.filter((i) => i.registrationStatus === 'Rejected').length}</Badge>
          )}
        </div>
      )}

      {/* Table */}
      <div className={SPORTS_UI.tableWrapper}>
        {loading ? (
          <div className="py-12">
            <LoadingSpinner text="Loading..." />
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 sm:p-12 text-center space-y-2.5">
            <div className={SPORTS_UI.emptyIconBox}>
              <UserPlus className="w-6 h-6" />
            </div>
            <p className={SPORTS_UI.emptyTitle}>No Sports Registrations Found</p>
            <p className={SPORTS_UI.emptyText}>Register enrolled students into sports programs and track medical & parent consent approvals.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={SPORTS_UI.table}>
              <thead>
                <tr className={SPORTS_UI.theadTr}>
                  <th className={`${SPORTS_UI.th} whitespace-nowrap`}>Reg ID</th>
                  <th className={SPORTS_UI.th}>Student Details</th>
                  <th className={SPORTS_UI.th}>Class / Gender</th>
                  <th className={SPORTS_UI.th}>Sport</th>
                  <th className={SPORTS_UI.th}>Medical & Parent Consent</th>
                  <th className={SPORTS_UI.th}>Coach</th>
                  <th className={`${SPORTS_UI.th} whitespace-nowrap`}>Status</th>
                  <th className={`${SPORTS_UI.th} text-right whitespace-nowrap`}>Actions</th>
                </tr>
              </thead>
              <tbody className={SPORTS_UI.tbody}>
                {items.map((reg) => (
                  <tr key={reg.registrationId} className={SPORTS_UI.tr}>
                    <td className={`${SPORTS_UI.td} font-mono font-bold text-slate-600 dark:text-slate-300`}>{reg.registrationCode}</td>
                    <td className={SPORTS_UI.td}>
                      <div className="font-bold text-slate-900 dark:text-white">{reg.studentName}</div>
                      <div className="text-[11px] font-mono text-slate-400">{reg.admissionNumber} • {reg.academicYear}</div>
                    </td>
                    <td className={SPORTS_UI.td}>
                      <div className="font-bold text-slate-800 dark:text-slate-200">{reg.className} {reg.sectionName}</div>
                      <div className="text-[11px] text-slate-400">{reg.gender || '—'} • DOB: {reg.dateOfBirth ? formatToDDMMYYYY(reg.dateOfBirth) : '—'}</div>
                    </td>
                    <td className={SPORTS_UI.td}>
                      <div className="font-bold text-sky-600 dark:text-sky-400">{reg.sportName}</div>
                      <div className="text-[11px] text-slate-400">{reg.skillLevel}</div>
                      {reg.eventName && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                            {reg.eventName}
                          </span>
                          {reg.eventMaxParticipants != null && (
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                (reg.eventApprovedCount ?? 0) >= reg.eventMaxParticipants
                                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {reg.eventApprovedCount ?? 0}/{reg.eventMaxParticipants} Approved
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className={SPORTS_UI.td}>
                      <div className="flex items-center gap-1.5">
                        <Badge variant={reg.parentConsent ? 'success' : 'warning'} size="sm" showDot={false}>
                          Consent: {reg.consentStatus || (reg.parentConsent ? 'Provided' : 'Pending')}
                        </Badge>
                        {reg.consentDate && (
                          <span className="text-[11px] font-mono text-slate-400">{formatToDDMMYYYY(reg.consentDate)}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Medical: {reg.medicalFitnessStatus}
                        {canViewMedical && reg.medicalCertificateUrl && (
                          <a href={resolveMediaUrl(reg.medicalCertificateUrl)} target="_blank" rel="noreferrer" className="ml-1.5 text-sky-600 dark:text-sky-400 font-bold hover:underline">
                            Cert
                          </a>
                        )}
                      </div>
                    </td>
                    <td className={`${SPORTS_UI.td} font-semibold text-slate-700 dark:text-slate-300`}>{reg.assignedCoachName || 'Unassigned'}</td>
                    <td className={SPORTS_UI.td}>
                      <Badge
                        variant={
                          reg.registrationStatus === 'Approved' ? 'success' :
                          reg.registrationStatus === 'Rejected' ? 'danger' : 'warning'
                        }
                        size="sm"
                      >
                        {reg.registrationStatus}
                      </Badge>
                    </td>
                    <td className={`${SPORTS_UI.td} text-right`}>
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => openHistory(reg.studentId, reg.studentName)} className={SPORTS_UI.iconBtnView} title="Student Sports History">
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {canProvideConsent && (
                          <button type="button" onClick={() => openConsentModal(reg)} className={SPORTS_UI.iconBtnEdit} title="Parent Consent">
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canApprove && reg.registrationStatus === 'Pending' && (() => {
                          const isEventCapReached =
                            !!reg.eventId &&
                            reg.eventMaxParticipants != null &&
                            (reg.eventApprovedCount ?? 0) >= reg.eventMaxParticipants;
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => handleQuickStatus(reg, 'Approved')}
                                disabled={isEventCapReached}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                title={
                                  isEventCapReached
                                    ? `Maximum limit (${reg.eventMaxParticipants}) reached for ${reg.eventName}`
                                    : 'Approve Registration'
                                }
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickStatus(reg, 'Rejected')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-[11px] font-bold transition-colors cursor-pointer"
                                title="Reject Registration"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                            </>
                          );
                        })()}
                        {canApprove && (
                          <>
                            <button type="button" onClick={() => openEdit(reg)} className={SPORTS_UI.iconBtnEdit} title="Edit">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => setDeletingItem(reg)} className={SPORTS_UI.iconBtnDelete} title="Delete">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {!canApprove && canRegister && (reg.registrationStatus === 'Pending' || !!reg.eventId) && (
                          <button
                            type="button"
                            onClick={() => setDeletingItem(reg)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-[11px] font-bold transition-colors cursor-pointer"
                            title="Cancel registration and unregister"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Pagination currentPage={page} totalItems={total} itemsPerPage={pageSize} onPageChange={setPage} label="registrations" />

      {/* Registration Modal */}
      {isModalOpen &&
        createPortal(
          <div className={SPORTS_UI.modalBackdrop} onClick={() => setIsModalOpen(false)}>
            <div className={`${SPORTS_UI.modalBox} max-w-2xl`} onClick={(e) => e.stopPropagation()}>
              <div className={SPORTS_UI.modalHeader}>
                <h3 className={SPORTS_UI.modalTitle}>
                  {editingItem ? 'Edit Sports Registration' : 'Student Sports Registration'}
                </h3>
                <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn} aria-label="Close">
                  <X className="w-4 h-4 stroke-[2.2]" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className={SPORTS_UI.modalBody}>
                {formError && <div className={SPORTS_UI.formError}>{formError}</div>}

                {isStudentRole ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className={SPORTS_UI.label}>
                        Sports Event <span className="text-rose-500 font-bold ml-0.5">*</span>
                      </label>
                      <select
                        value={form.eventId}
                        onChange={(e) => handleEventSelectChange(e.target.value)}
                        className={SPORTS_UI.select}
                        required
                      >
                        <option value="">
                          {selectableEvents.length === 0 ? '-- All eligible events already registered --' : '-- Select Sports Event --'}
                        </option>
                        {selectableEvents.map((ev) => (
                          <option key={ev.eventId} value={ev.eventId}>
                            {ev.eventName} ({ev.sportName} • {formatToDDMMYYYY(ev.eventDate)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={SPORTS_UI.label}>Skill Level <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <select value={form.skillLevel} onChange={(e) => setForm((p) => ({ ...p, skillLevel: e.target.value as any }))} className={SPORTS_UI.select} required>
                        <option value="">Select Skill Level</option>
                        <option value="Beginner">Beginner</option>
                        <option value="Intermediate">Intermediate</option>
                        <option value="Advanced">Advanced</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className={SPORTS_UI.label}>Academic Year <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <select
                          value={form.academicYear}
                          onChange={(e) => {
                            const nextAy = e.target.value;
                            setForm((p) => {
                              const currentEv = p.eventId ? events.find((ev) => String(ev.eventId) === p.eventId) : undefined;
                              const keepEv = !currentEv || !nextAy || currentEv.academicYear === nextAy;
                              return {
                                ...p,
                                academicYear: nextAy,
                                eventId: keepEv ? p.eventId : '',
                              };
                            });
                          }}
                          className={SPORTS_UI.select}
                          required
                        >
                          <option value="">Select Academic Year</option>
                          {lookups.academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className={SPORTS_UI.label}>Sport <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <select
                          value={form.sportId}
                          onChange={(e) => {
                            const nextSportId = e.target.value;
                            setForm((p) => {
                              const currentEv = p.eventId ? events.find((ev) => String(ev.eventId) === p.eventId) : undefined;
                              const keepEv = !currentEv || !nextSportId || String(currentEv.sportId) === nextSportId;
                              return { ...p, sportId: nextSportId, eventId: keepEv ? p.eventId : '' };
                            });
                          }}
                          className={SPORTS_UI.select}
                          required
                        >
                          <option value="">-- Select Sport --</option>
                          {disciplines.filter((d) => d.status === 'Active').map((d) => <option key={d.sportId} value={d.sportId}>{d.sportName}</option>)}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className={SPORTS_UI.label}>Sports Event</label>
                      <select
                        value={form.eventId}
                        onChange={(e) => handleEventSelectChange(e.target.value)}
                        className={SPORTS_UI.select}
                      >
                        <option value="">
                          {selectableEvents.length === 0 ? '-- All eligible events already registered --' : '-- Select Sports Event --'}
                        </option>
                        {selectableEvents.map((ev) => (
                          <option key={ev.eventId} value={ev.eventId}>
                            {ev.eventName} ({ev.sportName} • {formatToDDMMYYYY(ev.eventDate)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                {!isSingleStudentSelfView && (
                  <div>
                    <label className={SPORTS_UI.label}>Student Lookup <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <SearchableSelect
                      options={studentOptions}
                      value={form.studentId}
                      onChange={(v) => setForm((p) => ({ ...p, studentId: v }))}
                      placeholder="Search by student name or admission number..."
                      disabled={lookups.students.length === 1}
                    />
                  </div>
                )}

                {!isSingleStudentSelfView && selectedStudentObj && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800 text-xs">
                    <div><span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Admission No</span><strong className="font-mono text-slate-900 dark:text-white">{selectedStudentObj.admissionNumber}</strong></div>
                    <div><span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Class & Sec</span><strong className="text-slate-900 dark:text-white">{selectedStudentObj.className} - {selectedStudentObj.sectionName}</strong></div>
                    <div><span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">Gender</span><strong className="text-slate-900 dark:text-white">{selectedStudentObj.gender || '—'}</strong></div>
                    <div><span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block">DOB</span><strong className="font-mono text-slate-900 dark:text-white">{selectedStudentObj.dateOfBirth ? formatToDDMMYYYY(selectedStudentObj.dateOfBirth) : '—'}</strong></div>
                  </div>
                )}

                {!isStudentRole && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className={SPORTS_UI.label}>Registration Date</label>
                      <DateInput value={form.registrationDate} onChange={(e) => setForm((p) => ({ ...p, registrationDate: e.target.value }))} className={`${SPORTS_UI.input} font-mono`} />
                    </div>
                    <div>
                      <label className={SPORTS_UI.label}>Skill Level</label>
                      <select value={form.skillLevel} onChange={(e) => setForm((p) => ({ ...p, skillLevel: e.target.value as any }))} className={SPORTS_UI.select} required>
                        <option value="">Select Skill Level</option>
                        <option value="Beginner">Beginner</option>
                        <option value="Intermediate">Intermediate</option>
                        <option value="Advanced">Advanced</option>
                      </select>
                    </div>
                    <div>
                      <label className={SPORTS_UI.label}>Assigned Coach</label>
                      <select value={form.assignedCoachId} onChange={(e) => setForm((p) => ({ ...p, assignedCoachId: e.target.value }))} className={SPORTS_UI.select}>
                        <option value="">Select Coach</option>
                        {coaches.filter((c) => c.status === 'Active').map((c) => <option key={c.coachId} value={c.coachId}>{c.coachName}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                {/* Medical & Safety Section */}
                {canViewMedical && (
                  <div className={`${SPORTS_UI.subPanel} space-y-3`}>
                    <div className={`${SPORTS_UI.groupLabel} flex items-center gap-1.5 text-slate-700 dark:text-slate-200`}>
                      <FileCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> Medical & Safety Information
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={SPORTS_UI.label}>Medical Fitness Status</label>
                        <select value={form.medicalFitnessStatus} onChange={(e) => setForm((p) => ({ ...p, medicalFitnessStatus: e.target.value }))} className={SPORTS_UI.select}>
                          <option value="">Select Fitness Status</option>
                          <option value="Pending Check">Pending Medical Check</option>
                          <option value="Fit">Medically Fit</option>
                          <option value="Conditional">Conditional / Minor Restriction</option>
                        </select>
                      </div>
                      <div>
                        <label className={SPORTS_UI.label}>Fitness Assessment Date</label>
                        <DateInput value={form.fitnessAssessmentDate} onChange={(e) => setForm((p) => ({ ...p, fitnessAssessmentDate: e.target.value }))} className={`${SPORTS_UI.input} font-mono`} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label className={SPORTS_UI.label}>Medical Restrictions / Allergies</label>
                        <input type="text" value={form.medicalRestrictions} onChange={(e) => setForm((p) => ({ ...p, medicalRestrictions: e.target.value }))} placeholder="Asthma, knee brace, none..." className={SPORTS_UI.input} />
                      </div>
                      <div>
                        <label className={SPORTS_UI.label}>Medical Fitness Certificate</label>
                        <label className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer hover:border-sky-500 transition-colors">
                          <Upload className="w-3.5 h-3.5 text-sky-600" />
                          <span>{uploadingDoc === 'medical' ? 'Uploading...' : form.medicalCertificateUrl ? 'Uploaded (Replace)' : 'Upload Certificate'}</span>
                          <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => e.target.files?.[0] && handleFileUpload('medical', e.target.files[0])} className="hidden" />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {!isStudentRole && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.parentConsent}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            parentConsent: e.target.checked,
                            consentStatus: e.target.checked ? 'Provided' : 'Pending',
                          }))
                        }
                        className="w-4 h-4 rounded accent-sky-600 cursor-pointer"
                      />
                      <span>Parent / Guardian Consent Obtained</span>
                    </label>
                    <label className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-xl border border-dashed border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 cursor-pointer hover:bg-white/60 dark:hover:bg-slate-900/40 transition-colors">
                      <Upload className="w-3.5 h-3.5 text-amber-600" />
                      <span>{uploadingDoc === 'consent' ? 'Uploading...' : form.consentDocumentUrl ? 'Consent Doc Uploaded' : 'Upload Consent Doc'}</span>
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => e.target.files?.[0] && handleFileUpload('consent', e.target.files[0])} className="hidden" />
                    </label>
                  </div>
                )}

                <div className={SPORTS_UI.modalFooter}>
                  <button type="button" onClick={() => setIsModalOpen(false)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                  <button type="submit" disabled={saving || (isStudentRole && !editingItem && selectableEvents.length === 0)} className={SPORTS_UI.btnPrimary}>
                    {saving ? 'Saving...' : editingItem ? 'Update Registration' : 'Submit Registration'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* Parent Consent Modal */}
      {consentModalItem &&
        createPortal(
          <div className={SPORTS_UI.modalBackdrop} onClick={() => setConsentModalItem(null)}>
            <div className={`${SPORTS_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
              <div className={SPORTS_UI.modalHeader}>
                <h3 className={SPORTS_UI.modalTitle}>Parent Consent — {consentModalItem.studentName}</h3>
                <button type="button" onClick={() => setConsentModalItem(null)} className={SPORTS_UI.modalCloseBtn} aria-label="Close"><X className="w-4 h-4 stroke-[2.2]" /></button>
              </div>
              <form onSubmit={handleSaveConsent} className={SPORTS_UI.modalBody}>
                <p className="text-xs text-slate-500 dark:text-slate-400">Sport: <strong className="text-slate-900 dark:text-white">{consentModalItem.sportName}</strong> ({consentModalItem.academicYear})</p>
                <div>
                  <label className={SPORTS_UI.label}>Consent Decision <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select value={consentForm.consentStatus} onChange={(e) => setConsentForm({ ...consentForm, consentStatus: e.target.value as any })} className={SPORTS_UI.select}>
                    <option value="Provided">Provide Consent</option>
                    <option value="Declined">Decline Consent</option>
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Signed Consent Document (Optional)</label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold cursor-pointer hover:border-sky-500 transition-colors">
                    <Upload className="w-4 h-4 text-sky-600" />
                    <span>{uploadingDoc === 'consent' ? 'Uploading...' : consentForm.consentDocumentUrl ? 'Uploaded (Click to replace)' : 'Upload Consent Form'}</span>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => e.target.files?.[0] && handleFileUpload('consent', e.target.files[0])} className="hidden" />
                  </label>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Remarks</label>
                  <input type="text" value={consentForm.remarks} onChange={(e) => setConsentForm({ ...consentForm, remarks: e.target.value })} className={SPORTS_UI.input} />
                </div>
                <div className={SPORTS_UI.modalFooter}>
                  <button type="button" onClick={() => setConsentModalItem(null)} className={SPORTS_UI.btnSecondary}>Cancel</button>
                  <button type="submit" disabled={saving} className={SPORTS_UI.btnPrimary}>{saving ? 'Saving...' : 'Save Consent'}</button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* History Modal (with Medical & Injury History) */}
      {historyStudent &&
        createPortal(
          <div className={SPORTS_UI.modalBackdrop} onClick={() => setHistoryStudent(null)}>
            <div className={`${SPORTS_UI.modalBox} max-w-2xl max-h-[85vh]`} onClick={(e) => e.stopPropagation()}>
              <div className={SPORTS_UI.modalHeader}>
                <h3 className={SPORTS_UI.modalTitle}>Sports & Safety History — {historyStudent.name}</h3>
                <button type="button" onClick={() => setHistoryStudent(null)} className={SPORTS_UI.modalCloseBtn} aria-label="Close"><X className="w-4 h-4 stroke-[2.2]" /></button>
              </div>
              <div className={SPORTS_UI.modalBody}>
                <h4 className={SPORTS_UI.groupLabel}>Registrations</h4>
                {(historyStudent.data?.registrations || []).length === 0 ? <p className="text-xs text-slate-400">No registrations.</p> : (
                  <div className="space-y-1.5">
                    {historyStudent.data.registrations.map((r) => (
                      <div key={r.registrationId} className={`${SPORTS_UI.subPanel} p-2.5 text-xs flex justify-between items-center`}>
                        <span><strong className="text-slate-900 dark:text-white">{r.sportName}</strong> ({r.academicYear}) • {r.skillLevel} • Consent: {r.consentStatus || (r.parentConsent ? 'Yes' : 'No')}</span>
                        <Badge variant={r.registrationStatus === 'Approved' ? 'success' : r.registrationStatus === 'Rejected' ? 'danger' : 'warning'} size="sm">{r.registrationStatus}</Badge>
                      </div>
                    ))}
                  </div>
                )}
                <h4 className={`${SPORTS_UI.groupLabel} pt-2`}>Achievements</h4>
                {(historyStudent.data?.achievements || []).length === 0 ? <p className="text-xs text-slate-400">No achievements yet.</p> : (
                  <div className="space-y-1.5">
                    {historyStudent.data.achievements.map((a) => (
                      <div key={a.achievementId} className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800 text-xs flex justify-between items-center">
                        <span><strong className="text-slate-900 dark:text-white">{a.achievementTitle}</strong> • {a.sportName} ({a.competitionLevel})</span>
                        <span className="font-extrabold text-amber-600 dark:text-amber-400">{a.position} ({a.medalType})</span>
                      </div>
                    ))}
                  </div>
                )}
                {canViewMedical && (
                  <>
                    <h4 className={`${SPORTS_UI.groupLabel} pt-2`}>Injury & Safety History</h4>
                    {(historyStudent.data?.incidents || []).length === 0 ? <p className="text-xs text-slate-400">No injury incidents reported.</p> : (
                      <div className="space-y-1.5">
                        {historyStudent.data.incidents.map((inc) => (
                          <div key={inc.incidentId} className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800 text-xs flex justify-between items-center">
                            <span><strong className="text-slate-900 dark:text-white">{inc.injuryType}</strong> ({inc.sportName}) — {inc.injuryDescription}</span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">{inc.severity} • {inc.recoveryStatus}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      <ConfirmModal
        isOpen={!!deletingItem}
        title={canApprove ? 'Delete Registration' : 'Cancel Registration'}
        message={
          canApprove
            ? `Remove sports registration for "${deletingItem?.studentName}" (${deletingItem?.eventName || deletingItem?.sportName})?`
            : `Cancel registration and unregister "${deletingItem?.studentName}" from "${deletingItem?.eventName || deletingItem?.sportName}"?`
        }
        confirmLabel={canApprove ? 'Delete' : 'Unregister'}
        variant="danger"
        onCancel={() => setDeletingItem(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
