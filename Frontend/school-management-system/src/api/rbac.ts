import { apiClient } from './client';

export interface AssignedRoleSummary {
  userRoleId: number;
  roleId: number;
  roleCode: string;
  roleName: string;
  branchId?: number | null;
  expiresAt?: string | null;
}

export interface EffectiveDataScope {
  allBranches: boolean;
  allowedBranchIds: number[];
  restrictedBranchIds: number[];
  allowedAcademicYearIds: number[];
  allClasses: boolean;
  classSections: Array<{ classId: number; sectionId?: number | null }>;
  allSubjects: boolean;
  subjectIds: number[];
  hostelBlockIds: number[];
  transportRouteIds: number[];
  transportVehicleIds: number[];
  selfOnly: boolean;
  childrenOnly: boolean;
  linkedStudentIds: number[];
  linkedStaffId?: number | null;
  linkedStudentId?: number | null;
}

export interface MyPermissionsResponse {
  principalId: string;
  tenantId: string;
  primaryUserType: string;
  isSuperAdmin: boolean;
  permissionVersion: number;
  tenantPermissionVersion: number;
  roles: AssignedRoleSummary[];
  globalPermissions: string[];
  branchPermissions: Record<number, string[]>;
  dataScope: EffectiveDataScope;
}

export interface PermissionCatalogNode {
  permissionId: number;
  permissionCode: string;
  moduleCode: string;
  submoduleCode: string;
  screenCode: string;
  actionCode: string;
  displayName: string;
  description?: string | null;
}

export interface RbacRoleDto {
  roleId: number;
  roleCode: string;
  roleName: string;
  description?: string | null;
  isSystemTemplate: boolean;
  isActive: boolean;
  rowVersion: number;
  assignedUserCount: number;
  permissionCodes: string[];
}

export interface PrincipalSummaryDto {
  principalId: string;
  displayName: string;
  primaryUserType: string;
  isActive: boolean;
  accounts: Array<{
    accountMapId: number;
    accountSource: string;
    sourceAccountId: number;
    verificationStatus: string;
    isPrimaryLogin: boolean;
  }>;
  domainLinks: Array<{
    linkId: number;
    domainType: string;
    domainEntityId: number;
    isPrimary: boolean;
  }>;
  roles: AssignedRoleSummary[];
  overrides: Array<{
    id: number;
    permissionCode: string;
    effect: 'Allow' | 'Deny';
    branchId?: number | null;
    isActive: boolean;
    reason?: string | null;
    expiresAt?: string | null;
  }>;
  dataScopes: Array<{
    scopeId: number;
    moduleCode?: string | null;
    scopeType: string;
    scopeEffect: 'Allow' | 'Restrict';
    branchId?: number | null;
    academicYearId?: number | null;
    classId?: number | null;
    sectionId?: number | null;
    subjectId?: number | null;
    entityId?: number | null;
    isActive: boolean;
  }>;
}

export interface MergeCandidateDto {
  candidateId: number;
  primaryPrincipalId: string;
  primaryDisplayName: string;
  secondaryPrincipalId: string;
  secondaryDisplayName: string;
  matchReason: string;
  status: string;
  createdAt: string;
}

export interface RbacAuditLogDto {
  auditId: number;
  actorPrincipalId?: string | null;
  actionType: string;
  targetType: string;
  targetId: string;
  beforeJson?: string | null;
  afterJson?: string | null;
  createdAt: string;
}

export const fetchMyPermissionsApi = (): Promise<MyPermissionsResponse> =>
  apiClient<MyPermissionsResponse>('/api/rbac/my-permissions');

export const fetchPermissionCatalogApi = (): Promise<PermissionCatalogNode[]> =>
  apiClient<PermissionCatalogNode[]>('/api/rbac/catalog');

export const fetchRbacRolesApi = (): Promise<RbacRoleDto[]> =>
  apiClient<RbacRoleDto[]>('/api/rbac/roles');

export const createRbacRoleApi = (payload: {
  roleName: string;
  roleCode?: string;
  description?: string;
  isActive?: boolean;
  permissionCodes: string[];
}): Promise<RbacRoleDto> =>
  apiClient<RbacRoleDto>('/api/rbac/roles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateRbacRoleApi = (
  roleId: number,
  payload: {
    roleName: string;
    description?: string;
    isActive: boolean;
    rowVersion: number;
    permissionCodes: string[];
  },
): Promise<RbacRoleDto> =>
  apiClient<RbacRoleDto>(`/api/rbac/roles/${roleId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const deleteRbacRoleApi = (roleId: number): Promise<void> =>
  apiClient<void>(`/api/rbac/roles/${roleId}`, { method: 'DELETE' });

export const fetchRbacPrincipalsApi = (search?: string): Promise<PrincipalSummaryDto[]> =>
  apiClient<PrincipalSummaryDto[]>(`/api/rbac/principals${search ? `?search=${encodeURIComponent(search)}` : ''}`);

export const assignPrincipalRoleApi = (
  principalId: string,
  payload: { roleId: number; branchId?: number | null; expiresAt?: string | null },
): Promise<void> =>
  apiClient<void>(`/api/rbac/principals/${encodeURIComponent(principalId)}/roles`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const revokePrincipalRoleApi = (userRoleId: number): Promise<void> =>
  apiClient<void>(`/api/rbac/user-roles/${userRoleId}`, { method: 'DELETE' });

export const upsertPrincipalOverrideApi = (
  principalId: string,
  payload: {
    permissionCode: string;
    effect: 'Allow' | 'Deny';
    branchId?: number | null;
    reason?: string;
    expiresAt?: string | null;
  },
): Promise<void> =>
  apiClient<void>(`/api/rbac/principals/${encodeURIComponent(principalId)}/overrides`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const removePrincipalOverrideApi = (overrideId: number): Promise<void> =>
  apiClient<void>(`/api/rbac/overrides/${overrideId}`, { method: 'DELETE' });

export const addPrincipalDataScopeApi = (
  principalId: string,
  payload: {
    moduleCode?: string | null;
    scopeType: string;
    scopeEffect: 'Allow' | 'Restrict';
    branchId?: number | null;
    academicYearId?: number | null;
    classId?: number | null;
    sectionId?: number | null;
    subjectId?: number | null;
    entityId?: number | null;
  },
): Promise<void> =>
  apiClient<void>(`/api/rbac/principals/${encodeURIComponent(principalId)}/data-scopes`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const removePrincipalDataScopeApi = (scopeId: number): Promise<void> =>
  apiClient<void>(`/api/rbac/data-scopes/${scopeId}`, { method: 'DELETE' });

export const fetchMergeCandidatesApi = (): Promise<MergeCandidateDto[]> =>
  apiClient<MergeCandidateDto[]>('/api/rbac/merge-candidates');

export const executePrincipalMergeApi = (
  candidateId: number,
  payload: {
    transferRoleIds: number[];
    transferAllowOverrideIds: number[];
    transferPrivilegedScopeIds: number[];
  },
): Promise<void> =>
  apiClient<void>(`/api/rbac/merge-candidates/${candidateId}/merge`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const dismissPrincipalMergeApi = (candidateId: number): Promise<void> =>
  apiClient<void>(`/api/rbac/merge-candidates/${candidateId}/dismiss`, { method: 'POST' });

export const fetchRbacAuditLogsApi = (limit = 100): Promise<RbacAuditLogDto[]> =>
  apiClient<RbacAuditLogDto[]>(`/api/rbac/audit-logs?limit=${limit}`);
