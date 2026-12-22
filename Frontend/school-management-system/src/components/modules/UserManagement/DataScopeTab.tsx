import React, { useEffect, useState } from 'react';
import { Building2, Info, Layers, Shield, UserCheck } from 'lucide-react';
import {
  EffectiveAccessReportDto,
  fetchEffectiveAccessReportApi,
  PrincipalSummaryDto,
  RbacRoleDto,
  RoleAssignedUserDto,
} from '../../../api/rbac';

interface DataScopeTabProps {
  role: RbacRoleDto;
  roleUsers: RoleAssignedUserDto[];
  allPrincipals: PrincipalSummaryDto[];
}

export const DataScopeTab: React.FC<DataScopeTabProps> = ({ role, roleUsers, allPrincipals }) => {
  const [selectedPrincipalId, setSelectedPrincipalId] = useState<string>('');
  const [report, setReport] = useState<EffectiveAccessReportDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (roleUsers.length > 0) {
      setSelectedPrincipalId(roleUsers[0].principalId);
    } else if (allPrincipals.length > 0) {
      setSelectedPrincipalId(allPrincipals[0].principalId);
    } else {
      setSelectedPrincipalId('');
    }
  }, [role.roleId, roleUsers.length, allPrincipals.length]);

  useEffect(() => {
    if (!selectedPrincipalId) {
      setReport(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchEffectiveAccessReportApi(selectedPrincipalId)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Unable to load principal data scopes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPrincipalId]);

  const branchSummary = Array.from(
    new Set(roleUsers.map((u) => u.branchName || (u.branchId ? `Branch #${u.branchId}` : 'All Authorized Branches'))),
  );

  const scope = report?.dataScope;

  return (
    <div className="h-full space-y-4 overflow-y-auto p-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <div>
          <strong>Role Assignment Branch Scope vs. Principal Data Scopes:</strong> The current RBAC schema
          enforces data scopes at the principal (user) level, while role assignments can be scoped per branch.
          Advanced scope editing will be added in Phase 3.
        </div>
      </div>

      {/* Role Assignment Branch Scope */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
          <Building2 className="h-4 w-4 text-sky-600" />
          Role Assignment Branch Scope ({role.roleName})
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {branchSummary.length === 0 ? (
            <span className="text-xs text-slate-400">No users currently assigned to this role.</span>
          ) : (
            branchSummary.map((b) => (
              <span
                key={b}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {b}
              </span>
            ))
          )}
        </div>
      </div>

      {/* Principal-Level Effective Data Scope Inspector */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <Layers className="h-4 w-4 text-sky-600" />
            Principal-Level Effective Data Scope
          </div>
          <select
            value={selectedPrincipalId}
            onChange={(e) => setSelectedPrincipalId(e.target.value)}
            aria-label="Select principal to inspect data scopes"
            className="min-w-[220px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            {roleUsers.length > 0 && (
              <optgroup label="Assigned to this role">
                {roleUsers.map((u) => (
                  <option key={`ru-${u.userRoleId}`} value={u.principalId}>
                    {u.displayName} ({u.primaryUserType})
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="All Tenant Principals">
              {allPrincipals.map((p) => (
                <option key={p.principalId} value={p.principalId}>
                  {p.displayName} ({p.primaryUserType})
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        {loading && <div className="py-6 text-center text-xs text-slate-400">Loading data scopes...</div>}
        {error && <div className="mt-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

        {!loading && !error && scope && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-700">Branches</div>
              <div className="mt-1 text-slate-600">
                {scope.allBranches
                  ? 'All Branches Allowed'
                  : scope.allowedBranchIds.length > 0
                    ? `Allowed IDs: ${scope.allowedBranchIds.join(', ')}`
                    : 'Fail-closed (No branches allowed)'}
              </div>
              {scope.restrictedBranchIds.length > 0 && (
                <div className="mt-1 text-rose-700">
                  Restricted IDs: {scope.restrictedBranchIds.join(', ')}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-700">Academic Years</div>
              <div className="mt-1 text-slate-600">
                {scope.allowedAcademicYearIds.length > 0
                  ? `Year IDs: ${scope.allowedAcademicYearIds.join(', ')}`
                  : 'All Active Years'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-700">Classes & Sections</div>
              <div className="mt-1 text-slate-600">
                {scope.allClasses
                  ? 'All Classes Allowed'
                  : scope.classSections.length > 0
                    ? scope.classSections
                        .map((c) => `Class #${c.classId}${c.sectionId ? `/Sec #${c.sectionId}` : ''}`)
                        .join(', ')
                    : 'None / Operational Links Only'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-700">Subjects</div>
              <div className="mt-1 text-slate-600">
                {scope.allSubjects
                  ? 'All Subjects Allowed'
                  : scope.subjectIds.length > 0
                    ? `Subject IDs: ${scope.subjectIds.join(', ')}`
                    : 'None / Operational Links Only'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-700">Hostel & Transport</div>
              <div className="mt-1 space-y-0.5 text-slate-600">
                <div>
                  Hostel Blocks: {scope.hostelBlockIds.length > 0 ? scope.hostelBlockIds.join(', ') : 'None'}
                </div>
                <div>
                  Transport Routes:{' '}
                  {scope.transportRouteIds.length > 0 ? scope.transportRouteIds.join(', ') : 'None'}
                </div>
                <div>
                  Transport Vehicles:{' '}
                  {scope.transportVehicleIds.length > 0 ? scope.transportVehicleIds.join(', ') : 'None'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <UserCheck className="h-3.5 w-3.5 text-sky-600" />
                SelfOnly & ChildrenOnly
              </div>
              <div className="mt-1 space-y-0.5 text-slate-600">
                <div>SelfOnly: {scope.selfOnly ? 'Yes' : 'No'}</div>
                <div>ChildrenOnly: {scope.childrenOnly ? 'Yes' : 'No'}</div>
                {scope.linkedStudentIds.length > 0 && (
                  <div>Linked Student IDs: {scope.linkedStudentIds.join(', ')}</div>
                )}
                {scope.linkedStaffId && <div>Linked Staff ID: {scope.linkedStaffId}</div>}
              </div>
            </div>
          </div>
        )}

        {!loading && !error && !scope && (
          <div className="flex items-center justify-center py-8 text-xs text-slate-400">
            <Shield className="mr-1.5 h-4 w-4" />
            Select a principal to inspect their effective data scope.
          </div>
        )}
      </div>
    </div>
  );
};
