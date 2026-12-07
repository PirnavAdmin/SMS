import React, { useEffect, useMemo, useState } from 'react';
import {
  Flame, BellRing, History, Play, CheckCircle2, Clock, RefreshCw, Loader2, ChefHat
} from 'lucide-react';
import { CanteenCategoryDto, CanteenMenuItemDto, CanteenOrderDto, updateCanteenOrderStatusApi } from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import { CANTEEN_UI, formatIstTime, getOrderStatusBadgeClass } from './canteenStyles';

interface CanteenKitchenKdsTabProps {
  orders: CanteenOrderDto[];
  categories: CanteenCategoryDto[];
  menuItems: CanteenMenuItemDto[];
  isReadOnly: boolean;
  onRefresh: () => Promise<void>;
}

export const CanteenKitchenKdsTab: React.FC<CanteenKitchenKdsTabProps> = ({
  orders,
  categories,
  menuItems,
  isReadOnly,
  onRefresh,
}) => {
  const { addToast } = useToast();
  const [subTab, setSubTab] = useState<'queue' | 'ready' | 'history'>('queue');
  const [selectedStation, setSelectedStation] = useState<string>('ALL');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Derive stations dynamically from active categories / outlet menu items
  const stations = useMemo(() => {
    const activeCatIds = new Set(menuItems.map((m) => m.categoryId));
    const filteredCats = categories.filter((c) => c.status === 'Active' && (activeCatIds.size === 0 || activeCatIds.has(c.categoryId)));
    return [
      { id: 'ALL', name: 'All Kitchen Stations' },
      ...filteredCats.map((c) => ({ id: String(c.categoryId), name: c.name })),
    ];
  }, [categories, menuItems]);

  const cookingOrders = useMemo(() => {
    return orders.filter((o) => {
      const s = o.status.toLowerCase();
      if (s !== 'accepted' && s !== 'preparing') return false;
      if (selectedStation === 'ALL') return true;
      return o.items.some((it) => String(it.categoryId || '') === selectedStation);
    });
  }, [orders, selectedStation]);

  const readyOrders = useMemo(
    () => orders.filter((o) => o.status.toLowerCase() === 'ready for pickup'),
    [orders]
  );

  const historyOrders = useMemo(
    () => orders.filter((o) => ['ready for pickup', 'collected', 'completed'].includes(o.status.toLowerCase())),
    [orders]
  );

  const getPrepTimer = (prepStartedAt?: string) => {
    if (!prepStartedAt) return null;
    const start = new Date(prepStartedAt).getTime();
    if (isNaN(start)) return null;
    const totalSecs = Math.max(0, Math.floor((nowMs - start) / 1000));
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    const urgency = mins >= 15 ? 'OVERDUE' : mins >= 10 ? 'RUSH' : 'COOKING';
    return {
      mins,
      formatted: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
      urgency,
    };
  };

  const handleTransition = async (order: CanteenOrderDto, nextStatus: string) => {
    if (isReadOnly) return;
    try {
      setBusyId(order.orderId);
      await updateCanteenOrderStatusApi(order.orderId, { status: nextStatus });
      addToast('success', 'KDS Updated', `Ticket ${order.token} -> ${nextStatus}`);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Action Failed', err?.message || 'Unable to update ticket status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation + Stations */}
      <div className={`${CANTEEN_UI.panel} flex flex-col md:flex-row md:items-center justify-between gap-3`}>
        <div className={CANTEEN_UI.subTabBar}>
          <button type="button" onClick={() => setSubTab('queue')} className={CANTEEN_UI.subTabBtn(subTab === 'queue')}>
            <Flame className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Active Queue ({cookingOrders.length})
          </button>
          <button type="button" onClick={() => setSubTab('ready')} className={CANTEEN_UI.subTabBtn(subTab === 'ready')}>
            <BellRing className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Ready Counter ({readyOrders.length})
          </button>
          <button type="button" onClick={() => setSubTab('history')} className={CANTEEN_UI.subTabBtn(subTab === 'history')}>
            <History className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Prep History ({historyOrders.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stations.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setSelectedStation(st.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedStation === st.id
                  ? 'btn-glass-primary shadow-xs'
                  : 'btn-glass-secondary text-slate-600 dark:text-slate-300'
              }`}
            >
              {st.name}
            </button>
          ))}
          <button type="button" onClick={onRefresh} className={CANTEEN_UI.btnSecondary}>
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Queue Tickets */}
      {subTab === 'queue' && (
        cookingOrders.length === 0 ? (
          <div className={CANTEEN_UI.emptyState}>
            <div className={CANTEEN_UI.emptyIconBox}><ChefHat className="w-6 h-6" /></div>
            <h4 className={CANTEEN_UI.emptyTitle}>Kitchen Queue Clear</h4>
            <p className={CANTEEN_UI.emptyText}>Accepted and preparing orders will appear here with live cooking timers.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {cookingOrders.map((ord) => {
              const isPreparing = ord.status.toLowerCase() === 'preparing';
              const timer = isPreparing ? getPrepTimer(ord.prepStartedAt) : null;
              const urgencyTone =
                timer?.urgency === 'OVERDUE'
                  ? 'border-rose-400 dark:border-rose-700 ring-2 ring-rose-500/20'
                  : timer?.urgency === 'RUSH'
                  ? 'border-amber-400 dark:border-amber-700'
                  : 'border-slate-200/80 dark:border-slate-800';

              return (
                <div key={ord.orderId} className={`glass-card rounded-3xl border p-4 flex flex-col gap-3 shadow-sm ${urgencyTone}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-xl bg-sky-600 text-white text-xs font-black tracking-wide">
                          {ord.token}
                        </span>
                        <span className={`${CANTEEN_UI.badgeBase} ${getOrderStatusBadgeClass(ord.status)}`}>
                          {ord.status}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white mt-1.5">
                        {ord.customerName} <span className="font-normal text-slate-400">({ord.orderType})</span>
                      </p>
                    </div>

                    <div className="text-right">
                      {timer ? (
                        <div
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black font-mono ${
                            timer.urgency === 'OVERDUE'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : timer.urgency === 'RUSH'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          {timer.formatted}
                        </div>
                      ) : (
                        <span className="text-[11px] font-bold text-slate-400 uppercase">QUEUED</span>
                      )}
                      <div className="text-[10.5px] text-slate-400 mt-1">{formatIstTime(ord.orderDate)}</div>
                    </div>
                  </div>

                  {ord.notes && (
                    <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-200">
                      Chef Note: {ord.notes}
                    </div>
                  )}

                  <div className="space-y-1.5 flex-1">
                    {ord.items.map((item, idx) => {
                      const key = `${ord.orderId}-${idx}`;
                      const checked = Boolean(checkedItems[key]);
                      return (
                        <label
                          key={key}
                          className={`flex items-center justify-between gap-2 p-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 line-through text-slate-400'
                              : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-700/70 text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isReadOnly}
                              onChange={() => setCheckedItems((p) => ({ ...p, [key]: !p[key] }))}
                              className="rounded border-slate-300"
                            />
                            <span className="font-black text-sky-600 dark:text-sky-400">{item.quantity}×</span>
                            <span className="font-bold">{item.itemName}</span>
                          </div>
                          {item.categoryName && (
                            <span className="text-[10px] text-slate-400">{item.categoryName}</span>
                          )}
                        </label>
                      );
                    })}
                  </div>

                  {!isReadOnly && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      {!isPreparing ? (
                        <button
                          type="button"
                          disabled={busyId === ord.orderId}
                          onClick={() => handleTransition(ord, 'Preparing')}
                          className={`${CANTEEN_UI.btnPrimary} w-full`}
                        >
                          {busyId === ord.orderId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                          Start Preparing
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === ord.orderId}
                          onClick={() => handleTransition(ord, 'Ready for Pickup')}
                          className="w-full py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {busyId === ord.orderId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          Ready for Pickup Counter
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Ready for Pickup Tab */}
      {subTab === 'ready' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {readyOrders.length === 0 ? (
            <div className={`${CANTEEN_UI.emptyState} col-span-full`}>
              <h4 className={CANTEEN_UI.emptyTitle}>No Orders Waiting at Counter</h4>
              <p className={CANTEEN_UI.emptyText}>Completed kitchen tickets ready for student/staff pickup show here.</p>
            </div>
          ) : (
            readyOrders.map((ord) => (
              <div key={ord.orderId} className={`${CANTEEN_UI.card} p-4 space-y-2`}>
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-xs font-black">{ord.token}</span>
                  <span className="text-xs font-mono text-slate-400">Prep: {ord.prepDurationFormatted || '—'}</span>
                </div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">{ord.customerName}</div>
                <p className="text-xs text-slate-500">{ord.items.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Preparation History Table */}
      {subTab === 'history' && (
        <div className={CANTEEN_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={CANTEEN_UI.table}>
              <thead>
                <tr className={CANTEEN_UI.theadTr}>
                  <th className={CANTEEN_UI.th}>Token</th>
                  <th className={CANTEEN_UI.th}>Customer</th>
                  <th className={CANTEEN_UI.th}>Items</th>
                  <th className={CANTEEN_UI.th}>Prep Started</th>
                  <th className={CANTEEN_UI.th}>Prep Completed</th>
                  <th className={CANTEEN_UI.th}>Duration</th>
                  <th className={CANTEEN_UI.th}>Status</th>
                </tr>
              </thead>
              <tbody className={CANTEEN_UI.tbody}>
                {historyOrders.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">No preparation history yet.</td></tr>
                ) : (
                  historyOrders.map((o) => (
                    <tr key={o.orderId} className={CANTEEN_UI.tr}>
                      <td className={CANTEEN_UI.td}><span className={CANTEEN_UI.codePill}>{o.token}</span></td>
                      <td className={CANTEEN_UI.td}>{o.customerName}</td>
                      <td className={CANTEEN_UI.td}>{o.items.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')}</td>
                      <td className={CANTEEN_UI.td}>{formatIstTime(o.prepStartedAt)}</td>
                      <td className={CANTEEN_UI.td}>{formatIstTime(o.prepCompletedAt)}</td>
                      <td className={`${CANTEEN_UI.td} font-mono font-bold`}>{o.prepDurationFormatted || '—'}</td>
                      <td className={CANTEEN_UI.td}>
                        <span className={`${CANTEEN_UI.badgeBase} ${getOrderStatusBadgeClass(o.status)}`}>{o.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
