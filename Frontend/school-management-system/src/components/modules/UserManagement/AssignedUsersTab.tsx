import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react';
import {
  bulkAssignRbacRoleApi,
  bulkRevokeRbacRoleApi,
  PrincipalSummaryDto,
  RbacRoleDto,
  removePrincipalOverrideApi,
  revokePrincipalRoleApi,
  RoleAssignedUserDto,
} from '../../../api/rbac';
import { useToast } from '../../../context/ToastContext';

interface AssignedUsersTabProps {
  role: RbacRoleDto;
  users: RoleAssignedUserDto[];
  loading: boolean;
  allPrincipals: PrincipalSummaryDto[];
  branches: Array<{ branchId: number; branchName: string }>;
  canAssign: boolean;
  canRevoke: boolean;
  currentPrincipalId?: string;
  onRefresh: () => Promise<void>;
}

export const AssignedUsersTab: React.FC<AssignedUsersTabProps> = ({
  role,
  users,
  loading,
  allPrincipals,
  branches,
  canAssign,
  canRevoke,
  currentPrincipalId,
  onRefresh,
}) => {
  const { addToast } = useToast();
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedUserRoleIds, setSelectedUserRoleIds] = useState<Set<number>>(new Set());
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignPrincipalIds, setAssignPrincipalIds] = useState<Set<string>>(new Set());
  const [assignSearch, setAssignSearch] = useState('');
  const [assignBranchId, setAssignBranchId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const [confirmRevoke, setConfirmRevoke] = useState<{
    mode: 'single' | 'bulk';
    userRoleIds: number[];
    label: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (branchFilter === 'global' && u.branchId != null) return false;
      if (branchFilter !== 'all' && branchFilter !== 'global' && String(u.branchId) !== branchFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.principalId.toLowerCase().includes(q) ||
        u.primaryUserType.toLowerCase().includes(q)
      );
    });
  }, [users, search, branchFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const eligibleToAssign = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return allPrincipals.filter((p) => {
      if (currentPrincipalId && p.principalId === currentPrincipalId) return false;
      if (!q) return true;
      return p.displayName.toLowerCase().includes(q) || p.primaryUserType.toLowerCase().includes(q);
    });
  }, [allPrincipals, assignSearch, currentPrincipalId]);

  const handleBulkAssign = async () => {
    if (assignPrincipalIds.size === 0) return;
    setSubmitting(true);
    try {
      const res = await bulkAssignRbacRoleApi({
        principalIds: Array.from(assignPrincipalIds),
        roleId: role.roleId,
        branchId: assignBranchId ? Number(assignBranchId) : null,
      });
      addToast(
        `Assigned ${res.succeededCount} user(s)${res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''}.`,
        'success',
      );
      setShowAssignModal(false);
      setAssignPrincipalIds(new Set());
      await onRefresh();
    } catch (err: any) {
      addToast(err?.message || 'Failed to assign role.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeOverride = async (overrideId: number, permCode: string, userName: string) => {
    setSubmitting(true);
    try {
      await removePrincipalOverrideApi(overrideId);
      addToast(`Removed override '${permCode}' from ${userName}.`, 'success');
      await onRefresh();
    } catch (err: any) {
      addToast(err?.message || 'Failed to remove override.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const executeRevoke = async () => {
    if (!confirmRevoke) return;
    setSubmitting(true);
    try {
      if (confirmRevoke.mode === 'single') {
        await revokePrincipalRoleApi(confirmRevoke.userRoleIds[0]);
      } else {
        await bulkRevokeRbacRoleApi({ userRoleIds: confirmRevoke.userRoleIds });
      }
      addToast('Role assignment revoked.', 'success');
      setSelectedUserRoleIds(new Set());
      setConfirmRevoke(null);
      await onRefresh();
    } catch (err: any) {
      addToast(err?.message || 'Failed to revoke assignment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search user name or principal ID..."
              className="w-56 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="all">All Branches</option>
            <option value="global">Global (All Authorized)</option>
            {branches.map((b) => (
              <option key={b.branchId} value={String(b.branchId)}>
                {b.branchName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {canRevoke && selectedUserRoleIds.size > 0 && (
            <button
              type="button"
              onClick={() =>
                setConfirmRevoke({
                  mode: 'bulk',
                  userRoleIds: Array.from(selectedUserRoleIds),
                  label: `${selectedUserRoleIds.size} selected user assignment(s)`,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Revoke Selected ({selectedUserRoleIds.size})
            </button>
          )}
          {canAssign && (
            <button
              type="button"
              onClick={() => setShowAssignModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Assign Users
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading assigned users...</div>
        ) : paged.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center text-xs text-slate-400">
            <Users className="mb-2 h-8 w-8 text-slate-300" />
            No users currently assigned to this role.
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-100/95 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                {canRevoke && <th className="w-9 px-3 py-2.5" />}
                <th className="px-3 py-2.5">User</th>
                <th className="px-3 py-2.5">Other Roles & Overrides</th>
                <th className="px-3 py-2.5">Assigned Branch</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Assigned</th>
                {canRevoke && <th className="px-3 py-2.5 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((u) => (
                <tr key={u.userRoleId} className="hover:bg-slate-50">
                  {canRevoke && (
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedUserRoleIds.has(u.userRoleId)}
                        onChange={() =>
                          setSelectedUserRoleIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(u.userRoleId)) next.delete(u.userRoleId);
                            else next.add(u.userRoleId);
                            return next;
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                      />
                    </td>
                  )}
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">{u.displayName}</div>
                    <div className="text-[11px] text-slate-500">{u.primaryUserType}</div>
                    <div className="font-mono text-[10px] text-slate-400">{u.principalId}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {(() => {
                      const p = allPrincipals.find((x) => x.principalId === u.principalId);
                      const otherRoles = (p?.roles || []).filter((r) => r.roleId !== role.roleId);
                      const activeOverrides = (p?.overrides || []).filter((o) => o.isActive);
                      if (otherRoles.length === 0 && activeOverrides.length === 0) {
                        return <span className="text-[11px] text-slate-400">None</span>;
                      }
                      return (
                        <div className="flex max-w-[260px] flex-wrap gap-1">
                          {otherRoles.map((r) => (
                            <span
                              key={`or-${r.userRoleId}`}
                              className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700"
                            >
                              +{r.roleName}
                            </span>
                          ))}
                          {activeOverrides.map((ov) => (
                            <span
                              key={`ov-${ov.id}`}
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                ov.effect === 'Allow'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-rose-50 text-rose-800 border border-rose-200'
                              }`}
                              title={ov.reason || `${ov.effect} override`}
                            >
                              {ov.effect}: {ov.permissionCode}
                              {canRevoke && (
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => handleRevokeOverride(ov.id, ov.permissionCode, u.displayName)}
                                  className="ml-0.5 font-bold hover:text-rose-900"
                                  title="Revoke this override"
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {u.branchName || (u.branchId ? `Branch #${u.branchId}` : 'All Authorized Branches')}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-500">
                    <div>{new Date(u.assignedAt).toLocaleDateString()}</div>
                    {u.assignedByName && <div className="text-[10px]">by {u.assignedByName}</div>}
                  </td>
                  {canRevoke && (
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmRevoke({
                            mode: 'single',
                            userRoleIds: [u.userRoleId],
                            label: `${u.displayName} from ${role.roleName}`,
                          })
                        }
                        className="rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Revoke
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span>
            Page {page} of {totalPages} ({filtered.length} users)
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-45"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-45"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Bulk Assign Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900">Assign Users to {role.roleName}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Self-assignment is blocked by backend security policy.
            </p>
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  placeholder="Filter principals..."
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
                <select
                  value={assignBranchId}
                  onChange={(e) => setAssignBranchId(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                >
                  <option value="">All Authorized Branches (Global)</option>
                  {branches.map((b) => (
                    <option key={b.branchId} value={String(b.branchId)}>
                      {b.branchName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {eligibleToAssign.map((p) => (
                  <label
                    key={p.principalId}
                    className="flex cursor-pointer items-center justify-between px-3 py-2 text-xs hover:bg-slate-50"
                  >
                    <div>
                      <div className="font-medium text-slate-900">{p.displayName}</div>
                      <div className="text-[10px] text-slate-500">{p.primaryUserType}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={assignPrincipalIds.has(p.principalId)}
                      onChange={() =>
                        setAssignPrincipalIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(p.principalId)) next.delete(p.principalId);
                          else next.add(p.principalId);
                          return next;
                        })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                  </label>
                ))}
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={assignPrincipalIds.size === 0 || submitting}
                onClick={handleBulkAssign}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                {submitting ? 'Assigning...' : `Assign (${assignPrincipalIds.size})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Confirmation */}
      {confirmRevoke && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-rose-100 p-2 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Confirm Role Revocation</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Revoke <strong>{confirmRevoke.label}</strong>? Last-Institution-Admin protection is enforced
                  by the backend.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRevoke(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={executeRevoke}
                className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45"
              >
                {submitting ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
