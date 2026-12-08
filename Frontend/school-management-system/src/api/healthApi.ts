import { apiClient } from './client';
import type {
  HealthCheckupResult,
  HealthCheckupSchedule,
  HealthDashboardResponse,
  HealthMeasurement,
  HealthModuleSettings,
  HealthNotification,
  InfirmaryMedicationRecord,
  InfirmaryReferral,
  InfirmaryVisit,
  MedicalDocument,
  MedicalPrescription,
  PagedResult,
  StaffHealthSummary,
  StudentHealthDetailResponse,
  StudentHealthSummary,
} from '../types/health';

export const fetchHealthDashboardApi = (days = 30) =>
  apiClient<HealthDashboardResponse>(`/api/health/dashboard?days=${days}`);

export const fetchStudentHealthProfilesApi = (
  search?: string,
  bloodGroup?: string,
  page = 1,
  pageSize = 25
) => {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (bloodGroup && bloodGroup !== 'All') params.set('bloodGroup', bloodGroup);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  const qs = params.toString();
  return apiClient<PagedResult<StudentHealthSummary>>(`/api/health/students?${qs}`);
};

export const fetchStudentHealthDetailApi = (studentId: number) =>
  apiClient<StudentHealthDetailResponse>(`/api/health/students/${studentId}`);

export const upsertStudentHealthProfileApi = (payload: Record<string, unknown>) =>
  apiClient('/api/health/students/profile', { method: 'POST', body: JSON.stringify(payload) });

export const fetchStaffHealthProfilesApi = (search?: string, page = 1, pageSize = 25) => {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return apiClient<PagedResult<StaffHealthSummary>>(`/api/health/staff?${params.toString()}`);
};

export const fetchStaffHealthDetailApi = (staffId: number) =>
  apiClient<any>(`/api/health/staff/${staffId}`);

export const upsertStaffHealthProfileApi = (payload: Record<string, unknown>) =>
  apiClient('/api/health/staff/profile', { method: 'POST', body: JSON.stringify(payload) });

export const fetchHealthMeasurementsApi = (
  personType?: string,
  studentId?: number,
  staffId?: number,
  page = 1,
  pageSize = 25
) => {
  const params = new URLSearchParams();
  if (personType) params.set('personType', personType);
  if (studentId) params.set('studentId', String(studentId));
  if (staffId) params.set('staffId', String(staffId));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return apiClient<PagedResult<HealthMeasurement>>(`/api/health/measurements?${params.toString()}`);
};

export const recordHealthMeasurementApi = (payload: Record<string, unknown>) =>
  apiClient<HealthMeasurement>('/api/health/measurements', { method: 'POST', body: JSON.stringify(payload) });

export const fetchInfirmaryVisitsApi = (
  personType?: string,
  category?: string,
  page = 1,
  pageSize = 25
) => {
  const params = new URLSearchParams();
  if (personType && personType !== 'All') params.set('personType', personType);
  if (category && category !== 'All') params.set('category', category);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return apiClient<PagedResult<InfirmaryVisit>>(`/api/health/visits?${params.toString()}`);
};

export const createInfirmaryVisitApi = (payload: Record<string, unknown>) =>
  apiClient<InfirmaryVisit>('/api/health/visits', { method: 'POST', body: JSON.stringify(payload) });

export const fetchMedicationRecordsApi = (page = 1, pageSize = 25) =>
  apiClient<PagedResult<InfirmaryMedicationRecord>>(`/api/health/medications?page=${page}&pageSize=${pageSize}`);

export const addMedicationRecordApi = (payload: Record<string, unknown>) =>
  apiClient<InfirmaryMedicationRecord>('/api/health/medications', { method: 'POST', body: JSON.stringify(payload) });

export const fetchReferralsApi = (page = 1, pageSize = 25) =>
  apiClient<PagedResult<InfirmaryReferral>>(`/api/health/referrals?page=${page}&pageSize=${pageSize}`);

export const createReferralApi = (payload: Record<string, unknown>) =>
  apiClient<InfirmaryReferral>('/api/health/referrals', { method: 'POST', body: JSON.stringify(payload) });

export const fetchPrescriptionsApi = (studentId?: number, staffId?: number, page = 1, pageSize = 25) => {
  const params = new URLSearchParams();
  if (studentId) params.set('studentId', String(studentId));
  if (staffId) params.set('staffId', String(staffId));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return apiClient<PagedResult<MedicalPrescription>>(`/api/health/prescriptions?${params.toString()}`);
};

export const createPrescriptionApi = (payload: Record<string, unknown>) =>
  apiClient<MedicalPrescription>('/api/health/prescriptions', { method: 'POST', body: JSON.stringify(payload) });

export const fetchMedicalDocumentsApi = (studentId?: number, staffId?: number, page = 1, pageSize = 25) => {
  const params = new URLSearchParams();
  if (studentId) params.set('studentId', String(studentId));
  if (staffId) params.set('staffId', String(staffId));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return apiClient<PagedResult<MedicalDocument>>(`/api/health/documents?${params.toString()}`);
};

export const uploadMedicalDocumentApi = async (formData: FormData): Promise<MedicalDocument> => {
  const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || sessionStorage.getItem('token') || '';
  const headers: Record<string, string> = {};
  if (token && token !== 'null' && token !== 'undefined') headers['Authorization'] = `Bearer ${token}`;

  const rawBase = ((import.meta as any).env?.VITE_API_URL as string) || '';
  const base = rawBase.trim().replace(/\/+$/, '');
  const res = await fetch(`${base}/api/health/documents/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Upload failed' }));
    throw new Error(err.message || 'Document upload failed');
  }
  return res.json();
};

export const downloadMedicalDocumentApi = async (docId: number, fileName?: string) => {
  const token = localStorage.getItem('auth_token') || localStorage.getItem('token') || sessionStorage.getItem('token') || '';
  const headers: Record<string, string> = {};
  if (token && token !== 'null' && token !== 'undefined') headers['Authorization'] = `Bearer ${token}`;

  const rawBase = ((import.meta as any).env?.VITE_API_URL as string) || '';
  const base = rawBase.trim().replace(/\/+$/, '');
  const res = await fetch(`${base}/api/health/documents/${docId}/download`, { headers });
  if (!res.ok) throw new Error('Unable to download medical document');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || `medical-document-${docId}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const fetchCheckupSchedulesApi = () =>
  apiClient<HealthCheckupSchedule[]>('/api/health/checkups/schedules');

export const createCheckupScheduleApi = (payload: Record<string, unknown>) =>
  apiClient<HealthCheckupSchedule>('/api/health/checkups/schedules', { method: 'POST', body: JSON.stringify(payload) });

export const updateCheckupScheduleApi = (id: number, payload: Record<string, unknown>) =>
  apiClient<HealthCheckupSchedule>(`/api/health/checkups/schedules/${id}`, { method: 'PUT', body: JSON.stringify(payload) });

export const deleteCheckupScheduleApi = (id: number) =>
  apiClient<{ deleted: boolean; id: number }>(`/api/health/checkups/schedules/${id}`, { method: 'DELETE' });

export const generateUpcomingCheckupsApi = () =>
  apiClient<{ generatedCount: number; schedules: HealthCheckupSchedule[] }>('/api/health/checkups/generate-upcoming', { method: 'POST' });

export const fetchCheckupTrackingApi = (scheduleId: number) =>
  apiClient<any[]>(`/api/health/checkups/schedules/${scheduleId}/tracking`);

export const recordCheckupResultApi = (payload: Record<string, unknown>) =>
  apiClient<HealthCheckupResult>('/api/health/checkups/results', { method: 'POST', body: JSON.stringify(payload) });

export const submitCheckupConsentApi = (payload: { scheduleId: number; studentId: number; consentStatus: string; remarks?: string }) =>
  apiClient('/api/health/checkups/consent', { method: 'POST', body: JSON.stringify(payload) });

export const fetchHealthNotificationsApi = (studentId?: number, page = 1, pageSize = 25) => {
  const params = new URLSearchParams();
  if (studentId) params.set('studentId', String(studentId));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return apiClient<PagedResult<HealthNotification>>(`/api/health/notifications?${params.toString()}`);
};

export const notifyParentForVisitApi = (visitId: number, message?: string) =>
  apiClient(`/api/health/visits/${visitId}/notify-parent`, { method: 'POST', body: JSON.stringify({ message }) });

export const sendVisitChatToParentApi = (visitId: number, message: string, attachmentUrl?: string, attachmentName?: string) =>
  apiClient<{ success: boolean; receiverId: string; chatMessage: any }>(`/api/health/visits/${visitId}/chat`, {
    method: 'POST',
    body: JSON.stringify({ message, attachmentUrl, attachmentName }),
  });

export const initiateVisitCallToParentApi = (visitId: number, callType: 'audio' | 'video') =>
  apiClient<{ success: boolean; callType: string; meetingUrl: string; chatMessage: any }>(`/api/health/visits/${visitId}/call`, {
    method: 'POST',
    body: JSON.stringify({ callType }),
  });

export const fetchVisitCommHistoryApi = (visitId: number) =>
  apiClient<{ notifications: HealthNotification[]; chats: any[] }>(`/api/health/visits/${visitId}/communication-history`);

export const fetchTeacherSafetyAlertsApi = () =>
  apiClient<{ studentId: number; studentName: string; className: string; sectionName: string; classroomSafetyAlert: string }[]>('/api/health/teacher/safety-alerts');

export const fetchTeacherInfirmaryRequestsApi = (status?: string) =>
  apiClient<any[]>(`/api/health/teacher/infirmary-requests${status ? `?status=${encodeURIComponent(status)}` : ''}`);

export const createTeacherInfirmaryRequestApi = (payload: { studentId: number; reason: string; urgency?: string }) =>
  apiClient('/api/health/teacher/infirmary-requests', { method: 'POST', body: JSON.stringify(payload) });

export const acceptTeacherInfirmaryRequestApi = (id: number) =>
  apiClient<{ request: any; visitId: number; visitCode: string }>(`/api/health/teacher/infirmary-requests/${id}/accept`, { method: 'POST' });

export const returnTeacherInfirmaryRequestToClassApi = (id: number) =>
  apiClient(`/api/health/teacher/infirmary-requests/${id}/return-to-class`, { method: 'POST' });

export const fetchMyHealthPortalApi = (studentId?: number) =>
  apiClient<any>(`/api/health/portal/me${studentId ? `?studentId=${studentId}` : ''}`);

export const fetchHealthSettingsApi = () =>
  apiClient<HealthModuleSettings>('/api/health/settings');

export const updateHealthSettingsApi = (payload: Partial<HealthModuleSettings>) =>
  apiClient<HealthModuleSettings>('/api/health/settings', { method: 'PUT', body: JSON.stringify(payload) });

export const fetchHealthReportApi = (
  reportType: string,
  filters?: { fromDate?: string; toDate?: string; bloodGroup?: string; visitCategory?: string; page?: number; pageSize?: number }
) => {
  const params = new URLSearchParams();
  if (filters?.fromDate) params.set('fromDate', filters.fromDate);
  if (filters?.toDate) params.set('toDate', filters.toDate);
  if (filters?.bloodGroup && filters.bloodGroup !== 'All') params.set('bloodGroup', filters.bloodGroup);
  if (filters?.visitCategory && filters.visitCategory !== 'All') params.set('visitCategory', filters.visitCategory);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.pageSize) params.set('pageSize', String(filters.pageSize));
  const qs = params.toString();
  return apiClient<PagedResult<any>>(`/api/health/reports/${reportType}${qs ? `?${qs}` : ''}`);
};
