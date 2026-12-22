import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { RbacAuditLogDto } from '../../../api/rbac';

interface RoleAuditTabProps {
  logs: RbacAuditLogDto[];
  loading: boolean;
  principalNameMap: Record<string, string>;
}

export const RoleAuditTab: React.FC<RoleAuditTabProps> = ({ logs, loading, principalNameMap }) => {
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const actionTypes = useMemo(
    () => Array.from(new Set(logs.map((l) => l.actionType))).sort(),
    [logs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'all' && l.actionType !== actionFilter) return false;
      if (dateFrom && new Date(l.createdAt) < new Date(dateFrom)) return false;
      if (!q) return true;
      const actor = l.actorPrincipalId ? principalNameMap[l.actorPrincipalId] || l.actorPrincipalId : '';
      return (
        l.actionType.toLowerCase().includes(q) ||
        actor.toLowerCase().includes(q) ||
        (l.beforeJson || '').toLowerCase().includes(q) ||
        (l.afterJson || '').toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, dateFrom, search, principalNameMap]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/60 p-3 text-xs">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor or payload..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
        >
          <option value="all">All Actions</option>
          {actionTypes.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading audit history...</div>
        ) : paged.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-xs text-slate-400">
            <History className="mb-2 h-8 w-8 text-slate-300" />
            No audit records found for this role.
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-100/95 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Performed By</th>
                <th className="px-3 py-2.5">Previous Value</th>
                <th className="px-3 py-2.5">Updated Value</th>
                <th className="px-3 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((log) => (
                <tr key={log.auditId} className="align-top hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <span className="rounded-md bg-sky-50 px-2 py-0.5 font-semibold text-sky-800">
                      {log.actionType}
                    </span>
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      {log.targetType} #{log.targetId}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {log.actorPrincipalId
                      ? principalNameMap[log.actorPrincipalId] || log.actorPrincipalId
                      : 'System'}
                  </td>
                  <td className="max-w-[220px] px-3 py-2.5">
                    <pre className="max-h-20 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-50 p-1.5 font-mono text-[10px] text-slate-600">
                      {log.beforeJson || '—'}
                    </pre>
                  </td>
                  <td className="max-w-[220px] px-3 py-2.5">
                    <pre className="max-h-20 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-50 p-1.5 font-mono text-[10px] text-slate-700">
                      {log.afterJson || '—'}
                    </pre>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span>
            Page {page} of {totalPages} ({filtered.length} records)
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
    </div>
  );
};
