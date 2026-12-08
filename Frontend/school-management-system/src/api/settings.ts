import { apiClient } from './client';

export const fetchSchoolSettingsApi = async () => {
  return apiClient('/api/Settings', { method: 'GET' });
};

export const updateSchoolSettingsApi = async (payload: any) => {
  return apiClient('/api/Settings', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

export const uploadSchoolLogoApi = async (logoData: string, logoFormat?: string) => {
  return apiClient('/api/Settings/logo', {
    method: 'POST',
    body: JSON.stringify({ logoData, logoFormat })
  });
};

const uploadSettingsMultipartApi = async (endpoint: string, formData: FormData) => {
  const token = localStorage.getItem('auth_token');
  const headers: HeadersInit = {
    'ngrok-skip-browser-warning': 'true',
  };
  if (token && token !== 'null' && token !== 'undefined') {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const rawBase = (import.meta.env.VITE_API_URL as string) || '';
  const baseUrl = rawBase.trim().replace(/\/+$/, '');
  const url = `${baseUrl}${endpoint}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) throw new Error(`Upload failed with status: ${res.status}`);
    return await res.json();
  } catch (err) {
    const isTunnel = url.includes('ngrok') || url.includes('trycloudflare') || url.includes('cloudflare');
    if (
      isTunnel &&
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname.startsWith('192.168.') ||
        window.location.hostname.startsWith('10.') ||
        window.location.hostname.startsWith('172.') ||
        window.location.hostname.endsWith('.local'))
    ) {
      const localHost = window.location.hostname === '127.0.0.1' ? '127.0.0.1:5151' : 'localhost:5151';
      const fallbackUrl = `http://${localHost}${endpoint}`;
      const fallbackRes = await fetch(fallbackUrl, {
        method: 'POST',
        headers,
        body: formData,
      });
      if (fallbackRes.ok) return await fallbackRes.json();
    }
    throw err;
  }
};

export const uploadSchoolLogoFileApi = async (file: File) => {
  const formData = new FormData();
  formData.append('file', file);
  return uploadSettingsMultipartApi('/api/Settings/logo/upload', formData);
};

export const fetchIdCardTemplatesApi = async () => {
  return apiClient('/api/Settings/id-card-templates', { method: 'GET' });
};

export const updateIdCardTemplatesApi = async (templates: any) => {
  return apiClient('/api/Settings/id-card-templates', {
    method: 'POST',
    body: JSON.stringify(templates)
  });
};

export const uploadIdCardSignatureFileApi = async (file: File, target: 'student' | 'staff') => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('target', target);
  return uploadSettingsMultipartApi('/api/Settings/id-card-signature/upload', formData);
};

export const updateCertificateTemplatesApi = async (templates: any) => {
  return apiClient('/api/Settings/certificate-templates', {
    method: 'POST',
    body: JSON.stringify(templates)
  });
};

export const updateCampusesApi = async (campuses: any) => {
  return apiClient('/api/Settings/campuses', {
    method: 'POST',
    body: JSON.stringify(campuses)
  });
};

// ============================
// BRANCHES / CAMPUS MASTER APIs
// ============================

export const fetchBranchesApi = async () => {
  return apiClient('/api/Branches', { method: 'GET' });
};

export const createBranchApi = async (payload: any) => {
  return apiClient('/api/Branches', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

export const updateBranchApi = async (id: number | string, payload: any) => {
  return apiClient(`/api/Branches/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
};

export const deleteBranchApi = async (id: number | string) => {
  return apiClient(`/api/Branches/${id}`, {
    method: 'DELETE'
  });
};

// ============================
// ACADEMIC YEARS APIs
// ============================

export const fetchAcademicYearsApi = async () => {
  return apiClient('/api/AcademicYears', { method: 'GET' });
};

export const createAcademicYearApi = async (payload: any) => {
  return apiClient('/api/AcademicYears', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

export const updateAcademicYearApi = async (id: number | string, payload: any) => {
  return apiClient(`/api/AcademicYears/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
};

export const setActiveAcademicYearApi = async (id: number | string) => {
  return apiClient(`/api/AcademicYears/${id}/set-current`, {
    method: 'PUT'
  });
};

export const deleteAcademicYearApi = async (id: number | string) => {
  return apiClient(`/api/AcademicYears/${id}`, {
    method: 'DELETE'
  });
};

// ============================
// AUTOMATED ID SETTINGS APIs
// ============================

export const fetchIdSequenceSettingsApi = async () => {
  return apiClient('/api/Settings/id-sequences', { method: 'GET' });
};

export const updateIdSequenceSettingsApi = async (settings: any) => {
  return apiClient('/api/Settings/id-sequences', {
    method: 'POST',
    body: JSON.stringify(settings)
  });
};

export const fetchNextGeneratedIdApi = async (type: string, sequenceId?: string) => {
  const query = new URLSearchParams({ type });
  if (sequenceId) {
    query.append('sequenceId', sequenceId);
  }
  return apiClient(`/api/Settings/id-sequences/next?${query.toString()}`, { method: 'GET' });
};

export const addOrUpdateCustomIdFormatApi = async (customFormat: any) => {
  return apiClient('/api/Settings/id-sequences/custom', {
    method: 'POST',
    body: JSON.stringify(customFormat)
  });
};

export const deleteCustomIdFormatApi = async (formatKey: string) => {
  return apiClient(`/api/Settings/id-sequences/custom/${encodeURIComponent(formatKey)}`, {
    method: 'DELETE'
  });
};

export {
  fetchUserProfileApi,
  updateUserProfileApi,
  uploadUserProfileImageApi,
  getLocalUserProfile,
  saveLocalUserProfile,
  getActiveUserKey,
  type UserProfileData,
} from './profile';

// ============================
// SYSTEM AUDIT LOGS APIs
// ============================

export interface SystemAuditLogDto {
  id: string;
  auditLogId: number;
  userId?: number;
  userName?: string;
  userRole?: string;
  action: string;
  details: string;
  ipAddress?: string;
  timestamp: string;
  schoolId?: number;
  schoolName?: string;
}

export const fetchAuditLogsApi = async (limit = 100) => {
  return apiClient<{ success: boolean; data: SystemAuditLogDto[] }>(`/api/Settings/audit-logs?limit=${limit}`, {
    method: 'GET'
  });
};

export const createAuditLogApi = async (payload: {
  action: string;
  details: string;
  userName?: string;
  userRole?: string;
  ipAddress?: string;
}) => {
  return apiClient<{ success: boolean; data: SystemAuditLogDto }>('/api/Settings/audit-logs', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

