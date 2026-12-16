import React, { useState, useEffect, useMemo } from 'react';
import {
  Shield,
  Plus,
  Check,
  Edit3,
  Trash2,
  Users,
  GitMerge,
  History,
  Search,
  Lock,
  Layers,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { PermissionGate } from '../../common/PermissionGate';
import { fetchBranchesApi } from '../../../api/settings';
import {
  fetchPermissionCatalogApi,
  fetchRbacRolesApi,
  createRbacRoleApi,
  updateRbacRoleApi,
  deleteRbacRoleApi,
  fetchRbacPrincipalsApi,
  assignPrincipalRoleApi,
  revokePrincipalRoleApi,
  upsertPrincipalOverrideApi,
  removePrincipalOverrideApi,
  addPrincipalDataScopeApi,
  removePrincipalDataScopeApi,
  fetchMergeCandidatesApi,
  executePrincipalMergeApi,
  dismissPrincipalMergeApi,
  fetchRbacAuditLogsApi,
  PermissionCatalogNode,
  RbacRoleDto,
  PrincipalSummaryDto,
  MergeCandidateDto,
  RbacAuditLogDto,
} from '../../../api/rbac';

type ActiveTab = 'roles' | 'assignments' | 'merges' | 'audit';

export const UserManagementView: React.FC = () => {
  const { refreshPermissions } = useAuth();
  const { addToast } = useToast();
  const showToast = (msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => addToast(type, msg);

  const [activeTab, setActiveTab] = useState<ActiveTab>('roles');
  const [loading, setLoading] = useState(false);

  // Catalog & Roles
  const [catalog, setCatalog] = useState<PermissionCatalogNode[]>([]);
  const [roles, setRoles] = useState<RbacRoleDto[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [roleDraftName, setRoleDraftName] = useState('');
  const [roleDraftDesc, setRoleDraftDesc] = useState('');
  const [roleDraftActive, setRoleDraftActive] = useState(true);
  const [roleDraftPerms, setRoleDraftPerms] = useState<Set<string>>(new Set());
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showNewRoleModal, setShowNewRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');

  // Principals, Overrides & Scopes
  const [principals, setPrincipals] = useState<PrincipalSummaryDto[]>([]);
  const [principalSearch, setPrincipalSearch] = useState('');
  const [selectedPrincipalId, setSelectedPrincipalId] = useState<string | null>(null);
  const [branches, setBranches] = useState<Array<{ branchId: number; branchName: string }>>([]);

  // Assignment forms
  const [assignRoleId, setAssignRoleId] = useState<number>(0);
  const [assignBranchId, setAssignBranchId] = useState<string>('');
  const [overridePermCode, setOverridePermCode] = useState<string>('');
  const [overrideEffect, setOverrideEffect] = useState<'Allow' | 'Deny'>('Deny');
  const [overrideReason, setOverrideReason] = useState('');
  const [scopeType, setScopeType] = useState('Branch');
  const [scopeEffect, setScopeEffect] = useState<'Allow' | 'Restrict'>('Allow');
  const [scopeBranchId, setScopeBranchId] = useState<string>('');
  const [scopeModule, setScopeModule] = useState<string>('');

  // Merge candidates & Audit logs
  const [mergeCandidates, setMergeCandidates] = useState<MergeCandidateDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<RbacAuditLogDto[]>([]);
  const [revokeTarget, setRevokeTarget] = useState<{
    userRoleId: number;
    roleName: string;
    principalName: string;
  } | null>(null);

  const loadRolesAndCatalog = async () => {
    setLoading(true);
    try {
      const [cat, rls] = await Promise.all([fetchPermissionCatalogApi(), fetchRbacRolesApi()]);
      setCatalog(cat || []);
      setRoles(rls || []);
      if (rls && rls.length > 0 && selectedRoleId === null) {
        selectRole(rls[0]);
      } else if (selectedRoleId !== null) {
        const current = (rls || []).find((r) => r.roleId === selectedRoleId);
        if (current) selectRole(current);
      }
    } catch (e: any) {
      showToast(e?.message || 'Failed to load RBAC catalog and roles', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadPrincipals = async (search?: string) => {
    setLoading(true);
    try {
      const [list, brRes] = await Promise.all([
        fetchRbacPrincipalsApi(search),
        fetchBranchesApi().catch(() => []),
      ]);
      setPrincipals(list || []);
      const bArr = Array.isArray(brRes) ? brRes : (brRes as any)?.data || [];
      setBranches(bArr.map((b: any) => ({ branchId: b.branchId || b.id, branchName: b.branchName || b.name })));
      if (list && list.length > 0 && !selectedPrincipalId) {
        setSelectedPrincipalId(list[0].principalId);
      }
    } catch (e: any) {
      showToast(e?.message || 'Failed to load principals', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadMerges = async () => {
    setLoading(true);
    try {
      setMergeCandidates((await fetchMergeCandidatesApi()) || []);
    } catch (e: any) {
      showToast(e?.message || 'Failed to load merge candidates', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadAudit = async () => {
    setLoading(true);
    try {
      setAuditLogs((await fetchRbacAuditLogsApi(100)) || []);
    } catch (e: any) {
      showToast(e?.message || 'Failed to load RBAC audit logs', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRolesAndCatalog();
  }, []);

  useEffect(() => {
    if (activeTab === 'assignments') loadPrincipals(principalSearch);
    if (activeTab === 'merges') loadMerges();
    if (activeTab === 'audit') loadAudit();
  }, [activeTab]);

  const selectRole = (role: RbacRoleDto) => {
    setSelectedRoleId(role.roleId);
    setRoleDraftName(role.roleName);
    setRoleDraftDesc(role.description || '');
    setRoleDraftActive(role.isActive);
    setRoleDraftPerms(new Set(role.permissionCodes || []));
  };

  const selectedRole = useMemo(
    () => roles.find((r) => r.roleId === selectedRoleId) || null,
    [roles, selectedRoleId]
  );

  const selectedPrincipal = useMemo(
    () => principals.find((p) => p.principalId === selectedPrincipalId) || null,
    [principals, selectedPrincipalId]
  );

  // Group catalog by Module -> Submodule -> Screen -> Actions
  const groupedCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const filtered = q
      ? catalog.filter(
          (c) =>
            c.permissionCode.toLowerCase().includes(q) ||
            c.displayName.toLowerCase().includes(q) ||
            c.moduleCode.toLowerCase().includes(q)
        )
      : catalog;

    const tree: Record<string, Record<string, Record<string, PermissionCatalogNode[]>>> = {};
    for (const node of filtered) {
      tree[node.moduleCode] ??= {};
      tree[node.moduleCode][node.submoduleCode] ??= {};
      tree[node.moduleCode][node.submoduleCode][node.screenCode] ??= [];
      tree[node.moduleCode][node.submoduleCode][node.screenCode].push(node);
    }
    return tree;
  }, [catalog, catalogSearch]);

  const togglePermission = (code: string) => {
    setRoleDraftPerms((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const toggleModuleAll = (moduleCode: string) => {
    const codes = catalog.filter((c) => c.moduleCode === moduleCode).map((c) => c.permissionCode);
    const allSelected = codes.every((c) => roleDraftPerms.has(c));
    setRoleDraftPerms((prev) => {
      const next = new Set(prev);
      for (const c of codes) {
        if (allSelected) next.delete(c);
        else next.add(c);
      }
      return next;
    });
  };

  const handleSaveRole = async () => {
    if (!selectedRole) return;
    try {
      const updated = await updateRbacRoleApi(selectedRole.roleId, {
        roleName: roleDraftName,
        description: roleDraftDesc,
        isActive: roleDraftActive,
        rowVersion: selectedRole.rowVersion,
        permissionCodes: Array.from(roleDraftPerms),
      });
      showToast(`Saved permissions for "${updated.roleName}"`, 'success');
      await loadRolesAndCatalog();
      await refreshPermissions();
    } catch (e: any) {
      showToast(e?.message || 'Failed to update role', 'error');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    try {
      const created = await createRbacRoleApi({
        roleName: newRoleName.trim(),
        description: newRoleDesc.trim(),
        isActive: true,
        permissionCodes: [],
      });
      showToast(`Custom role "${created.roleName}" created`, 'success');
      setShowNewRoleModal(false);
      setNewRoleName('');
      setNewRoleDesc('');
      await loadRolesAndCatalog();
      selectRole(created);
    } catch (e: any) {
      showToast(e?.message || 'Failed to create role', 'error');
    }
  };

  const handleDeleteRole = async (role: RbacRoleDto) => {
    try {
      await deleteRbacRoleApi(role.roleId);
      showToast(`Role "${role.roleName}" deleted`, 'success');
      setSelectedRoleId(null);
      await loadRolesAndCatalog();
      await refreshPermissions();
    } catch (e: any) {
      showToast(e?.message || 'Cannot delete role', 'error');
    }
  };

  const handleAssignRole = async () => {
    if (!selectedPrincipal || !assignRoleId) return;
    try {
      await assignPrincipalRoleApi(selectedPrincipal.principalId, {
        roleId: assignRoleId,
        branchId: assignBranchId ? Number(assignBranchId) : null,
      });
      showToast('Role assigned successfully', 'success');
      await loadPrincipals(principalSearch);
      await refreshPermissions();
    } catch (e: any) {
      showToast(e?.message || 'Failed to assign role', 'error');
    }
  };

  const handleConfirmRevokeRole = async () => {
    if (!revokeTarget) return;
    try {
      await revokePrincipalRoleApi(revokeTarget.userRoleId);
      showToast(`Revoked "${revokeTarget.roleName}" from ${revokeTarget.principalName}`, 'success');
      setRevokeTarget(null);
      await loadPrincipals(principalSearch);
      await refreshPermissions();
    } catch (e: any) {
      const status = e?.status;
      if (status === 409) {
        showToast(e?.message || 'Cannot revoke the last active Institution Admin.', 'error');
      } else if (status === 403) {
        showToast('You do not have permission to revoke roles.', 'error');
      } else if (status === 404) {
        showToast('Role assignment was already removed.', 'error');
        setRevokeTarget(null);
        await loadPrincipals(principalSearch);
      } else {
        showToast(e?.message || 'Failed to revoke role', 'error');
      }
    }
  };

  const handleUpsertOverride = async () => {
    if (!selectedPrincipal || !overridePermCode) return;
    try {
      await upsertPrincipalOverrideApi(selectedPrincipal.principalId, {
        permissionCode: overridePermCode,
        effect: overrideEffect,
        branchId: assignBranchId ? Number(assignBranchId) : null,
        reason: overrideReason,
      });
      showToast(`${overrideEffect} override saved`, 'success');
      setOverrideReason('');
      await loadPrincipals(principalSearch);
      await refreshPermissions();
    } catch (e: any) {
      showToast(e?.message || 'Failed to save override', 'error');
    }
  };

  const handleAddScope = async () => {
    if (!selectedPrincipal) return;
    try {
      await addPrincipalDataScopeApi(selectedPrincipal.principalId, {
        moduleCode: scopeModule || null,
        scopeType,
        scopeEffect,
        branchId: scopeBranchId ? Number(scopeBranchId) : null,
      });
      showToast('Data scope added', 'success');
      await loadPrincipals(principalSearch);
      await refreshPermissions();
    } catch (e: any) {
      showToast(e?.message || 'Failed to add data scope', 'error');
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dynamic RBAC & Access Control</h1>
          <p className="text-sm text-slate-500 mt-1">
            Create unlimited custom roles and assign 4-level permissions & data scopes to any user regardless of user type.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PermissionGate permission="users.rbac.roles.create">
            <button
              onClick={() => setShowNewRoleModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700"
            >
              <Plus className="w-4 h-4" /> Create Custom Role
            </button>
          </PermissionGate>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'roles', label: 'Roles & 4-Level Permissions', icon: Shield },
          { id: 'assignments', label: 'User Roles, Overrides & Scopes', icon: Users },
          { id: 'merges', label: 'Account Merge Review', icon: GitMerge },
          { id: 'audit', label: 'RBAC Audit Trail', icon: History },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as ActiveTab)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === t.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ROLES & PERMISSION MATRIX */}
      {activeTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-2 max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Institution Roles ({roles.length})</h2>
              <button onClick={loadRolesAndCatalog} className="p-1 text-slate-400 hover:text-indigo-600" title="Refresh">
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
            {roles.map((r) => (
              <div
                key={r.roleId}
                onClick={() => selectRole(r)}
                className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  selectedRoleId === r.roleId
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900">{r.roleName}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${r.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {r.isActive ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 mt-1">
                  <span>{r.permissionCodes.length} permissions</span>
                  <span>{r.assignedUserCount} users • {r.isSystemTemplate ? 'Template' : 'Custom'}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            {selectedRole ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="space-y-1 flex-1">
                    <input
                      value={roleDraftName}
                      onChange={(e) => setRoleDraftName(e.target.value)}
                      className="text-lg font-bold text-slate-900 border border-slate-200 rounded-lg px-3 py-1.5 w-full max-w-md"
                    />
                    <input
                      value={roleDraftDesc}
                      onChange={(e) => setRoleDraftDesc(e.target.value)}
                      placeholder="Role description"
                      className="text-xs text-slate-600 border border-slate-200 rounded-lg px-3 py-1 w-full max-w-md block"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={roleDraftActive}
                        disabled={selectedRole.roleCode === 'institution_admin'}
                        onChange={(e) => setRoleDraftActive(e.target.checked)}
                      />
                      Active
                    </label>
                    <PermissionGate permission="users.rbac.roles.edit">
                      <button
                        onClick={handleSaveRole}
                        className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 flex items-center gap-1.5"
                      >
                        <Check className="w-4 h-4" /> Save Role
                      </button>
                    </PermissionGate>
                    {!selectedRole.isSystemTemplate && (
                      <PermissionGate permission="users.rbac.roles.delete">
                        <button
                          onClick={() => handleDeleteRole(selectedRole)}
                          className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl"
                          title="Delete Custom Role"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </PermissionGate>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="Filter modules, screens, or actions (e.g. finance, fee_collection, approve)..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
                  {Object.entries(groupedCatalog).map(([moduleCode, submodules]) => (
                    <div key={moduleCode} className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-50 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
                        <span className="font-bold text-sm uppercase tracking-wide text-slate-800">{moduleCode}</span>
                        <button
                          onClick={() => toggleModuleAll(moduleCode)}
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          Toggle All in Module
                        </button>
                      </div>
                      <div className="p-3 space-y-3">
                        {Object.entries(submodules).map(([subCode, screens]) => (
                          <div key={subCode} className="space-y-2">
                            <div className="text-xs font-bold text-slate-500 uppercase">{subCode.replace(/_/g, ' ')}</div>
                            {Object.entries(screens).map(([screenCode, actions]) => (
                              <div key={screenCode} className="bg-slate-50/60 rounded-lg p-2.5 border border-slate-100">
                                <div className="text-xs font-semibold text-slate-700 mb-2">{screenCode.replace(/_/g, ' ')}</div>
                                <div className="flex flex-wrap gap-2">
                                  {actions.map((act) => {
                                    const checked = roleDraftPerms.has(act.permissionCode);
                                    return (
                                      <label
                                        key={act.permissionCode}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer border ${
                                          checked
                                            ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                                            : 'bg-white border-slate-200 text-slate-600'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => togglePermission(act.permissionCode)}
                                        />
                                        {act.actionCode}
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-sm text-slate-500 text-center py-12">Select a role to configure permissions.</div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: USER ROLE, OVERRIDE & DATA SCOPE ASSIGNMENTS */}
      {activeTab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-3 max-h-[75vh] overflow-y-auto">
            <div className="flex gap-2">
              <input
                value={principalSearch}
                onChange={(e) => setPrincipalSearch(e.target.value)}
                placeholder="Search person or user type..."
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <button
                onClick={() => loadPrincipals(principalSearch)}
                className="px-3 py-2 bg-slate-100 rounded-xl text-xs font-bold hover:bg-slate-200"
              >
                Go
              </button>
            </div>
            {principals.map((p) => (
              <div
                key={p.principalId}
                onClick={() => setSelectedPrincipalId(p.principalId)}
                className={`p-3 rounded-xl border cursor-pointer ${
                  selectedPrincipalId === p.principalId ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-bold text-sm text-slate-900">{p.displayName}</div>
                <div className="text-xs text-slate-500 flex justify-between mt-1">
                  <span>Type: {p.primaryUserType}</span>
                  <span>{p.roles.length} role(s)</span>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-6">
            {selectedPrincipal ? (
              <>
                {/* Assigned Roles */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-bold text-slate-900">{selectedPrincipal.displayName}</h3>
                      <p className="text-xs text-slate-500">User Type: {selectedPrincipal.primaryUserType} • Accounts: {selectedPrincipal.accounts.map(a => `${a.accountSource}#${a.sourceAccountId}`).join(', ')}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedPrincipal.roles.map((r) => (
                      <span key={r.userRoleId} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 text-xs font-bold border border-indigo-200">
                        <span>{r.roleName} {r.branchId ? `(Branch #${r.branchId})` : '(All Authorized Branches)'}</span>
                        <PermissionGate permission="users.rbac.user_assignments.revoke">
                          <button
                            type="button"
                            onClick={() => setRevokeTarget({ userRoleId: r.userRoleId, roleName: r.roleName, principalName: selectedPrincipal.displayName })}
                            className="ml-1 text-indigo-500 hover:text-rose-600 font-bold"
                            title={`Revoke ${r.roleName}`}
                            aria-label={`Revoke ${r.roleName}`}
                          >
                            ×
                          </button>
                        </PermissionGate>
                      </span>
                    ))}
                  </div>
                  <PermissionGate permission="users.rbac.user_assignments.assign">
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={assignRoleId}
                        onChange={(e) => setAssignRoleId(Number(e.target.value))}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                      >
                        <option value={0}>Select Role...</option>
                        {roles.filter(r => r.isActive).map((r) => (
                          <option key={r.roleId} value={r.roleId}>{r.roleName}</option>
                        ))}
                      </select>
                      <select
                        value={assignBranchId}
                        onChange={(e) => setAssignBranchId(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                      >
                        <option value="">All Authorized Branches (Global)</option>
                        {branches.map((b) => (
                          <option key={b.branchId} value={b.branchId}>{b.branchName}</option>
                        ))}
                      </select>
                      <button onClick={handleAssignRole} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">
                        Assign Role
                      </button>
                    </div>
                  </PermissionGate>
                </div>

                {/* Individual Overrides */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-600" /> Individual Permission Overrides (Deny Always Wins)
                  </h4>
                  <div className="space-y-2">
                    {selectedPrincipal.overrides.map((o) => (
                      <div key={o.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <span>
                          <strong className={o.effect === 'Deny' ? 'text-rose-600' : 'text-emerald-600'}>{o.effect.toUpperCase()}</strong>{' '}
                          <code>{o.permissionCode}</code> {o.branchId ? `(Branch #${o.branchId})` : '(Global)'}
                        </span>
                        <button onClick={() => removePrincipalOverrideApi(o.id).then(() => loadPrincipals(principalSearch))} className="text-rose-600 hover:underline">
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <PermissionGate permission="users.rbac.user_assignments.override">
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={overrideEffect}
                        onChange={(e) => setOverrideEffect(e.target.value as 'Allow' | 'Deny')}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                      >
                        <option value="Deny">Deny</option>
                        <option value="Allow">Allow</option>
                      </select>
                      <select
                        value={overridePermCode}
                        onChange={(e) => setOverridePermCode(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl max-w-xs"
                      >
                        <option value="">Select Permission...</option>
                        {catalog.map((c) => (
                          <option key={c.permissionCode} value={c.permissionCode}>{c.permissionCode}</option>
                        ))}
                      </select>
                      <input
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Reason"
                        className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
                      />
                      <button onClick={handleUpsertOverride} className="px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold">
                        Save Override
                      </button>
                    </div>
                  </PermissionGate>
                </div>

                {/* Data Scopes */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-indigo-600" /> Data Scopes (Branch, Class, Self, Children)
                  </h4>
                  <div className="space-y-2">
                    {selectedPrincipal.dataScopes.map((s) => (
                      <div key={s.scopeId} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <span>
                          <strong>{s.scopeEffect}</strong> • {s.scopeType} {s.moduleCode ? `[${s.moduleCode}]` : '[All Modules]'}
                          {s.branchId ? ` • Branch #${s.branchId}` : ''}
                        </span>
                        <button onClick={() => removePrincipalDataScopeApi(s.scopeId).then(() => loadPrincipals(principalSearch))} className="text-rose-600 hover:underline">
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <PermissionGate permission="users.rbac.user_assignments.assign">
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <select value={scopeEffect} onChange={(e) => setScopeEffect(e.target.value as 'Allow' | 'Restrict')} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
                        <option value="Allow">Allow</option>
                        <option value="Restrict">Restrict</option>
                      </select>
                      <select value={scopeType} onChange={(e) => setScopeType(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
                        {['Branch', 'AllBranches', 'AllClasses', 'AllSubjects', 'SelfOnly', 'ChildrenOnly', 'HostelBlock', 'TransportRoute', 'TransportVehicle'].map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                      <select value={scopeBranchId} onChange={(e) => setScopeBranchId(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-xl">
                        <option value="">No Branch Filter</option>
                        {branches.map((b) => (
                          <option key={b.branchId} value={b.branchId}>{b.branchName}</option>
                        ))}
                      </select>
                      <input value={scopeModule} onChange={(e) => setScopeModule(e.target.value)} placeholder="Module (optional)" className="px-3 py-2 text-xs border border-slate-200 rounded-xl w-36" />
                      <button onClick={handleAddScope} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold">
                        Add Scope
                      </button>
                    </div>
                  </PermissionGate>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
                Select a user principal to manage roles, overrides, and data scopes.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRINCIPAL MERGE CANDIDATES */}
      {activeTab === 'merges' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" /> Pending Duplicate Account Candidates ({mergeCandidates.length})
          </h3>
          {mergeCandidates.length === 0 ? (
            <p className="text-sm text-slate-500">No pending duplicate account candidates.</p>
          ) : (
            <div className="space-y-3">
              {mergeCandidates.map((mc) => (
                <div key={mc.candidateId} className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {mc.primaryDisplayName} ↔ {mc.secondaryDisplayName}
                    </div>
                    <div className="text-xs text-slate-500">Match Reason: {mc.matchReason}</div>
                  </div>
                  <div className="flex gap-2">
                    <PermissionGate permission="users.rbac.principal_merges.approve">
                      <button
                        onClick={() => executePrincipalMergeApi(mc.candidateId, { transferRoleIds: [], transferAllowOverrideIds: [], transferPrivilegedScopeIds: [] }).then(loadMerges)}
                        className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-bold"
                      >
                        Verify & Merge (Keep Primary Roles)
                      </button>
                    </PermissionGate>
                    <PermissionGate permission="users.rbac.principal_merges.reject">
                      <button
                        onClick={() => dismissPrincipalMergeApi(mc.candidateId).then(loadMerges)}
                        className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold"
                      >
                        Dismiss
                      </button>
                    </PermissionGate>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: RBAC AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Target</th>
                <th className="py-2 pr-4">Actor Principal</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.auditId} className="border-b border-slate-100">
                  <td className="py-2 pr-4 text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-4 font-bold text-slate-800">{log.actionType}</td>
                  <td className="py-2 pr-4 text-slate-700">{log.targetType} #{log.targetId}</td>
                  <td className="py-2 pr-4 font-mono text-slate-500">{log.actorPrincipalId || 'System'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* REVOKE ROLE CONFIRMATION MODAL */}
      {revokeTarget && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Revoke Role Assignment</h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to revoke <strong>{revokeTarget.roleName}</strong> from{' '}
              <strong>{revokeTarget.principalName}</strong>? This takes effect immediately.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRevokeRole}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 rounded-xl hover:bg-rose-700"
              >
                Confirm Revoke
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW CUSTOM ROLE MODAL */}
      {showNewRoleModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-indigo-600" /> Create Custom Role
            </h3>
            <form onSubmit={handleCreateRole} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Role Name *</label>
                <input
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. Senior Fee Coordinator"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
                <textarea
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Optional description"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewRoleModal(false)} className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 rounded-xl">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 rounded-xl">
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
