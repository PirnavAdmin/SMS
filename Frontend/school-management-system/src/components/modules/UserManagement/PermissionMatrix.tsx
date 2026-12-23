import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Filter,
  LayoutGrid,
  List,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import { PermissionCatalogNode } from '../../../api/rbac';
import {
  buildPermissionTree,
  CORE_ACTION_COLUMNS,
  formatCodeLabel,
  getSelectionState,
  isSensitivePermission,
  ModuleNode,
  ScreenNode,
  SelectionState,
} from './rbacHelpers';

interface TriStateCheckboxProps {
  state: SelectionState;
  disabled?: boolean;
  onChange: () => void;
  ariaLabel: string;
}

const TriStateCheckbox: React.FC<TriStateCheckboxProps> = ({ state, disabled, onChange, ariaLabel }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = state === 'indeterminate';
    }
  }, [state]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={state === 'checked'}
      disabled={disabled}
      onChange={onChange}
      aria-label={ariaLabel}
      className="h-4 w-4 cursor-pointer rounded border-slate-300 text-sky-600 focus:ring-2 focus:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-45"
    />
  );
};

interface PermissionMatrixProps {
  catalog: PermissionCatalogNode[];
  originalPermissions: Set<string>;
  draftPermissions: Set<string>;
  canEdit: boolean;
  isDelegationRestricted: boolean;
  delegablePermissions: Set<string>;
  saving: boolean;
  onToggleCodes: (codes: string[], shouldGrant: boolean) => void;
  onResetDraft: () => void;
  onRequestSave: () => void;
}

type MatrixFilter = 'all' | 'granted' | 'not_granted' | 'modified';
type ViewMode = 'grouped' | 'flat';

export const PermissionMatrix: React.FC<PermissionMatrixProps> = ({
  catalog,
  originalPermissions,
  draftPermissions,
  canEdit,
  isDelegationRestricted,
  delegablePermissions,
  saving,
  onToggleCodes,
  onResetDraft,
  onRequestSave,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<MatrixFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set());
  const [expandedSubmodules, setExpandedSubmodules] = useState<Set<string>>(new Set());
  const [expandedMoreScreens, setExpandedMoreScreens] = useState<Set<string>>(new Set());
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const tree = useMemo(() => buildPermissionTree(catalog), [catalog]);

  // Expand first 2 modules by default when catalog loads
  useEffect(() => {
    if (tree.length > 0 && expandedModules.size === 0) {
      setExpandedModules(new Set(tree.slice(0, 2).map((m) => m.moduleCode)));
    }
  }, [tree]);

  const isCodeEligible = (code: string) => {
    if (!canEdit) return false;
    if (!isDelegationRestricted) return true;
    return delegablePermissions.has(code);
  };

  const matchesFilter = (code: string): boolean => {
    if (filterMode === 'granted') return draftPermissions.has(code);
    if (filterMode === 'not_granted') return !draftPermissions.has(code);
    if (filterMode === 'modified') return draftPermissions.has(code) !== originalPermissions.has(code);
    return true;
  };

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: ModuleNode[] = [];

    for (const mod of tree) {
      const modMatches =
        !q || mod.moduleLabel.toLowerCase().includes(q) || mod.moduleCode.toLowerCase().includes(q);
      const nextSubs = [];

      for (const sub of mod.submodules) {
        const subMatches =
          modMatches ||
          sub.submoduleLabel.toLowerCase().includes(q) ||
          sub.submoduleCode.toLowerCase().includes(q);
        const nextScreens: ScreenNode[] = [];

        for (const scr of sub.screens) {
          const scrMatches =
            subMatches ||
            scr.screenLabel.toLowerCase().includes(q) ||
            scr.screenCode.toLowerCase().includes(q) ||
            scr.allNodes.some(
              (n) =>
                n.displayName.toLowerCase().includes(q) ||
                n.permissionCode.toLowerCase().includes(q) ||
                n.actionCode.toLowerCase().includes(q),
            );

          if (!scrMatches) continue;
          const visibleCodes = scr.allCodes.filter((c) => matchesFilter(c));
          if (visibleCodes.length === 0) continue;
          nextScreens.push(scr);
        }

        if (nextScreens.length > 0) {
          nextSubs.push({
            ...sub,
            screens: nextScreens,
            allCodes: nextScreens.flatMap((s) => s.allCodes),
          });
        }
      }

      if (nextSubs.length > 0) {
        out.push({
          ...mod,
          submodules: nextSubs,
          allCodes: nextSubs.flatMap((s) => s.allCodes),
        });
      }
    }

    return out;
  }, [tree, search, filterMode, draftPermissions, originalPermissions]);

  const filteredVisibleCodes = useMemo(() => {
    const codes: string[] = [];
    for (const m of filteredTree) {
      for (const c of m.allCodes) {
        if (matchesFilter(c)) codes.push(c);
      }
    }
    return codes;
  }, [filteredTree, filterMode, draftPermissions, originalPermissions]);

  const isFiltered = search.trim().length > 0 || filterMode !== 'all';

  const { addedCount, removedCount, hasChanges } = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const c of draftPermissions) {
      if (!originalPermissions.has(c)) added++;
    }
    for (const c of originalPermissions) {
      if (!draftPermissions.has(c)) removed++;
    }
    return { addedCount: added, removedCount: removed, hasChanges: added > 0 || removed > 0 };
  }, [draftPermissions, originalPermissions]);

  const toggleExpandAll = (expand: boolean) => {
    if (expand) {
      setExpandedModules(new Set(filteredTree.map((m) => m.moduleCode)));
      const subs = new Set<string>();
      for (const m of filteredTree) {
        for (const s of m.submodules) {
          subs.add(`${m.moduleCode}.${s.submoduleCode}`);
        }
      }
      setExpandedSubmodules(subs);
      setIsFullscreen(true);
    } else {
      setExpandedModules(new Set());
      setExpandedSubmodules(new Set());
      setIsFullscreen(false);
    }
  };

  const handleBulkSelect = (shouldGrant: boolean) => {
    const scopeCodes = isFiltered ? filteredVisibleCodes : catalog.map((c) => c.permissionCode);
    const eligible = scopeCodes.filter(isCodeEligible);
    if (eligible.length > 0) {
      onToggleCodes(eligible, shouldGrant);
    }
  };

  const toggleCodesSmart = (codes: string[]) => {
    const eligible = codes.filter(isCodeEligible);
    if (eligible.length === 0) return;
    const state = getSelectionState(eligible, draftPermissions);
    onToggleCodes(eligible, state !== 'checked');
  };

  const renderScreenRow = (modCode: string, subCode: string, scr: ScreenNode, indentClass: string) => {
    const coreKeys = new Set(CORE_ACTION_COLUMNS.map((c) => c.key));
    const extraNodes = scr.allNodes.filter((n) => !coreKeys.has(n.actionCode));
    const screenKey = `${modCode}.${subCode}.${scr.screenCode}`;
    const moreOpen = expandedMoreScreens.has(screenKey);
    const eligibleCodes = scr.allCodes.filter(isCodeEligible);
    const rowState = getSelectionState(scr.allCodes, draftPermissions);

    return (
      <React.Fragment key={screenKey}>
        <tr className="border-b border-slate-100 hover:bg-slate-50/80">
          <td className={`py-2.5 pr-3 ${indentClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-slate-800">{scr.screenLabel}</div>
                <div className="truncate font-mono text-[10px] text-slate-400">
                  {modCode}.{subCode}.{scr.screenCode}
                </div>
              </div>
              {extraNodes.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMoreScreens((prev) => {
                      const next = new Set(prev);
                      if (next.has(screenKey)) next.delete(screenKey);
                      else next.add(screenKey);
                      return next;
                    })
                  }
                  className="shrink-0 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
                >
                  +{extraNodes.length} More {moreOpen ? '▲' : '▼'}
                </button>
              )}
            </div>
          </td>

          {CORE_ACTION_COLUMNS.map((col) => {
            const node = scr.actions[col.key];
            if (!node) {
              return (
                <td key={col.key} className="px-2 py-2.5 text-center text-xs text-slate-300" title="Not supported">
                  —
                </td>
              );
            }
            const checked = draftPermissions.has(node.permissionCode);
            const modified = checked !== originalPermissions.has(node.permissionCode);
            const eligible = isCodeEligible(node.permissionCode);
            const sensitive = isSensitivePermission(node.permissionCode, node.actionCode);

            return (
              <td key={col.key} className="px-2 py-2.5 text-center">
                <div className="inline-flex items-center justify-center gap-1">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!eligible}
                    onChange={() => onToggleCodes([node.permissionCode], !checked)}
                    aria-label={node.displayName}
                    title={
                      !eligible && canEdit && isDelegationRestricted
                        ? 'Outside your delegation scope'
                        : `${node.permissionCode}${sensitive ? ' (Sensitive)' : ''}`
                    }
                    className={`h-4 w-4 cursor-pointer rounded border-slate-300 text-sky-600 focus:ring-2 focus:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-40 ${
                      modified ? 'ring-2 ring-amber-400 ring-offset-1' : ''
                    }`}
                  />
                </div>
              </td>
            );
          })}

          <td className="px-2 py-2.5 text-center">
            <TriStateCheckbox
              state={rowState}
              disabled={eligibleCodes.length === 0}
              onChange={() => toggleCodesSmart(scr.allCodes)}
              ariaLabel={`Toggle all permissions for ${scr.screenLabel}`}
            />
          </td>
        </tr>

        {extraNodes.length > 0 && moreOpen && (
          <tr className="border-b border-slate-100 bg-slate-50/70">
            <td colSpan={6} className="py-2 pl-10 pr-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Additional Actions:
                </span>
                {extraNodes.map((node) => {
                  const checked = draftPermissions.has(node.permissionCode);
                  const modified = checked !== originalPermissions.has(node.permissionCode);
                  const eligible = isCodeEligible(node.permissionCode);
                  const sensitive = isSensitivePermission(node.permissionCode, node.actionCode);

                  return (
                    <label
                      key={node.permissionCode}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                        checked
                          ? 'border-sky-300 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-700'
                      } ${modified ? 'ring-2 ring-amber-400' : ''} ${
                        !eligible ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-sky-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!eligible}
                        onChange={() => onToggleCodes([node.permissionCode], !checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                      />
                      <span className="font-medium">{formatCodeLabel(node.actionCode)}</span>
                      {sensitive && (
                        <span className="rounded bg-amber-100 px-1 text-[9px] font-semibold text-amber-800">
                          Sensitive
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  const matrixContent = (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-[9999] flex h-screen w-screen flex-col bg-white'
          : 'flex h-full min-h-0 flex-col'
      }
    >
      {/* Matrix Controls */}
      <div className="space-y-2 border-b border-slate-200 bg-slate-50/60 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search modules, screens, or permission codes..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                viewMode === 'grouped' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grouped
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                viewMode === 'flat' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Flat
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Expand Permission Matrix to Full Screen'}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              isFullscreen
                ? 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              <Filter className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              {(['all', 'granted', 'not_granted', 'modified'] as MatrixFilter[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilterMode(mode)}
                  className={`rounded-md px-2 py-1 font-medium transition ${
                    filterMode === mode ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'all'
                    ? 'All'
                    : mode === 'granted'
                      ? 'Granted'
                      : mode === 'not_granted'
                        ? 'Not Granted'
                        : 'Modified'}
                </button>
              ))}
            </div>
            {viewMode === 'grouped' && (
              <>
                <button
                  type="button"
                  onClick={() => toggleExpandAll(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                >
                  <ChevronsUpDown className="h-3.5 w-3.5" />
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => toggleExpandAll(false)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                >
                  <ChevronsDownUp className="h-3.5 w-3.5" />
                  Collapse All
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isDelegationRestricted && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                <Lock className="h-3 w-3" />
                Delegation Scoped
              </span>
            )}
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => handleBulkSelect(true)}
              className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-45"
            >
              Select All Eligible ({isFiltered ? 'Filtered' : 'Catalog'})
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => handleBulkSelect(false)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45"
            >
              Clear All Eligible ({isFiltered ? 'Filtered' : 'Catalog'})
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Matrix Table */}
      <div className={isFullscreen ? 'min-h-0 flex-1 overflow-auto' : 'min-h-[380px] flex-1 overflow-auto'}>
        {filteredTree.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-sm text-slate-500">
            No permissions match your current search or filter.
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100/95 text-[11px] font-semibold uppercase tracking-wider text-slate-600 backdrop-blur-xs">
              <tr>
                <th className="py-2.5 pl-4 pr-3">Module / Submodule / Screen</th>
                {CORE_ACTION_COLUMNS.map((c) => (
                  <th key={c.key} className="w-16 px-2 py-2.5 text-center">
                    {c.label}
                  </th>
                ))}
                <th className="w-16 px-2 py-2.5 text-center">All</th>
              </tr>
            </thead>
            <tbody>
              {viewMode === 'flat'
                ? filteredTree.flatMap((mod) =>
                    mod.submodules.flatMap((sub) =>
                      sub.screens.map((scr) => renderScreenRow(mod.moduleCode, sub.submoduleCode, scr, 'pl-4')),
                    ),
                  )
                : filteredTree.map((mod) => {
                    const modExpanded = expandedModules.has(mod.moduleCode);
                    const modState = getSelectionState(mod.allCodes, draftPermissions);
                    const modEligible = mod.allCodes.filter(isCodeEligible);

                    return (
                      <React.Fragment key={mod.moduleCode}>
                        <tr className="border-b border-slate-200 bg-slate-50/90 hover:bg-slate-100/70">
                          <td className="py-2.5 pl-3 pr-3" colSpan={5}>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedModules((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(mod.moduleCode)) next.delete(mod.moduleCode);
                                  else next.add(mod.moduleCode);
                                  return next;
                                })
                              }
                              className="flex w-full items-center gap-2 text-left"
                            >
                              {modExpanded ? (
                                <ChevronDown className="h-4 w-4 text-slate-500" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-slate-500" />
                              )}
                              <span className="text-sm font-semibold text-slate-900">{mod.moduleLabel}</span>
                              <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                {mod.allCodes.filter((c) => draftPermissions.has(c)).length}/{mod.allCodes.length}
                              </span>
                            </button>
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <TriStateCheckbox
                              state={modState}
                              disabled={modEligible.length === 0}
                              onChange={() => toggleCodesSmart(mod.allCodes)}
                              ariaLabel={`Toggle all permissions for ${mod.moduleLabel}`}
                            />
                          </td>
                        </tr>

                        {modExpanded &&
                          mod.submodules.map((sub) => {
                            const subKey = `${mod.moduleCode}.${sub.submoduleCode}`;
                            const subExpanded = expandedSubmodules.has(subKey) || search.trim().length > 0;
                            const subState = getSelectionState(sub.allCodes, draftPermissions);
                            const subEligible = sub.allCodes.filter(isCodeEligible);

                            return (
                              <React.Fragment key={subKey}>
                                <tr className="border-b border-slate-100 bg-white hover:bg-slate-50/70">
                                  <td className="py-2 pl-7 pr-3" colSpan={5}>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedSubmodules((prev) => {
                                          const next = new Set(prev);
                                          if (next.has(subKey)) next.delete(subKey);
                                          else next.add(subKey);
                                          return next;
                                        })
                                      }
                                      className="flex w-full items-center gap-1.5 text-left"
                                    >
                                      {subExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                      ) : (
                                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                      )}
                                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                                        {sub.submoduleLabel}
                                      </span>
                                      <span className="text-[11px] text-slate-400">
                                        ({sub.allCodes.filter((c) => draftPermissions.has(c)).length}/{sub.allCodes.length})
                                      </span>
                                    </button>
                                  </td>
                                  <td className="px-2 py-2 text-center">
                                    <TriStateCheckbox
                                      state={subState}
                                      disabled={subEligible.length === 0}
                                      onChange={() => toggleCodesSmart(sub.allCodes)}
                                      ariaLabel={`Toggle all permissions for ${sub.submoduleLabel}`}
                                    />
                                  </td>
                                </tr>
                                {subExpanded &&
                                  sub.screens.map((scr) =>
                                    renderScreenRow(mod.moduleCode, sub.submoduleCode, scr, 'pl-12'),
                                  )}
                              </React.Fragment>
                            );
                          })}
                      </React.Fragment>
                    );
                  })}
            </tbody>
          </table>
        )}
      </div>

      {/* Sticky Save Footer */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-medium text-slate-700">
            Granted: <strong className="text-slate-900">{draftPermissions.size}</strong>
          </span>
          {addedCount > 0 && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
              +{addedCount} Added
            </span>
          )}
          {removedCount > 0 && (
            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">
              -{removedCount} Removed
            </span>
          )}
          {hasChanges ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
              Unsaved changes
            </span>
          ) : (
            <span className="text-slate-400">All changes saved</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasChanges || saving}
            onClick={onResetDraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasChanges || !canEdit || saving}
            onClick={onRequestSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-sky-700 disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Permissions'}
          </button>
        </div>
      </div>
    </div>
  );

  return isFullscreen && typeof document !== 'undefined'
    ? createPortal(matrixContent, document.body)
    : matrixContent;
};
