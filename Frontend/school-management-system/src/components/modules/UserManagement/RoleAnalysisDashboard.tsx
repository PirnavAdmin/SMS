import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  GitCompare,
  Layers,
  Play,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  AccessSimulatorResponseDto,
  EffectiveAccessReportDto,
  PermissionCatalogNode,
  PrincipalSummaryDto,
  RbacAuditLogDto,
  RbacRoleDto,
  RoleComparisonDto,
} from '../../../api/rbac';
import { isSensitivePermission } from './rbacHelpers';

interface BranchOpt {
  branchId: number;
  branchName: string;
}

interface RoleAnalysisDashboardProps {
  roles: RbacRoleDto[];
  catalog: PermissionCatalogNode[];
  principals: PrincipalSummaryDto[];
  branches: BranchOpt[];
  tenantAuditLogs: RbacAuditLogDto[];
  compareRoleA: number;
  compareRoleB: number;
  setCompareRoleA: (id: number) => void;
  setCompareRoleB: (id: number) => void;
  compareResult: RoleComparisonDto | null;
  onRunComparison: () => void;
  analysisPrincipalId: string;
  setAnalysisPrincipalId: (id: string) => void;
  analysisBranchId: string;
  setAnalysisBranchId: (id: string) => void;
  simPermission: string;
  setSimPermission: (code: string) => void;
  simResult: AccessSimulatorResponseDto | null;
  effectiveReport: EffectiveAccessReportDto | null;
  onRunSimulation: (extra?: {
    academicYearId?: number | null;
    resourceType?: string | null;
    resourceId?: number | null;
    classId?: number | null;
    sectionId?: number | null;
  }) => void;
  onRunEffectiveReport: () => void;
}

export const RoleAnalysisDashboard: React.FC<RoleAnalysisDashboardProps> = ({
  roles,
  catalog,
  principals,
  branches,
  tenantAuditLogs,
  compareRoleA,
  compareRoleB,
  setCompareRoleA,
  setCompareRoleB,
  compareResult,
  onRunComparison,
  analysisPrincipalId,
  setAnalysisPrincipalId,
  analysisBranchId,
  setAnalysisBranchId,
  simPermission,
  setSimPermission,
  simResult,
  effectiveReport,
  onRunSimulation,
  onRunEffectiveReport,
}) => {
  const [simTargetMode, setSimTargetMode] = useState<'user' | 'role'>('user');
  const [simRoleId, setSimRoleId] = useState<number>(roles[0]?.roleId ?? 0);
  const [simModuleFilter, setSimModuleFilter] = useState<string>('ALL');
  const [simAyId, setSimAyId] = useState<string>('');
  const [simResourceType, setSimResourceType] = useState<string>('');
  const [simResourceId, setSimResourceId] = useState<string>('');
  const [simClassId, setSimClassId] = useState<string>('');
  const [simSectionId, setSimSectionId] = useState<string>('');
  const [explorerSearch, setExplorerSearch] = useState('');
  const [explorerFilter, setExplorerFilter] = useState<'all' | 'allowed' | 'denied' | 'conflicts'>('all');

  // 1. Role Analysis Dashboard Metrics (100% real data)
  const dashboardStats = useMemo(() => {
    const grantedSet = new Set<string>();
    const activeRoles = roles.filter((r) => r.isActive);
    const inactiveRolesWithUsers = roles.filter((r) => !r.isActive && r.assignedUserCount > 0);
    for (const r of activeRoles) {
      for (const p of r.permissionCodes) grantedSet.add(p);
    }
    const accessibleModules = new Set<string>();
    const accessibleScreens = new Set<string>();
    for (const node of catalog) {
      if (grantedSet.has(node.permissionCode)) {
        accessibleModules.add(node.moduleCode);
        accessibleScreens.add(`${node.moduleCode}.${node.submoduleCode}.${node.screenCode}`);
      }
    }
    const activeAssignments = principals.reduce((acc, p) => acc + p.roles.length, 0);
    const branchScopedAssignments = principals.reduce(
      (acc, p) => acc + p.roles.filter((r) => r.branchId != null).length,
      0,
    );
    const sensitiveGranted = [...grantedSet].filter((c) => isSensitivePermission(c)).length;
    const recentPermChanges = tenantAuditLogs.filter((l) =>
      /Role|Permission|Override|Scope/i.test(l.actionType),
    ).length;

    return {
      totalCatalog: catalog.length,
      grantedCount: grantedSet.size,
      unassignedCount: Math.max(0, catalog.length - grantedSet.size),
      moduleCount: accessibleModules.size,
      screenCount: accessibleScreens.size,
      assignedUsers: principals.filter((p) => p.roles.length > 0).length,
      activeAssignments,
      inactiveRolesWithUsers,
      branchCoverage: `${branches.length} branches (${branchScopedAssignments} branch-scoped)`,
      sensitiveGranted,
      recentPermChanges,
    };
  }, [roles, catalog, principals, branches, tenantAuditLogs]);

  // 2. Role Comparison Derived Metrics
  const comparisonDetails = useMemo(() => {
    if (!compareResult) return null;
    const union =
      compareResult.commonPermissions.length +
      compareResult.onlyInRoleA.length +
      compareResult.onlyInRoleB.length;
    const overlapPct = union > 0 ? Math.round((compareResult.commonPermissions.length / union) * 100) : 0;

    const modDiff = new Map<string, { common: number; onlyA: number; onlyB: number }>();
    const addMod = (code: string, key: 'common' | 'onlyA' | 'onlyB') => {
      const mod = code.split('.')[0] || 'other';
      if (!modDiff.has(mod)) modDiff.set(mod, { common: 0, onlyA: 0, onlyB: 0 });
      modDiff.get(mod)![key]++;
    };
    compareResult.commonPermissions.forEach((c) => addMod(c, 'common'));
    compareResult.onlyInRoleA.forEach((c) => addMod(c, 'onlyA'));
    compareResult.onlyInRoleB.forEach((c) => addMod(c, 'onlyB'));

    const actDiff = new Map<string, { onlyA: number; onlyB: number }>();
    const addAct = (code: string, key: 'onlyA' | 'onlyB') => {
      const act = code.split('.')[3] || 'other';
      if (!actDiff.has(act)) actDiff.set(act, { onlyA: 0, onlyB: 0 });
      actDiff.get(act)![key]++;
    };
    compareResult.onlyInRoleA.forEach((c) => addAct(c, 'onlyA'));
    compareResult.onlyInRoleB.forEach((c) => addAct(c, 'onlyB'));

    return {
      overlapPct,
      modules: [...modDiff.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      actions: [...actDiff.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [compareResult]);

  // 5. Deterministic Rule-Based Security Findings
  const securityFindings = useMemo(() => {
    const findings: Array<{ severity: 'high' | 'medium' | 'info'; title: string; detail: string }> = [];

    for (const r of dashboardStats.inactiveRolesWithUsers) {
      findings.push({
        severity: 'high',
        title: `Inactive Role With Active Assignments: ${r.roleName}`,
        detail: `${r.assignedUserCount} principal(s) remain assigned to inactive role "${r.roleName}".`,
      });
    }

    const excessiveRoles = roles.filter(
      (r) =>
        !r.isSystemTemplate &&
        r.permissionCodes.length > Math.max(20, Math.floor(catalog.length * 0.5)),
    );
    for (const r of excessiveRoles) {
      findings.push({
        severity: 'medium',
        title: `Excessive Permissions on Custom Role: ${r.roleName}`,
        detail: `Holds ${r.permissionCodes.length}/${catalog.length} permissions (>50% of catalog).`,
      });
    }

    const multiRoleUsers = principals.filter((p) => p.roles.length >= 2);
    if (multiRoleUsers.length > 0) {
      findings.push({
        severity: 'info',
        title: `Multi-Role Principals Detected (${multiRoleUsers.length})`,
        detail: `${multiRoleUsers.slice(0, 4).map((u) => u.displayName).join(', ')}${
          multiRoleUsers.length > 4 ? ` (+${multiRoleUsers.length - 4} more)` : ''
        } combine permissions from multiple roles via 6-tier precedence (no schema role inheritance).`,
      });
    }

    const overrideConflicts = principals.filter(
      (p) => p.overrides.some((o) => o.effect === 'Deny') && p.roles.length > 0,
    );
    if (overrideConflicts.length > 0) {
      findings.push({
        severity: 'info',
        title: `Explicit Deny Overrides Active (${overrideConflicts.length} principals)`,
        detail: 'Explicit Deny overrides always win over role grants per six-tier precedence.',
      });
    }

    if (effectiveReport?.redundantRoleAssignments.length) {
      findings.push({
        severity: 'medium',
        title: `Redundant Role Assignments for ${effectiveReport.displayName}`,
        detail: effectiveReport.redundantRoleAssignments.map((x) => `${x.roleName}: ${x.reason}`).join('; '),
      });
    }

    return findings;
  }, [dashboardStats, roles, catalog.length, principals, effectiveReport]);

  const simModules = useMemo(
    () => ['ALL', ...new Set(catalog.map((c) => c.moduleCode))].sort(),
    [catalog],
  );
  const filteredSimCatalog = useMemo(
    () => (simModuleFilter === 'ALL' ? catalog : catalog.filter((c) => c.moduleCode === simModuleFilter)),
    [catalog, simModuleFilter],
  );

  const selectedSimRole = useMemo(
    () => roles.find((r) => r.roleId === simRoleId) ?? null,
    [roles, simRoleId],
  );

  const roleSimAllowed = useMemo(() => {
    if (simTargetMode !== 'role' || !selectedSimRole) return null;
    return selectedSimRole.isActive && selectedSimRole.permissionCodes.includes(simPermission);
  }, [simTargetMode, selectedSimRole, simPermission]);

  const filteredEffectivePerms = useMemo(() => {
    if (!effectiveReport) return [];
    const q = explorerSearch.trim().toLowerCase();
    return effectiveReport.permissions.filter((p) => {
      if (explorerFilter === 'allowed' && !p.allowed) return false;
      if (explorerFilter === 'denied' && p.allowed) return false;
      if (explorerFilter === 'conflicts' && !p.hasConflict) return false;
      if (!q) return true;
      return (
        p.permissionCode.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q) ||
        p.source.toLowerCase().includes(q)
      );
    });
  }, [effectiveReport, explorerSearch, explorerFilter]);

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-auto pb-4">
      {/* 1. Role Analysis Dashboard KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Catalog Permissions', value: dashboardStats.totalCatalog, sub: `${dashboardStats.unassignedCount} unassigned` },
          { label: 'Granted (Active Roles)', value: dashboardStats.grantedCount, sub: `${dashboardStats.sensitiveGranted} sensitive` },
          { label: 'Modules / Screens', value: `${dashboardStats.moduleCount} / ${dashboardStats.screenCount}`, sub: 'Accessible coverage' },
          { label: 'Assigned Users', value: dashboardStats.assignedUsers, sub: `${dashboardStats.activeAssignments} role links` },
          { label: 'Branch Coverage', value: branches.length, sub: dashboardStats.branchCoverage },
          { label: 'Recent RBAC Changes', value: dashboardStats.recentPermChanges, sub: 'In loaded audit log' },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">{k.label}</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{k.value}</div>
            <div className="mt-0.5 truncate text-[10px] text-slate-500">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* 2 & 3. Role Comparison + Effective Explorer & Simulator */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Role Comparison */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <GitCompare className="h-4 w-4 text-sky-600" />
            Role Comparison
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs">
            <select
              value={compareRoleA}
              onChange={(e) => setCompareRoleA(Number(e.target.value))}
              className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              {roles.map((r) => (
                <option key={r.roleId} value={r.roleId}>
                  {r.roleName}
                </option>
              ))}
            </select>
            <span className="text-slate-400">vs</span>
            <select
              value={compareRoleB}
              onChange={(e) => setCompareRoleB(Number(e.target.value))}
              className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              {roles.map((r) => (
                <option key={r.roleId} value={r.roleId}>
                  {r.roleName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onRunComparison}
              className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-700"
            >
              Compare
            </button>
          </div>

          {compareResult && comparisonDetails && (
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-4 gap-2">
                <div className="rounded-xl bg-emerald-50 p-2.5">
                  <div className="text-[11px] text-emerald-700">Overlap</div>
                  <div className="text-lg font-bold text-emerald-900">{comparisonDetails.overlapPct}%</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Common</div>
                  <div className="text-lg font-bold text-slate-900">{compareResult.commonPermissions.length}</div>
                </div>
                <div className="rounded-xl bg-sky-50 p-2.5">
                  <div className="truncate text-[11px] text-sky-700">Only {compareResult.roleA.roleName}</div>
                  <div className="text-lg font-bold text-sky-900">{compareResult.onlyInRoleA.length}</div>
                </div>
                <div className="rounded-xl bg-indigo-50 p-2.5">
                  <div className="truncate text-[11px] text-indigo-700">Only {compareResult.roleB.roleName}</div>
                  <div className="text-lg font-bold text-indigo-900">{compareResult.onlyInRoleB.length}</div>
                </div>
              </div>

              <div className="text-[11px] text-slate-600">
                Assignments: <strong>{compareResult.roleA.roleName}</strong> ({compareResult.roleA.assignedUserCount} users,{' '}
                {compareResult.roleA.isActive ? 'Active' : 'Inactive'}) vs{' '}
                <strong>{compareResult.roleB.roleName}</strong> ({compareResult.roleB.assignedUserCount} users,{' '}
                {compareResult.roleB.isActive ? 'Active' : 'Inactive'})
              </div>

              <div className="max-h-48 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-1.5">Module</th>
                      <th className="px-3 py-1.5">Common</th>
                      <th className="px-3 py-1.5">Only A</th>
                      <th className="px-3 py-1.5">Only B</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {comparisonDetails.modules.map(([mod, c]) => (
                      <tr key={mod}>
                        <td className="px-3 py-1 font-semibold">{mod}</td>
                        <td className="px-3 py-1">{c.common}</td>
                        <td className="px-3 py-1 text-sky-700">{c.onlyA}</td>
                        <td className="px-3 py-1 text-indigo-700">{c.onlyB}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Permission Simulator */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Play className="h-4 w-4 text-sky-600" />
              Permission Simulator (Read-Only)
            </div>
            <div className="flex rounded-lg border border-slate-200 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSimTargetMode('user')}
                className={`rounded-md px-2 py-0.5 font-semibold ${
                  simTargetMode === 'user' ? 'bg-sky-600 text-white' : 'text-slate-600'
                }`}
              >
                By User
              </button>
              <button
                type="button"
                onClick={() => setSimTargetMode('role')}
                className={`rounded-md px-2 py-0.5 font-semibold ${
                  simTargetMode === 'role' ? 'bg-sky-600 text-white' : 'text-slate-600'
                }`}
              >
                By Role
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            {simTargetMode === 'user' ? (
              <select
                value={analysisPrincipalId}
                onChange={(e) => setAnalysisPrincipalId(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                {principals.map((p) => (
                  <option key={p.principalId} value={p.principalId}>
                    {p.displayName} ({p.primaryUserType})
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={simRoleId}
                onChange={(e) => setSimRoleId(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                {roles.map((r) => (
                  <option key={r.roleId} value={r.roleId}>
                    {r.roleName} ({r.isActive ? 'Active' : 'Inactive'})
                  </option>
                ))}
              </select>
            )}

            <select
              value={analysisBranchId}
              onChange={(e) => setAnalysisBranchId(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              <option value="">Global (All Branches)</option>
              {branches.map((b) => (
                <option key={b.branchId} value={String(b.branchId)}>
                  {b.branchName}
                </option>
              ))}
            </select>

            <select
              value={simModuleFilter}
              onChange={(e) => setSimModuleFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              {simModules.map((m) => (
                <option key={m} value={m}>
                  Module: {m}
                </option>
              ))}
            </select>

            <input
              type="number"
              placeholder="Academic Year ID (optional)"
              value={simAyId}
              onChange={(e) => setSimAyId(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5"
            />

            <select
              value={simPermission}
              onChange={(e) => setSimPermission(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 sm:col-span-2"
            >
              {filteredSimCatalog.map((c) => (
                <option key={c.permissionCode} value={c.permissionCode}>
                  {c.permissionCode} — {c.displayName}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Resource Type (optional, e.g. Student)"
              value={simResourceType}
              onChange={(e) => setSimResourceType(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Resource ID"
                value={simResourceId}
                onChange={(e) => setSimResourceId(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
              <input
                type="number"
                placeholder="Class ID"
                value={simClassId}
                onChange={(e) => setSimClassId(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="mt-2.5 flex gap-2 text-xs">
            {simTargetMode === 'user' && (
              <button
                type="button"
                onClick={() =>
                  onRunSimulation({
                    academicYearId: simAyId ? Number(simAyId) : null,
                    resourceType: simResourceType.trim() || null,
                    resourceId: simResourceId ? Number(simResourceId) : null,
                    classId: simClassId ? Number(simClassId) : null,
                    sectionId: simSectionId ? Number(simSectionId) : null,
                  })
                }
                className="rounded-lg bg-sky-600 px-3.5 py-1.5 font-semibold text-white hover:bg-sky-700"
              >
                Simulate Access
              </button>
            )}
            <button
              type="button"
              onClick={onRunEffectiveReport}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              Inspect Effective Access
            </button>
          </div>

          {simTargetMode === 'role' && selectedSimRole && (
            <div
              className={`mt-3 rounded-xl border p-3 text-xs ${
                roleSimAllowed
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="font-bold">
                {roleSimAllowed ? 'GRANTED IN ROLE' : 'NOT GRANTED IN ROLE'} · {selectedSimRole.roleName}
              </div>
              <p className="mt-1">
                {!selectedSimRole.isActive
                  ? 'Role is currently Inactive.'
                  : roleSimAllowed
                    ? `Permission "${simPermission}" is included in "${selectedSimRole.roleName}".`
                    : `Permission "${simPermission}" is not assigned to "${selectedSimRole.roleName}".`}
              </p>
            </div>
          )}

          {simTargetMode === 'user' && simResult && (
            <div
              className={`mt-3 rounded-xl border p-3 text-xs ${
                simResult.allowed
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                {simResult.allowed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                )}
                {simResult.allowed ? 'ALLOWED' : 'DENIED'} · Source: {simResult.permissionSource}
              </div>
              <p className="mt-1">{simResult.resolutionReason}</p>
              <p className="mt-1 text-[11px] opacity-80">
                Roles: {simResult.applicableRoles.join(', ') || 'None'} · Scope: {simResult.scopeValidationResult}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 3. Effective Permission Explorer */}
      {effectiveReport && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Shield className="h-4 w-4 text-sky-600" />
              Effective Permission Explorer — {effectiveReport.displayName} ({effectiveReport.primaryUserType})
            </div>
            <div className="text-xs text-slate-600">
              Roles: <strong>{effectiveReport.assignedRoles.map((r) => r.roleName).join(', ') || 'None'}</strong> ·
              PermVersion: {effectiveReport.permissionVersion}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              placeholder="Filter effective permissions..."
              value={explorerSearch}
              onChange={(e) => setExplorerSearch(e.target.value)}
              className="w-64 rounded-lg border border-slate-200 px-3 py-1.5"
            />
            {(['all', 'allowed', 'denied', 'conflicts'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setExplorerFilter(f)}
                className={`rounded-lg px-2.5 py-1 font-semibold capitalize ${
                  explorerFilter === f ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="mt-3 max-h-60 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-[11px] uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Permission</th>
                  <th className="px-3 py-2">Decision</th>
                  <th className="px-3 py-2">Source (6-Tier Precedence)</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEffectivePerms.slice(0, 100).map((p) => (
                  <tr key={p.permissionCode}>
                    <td className="px-3 py-1.5 font-mono text-[11px]">{p.permissionCode}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          p.allowed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {p.allowed ? 'ALLOWED' : 'DENIED'}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-slate-700">{p.source}</td>
                    <td className="px-3 py-1.5 text-slate-500">{p.sourceDetails.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5 & 7. Rule-Based Security Analysis + Multi-Role Relationships (No Schema Inheritance) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Deterministic Security Analysis
          </div>
          <div className="mt-3 space-y-2 text-xs">
            {securityFindings.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">
                No security anomalies detected in active roles and assignments.
              </div>
            ) : (
              securityFindings.map((f, i) => (
                <div
                  key={i}
                  className={`rounded-xl border p-3 ${
                    f.severity === 'high'
                      ? 'border-rose-200 bg-rose-50 text-rose-900'
                      : f.severity === 'medium'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  <div className="font-bold">{f.title}</div>
                  <div className="mt-0.5 text-[11px] opacity-90">{f.detail}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Layers className="h-4 w-4 text-sky-600" />
            Multi-Role Relationships (No Role Inheritance)
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Role inheritance (<code>ParentRoleId</code>) is not implemented in the RBAC schema. Principals with
            multiple assigned roles combine permissions additively with Explicit Deny winning over all grants.
          </p>
          <div className="mt-3 max-h-48 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200 text-xs">
            {principals
              .filter((p) => p.roles.length >= 2)
              .map((p) => (
                <div key={p.principalId} className="px-3 py-2">
                  <div className="font-semibold text-slate-900">
                    {p.displayName} ({p.primaryUserType})
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    Combined Roles: {p.roles.map((r) => r.roleName).join(' + ')}
                  </div>
                </div>
              ))}
            {principals.filter((p) => p.roles.length >= 2).length === 0 && (
              <div className="p-4 text-center text-slate-400">No multi-role principals currently assigned.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
