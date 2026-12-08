import React, { useMemo, useState } from 'react';
import { QrCode, Search, CheckCircle2, XCircle, Loader2, User, CreditCard, ShoppingBag } from 'lucide-react';
import { CanteenOrderDto, updateCanteenOrderStatusApi, verifyCanteenPickupApi } from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import {
  CANTEEN_UI,
  formatInr,
  formatIstTime,
  getOrderStatusBadgeClass,
  validateCanteenSearchInput,
} from './canteenStyles';

interface CanteenVerifyPickupTabProps {
  orders: CanteenOrderDto[];
  branch?: string;
  isReadOnly: boolean;
  onRefresh: () => Promise<void>;
}

export const CanteenVerifyPickupTab: React.FC<CanteenVerifyPickupTabProps> = ({
  orders,
  branch,
  isReadOnly,
  onRefresh,
}) => {
  const { addToast } = useToast();
  const [tokenInput, setTokenInput] = useState('');
  const [verifiedOrder, setVerifiedOrder] = useState<CanteenOrderDto | null>(null);
  const [searchError, setSearchError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isHandoverBusy, setIsHandoverBusy] = useState(false);
  const [handoverSuccess, setHandoverSuccess] = useState(false);

  const readyOrders = useMemo(
    () => orders.filter((o) => o.status.toLowerCase() === 'ready for pickup'),
    [orders]
  );

  const handleVerify = async (e?: React.FormEvent, explicitToken?: string) => {
    e?.preventDefault();
    const q = (explicitToken ?? tokenInput).trim();
    const fmtErr = validateCanteenSearchInput(q);
    if (!q) {
      setSearchError('Enter a counter token (e.g. T-101) or Order Code.');
      setVerifiedOrder(null);
      return;
    }
    if (fmtErr) {
      setSearchError(fmtErr);
      setVerifiedOrder(null);
      return;
    }
    if (q.length < 2) {
      setSearchError('Enter at least 2 characters for token or order code.');
      setVerifiedOrder(null);
      return;
    }

    try {
      setIsSearching(true);
      setSearchError('');
      setHandoverSuccess(false);
      const match = await verifyCanteenPickupApi({ token: q, branch });
      setVerifiedOrder(match);
    } catch (err: any) {
      setSearchError(err?.message || 'No matching order found.');
      setVerifiedOrder(null);
    } finally {
      setIsSearching(false);
    }
  };

  const handleConfirmHandover = async () => {
    if (isReadOnly || !verifiedOrder) return;
    try {
      setIsHandoverBusy(true);
      const updated = await updateCanteenOrderStatusApi(verifiedOrder.orderId, {
        status: 'Collected',
        note: 'Verified and handed over at pickup counter',
      });
      setVerifiedOrder(updated);
      setHandoverSuccess(true);
      addToast('success', 'Pickup Verified', `Order ${updated.token} handed over & marked Collected.`);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Handover Failed', err?.message || 'Unable to complete handover.');
    } finally {
      setIsHandoverBusy(false);
    }
  };

  const statusLower = (verifiedOrder?.status || '').toLowerCase();
  const isCompleted = statusLower === 'collected' || statusLower === 'completed';
  const isCancelled = statusLower === 'cancelled' || statusLower === 'refunded';
  const isReady = statusLower === 'ready for pickup';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Token Lookup & Ready Queue */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800 flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className={CANTEEN_UI.sectionTitle}>Counter Pickup & Token Verification</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verify token/QR, confirm payment settlement, prevent duplicate pickup, and complete handover.
              </p>
            </div>
          </div>

          <form noValidate onSubmit={(e) => handleVerify(e)} className="flex flex-col sm:flex-row sm:items-start gap-2">
            <div className="flex-1 min-w-0">
              <div className="relative">
                <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-skip-global-validation="true"
                  value={tokenInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTokenInput(val);
                    setSearchError(validateCanteenSearchInput(val));
                  }}
                  placeholder="Scan QR or enter Counter Token (e.g. T-101)"
                  className={`${CANTEEN_UI.searchInput} h-10 bg-white dark:bg-slate-800 ${searchError ? CANTEEN_UI.inputError : ''}`}
                />
              </div>
              {searchError && <p className={CANTEEN_UI.fieldError}>{searchError}</p>}
            </div>
            <button type="submit" disabled={isSearching} className={`${CANTEEN_UI.btnPrimary} h-10 px-4 shrink-0`}>
              {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {isSearching ? 'Checking...' : 'Verify Token'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className={CANTEEN_UI.groupLabel}>Ready at Counter Now</p>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {readyOrders.length} {readyOrders.length === 1 ? 'order' : 'orders'}
              </span>
            </div>

            {readyOrders.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {readyOrders.map((ord) => (
                  <button
                    key={ord.orderId}
                    type="button"
                    onClick={() => {
                      setTokenInput(ord.token);
                      setVerifiedOrder(ord);
                      setSearchError('');
                      setHandoverSuccess(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      verifiedOrder?.orderId === ord.orderId
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 hover:border-sky-400'
                    }`}
                  >
                    <span>{ord.token}</span>
                    <span className="text-[11px] opacity-70">({ord.customerName.split(' ')[0]})</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 font-medium">
                No orders currently waiting at the pickup counter. Enter a token or order code above to verify any order.
              </div>
            )}
          </div>
        </div>

        {/* Right: Verification Summary / Handover Card */}
        <div className="lg:col-span-7">
          {verifiedOrder ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3 bg-slate-50/60 dark:bg-slate-800/40">
                <div className="flex items-center gap-3">
                  <span className="px-3 py-1.5 rounded-xl bg-sky-600 text-white font-black text-sm">
                    {verifiedOrder.token}
                  </span>
                  <div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">{verifiedOrder.orderCode}</div>
                    <div className="text-xs text-slate-500">{verifiedOrder.outletName}</div>
                  </div>
                </div>
                <span className={`${CANTEEN_UI.badgeBase} ${getOrderStatusBadgeClass(verifiedOrder.status)}`}>
                  {verifiedOrder.status}
                </span>
              </div>

              {isCompleted && (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 flex items-center gap-3 text-rose-700 dark:text-rose-300 text-xs">
                  <XCircle className="w-5 h-5 shrink-0" />
                  <div>
                    <strong>DUPLICATE PICKUP BLOCKED:</strong> Already handed over
                    {verifiedOrder.verifiedAt ? ` at ${formatIstTime(verifiedOrder.verifiedAt)}` : ''}
                    {verifiedOrder.verifiedBy ? ` by ${verifiedOrder.verifiedBy}` : ''}.
                  </div>
                </div>
              )}

              {isCancelled && (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                  This order is {verifiedOrder.status}. Pickup is not permitted.
                </div>
              )}

              {handoverSuccess && (
                <div className="p-4 bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  Meal Handover Confirmed! Token {verifiedOrder.token} marked as Collected.
                </div>
              )}

              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className={CANTEEN_UI.subPanel}>
                  <div className="flex items-center gap-2 font-extrabold text-xs mb-2 text-slate-900 dark:text-white">
                    <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Customer Details
                  </div>
                  <p className="text-sm font-black text-slate-900 dark:text-white">{verifiedOrder.customerName}</p>
                  <p className="text-xs text-slate-500">
                    {verifiedOrder.customerRole} {verifiedOrder.referenceNo ? `• ${verifiedOrder.referenceNo}` : ''}
                  </p>
                  {verifiedOrder.department && <p className="text-xs text-slate-500">{verifiedOrder.department}</p>}
                </div>

                <div className={CANTEEN_UI.subPanel}>
                  <div className="flex items-center gap-2 font-extrabold text-xs mb-2 text-slate-900 dark:text-white">
                    <CreditCard className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Payment Settlement
                  </div>
                  <p className="text-sm font-black text-slate-900 dark:text-white">{formatInr(verifiedOrder.totalAmount)}</p>
                  <p className="text-xs text-slate-500">
                    Method: {verifiedOrder.paymentMethod} • Status: <strong>{verifiedOrder.paymentStatus}</strong>
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 space-y-2.5">
                <div className="flex items-center gap-2 font-extrabold text-xs text-slate-900 dark:text-white">
                  <ShoppingBag className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Items to Hand Over
                </div>
                <div className="space-y-1.5">
                  {verifiedOrder.items.map((it) => (
                    <div key={it.orderItemId} className="flex justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
                      <span className="font-bold">
                        <strong className="text-sky-600">{it.quantity}×</strong> {it.itemName}
                      </span>
                      <span className="font-bold">{formatInr(it.totalPrice)}</span>
                    </div>
                  ))}
                </div>

                {!isReadOnly && isReady && (
                  <div className="pt-3 flex justify-end">
                    <button
                      type="button"
                      disabled={isHandoverBusy}
                      onClick={handleConfirmHandover}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm"
                    >
                      {isHandoverBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      {isHandoverBusy ? 'Completing Handover...' : 'Confirm Handover & Complete Order'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-3 min-h-[250px]">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800 flex items-center justify-center">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md">
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  Ready for Counter Verification
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Enter a counter token (such as <span className="font-mono font-bold text-slate-700 dark:text-slate-300">T-101</span>) or select a ready order to inspect customer details, verify payment, and confirm meal handover.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
