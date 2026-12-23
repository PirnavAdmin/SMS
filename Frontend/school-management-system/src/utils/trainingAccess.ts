import { Announcement, Staff, User } from '../types';

export const normalizeStaffNumericId = (id?: string | number | null): string => {
  if (id === undefined || id === null) return '';
  const raw = String(id).trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return digits || raw.toLowerCase();
};

export const isStaffIdMatch = (a?: string | number | null, b?: string | number | null): boolean => {
  const normA = normalizeStaffNumericId(a);
  const normB = normalizeStaffNumericId(b);
  return Boolean(normA && normB && normA === normB);
};

export const isTrainingManagerRole = (roleStr?: string | null): boolean => {
  const role = String(roleStr || '').toLowerCase().trim();
  if (!role) return false;
  if (
    role.includes('warden') ||
    role.includes('librarian') ||
    role.includes('library') ||
    role.includes('driver') ||
    role.includes('attendant') ||
    role.includes('accountant') ||
    role.includes('canteen') ||
    role.includes('doctor') ||
    role.includes('nurse') ||
    role.includes('coach') ||
    role.includes('student') ||
    role.includes('parent')
  ) {
    return false;
  }
  return (
    role.includes('super admin') ||
    role.includes('superadmin') ||
    role.includes('admin') ||
    role.includes('principal') ||
    role.includes('director') ||
    role.includes('coordinator') ||
    role === 'hr' ||
    role.includes('hr manager')
  );
};

export const resolveCurrentUserStaffRecord = (
  user: User | null | undefined,
  staffList: Staff[] | undefined
): Staff | null => {
  if (!user || !Array.isArray(staffList) || staffList.length === 0) return null;

  const userStaffId = user.staffId ? String(user.staffId) : '';
  const userEmail = String(user.email || '').trim().toLowerCase();
  const userEmpId = String(user.empId || '').trim().toLowerCase();
  const userName = String(user.name || '').trim().toLowerCase();

  if (userStaffId) {
    const byId = staffList.find(s => isStaffIdMatch(s.id, userStaffId) || isStaffIdMatch((s as any).staffId, userStaffId));
    if (byId) return byId;
  }
  if (userEmail) {
    const byEmail = staffList.find(s => String(s.email || '').trim().toLowerCase() === userEmail);
    if (byEmail) return byEmail;
  }
  if (userEmpId) {
    const byEmp = staffList.find(s => String(s.empId || (s as any).employeeId || '').trim().toLowerCase() === userEmpId);
    if (byEmp) return byEmp;
  }
  if (userName) {
    const byName = staffList.find(s => {
      const fullName = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
      return fullName === userName || String(s.name || '').trim().toLowerCase() === userName;
    });
    if (byName) return byName;
  }
  return null;
};

export const resolveCurrentUserStaffIds = (
  user: User | null | undefined,
  staffList: Staff[] | undefined
): { staffId: string | null; staffRecord: Staff | null; empId: string; email: string; fullName: string } => {
  const staffRecord = resolveCurrentUserStaffRecord(user, staffList);
  const directStaffId = user?.staffId ? normalizeStaffNumericId(user.staffId) : '';
  const recordStaffId = staffRecord ? normalizeStaffNumericId(staffRecord.id) : '';
  const staffId = directStaffId || recordStaffId || null;
  const empId = String(staffRecord?.empId || (staffRecord as any)?.employeeId || user?.empId || '').trim().toLowerCase();
  const email = String(staffRecord?.email || user?.email || '').trim().toLowerCase();
  const fullName = staffRecord
    ? `${staffRecord.firstName || ''} ${staffRecord.lastName || ''}`.trim() || staffRecord.name || ''
    : String(user?.name || '').trim();
  return { staffId, staffRecord, empId, email, fullName };
};

export const isTeachingStaffMember = (
  roleStr?: string | null,
  staffRecord?: Partial<Staff> | null
): boolean => {
  const role = String(staffRecord?.role || roleStr || '').toLowerCase();
  const cat = String((staffRecord as any)?.employeeCategory || (staffRecord as any)?.employeeType || '').toLowerCase();
  const dept = String(staffRecord?.department || '').toLowerCase();
  const desig = String(staffRecord?.designation || '').toLowerCase();

  if (cat.includes('non-teaching') || cat.includes('non teaching')) return false;
  if (cat.includes('teaching') || cat.includes('faculty')) return true;

  return (
    role.includes('teacher') ||
    role.includes('faculty') ||
    role.includes('lecturer') ||
    role.includes('professor') ||
    desig.includes('teacher') ||
    desig.includes('faculty') ||
    desig.includes('pgt') ||
    desig.includes('tgt') ||
    desig.includes('prt') ||
    dept.includes('teaching') ||
    dept === 'academics'
  );
};

export const matchesTargetRoleType = (
  targetRoleType: string | undefined | null,
  roleStr?: string | null,
  staffRecord?: Partial<Staff> | null
): boolean => {
  const target = String(targetRoleType || '').toLowerCase().trim();
  if (!target || target === 'all' || target === 'all staff' || target === 'both' || target.includes('both')) {
    return true;
  }
  const isTeaching = isTeachingStaffMember(roleStr, staffRecord);
  if (target.includes('non-teaching') || target.includes('non teaching')) {
    return !isTeaching;
  }
  if (target.includes('teaching')) {
    return isTeaching;
  }
  return true;
};

const matchesParticipantList = (
  participants: Array<{
    staffId?: string | number;
    employeeId?: string | number;
    staffEmployeeId?: string;
    staffEmail?: string;
    staffName?: string;
    employeeName?: string;
  }> | undefined,
  identity: { staffId: string | null; empId: string; email: string; fullName: string }
): boolean => {
  if (!Array.isArray(participants) || participants.length === 0) return false;
  const nameLower = identity.fullName.trim().toLowerCase();
  return participants.some(p => {
    const pId = p.staffId ?? p.employeeId;
    if (identity.staffId && isStaffIdMatch(pId, identity.staffId)) return true;
    const pEmp = String(p.staffEmployeeId || '').trim().toLowerCase();
    if (identity.empId && pEmp && pEmp === identity.empId) return true;
    const pEmail = String(p.staffEmail || '').trim().toLowerCase();
    if (identity.email && pEmail && pEmail === identity.email) return true;
    const pName = String(p.staffName || p.employeeName || '').trim().toLowerCase();
    if (nameLower && pName && pName === nameLower) return true;
    return false;
  });
};

export const isWorkshopVisibleToUser = (
  workshop: any,
  user: User | null | undefined,
  roleStr: string | undefined | null,
  staffList: Staff[] | undefined
): boolean => {
  if (!workshop) return false;
  if (isTrainingManagerRole(roleStr)) return true;

  const identity = resolveCurrentUserStaffIds(user, staffList);
  const participants = workshop.participants || [];
  if (Array.isArray(participants) && participants.length > 0) {
    return matchesParticipantList(participants, identity);
  }
  return matchesTargetRoleType(workshop.targetRoleType, roleStr, identity.staffRecord);
};

export const isAssessmentVisibleToUser = (
  assessment: any,
  user: User | null | undefined,
  roleStr: string | undefined | null,
  staffList: Staff[] | undefined
): boolean => {
  if (!assessment) return false;
  if (isTrainingManagerRole(roleStr)) return true;

  const identity = resolveCurrentUserStaffIds(user, staffList);
  const candidates = assessment.candidates || assessment.results || [];
  if (Array.isArray(candidates) && candidates.length > 0) {
    return matchesParticipantList(candidates, identity);
  }
  const targetType = assessment.employeeTypeFilter || assessment.targetEmployeeType || assessment.targetRoleType;
  return matchesTargetRoleType(targetType, roleStr, identity.staffRecord);
};

const getLocalTodayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const buildTrainingNotifications = (
  workshops: any[],
  assessments: any[],
  user: User | null | undefined,
  roleStr: string | undefined | null,
  staffList: Staff[] | undefined
): Announcement[] => {
  const normalizedRole = String(roleStr || user?.role || '').toLowerCase().trim();
  if (!normalizedRole || normalizedRole.includes('student') || normalizedRole.includes('parent')) {
    return [];
  }

  const todayStr = getLocalTodayIso();
  const isManager = isTrainingManagerRole(normalizedRole);
  const items: Announcement[] = [];

  (Array.isArray(workshops) ? workshops : []).forEach((w: any) => {
    if (!w) return;
    const status = String(w.status || '').trim().toLowerCase();
    if (status === 'cancelled' || status === 'completed') return;

    const rawId = w.workshopId ?? String(w.id || '').replace(/^WKS-/i, '');
    if (!rawId) return;

    const startDate = w.startDate ? String(w.startDate).split('T')[0] : '';
    const endDate = w.endDate ? String(w.endDate).split('T')[0] : startDate;
    const createdDate = w.createdAt ? String(w.createdAt).split('T')[0] : '';
    const effectiveEnd = endDate || startDate;
    if (effectiveEnd && effectiveEnd < todayStr && createdDate !== todayStr) return;

    if (!isWorkshopVisibleToUser(w, user, normalizedRole, staffList)) return;

    const displayDate = startDate && startDate >= todayStr
      ? startDate
      : (effectiveEnd && effectiveEnd >= todayStr ? effectiveEnd : todayStr);
    const titleText = String(w.title || w.workshopName || 'Workshop').trim();
    const timeWindow = w.startTime ? ` (${w.startTime}${w.endTime ? ` - ${w.endTime}` : ''})` : '';
    const venuePart = w.venue ? ` at ${w.venue}` : '';
    const trainerPart = w.trainerName ? ` Trainer: ${w.trainerName}.` : '';
    const targetLabel = w.targetRoleType || 'All Staff';
    const participantCount = Array.isArray(w.participants) ? w.participants.length : 0;
    const audienceSummary = isManager
      ? ` Assigned to ${participantCount} employee${participantCount === 1 ? '' : 's'} (${targetLabel}).`
      : ' You are enrolled in this workshop.';

    items.push({
      id: `training-workshop-${rawId}`,
      title: `Workshop: ${titleText}`,
      content: `${w.category || 'Faculty Training'} on ${startDate || displayDate}${endDate && endDate !== startDate ? ` to ${endDate}` : ''}${timeWindow}${venuePart}.${trainerPart}${audienceSummary}`,
      targetAudience: targetLabel,
      date: displayDate,
      author: w.trainerName || 'School Administration',
      category: 'WORKSHOP',
      targetClass: '',
      targetSection: '',
      branch: w.branch || '',
      academicYear: '',
    });
  });

  (Array.isArray(assessments) ? assessments : []).forEach((a: any) => {
    if (!a) return;
    if (a.notifyParticipants === false || a.options?.notifyParticipants === false) return;
    const status = String(a.status || '').trim().toLowerCase();
    if (status === 'cancelled' || status === 'completed' || status === 'evaluated') return;

    const rawId = a.assessmentId ?? String(a.id || '').replace(/^ASM-/i, '');
    if (!rawId) return;

    const scheduledDate = a.scheduledDate ? String(a.scheduledDate).split('T')[0] : (a.date ? String(a.date).split('T')[0] : '');
    const createdDate = a.createdAt ? String(a.createdAt).split('T')[0] : '';
    if (scheduledDate && scheduledDate < todayStr && createdDate !== todayStr) return;

    if (!isAssessmentVisibleToUser(a, user, normalizedRole, staffList)) return;

    const displayDate = scheduledDate && scheduledDate >= todayStr ? scheduledDate : todayStr;

    const titleText = String(a.assessmentName || 'Competency Assessment').trim();
    const timeWindow = a.startTime ? ` (${a.startTime}${a.endTime ? ` - ${a.endTime}` : ''})` : '';
    const venuePart = a.venue ? ` at ${a.venue}` : '';
    const evaluatorPart = (a.mainEvaluator || a.evaluatorName) ? ` Evaluator: ${a.mainEvaluator || a.evaluatorName}.` : '';
    const targetLabel = a.employeeTypeFilter || a.targetEmployeeType || 'All Staff';
    const candidateCount = Array.isArray(a.candidates)
      ? a.candidates.length
      : (Array.isArray(a.results) ? a.results.length : (Number(a.candidatesCount) || 0));
    const audienceSummary = isManager
      ? ` Assigned to ${candidateCount} candidate${candidateCount === 1 ? '' : 's'} (${targetLabel}).`
      : ' You are assigned to this assessment.';

    items.push({
      id: `training-assessment-${rawId}`,
      title: `Assessment: ${titleText}`,
      content: `${a.assessmentType || 'Competency Evaluation'} on ${scheduledDate || todayStr}${timeWindow}${venuePart}.${evaluatorPart}${audienceSummary}`,
      targetAudience: targetLabel,
      date: displayDate,
      author: a.mainEvaluator || a.evaluatorName || 'School Administration',
      category: 'ASSESSMENT',
      targetClass: '',
      targetSection: '',
      branch: a.branchFilter || a.branch || '',
      academicYear: '',
    });
  });

  return items;
};
