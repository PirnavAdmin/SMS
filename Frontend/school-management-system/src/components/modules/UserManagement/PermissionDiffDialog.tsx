import React from 'react';
import { AlertTriangle, CheckCircle2, MinusCircle, PlusCircle, ShieldAlert, X } from 'lucide-react';
import { formatCodeLabel, isSensitivePermission } from './rbacHelpers';

interface PermissionDiffDialogProps {
  open: boolean;
  roleName: string;
  assignedUserCount: number;
  addedCodes: string[];
  removedCodes: string[];
  saving: boolean;
  retainedAccessWarnings?: Array<{ principalName: string; permissionCode: string; source: string }>;
  onCancel: () => void;
  onConfirm: () => void;
}

export const PermissionDiffDialog: React.FC<PermissionDiffDialogProps> = ({
  open,
  roleName,
  assignedUserCount,
  addedCodes,
  removedCodes,
  saving,
  retainedAccessWarnings = [],
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  const affectedModules = Array.from(
    new Set([...addedCodes, ...removedCodes].map((c) => formatCodeLabel(c.split('.')[0] || ''))),
  ).sort();

  const sensitiveChanges = [...addedCodes, ...removedCodes].filter((c) => isSensitivePermission(c));

  return (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Confirm Permission Changes</h3>
            <p className="text-xs text-slate-500">
              Role: <span className="font-medium text-slate-700">{roleName}</span> · Potentially affects{' '}
              <span className="font-semibold text-slate-800">{assignedUserCount}</span> assigned user(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {sensitiveChanges.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Sensitive Permission Changes ({sensitiveChanges.length})
              </div>
              <p className="mt-1 text-amber-800">
                This update modifies high-impact actions (delete, approve, reverse, RBAC, or system settings).
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <div className="text-xs text-emerald-700">Being Granted</div>
              <div className="mt-0.5 text-xl font-bold text-emerald-800">+{addedCodes.length}</div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
              <div className="text-xs text-rose-700">Being Revoked</div>
              <div className="mt-0.5 text-xl font-bold text-rose-800">-{removedCodes.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs text-slate-600">Affected Modules</div>
              <div className="mt-0.5 text-xl font-bold text-slate-800">{affectedModules.length}</div>
            </div>
          </div>

          {affectedModules.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Affected Modules
              </div>
              <div className="flex flex-wrap gap-1.5">
                {affectedModules.map((m) => (
                  <span
                    key={m}
                    className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}

          {addedCodes.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <PlusCircle className="h-3.5 w-3.5" />
                Permissions Being Granted ({addedCodes.length})
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-emerald-200 bg-emerald-50/30 p-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {addedCodes.map((code) => (
                    <span
                      key={code}
                      className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[11px] text-emerald-800"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {removedCodes.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                <MinusCircle className="h-3.5 w-3.5" />
                Permissions Being Revoked ({removedCodes.length})
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50/30 p-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {removedCodes.map((code) => (
                    <span
                      key={code}
                      className="rounded-md border border-rose-200 bg-white px-2 py-0.5 font-mono text-[11px] text-rose-800"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {assignedUserCount > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <span>
                Saving will invalidate cached authorization stamps for this tenant and update effective permissions
                for all {assignedUserCount} assigned user(s).
              </span>
            </div>
          )}

          {retainedAccessWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                Retained Access Warning ({retainedAccessWarnings.length})
              </div>
              <p className="mt-1 text-amber-800">
                Even after revoking from this role, these assigned user(s) will still retain access via explicit user
                Allow overrides or other assigned roles:
              </p>
              <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto font-mono text-[11px]">
                {retainedAccessWarnings.slice(0, 10).map((w, i) => (
                  <li key={`${w.principalName}-${w.permissionCode}-${i}`}>
                    • {w.principalName}: <span className="font-semibold">{w.permissionCode}</span> ({w.source})
                  </li>
                ))}
                {retainedAccessWarnings.length > 10 && (
                  <li>...and {retainedAccessWarnings.length - 10} more</li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Back to Edit
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {saving ? 'Saving...' : 'Confirm & Save Permissions'}
          </button>
        </div>
      </div>
    </div>
  );
};
