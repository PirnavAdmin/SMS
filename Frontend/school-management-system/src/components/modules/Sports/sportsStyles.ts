/**
 * Canonical School ERP UI & typography class presets for the Sports Module.
 * Derived directly from existing modules (StudentList, StaffList, FeeManagementView,
 * TransportDashboardView, RouteMasterView, HostelDashboardView, WardenMasterView, ConfirmModal).
 */

export const SPORTS_UI = {
  // Containers & Cards
  card: 'glass-card rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm',
  panel: 'glass-card p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs',
  subPanel: 'p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80',
  emptyState: 'glass-card p-10 sm:p-12 rounded-3xl border border-slate-200/80 dark:border-slate-800 text-center space-y-2.5',
  emptyIconBox: 'w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800 flex items-center justify-center mx-auto',
  emptyTitle: 'text-sm sm:text-base font-extrabold text-slate-900 dark:text-white',
  emptyText: 'text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto font-medium',

  // Typography Hierarchy
  pageTitle: 'text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5',
  sectionTitle: 'text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2',
  cardHeading: 'text-sm font-extrabold text-slate-900 dark:text-white',
  groupLabel: 'text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400',
  label: 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1',
  filterLabel: 'block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1',
  codePill: 'inline-block whitespace-nowrap font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800',

  // Form Controls (Inputs, Selects, Search, Textareas)
  input: 'w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all',
  select: 'w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 cursor-pointer transition-all',
  filterSelect: 'px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 cursor-pointer transition-all',
  searchInput: 'w-full pl-9 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all',

  // Buttons & Action Icons
  btnPrimary: 'px-4 py-2 rounded-xl btn-glass-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm shrink-0 cursor-pointer disabled:opacity-50',
  btnSecondary: 'px-4 py-2 rounded-xl btn-glass-secondary text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50',
  iconBtnView: 'p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer',
  iconBtnEdit: 'p-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/50 dark:hover:bg-sky-900/50 text-sky-600 dark:text-sky-400 transition-colors cursor-pointer',
  iconBtnDelete: 'p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer',

  // Segmented Sub-Tab Switcher
  subTabBar: 'inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60',
  subTabBtn: (active: boolean) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-all cursor-pointer [&_svg]:shrink-0 ${
      active
        ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-sm font-extrabold'
        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-semibold'
    }`,

  // Tables
  tableWrapper: 'glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-sm',
  table: 'w-full text-left border-collapse text-xs',
  theadTr: 'bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-[11px] font-extrabold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800',
  th: 'py-3 px-4 whitespace-nowrap',
  tbody: 'divide-y divide-slate-100 dark:divide-slate-800/80 text-xs font-medium text-slate-700 dark:text-slate-300',
  tr: 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors',
  td: 'py-3 px-4',

  // Modals
  modalBackdrop: 'fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in',
  modalBox: 'glass-surface rounded-2xl sm:rounded-3xl w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden',
  modalHeader: 'px-5 sm:px-6 py-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0',
  modalTitle: 'text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight',
  modalSubtitle: 'text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5',
  modalCloseBtn: 'w-8 h-8 rounded-full btn-glass-secondary flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0',
  modalBody: 'p-5 sm:p-6 overflow-y-auto space-y-4 text-xs',
  modalFooter: 'flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200/70 dark:border-slate-800',
  formError: 'p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-600 dark:text-rose-400',
} as const;
