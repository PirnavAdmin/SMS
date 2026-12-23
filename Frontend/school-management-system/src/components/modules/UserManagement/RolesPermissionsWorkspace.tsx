import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  GitCompare,
  GitMerge,
  History,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { usePermission } from '../../common/PermissionGate';
import { fetchBranchesApi } from '../../../api/settings';
import {
  AccessSimulatorResponseDto,
  cloneRbacRoleApi,
  compareRbacRolesApi,
  createRbacRoleApi,
  deleteRbacRoleApi,
  dismissPrincipalMergeApi,
  EffectiveAccessReportDto,
  executePrincipalMergeApi,
  fetchEffectiveAccessReportApi,
  fetchMergeCandidatesApi,
  fetchPermissionCatalogApi,
  fetchRbacAuditLogsApi,
  fetchRbacPrincipalsApi,
  fetchRbacRolesApi,
  fetchRoleAssignedUsersApi,
  fetchRoleAuditLogsApi,
  fetchRoleSummaryApi,
  MergeCandidateDto,
  PermissionCatalogNode,
  PrincipalSummaryDto,
  RbacAuditLogDto,
  RbacRoleDto,
  RoleAssignedUserDto,
  RoleComparisonDto,
  RoleSummaryAnalysisDto,
  setRbacRoleStatusApi,
  simulateRbacAccessApi,
  updateRbacRoleApi,
} from '../../../api/rbac';
import { RoleListPanel } from './RoleListPanel';
import { ConfigTab, RoleConfigPanel } from './RoleConfigPanel';
import { RoleSummaryPanel } from './RoleSummaryPanel';
import { PermissionDiffDialog } from './PermissionDiffDialog';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';
import { CustomRoleWizardModal } from './CustomRoleWizardModal';
import { RoleAnalysisDashboard } from './RoleAnalysisDashboard';
import { AuditLogsPanel } from './AuditLogsPanel';
import { formatCodeLabel } from './rbacHelpers';

type TopTab = 'roles' | 'catalog' | 'analysis' | 'logs' | 'merges';

export const RolesPermissionsWorkspace: React.FC = () => {
  const { refreshPermissions, isSuperAdmin } = useAuth();
  const { can, permissions: rawActorPermissions } = usePermission();
  const actorPermissions = useMemo(
    () => new Set<string>(Array.isArray(rawActorPermissions) ? rawActorPermissions : []),
    [rawActorPermissions],
  );
  const { addToast } = useToast();

  const [topTab, setTopTab] = useState<TopTab>('roles');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Core data
  const [catalog, setCatalog] = useState<PermissionCatalogNode[]>([]);
  const [roles, setRoles] = useState<RbacRoleDto[]>([]);
  const [principals, setPrincipals] = useState<PrincipalSummaryDto[]>([]);
  const [branches, setBranches] = useState<Array<{ branchId: number; branchName: string }>>([]);
  const [mergeCandidates, setMergeCandidates] = useState<MergeCandidateDto[]>([]);
  const [tenantAuditLogs, setTenantAuditLogs] = useState<RbacAuditLogDto[]>([]);

  // Selected role & draft state
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [configTab, setConfigTab] = useState<ConfigTab>('permissions');
  const [originalPerms, setOriginalPerms] = useState<Set<string>>(new Set());
  const [draftPerms, setDraftPerms] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // Selected role details
  const [roleSummary, setRoleSummary] = useState<RoleSummaryAnalysisDto | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [roleUsers, setRoleUsers] = useState<RoleAssignedUserDto[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [roleAuditLogs, setRoleAuditLogs] = useState<RbacAuditLogDto[]>([]);
  const [loadingRoleAudit, setLoadingRoleAudit] = useState(false);

  // Dialogs & modals
  const [showDiffDialog, setShowDiffDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [roleModal, setRoleModal] = useState<{
    mode: 'create' | 'edit' | 'clone';
    roleId?: number;
    name: string;
    code: string;
    description: string;
    isActive: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RbacRoleDto | null>(null);
  const [wizardState, setWizardState] = useState<{
    open: boolean;
    mode: 'scratch' | 'clone' | 'template';
    sourceRoleId?: number | null;
  } | null>(null);

  // Role Analysis state (Compare + Effective Access + Simulator)
  const [compareRoleA, setCompareRoleA] = useState<number>(0);
  const [compareRoleB, setCompareRoleB] = useState<number>(0);
  const [compareResult, setCompareResult] = useState<RoleComparisonDto | null>(null);
  const [analysisPrincipalId, setAnalysisPrincipalId] = useState<string>('');
  const [analysisBranchId, setAnalysisBranchId] = useState<string>('');
  const [effectiveReport, setEffectiveReport] = useState<EffectiveAccessReportDto | null>(null);
  const [simPermission, setSimPermission] = useState<string>('');
  const [simResult, setSimResult] = useState<AccessSimulatorResponseDto | null>(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [isWorkspaceFullscreen, setIsWorkspaceFullscreen] = useState(false);
  const [showSummaryPanel, setShowSummaryPanel] = useState(true);

  useEffect(() => {
    if (!isWorkspaceFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsWorkspaceFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWorkspaceFullscreen]);

  // Permissions check
  const canCreate = can('users.rbac.roles.create');
  const canEdit = can('users.rbac.roles.edit');
  const canClone = can('users.rbac.roles.clone');
  const canActivate = can('users.rbac.roles.activate');
  const canDelete = can('users.rbac.roles.delete');
  const canAssignUsers = can('users.rbac.user_assignments.assign');
  const canRevokeUsers = can('users.rbac.user_assignments.revoke');
  const canViewAudit = can('users.rbac.audit.view');
  const canViewMerges = can('users.rbac.principal_merges.view');

  const currentActorPrincipal = useMemo(
    () => principals.find((p) => p.roles.some((r) => r.roleCode === 'institution_admin'))?.principalId,
    [principals],
  );

  // Delegation restriction: if actor is NOT SuperAdmin and does NOT hold global institution_admin, restrict toggles to actorPermissions
  const isDelegationRestricted = useMemo(() => {
    if (isSuperAdmin) return false;
    return !actorPermissions.has('users.rbac.roles.delete'); // Institution Admin holds all rbac permissions; delegated admins may hold a subset
  }, [isSuperAdmin, actorPermissions]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.roleId === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  const principalNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of principals) map[p.principalId] = p.displayName;
    return map;
  }, [principals]);

  const { addedCodes, removedCodes, hasUnsavedChanges } = useMemo(() => {
    const added: string[] = [];
    const removed: string[] = [];
    for (const c of draftPerms) {
      if (!originalPerms.has(c)) added.push(c);
    }
    for (const c of originalPerms) {
      if (!draftPerms.has(c)) removed.push(c);
    }
    return { addedCodes: added, removedCodes: removed, hasUnsavedChanges: added.length > 0 || removed.length > 0 };
  }, [draftPerms, originalPerms]);

  const retainedAccessWarnings = useMemo(() => {
    if (!selectedRole || removedCodes.length === 0) return [];
    const warnings: Array<{ principalName: string; permissionCode: string; source: string }> = [];
    const assignedPrincipalIds = new Set(roleUsers.map((u) => u.principalId));
    for (const p of principals) {
      if (!assignedPrincipalIds.has(p.principalId)) continue;
      const otherRoleIds = new Set(p.roles.filter((r) => r.roleId !== selectedRole.roleId).map((r) => r.roleId));
      const otherRolePerms = new Map<string, string>();
      for (const r of roles) {
        if (!otherRoleIds.has(r.roleId) || !r.isActive) continue;
        for (const c of r.permissionCodes) otherRolePerms.set(c, r.roleName);
      }
      const allowOverrides = new Set(
        p.overrides.filter((o) => o.isActive && o.effect === 'Allow').map((o) => o.permissionCode),
      );
      for (const code of removedCodes) {
        if (allowOverrides.has(code)) {
          warnings.push({
            principalName: p.displayName,
            permissionCode: code,
            source: 'Explicit Allow Override',
          });
        } else if (otherRolePerms.has(code)) {
          warnings.push({
            principalName: p.displayName,
            permissionCode: code,
            source: `Role: ${otherRolePerms.get(code)}`,
          });
        }
      }
    }
    return warnings;
  }, [selectedRole, removedCodes, roleUsers, principals, roles]);

  // Warn before browser tab close/refresh when unsaved changes exist
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cat, rls] = await Promise.all([fetchPermissionCatalogApi(), fetchRbacRolesApi()]);
      setCatalog(cat);
      setRoles(rls);
      if (rls.length > 0 && (!selectedRoleId || !rls.some((r) => r.roleId === selectedRoleId))) {
        setSelectedRoleId(rls[0].roleId);
        const initSet = new Set(rls[0].permissionCodes);
        setOriginalPerms(initSet);
        setDraftPerms(new Set(initSet));
      }
      if (rls.length >= 2 && compareRoleA === 0) {
        setCompareRoleA(rls[0].roleId);
        setCompareRoleB(rls[1].roleId);
      }
      if (cat.length > 0 && !simPermission) {
        setSimPermission(cat[0].permissionCode);
      }

      // Auxiliary data (tolerate partial permissions)
      fetchRbacPrincipalsApi()
        .then((pList) => {
          setPrincipals(pList);
          if (pList.length > 0 && !analysisPrincipalId) setAnalysisPrincipalId(pList[0].principalId);
        })
        .catch(() => {});

      fetchBranchesApi()
        .then((res: any) => {
          const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
          setBranches(list);
        })
        .catch(() => {});
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load RBAC workspace.');
    } finally {
      setLoading(false);
    }
  }, [selectedRoleId, compareRoleA, simPermission, analysisPrincipalId]);

  useEffect(() => {
    loadWorkspaceData();
  }, []);

  const loadSelectedRoleDetails = useCallback(async (roleId: number) => {
    setLoadingSummary(true);
    fetchRoleSummaryApi(roleId)
      .then(setRoleSummary)
      .catch(() => setRoleSummary(null))
      .finally(() => setLoadingSummary(false));

    setLoadingUsers(true);
    fetchRoleAssignedUsersApi(roleId)
      .then(setRoleUsers)
      .catch(() => setRoleUsers([]))
      .finally(() => setLoadingUsers(false));

    if (canViewAudit) {
      setLoadingRoleAudit(true);
      fetchRoleAuditLogsApi(roleId, 100)
        .then(setRoleAuditLogs)
        .catch(() => setRoleAuditLogs([]))
        .finally(() => setLoadingRoleAudit(false));
    }
  }, [canViewAudit]);

  useEffect(() => {
    if (!selectedRole) return;
    const nextOrig = new Set(selectedRole.permissionCodes);
    setOriginalPerms(nextOrig);
    setDraftPerms(new Set(nextOrig));
    loadSelectedRoleDetails(selectedRole.roleId);
  }, [selectedRole?.roleId]);

  useEffect(() => {
    if (topTab === 'logs' && canViewAudit) {
      fetchRbacAuditLogsApi(150).then(setTenantAuditLogs).catch(() => {});
    } else if (topTab === 'merges' && canViewMerges) {
      fetchMergeCandidatesApi().then(setMergeCandidates).catch(() => {});
    }
  }, [topTab, canViewAudit, canViewMerges]);

  const guardUnsaved = (action: () => void) => {
    if (hasUnsavedChanges) {
      setPendingAction(() => action);
    } else {
      action();
    }
  };

  const handleToggleCodes = (codes: string[], shouldGrant: boolean) => {
    setDraftPerms((prev) => {
      const next = new Set(prev);
      for (const c of codes) {
        if (shouldGrant) next.add(c);
        else next.delete(c);
      }
      return next;
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    setSaving(true);
    try {
      const updated = await updateRbacRoleApi(selectedRole.roleId, {
        roleName: selectedRole.roleName,
        description: selectedRole.description ?? undefined,
        isActive: selectedRole.isActive,
        rowVersion: selectedRole.rowVersion,
        permissionCodes: Array.from(draftPerms),
      });
      setRoles((prev) => prev.map((r) => (r.roleId === updated.roleId ? updated : r)));
      const nextOrig = new Set(updated.permissionCodes);
      setOriginalPerms(nextOrig);
      setDraftPerms(new Set(nextOrig));
      setShowDiffDialog(false);
      await Promise.all([loadSelectedRoleDetails(updated.roleId), refreshPermissions()]);
      addToast(`Saved permissions for ${updated.roleName}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to save role permissions.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleModalSubmit = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    if (!roleModal || !roleModal.name.trim()) return;
    setSaving(true);
    try {
      if (roleModal.mode === 'create') {
        const created = await createRbacRoleApi({
          roleName: roleModal.name.trim(),
          roleCode: roleModal.code.trim() || undefined,
          description: roleModal.description.trim() || undefined,
          isActive: roleModal.isActive,
          permissionCodes: [],
        });
        setRoles((prev) => [...prev, created]);
        setSelectedRoleId(created.roleId);
        addToast(`Role "${created.roleName}" created.`, 'success');
      } else if (roleModal.mode === 'edit' && roleModal.roleId) {
        const target = roles.find((r) => r.roleId === roleModal.roleId);
        if (!target) return;
        const updated = await updateRbacRoleApi(target.roleId, {
          roleName: roleModal.name.trim(),
          description: roleModal.description.trim() || undefined,
          isActive: roleModal.isActive,
          rowVersion: target.rowVersion,
          permissionCodes: target.permissionCodes,
        });
        setRoles((prev) => prev.map((r) => (r.roleId === updated.roleId ? updated : r)));
        addToast(`Role "${updated.roleName}" updated.`, 'success');
      } else if (roleModal.mode === 'clone' && roleModal.roleId) {
        const cloned = await cloneRbacRoleApi(roleModal.roleId, {
          roleName: roleModal.name.trim(),
          roleCode: roleModal.code.trim() || undefined,
          description: roleModal.description.trim() || undefined,
          isActive: roleModal.isActive,
        });
        setRoles((prev) => [...prev, cloned]);
        setSelectedRoleId(cloned.roleId);
        addToast(`Cloned role "${cloned.roleName}".`, 'success');
      }
      setRoleModal(null);
      await refreshPermissions();
    } catch (err: any) {
      addToast(err?.message || 'Operation failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (role: RbacRoleDto) => {
    try {
      const updated = await setRbacRoleStatusApi(role.roleId, !role.isActive);
      setRoles((prev) => prev.map((r) => (r.roleId === updated.roleId ? updated : r)));
      await loadSelectedRoleDetails(updated.roleId);
      addToast(`${updated.roleName} is now ${updated.isActive ? 'Active' : 'Inactive'}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Could not update role status.', 'error');
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteTarget) return;
    try {
      await deleteRbacRoleApi(deleteTarget.roleId);
      const remaining = roles.filter((r) => r.roleId !== deleteTarget.roleId);
      setRoles(remaining);
      if (selectedRoleId === deleteTarget.roleId) {
        setSelectedRoleId(remaining[0]?.roleId ?? null);
      }
      setDeleteTarget(null);
      addToast(`Deleted role "${deleteTarget.roleName}".`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Could not delete role.', 'error');
    }
  };

  const runComparison = async (a = compareRoleA, b = compareRoleB) => {
    if (!a || !b) return;
    try {
      const res = await compareRbacRolesApi(a, b);
      setCompareResult(res);
    } catch (err: any) {
      addToast(err?.message || 'Failed to compare roles.', 'error');
    }
  };

  const runEffectiveReport = async (pid = analysisPrincipalId) => {
    if (!pid) return;
    try {
      const res = await fetchEffectiveAccessReportApi(
        pid,
        analysisBranchId ? Number(analysisBranchId) : null,
      );
      setEffectiveReport(res);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load effective access.', 'error');
    }
  };

  const runSimulation = async (extra?: {
    academicYearId?: number | null;
    resourceType?: string | null;
    resourceId?: number | null;
    classId?: number | null;
    sectionId?: number | null;
  }) => {
    if (!analysisPrincipalId || !simPermission) return;
    try {
      const res = await simulateRbacAccessApi({
        principalId: analysisPrincipalId,
        branchId: analysisBranchId ? Number(analysisBranchId) : null,
        permissionCode: simPermission,
        ...(extra || {}),
      });
      setSimResult(res);
    } catch (err: any) {
      addToast(err?.message || 'Simulation failed.', 'error');
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.permissionCode.toLowerCase().includes(q) ||
        c.displayName.toLowerCase().includes(q) ||
        c.moduleCode.toLowerCase().includes(q),
    );
  }, [catalog, catalogSearch]);

  return (
    <div
      className={
        isWorkspaceFullscreen
          ? 'fixed inset-0 z-[9990] flex h-screen w-screen flex-col gap-3 overflow-hidden bg-slate-50 p-4'
          : 'flex min-h-[calc(100vh-5.5rem)] flex-col gap-3'
      }
    >
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-sky-600" />
            <h1 className="text-lg font-bold text-slate-900">Roles & Permissions</h1>
          </div>
          <p className="text-xs text-slate-500">
            Manage institution roles, 4-level permission matrices, user assignments, and effective access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
            {(
              [
                { id: 'roles', label: 'Roles', icon: <Shield className="h-3.5 w-3.5" /> },
                { id: 'catalog', label: 'Permissions Catalog', icon: <BookOpen className="h-3.5 w-3.5" /> },
                { id: 'analysis', label: 'Role Analysis', icon: <Activity className="h-3.5 w-3.5" /> },
                { id: 'logs', label: 'Access Logs', icon: <History className="h-3.5 w-3.5" /> },
                ...(canViewMerges
                  ? [{ id: 'merges' as TopTab, label: 'Account Merges', icon: <GitMerge className="h-3.5 w-3.5" /> }]
                  : []),
              ] as Array<{ id: TopTab; label: string; icon: React.ReactNode }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => guardUnsaved(() => setTopTab(t.id))}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                  topTab === t.id
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowSummaryPanel((v) => !v)}
            title={showSummaryPanel ? 'Hide Role Summary panel' : 'Show Role Summary panel'}
            className={`hidden xl:inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              showSummaryPanel
                ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
            }`}
          >
            {showSummaryPanel ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            Summary
          </button>

          <button
            type="button"
            onClick={() => setIsWorkspaceFullscreen((v) => !v)}
            title={isWorkspaceFullscreen ? 'Exit Full Screen (Esc)' : 'Open Workspace in Full Screen'}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              isWorkspaceFullscreen
                ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isWorkspaceFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {isWorkspaceFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          </button>

          <button
            type="button"
            onClick={loadWorkspaceData}
            title="Refresh RBAC data"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() =>
                setWizardState({
                  open: true,
                  mode: 'scratch',
                  sourceRoleId: null,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-sky-700"
            >
              <Plus className="h-4 w-4" />
              Create Role
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <span>{errorMsg}</span>
          <button type="button" onClick={loadWorkspaceData} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {/* Main Content */}
      {topTab === 'roles' && (
        <div
          className={`grid min-h-0 flex-1 grid-cols-1 gap-3 ${
            showSummaryPanel
              ? 'lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_280px] 2xl:grid-cols-[280px_minmax(0,1fr)_310px]'
              : 'lg:grid-cols-[260px_minmax(0,1fr)]'
          }`}
        >
          <div className="min-h-0 max-h-[60vh] lg:max-h-none">
            <RoleListPanel
              roles={roles}
              selectedRoleId={selectedRoleId}
              canEdit={canEdit}
              canClone={canClone}
              canActivate={canActivate}
              canDelete={canDelete}
              onSelectRole={(id) => guardUnsaved(() => setSelectedRoleId(id))}
              onEditRole={(r) =>
                setRoleModal({
                  mode: 'edit',
                  roleId: r.roleId,
                  name: r.roleName,
                  code: r.roleCode,
                  description: r.description || '',
                  isActive: r.isActive,
                })
              }
              onCloneRole={(r) =>
                setRoleModal({
                  mode: 'clone',
                  roleId: r.roleId,
                  name: `${r.roleName} Copy`,
                  code: '',
                  description: r.description || '',
                  isActive: true,
                })
              }
              onToggleStatus={handleToggleStatus}
              onDeleteRole={(r) => setDeleteTarget(r)}
            />
          </div>

          <div className="min-h-[540px] min-w-0">
            <RoleConfigPanel
              role={selectedRole}
              activeTab={configTab}
              onTabChange={setConfigTab}
              catalog={catalog}
              originalPermissions={originalPerms}
              draftPermissions={draftPerms}
              canEdit={canEdit}
              canClone={canClone}
              canActivate={canActivate}
              canDelete={canDelete}
              canAssignUsers={canAssignUsers}
              canRevokeUsers={canRevokeUsers}
              isDelegationRestricted={isDelegationRestricted}
              delegablePermissions={actorPermissions}
              saving={saving}
              onToggleCodes={handleToggleCodes}
              onResetDraft={() => setDraftPerms(new Set(originalPerms))}
              onRequestSave={() => setShowDiffDialog(true)}
              onEditRole={() =>
                selectedRole &&
                setRoleModal({
                  mode: 'edit',
                  roleId: selectedRole.roleId,
                  name: selectedRole.roleName,
                  code: selectedRole.roleCode,
                  description: selectedRole.description || '',
                  isActive: selectedRole.isActive,
                })
              }
              onCloneRole={() =>
                selectedRole &&
                setRoleModal({
                  mode: 'clone',
                  roleId: selectedRole.roleId,
                  name: `${selectedRole.roleName} Copy`,
                  code: '',
                  description: selectedRole.description || '',
                  isActive: true,
                })
              }
              onToggleStatus={() => selectedRole && handleToggleStatus(selectedRole)}
              onDeleteRole={() => selectedRole && setDeleteTarget(selectedRole)}
              roleUsers={roleUsers}
              loadingUsers={loadingUsers}
              roleAuditLogs={roleAuditLogs}
              loadingAudit={loadingRoleAudit}
              allPrincipals={principals}
              branches={branches}
              currentPrincipalId={currentActorPrincipal}
              principalNameMap={principalNameMap}
              onRefreshUsers={async () => {
                if (selectedRole) await loadSelectedRoleDetails(selectedRole.roleId);
                fetchRbacPrincipalsApi().then(setPrincipals).catch(() => {});
              }}
            />
          </div>

          {showSummaryPanel && (
          <div className="min-h-0 min-w-0 lg:col-span-2 xl:col-span-1">
            <RoleSummaryPanel
              role={selectedRole}
              summary={roleSummary}
              loading={loadingSummary}
              totalCatalogCount={catalog.length}
              unsavedAdded={addedCodes.length}
              unsavedRemoved={removedCodes.length}
              isDelegationRestricted={isDelegationRestricted}
              canClone={canClone}
              onCloneRole={() =>
                selectedRole &&
                setRoleModal({
                  mode: 'clone',
                  roleId: selectedRole.roleId,
                  name: `${selectedRole.roleName} Copy`,
                  code: '',
                  description: selectedRole.description || '',
                  isActive: true,
                })
              }
              onCompareRoles={() =>
                guardUnsaved(() => {
                  if (selectedRole) setCompareRoleA(selectedRole.roleId);
                  setTopTab('analysis');
                  if (selectedRole && compareRoleB) runComparison(selectedRole.roleId, compareRoleB);
                })
              }
              onViewEffectiveAccess={() =>
                guardUnsaved(() => {
                  const targetPid = roleUsers[0]?.principalId || principals[0]?.principalId || '';
                  if (targetPid) {
                    setAnalysisPrincipalId(targetPid);
                    runEffectiveReport(targetPid);
                  }
                  setTopTab('analysis');
                })
              }
              onViewAuditHistory={() => setConfigTab('audit')}
              onPreviewChanges={() => setShowDiffDialog(true)}
            />
          </div>
          )}
        </div>
      )}

      {/* Permissions Catalog Explorer Tab */}
      {topTab === 'catalog' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Active Permission Catalog ({filteredCatalog.length} of {catalog.length})
              </h2>
              <p className="text-xs text-slate-500">4-level hierarchy: Module → Submodule → Screen → Action</p>
            </div>
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Filter catalog..."
              className="w-64 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Module</th>
                  <th className="px-4 py-2.5">Submodule</th>
                  <th className="px-4 py-2.5">Screen</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Permission Code</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCatalog.map((item) => (
                  <tr key={item.permissionId} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900">{formatCodeLabel(item.moduleCode)}</td>
                    <td className="px-4 py-2 text-slate-700">{formatCodeLabel(item.submoduleCode)}</td>
                    <td className="px-4 py-2 text-slate-700">{formatCodeLabel(item.screenCode)}</td>
                    <td className="px-4 py-2">
                      <span className="rounded bg-sky-50 px-2 py-0.5 font-medium text-sky-700">
                        {formatCodeLabel(item.actionCode)}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-600">{item.permissionCode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Role Analysis Tab (Dashboard + Compare + Effective Access + Simulator + Security + Multi-Role) */}
      {topTab === 'analysis' && (
        <RoleAnalysisDashboard
          roles={roles}
          catalog={catalog}
          principals={principals}
          branches={branches}
          tenantAuditLogs={tenantAuditLogs}
          compareRoleA={compareRoleA}
          compareRoleB={compareRoleB}
          setCompareRoleA={setCompareRoleA}
          setCompareRoleB={setCompareRoleB}
          compareResult={compareResult}
          onRunComparison={() => runComparison()}
          analysisPrincipalId={analysisPrincipalId}
          setAnalysisPrincipalId={setAnalysisPrincipalId}
          analysisBranchId={analysisBranchId}
          setAnalysisBranchId={setAnalysisBranchId}
          simPermission={simPermission}
          setSimPermission={setSimPermission}
          simResult={simResult}
          effectiveReport={effectiveReport}
          onRunSimulation={runSimulation}
          onRunEffectiveReport={() => runEffectiveReport()}
        />
      )}

      {/* Tenant Access Logs Tab */}
      {topTab === 'logs' && (
        <AuditLogsPanel
          logs={tenantAuditLogs}
          principalNameMap={principalNameMap}
          canExport={canViewAudit}
        />
      )}

      {/* Account Merge Review Tab (Preserved) */}
      {topTab === 'merges' && (
        <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Principal Account Merge Review</h2>
          {mergeCandidates.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No pending account merge candidates.</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {mergeCandidates.map((c) => (
                <div
                  key={c.candidateId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {c.primaryDisplayName} ↔ {c.secondaryDisplayName}
                    </div>
                    <div className="text-slate-500">Match: {c.matchReason}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        executePrincipalMergeApi(c.candidateId, {
                          transferRoleIds: [],
                          transferAllowOverrideIds: [],
                          transferPrivilegedScopeIds: [],
                        }).then(() => fetchMergeCandidatesApi().then(setMergeCandidates))
                      }
                      className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white"
                    >
                      Approve Merge
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        dismissPrincipalMergeApi(c.candidateId).then(() =>
                          fetchMergeCandidatesApi().then(setMergeCandidates),
                        )
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals & Confirmation Dialogs */}
      {selectedRole && (
        <PermissionDiffDialog
          open={showDiffDialog}
          roleName={selectedRole.roleName}
          assignedUserCount={selectedRole.assignedUserCount}
          addedCodes={addedCodes}
          removedCodes={removedCodes}
          saving={saving}
          retainedAccessWarnings={retainedAccessWarnings}
          onCancel={() => setShowDiffDialog(false)}
          onConfirm={handleSavePermissions}
        />
      )}

      <UnsavedChangesDialog
        open={pendingAction !== null}
        onStay={() => setPendingAction(null)}
        onDiscard={() => {
          const fn = pendingAction;
          setPendingAction(null);
          setDraftPerms(new Set(originalPerms));
          fn?.();
        }}
      />

      <CustomRoleWizardModal
        open={Boolean(wizardState?.open)}
        roles={roles}
        catalog={catalog}
        branches={branches}
        actorPermissions={actorPermissions}
        isSuperAdmin={!isDelegationRestricted}
        initialMode={wizardState?.mode ?? 'scratch'}
        initialSourceRoleId={wizardState?.sourceRoleId ?? null}
        onClose={() => setWizardState(null)}
        onCompleted={async (created) => {
          await loadWorkspaceData();
          setSelectedRoleId(created.roleId);
          addToast('success', 'Custom Role Created', `Role "${created.roleName}" configured successfully.`);
        }}
      />

      {roleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleRoleModalSubmit}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {roleModal.mode === 'create'
                  ? 'Create Custom Role'
                  : roleModal.mode === 'clone'
                    ? 'Clone Role'
                    : 'Edit Role Details'}
              </h3>
              <button type="button" onClick={() => setRoleModal(null)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Role Name *</label>
                <input
                  type="text"
                  required
                  value={roleModal.name}
                  onChange={(e) => setRoleModal({ ...roleModal, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              {roleModal.mode !== 'edit' && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Role Code (optional)</label>
                  <input
                    type="text"
                    value={roleModal.code}
                    onChange={(e) => setRoleModal({ ...roleModal, code: e.target.value })}
                    placeholder="Auto-generated if blank"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={roleModal.description}
                  onChange={(e) => setRoleModal({ ...roleModal, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <label className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={roleModal.isActive}
                  onChange={(e) => setRoleModal({ ...roleModal, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                Active Role
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoleModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRoleModalSubmit()}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : roleModal.mode === 'create' ? 'Create Role' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Delete Custom Role</h3>
            <p className="mt-1.5 text-xs text-slate-600">
              Are you sure you want to delete <strong>{deleteTarget.roleName}</strong>? This action is audited.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteRole}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Delete Role
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
