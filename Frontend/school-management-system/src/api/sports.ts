import { apiClient } from './client';

// ============================
// SPORTS MANAGEMENT API SERVICE
// ============================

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
    joiningDate?: string;
  }>;
  academicYears: string[];
  classes: Array<{ classId: number; className: string }>;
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
  qualification?: string;
  experience?: string;
  contactNumber?: string;
  email?: string;
  assignedClasses: string[];
  assignedTeams: string[];
  employmentType: 'Permanent' | 'Contract' | 'External';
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
  registrationDate: string;
  participationCategory?: string;
  skillLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  previousExperience?: string;
  previousAchievements?: string;
  medicalFitnessStatus: string;
  parentConsent: boolean;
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
  sessionType: 'Practice' | 'Training' | 'Competition';
  maxStudents: number;
  remarks?: string;
  status: 'Active' | 'Inactive';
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
  damagedQuantity: number;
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
  remarks?: string;
  handledBy?: string;
  status: string;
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

export const fetchSportsLookupsApi = async (params: { branch?: string; academicYear?: string } = {}): Promise<SportsLookupsResponse> => {
  const res = await apiClient(`/api/sports/lookups${qs(params)}`);
  return res?.data ?? res;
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
export const seedDefaultSportsApi = async (branch?: string) =>
  apiClient(`/api/sports/disciplines/seed-defaults${qs({ branch })}`, { method: 'POST' });
export const createSportDisciplineApi = async (payload: any) =>
  apiClient('/api/sports/disciplines', { method: 'POST', body: JSON.stringify(payload) });
export const updateSportDisciplineApi = async (id: number, payload: any) =>
  apiClient(`/api/sports/disciplines/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
export const deleteSportDisciplineApi = async (id: number) =>
  apiClient(`/api/sports/disciplines/${id}`, { method: 'DELETE' });

// Coaches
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
export const removeEventParticipantApi = async (eventId: number, participantId: number) =>
  apiClient(`/api/sports/events/${eventId}/participants/${participantId}`, { method: 'DELETE' });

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
