import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, ClipboardList, Flame, QrCode, UtensilsCrossed, Boxes,
  AlertTriangle, Store, BarChart3, RefreshCw, Eye, BellRing
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import {
  CanteenCategoryDto,
  CanteenDashboardDto,
  CanteenFeedbackDto,
  CanteenInventoryItemDto,
  CanteenLookupsDto,
  CanteenMenuItemDto,
  CanteenOrderDto,
  CanteenOutletDto,
  CanteenSettingsDto,
  CanteenStockMovementDto,
  CanteenStockRequestDto,
  fetchCanteenBatchesApi,
  fetchCanteenCapabilitiesApi,
  fetchCanteenDashboardApi,
  fetchCanteenFeedbackApi,
  fetchCanteenInventoryApi,
  fetchCanteenLedgerApi,
  fetchCanteenLookupsApi,
  fetchCanteenMenuApi,
  fetchCanteenOrdersApi,
  fetchCanteenSettingsApi,
  fetchCanteenStockRequestsApi,
  updateCanteenOrderStatusApi,
} from '../../../api/canteen';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { CANTEEN_UI } from './canteenStyles';
import { CanteenDashboardTab } from './CanteenDashboardTab';
import { CanteenOrderBoardTab } from './CanteenOrderBoardTab';
import { CanteenKitchenKdsTab } from './CanteenKitchenKdsTab';
import { CanteenVerifyPickupTab } from './CanteenVerifyPickupTab';
import { CanteenMenuTab } from './CanteenMenuTab';
import { CanteenInventoryTab } from './CanteenInventoryTab';
import { CanteenOutletsAndReportsTab } from './CanteenOutletsAndReportsTab';

export interface CanteenViewProps {
  initialTab?: string;
  onTabChange?: (tabId: string) => void;
}

const CANTEEN_TABS = [
  { id: 'canteen-dashboard', label: 'Canteen Dashboard', icon: LayoutDashboard },
  { id: 'canteen-orders', label: 'Order Management', icon: ClipboardList },
  { id: 'canteen-kitchen', label: 'Kitchen Display (KDS)', icon: Flame },
  { id: 'canteen-verify', label: 'Verify Pickup', icon: QrCode },
  { id: 'canteen-menu', label: 'Menu & Categories', icon: UtensilsCrossed },
  { id: 'canteen-inventory', label: 'Inventory & Expiry', icon: Boxes },
  { id: 'canteen-stock-requests', label: 'Stock Requisitions', icon: AlertTriangle },
  { id: 'canteen-outlets', label: 'Outlets & Settings', icon: Store },
  { id: 'canteen-reports', label: 'Reports & Feedback', icon: BarChart3 },
] as const;

export const CanteenView: React.FC<CanteenViewProps> = ({ initialTab, onTabChange }) => {
  const { user, role, selectedBranch } = useAuth();
  const { addToast } = useToast();

  const normalizeTab = (raw?: string): string => {
    if (!raw || raw === 'canteen') return 'canteen-dashboard';
    if (raw === 'canteen-categories') return 'canteen-menu';
    if (raw === 'canteen-expiry') return 'canteen-inventory';
    if (raw === 'canteen-settings') return 'canteen-outlets';
    if (raw === 'canteen-feedback') return 'canteen-reports';
    if (CANTEEN_TABS.some((t) => t.id === raw)) return raw;
    return 'canteen-dashboard';
  };

  const [activeTab, setActiveTab] = useState<string>(() => normalizeTab(initialTab));
  const [selectedOutletId, setSelectedOutletId] = useState<string>('ALL');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  const [canManage, setCanManage] = useState<boolean>(() => {
    const combined = `${role || ''} ${user?.role || ''} ${user?.designation || ''} ${user?.department || ''}`.toLowerCase();
    return combined.includes('canteen') || combined.includes('cafeteria') || combined.includes('kitchen') || combined.includes('chef');
  });

  const [lookups, setLookups] = useState<CanteenLookupsDto | null>(null);
  const [dashboard, setDashboard] = useState<CanteenDashboardDto | null>(null);
  const [orders, setOrders] = useState<CanteenOrderDto[]>([]);
  const [menuItems, setMenuItems] = useState<CanteenMenuItemDto[]>([]);
  const [inventory, setInventory] = useState<CanteenInventoryItemDto[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [ledger, setLedger] = useState<CanteenStockMovementDto[]>([]);
  const [stockRequests, setStockRequests] = useState<CanteenStockRequestDto[]>([]);
  const [feedback, setFeedback] = useState<CanteenFeedbackDto[]>([]);
  const [settings, setSettings] = useState<CanteenSettingsDto>({
    gstPercentage: 0,
    packagingFee: 0,
    autoExpireUnpaidMinutes: 0,
    pickupHoldMinutes: 0,
    cancellationPolicy: '',
    allowUpi: false,
    allowCards: false,
    allowWallet: false,
    allowCash: false,
  });

  // Track newly accepted orders for floating live notification banner
  const knownAcceptedIdsRef = useRef<Set<number>>(new Set());
  const [incomingAlertOrder, setIncomingAlertOrder] = useState<CanteenOrderDto | null>(null);

  useEffect(() => {
    setActiveTab(normalizeTab(initialTab));
  }, [initialTab]);

  const activeBranch = selectedBranch || '';

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const outletParam = selectedOutletId !== 'ALL' ? selectedOutletId : undefined;
    try {
      const [
        capRes,
        lkRes,
        dashRes,
        ordRes,
        menuRes,
        invRes,
        batchRes,
        ledgerRes,
        reqRes,
        fbRes,
        cfgRes,
      ] = await Promise.all([
        fetchCanteenCapabilitiesApi().catch(() => null),
        fetchCanteenLookupsApi(activeBranch),
        fetchCanteenDashboardApi({ outletId: outletParam, branch: activeBranch }),
        fetchCanteenOrdersApi({ outletId: outletParam, branch: activeBranch }),
        fetchCanteenMenuApi({ outletId: outletParam, branch: activeBranch }),
        fetchCanteenInventoryApi({ outletId: outletParam, branch: activeBranch }),
        fetchCanteenBatchesApi({ outletId: outletParam, maxDays: 14, branch: activeBranch }),
        fetchCanteenLedgerApi({ outletId: outletParam, branch: activeBranch }),
        fetchCanteenStockRequestsApi({ outletId: outletParam, branch: activeBranch }),
        fetchCanteenFeedbackApi({ branch: activeBranch }),
        fetchCanteenSettingsApi({ outletId: outletParam, branch: activeBranch }),
      ]);

      if (capRes && typeof capRes.canManage === 'boolean') {
        setCanManage(capRes.canManage);
      } else if (typeof dashRes?.canManage === 'boolean') {
        setCanManage(dashRes.canManage);
      }

      setLookups(lkRes);
      setDashboard(dashRes);
      const nextOrders = Array.isArray(ordRes) ? ordRes : [];
      setOrders(nextOrders);
      setMenuItems(Array.isArray(menuRes) ? menuRes : []);
      setInventory(Array.isArray(invRes) ? invRes : []);
      setBatches(Array.isArray(batchRes) ? batchRes : []);
      setLedger(Array.isArray(ledgerRes) ? ledgerRes : []);
      setStockRequests(Array.isArray(reqRes) ? reqRes : []);
      setFeedback(Array.isArray(fbRes) ? fbRes : []);
      if (cfgRes) setSettings(cfgRes);

      // Detect newly queued Accepted orders after initial load
      if (silent && knownAcceptedIdsRef.current.size > 0) {
        const fresh = nextOrders.find(
          (o) => o.status === 'Accepted' && !knownAcceptedIdsRef.current.has(o.orderId)
        );
        if (fresh) {
          setIncomingAlertOrder(fresh);
        }
      }
      knownAcceptedIdsRef.current = new Set(
        nextOrders.filter((o) => o.status === 'Accepted').map((o) => o.orderId)
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to load Canteen Management data.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [activeBranch, selectedOutletId]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  // Live 6s queue polling while viewing Dashboard / Orders / KDS
  useEffect(() => {
    if (!['canteen-dashboard', 'canteen-orders', 'canteen-kitchen'].includes(activeTab)) return;
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadAll(true);
      }
    }, 6000);
    return () => clearInterval(id);
  }, [activeTab, loadAll]);

  const isReadOnly = !canManage;

  const outlets: CanteenOutletDto[] = useMemo(() => lookups?.outlets || [], [lookups]);
  const categories: CanteenCategoryDto[] = useMemo(() => lookups?.categories || [], [lookups]);

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    onTabChange?.(tabId);
  };

  const handleDashboardTransition = async (order: CanteenOrderDto, nextStatus: string) => {
    if (isReadOnly) return;
    try {
      setActionLoadingId(order.orderId);
      await updateCanteenOrderStatusApi(order.orderId, { status: nextStatus });
      addToast('success', 'Order Updated', `${order.token} moved to ${nextStatus}.`);
      await loadAll(true);
    } catch (err: any) {
      addToast('error', 'Action Failed', err?.message || 'Unable to transition order.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const activeInventorySection =
    initialTab === 'canteen-expiry'
      ? 'expiry'
      : activeTab === 'canteen-stock-requests'
      ? 'requests'
      : 'stock';

  const currentTabMeta =
    CANTEEN_TABS.find((t) => t.id === activeTab) || CANTEEN_TABS[0];
  const ActiveHeadingIcon = currentTabMeta.icon;

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Body Heading matching active Sidebar module */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200/60 dark:border-slate-800 bg-gradient-to-r from-sky-50/70 to-white dark:from-slate-900 dark:to-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <ActiveHeadingIcon className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {currentTabMeta.label}
          </h1>

          {isReadOnly && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800">
              <Eye className="w-3.5 h-3.5" />
              Admin View-Only Access
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-[var(--primary-color)] focus:ring-2 focus:ring-[var(--primary-color)]/20 cursor-pointer transition"
          >
            <option value="ALL">All Canteen Outlets</option>
            {outlets.map((o) => (
              <option key={o.outletId} value={String(o.outletId)}>{o.name}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadAll(false)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[var(--primary-color)] hover:text-[var(--primary-color)] active:ring-2 active:ring-[var(--primary-color)]/20 text-slate-700 dark:text-slate-200 px-3.5 py-2 text-xs font-semibold shadow-xs cursor-pointer transition"
          >
            <RefreshCw className={`h-4 w-4 text-[var(--primary-color)] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live New Order Notification Card (Canteen Staff) */}
      {incomingAlertOrder && !isReadOnly && (
        <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/70 border border-sky-300 dark:border-sky-800 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-3">
            <BellRing className="w-5 h-5 text-sky-600 animate-bounce shrink-0" />
            <div className="text-xs">
              <strong className="text-slate-900 dark:text-white">
                New Order Queued: {incomingAlertOrder.token} ({incomingAlertOrder.customerName})
              </strong>
              <p className="text-slate-600 dark:text-slate-300">
                {incomingAlertOrder.items.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIncomingAlertOrder(null);
                handleSelectTab('canteen-kitchen');
              }}
              className={CANTEEN_UI.btnPrimary}
            >
              Open KDS
            </button>
            <button
              type="button"
              onClick={() => setIncomingAlertOrder(null)}
              className={CANTEEN_UI.btnSecondary}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {error && <div className={CANTEEN_UI.formError}>{error}</div>}

      {loading && !dashboard ? (
        <LoadingSpinner fullPage text="Loading Canteen Operations..." />
      ) : (
        <>
          {activeTab === 'canteen-dashboard' && (
            <CanteenDashboardTab
              dashboard={dashboard}
              loading={loading}
              isReadOnly={isReadOnly}
              actionLoadingId={actionLoadingId}
              onNavigateTab={handleSelectTab}
              onStatusTransition={handleDashboardTransition}
            />
          )}

          {activeTab === 'canteen-orders' && (
            <CanteenOrderBoardTab
              orders={orders}
              menuItems={menuItems}
              outlets={outlets}
              lookups={lookups}
              settings={settings}
              selectedOutletId={selectedOutletId}
              isReadOnly={isReadOnly}
              onRefresh={() => loadAll(true)}
            />
          )}

          {activeTab === 'canteen-kitchen' && (
            <CanteenKitchenKdsTab
              orders={orders}
              categories={categories}
              menuItems={menuItems}
              isReadOnly={isReadOnly}
              onRefresh={() => loadAll(true)}
            />
          )}

          {activeTab === 'canteen-verify' && (
            <CanteenVerifyPickupTab
              orders={orders}
              branch={activeBranch}
              isReadOnly={isReadOnly}
              onRefresh={() => loadAll(true)}
            />
          )}

          {activeTab === 'canteen-menu' && (
            <CanteenMenuTab
              menuItems={menuItems}
              categories={categories}
              outlets={outlets}
              selectedOutletId={selectedOutletId}
              branch={activeBranch}
              isReadOnly={isReadOnly}
              onRefresh={() => loadAll(true)}
            />
          )}

          {(activeTab === 'canteen-inventory' || activeTab === 'canteen-stock-requests') && (
            <CanteenInventoryTab
              initialSection={activeInventorySection}
              inventory={inventory}
              batches={batches}
              ledger={ledger}
              stockRequests={stockRequests}
              outlets={outlets}
              selectedOutletId={selectedOutletId}
              branch={activeBranch}
              isReadOnly={isReadOnly}
              onRefresh={() => loadAll(true)}
            />
          )}

          {(activeTab === 'canteen-outlets' || activeTab === 'canteen-reports') && (
            <CanteenOutletsAndReportsTab
              mode={activeTab === 'canteen-outlets' ? 'outlets' : 'reports'}
              outlets={outlets}
              feedback={feedback}
              settings={settings}
              selectedOutletId={selectedOutletId}
              branch={activeBranch}
              isReadOnly={isReadOnly}
              onRefresh={() => loadAll(true)}
            />
          )}
        </>
      )}
    </div>
  );
};
