import React from 'react';
import {
  Copy,
  Edit3,
  History,
  KeyRound,
  Layers,
  Lock,
  Power,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import {
  PermissionCatalogNode,
  PrincipalSummaryDto,
  RbacAuditLogDto,
  RbacRoleDto,
  RoleAssignedUserDto,
} from '../../../api/rbac';
import { PermissionMatrix } from './PermissionMatrix';
import { AssignedUsersTab } from './AssignedUsersTab';
import { DataScopeTab } from './DataScopeTab';
import { RoleAuditTab } from './RoleAuditTab';

export type ConfigTab = 'permissions' | 'users' | 'scope' | 'audit';

interface RoleConfigPanelProps {
  role: RbacRoleDto | null;
  activeTab: ConfigTab;
  onTabChange: (tab: ConfigTab) => void;
  catalog: PermissionCatalogNode[];
  originalPermissions: Set<string>;
  draftPermissions: Set<string>;
  canEdit: boolean;
  canClone: boolean;
  canActivate: boolean;
  canDelete: boolean;
  canAssignUsers: boolean;
  canRevokeUsers: boolean;
  isDelegationRestricted: boolean;
  delegablePermissions: Set<string>;
  saving: boolean;
  onToggleCodes: (codes: string[], shouldGrant: boolean) => void;
  onResetDraft: () => void;
  onRequestSave: () => void;
  onEditRole: () => void;
  onCloneRole: () => void;
  onToggleStatus: () => void;
  onDeleteRole: () => void;
  roleUsers: RoleAssignedUserDto[];
  loadingUsers: boolean;
  roleAuditLogs: RbacAuditLogDto[];
  loadingAudit: boolean;
  allPrincipals: PrincipalSummaryDto[];
  branches: Array<{ branchId: number; branchName: string }>;
  currentPrincipalId?: string;
  principalNameMap: Record<string, string>;
  onRefreshUsers: () => Promise<void>;
}

export const RoleConfigPanel: React.FC<RoleConfigPanelProps> = ({
  role,
  activeTab,
  onTabChange,
  catalog,
  originalPermissions,
  draftPermissions,
  canEdit,
  canClone,
  canActivate,
  canDelete,
  canAssignUsers,
  canRevokeUsers,
  isDelegationRestricted,
  delegablePermissions,
  saving,
  onToggleCodes,
  onResetDraft,
  onRequestSave,
  onEditRole,
  onCloneRole,
  onToggleStatus,
  onDeleteRole,
  roleUsers,
  loadingUsers,
  roleAuditLogs,
  loadingAudit,
  allPrincipals,
  branches,
  currentPrincipalId,
  principalNameMap,
  onRefreshUsers,
}) => {
  if (!role) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
        Select a role from the left panel to configure permissions, assigned users, and data scopes.
      </div>
    );
  }

  const isAdminProtected = role.roleCode === 'institution_admin';

  const tabs: Array<{ id: ConfigTab; label: string; icon: React.ReactNode }> = [
    { id: 'permissions', label: 'Permissions', icon: <KeyRound className="h-3.5 w-3.5" /> },
    { id: 'users', label: `Assigned Users (${role.assignedUserCount})`, icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'scope', label: 'Data Scope', icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'audit', label: 'Audit History', icon: <History className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      {/* Role Header */}
      <div className="border-b border-slate-200 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <Shield className="h-4 w-4" />
              </div>
              <h2 className="truncate text-base font-bold text-slate-900">{role.roleName}</h2>
              {role.isSystemTemplate && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  <Lock className="h-3 w-3" />
                  System Role
                </span>
              )}
              {!role.isSystemTemplate && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  Custom Role
                </span>
              )}
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  role.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {role.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            <p
              className="mt-1 truncate text-xs text-slate-500"
              title={`${role.description || 'No description provided.'} (${role.roleCode})`}
            >
              {role.description || 'No description provided.'}
              <span className="ml-2 font-mono text-[10px] text-slate-400">({role.roleCode})</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && (
              <button
                type="button"
                onClick={onEditRole}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </button>
            )}
            {canClone && (
              <button
                type="button"
                onClick={onCloneRole}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" />
                Clone
              </button>
            )}
            {canActivate && !isAdminProtected && (
              <button
                type="button"
                onClick={onToggleStatus}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Power className="h-3.5 w-3.5" />
                {role.isActive ? 'Deactivate' : 'Activate'}
              </button>
            )}
            {canDelete && !role.isSystemTemplate && (
              <button
                type="button"
                onClick={onDeleteRole}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mt-2.5 flex items-center gap-1 overflow-x-auto border-t border-slate-100 pt-2.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Active Tab Content */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'permissions' && (
          <PermissionMatrix
            catalog={catalog}
            originalPermissions={originalPermissions}
            draftPermissions={draftPermissions}
            canEdit={canEdit}
            isDelegationRestricted={isDelegationRestricted}
            delegablePermissions={delegablePermissions}
            saving={saving}
            onToggleCodes={onToggleCodes}
            onResetDraft={onResetDraft}
            onRequestSave={onRequestSave}
          />
        )}
        {activeTab === 'users' && (
          <AssignedUsersTab
            role={role}
            users={roleUsers}
            loading={loadingUsers}
            allPrincipals={allPrincipals}
            branches={branches}
            canAssign={canAssignUsers}
            canRevoke={canRevokeUsers}
            currentPrincipalId={currentPrincipalId}
            onRefresh={onRefreshUsers}
          />
        )}
        {activeTab === 'scope' && (
          <DataScopeTab role={role} roleUsers={roleUsers} allPrincipals={allPrincipals} />
        )}
        {activeTab === 'audit' && (
          <RoleAuditTab logs={roleAuditLogs} loading={loadingAudit} principalNameMap={principalNameMap} />
        )}
      </div>
    </div>
  );
};
