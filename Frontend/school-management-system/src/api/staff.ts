import { apiClient } from './client';

// ============================
// STAFF API
// ============================

export const fetchStaffApi = async (params?: { search?: string; department?: string; branch?: string }) => {
  const sp = new URLSearchParams();
  if (params?.search) sp.set('search', params.search);
  if (params?.department) sp.set('department', params.department);
  if (params?.branch && params.branch !== 'All Branches' && params.branch !== 'All') sp.set('branch', params.branch);
  const query = sp.toString() ? `?${sp.toString()}` : '';
  return apiClient(`/api/staff${query}`, { method: 'GET' });
};

export const fetchStaffByIdApi = async (id: number | string) => {
  return apiClient(`/api/staff/${id}`, { method: 'GET' });
};

export const createStaffApi = async (payload: any) => {
  return apiClient('/api/staff', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

export const updateStaffApi = async (id: number | string, payload: any) => {
  return apiClient(`/api/staff/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
};

export const deleteStaffApi = async (id: number | string) => {
  return apiClient(`/api/staff/${id}`, {
    method: 'DELETE'
  });
};

export const updateStaffStatusApi = async (id: number | string, payload: any) => {
  return apiClient(`/api/staff/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
};
