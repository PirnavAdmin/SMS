import React, { useMemo, useState } from 'react';
import {
  Search, Play, CheckCircle2, XCircle, Eye, Plus, ShoppingCart,
  Trash2, Loader2, Receipt, X
} from 'lucide-react';
import {
  CanteenLookupsDto,
  CanteenMenuItemDto,
  CanteenOrderDto,
  CanteenOutletDto,
  CanteenSettingsDto,
  createCanteenOrderApi,
  refundCanteenOrderApi,
  updateCanteenOrderStatusApi,
} from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import {
  CANTEEN_UI,
  formatInr,
  formatIstDateTime,
  getOrderStatusBadgeClass,
  isSameIstDay,
  validateCanteenSearchInput,
} from './canteenStyles';

interface CanteenOrderBoardTabProps {
  orders: CanteenOrderDto[];
  menuItems: CanteenMenuItemDto[];
  outlets: CanteenOutletDto[];
  lookups: CanteenLookupsDto | null;
  settings?: CanteenSettingsDto;
  selectedOutletId: string;
  isReadOnly: boolean;
  onRefresh: () => Promise<void>;
}

export const CanteenOrderBoardTab: React.FC<CanteenOrderBoardTabProps> = ({
  orders,
  menuItems,
  outlets,
  lookups,
  settings,
  selectedOutletId: _selectedOutletId,
  isReadOnly,
  onRefresh,
}) => {
  const { addToast } = useToast();

  const [viewMode, setViewMode] = useState<'active' | 'history'>('active');
  const [search, setSearch] = useState('');
  const [searchError, setSearchError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [orderTypeFilter, setOrderTypeFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<'TODAY' | 'WEEK' | 'ALL'>('ALL');

  const [actionId, setActionId] = useState<number | null>(null);
  const [detailOrder, setDetailOrder] = useState<CanteenOrderDto | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CanteenOrderDto | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  // Counter POS Modal State (Canteen Staff Only)
  const [posOpen, setPosOpen] = useState(false);
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [posOutletId, setPosOutletId] = useState<string>('');
  const [posOrderType, setPosOrderType] = useState<'Pickup' | 'Dine-in' | 'Takeaway' | ''>('');
  const [posCustomerRole, setPosCustomerRole] = useState<'Student' | 'Staff' | 'Walk-in' | ''>('');
  const [posSelectedPersonId, setPosSelectedPersonId] = useState('');
  const [posCustomerName, setPosCustomerName] = useState('');
  const [posCustomerPhone, setPosCustomerPhone] = useState('');
  const [posRefNo, setPosRefNo] = useState('');
  const [posDept, setPosDept] = useState('');
  const [posPaymentMethod, setPosPaymentMethod] = useState('');
  const [posNotes, setPosNotes] = useState('');
  const [cart, setCart] = useState<Record<number, number>>({});
  const [posErrors, setPosErrors] = useState<Record<string, string>>({});

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const s = o.status.toLowerCase();
      const isTerminal = s === 'collected' || s === 'completed' || s === 'cancelled' || s === 'refunded';
      if (viewMode === 'active' && isTerminal) return false;
      if (viewMode === 'history' && !isTerminal) return false;

      if (statusFilter !== 'ALL' && o.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (orderTypeFilter !== 'ALL' && o.orderType.toLowerCase() !== orderTypeFilter.toLowerCase()) return false;

      if (dateFilter === 'TODAY' && !isSameIstDay(o.orderDate)) return false;
      if (dateFilter === 'WEEK') {
        const diffDays = (Date.now() - new Date(o.orderDate).getTime()) / 86400000;
        if (diffDays > 7) return false;
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${o.orderCode} ${o.token} ${o.customerName} ${o.referenceNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, viewMode, statusFilter, orderTypeFilter, dateFilter, search]);

  const counts = useMemo(() => ({
    total: orders.length,
    placed: orders.filter((o) => o.status.toLowerCase() === 'placed').length,
    preparing: orders.filter((o) => ['accepted', 'preparing'].includes(o.status.toLowerCase())).length,
    ready: orders.filter((o) => o.status.toLowerCase() === 'ready for pickup').length,
    collected: orders.filter((o) => ['collected', 'completed'].includes(o.status.toLowerCase())).length,
  }), [orders]);

  const handleStatusUpdate = async (order: CanteenOrderDto, nextStatus: string, reason?: string) => {
    if (isReadOnly) return;
    try {
      setActionId(order.orderId);
      await updateCanteenOrderStatusApi(order.orderId, { status: nextStatus, reason });
      addToast('success', 'Order Updated', `${order.token} moved to ${nextStatus}.`);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Update Failed', err?.message || 'Unable to update order status.');
    } finally {
      setActionId(null);
    }
  };

  const handleRefund = async (order: CanteenOrderDto) => {
    if (isReadOnly) return;
    try {
      setActionId(order.orderId);
      await refundCanteenOrderApi(order.orderId);
      addToast('success', 'Order Refunded', `${order.token} marked as Refunded.`);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Refund Failed', err?.message || 'Unable to process refund.');
    } finally {
      setActionId(null);
    }
  };

  const posAvailableMenu = useMemo(() => {
    if (!posOutletId) return [];
    const oid = Number(posOutletId);
    return menuItems.filter(
      (m) => m.status === 'Active' && m.publicationStatus === 'Published' && (!oid || m.outletId === oid)
    );
  }, [menuItems, posOutletId]);

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([idStr, qty]) => {
        const item = menuItems.find((m) => m.menuItemId === Number(idStr));
        return item ? { item, qty, total: item.price * qty } : null;
      })
      .filter(Boolean) as Array<{ item: CanteenMenuItemDto; qty: number; total: number }>;
  }, [cart, menuItems]);

  const cartSubtotal = cartLines.reduce((acc, l) => acc + l.total, 0);

  const enabledPaymentMethods = useMemo(() => {
    const methods: string[] = [];
    if (settings?.allowCash) methods.push('Cash');
    if (settings?.allowUpi) methods.push('UPI');
    if (settings?.allowCards) methods.push('Card');
    if (settings?.allowWallet) methods.push('Wallet');
    return methods;
  }, [settings]);

  const openPosModal = () => {
    setPosOutletId('');
    setPosOrderType('');
    setPosCustomerRole('');
    setPosSelectedPersonId('');
    setPosCustomerName('');
    setPosCustomerPhone('');
    setPosRefNo('');
    setPosDept('');
    setPosPaymentMethod('');
    setPosNotes('');
    setCart({});
    setPosErrors({});
    setPosOpen(true);
  };

  const handleSelectStudentOrStaff = (idStr: string) => {
    setPosSelectedPersonId(idStr);
    if (!idStr) return;
    if (posCustomerRole === 'Student') {
      const s = lookups?.students.find((x) => String(x.studentId) === idStr);
      if (s) {
        setPosCustomerName(s.studentName);
        setPosRefNo(s.rollNumber || s.admissionNumber || '');
        setPosDept(`${s.className} ${s.sectionName}`.trim());
        setPosCustomerPhone(s.phone || '');
        setPosErrors((p) => ({ ...p, customerName: '', quickPerson: '' }));
      }
    } else if (posCustomerRole === 'Staff') {
      const st = lookups?.staff.find((x) => String(x.staffId) === idStr);
      if (st) {
        setPosCustomerName(st.fullName);
        setPosRefNo(st.employeeId || '');
        setPosDept(st.department || st.designation || '');
        setPosCustomerPhone(st.phone || '');
        setPosErrors((p) => ({ ...p, customerName: '', quickPerson: '' }));
      }
    }
  };

  const handlePosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    const errs: Record<string, string> = {};
    const oid = Number(posOutletId);
    if (!posOutletId || !oid) errs.outletId = 'Please select an outlet.';
    if (!posOrderType) errs.orderType = 'Please select an order type.';
    if (!posCustomerRole) errs.customerRole = 'Please select a customer type.';
    if (!posCustomerName.trim() || posCustomerName.trim().length < 2) {
      errs.customerName = 'Please enter customer name (at least 2 characters).';
    }
    if (!posPaymentMethod) errs.paymentMethod = 'Please select a payment method.';
    if (posNotes.trim().length > 200) errs.notes = 'Kitchen notes cannot exceed 200 characters.';
    if (cartLines.length === 0) errs.cart = 'Please select at least one menu item.';

    if (Object.keys(errs).length > 0) {
      setPosErrors(errs);
      return;
    }

    try {
      setPosSubmitting(true);
      const created = await createCanteenOrderApi({
        outletId: oid,
        orderType: posOrderType,
        customerName: posCustomerName.trim(),
        customerRole: posCustomerRole,
        referenceNo: posRefNo.trim() || undefined,
        department: posDept.trim() || undefined,
        customerPhone: posCustomerPhone.trim() || undefined,
        paymentMethod: posPaymentMethod,
        paymentStatus: 'Paid',
        status: 'Accepted',
        notes: posNotes.trim() || undefined,
        items: cartLines.map((l) => ({ menuItemId: l.item.menuItemId, quantity: l.qty })),
      });
      addToast('success', 'Order Placed', `Token ${created.token} (${created.orderCode}) created and queued.`);
      setPosOpen(false);
      setCart({});
      setPosCustomerName('');
      setPosNotes('');
      setPosErrors({});
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Order Failed', err?.message || 'Unable to place order.');
    } finally {
      setPosSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 5 Summary Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Orders', value: counts.total },
          { label: 'New Orders', value: counts.placed },
          { label: 'In Kitchen', value: counts.preparing },
          { label: 'Ready Counter', value: counts.ready },
          { label: 'Collected', value: counts.collected },
        ].map((s) => (
          <div key={s.label} className={CANTEEN_UI.panel}>
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {s.label}
            </p>
            <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Controls & Filters */}
      <div className={`${CANTEEN_UI.panel} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className={CANTEEN_UI.subTabBar}>
            <button
              type="button"
              onClick={() => setViewMode('active')}
              className={CANTEEN_UI.subTabBtn(viewMode === 'active')}
            >
              Active Queue
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={CANTEEN_UI.subTabBtn(viewMode === 'history')}
            >
              Completed / History
            </button>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              onClick={openPosModal}
              className={CANTEEN_UI.btnPrimary}
            >
              <Plus className="w-3.5 h-3.5" />
              New Counter Order (POS)
            </button>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-start justify-between gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          <div className="w-full md:w-72">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-skip-global-validation="true"
                value={search}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearch(val);
                  setSearchError(validateCanteenSearchInput(val));
                }}
                placeholder="Token, Order ID, Customer..."
                className={`${CANTEEN_UI.searchInput} ${searchError ? CANTEEN_UI.inputError : ''}`}
              />
            </div>
            {searchError && <p className={CANTEEN_UI.fieldError}>{searchError}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className={CANTEEN_UI.filterSelect}
            >
              <option value="ALL">All Dates</option>
              <option value="TODAY">Today (IST)</option>
              <option value="WEEK">Last 7 Days</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={CANTEEN_UI.filterSelect}
            >
              <option value="ALL">All Statuses</option>
              <option value="Placed">Placed</option>
              <option value="Accepted">Accepted</option>
              <option value="Preparing">Preparing</option>
              <option value="Ready for Pickup">Ready for Pickup</option>
              <option value="Collected">Collected</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              value={orderTypeFilter}
              onChange={(e) => setOrderTypeFilter(e.target.value)}
              className={CANTEEN_UI.filterSelect}
            >
              <option value="ALL">All Types</option>
              <option value="Pickup">Pickup</option>
              <option value="Dine-in">Dine-in</option>
              <option value="Takeaway">Takeaway</option>
            </select>
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className={CANTEEN_UI.tableWrapper}>
        <div className="overflow-x-auto">
          <table className={CANTEEN_UI.table}>
            <thead>
              <tr className={CANTEEN_UI.theadTr}>
                <th className={CANTEEN_UI.th}>Token & Code</th>
                <th className={CANTEEN_UI.th}>Customer</th>
                <th className={CANTEEN_UI.th}>Items</th>
                <th className={CANTEEN_UI.th}>Type / Payment</th>
                <th className={CANTEEN_UI.th}>Total</th>
                <th className={CANTEEN_UI.th}>Status</th>
                <th className={`${CANTEEN_UI.th} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className={CANTEEN_UI.tbody}>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                    No matching orders found.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const busy = actionId === ord.orderId;
                  const s = ord.status.toLowerCase();
                  return (
                    <tr key={ord.orderId} className={CANTEEN_UI.tr}>
                      <td className={CANTEEN_UI.td}>
                        <div className="flex items-center gap-1.5">
                          <span className={CANTEEN_UI.codePill}>{ord.token}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">{ord.orderCode}</div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div className="font-bold text-slate-900 dark:text-white">{ord.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          {ord.customerRole}{ord.referenceNo ? ` • ${ord.referenceNo}` : ''}
                        </div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div className="max-w-xs truncate font-semibold">
                          {ord.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')}
                        </div>
                        {ord.notes && (
                          <div className="text-[10.5px] text-amber-600 dark:text-amber-400 truncate max-w-xs">
                            Note: {ord.notes}
                          </div>
                        )}
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div>{ord.orderType}</div>
                        <div className="text-[11px] text-slate-500">
                          {ord.paymentMethod} ({ord.paymentStatus})
                        </div>
                      </td>
                      <td className={`${CANTEEN_UI.td} font-black text-slate-900 dark:text-white`}>
                        {formatInr(ord.totalAmount)}
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <span className={`${CANTEEN_UI.badgeBase} ${getOrderStatusBadgeClass(ord.status)}`}>
                          {ord.status}
                        </span>
                      </td>
                      <td className={`${CANTEEN_UI.td} text-right`}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(ord)}
                            className={CANTEEN_UI.iconBtnView}
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {!isReadOnly && s === 'placed' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(ord, 'Accepted')}
                              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Accept'}
                            </button>
                          )}

                          {!isReadOnly && s === 'accepted' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(ord, 'Preparing')}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                              Prepare
                            </button>
                          )}

                          {!isReadOnly && s === 'preparing' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(ord, 'Ready for Pickup')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                              Ready
                            </button>
                          )}

                          {!isReadOnly && s === 'ready for pickup' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(ord, 'Collected', 'Counter handover completed')}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Collect'}
                            </button>
                          )}

                          {!isReadOnly && ['placed', 'accepted', 'preparing', 'ready for pickup'].includes(s) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setCancelTarget(ord);
                                setCancelReason('');
                              }}
                              className={CANTEEN_UI.iconBtnDelete}
                              title="Cancel / Reject Order"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {!isReadOnly && s === 'cancelled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRefund(ord)}
                              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details / Receipt Modal */}
      {detailOrder && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => setDetailOrder(null)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-lg`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>
                  Order Receipt • {detailOrder.token}
                </h3>
                <p className={CANTEEN_UI.modalSubtitle}>
                  {detailOrder.orderCode} • {formatIstDateTime(detailOrder.orderDate)}
                </p>
              </div>
              <button type="button" onClick={() => setDetailOrder(null)} className={CANTEEN_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className={CANTEEN_UI.modalBody}>
              <div className={`${CANTEEN_UI.subPanel} flex justify-between items-center`}>
                <div>
                  <div className="font-extrabold text-slate-900 dark:text-white">{detailOrder.customerName}</div>
                  <div className="text-[11px] text-slate-500">
                    {detailOrder.customerRole} {detailOrder.department ? `• ${detailOrder.department}` : ''}
                  </div>
                </div>
                <span className={`${CANTEEN_UI.badgeBase} ${getOrderStatusBadgeClass(detailOrder.status)}`}>
                  {detailOrder.status}
                </span>
              </div>

              <div className="space-y-1.5">
                {detailOrder.items.map((it) => (
                  <div key={it.orderItemId} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span>{it.quantity} × {it.itemName}</span>
                    <span className="font-bold">{formatInr(it.totalPrice)}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span>{formatInr(detailOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>GST / Tax</span>
                  <span>{formatInr(detailOrder.taxAmount)}</span>
                </div>
                {detailOrder.packagingFee > 0 && (
                  <div className="flex justify-between text-slate-500">
                    <span>Packaging Fee</span>
                    <span>{formatInr(detailOrder.packagingFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black text-slate-900 dark:text-white pt-1">
                  <span>Total ({detailOrder.paymentMethod})</span>
                  <span>{formatInr(detailOrder.totalAmount)}</span>
                </div>
              </div>

              {detailOrder.timeline && detailOrder.timeline.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <p className={CANTEEN_UI.groupLabel}>Order Timeline</p>
                  {detailOrder.timeline.map((t, i) => (
                    <div key={i} className="text-[11px] flex justify-between text-slate-500">
                      <span><strong>{t.status}</strong> — {t.note || ''} ({t.operatorName || 'System'})</span>
                      <span>{formatIstDateTime(t.timestamp)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className={CANTEEN_UI.modalFooter}>
              <button type="button" onClick={() => setDetailOrder(null)} className={`${CANTEEN_UI.btnSecondary} m-4`}>
                <Receipt className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelTarget && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !actionId && setCancelTarget(null)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>Cancel Order {cancelTarget.token}</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Menu item capacity will automatically be restored.</p>
              </div>
              <button type="button" onClick={() => { setCancelTarget(null); setCancelError(''); }} className={CANTEEN_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className={CANTEEN_UI.modalBody}>
              <div>
                <label className={CANTEEN_UI.label}>Reason for Cancellation <span className="text-red-500">*</span></label>
                <textarea
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    if (e.target.value.trim().length >= 3) setCancelError('');
                  }}
                  placeholder="e.g., Item out of stock / Customer request"
                  className={`${CANTEEN_UI.input} ${cancelError ? CANTEEN_UI.inputError : ''}`}
                />
                {cancelError && <p className={CANTEEN_UI.fieldError}>{cancelError}</p>}
              </div>
            </div>
            <div className={`${CANTEEN_UI.modalFooter} px-5 pb-4`}>
              <button type="button" onClick={() => { setCancelTarget(null); setCancelError(''); }} className={CANTEEN_UI.btnSecondary}>
                Back
              </button>
              <button
                type="button"
                disabled={actionId === cancelTarget.orderId}
                onClick={async () => {
                  const trimmed = cancelReason.trim();
                  if (trimmed.length < 3) {
                    setCancelError('Please enter a cancellation reason (at least 3 characters).');
                    return;
                  }
                  setCancelError('');
                  await handleStatusUpdate(cancelTarget, 'Cancelled', trimmed);
                  setCancelTarget(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {actionId === cancelTarget.orderId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Counter POS Modal */}
      {posOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !posSubmitting && setPosOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-4xl`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>New Counter Order (POS)</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Select customer & menu items to queue immediately in KDS.</p>
              </div>
              <button type="button" onClick={() => !posSubmitting && setPosOpen(false)} className={CANTEEN_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form noValidate onSubmit={handlePosSubmit} className={CANTEEN_UI.modalBody}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left: Menu Selection */}
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={CANTEEN_UI.label}>Outlet <span className="text-red-500">*</span></label>
                      <select
                        value={posOutletId}
                        onChange={(e) => {
                          setPosOutletId(e.target.value);
                          setCart({});
                          setPosErrors((p) => ({ ...p, outletId: '' }));
                        }}
                        className={`${CANTEEN_UI.select} ${posErrors.outletId ? CANTEEN_UI.inputError : ''}`}
                      >
                        <option value="">Select Outlet</option>
                        {outlets.map((o) => (
                          <option key={o.outletId} value={o.outletId}>{o.name}</option>
                        ))}
                      </select>
                      {posErrors.outletId && <p className={CANTEEN_UI.fieldError}>{posErrors.outletId}</p>}
                    </div>
                    <div>
                      <label className={CANTEEN_UI.label}>Order Type <span className="text-red-500">*</span></label>
                      <select
                        value={posOrderType}
                        onChange={(e) => {
                          setPosOrderType(e.target.value as any);
                          setPosErrors((p) => ({ ...p, orderType: '' }));
                        }}
                        className={`${CANTEEN_UI.select} ${posErrors.orderType ? CANTEEN_UI.inputError : ''}`}
                      >
                        <option value="">Select Order Type</option>
                        <option value="Pickup">Pickup</option>
                        <option value="Dine-in">Dine-in</option>
                        <option value="Takeaway">Takeaway</option>
                      </select>
                      {posErrors.orderType && <p className={CANTEEN_UI.fieldError}>{posErrors.orderType}</p>}
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {!posOutletId ? (
                      <div className="p-6 text-center text-xs text-slate-400 border border-dashed rounded-2xl">
                        Select an outlet above to load available menu items.
                      </div>
                    ) : posAvailableMenu.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 border border-dashed rounded-2xl">
                        No published active menu items available for this outlet.
                      </div>
                    ) : (
                      posAvailableMenu.map((item) => {
                        const qty = cart[item.menuItemId] || 0;
                        return (
                          <div key={item.menuItemId} className={`${CANTEEN_UI.subPanel} flex items-center justify-between gap-2`}>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{item.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {formatInr(item.price)} • {item.foodType} • Left: {item.remainingCapacity}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setCart((p) => ({ ...p, [item.menuItemId]: Math.max(0, (p[item.menuItemId] || 0) - 1) }))}
                                className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-700 font-bold text-xs cursor-pointer"
                              >
                                -
                              </button>
                              <span className="w-6 text-center font-black text-xs">{qty}</span>
                              <button
                                type="button"
                                disabled={item.remainingCapacity <= qty}
                                onClick={() => {
                                  setCart((p) => ({ ...p, [item.menuItemId]: (p[item.menuItemId] || 0) + 1 }));
                                  setPosErrors((p) => ({ ...p, cart: '' }));
                                }}
                                className="w-6 h-6 rounded-lg bg-sky-600 text-white font-bold text-xs cursor-pointer disabled:opacity-40"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right: Customer & Cart Summary */}
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={CANTEEN_UI.label}>Customer Type <span className="text-red-500">*</span></label>
                      <select
                        value={posCustomerRole}
                        onChange={(e) => {
                          const nextRole = e.target.value as any;
                          setPosCustomerRole(nextRole);
                          setPosSelectedPersonId('');
                          if (nextRole === 'Walk-in' || !nextRole) {
                            setPosRefNo('');
                            setPosDept('');
                          }
                          setPosErrors((p) => ({ ...p, customerRole: '' }));
                        }}
                        className={`${CANTEEN_UI.select} ${posErrors.customerRole ? CANTEEN_UI.inputError : ''}`}
                      >
                        <option value="">Select Customer Type</option>
                        <option value="Student">Student</option>
                        <option value="Staff">Staff</option>
                        <option value="Walk-in">Walk-in</option>
                      </select>
                      {posErrors.customerRole && <p className={CANTEEN_UI.fieldError}>{posErrors.customerRole}</p>}
                    </div>
                    {(posCustomerRole === 'Student' || posCustomerRole === 'Staff') && (
                      <div>
                        <label className={CANTEEN_UI.label}>Quick Select {posCustomerRole}</label>
                        <select
                          value={posSelectedPersonId}
                          onChange={(e) => handleSelectStudentOrStaff(e.target.value)}
                          className={CANTEEN_UI.select}
                        >
                          <option value="">Select {posCustomerRole}</option>
                          {posCustomerRole === 'Student'
                            ? lookups?.students.map((s) => (
                                <option key={s.studentId} value={s.studentId}>
                                  {s.studentName} ({s.rollNumber || s.className})
                                </option>
                              ))
                            : lookups?.staff.map((s) => (
                                <option key={s.staffId} value={s.staffId}>
                                  {s.fullName} ({s.designation || s.employeeId})
                                </option>
                              ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={CANTEEN_UI.label}>Customer Name <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        value={posCustomerName}
                        onChange={(e) => {
                          setPosCustomerName(e.target.value);
                          setPosErrors((p) => ({ ...p, customerName: '' }));
                        }}
                        className={`${CANTEEN_UI.input} ${posErrors.customerName ? CANTEEN_UI.inputError : ''}`}
                        placeholder="Full name"
                      />
                      {posErrors.customerName && <p className={CANTEEN_UI.fieldError}>{posErrors.customerName}</p>}
                    </div>
                    <div>
                      <label className={CANTEEN_UI.label}>Payment Method <span className="text-red-500">*</span></label>
                      <select
                        value={posPaymentMethod}
                        onChange={(e) => {
                          setPosPaymentMethod(e.target.value);
                          setPosErrors((p) => ({ ...p, paymentMethod: '' }));
                        }}
                        disabled={enabledPaymentMethods.length === 0}
                        className={`${CANTEEN_UI.select} ${posErrors.paymentMethod ? CANTEEN_UI.inputError : ''}`}
                      >
                        <option value="">
                          {enabledPaymentMethods.length === 0 ? 'Configure in Outlets & Settings' : 'Select Payment Method'}
                        </option>
                        {enabledPaymentMethods.map((method) => (
                          <option key={method} value={method}>{method}</option>
                        ))}
                      </select>
                      {enabledPaymentMethods.length === 0 && !posErrors.paymentMethod && (
                        <p className="text-[10.5px] font-semibold text-amber-600 dark:text-amber-400 mt-1">
                          Enable payment methods under Outlets &amp; Settings first.
                        </p>
                      )}
                      {posErrors.paymentMethod && <p className={CANTEEN_UI.fieldError}>{posErrors.paymentMethod}</p>}
                    </div>
                  </div>

                  <div>
                    <label className={CANTEEN_UI.label}>Kitchen Notes</label>
                    <input
                      type="text"
                      value={posNotes}
                      onChange={(e) => {
                        setPosNotes(e.target.value);
                        setPosErrors((p) => ({ ...p, notes: '' }));
                      }}
                      placeholder="e.g., Less spicy, No onion"
                      className={`${CANTEEN_UI.input} ${posErrors.notes ? CANTEEN_UI.inputError : ''}`}
                    />
                    {posErrors.notes && <p className={CANTEEN_UI.fieldError}>{posErrors.notes}</p>}
                  </div>

                  <div className={`${CANTEEN_UI.subPanel} ${posErrors.cart ? CANTEEN_UI.inputError : ''}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-extrabold text-xs flex items-center gap-1.5">
                        <ShoppingCart className="w-3.5 h-3.5 text-sky-500" />
                        Cart ({cartLines.length} items)
                      </span>
                      {cartLines.length > 0 && (
                        <button type="button" onClick={() => setCart({})} className="text-[11px] text-rose-500 hover:underline flex items-center gap-1 cursor-pointer">
                          <Trash2 className="w-3 h-3" /> Clear
                        </button>
                      )}
                    </div>
                    {cartLines.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Select items from the menu list.</p>
                    ) : (
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {cartLines.map((l) => (
                          <div key={l.item.menuItemId} className="flex justify-between text-[11px]">
                            <span>{l.qty}× {l.item.name}</span>
                            <span className="font-bold">{formatInr(l.total)}</span>
                          </div>
                        ))}
                        <div className="flex justify-between text-xs font-black pt-1.5 border-t border-slate-200 dark:border-slate-700">
                          <span>Subtotal (GST calculated on submit)</span>
                          <span>{formatInr(cartSubtotal)}</span>
                        </div>
                      </div>
                    )}
                    {posErrors.cart && <p className={CANTEEN_UI.fieldError}>{posErrors.cart}</p>}
                  </div>
                </div>
              </div>

              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={posSubmitting} onClick={() => setPosOpen(false)} className={CANTEEN_UI.btnSecondary}>
                  Cancel
                </button>
                <button type="submit" disabled={posSubmitting} className={CANTEEN_UI.btnPrimary}>
                  {posSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {posSubmitting ? 'Creating Order...' : 'Place & Queue Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
