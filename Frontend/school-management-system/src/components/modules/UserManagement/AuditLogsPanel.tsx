import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { RbacAuditLogDto } from '../../../api/rbac';

interface AuditLogsPanelProps {
  logs: RbacAuditLogDto[];
  principalNameMap: Record<string, string>;
  canExport: boolean;
}

export const AuditLogsPanel: React.FC<AuditLogsPanelProps> = ({
  logs,
  principalNameMap,
  canExport,
}) => {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const actionTypes = useMemo(
    () => ['ALL', ...new Set(logs.map((l) => l.actionType).filter(Boolean))].sort(),
    [logs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.actionType !== actionFilter) return false;
      if (!q) return true;
      const actor = l.actorPrincipalId ? principalNameMap[l.actorPrincipalId] || l.actorPrincipalId : 'System';
      return (
        l.actionType.toLowerCase().includes(q) ||
        actor.toLowerCase().includes(q) ||
        l.targetType.toLowerCase().includes(q) ||
        l.targetId.toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter, principalNameMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleExportCsv = () => {
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = ['AuditId', 'ActionType', 'Actor', 'TargetType', 'TargetId', 'CreatedAt', 'OldValueJson', 'NewValueJson'];
    const lines = [
      headers.join(','),
      ...filtered.map((l) =>
        [
          l.auditId,
          l.actionType,
          l.actorPrincipalId ? principalNameMap[l.actorPrincipalId] || l.actorPrincipalId : 'System',
          l.targetType,
          l.targetId,
          l.createdAt,
          l.beforeJson || '',
          l.afterJson || '',
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rbac_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="text-sm font-bold text-slate-900">
          RBAC Access & Change Audit Logs ({filtered.length})
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search action, actor, target..."
              className="rounded-lg border border-slate-200 py-1.5 pl-8 pr-3"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          >
            {actionTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          {canExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Actor</th>
              <th className="px-4 py-2.5">Target</th>
              <th className="px-4 py-2.5">Changes</th>
              <th className="px-4 py-2.5">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paged.map((log) => (
              <tr key={log.auditId} className="hover:bg-slate-50">
                <td className="px-4 py-2 font-semibold text-sky-700">{log.actionType}</td>
                <td className="px-4 py-2">
                  {log.actorPrincipalId ? principalNameMap[log.actorPrincipalId] || log.actorPrincipalId : 'System'}
                </td>
                <td className="px-4 py-2 font-mono text-[11px] text-slate-600">
                  {log.targetType} #{log.targetId}
                </td>
                <td className="max-w-xs truncate px-4 py-2 font-mono text-[10px] text-slate-500">
                  {log.afterJson || log.beforeJson || '—'}
                </td>
                <td className="px-4 py-2 text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-2 text-xs text-slate-600">
        <span>
          Page {page} of {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-slate-200 bg-white px-2.5 py-1 disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-slate-200 bg-white px-2.5 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};
