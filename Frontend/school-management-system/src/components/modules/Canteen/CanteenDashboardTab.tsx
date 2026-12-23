import React from 'react';
import {
  Clock, CheckCircle2, ChefHat, BellRing, CheckCheck, AlertTriangle,
  IndianRupee, Store, ArrowRight, Play, Boxes, Send, UtensilsCrossed, TrendingUp
} from 'lucide-react';
import { CanteenDashboardDto, CanteenOrderDto } from '../../../api/canteen';
import {
  CANTEEN_UI,
  formatInr,
  formatRelativeTime,
  getOrderStatusBadgeClass,
  getStockStatusBadgeClass,
} from './canteenStyles';

interface CanteenDashboardTabProps {
  dashboard: CanteenDashboardDto | null;
  loading: boolean;
  isReadOnly: boolean;
  actionLoadingId: number | null;
  onNavigateTab: (tabId: string) => void;
  onStatusTransition: (order: CanteenOrderDto, nextStatus: string) => Promise<void>;
}

export const CanteenDashboardTab: React.FC<CanteenDashboardTabProps> = ({
  dashboard,
  loading,
  isReadOnly,
  actionLoadingId,
  onNavigateTab,
  onStatusTransition,
}) => {
  const kpis = dashboard?.kpis || {
    newOrdersCount: 0,
    acceptedOrdersCount: 0,
    preparingOrdersCount: 0,
    readyOrdersCount: 0,
    collectedTodayCount: 0,
    cancelledTodayCount: 0,
    todayRevenue: 0,
    totalRevenue: 0,
    activeOutletsCount: 0,
    publishedMenuItemsCount: 0,
    lowStockCount: 0,
    pendingRequisitionsCount: 0,
  };

  const activeOrders = dashboard?.activeOrders || [];
  const inventoryAlerts = dashboard?.inventoryAlerts || [];
  const stockRequests = dashboard?.recentStockRequests || [];
  const topSelling = dashboard?.topSellingItems || [];
  const outletSales = dashboard?.outletSales || [];

  const kpiCards = [
    {
      label: 'New Orders',
      value: kpis.newOrdersCount,
      sub: 'Awaiting acceptance',
      icon: Clock,
      target: 'canteen-orders',
      tone: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800',
      highlight: kpis.newOrdersCount > 0,
    },
    {
      label: 'Accepted Orders',
      value: kpis.acceptedOrdersCount,
      sub: 'Queued for kitchen',
      icon: CheckCircle2,
      target: 'canteen-orders',
      tone: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800',
    },
    {
      label: 'Preparing',
      value: kpis.preparingOrdersCount,
      sub: 'Cooking at stations',
      icon: ChefHat,
      target: 'canteen-kitchen',
      tone: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800',
    },
    {
      label: 'Ready for Pickup',
      value: kpis.readyOrdersCount,
      sub: 'At pickup counter',
      icon: BellRing,
      target: 'canteen-verify',
      tone: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 border-sky-200/70 dark:border-sky-800',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top 4 Operational KPIs + Summary Badges */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateTab(card.target)}
              title={card.sub}
              className={`flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm active:border-[var(--primary-color)] cursor-pointer ${
                card.highlight ? 'ring-2 ring-amber-400/50' : ''
              }`}
            >
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </p>
                <p className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">
                  {loading && !dashboard ? '—' : card.value}
                </p>
              </div>
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${card.tone}`}>
                <Icon className="h-4 w-4" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Secondary Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Collected Today
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">
              {kpis.collectedTodayCount}
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800">
            <CheckCheck className="h-4 w-4" />
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Today&apos;s Revenue
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums truncate">
              {formatInr(kpis.todayRevenue)}
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/60 text-[var(--primary-color)] border border-sky-200/70 dark:border-sky-800">
            <IndianRupee className="h-4 w-4" />
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Published Items
            </p>
            <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{kpis.publishedMenuItemsCount}</p>
              <span className="text-[10px] font-semibold text-slate-400 truncate">({kpis.activeOutletsCount} outlets)</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-800">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--primary-color)] hover:shadow-sm">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Stock Alerts
            </p>
            <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">{kpis.lowStockCount}</p>
              <span className="text-[10px] font-semibold text-slate-400 truncate">({kpis.pendingRequisitionsCount} reqs)</span>
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800">
            <AlertTriangle className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Operational Triad: Live Order Activity, Inventory Alerts, Stock Requisitions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Live Order Activity */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-[var(--primary-color)]" />
              Live Order Activity
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('canteen-orders')}
              className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer"
            >
              View Board
            </button>
          </div>

          {activeOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              No active orders in queue right now.
            </div>
          ) : (
            <div className="space-y-2">
              {activeOrders.slice(0, 6).map((ord) => {
                const busy = actionLoadingId === ord.orderId;
                const statusLower = ord.status.toLowerCase();
                return (
                  <div key={ord.orderId} className={`${CANTEEN_UI.subPanel} flex items-center justify-between gap-2`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={CANTEEN_UI.codePill}>{ord.token}</span>
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {ord.customerName}
                        </span>
                        <span className={`${CANTEEN_UI.badgeBase} ${getOrderStatusBadgeClass(ord.status)}`}>
                          {ord.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
                        {ord.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')} • {formatRelativeTime(ord.orderDate)}
                      </p>
                    </div>

                    {!isReadOnly && (
                      <div className="shrink-0 flex items-center gap-1">
                        {statusLower === 'placed' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onStatusTransition(ord, 'Accepted')}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {busy ? '...' : 'Accept'}
                          </button>
                        )}
                        {statusLower === 'accepted' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onStatusTransition(ord, 'Preparing')}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" />
                            {busy ? '...' : 'Start'}
                          </button>
                        )}
                        {statusLower === 'preparing' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onStatusTransition(ord, 'Ready for Pickup')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {busy ? '...' : 'Ready'}
                          </button>
                        )}
                        {statusLower === 'ready for pickup' && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('canteen-verify')}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Verify Counter
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Inventory & Expiry Alerts */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[var(--primary-color)]" />
              Inventory & Expiry Alerts
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('canteen-inventory')}
              className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer"
            >
              Inventory
            </button>
          </div>

          {inventoryAlerts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              All kitchen ingredients are well stocked.
            </div>
          ) : (
            <div className="space-y-2">
              {inventoryAlerts.slice(0, 6).map((alert) => (
                <div key={`${alert.itemId}-${alert.statusLabel}`} className={`${CANTEEN_UI.subPanel} flex items-center justify-between gap-2`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {alert.ingredientName}
                      </span>
                      <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(alert.statusLabel)}`}>
                        {alert.statusLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Avail: {alert.availableQuantity} {alert.unit} (Min: {alert.reorderLevel})
                    </p>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('canteen-stock-requests')}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold shrink-0 cursor-pointer hover:bg-amber-500/25"
                    >
                      Reorder
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Stock Requisitions */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Send className="w-4 h-4 text-[var(--primary-color)]" />
              Stock Requisitions
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('canteen-stock-requests')}
              className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer"
            >
              All Requests
            </button>
          </div>

          {stockRequests.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
              No stock requisitions submitted yet.
            </div>
          ) : (
            <div className="space-y-2 flex-1">
              {stockRequests.slice(0, 5).map((req) => (
                <div key={req.requestId} className={`${CANTEEN_UI.subPanel} flex items-center justify-between gap-2`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {req.itemName}
                      </span>
                      <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(req.status)}`}>
                        {req.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Qty: {req.requestedQuantity} {req.unit} • {req.urgency}
                    </p>
                  </div>
                  <span className={CANTEEN_UI.codePill}>{req.requestCode}</span>
                </div>
              ))}
            </div>
          )}

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => onNavigateTab('canteen-stock-requests')}
              className={`${CANTEEN_UI.btnPrimary} w-full`}
            >
              <Send className="w-3.5 h-3.5" />
              Submit New Stock Requisition
            </button>
          )}
        </div>
      </div>

      {/* Bottom Row: Top Selling Items & Outlet Sales Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <TrendingUp className="w-4 h-4 text-[var(--primary-color)]" />
            Top Selling Menu Items
          </h3>
          {topSelling.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No order sales recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {topSelling.map((item, idx) => (
                <div key={`${item.menuItemId}-${idx}`} className={`${CANTEEN_UI.subPanel} flex items-center justify-between`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-black flex items-center justify-center">
                      #{idx + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.itemName}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white">{formatInr(item.revenue)}</div>
                    <div className="text-[10px] text-slate-500">{item.quantitySold} sold</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Store className="w-4 h-4 text-[var(--primary-color)]" />
            Outlet Performance Today
          </h3>
          {outletSales.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No canteen outlets configured yet.</p>
          ) : (
            <div className="space-y-2">
              {outletSales.map((out) => (
                <div key={out.outletId} className={`${CANTEEN_UI.subPanel} flex items-center justify-between`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={CANTEEN_UI.codePill}>{out.code}</span>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{out.name}</span>
                    </div>
                    <span className="text-[11px] text-slate-500">{out.ordersCount} orders today • {out.status}</span>
                  </div>
                  <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                    {formatInr(out.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
