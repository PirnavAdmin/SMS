import { SPORTS_UI } from '../Sports/sportsStyles';
import { validateSearchQuery } from '../../../utils/validation';

export const CANTEEN_UI = {
  ...SPORTS_UI,
  modalBox: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl w-full shadow-2xl flex flex-col max-h-[92vh] overflow-hidden',
  modalHeader: 'bg-white dark:bg-slate-900 px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0',
  modalBody: 'bg-white dark:bg-slate-900 p-5 sm:p-6 overflow-y-auto space-y-4 text-xs',
  modalFooter: 'flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900',
  fieldError: 'text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1',
  inputError: 'border-rose-500 !border-rose-500 dark:!border-rose-500 focus:!border-rose-500 focus:!ring-rose-500/25',
  badgeBase: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border whitespace-nowrap',
} as const;

/**
 * Validates search text in Canteen filters and token verification inputs
 * using the ERP-wide validateSearchQuery helper (rejects gibberish, special characters,
 * whitespace-only, excessive digits, and overly long strings).
 */
export const validateCanteenSearchInput = (raw: string): string => {
  const res = validateSearchQuery(raw, 50);
  return res.isValid ? '' : (res.error || 'Please enter a valid search keyword.');
};

export const formatInr = (val?: number | null): string => {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '₹0.00';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const formatIstTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
};

export const formatIstDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
};

export const formatRelativeTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const diffMins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const hrs = Math.floor(diffMins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return formatIstTime(iso);
};

export const isSameIstDay = (iso?: string | null): boolean => {
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  return fmt.format(d) === fmt.format(new Date());
};

export const getOrderStatusBadgeClass = (status?: string): string => {
  const s = (status || '').toLowerCase();
  if (s === 'placed') return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
  if (s === 'accepted') return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
  if (s === 'preparing') return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800';
  if (s === 'ready for pickup' || s === 'ready') return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
  if (s === 'collected' || s === 'completed') return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  if (s === 'cancelled' || s === 'rejected') return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
  if (s === 'refunded') return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800';
  return 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
};

export const getStockStatusBadgeClass = (status?: string): string => {
  const s = (status || '').toLowerCase();
  if (s === 'in stock' || s === 'received' || s === 'resolved' || s === 'active')
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
  if (s === 'low stock' || s === 'pending review' || s === 'pending' || s === 'dispatched')
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
  if (s === 'out of stock' || s === 'critical' || s === 'critical stock' || s === 'rejected' || s === 'expired')
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
  return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
};
