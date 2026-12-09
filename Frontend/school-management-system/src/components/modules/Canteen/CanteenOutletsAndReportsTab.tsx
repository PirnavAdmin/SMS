import React, { useEffect, useState } from 'react';
import {
  Store, Settings, BarChart3, MessageSquareWarning, Plus, Edit, Trash2,
  Loader2, X, Download, CheckCircle2, Star
} from 'lucide-react';
import {
  CanteenFeedbackDto,
  CanteenOutletDto,
  CanteenSettingsDto,
  createCanteenFeedbackApi,
  createCanteenOutletApi,
  deleteCanteenOutletApi,
  fetchCanteenSalesReportApi,
  resolveCanteenFeedbackApi,
  toggleCanteenOutletStatusApi,
  updateCanteenOutletApi,
  updateCanteenSettingsApi,
} from '../../../api/canteen';
import { useToast } from '../../../context/ToastContext';
import { CANTEEN_UI, formatInr, formatIstDateTime, getStockStatusBadgeClass } from './canteenStyles';

interface CanteenOutletsAndReportsTabProps {
  mode: 'outlets' | 'reports';
  outlets: CanteenOutletDto[];
  feedback: CanteenFeedbackDto[];
  settings: CanteenSettingsDto;
  selectedOutletId: string;
  branch?: string;
  isReadOnly: boolean;
  onRefresh: () => Promise<void>;
}

export const CanteenOutletsAndReportsTab: React.FC<CanteenOutletsAndReportsTabProps> = ({
  mode,
  outlets,
  feedback,
  settings,
  selectedOutletId,
  branch,
  isReadOnly,
  onRefresh,
}) => {
  const { addToast } = useToast();
  const [subTab, setSubTab] = useState<'outlets' | 'settings' | 'reports' | 'feedback'>(
    mode === 'outlets' ? 'outlets' : 'reports'
  );

  useEffect(() => {
    setSubTab(mode === 'outlets' ? 'outlets' : 'reports');
  }, [mode]);

  // Outlet Modal State
  const [outletModalOpen, setOutletModalOpen] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState<CanteenOutletDto | null>(null);
  const [outletBusy, setOutletBusy] = useState(false);
  const [outletErrors, setOutletErrors] = useState<Record<string, string>>({});
  const [outletForm, setOutletForm] = useState({
    code: '',
    name: '',
    location: '',
    openTime: '',
    closeTime: '',
    fssaiLicenseNo: '',
    contactNumber: '',
    status: 'Active',
    isOrderAcceptanceEnabled: true,
  });

  // Settings State
  const [cfg, setCfg] = useState<CanteenSettingsDto>(settings);
  const [cfgBusy, setCfgBusy] = useState(false);
  const [cfgErrors, setCfgErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setCfg(settings);
  }, [settings]);

  // Reports State
  const [reportData, setReportData] = useState<any>(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Feedback Modal State
  const [fbModalOpen, setFbModalOpen] = useState(false);
  const [fbBusy, setFbBusy] = useState(false);
  const [fbErrors, setFbErrors] = useState<Record<string, string>>({});
  const [fbForm, setFbForm] = useState({
    customerName: '',
    customerRole: '',
    rating: '',
    category: '',
    subject: '',
    message: '',
  });
  const [resolveTarget, setResolveTarget] = useState<CanteenFeedbackDto | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolveError, setResolveError] = useState('');

  useEffect(() => {
    if (subTab !== 'reports') return;
    setReportLoading(true);
    fetchCanteenSalesReportApi({
      outletId: selectedOutletId !== 'ALL' ? selectedOutletId : undefined,
      branch,
    })
      .then((res: any) => setReportData(res))
      .catch(() => {})
      .finally(() => setReportLoading(false));
  }, [subTab, selectedOutletId, branch]);

  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || outletBusy) return;

    const errs: Record<string, string> = {};
    if (!outletForm.name.trim() || outletForm.name.trim().length < 2) {
      errs.name = 'Please enter an outlet name (at least 2 characters).';
    }
    if (!outletForm.openTime) errs.openTime = 'Please select opening time.';
    if (!outletForm.closeTime) errs.closeTime = 'Please select closing time.';
    if (outletForm.openTime && outletForm.closeTime && outletForm.openTime === outletForm.closeTime) {
      errs.closeTime = 'Close time must differ from open time.';
    }
    if (outletForm.code.trim() && !/^[A-Za-z0-9\-_]{2,20}$/.test(outletForm.code.trim())) {
      errs.code = 'Use 2-20 letters, numbers, "-" or "_".';
    }
    if (outletForm.fssaiLicenseNo.trim() && outletForm.fssaiLicenseNo.trim().length < 8) {
      errs.fssaiLicenseNo = 'FSSAI license number must be at least 8 characters.';
    }
    if (Object.keys(errs).length > 0) {
      setOutletErrors(errs);
      return;
    }

    try {
      setOutletBusy(true);
      const payload = { ...outletForm, name: outletForm.name.trim(), branchName: branch };
      if (editingOutlet) {
        await updateCanteenOutletApi(editingOutlet.outletId, payload);
        addToast('success', 'Outlet Updated', `${payload.name} saved.`);
      } else {
        await createCanteenOutletApi(payload);
        addToast('success', 'Outlet Created', `${payload.name} added.`);
      }
      setOutletModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Save Failed', err?.message || 'Unable to save outlet.');
    } finally {
      setOutletBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || cfgBusy) return;

    const errs: Record<string, string> = {};
    if (Number.isNaN(cfg.gstPercentage) || cfg.gstPercentage < 0 || cfg.gstPercentage > 50) {
      errs.gstPercentage = 'Enter GST between 0 and 50%.';
    }
    if (Number.isNaN(cfg.packagingFee) || cfg.packagingFee < 0) {
      errs.packagingFee = 'Packaging fee cannot be negative.';
    }
    if (Number.isNaN(cfg.autoExpireUnpaidMinutes) || cfg.autoExpireUnpaidMinutes < 1) {
      errs.autoExpireUnpaidMinutes = 'Enter at least 1 minute.';
    }
    if (Number.isNaN(cfg.pickupHoldMinutes) || cfg.pickupHoldMinutes < 1) {
      errs.pickupHoldMinutes = 'Enter at least 1 minute.';
    }
    if (cfg.upiVpa && cfg.upiVpa.trim() && !/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/.test(cfg.upiVpa.trim())) {
      errs.upiVpa = 'Enter a valid UPI VPA ID (e.g., canteen@upi).';
    }
    if (Object.keys(errs).length > 0) {
      setCfgErrors(errs);
      return;
    }

    try {
      setCfgBusy(true);
      await updateCanteenSettingsApi({ ...cfg, branchName: branch });
      addToast('success', 'Settings Saved', 'Canteen rules & payment settings updated.');
      await onRefresh();
    } catch (err: any) {
      addToast('error', 'Failed', err?.message || 'Unable to update settings.');
    } finally {
      setCfgBusy(false);
    }
  };

  const handleExportCsv = () => {
    const rows = reportData?.itemBreakdown || [];
    if (rows.length === 0) {
      addToast('info', 'No Data', 'No item sales rows available to export.');
      return;
    }
    const header = ['Item Name', 'Category', 'Quantity Sold', 'Total Sales (INR)'];
    const csv = [
      header.join(','),
      ...rows.map((r: any) => [`"${r.itemName}"`, `"${r.categoryName}"`, r.quantitySold, r.totalSales].join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canteen-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className={`${CANTEEN_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className={CANTEEN_UI.subTabBar}>
          {mode === 'outlets' ? (
            <>
              <button type="button" onClick={() => setSubTab('outlets')} className={CANTEEN_UI.subTabBtn(subTab === 'outlets')}>
                <Store className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Outlets ({outlets.length})
              </button>
              <button type="button" onClick={() => setSubTab('settings')} className={CANTEEN_UI.subTabBtn(subTab === 'settings')}>
                <Settings className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Order & Payment Settings
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setSubTab('reports')} className={CANTEEN_UI.subTabBtn(subTab === 'reports')}>
                <BarChart3 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Sales & Wastage Reports
              </button>
              <button type="button" onClick={() => setSubTab('feedback')} className={CANTEEN_UI.subTabBtn(subTab === 'feedback')}>
                <MessageSquareWarning className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Feedback & Grievances ({feedback.length})
              </button>
            </>
          )}
        </div>

        {!isReadOnly && subTab === 'outlets' && (
          <button
            type="button"
            onClick={() => {
              setEditingOutlet(null);
              setOutletErrors({});
              setOutletForm({
                code: '',
                name: '',
                location: '',
                openTime: '',
                closeTime: '',
                fssaiLicenseNo: '',
                contactNumber: '',
                status: 'Active',
                isOrderAcceptanceEnabled: true,
              });
              setOutletModalOpen(true);
            }}
            className={CANTEEN_UI.btnPrimary}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Outlet
          </button>
        )}

        {subTab === 'reports' && (
          <button type="button" onClick={handleExportCsv} className={CANTEEN_UI.btnSecondary}>
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        )}

        {!isReadOnly && subTab === 'feedback' && (
          <button
            type="button"
            onClick={() => {
              setFbForm({ customerName: '', customerRole: '', rating: '', category: '', subject: '', message: '' });
              setFbModalOpen(true);
            }}
            className={CANTEEN_UI.btnPrimary}
          >
            <Plus className="w-3.5 h-3.5" />
            Log Feedback
          </button>
        )}
      </div>

      {/* OUTLETS */}
      {subTab === 'outlets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {outlets.length === 0 ? (
            <div className={`${CANTEEN_UI.emptyState} col-span-full`}>
              <div className={CANTEEN_UI.emptyIconBox}><Store className="w-6 h-6" /></div>
              <h4 className={CANTEEN_UI.emptyTitle}>No Canteen Outlets Created</h4>
              <p className={CANTEEN_UI.emptyText}>
                {isReadOnly
                  ? 'Canteen Staff have not configured any campus outlets yet.'
                  : 'Create your first campus canteen outlet or cafeteria counter to start managing menus and orders.'}
              </p>
            </div>
          ) : (
            outlets.map((out) => (
              <div key={out.outletId} className={`${CANTEEN_UI.card} p-4 flex flex-col gap-3`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={CANTEEN_UI.codePill}>{out.code}</span>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white mt-1.5">{out.name}</h4>
                    <p className="text-xs text-slate-500">{out.location || '—'}</p>
                  </div>
                  <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(out.status)}`}>{out.status}</span>
                </div>

                <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                  <div>Hours: <strong>{out.openTime} – {out.closeTime}</strong></div>
                  <div>FSSAI: <strong>{out.fssaiLicenseNo || 'Not provided'}</strong></div>
                  <div>Contact: <strong>{out.contactNumber || '—'}</strong></div>
                  <div>Order Acceptance: <strong>{out.isOrderAcceptanceEnabled ? 'Open' : 'Paused'}</strong></div>
                </div>

                {!isReadOnly && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={async () => {
                        await toggleCanteenOutletStatusApi(out.outletId, {
                          status: out.status === 'Active' ? 'Inactive' : 'Active',
                        });
                        await onRefresh();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold cursor-pointer"
                    >
                      {out.status === 'Active' ? 'Deactivate' : 'Activate'}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOutlet(out);
                          setOutletForm({
                            code: out.code,
                            name: out.name,
                            location: out.location || '',
                            openTime: out.openTime,
                            closeTime: out.closeTime,
                            fssaiLicenseNo: out.fssaiLicenseNo || '',
                            contactNumber: out.contactNumber || '',
                            status: out.status,
                            isOrderAcceptanceEnabled: out.isOrderAcceptanceEnabled,
                          });
                          setOutletModalOpen(true);
                        }}
                        className={CANTEEN_UI.iconBtnEdit}
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteCanteenOutletApi(out.outletId);
                            addToast('success', 'Outlet Deleted', `${out.name} removed.`);
                            await onRefresh();
                          } catch (err: any) {
                            addToast('error', 'Blocked', err?.message || 'Outlet has open orders.');
                          }
                        }}
                        className={CANTEEN_UI.iconBtnDelete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SETTINGS */}
      {subTab === 'settings' && (
        <form noValidate onSubmit={handleSaveSettings} className={`${CANTEEN_UI.card} p-5 max-w-2xl space-y-4`}>
          <h3 className={CANTEEN_UI.sectionTitle}>Order Rules & Payment Configuration</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={CANTEEN_UI.label}>GST (%)</label>
              <input
                type="number"
                step="0.5"
                disabled={isReadOnly}
                value={cfg.gstPercentage}
                onChange={(e) => {
                  setCfg({ ...cfg, gstPercentage: Number(e.target.value) });
                  setCfgErrors((p) => ({ ...p, gstPercentage: '' }));
                }}
                className={`${CANTEEN_UI.input} ${cfgErrors.gstPercentage ? CANTEEN_UI.inputError : ''}`}
              />
              {cfgErrors.gstPercentage && <p className={CANTEEN_UI.fieldError}>{cfgErrors.gstPercentage}</p>}
            </div>
            <div>
              <label className={CANTEEN_UI.label}>Packaging Fee (₹)</label>
              <input
                type="number"
                step="1"
                disabled={isReadOnly}
                value={cfg.packagingFee}
                onChange={(e) => {
                  setCfg({ ...cfg, packagingFee: Number(e.target.value) });
                  setCfgErrors((p) => ({ ...p, packagingFee: '' }));
                }}
                className={`${CANTEEN_UI.input} ${cfgErrors.packagingFee ? CANTEEN_UI.inputError : ''}`}
              />
              {cfgErrors.packagingFee && <p className={CANTEEN_UI.fieldError}>{cfgErrors.packagingFee}</p>}
            </div>
            <div>
              <label className={CANTEEN_UI.label}>Unpaid Expire (m)</label>
              <input
                type="number"
                disabled={isReadOnly}
                value={cfg.autoExpireUnpaidMinutes}
                onChange={(e) => {
                  setCfg({ ...cfg, autoExpireUnpaidMinutes: Number(e.target.value) });
                  setCfgErrors((p) => ({ ...p, autoExpireUnpaidMinutes: '' }));
                }}
                className={`${CANTEEN_UI.input} ${cfgErrors.autoExpireUnpaidMinutes ? CANTEEN_UI.inputError : ''}`}
              />
              {cfgErrors.autoExpireUnpaidMinutes && <p className={CANTEEN_UI.fieldError}>{cfgErrors.autoExpireUnpaidMinutes}</p>}
            </div>
            <div>
              <label className={CANTEEN_UI.label}>Pickup Hold (m)</label>
              <input
                type="number"
                disabled={isReadOnly}
                value={cfg.pickupHoldMinutes}
                onChange={(e) => {
                  setCfg({ ...cfg, pickupHoldMinutes: Number(e.target.value) });
                  setCfgErrors((p) => ({ ...p, pickupHoldMinutes: '' }));
                }}
                className={`${CANTEEN_UI.input} ${cfgErrors.pickupHoldMinutes ? CANTEEN_UI.inputError : ''}`}
              />
              {cfgErrors.pickupHoldMinutes && <p className={CANTEEN_UI.fieldError}>{cfgErrors.pickupHoldMinutes}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={CANTEEN_UI.label}>UPI VPA ID</label>
              <input
                type="text"
                disabled={isReadOnly}
                value={cfg.upiVpa || ''}
                onChange={(e) => {
                  setCfg({ ...cfg, upiVpa: e.target.value });
                  setCfgErrors((p) => ({ ...p, upiVpa: '' }));
                }}
                className={`${CANTEEN_UI.input} ${cfgErrors.upiVpa ? CANTEEN_UI.inputError : ''}`}
                placeholder="canteen@upi"
              />
              {cfgErrors.upiVpa && <p className={CANTEEN_UI.fieldError}>{cfgErrors.upiVpa}</p>}
            </div>
            <div>
              <label className={CANTEEN_UI.label}>Merchant Display Name</label>
              <input
                type="text"
                disabled={isReadOnly}
                value={cfg.merchantName || ''}
                onChange={(e) => setCfg({ ...cfg, merchantName: e.target.value })}
                className={CANTEEN_UI.input}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-bold">
            {[
              { key: 'allowCash', label: 'Allow Cash' },
              { key: 'allowUpi', label: 'Allow UPI' },
              { key: 'allowCards', label: 'Allow Cards' },
              { key: 'allowWallet', label: 'Allow Wallet' },
            ].map((p) => (
              <label key={p.key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean((cfg as any)[p.key])}
                  onChange={(e) => setCfg({ ...cfg, [p.key]: e.target.checked })}
                />
                <span>{p.label}</span>
              </label>
            ))}
          </div>

          {!isReadOnly && (
            <div className="flex justify-end pt-2">
              <button type="submit" disabled={cfgBusy} className={CANTEEN_UI.btnPrimary}>
                {cfgBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {cfgBusy ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* REPORTS */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          {reportLoading ? (
            <div className={`${CANTEEN_UI.card} p-10 text-center text-xs text-slate-400`}>Loading sales & wastage analytics...</div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className={CANTEEN_UI.panel}>
                  <p className="text-[10.5px] font-bold uppercase text-slate-500">Total Orders</p>
                  <p className="text-xl font-black mt-0.5">{reportData?.summary?.totalOrders ?? 0}</p>
                </div>
                <div className={CANTEEN_UI.panel}>
                  <p className="text-[10.5px] font-bold uppercase text-slate-500">Net Revenue</p>
                  <p className="text-xl font-black text-emerald-600 mt-0.5">{formatInr(reportData?.summary?.netRevenue)}</p>
                </div>
                <div className={CANTEEN_UI.panel}>
                  <p className="text-[10.5px] font-bold uppercase text-slate-500">GST Collected</p>
                  <p className="text-xl font-black mt-0.5">{formatInr(reportData?.summary?.gstCollected)}</p>
                </div>
                <div className={CANTEEN_UI.panel}>
                  <p className="text-[10.5px] font-bold uppercase text-slate-500">Avg Order Value</p>
                  <p className="text-xl font-black mt-0.5">{formatInr(reportData?.summary?.averageOrderValue)}</p>
                </div>
              </div>

              <div className={CANTEEN_UI.tableWrapper}>
                <div className="p-3.5 border-b border-slate-200/70 dark:border-slate-800 font-extrabold text-xs">
                  Item-Wise Sales Breakdown
                </div>
                <div className="overflow-x-auto">
                  <table className={CANTEEN_UI.table}>
                    <thead>
                      <tr className={CANTEEN_UI.theadTr}>
                        <th className={CANTEEN_UI.th}>Item</th>
                        <th className={CANTEEN_UI.th}>Category</th>
                        <th className={CANTEEN_UI.th}>Quantity Sold</th>
                        <th className={CANTEEN_UI.th}>Revenue</th>
                      </tr>
                    </thead>
                    <tbody className={CANTEEN_UI.tbody}>
                      {(reportData?.itemBreakdown || []).length === 0 ? (
                        <tr><td colSpan={4} className="py-8 text-center text-slate-400">No item sales yet.</td></tr>
                      ) : (
                        reportData.itemBreakdown.map((r: any, idx: number) => (
                          <tr key={idx} className={CANTEEN_UI.tr}>
                            <td className={`${CANTEEN_UI.td} font-bold`}>{r.itemName}</td>
                            <td className={CANTEEN_UI.td}>{r.categoryName}</td>
                            <td className={`${CANTEEN_UI.td} font-bold`}>{r.quantitySold}</td>
                            <td className={`${CANTEEN_UI.td} font-black text-emerald-600`}>{formatInr(r.totalSales)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* FEEDBACK */}
      {subTab === 'feedback' && (
        <div className={CANTEEN_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={CANTEEN_UI.table}>
              <thead>
                <tr className={CANTEEN_UI.theadTr}>
                  <th className={CANTEEN_UI.th}>Customer</th>
                  <th className={CANTEEN_UI.th}>Rating</th>
                  <th className={CANTEEN_UI.th}>Subject & Message</th>
                  <th className={CANTEEN_UI.th}>Status</th>
                  <th className={CANTEEN_UI.th}>Date</th>
                  {!isReadOnly && <th className={`${CANTEEN_UI.th} text-right`}>Action</th>}
                </tr>
              </thead>
              <tbody className={CANTEEN_UI.tbody}>
                {feedback.length === 0 ? (
                  <tr><td colSpan={isReadOnly ? 5 : 6} className="py-8 text-center text-slate-400">No feedback tickets yet.</td></tr>
                ) : (
                  feedback.map((f) => (
                    <tr key={f.feedbackId} className={CANTEEN_UI.tr}>
                      <td className={CANTEEN_UI.td}>
                        <div className="font-bold">{f.customerName}</div>
                        <div className="text-[11px] text-slate-400">{f.customerRole}</div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <span className="inline-flex items-center gap-1 font-bold text-amber-500">
                          <Star className="w-3.5 h-3.5 fill-amber-400" /> {f.rating}/5
                        </span>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <div className="font-bold">{f.subject}</div>
                        <div className="text-[11px] text-slate-500 max-w-md">{f.message}</div>
                      </td>
                      <td className={CANTEEN_UI.td}>
                        <span className={`${CANTEEN_UI.badgeBase} ${getStockStatusBadgeClass(f.status)}`}>{f.status}</span>
                      </td>
                      <td className={CANTEEN_UI.td}>{formatIstDateTime(f.createdAt)}</td>
                      {!isReadOnly && (
                        <td className={`${CANTEEN_UI.td} text-right`}>
                          {f.status !== 'Resolved' && (
                            <button
                              type="button"
                              onClick={() => {
                                setResolveTarget(f);
                                setResolveNote('');
                                setResolveError('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Resolve
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Outlet Modal */}
      {outletModalOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !outletBusy && setOutletModalOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-lg`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>{editingOutlet ? 'Edit Canteen Outlet' : 'Create Canteen Outlet'}</h3>
                <p className={CANTEEN_UI.modalSubtitle}>Configure operating hours, FSSAI compliance & counter details.</p>
              </div>
              <button type="button" disabled={outletBusy} onClick={() => setOutletModalOpen(false)} className={CANTEEN_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form noValidate onSubmit={handleSaveOutlet} className={CANTEEN_UI.modalBody}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Outlet Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={outletForm.name}
                    onChange={(e) => {
                      setOutletForm({ ...outletForm, name: e.target.value });
                      setOutletErrors((p) => ({ ...p, name: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${outletErrors.name ? CANTEEN_UI.inputError : ''}`}
                    placeholder="e.g., Main Block Cafeteria"
                  />
                  {outletErrors.name && <p className={CANTEEN_UI.fieldError}>{outletErrors.name}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Outlet Code</label>
                  <input
                    type="text"
                    value={outletForm.code}
                    onChange={(e) => {
                      setOutletForm({ ...outletForm, code: e.target.value });
                      setOutletErrors((p) => ({ ...p, code: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${outletErrors.code ? CANTEEN_UI.inputError : ''}`}
                    placeholder="Auto if blank"
                  />
                  {outletErrors.code && <p className={CANTEEN_UI.fieldError}>{outletErrors.code}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Open Time <span className="text-red-500">*</span></label>
                  <input
                    type="time"
                    value={outletForm.openTime}
                    onChange={(e) => {
                      setOutletForm({ ...outletForm, openTime: e.target.value });
                      setOutletErrors((p) => ({ ...p, openTime: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${outletErrors.openTime ? CANTEEN_UI.inputError : ''}`}
                  />
                  {outletErrors.openTime && <p className={CANTEEN_UI.fieldError}>{outletErrors.openTime}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Close Time <span className="text-red-500">*</span></label>
                  <input
                    type="time"
                    value={outletForm.closeTime}
                    onChange={(e) => {
                      setOutletForm({ ...outletForm, closeTime: e.target.value });
                      setOutletErrors((p) => ({ ...p, closeTime: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${outletErrors.closeTime ? CANTEEN_UI.inputError : ''}`}
                  />
                  {outletErrors.closeTime && <p className={CANTEEN_UI.fieldError}>{outletErrors.closeTime}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={CANTEEN_UI.label}>Location</label>
                  <input type="text" value={outletForm.location} onChange={(e) => setOutletForm({ ...outletForm, location: e.target.value })} className={CANTEEN_UI.input} placeholder="Ground Floor, Block A" />
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>FSSAI License No</label>
                  <input
                    type="text"
                    value={outletForm.fssaiLicenseNo}
                    onChange={(e) => {
                      setOutletForm({ ...outletForm, fssaiLicenseNo: e.target.value });
                      setOutletErrors((p) => ({ ...p, fssaiLicenseNo: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${outletErrors.fssaiLicenseNo ? CANTEEN_UI.inputError : ''}`}
                  />
                  {outletErrors.fssaiLicenseNo && <p className={CANTEEN_UI.fieldError}>{outletErrors.fssaiLicenseNo}</p>}
                </div>
              </div>
              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" disabled={outletBusy} onClick={() => setOutletModalOpen(false)} className={CANTEEN_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={outletBusy} className={CANTEEN_UI.btnPrimary}>
                  {outletBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {outletBusy ? 'Saving...' : 'Save Outlet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Feedback Log & Resolve Modals */}
      {fbModalOpen && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !fbBusy && setFbModalOpen(false)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>Log Customer Feedback</h3>
              </div>
              <button type="button" onClick={() => setFbModalOpen(false)} className={CANTEEN_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <form
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                const errs: Record<string, string> = {};
                if (!fbForm.customerName.trim() || fbForm.customerName.trim().length < 2) {
                  errs.customerName = 'Please enter customer name (at least 2 characters).';
                }
                if (!fbForm.rating) errs.rating = 'Please select a rating.';
                if (!fbForm.subject.trim() || fbForm.subject.trim().length < 3) {
                  errs.subject = 'Please enter a subject (at least 3 characters).';
                }
                if (!fbForm.message.trim() || fbForm.message.trim().length < 5) {
                  errs.message = 'Please enter feedback message (at least 5 characters).';
                }
                if (Object.keys(errs).length > 0) {
                  setFbErrors(errs);
                  return;
                }
                setFbBusy(true);
                try {
                  await createCanteenFeedbackApi({
                    ...fbForm,
                    customerName: fbForm.customerName.trim(),
                    subject: fbForm.subject.trim(),
                    message: fbForm.message.trim(),
                    rating: Number(fbForm.rating) || 0,
                    outletId: selectedOutletId !== 'ALL' ? Number(selectedOutletId) : undefined,
                    branchName: branch,
                  });
                  setFbModalOpen(false);
                  setFbErrors({});
                  addToast('success', 'Feedback Saved', 'Customer feedback logged.');
                  await onRefresh();
                } finally {
                  setFbBusy(false);
                }
              }}
              className={CANTEEN_UI.modalBody}
            >
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={CANTEEN_UI.label}>Customer Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={fbForm.customerName}
                    onChange={(e) => {
                      setFbForm({ ...fbForm, customerName: e.target.value });
                      setFbErrors((p) => ({ ...p, customerName: '' }));
                    }}
                    className={`${CANTEEN_UI.input} ${fbErrors.customerName ? CANTEEN_UI.inputError : ''}`}
                  />
                  {fbErrors.customerName && <p className={CANTEEN_UI.fieldError}>{fbErrors.customerName}</p>}
                </div>
                <div>
                  <label className={CANTEEN_UI.label}>Rating (1-5) <span className="text-red-500">*</span></label>
                  <select
                    value={fbForm.rating}
                    onChange={(e) => {
                      setFbForm({ ...fbForm, rating: e.target.value });
                      setFbErrors((p) => ({ ...p, rating: '' }));
                    }}
                    className={`${CANTEEN_UI.select} ${fbErrors.rating ? CANTEEN_UI.inputError : ''}`}
                  >
                    <option value="">Select Rating</option>
                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                  </select>
                  {fbErrors.rating && <p className={CANTEEN_UI.fieldError}>{fbErrors.rating}</p>}
                </div>
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Subject <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={fbForm.subject}
                  onChange={(e) => {
                    setFbForm({ ...fbForm, subject: e.target.value });
                    setFbErrors((p) => ({ ...p, subject: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${fbErrors.subject ? CANTEEN_UI.inputError : ''}`}
                />
                {fbErrors.subject && <p className={CANTEEN_UI.fieldError}>{fbErrors.subject}</p>}
              </div>
              <div>
                <label className={CANTEEN_UI.label}>Message <span className="text-red-500">*</span></label>
                <textarea
                  rows={3}
                  value={fbForm.message}
                  onChange={(e) => {
                    setFbForm({ ...fbForm, message: e.target.value });
                    setFbErrors((p) => ({ ...p, message: '' }));
                  }}
                  className={`${CANTEEN_UI.input} ${fbErrors.message ? CANTEEN_UI.inputError : ''}`}
                />
                {fbErrors.message && <p className={CANTEEN_UI.fieldError}>{fbErrors.message}</p>}
              </div>
              <div className={CANTEEN_UI.modalFooter}>
                <button type="button" onClick={() => setFbModalOpen(false)} className={CANTEEN_UI.btnSecondary}>Cancel</button>
                <button type="submit" disabled={fbBusy} className={CANTEEN_UI.btnPrimary}>
                  {fbBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resolveTarget && !isReadOnly && (
        <div className={CANTEEN_UI.modalBackdrop} onClick={() => !fbBusy && setResolveTarget(null)}>
          <div className={`${CANTEEN_UI.modalBox} max-w-md`} onClick={(e) => e.stopPropagation()}>
            <div className={CANTEEN_UI.modalHeader}>
              <div>
                <h3 className={CANTEEN_UI.modalTitle}>Resolve Feedback</h3>
                <p className={CANTEEN_UI.modalSubtitle}>{resolveTarget.subject}</p>
              </div>
              <button type="button" onClick={() => { setResolveTarget(null); setResolveError(''); }} className={CANTEEN_UI.modalCloseBtn}><X className="w-4 h-4" /></button>
            </div>
            <div className={CANTEEN_UI.modalBody}>
              <div>
                <label className={CANTEEN_UI.label}>Resolution Note <span className="text-red-500">*</span></label>
                <textarea
                  rows={3}
                  value={resolveNote}
                  onChange={(e) => {
                    setResolveNote(e.target.value);
                    if (e.target.value.trim().length >= 3) setResolveError('');
                  }}
                  className={`${CANTEEN_UI.input} ${resolveError ? CANTEEN_UI.inputError : ''}`}
                  placeholder="Action taken by canteen team..."
                />
                {resolveError && <p className={CANTEEN_UI.fieldError}>{resolveError}</p>}
              </div>
            </div>
            <div className={`${CANTEEN_UI.modalFooter} px-5 pb-4`}>
              <button type="button" onClick={() => { setResolveTarget(null); setResolveError(''); }} className={CANTEEN_UI.btnSecondary}>Cancel</button>
              <button
                type="button"
                disabled={fbBusy}
                onClick={async () => {
                  const trimmed = resolveNote.trim();
                  if (trimmed.length < 3) {
                    setResolveError('Please enter a resolution note (at least 3 characters).');
                    return;
                  }
                  setResolveError('');
                  setFbBusy(true);
                  try {
                    await resolveCanteenFeedbackApi(resolveTarget.feedbackId, trimmed);
                    setResolveTarget(null);
                    addToast('success', 'Resolved', 'Feedback ticket closed.');
                    await onRefresh();
                  } finally {
                    setFbBusy(false);
                  }
                }}
                className={CANTEEN_UI.btnPrimary}
              >
                {fbBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Mark Resolved
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
