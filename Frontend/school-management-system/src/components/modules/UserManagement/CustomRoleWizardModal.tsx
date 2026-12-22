import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  PermissionCatalogNode,
  PrincipalSummaryDto,
  RbacRoleDto,
  EffectiveAccessReportDto,
  addPrincipalDataScopeApi,
  bulkAssignRbacRoleApi,
  createRbacRoleApi,
  fetchEffectiveAccessReportApi,
  fetchRbacPrincipalsApi,
} from '../../../api/rbac';
import { PermissionMatrix } from './PermissionMatrix';
import { isSensitivePermission } from './rbacHelpers';

export interface WizardBranchOption {
  branchId: number;
  branchName: string;
}

interface PendingScopeDraft {
  scopeType: string;
  scopeEffect: 'Allow' | 'Restrict';
  branchId?: number | null;
  academicYearId?: number | null;
  classId?: number | null;
  sectionId?: number | null;
  subjectId?: number | null;
  entityId?: number | null;
  moduleCode?: string | null;
}

interface CustomRoleWizardModalProps {
  open: boolean;
  roles: RbacRoleDto[];
  catalog: PermissionCatalogNode[];
  branches: WizardBranchOption[];
  institutionName?: string;
  actorPermissions: Set<string>;
  isSuperAdmin: boolean;
  initialMode?: 'scratch' | 'clone' | 'template';
  initialSourceRoleId?: number | null;
  onClose: () => void;
  onCompleted: (createdRole: RbacRoleDto) => Promise<void> | void;
}

const STEPS = [
  { id: 1, title: 'Basic Details', subtitle: 'Identity & template' },
  { id: 2, title: 'Permissions', subtitle: 'Catalog matrix' },
  { id: 3, title: 'Data Scope', subtitle: 'Principal & branch scope' },
  { id: 4, title: 'Assign Users', subtitle: 'Principals & preview' },
  { id: 5, title: 'Review & Create', subtitle: 'Validate & save' },
] as const;

const SCOPE_OPTIONS = [
  { value: 'AllBranches', label: 'Institution (All Branches)', needsEntity: false },
  { value: 'Branch', label: 'Specific Branch', needsBranch: true },
  { value: 'AcademicYear', label: 'Academic Year', needsAcademicYear: true },
  { value: 'ClassSection', label: 'Class & Section', needsClass: true },
  { value: 'Subject', label: 'Subject', needsSubject: true },
  { value: 'Department', label: 'Department', needsEntity: true },
  { value: 'HostelBlock', label: 'Hostel Block', needsEntity: true },
  { value: 'TransportRoute', label: 'Transport Route', needsEntity: true },
  { value: 'SelfOnly', label: 'Self Only', needsEntity: false },
  { value: 'ChildrenOnly', label: 'Linked Children Only', needsEntity: false },
];

const slugifyCode = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);

export const CustomRoleWizardModal: React.FC<CustomRoleWizardModalProps> = ({
  open,
  roles,
  catalog,
  branches,
  institutionName = 'Current Institution',
  actorPermissions,
  isSuperAdmin,
  initialMode = 'scratch',
  initialSourceRoleId = null,
  onClose,
  onCompleted,
}) => {
  const [step, setStep] = useState<number>(1);

  // Step 1: Basic Details
  const [creationMode, setCreationMode] = useState<'scratch' | 'clone' | 'template'>(initialMode);
  const [sourceRoleId, setSourceRoleId] = useState<number | ''>(initialSourceRoleId ?? '');
  const [roleName, setRoleName] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [roleCategory, setRoleCategory] = useState('Custom');
  const [isActive, setIsActive] = useState(true);
  const [selectedBranchIds, setSelectedBranchIds] = useState<number[]>([]);

  // Step 2: Permissions
  const [selectedPerms, setSelectedPerms] = useState<Set<string>>(new Set());

  // Step 3: Data Scope (applied to assigned principals + assignment branch)
  const [assignmentBranchId, setAssignmentBranchId] = useState<number | ''>('');
  const [pendingScopes, setPendingScopes] = useState<PendingScopeDraft[]>([]);
  const [newScopeType, setNewScopeType] = useState('Branch');
  const [newScopeEffect, setNewScopeEffect] = useState<'Allow' | 'Restrict'>('Allow');
  const [newScopeBranchId, setNewScopeBranchId] = useState<string>('');
  const [newScopeAyId, setNewScopeAyId] = useState<string>('');
  const [newScopeClassId, setNewScopeClassId] = useState<string>('');
  const [newScopeSectionId, setNewScopeSectionId] = useState<string>('');
  const [newScopeSubjectId, setNewScopeSubjectId] = useState<string>('');
  const [newScopeEntityId, setNewScopeEntityId] = useState<string>('');

  // Step 4: Assign Users
  const [principals, setPrincipals] = useState<PrincipalSummaryDto[]>([]);
  const [loadingPrincipals, setLoadingPrincipals] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userTypeFilter, setUserTypeFilter] = useState('All');
  const [selectedPrincipalIds, setSelectedPrincipalIds] = useState<Set<string>>(new Set());
  const [previewPrincipalId, setPreviewPrincipalId] = useState<string | null>(null);
  const [previewReport, setPreviewReport] = useState<EffectiveAccessReportDto | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Step 5: Safe Creation & Partial Recovery
  const [submitting, setSubmitting] = useState(false);
  const [createdRole, setCreatedRole] = useState<RbacRoleDto | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [assignmentWarnings, setAssignmentWarnings] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setCreationMode(initialMode);
    setSourceRoleId(initialSourceRoleId ?? '');
    setRoleName('');
    setRoleCode('');
    setCodeTouched(false);
    setDescription('');
    setRoleCategory('Custom');
    setIsActive(true);
    setSelectedBranchIds([]);
    setSelectedPerms(new Set());
    setAssignmentBranchId('');
    setPendingScopes([]);
    setSelectedPrincipalIds(new Set());
    setCreatedRole(null);
    setSubmitError(null);
    setAssignmentWarnings([]);
    setPreviewPrincipalId(null);
    setPreviewReport(null);

    if (initialSourceRoleId) {
      const src = roles.find((r) => r.roleId === initialSourceRoleId);
      if (src) {
        setRoleName(`${src.roleName} Copy`);
        setRoleCode(`${src.roleCode}_copy`);
        setDescription(src.description || '');
        setSelectedPerms(new Set(src.permissionCodes));
      }
    }
  }, [open, initialMode, initialSourceRoleId, roles]);

  useEffect(() => {
    if (!open || step !== 4 || principals.length > 0) return;
    setLoadingPrincipals(true);
    fetchRbacPrincipalsApi()
      .then((res) => setPrincipals(res))
      .catch(() => {})
      .finally(() => setLoadingPrincipals(false));
  }, [open, step, principals.length]);

  const handleSourceRoleSelect = (ridStr: string) => {
    const rid = ridStr ? Number(ridStr) : '';
    setSourceRoleId(rid);
    if (!rid) return;
    const src = roles.find((r) => r.roleId === rid);
    if (src) {
      setSelectedPerms(new Set(src.permissionCodes));
      if (!roleName.trim()) {
        const nextName = creationMode === 'clone' ? `${src.roleName} Copy` : `${src.roleName} Custom`;
        setRoleName(nextName);
        if (!codeTouched) setRoleCode(slugifyCode(nextName));
      }
      if (!description.trim() && src.description) {
        setDescription(src.description);
      }
    }
  };

  // Validation
  const duplicateName = useMemo(
    () => roles.some((r) => r.roleName.trim().toLowerCase() === roleName.trim().toLowerCase()),
    [roles, roleName],
  );
  const effectiveCode = roleCode.trim() || slugifyCode(roleName);
  const duplicateCode = useMemo(
    () => Boolean(effectiveCode) && roles.some((r) => r.roleCode.trim().toLowerCase() === effectiveCode.toLowerCase()),
    [roles, effectiveCode],
  );

  // Dependency warnings: mutations without corresponding .view
  const missingViewDependencies = useMemo(() => {
    const missing = new Set<string>();
    const catalogSet = new Set(catalog.map((c) => c.permissionCode));
    for (const code of selectedPerms) {
      const parts = code.split('.');
      if (parts.length === 4 && parts[3] !== 'view') {
        const viewCode = `${parts[0]}.${parts[1]}.${parts[2]}.view`;
        if (catalogSet.has(viewCode) && !selectedPerms.has(viewCode)) {
          missing.add(viewCode);
        }
      }
    }
    return [...missing].sort();
  }, [selectedPerms, catalog]);

  // Sensitive & Delegation warnings
  const sensitiveSelected = useMemo(
    () => [...selectedPerms].filter((c) => isSensitivePermission(c)).sort(),
    [selectedPerms],
  );
  const nonDelegableSelected = useMemo(() => {
    if (isSuperAdmin) return [];
    return [...selectedPerms].filter((c) => !actorPermissions.has(c)).sort();
  }, [selectedPerms, actorPermissions, isSuperAdmin]);

  const moduleBreakdown = useMemo(() => {
    const mods = new Set<string>();
    const screens = new Set<string>();
    for (const node of catalog) {
      if (selectedPerms.has(node.permissionCode)) {
        mods.add(node.moduleCode);
        screens.add(`${node.moduleCode}.${node.submoduleCode}.${node.screenCode}`);
      }
    }
    return { moduleCount: mods.size, screenCount: screens.size, modules: [...mods].sort() };
  }, [catalog, selectedPerms]);

  const filteredPrincipals = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return principals.filter((p) => {
      if (userTypeFilter !== 'All' && p.primaryUserType !== userTypeFilter) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.principalId.toLowerCase().includes(q) ||
        p.primaryUserType.toLowerCase().includes(q)
      );
    });
  }, [principals, userSearch, userTypeFilter]);

  const accountTypes = useMemo(
    () => ['All', ...new Set(principals.map((p) => p.primaryUserType).filter(Boolean))].sort(),
    [principals],
  );

  const handleToggleManyPerms = (codes: string[], grant: boolean) => {
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      for (const c of codes) {
        if (grant) next.add(c);
        else next.delete(c);
      }
      return next;
    });
  };

  const applyPreset = (preset: 'readonly' | 'full' | 'clear') => {
    if (preset === 'clear') {
      setSelectedPerms(new Set());
      return;
    }
    const eligible = catalog.filter((c) => isSuperAdmin || actorPermissions.has(c.permissionCode));
    if (preset === 'readonly') {
      setSelectedPerms(new Set(eligible.filter((c) => c.actionCode === 'view').map((c) => c.permissionCode)));
    } else {
      setSelectedPerms(new Set(eligible.map((c) => c.permissionCode)));
    }
  };

  const handleAddPendingScope = () => {
    const draft: PendingScopeDraft = {
      scopeType: newScopeType,
      scopeEffect: newScopeEffect,
      branchId: newScopeBranchId ? Number(newScopeBranchId) : null,
      academicYearId: newScopeAyId ? Number(newScopeAyId) : null,
      classId: newScopeClassId ? Number(newScopeClassId) : null,
      sectionId: newScopeSectionId ? Number(newScopeSectionId) : null,
      subjectId: newScopeSubjectId ? Number(newScopeSubjectId) : null,
      entityId: newScopeEntityId ? Number(newScopeEntityId) : null,
    };
    setPendingScopes((prev) => [...prev, draft]);
    setNewScopeEntityId('');
  };

  const handlePreviewUser = async (principalId: string) => {
    setPreviewPrincipalId(principalId);
    setLoadingPreview(true);
    try {
      const rep = await fetchEffectiveAccessReportApi(
        principalId,
        assignmentBranchId ? Number(assignmentBranchId) : null,
      );
      setPreviewReport(rep);
    } catch {
      setPreviewReport(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const applyAssignmentsAndScopes = async (role: RbacRoleDto) => {
    const pIds = [...selectedPrincipalIds];
    const warnings: string[] = [];

    if (pIds.length > 0) {
      const bulkRes = await bulkAssignRbacRoleApi({
        principalIds: pIds,
        roleId: role.roleId,
        branchId: assignmentBranchId ? Number(assignmentBranchId) : null,
      });
      if (bulkRes.skippedCount > 0) {
        warnings.push(`${bulkRes.skippedCount} duplicate assignment(s) skipped.`);
      }
      for (const pid of pIds) {
        for (const sc of pendingScopes) {
          await addPrincipalDataScopeApi(pid, sc);
        }
      }
    }
    setAssignmentWarnings(warnings);
    await onCompleted(role);
  };

  const handleCreateAndAssign = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      let role = createdRole;
      if (!role) {
        const descWithMeta =
          roleCategory !== 'Custom'
            ? `[${roleCategory}] ${description.trim()}`.trim()
            : description.trim();
        role = await createRbacRoleApi({
          roleName: roleName.trim(),
          roleCode: effectiveCode,
          description: descWithMeta || undefined,
          isActive,
          permissionCodes: [...selectedPerms],
        });
        setCreatedRole(role);
      }

      await applyAssignmentsAndScopes(role);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to complete role creation or assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const canProceedStep1 =
    roleName.trim().length >= 2 &&
    !duplicateName &&
    !duplicateCode &&
    (creationMode === 'scratch' || Boolean(sourceRoleId));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Custom Role Creation Wizard</h2>
              <p className="text-xs text-slate-500">
                {institutionName} • Dynamic RBAC 5-Step Configuration
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            aria-label="Close wizard"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-5 gap-2 border-b border-slate-200 bg-white px-6 py-3">
          {STEPS.map((s) => {
            const active = s.id === step;
            const done = s.id < step || Boolean(createdRole && s.id === 5);
            return (
              <button
                key={s.id}
                type="button"
                disabled={Boolean(createdRole && s.id < 5)}
                onClick={() => {
                  if (s.id < step || (s.id > step && canProceedStep1)) setStep(s.id);
                }}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50 text-sky-900'
                    : done
                      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                      : 'border-slate-200 bg-slate-50/50 text-slate-500'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    active
                      ? 'bg-sky-600 text-white'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : s.id}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold">{s.title}</div>
                  <div className="truncate text-[10px] opacity-80">{s.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 1 && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Creation Mode
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { id: 'scratch', label: 'Create from Scratch', icon: Sparkles },
                      { id: 'clone', label: 'Clone Existing Role', icon: Copy },
                      { id: 'template', label: 'From Role Template', icon: Layers },
                    ].map((m) => {
                      const Icon = m.icon;
                      const sel = creationMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setCreationMode(m.id as 'scratch' | 'clone' | 'template')}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                            sel
                              ? 'border-sky-500 bg-sky-50 text-sky-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {creationMode !== 'scratch' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {creationMode === 'clone' ? 'Source Role to Clone *' : 'System Role Template *'}
                    </label>
                    <select
                      value={sourceRoleId}
                      onChange={(e) => handleSourceRoleSelect(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="">Select role...</option>
                      {roles
                        .filter((r) => (creationMode === 'template' ? r.isSystemTemplate : true))
                        .map((r) => (
                          <option key={r.roleId} value={r.roleId}>
                            {r.roleName} ({r.permissionCodes.length} permissions)
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Role Name *
                    </label>
                    <input
                      type="text"
                      value={roleName}
                      onChange={(e) => {
                        setRoleName(e.target.value);
                        if (!codeTouched) setRoleCode(slugifyCode(e.target.value));
                      }}
                      placeholder="e.g., Fee Collection Officer"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    {duplicateName && (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">
                        A role with this name already exists.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Unique Role Code *
                    </label>
                    <input
                      type="text"
                      value={roleCode}
                      onChange={(e) => {
                        setCodeTouched(true);
                        setRoleCode(slugifyCode(e.target.value));
                      }}
                      placeholder="fee_collection_officer"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                    {duplicateCode && (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">
                        This role code is already in use.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe responsibilities and intended scope..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Role Category
                    </label>
                    <select
                      value={roleCategory}
                      onChange={(e) => setRoleCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="Custom">Custom</option>
                      <option value="Academic">Academic</option>
                      <option value="Finance & Operations">Finance & Operations</option>
                      <option value="Administration">Administration</option>
                      <option value="Support & Logistics">Support & Logistics</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-sky-600"
                      />
                      Role Active Immediately
                    </label>
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Building2 className="h-4 w-4 text-sky-600" />
                  Institution & Branch Context
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                  <div className="text-[11px] text-slate-500">Institution</div>
                  <div className="font-semibold text-slate-900">{institutionName}</div>
                </div>
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-700">
                    Applicable Branches (Optional)
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5">
                    {branches.length === 0 ? (
                      <div className="text-[11px] text-slate-400">All Authorized Branches</div>
                    ) : (
                      branches.map((b) => (
                        <label key={b.branchId} className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={selectedBranchIds.includes(b.branchId)}
                            onChange={(e) => {
                              setSelectedBranchIds((prev) =>
                                e.target.checked
                                  ? [...prev, b.branchId]
                                  : prev.filter((id) => id !== b.branchId),
                              );
                            }}
                          />
                          <span>{b.branchName}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <span>Selected:</span>
                  <span className="rounded-full bg-sky-100 px-2.5 py-0.5 font-bold text-sky-800">
                    {selectedPerms.size} permissions
                  </span>
                  <span className="text-slate-400">•</span>
                  <span>{moduleBreakdown.moduleCount} modules</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('readonly')}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Read-Only Preset
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('full')}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Full Eligible Preset
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('clear')}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              {missingViewDependencies.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      {missingViewDependencies.length} action permission(s) selected without their screen{' '}
                      <code>.view</code> prerequisite.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleManyPerms(missingViewDependencies, true)}
                    className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    Add Missing .view Prerequisites
                  </button>
                </div>
              )}

              <PermissionMatrix
                catalog={catalog}
                originalPermissions={new Set()}
                draftPermissions={selectedPerms}
                canEdit
                isDelegationRestricted={!isSuperAdmin}
                delegablePermissions={actorPermissions}
                saving={false}
                onToggleCodes={handleToggleManyPerms}
                onResetDraft={() => applyPreset('clear')}
                onRequestSave={() => setStep(3)}
              />
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
                <strong>Schema Note:</strong> Data scopes in the current RBAC schema are stored at the{' '}
                <strong>principal level</strong> (<code>rbac_user_data_scopes</code>) and branch-scoped role
                assignments (<code>rbac_user_roles.BranchId</code>). Scopes configured here will be applied to the
                users assigned in Step 4.
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Role Assignment Branch Scope
                  </label>
                  <select
                    value={assignmentBranchId}
                    onChange={(e) => setAssignmentBranchId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="">All Authorized Branches (Global)</option>
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.branchName} (Branch #{b.branchId})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="text-xs font-bold text-slate-800">Add Principal Data Scope Rule</div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <select
                    value={newScopeType}
                    onChange={(e) => setNewScopeType(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    {SCOPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newScopeEffect}
                    onChange={(e) => setNewScopeEffect(e.target.value as 'Allow' | 'Restrict')}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <option value="Allow">Allow</option>
                    <option value="Restrict">Restrict</option>
                  </select>

                  {newScopeType === 'Branch' && (
                    <select
                      value={newScopeBranchId}
                      onChange={(e) => setNewScopeBranchId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">Select branch...</option>
                      {branches.map((b) => (
                        <option key={b.branchId} value={b.branchId}>
                          {b.branchName}
                        </option>
                      ))}
                    </select>
                  )}
                  {newScopeType === 'AcademicYear' && (
                    <input
                      type="number"
                      placeholder="Academic Year ID"
                      value={newScopeAyId}
                      onChange={(e) => setNewScopeAyId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  )}
                  {newScopeType === 'ClassSection' && (
                    <>
                      <input
                        type="number"
                        placeholder="Class ID"
                        value={newScopeClassId}
                        onChange={(e) => setNewScopeClassId(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="number"
                        placeholder="Section ID (optional)"
                        value={newScopeSectionId}
                        onChange={(e) => setNewScopeSectionId(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                    </>
                  )}
                  {newScopeType === 'Subject' && (
                    <input
                      type="number"
                      placeholder="Subject ID"
                      value={newScopeSubjectId}
                      onChange={(e) => setNewScopeSubjectId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  )}
                  {['Department', 'HostelBlock', 'TransportRoute'].includes(newScopeType) && (
                    <input
                      type="number"
                      placeholder={`${newScopeType} ID`}
                      value={newScopeEntityId}
                      onChange={(e) => setNewScopeEntityId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  )}

                  <button
                    type="button"
                    onClick={handleAddPendingScope}
                    className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                  >
                    + Add Scope
                  </button>
                </div>

                {pendingScopes.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    {pendingScopes.map((sc, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                      >
                        <span>
                          <strong>{sc.scopeEffect}</strong> • {sc.scopeType}{' '}
                          {sc.branchId ? `Branch#${sc.branchId}` : ''}
                          {sc.academicYearId ? `AY#${sc.academicYearId}` : ''}
                          {sc.classId ? `Class#${sc.classId}` : ''}
                          {sc.sectionId ? `/Sec#${sc.sectionId}` : ''}
                          {sc.subjectId ? `Sub#${sc.subjectId}` : ''}
                          {sc.entityId ? `Entity#${sc.entityId}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPendingScopes((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search principals by name or ID..."
                      className="w-full rounded-xl border border-slate-200 py-2 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <select
                    value={userTypeFilter}
                    onChange={(e) => setUserTypeFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    {accountTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
                  {loadingPrincipals ? (
                    <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading principals...
                    </div>
                  ) : filteredPrincipals.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">No principals match filters.</div>
                  ) : (
                    filteredPrincipals.map((p) => {
                      const checked = selectedPrincipalIds.has(p.principalId);
                      return (
                        <div
                          key={p.principalId}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50"
                        >
                          <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedPrincipalIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(p.principalId);
                                  else next.delete(p.principalId);
                                  return next;
                                });
                              }}
                              className="mt-0.5"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900">
                                {p.displayName}{' '}
                                <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                  {p.primaryUserType}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                Roles: {p.roles.map((r) => r.roleName).join(', ') || 'None'} • Overrides:{' '}
                                {p.overrides.length}
                              </div>
                            </div>
                          </label>
                          <button
                            type="button"
                            onClick={() => handlePreviewUser(p.principalId)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50"
                          >
                            Preview Access
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Users className="h-4 w-4 text-sky-600" />
                  Effective Access Preview
                </div>
                {loadingPreview ? (
                  <div className="py-6 text-center text-xs text-slate-500">Loading preview...</div>
                ) : previewReport ? (
                  <div className="space-y-2 text-xs">
                    <div className="font-semibold text-slate-900">{previewReport.displayName}</div>
                    <div className="text-[11px] text-slate-600">
                      Current allowed permissions:{' '}
                      <strong>{previewReport.permissions.filter((x) => x.allowed).length}</strong>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      After assignment (+{selectedPerms.size} role permissions):{' '}
                      <strong className="text-sky-700">
                        {
                          new Set([
                            ...previewReport.permissions.filter((x) => x.allowed).map((x) => x.permissionCode),
                            ...selectedPerms,
                          ]).size
                        }
                      </strong>
                    </div>
                    {previewReport.conflictingPermissions.length > 0 && (
                      <div className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800">
                        {previewReport.conflictingPermissions.length} existing Deny conflict(s) will continue to
                        take precedence.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">
                    Select "Preview Access" on a user to inspect effective permissions before assigning.
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Role Name & Code</div>
                  <div className="text-xs font-bold text-slate-900">{roleName}</div>
                  <div className="font-mono text-[11px] text-slate-500">{effectiveCode}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Selected Permissions</div>
                  <div className="text-lg font-bold text-sky-700">{selectedPerms.size}</div>
                  <div className="text-[11px] text-slate-500">
                    {moduleBreakdown.moduleCount} modules • {moduleBreakdown.screenCount} screens
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">User Assignments</div>
                  <div className="text-lg font-bold text-slate-900">{selectedPrincipalIds.size}</div>
                  <div className="text-[11px] text-slate-500">
                    {assignmentBranchId ? `Branch #${assignmentBranchId}` : 'All Authorized Branches'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Principal Scopes</div>
                  <div className="text-lg font-bold text-slate-900">{pendingScopes.length}</div>
                  <div className="text-[11px] text-slate-500">{isActive ? 'Active' : 'Inactive'}</div>
                </div>
              </div>

              {sensitiveSelected.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                    Sensitive Permissions Included ({sensitiveSelected.length})
                  </div>
                  <div className="mt-1 font-mono text-[11px]">
                    {sensitiveSelected.slice(0, 8).join(', ')}
                    {sensitiveSelected.length > 8 ? ` (+${sensitiveSelected.length - 8} more)` : ''}
                  </div>
                </div>
              )}

              {nonDelegableSelected.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                  <strong>Delegation Warning:</strong> {nonDelegableSelected.length} selected permission(s) exceed
                  your delegated authority and will be rejected by the backend unless removed.
                </div>
              )}

              {createdRole && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    Role <strong>{createdRole.roleName}</strong> (#{createdRole.roleId}) was created safely.
                    {submitError
                      ? ' Use "Retry User Assignments & Scopes" below without recreating the role.'
                      : ''}
                  </span>
                </div>
              )}

              {assignmentWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  {assignmentWarnings.join(' ')}
                </div>
              )}

              {submitError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {submitError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            disabled={step === 1 || Boolean(createdRole)}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            {step < 5 ? (
              <button
                type="button"
                disabled={step === 1 && !canProceedStep1}
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
              >
                Next <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleCreateAndAssign}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Processing...
                  </>
                ) : createdRole ? (
                  <>
                    <RefreshCw className="h-4 w-4" /> Retry User Assignments & Scopes
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" /> Create Role & Apply
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
