import React from 'react';
import {
  AlertCircle,
  Copy,
  Eye,
  GitCompare,
  History,
  Lock,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { RbacRoleDto, RoleSummaryAnalysisDto } from '../../../api/rbac';
import { PermissionCoverageChart } from './PermissionCoverageChart';
import { formatCodeLabel } from './rbacHelpers';

interface RoleSummaryPanelProps {
  role: RbacRoleDto | null;
  summary: RoleSummaryAnalysisDto | null;
  loading: boolean;
  totalCatalogCount: number;
  unsavedAdded: number;
  unsavedRemoved: number;
  isDelegationRestricted: boolean;
  canClone: boolean;
  onCloneRole: () => void;
  onCompareRoles: () => void;
  onViewEffectiveAccess: () => void;
  onViewAuditHistory: () => void;
  onPreviewChanges: () => void;
}

export const RoleSummaryPanel: React.FC<RoleSummaryPanelProps> = ({
  role,
  summary,
  loading,
  totalCatalogCount,
  unsavedAdded,
  unsavedRemoved,
  isDelegationRestricted,
  canClone,
  onCloneRole,
  onCompareRoles,
  onViewEffectiveAccess,
  onViewAuditHistory,
  onPreviewChanges,
}) => {
  if (!role) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
        Select a role to view summary and analysis.
      </div>
    );
  }

  const grantedCount = summary?.grantedPermissionCount ?? role.permissionCodes.length;
  const hasUnsaved = unsavedAdded > 0 || unsavedRemoved > 0;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
      {/* Role Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Role Summary</h3>
          {loading && <span className="text-[11px] text-sky-600">Refreshing...</span>}
        </div>
        <div className="mt-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Role Name</span>
            <span className="font-semibold text-slate-900">{summary?.roleName ?? role.roleName}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Type</span>
            <span className="font-medium text-slate-800">
              {role.isSystemTemplate ? 'System Template' : 'Custom Role'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Status</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                role.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {role.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Assigned Users</span>
            <span className="font-semibold text-slate-900">
              {summary?.assignedUserCount ?? role.assignedUserCount}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Granted Permissions</span>
            <span className="font-semibold text-slate-900">{grantedCount}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Configured Modules</span>
            <span className="font-semibold text-slate-900">{summary?.configuredModuleCount ?? 0}</span>
          </div>
          {summary && summary.accessibleBranchIds.length > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Branch Assignments</span>
              <span className="font-semibold text-slate-900">{summary.accessibleBranchIds.length} branch(es)</span>
            </div>
          )}
        </div>
      </div>

      {/* Access Analysis */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Access Coverage
        </h3>
        <PermissionCoverageChart granted={grantedCount} total={totalCatalogCount} />
        <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
          Informational coverage across active catalog permissions. Focused roles intentionally grant fewer
          permissions.
        </p>
      </div>

      {/* Permission Insights (strictly backend-supported) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Permission Insights
        </h3>
        <div className="space-y-2 text-xs">
          {hasUnsaved && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Unsaved draft: +{unsavedAdded} granted, -{unsavedRemoved} revoked.
              </span>
            </div>
          )}

          {summary && summary.sensitivePermissionCount > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                {summary.sensitivePermissionCount} Sensitive Permission(s)
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {summary.sensitivePermissions.slice(0, 6).map((code) => (
                  <span
                    key={code}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                  >
                    {code}
                  </span>
                ))}
                {summary.sensitivePermissions.length > 6 && (
                  <span className="text-[10px] text-slate-500">
                    +{summary.sensitivePermissions.length - 6} more
                  </span>
                )}
              </div>
            </div>
          )}

          {isDelegationRestricted && (
            <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-2.5 text-sky-900">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
              <span>Delegated view: you can only toggle permissions within your own grant scope.</span>
            </div>
          )}

          {summary && summary.configuredModules.length > 0 && (
            <div className="pt-1">
              <div className="mb-1 text-[11px] font-medium text-slate-500">Accessible Modules</div>
              <div className="flex flex-wrap gap-1">
                {summary.configuredModules.map((m) => (
                  <span
                    key={m}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                  >
                    {formatCodeLabel(m)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">Quick Actions</h3>
        <div className="grid grid-cols-1 gap-1.5 text-xs">
          {canClone && (
            <button
              type="button"
              onClick={onCloneRole}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5 text-slate-500" />
              Clone Role
            </button>
          )}
          <button
            type="button"
            onClick={onCompareRoles}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
          >
            <GitCompare className="h-3.5 w-3.5 text-slate-500" />
            Compare Roles
          </button>
          <button
            type="button"
            onClick={onViewEffectiveAccess}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5 text-slate-500" />
            View Effective Access
          </button>
          <button
            type="button"
            onClick={onViewAuditHistory}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5 text-slate-500" />
            View Audit History
          </button>
          {hasUnsaved && (
            <button
              type="button"
              onClick={onPreviewChanges}
              className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 font-medium text-sky-800 hover:bg-sky-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-600" />
              Preview Changes (+{unsavedAdded} / -{unsavedRemoved})
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
