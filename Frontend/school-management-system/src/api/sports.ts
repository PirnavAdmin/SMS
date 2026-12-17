import { apiClient } from './client';

// ============================
// SPORTS MANAGEMENT API SERVICE
// ============================

// Local calendar YYYY-MM-DD (avoids UTC off-by-1-day timezone drift)
export const getLocalTodayIso = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export interface SportsLookupsResponse {
  students: Array<{
    studentId: number;
    admissionNumber: string;
    rollNumber: string;
    studentName: string;
    gender?: string;
    dateOfBirth?: string;
    className: string;
    sectionName: string;
    branchName: string;
    email?: string;
  }>;
  staff: Array<{
    staffId: number;
    employeeId?: string;
    fullName: string;
    department?: string;
    designation?: string;
    qualification?: string;
    phone?: string;
    email?: string;
    employmentType?: string;
    employmentStatus?: string;
    isActive?: boolean;
    branchName?: string;
    joiningDate?: string;
  }>;
  academicYears: string[];
  classes: Array<{ classId: number; className: string; academicYear?: string; campusLocation?: string }>;
  sections: Array<{ sectionId: number; sectionName: string; classId: number }>;
  branches: string[];
}

export interface SportDisciplineDto {
  sportId: number;
  sportCode: string;
  sportName: string;
  sportCategory: 'Individual' | 'Team';
  sportType: 'Indoor' | 'Outdoor';
  description?: string;
  minPlayers: number;
  maxPlayers: number;
  genderEligibility: 'Boys' | 'Girls' | 'Both';
  ageGroup?: string;
  requiredEquipment: string[];
  imageUrl?: string;
  status: 'Active' | 'Inactive';
  branchName?: string;
  registeredCount: number;
  teamCount: number;
  createdAt: string;
}

export interface SportsCoachDto {
  coachId: number;
  coachCode: string;
  staffId?: number;
  employeeId?: string;
  coachName: string;
  department: string;
  designation: string;
  sportSpecialization: string[];
  certifications?: string;
  assignedSportIds?: number[];
  qualification?: string;
  experience?: string;
  contactNumber?: string;
  email?: string;
  assignedClassIds?: number[];
  assignedClasses: string[];
  assignedTeams: string[];
  employmentType: 'Permanent' | 'Contract' | 'External' | string;
  employmentStatus?: string;
  isStaffActive?: boolean;
  joiningDate?: string;
  status: 'Active' | 'Inactive';
  branchName?: string;
  weeklySessionsCount: number;
  activeTeamsCount: number;
}

export interface SportsRegistrationDto {
  registrationId: number;
  registrationCode: string;
  academicYear: string;
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  gender?: string;
  dateOfBirth?: string;
  sportId: number;
  sportName: string;
  eventId?: number;
  eventCode?: string;
  eventName?: string;
  eventMaxParticipants?: number;
  eventApprovedCount?: number;
  registrationDate: string;
  participationCategory?: string;
  skillLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  previousExperience?: string;
  previousAchievements?: string;
  medicalFitnessStatus: string;
  medicalCertificateUrl?: string;
  medicalRestrictions?: string;
  emergencyContact?: string;
  fitnessAssessmentDate?: string;
  parentConsent: boolean;
  consentStatus: 'Pending' | 'Provided' | 'Declined';
  consentDate?: string;
  consentDocumentUrl?: string;
  assignedCoachId?: number;
  assignedCoachName?: string;
  registrationStatus: 'Pending' | 'Approved' | 'Rejected';
  remarks?: string;
  branchName?: string;
}

export interface SportsTeamMemberDto {
  teamMemberId: number;
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  gender?: string;
  position?: string;
  jerseyNumber?: string;
  memberRole: string;
  fitnessStatus: string;
  joinedDate: string;
}

export interface SportsTeamDto {
  teamId: number;
  teamCode: string;
  teamName: string;
  academicYear: string;
  sportId: number;
  sportName: string;
  teamCategory: 'Boys' | 'Girls' | 'Mixed';
  classGroup?: string;
  section?: string;
  ageCategory?: string;
  captainStudentId?: number;
  captainName?: string;
  viceCaptainStudentId?: number;
  viceCaptainName?: string;
  assignedCoachId?: number;
  assignedCoachName?: string;
  maxTeamSize: number;
  formationDate: string;
  teamStatus: 'Active' | 'Inactive' | 'Archived';
  branchName?: string;
  membersCount: number;
  achievementsCount: number;
  members: SportsTeamMemberDto[];
}

export interface SportsEventDto {
  eventId: number;
  eventCode: string;
  eventName: string;
  academicYear: string;
  eventType: 'Sports Day' | 'Tournament' | 'Competition';
  sportId: number;
  sportName: string;
  competitionLevel: 'Intra-School' | 'Inter-School' | 'District' | 'State' | 'National';
  participantType?: 'Individual' | 'Team';
  eventDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  eligibleClasses: string[];
  genderCategory: 'Boys' | 'Girls' | 'Both';
  ageCategory?: string;
  maxParticipants: number;
  registrationStartDate?: string;
  registrationDeadline?: string;
  eventCoordinator?: string;
  participatingSchools?: string[];
  winnerName?: string;
  runnerUpName?: string;
  matchesCount?: number;
  assignedCoachId?: number;
  assignedCoachName?: string;
  eventDescription?: string;
  eventStatus: 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled';
  branchName?: string;
  participantsCount: number;
}

export interface EventParticipantDto {
  participantId: number;
  eventId: number;
  participantType: 'Individual' | 'Team';
  studentId?: number;
  studentName?: string;
  admissionNumber?: string;
  className?: string;
  teamId?: number;
  teamName?: string;
  matchRound?: string;
  registrationDate: string;
  attendanceStatus: string;
  registrationId?: number;
  approvalStatus?: 'Pending' | 'Approved' | 'Rejected' | string;
  remarks?: string;
}

export interface SportsTimetableDto {
  timetableId: number;
  timetableCode: string;
  academicYear: string;
  sportId: number;
  sportName: string;
  classId?: number;
  className?: string;
  sectionId?: number;
  sectionName?: string;
  coachId?: number;
  coachName?: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  groundVenue: string;
  sessionType: 'Academic Period' | 'Sports Day' | 'Tournament' | 'Practice' | 'Training' | 'Competition' | string;
  sessionTitle?: string;
  isTemporary?: boolean;
  effectiveFrom?: string;
  effectiveTo?: string;
  eventId?: number;
  eventName?: string;
  source?: 'Academic' | 'Temporary' | string;
  isReadOnly?: boolean;
  periodName?: string;
  subjectName?: string;
  maxStudents: number;
  remarks?: string;
  status: 'Active' | 'Inactive' | 'Draft' | 'Published' | string;
  branchName?: string;
}

export interface SportsAttendanceDto {
  attendanceId: number;
  attendanceCode: string;
  academicYear: string;
  attendanceDate: string;
  sportId: number;
  sportName: string;
  sessionType: string;
  timetableId?: number;
  eventId?: number;
  eventName?: string;
  coachId?: number;
  coachName?: string;
  className?: string;
  sectionName?: string;
  studentId: number;
  admissionNumber: string;
  studentName: string;
  attendanceStatus: 'Present' | 'Absent' | 'Late' | 'Excused';
  remarks?: string;
  markedBy?: string;
  markedByRole?: string;
}

export interface SportsResultDto {
  resultId: number;
  resultCode: string;
  academicYear: string;
  eventId: number;
  eventName: string;
  eventStatus: string;
  sportId: number;
  sportName: string;
  competitionLevel: string;
  competitionCategory?: string;
  participantType: 'Individual' | 'Team';
  studentId?: number;
  studentName?: string;
  admissionNumber?: string;
  teamId?: number;
  teamName?: string;
  matchRound?: string;
  score?: string;
  position: string;
  medalType: 'Gold' | 'Silver' | 'Bronze' | 'None';
  achievementTitle?: string;
  achievementDescription?: string;
  achievementDate: string;
  certificateNumber?: string;
  certificateFileUrl?: string;
  remarks?: string;
}

export interface SportsAchievementDto {
  achievementId: number;
  resultId?: number;
  academicYear: string;
  eventId?: number;
  eventName?: string;
  sportId: number;
  sportName: string;
  studentId: number;
  studentName: string;
  admissionNumber: string;
  className: string;
  teamId?: number;
  teamName?: string;
  competitionLevel: string;
  position: string;
  medalType: string;
  achievementTitle: string;
  achievementDescription?: string;
  achievementDate: string;
  certificateNumber?: string;
  certificateFileUrl?: string;
  remarks?: string;
}

export interface SportsEquipmentDto {
  equipmentId: number;
  equipmentCode: string;
  equipmentName: string;
  sportId?: number;
  sportName?: string;
  sportCategory?: string;
  equipmentType?: string;
  totalQuantity: number;
  availableQuantity: number;
  issuedQuantity?: number;
  damagedQuantity: number;
  lostQuantity: number;
  purchaseDate?: string;
  purchaseCost: number;
  supplierName?: string;
  storageLocation?: string;
  equipmentCondition: 'Good' | 'Damaged' | 'Under Repair';
  assignedCoachId?: number;
  assignedCoachName?: string;
  status: string;
  branchName?: string;
}

export interface EquipmentTransactionDto {
  transactionId: number;
  transactionCode: string;
  equipmentId: number;
  equipmentName: string;
  equipmentCode: string;
  transactionType: string;
  quantity: number;
  coachId?: number;
  coachName?: string;
  issuedToName?: string;
  issuedDate: string;
  expectedReturnDate?: string;
  returnedDate?: string;
  conditionOnReturn?: string;
  returnedQuantity: number;
  damagedQuantity: number;
  lostQuantity: number;
  remarks?: string;
  handledBy?: string;
  status: string;
}

export interface CompetitionMatchDto {
  matchId: number;
  matchCode: string;
  eventId: number;
  matchTitle: string;
  matchRound?: string;
  opponentSchool?: string;
  opponentDetails?: string;
  teamId?: number;
  teamName?: string;
  matchDate: string;
  matchTime?: string;
  venue?: string;
  teamScore?: string;
  opponentScore?: string;
  winnerName?: string;
  runnerUpName?: string;
  status: 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';
  remarks?: string;
}

export interface SportsIncidentDto {
  incidentId: number;
  incidentCode: string;
  academicYear: string;
  studentId: number;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  sportId: number;
  sportName: string;
  eventId?: number;
  eventName?: string;
  timetableId?: number;
  timetableSummary?: string;
  incidentDateTime: string;
  injuryDescription: string;
  injuryType: string;
  severity: 'Minor' | 'Moderate' | 'Severe' | 'Critical';
  firstAidProvided: boolean;
  firstAidDetails?: string;
  hospitalReferral: boolean;
  hospitalDetails?: string;
  parentNotified: boolean;
  parentNotifiedAt?: string;
  recoveryStatus: 'Under Observation' | 'Resting' | 'Recovering' | 'Cleared to Play';
  followUpRemarks?: string;
  reportedBy?: string;
  branchName?: string;
}

export interface SportsIncidentNotificationResult {
  emailSent: boolean;
  emailRecipients: string[];
  emailError?: string;
  smsSent: boolean;
  smsRecipients: string[];
  smsError?: string;
  portalSent: boolean;
  portalReceiverId?: string;
  portalError?: string;
  anyDelivered?: boolean;
  summary?: string;
}

export interface SportsDashboardData {
  summary: {
    totalSports: number;
    registeredStudents: number;
    activeTeams: number;
    totalCoaches: number;
    upcomingEvents: number;
    completedEvents: number;
    attendancePercentage: number;
    totalAchievements: number;
    totalMedals: number;
    availableEquipment: number;
  };
  analytics: {
    sportWiseParticipation: Array<{ sportId: number; sportName: string; count: number }>;
    classWiseParticipation: Array<{ className: string; count: number }>;
    genderSplit: { boys: number; girls: number; other: number };
    monthlyAttendance: Array<{ month: string; present: number; total: number; percentage: number }>;
    eventParticipation: Array<{ eventId: number; eventName: string; participants: number; maxParticipants: number }>;
    medalDistribution: { gold: number; silver: number; bronze: number; participation: number };
    topStudents: Array<{ studentId: number; studentName: string; className: string; totalAwards: number; goldCount: number; silverCount: number; bronzeCount: number }>;
    coachStudentAllocation: Array<{ coachId: number; coachName: string; designation: string; registeredStudents: number; teamPlayers: number; activeTeams: number }>;
  };
  sections: {
    upcomingEvents: Array<{ eventId: number; eventName: string; sportName: string; eventDate: string; startTime: string; venue: string; competitionLevel: string; eventStatus: string; participantsCount: number }>;
    recentActivities: Array<{ type: string; title: string; status: string; date: string }>;
    recentAchievements: Array<{ achievementId: number; achievementTitle: string; studentName: string; sportName: string; medalType: string; position: string; competitionLevel: string; achievementDate: string }>;
    topTeams: Array<{ teamId: number; teamName: string; sportName: string; membersCount: number; achievementsCount: number }>;
    equipmentSummary: {
      totalItems: number;
      totalUnits: number;
      availableUnits: number;
      damagedUnits: number;
      lowStockItems: Array<{ equipmentId: number; equipmentName: string; availableQuantity: number; totalQuantity: number; status: string }>;
    };
  };
}

const qs = (params: Record<string, any>) => {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'All') {
      sp.set(k, String(v));
    }
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
};

export function getClassOrderRank(className?: string | null): number {
  const normalized = (className || '').trim().toLowerCase();
  if (!normalized) return 9999;
  if (normalized.includes('nursery') || normalized.includes('play')) return 1;
  if (normalized.includes('lkg') || normalized.includes('pp1') || normalized.includes('pre-kg') || normalized.includes('pre kg')) return 2;
  if (normalized.includes('ukg') || normalized.includes('pp2') || normalized === 'kg' || normalized.endsWith(' kg')) return 3;

  const match = normalized.match(/\d+/);
  if (match) {
    return 10 + parseInt(match[0], 10);
  }
  return 999;
}

export function sortClassesAscending<T extends { className?: string | null; classId?: number }>(classes: T[]): T[] {
  return [...(classes || [])].sort((a, b) => {
    const rankDiff = getClassOrderRank(a.className) - getClassOrderRank(b.className);
    if (rankDiff !== 0) return rankDiff;
    return (a.className || '').localeCompare(b.className || '', undefined, { numeric: true, sensitivity: 'base' });
  });
}

export const fetchSportsLookupsApi = async (params: { branch?: string; academicYear?: string } = {}): Promise<SportsLookupsResponse> => {
  const res = await apiClient(`/api/sports/lookups${qs(params)}`);
  const data: SportsLookupsResponse = res?.data ?? res;
  if (data && Array.isArray(data.classes)) {
    return { ...data, classes: sortClassesAscending(data.classes) };
  }
  return data;
};

export const uploadSportsFileApi = async (file: File, folder = 'general'): Promise<string> => {
  const form = new FormData();
  form.append('file', file);
  form.append('folder', folder);
  const res = await apiClient('/api/sports/upload', { method: 'POST', body: form });
  return res?.url || '';
};

export const fetchSportsDashboardApi = async (params: { academicYear?: string; branch?: string } = {}) => {
  const res = await apiClient(`/api/sports/dashboard${qs(params)}`);
  return res?.data ?? res;
};

// Sports Master
export const fetchSportsDisciplinesApi = async (params: Record<string, any> = {}) => {
  return apiClient(`/api/sports/disciplines${qs(params)}`);
};
export const createSportDisciplineApi = async (payload: any) =>
  apiClient('/api/sports/disciplines', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportDisciplineApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/disciplines/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportDisciplineApi = async (id: number) =>
  apiClient(`/api/sports/disciplines/${id}`, { method: 'DELETE' });

// Coaches
export const fetchEligibleSportsCoachStaffApi = async (params: { search?: string; branch?: string } = {}) =>
  apiClient(`/api/sports/coaches/eligible-staff${qs(params)}`);
export const fetchSportsCoachesApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/coaches${qs(params)}`);
export const createSportsCoachApi = async (payload: any) =>
  apiClient('/api/sports/coaches', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsCoachApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/coaches/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsCoachApi = async (id: number) =>
  apiClient(`/api/sports/coaches/${id}`, { method: 'DELETE' });
export const fetchCoachWorkloadApi = async (id: number) =>
  apiClient(`/api/sports/coaches/${id}/workload`);

// Registrations
export const fetchSportsRegistrationsApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/registrations${qs(params)}`);
export const fetchStudentSportsHistoryApi = async (studentId: number) =>
  apiClient(`/api/sports/registrations/student/${studentId}`);
export const createSportsRegistrationApi = async (payload: any) =>
  apiClient('/api/sports/registrations', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsRegistrationApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/registrations/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const updateRegistrationStatusApi = async (id: number, payload: { status: string; assignedCoachId?: number; remarks?: string }) =>
  apiClient(`/api/sports/registrations/${id}/status`, { method: 'PATCH', body: JSON.stringify(payload) });
export const updateRegistrationConsentApi = async (
  id: number,
  payload: { parentConsent: boolean; consentStatus: string; consentDocumentUrl?: string; remarks?: string },
) => apiClient(`/api/sports/registrations/${id}/consent`, { method: 'PATCH', body: JSON.stringify(payload) });
export const deleteSportsRegistrationApi = async (id: number) =>
  apiClient(`/api/sports/registrations/${id}`, { method: 'DELETE' });

// Teams
export const fetchSportsTeamsApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/teams${qs(params)}`);
export const createSportsTeamApi = async (payload: any) =>
  apiClient('/api/sports/teams', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsTeamApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/teams/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsTeamApi = async (id: number) =>
  apiClient(`/api/sports/teams/${id}`, { method: 'DELETE' });

// Events
export const fetchSportsEventsApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/events${qs(params)}`);
export const createSportsEventApi = async (payload: any) =>
  apiClient('/api/sports/events', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsEventApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/events/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsEventApi = async (id: number) =>
  apiClient(`/api/sports/events/${id}`, { method: 'DELETE' });
export const fetchEventParticipantsApi = async (eventId: number) =>
  apiClient(`/api/sports/events/${eventId}/participants`);
export const addEventParticipantApi = async (eventId: number, payload: any) =>
  apiClient(`/api/sports/events/${eventId}/participants`, { method: 'POST', body: JSON.stringify(payload) });
export const updateEventParticipantAttendanceApi = async (eventId: number, participantId: number, attendanceStatus: string) =>
  apiClient(`/api/sports/events/${eventId}/participants/${participantId}/attendance`, { method: 'PATCH', body: JSON.stringify({ attendanceStatus }) });
export const removeEventParticipantApi = async (eventId: number, participantId: number, registrationId?: number) =>
  apiClient(`/api/sports/events/${eventId}/participants/${participantId}/cancel${registrationId ? `?registrationId=${registrationId}` : ''}`, { method: 'POST' });

// Competition Matches & Fixtures
export const fetchCompetitionMatchesApi = async (eventId: number) =>
  apiClient(`/api/sports/events/${eventId}/matches`);
export const createCompetitionMatchApi = async (eventId: number, payload: Record<string, unknown>) =>
  apiClient(`/api/sports/events/${eventId}/matches`, { method: 'POST', body: JSON.stringify(payload) });
export const updateCompetitionMatchApi = async (eventId: number, matchId: number, payload: Record<string, unknown>) =>
  apiClient(`/api/sports/events/${eventId}/matches/${matchId}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteCompetitionMatchApi = async (eventId: number, matchId: number) =>
  apiClient(`/api/sports/events/${eventId}/matches/${matchId}`, { method: 'DELETE' });

// Injury & Incident Management
export const fetchSportsIncidentsApi = async (params: Record<string, unknown> = {}) =>
  apiClient(`/api/sports/incidents${qs(params)}`);
export const createSportsIncidentApi = async (payload: Record<string, unknown>) =>
  apiClient('/api/sports/incidents', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsIncidentApi = async (id: number, payload: Record<string, unknown>) =>
  apiClient(`/api/sports/incidents/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsIncidentApi = async (id: number) =>
  apiClient(`/api/sports/incidents/${id}`, { method: 'DELETE' });

// Timetable
export const fetchSportsTimetableApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/timetable${qs(params)}`);
export const createSportsTimetableApi = async (payload: any) =>
  apiClient('/api/sports/timetable', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsTimetableApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/timetable/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsTimetableApi = async (id: number) =>
  apiClient(`/api/sports/timetable/${id}`, { method: 'DELETE' });

// Attendance
export const fetchSportsAttendanceApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/attendance${qs(params)}`);
export const saveBulkSportsAttendanceApi = async (payload: any) =>
  apiClient('/api/sports/attendance/bulk', { method: 'POST', body: JSON.stringify(payload) });
export const fetchSportsAttendanceSummaryApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/attendance/summary${qs(params)}`);

// Results & Achievements
export const fetchSportsResultsApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/results${qs(params)}`);
export const fetchSportsAchievementsApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/achievements${qs(params)}`);
export const createSportsResultApi = async (payload: any) =>
  apiClient('/api/sports/results', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsResultApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/results/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsResultApi = async (id: number) =>
  apiClient(`/api/sports/results/${id}`, { method: 'DELETE' });

// Equipment
export const fetchSportsEquipmentApi = async (params: Record<string, any> = {}) =>
  apiClient(`/api/sports/equipment${qs(params)}`);
export const createSportsEquipmentApi = async (payload: any) =>
  apiClient('/api/sports/equipment', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportsEquipmentApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/equipment/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportsEquipmentApi = async (id: number) =>
  apiClient(`/api/sports/equipment/${id}`, { method: 'DELETE' });
export const fetchEquipmentTransactionsApi = async (equipmentId?: number) =>
  apiClient(`/api/sports/equipment/transactions${qs({ equipmentId })}`);
export const issueSportsEquipmentApi = async (payload: any) =>
  apiClient('/api/sports/equipment/issue', { method: 'POST', body: JSON.stringify(payload) });
export const returnSportsEquipmentApi = async (payload: any) =>
  apiClient('/api/sports/equipment/return', { method: 'POST', body: JSON.stringify(payload) });

// Reports
export const fetchSportsReportApi = async (reportType: string, params: Record<string, any> = {}) =>
  apiClient(`/api/sports/reports/${reportType}${qs(params)}`);
