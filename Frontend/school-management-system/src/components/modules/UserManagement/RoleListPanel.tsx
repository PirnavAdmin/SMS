import React, { useMemo, useState } from 'react';
import {
  Copy,
  Edit3,
  Lock,
  MoreVertical,
  Power,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { RbacRoleDto } from '../../../api/rbac';

interface RoleListPanelProps {
  roles: RbacRoleDto[];
  selectedRoleId: number | null;
  canEdit: boolean;
  canClone: boolean;
  canActivate: boolean;
  canDelete: boolean;
  onSelectRole: (roleId: number) => void;
  onEditRole: (role: RbacRoleDto) => void;
  onCloneRole: (role: RbacRoleDto) => void;
  onToggleStatus: (role: RbacRoleDto) => void;
  onDeleteRole: (role: RbacRoleDto) => void;
}

type TypeFilter = 'all' | 'system' | 'custom';
type StatusFilter = 'all' | 'active' | 'inactive';

export const RoleListPanel: React.FC<RoleListPanelProps> = ({
  roles,
  selectedRoleId,
  canEdit,
  canClone,
  canActivate,
  canDelete,
  onSelectRole,
  onEditRole,
  onCloneRole,
  onToggleStatus,
  onDeleteRole,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [menuRoleId, setMenuRoleId] = useState<number | null>(null);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (typeFilter === 'system' && !r.isSystemTemplate) return false;
      if (typeFilter === 'custom' && r.isSystemTemplate) return false;
      if (statusFilter === 'active' && !r.isActive) return false;
      if (statusFilter === 'inactive' && r.isActive) return false;
      if (!q) return true;
      return (
        r.roleName.toLowerCase().includes(q) ||
        r.roleCode.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
      );
    });
  }, [roles, search, typeFilter, statusFilter]);

  return (
    <div className="flex h-full min-h-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="border-b border-slate-200 p-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Roles</h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
            {filteredRoles.length}
          </span>
        </div>

        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search roles..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            aria-label="Filter by role type"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All Types</option>
            <option value="system">System Roles</option>
            <option value="custom">Custom Roles</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter by role status"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {filteredRoles.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">No matching roles found.</div>
        ) : (
          filteredRoles.map((role) => {
            const selected = role.roleId === selectedRoleId;
            const isAdminProtected = role.roleCode === 'institution_admin';
            const menuOpen = menuRoleId === role.roleId;

            return (
              <div
                key={role.roleId}
                className={`group relative rounded-xl border p-2.5 transition ${
                  selected
                    ? 'border-sky-400 bg-sky-50/70 shadow-xs'
                    : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuRoleId(null);
                      onSelectRole(role.roleId);
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        selected ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {role.isSystemTemplate ? (
                        <Shield className="h-4 w-4" />
                      ) : (
                        <UserCheck className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900">{role.roleName}</span>
                        {role.isSystemTemplate && (
                          <span title="Protected system role">
                            <Lock className="h-3 w-3 shrink-0 text-amber-600" />
                          </span>
                        )}
                      </div>
                      {role.description && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{role.description}</p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                          <Users className="h-2.5 w-2.5" />
                          {role.assignedUserCount}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            role.isSystemTemplate
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {role.isSystemTemplate ? 'System' : 'Custom'}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            role.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {role.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuRoleId(menuOpen ? null : role.roleId);
                      }}
                      aria-label={`Actions for ${role.roleName}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <MoreVertical className="h-3.5 w-3.5" />
                    </button>

                    {menuOpen && (
                      <div
                        className="absolute right-0 top-7 z-20 w-40 rounded-xl border border-slate-200 bg-white py-1 text-xs shadow-lg"
                        onMouseLeave={() => setMenuRoleId(null)}
                      >
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuRoleId(null);
                              onEditRole(role);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit Details
                          </button>
                        )}
                        {canClone && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuRoleId(null);
                              onCloneRole(role);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Clone Role
                          </button>
                        )}
                        {canActivate && !isAdminProtected && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuRoleId(null);
                              onToggleStatus(role);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                          >
                            <Power className="h-3.5 w-3.5" />
                            {role.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                        {canDelete && !role.isSystemTemplate && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuRoleId(null);
                              onDeleteRole(role);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete Role
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
