// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import {
  FileCheck,
  FileText,
  Award,
  Clock,
  Shield,
  Search,
  AlertCircle,
  Check,
  CheckCircle2,
  X,
  Eye,
  RefreshCw,
  Building2,
  Users,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useToast } from '../../../context/ToastContext';
import { Staff } from '../../../types';
import {
  StaffLetterRequest,
  StaffLetterType,
  GeneratedStaffLetterRecord,
} from '../../../types/staffLetter';
import {
  fetchStaffLetterRequestsApi,
  updateStaffLetterRequestStatusApi,
  deleteStaffLetterRequestApi,
  fetchStaffLettersApi,
} from '../../../api/staffLetters';
import { StaffLetterModal } from './Letters/StaffLetterModal';
import { LoadingSpinner } from '../../common/LoadingSpinner';

interface StaffRequestsViewProps {
  onNavigate?: (module: string) => void;
}

export const StaffRequestsView: React.FC<StaffRequestsViewProps> = ({ onNavigate }) => {
  const { staff = [], schoolProfile } = useData();
  const { addToast } = useToast();

  const [requests, setRequests] = useState<StaffLetterRequest[]>([]);
  const [letters, setLetters] = useState<GeneratedStaffLetterRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  // Generator & View Modal State
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [selectedStaffForGen, setSelectedStaffForGen] = useState<Staff | null>(null);
  const [selectedTypeForGen, setSelectedTypeForGen] = useState<StaffLetterType>('relieving');
  const [existingRecordForView, setExistingRecordForView] = useState<GeneratedStaffLetterRecord | undefined>(undefined);
  const [isReadOnlyModal, setIsReadOnlyModal] = useState(false);

  // Reject Request Modal State
  const [requestRejectTarget, setRequestRejectTarget] = useState<StaffLetterRequest | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState<string>('');
  const [isProcessingAction, setIsProcessingAction] = useState<boolean>(false);

  // Full Reason Display Modal State
  const [reasonModalData, setReasonModalData] = useState<{
    staffName: string;
    empId?: string;
    requestType: string;
    reason: string;
    relievingDate?: string;
    comments?: string;
  } | null>(null);

  const fetchAllData = async () => {
    try {
      setIsLoading(true);
      const [reqRes, ltrRes] = await Promise.all([
        fetchStaffLetterRequestsApi(),
        fetchStaffLettersApi().catch(() => ({ data: [] })),
      ]);
      if (Array.isArray(reqRes?.data)) {
        setRequests(reqRes.data);
      }
      if (Array.isArray(ltrRes?.data)) {
        setLetters(ltrRes.data);
      }
    } catch (err) {
      console.warn('Failed to load staff letter requests:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
    window.addEventListener('staff_requests_updated', fetchAllData);
    window.addEventListener('staff_letters_updated', fetchAllData);
    return () => {
      window.removeEventListener('staff_requests_updated', fetchAllData);
      window.removeEventListener('staff_letters_updated', fetchAllData);
    };
  }, []);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (typeFilter !== 'all' && r.requestType.toLowerCase() !== typeFilter.toLowerCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = (r.staffName || '').toLowerCase().includes(q);
        const matchEmpId = (r.staffEmpId || '').toLowerCase().includes(q);
        const matchReason = (r.reason || '').toLowerCase().includes(q);
        const matchDept = (r.department || '').toLowerCase().includes(q);
        if (!matchName && !matchEmpId && !matchReason && !matchDept) return false;
      }
      return true;
    });
  }, [requests, statusFilter, typeFilter, searchQuery]);

  const handleGenerateLetterForRequest = (req: StaffLetterRequest) => {
    const matched = (staff || []).find(
      (s) =>
        (req.staffId && s.id === req.staffId) ||
        (req.staffEmpId && (s.empId === req.staffEmpId || (s as any).employeeId === req.staffEmpId))
    );

    const targetStaff = matched || {
      id: req.staffId || '',
      empId: req.staffEmpId || '',
      firstName: req.staffName.split(' ')[0] || 'Staff',
      lastName: req.staffName.split(' ').slice(1).join(' ') || '',
      department: req.department,
      designation: req.designation,
      branch: req.branch || '',
      email: '',
      phone: '',
      role: req.designation,
      status: 'Active',
    };

    const existingLetter = letters.find(
      (l) =>
        l.letterType.toLowerCase() === req.requestType.toLowerCase() &&
        ((req.staffId && l.staffId === req.staffId) ||
          (req.staffEmpId && l.staffEmpId === req.staffEmpId))
    );

    setSelectedTypeForGen(req.requestType as StaffLetterType);
    setSelectedStaffForGen(targetStaff as Staff);
    setExistingRecordForView(existingLetter);
    setIsReadOnlyModal(false);
    setGeneratorOpen(true);
  };

  const handleApproveRequest = async (req: StaffLetterRequest) => {
    if (isProcessingAction) return;
    try {
      setIsProcessingAction(true);
      const res = await updateStaffLetterRequestStatusApi(req.id, 'Approved');
      if (res?.success) {
        addToast('success', 'Request Approved', `${req.staffName}'s ${req.requestType} request has been approved.`);
        fetchAllData();
        window.dispatchEvent(new Event('staff_requests_updated'));
      }
    } catch (err: any) {
      addToast('error', 'Action Failed', err?.message || 'Failed to approve request.');
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleConfirmRejectRequest = async () => {
    if (!requestRejectTarget || isProcessingAction) return;
    try {
      setIsProcessingAction(true);
      const res = await updateStaffLetterRequestStatusApi(
        requestRejectTarget.id,
        'Rejected',
        rejectionReasonInput.trim() || 'Rejected by Administration'
      );
      if (res?.success) {
        addToast('info', 'Request Rejected', 'The staff request has been rejected.');
        setRequestRejectTarget(null);
        setRejectionReasonInput('');
        fetchAllData();
        window.dispatchEvent(new Event('staff_requests_updated'));
      }
    } catch (err: any) {
      addToast('error', 'Action Failed', err?.message || 'Failed to update request status.');
    } finally {
      setIsProcessingAction(false);
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'Pending').length;
  const relievingCount = requests.filter((r) => r.requestType === 'relieving').length;
  const experienceCount = requests.filter((r) => r.requestType === 'experience').length;

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-10 animate-in fade-in duration-300">
      {/* Top Header Card */}
      <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800 shrink-0">
            <FileCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                Staff Requests
              </h1>
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white shadow-xs animate-pulse">
                  {pendingCount} Pending
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchAllData}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition cursor-pointer"
            title="Refresh requests"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-2xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">Total Requests</span>
            <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{requests.length}</p>
          </div>
          <span className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
            <FileCheck className="w-5 h-5" />
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-2xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 tracking-wider block">Pending Approvals</span>
            <p className="text-xl font-black text-amber-700 dark:text-amber-300 mt-0.5">{pendingCount}</p>
          </div>
          <span className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
            <Clock className="w-5 h-5" />
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-2xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">Relieving Letters</span>
            <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{relievingCount}</p>
          </div>
          <span className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
            <FileText className="w-5 h-5" />
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-2xl px-4 py-3 flex items-center justify-between shadow-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">Experience Letters</span>
            <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{experienceCount}</p>
          </div>
          <span className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
            <Award className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Filter and Search Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl px-3.5 py-2.5 shadow-xs border border-sky-300 dark:border-sky-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="w-full sm:w-80 relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            maxLength={30}
            placeholder="Search staff, emp ID, reason..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 h-9 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:border-sky-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved / Issued</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none cursor-pointer"
            >
              <option value="all">All Types</option>
              <option value="relieving">Relieving Letters</option>
              <option value="experience">Experience Certificates</option>
            </select>
          </div>
        </div>
      </div>

      {/* Requests Table */}
      <div className="glass-card bg-white dark:bg-slate-900 rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/80 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-extrabold uppercase border-b border-slate-200 dark:border-slate-800 text-[10.5px] tracking-wider">
                <th className="md:sticky md:left-0 md:z-20 bg-slate-100 dark:bg-slate-800 py-3.5 px-3 text-center w-[56px] min-w-[56px] max-w-[56px] whitespace-nowrap">
                  S.No
                </th>
                <th className="md:sticky md:left-[56px] md:z-20 bg-slate-100 dark:bg-slate-800 py-3.5 px-4 text-left whitespace-nowrap border-r border-slate-200/80 dark:border-slate-700/80 md:shadow-[2px_0_5px_rgba(0,0,0,0.03)] dark:shadow-none">
                  Staff Member
                </th>
                <th className="py-3.5 px-4 text-left whitespace-nowrap">Department</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Request Type</th>
                <th className="py-3.5 px-4 text-left whitespace-nowrap">Reason / Purpose</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Requested At</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap w-28">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <LoadingSpinner text="Loading staff requests..." />
                  </td>
                </tr>
              ) : filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-400">
                    No staff requests found matching your filter criteria.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req, idx) => (
                  <tr key={req.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="md:sticky md:left-0 md:z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 py-3.5 px-3 text-center text-slate-500 font-bold tabular-nums whitespace-nowrap align-middle w-[56px] min-w-[56px] max-w-[56px] transition-colors">
                      {idx + 1}
                    </td>
                    <td className="md:sticky md:left-[56px] md:z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 py-3.5 px-4 text-left align-middle whitespace-nowrap border-r border-slate-200/80 dark:border-slate-800 md:shadow-[2px_0_5px_rgba(0,0,0,0.03)] dark:shadow-none transition-colors">
                      <p className="font-bold text-slate-900 dark:text-white leading-snug">{req.staffName}</p>
                      <p className="text-[10.5px] text-slate-400 font-mono mt-0.5">{req.staffEmpId || req.staffId || 'N/A'}</p>
                    </td>
                    <td className="py-3.5 px-4 text-left align-middle whitespace-nowrap">
                      <p className="font-bold text-slate-800 dark:text-slate-200 leading-snug">{req.department || 'Academics'}</p>
                      {req.branch && (
                        <p className="text-[10.5px] text-slate-400 mt-0.5">{req.branch}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center align-middle whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                          req.requestType === 'relieving'
                            ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                        }`}
                      >
                        {req.requestType === 'relieving' ? 'Relieving Letter' : 'Experience Certificate'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-left align-middle min-w-[210px] max-w-xs">
                      <div className="flex flex-col items-start justify-center gap-0.5">
                        {req.reason && req.reason.length > 28 ? (
                          <p className="text-xs text-slate-800 dark:text-slate-200 font-semibold leading-snug">
                            {req.reason.slice(0, 28)}...{' '}
                            <button
                              type="button"
                              onClick={() => setReasonModalData({
                                staffName: req.staffName,
                                empId: req.staffEmpId || req.staffId,
                                requestType: req.requestType,
                                reason: req.reason,
                                relievingDate: req.relievingDate,
                                comments: req.comments,
                              })}
                              className="text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300 font-bold hover:underline cursor-pointer ml-0.5 inline-block"
                            >
                              Show
                            </button>
                          </p>
                        ) : (
                          <p className="text-xs text-slate-800 dark:text-slate-200 font-semibold leading-snug">
                            {req.reason || 'Not specified'}
                          </p>
                        )}
                        {req.relievingDate && (
                          <p className="text-[10.5px] text-amber-600 dark:text-amber-400 font-semibold whitespace-nowrap">
                            Proposed Relieving: {req.relievingDate}
                          </p>
                        )}
                        {req.comments && (
                          <p className="text-[10.5px] text-slate-400 italic line-clamp-1">Note: {req.comments}</p>
                        )}
                        {req.rejectionReason && (
                          <p className="text-[10.5px] text-rose-500 font-medium">Rejection Reason: {req.rejectionReason}</p>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center text-slate-500 font-mono text-[11px] whitespace-nowrap align-middle">
                      {req.createdAt ? String(req.createdAt).split('T')[0] : 'Today'}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap align-middle">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase border whitespace-nowrap ${
                          req.status === 'Approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                            : req.status === 'Rejected'
                            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800'
                            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                        }`}
                      >
                        {req.status === 'Approved' ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : req.status === 'Rejected' ? (
                          <AlertCircle className="w-3 h-3 shrink-0" />
                        ) : (
                          <Clock className="w-3 h-3 shrink-0" />
                        )}
                        {req.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap align-middle">
                      <div className="flex items-center justify-center gap-1.5">
                        {req.status === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproveRequest(req)}
                              disabled={isProcessingAction}
                              className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800 transition-colors cursor-pointer disabled:opacity-50"
                              title="Approve Request"
                              aria-label="Approve request"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRequestRejectTarget(req);
                                setRejectionReasonInput('');
                              }}
                              disabled={isProcessingAction}
                              className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800 transition-colors cursor-pointer disabled:opacity-50"
                              title="Reject Request"
                              aria-label="Reject request"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        ) : req.status === 'Approved' ? (
                          <button
                            type="button"
                            onClick={() => handleGenerateLetterForRequest(req)}
                            className="p-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-600 dark:text-sky-400 border border-sky-200/70 dark:border-sky-800 transition-colors cursor-pointer"
                            title="View / Re-issue Letter"
                            aria-label="View or re-issue letter"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-semibold">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Generator & Live Preview Modal */}
      {generatorOpen && (
        <StaffLetterModal
          staff={selectedStaffForGen}
          isOpen={generatorOpen}
          existingLetters={letters}
          onClose={() => {
            setGeneratorOpen(false);
            setSelectedStaffForGen(null);
            setExistingRecordForView(undefined);
            setIsReadOnlyModal(false);
            fetchAllData();
          }}
          onNavigate={onNavigate}
          initialType={selectedTypeForGen}
          existingRecord={existingRecordForView}
          readOnly={isReadOnlyModal}
        />
      )}

      {/* Reject Request Modal */}
      {requestRejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Reject {requestRejectTarget.requestType === 'relieving' ? 'Relieving' : 'Experience'} Request
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Staff Member: {requestRejectTarget.staffName}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Rejection Reason / Notes for Staff (Optional):
              </label>
              <textarea
                rows={3}
                placeholder="State reason for rejecting request (e.g., Pending clearance, dues, or invalid date)..."
                value={rejectionReasonInput}
                onChange={(e) => setRejectionReasonInput(e.target.value)}
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setRequestRejectTarget(null);
                  setRejectionReasonInput('');
                }}
                disabled={isProcessingAction}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectRequest}
                disabled={isProcessingAction}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {isProcessingAction ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reason Details Modal */}
      {reasonModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Request Reason & Details
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Staff: <span className="font-bold text-slate-800 dark:text-slate-200">{reasonModalData.staffName}</span>
                  {reasonModalData.empId ? ` (${reasonModalData.empId})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReasonModalData(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-300 transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Request Type
                </span>
                <span
                  className={`inline-block px-3 py-1 rounded-full text-xs font-bold border ${
                    reasonModalData.requestType === 'relieving'
                      ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  }`}
                >
                  {reasonModalData.requestType === 'relieving' ? 'Relieving Letter' : 'Experience Certificate'}
                </span>
              </div>

              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Full Reason / Purpose
                </span>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap">
                  {reasonModalData.reason}
                </div>
              </div>

              {reasonModalData.relievingDate && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Proposed Relieving Date
                  </span>
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-400 font-mono">
                    {reasonModalData.relievingDate}
                  </p>
                </div>
              )}

              {reasonModalData.comments && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Additional Notes / Comments
                  </span>
                  <p className="text-xs text-slate-600 dark:text-slate-300 italic bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
                    {reasonModalData.comments}
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setReasonModalData(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffRequestsView;
