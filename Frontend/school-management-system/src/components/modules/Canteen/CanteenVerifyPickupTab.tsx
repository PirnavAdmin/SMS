import React, { useMemo, useState } from 'react';
import { QrCode, Search, CheckCircle2, XCircle, Loader2, User, CreditCard, ShoppingBag } from 'lucide-react';
import { CanteenOrderDto, updateCanteenOrderStatusApi, verifyCanteenPickupApi } from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import { CANTEEN_UI, formatInr, formatIstTime, getOrderStatusBadgeClass } from './canteenStyles';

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
    if (!q) {
      setSearchError('Enter a counter token (e.g. T-101) or Order Code.');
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
    <div className="space-y-4 max-w-4xl">
      <div className={`${CANTEEN_UI.card} p-5 space-y-4`}>
        <div>
          <h3 className={CANTEEN_UI.sectionTitle}>
            <QrCode className="w-4 h-4 text-sky-500" />
            Counter Pickup & Token Verification
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify token/QR, confirm payment settlement, prevent duplicate pickup, and complete handover.
          </p>
        </div>

        <form onSubmit={(e) => handleVerify(e)} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <QrCode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Scan QR or enter Counter Token (e.g. T-101)"
              className={CANTEEN_UI.searchInput}
            />
          </div>
          <button type="submit" disabled={isSearching} className={CANTEEN_UI.btnPrimary}>
            {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            {isSearching ? 'Checking...' : 'Verify Token'}
          </button>
        </form>

        {searchError && <div className={CANTEEN_UI.formError}>{searchError}</div>}

        {readyOrders.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className={CANTEEN_UI.groupLabel}>Ready at Counter Now (Click to Inspect)</p>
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
          </div>
        )}
      </div>

      {verifiedOrder && (
        <div className={`${CANTEEN_UI.card} overflow-hidden`}>
          <div className="p-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3 bg-slate-50/60 dark:bg-slate-800/40">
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

          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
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

          <div className="px-5 pb-5 space-y-2">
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
      )}
    </div>
  );
};
