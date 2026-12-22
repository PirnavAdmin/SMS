import React, { useState, useEffect } from 'react';
import {
  X, KeyRound, Copy, Check, Eye, EyeOff, Mail, Phone,
  Building2, UserCheck, AlertCircle, CheckCircle2, Download, Sparkles,
  Lock, Globe, FileText, ChevronDown
} from 'lucide-react';
import {
  SchoolItem,
  AdminItem,
  fetchAdminsApi,
  createAdminApi,
  resetAdminPasswordApi
} from '../../../api/superadmin';
import { useToast } from '../../../context/ToastContext';

const getInitials = (fullName: string): string => {
  const cleaned = fullName
    .replace(/^(dr|mr|mrs|ms|prof|shri|smt)\.?\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
};

interface CustomerLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  school: SchoolItem | null;
  onAdminUpdated?: () => void;
}

export const CustomerLoginModal: React.FC<CustomerLoginModalProps> = ({
  isOpen,
  onClose,
  school,
  onAdminUpdated
}) => {
  const { addToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [admin, setAdmin] = useState<AdminItem | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Mode: 'view' | 'create' | 'reset'
  const [mode, setMode] = useState<'view' | 'create' | 'reset'>('view');

  // Create Form State
  const [createForm, setCreateForm] = useState({
    fullName: '',
    email: '',
    mobileNumber: '',
    password: '',
    confirmPassword: ''
  });
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});

  // Reset Password State
  const [resetPassword, setResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showConfirmResetPassword, setShowConfirmResetPassword] = useState(false);
  const [showSlipDetails, setShowSlipDetails] = useState(false);
  const [resetError, setResetError] = useState('');

  // Latest generated/updated password to show in copy slip
  const [activePassword, setActivePassword] = useState<string | null>(null);

  const loadAdminForSchool = async () => {
    if (!school) return;
    setLoading(true);
    try {
      const allAdmins = await fetchAdminsApi();
      const matched = allAdmins.find(a => a.schoolId === school.schoolId);
      setAdmin(matched || null);
      if (!matched) {
        setMode('create');
        setCreateForm({
          fullName: school.principalName || `${school.schoolName} Administrator`,
          email: school.email || '',
          mobileNumber: school.phone || '',
          password: '',
          confirmPassword: ''
        });
      } else {
        setMode('view');
      }
    } catch (err) {
      console.error('Failed to load admin for school:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && school) {
      setCreateErrors({});
      setResetError('');
      setActivePassword(null);
      setShowCreatePassword(false);
      setShowResetPassword(false);
      setShowConfirmResetPassword(false);
      setResetPassword('');
      setConfirmResetPassword('');
      setShowSlipDetails(false);
      loadAdminForSchool();
    }
  }, [isOpen, school]);

  if (!isOpen || !school) return null;

  const loginPortalUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/?tenant=${encodeURIComponent(school.schoolCode.toLowerCase())}&portal=customer#login`
    : `https://${school.schoolCode.toLowerCase()}.sms.portal`;

  const handleGeneratePassword = (target: 'create' | 'reset') => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    let pwd = 'Pass@';
    for (let i = 0; i < 4; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    pwd += Math.floor(10 + Math.random() * 90);

    if (target === 'create') {
      setCreateForm(prev => ({ ...prev, password: pwd, confirmPassword: pwd }));
    } else {
      setResetPassword(pwd);
      setConfirmResetPassword(pwd);
    }
    addToast('info', 'Secure Password Generated', `Generated: ${pwd}`);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!createForm.fullName.trim()) errors.fullName = 'Full name is required';
    if (!createForm.email.trim()) errors.email = 'Email address is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.email.trim())) {
      errors.email = 'Please enter a valid email address';
    }

    const cleanPhone = (createForm.mobileNumber || '').trim();
    if (!cleanPhone) {
      errors.mobileNumber = 'Mobile number is required';
    } else {
      const digits = cleanPhone.replace(/\D/g, '');
      if (digits.length < 10) {
        errors.mobileNumber = 'Mobile number must be at least 10 digits';
      } else if (digits.length > 15) {
        errors.mobileNumber = 'Mobile number cannot exceed 15 digits';
      } else if (!/^[+]?[0-9\s\-()]{10,20}$/.test(cleanPhone)) {
        errors.mobileNumber = 'Please enter a valid mobile number (e.g. 9876543210)';
      }
    }

    if (!createForm.password) errors.password = 'Password is required';
    else if (createForm.password.length < 6) errors.password = 'Password must be at least 6 characters';
    if (createForm.password !== createForm.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }

    if (Object.keys(errors).length > 0) {
      setCreateErrors(errors);
      return;
    }

    setLoading(true);
    try {
      const created = await createAdminApi({
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim(),
        mobileNumber: createForm.mobileNumber.trim(),
        password: createForm.password,
        schoolId: school.schoolId
      });

      setAdmin(created);
      setActivePassword(createForm.password);
      setMode('view');
      addToast('success', 'Customer Login Created', `Admin credentials created for ${created.fullName}.`);
      onAdminUpdated?.();
    } catch (err: any) {
      setCreateErrors({ submit: err?.message || 'Failed to create customer login.' });
      addToast('error', 'Error', err?.message || 'Failed to create customer login.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admin) return;

    if (!resetPassword || resetPassword.length < 6) {
      setResetError('Password must be at least 6 characters.');
      return;
    }
    if (resetPassword !== confirmResetPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await resetAdminPasswordApi(admin.userId, resetPassword);
      setActivePassword(resetPassword);
      setMode('view');
      setResetPassword('');
      setConfirmResetPassword('');
      setResetError('');
      addToast('success', 'Password Updated', `Customer login password has been reset.`);
      onAdminUpdated?.();
    } catch (err: any) {
      setResetError(err?.message || 'Failed to reset password.');
      addToast('error', 'Error', err?.message || 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  };

  const customerAccessSlipText = `=====================================================
🎓 SCHOOL MANAGEMENT PORTAL - CLIENT ACCESS CREDENTIALS
=====================================================
Institution Name: ${school.schoolName}
School Code     : ${school.schoolCode}
Portal Login URL: ${loginPortalUrl}
Account URL     : https://${school.schoolCode}.sms.portal

ADMINISTRATOR CREDENTIALS:
-----------------------------------------------------
Admin Name      : ${admin?.fullName || createForm.fullName}
Login ID / Email: ${admin?.email || createForm.email}
Mobile Number   : ${admin?.mobileNumber || createForm.mobileNumber || 'N/A'}
Role Assigned   : School Administrator (Full Management Access)
Temporary Pass  : ${activePassword || '•••••••• (Click [Reset Password] to reveal or set a known password)'}

LOGIN INSTRUCTIONS FOR THE CUSTOMER:
1. Open the Portal Login URL: ${loginPortalUrl}
2. Enter your Administrator Email and Password.
3. Access your institutional dashboard to configure classes, students, staff, and fees.
=====================================================`;

  const handleCopyAccessSlip = async () => {
    try {
      await navigator.clipboard.writeText(customerAccessSlipText);
      setCopied(true);
      addToast('success', 'Credentials Copied', 'Customer access details copied to clipboard. Ready to send via WhatsApp or Email.');
      setTimeout(() => setCopied(false), 3000);
    } catch {
      addToast('info', 'Copy Failed', 'Please manually select and copy the text slip below.');
    }
  };

  const handleCopyField = async (value: string, fieldKey: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      addToast('success', `${label} Copied`, value);
      setTimeout(() => setCopiedField(prev => (prev === fieldKey ? null : prev)), 2000);
    } catch {
      addToast('info', 'Copy Failed', `Please copy the ${label.toLowerCase()} manually.`);
    }
  };

  const handleDownloadSlip = () => {
    const blob = new Blob([customerAccessSlipText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${school.schoolCode}_Customer_Login_Access.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast('success', 'Slip Downloaded', `Access slip saved as ${school.schoolCode}_Customer_Login_Access.txt.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight leading-tight">
                  Customer Login Access
                </h2>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60 whitespace-nowrap">
                  {school.schoolCode}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {school.schoolName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="no-glass w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 max-h-[75vh] overflow-y-auto space-y-4">

          {/* Loading State */}
          {loading && !admin && mode === 'view' && (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400">
              <div className="w-6 h-6 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-sky-600 animate-spin" />
              <span className="text-xs font-medium">Loading administrator access...</span>
            </div>
          )}

          {/* Mode 1: VIEW EXISTING CUSTOMER CREDENTIALS */}
          {mode === 'view' && admin && (
            <div className="space-y-4">

              {/* Customer Account Summary Card */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
                {/* Profile Row */}
                <div className="px-4 py-3.5 bg-white dark:bg-slate-800/80 border-b border-slate-200/80 dark:border-slate-700/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                      {getInitials(admin.fullName)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 dark:text-white truncate leading-tight">
                        {admin.fullName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        School Administrator
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60 shrink-0 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Active Access
                  </span>
                </div>

                {/* Credentials Details Grid */}
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      <Mail className="w-3 h-3" />
                      Login Email
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate" title={admin.email}>
                        {admin.email}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyField(admin.email, 'email', 'Email')}
                        aria-label="Copy login email"
                        className="no-glass p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:text-sky-400 dark:hover:bg-sky-950/50 transition-colors cursor-pointer shrink-0"
                      >
                        {copiedField === 'email' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      <Phone className="w-3 h-3" />
                      Phone / Mobile
                    </span>
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {admin.mobileNumber || 'Not specified'}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      <Building2 className="w-3 h-3" />
                      School Code / Tenant
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[13px] font-semibold text-sky-700 dark:text-sky-400 font-mono truncate">
                        {school.schoolCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyField(school.schoolCode, 'code', 'School Code')}
                        aria-label="Copy school code"
                        className="no-glass p-1 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 dark:hover:text-sky-400 dark:hover:bg-sky-950/50 transition-colors cursor-pointer shrink-0"
                      >
                        {copiedField === 'code' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-2 min-w-0 pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      <Globe className="w-3 h-3" />
                      Portal Login URL
                    </span>
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80">
                      <span
                        className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate select-all"
                        title={loginPortalUrl}
                      >
                        {loginPortalUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyField(loginPortalUrl, 'url', 'Portal URL')}
                        aria-label="Copy portal login URL"
                        className="no-glass inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-600 hover:bg-sky-50 dark:hover:text-sky-400 dark:hover:bg-sky-950/50 transition-colors cursor-pointer shrink-0"
                      >
                        {copiedField === 'url' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Password Status Banner */}
              {activePassword ? (
                <div className="p-3.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/90 dark:border-emerald-800/60 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 block">
                        Temporary password ready for handover
                      </span>
                      <span className="text-sm font-mono font-bold text-emerald-950 dark:text-emerald-100 select-all">
                        {activePassword}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyField(activePassword, 'password', 'Password')}
                    className="no-glass inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 transition-colors cursor-pointer shrink-0"
                  >
                    {copiedField === 'password' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'password' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-100/80 dark:bg-amber-900/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      Password saved securely
                    </p>
                    <p className="text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                      Encrypted upon creation and cannot be viewed. Use <strong className="font-semibold text-amber-950 dark:text-amber-100">Reset Password</strong> below to set a temporary password for handover.
                    </p>
                  </div>
                </div>
              )}

              {/* Handover Actions Row — Uniform height, radius, and border system */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyAccessSlip}
                  className={`no-glass h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm transition-colors cursor-pointer ${
                    copied
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white'
                  }`}
                >
                  {copied ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                  <span>{copied ? 'Access Copied!' : 'Copy Access'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSlip}
                  aria-label="Download access slip as a text file"
                  className="no-glass h-10 px-3.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 active:bg-slate-100 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-xs transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span>Download Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('reset')}
                  className="no-glass h-10 px-3.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 active:bg-slate-100 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-xs transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span>Reset Password</span>
                </button>
              </div>

              {/* Shareable Preview - Collapsible */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowSlipDetails(!showSlipDetails)}
                  className="no-glass w-full px-4 py-3 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-4 h-4 text-slate-400" />
                    <span>Handover Slip Preview</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-medium">
                    <span>{showSlipDetails ? 'Hide preview' : 'View text slip'}</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${showSlipDetails ? 'rotate-180' : ''}`}
                    />
                  </span>
                </button>
                {showSlipDetails && (
                  <pre className="p-4 bg-slate-950 text-slate-200 text-[11px] font-mono whitespace-pre-wrap overflow-x-auto max-h-48 border-t border-slate-800 select-all leading-relaxed">
                    {customerAccessSlipText}
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* Mode 2: PROVISION NEW CUSTOMER LOGIN (When no admin exists yet) */}
          {mode === 'create' && (
            <form onSubmit={handleCreateAdmin} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-amber-100/80 dark:bg-amber-900/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    Create Administrator Account for {school.schoolName}
                  </p>
                  <p className="text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                    Generate initial login access for the school principal or client. These credentials will allow them to manage their school portal.
                  </p>
                </div>
              </div>

              {createErrors.submit && (
                <div className="flex items-center gap-2 p-3 text-xs text-rose-700 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{createErrors.submit}</span>
                </div>
              )}

              <div className="space-y-3 text-xs">
                {/* Full Name */}
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Customer Admin Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={createForm.fullName}
                    onChange={e => setCreateForm({ ...createForm, fullName: e.target.value })}
                    placeholder="e.g. Dr. Johnathan Doe"
                    className={`w-full h-10 px-3 bg-white dark:bg-slate-800 border ${createErrors.fullName ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'} rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white transition-colors`}
                  />
                  {createErrors.fullName && <p className="text-[11px] text-rose-500 mt-1">{createErrors.fullName}</p>}
                </div>

                {/* Email Address */}
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Admin Login Email (Username) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={createForm.email}
                    onChange={e => setCreateForm({ ...createForm, email: e.target.value })}
                    placeholder="e.g. principal@greenwood.edu"
                    className={`w-full h-10 px-3 bg-white dark:bg-slate-800 border ${createErrors.email ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'} rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white transition-colors`}
                  />
                  {createErrors.email && <p className="text-[11px] text-rose-500 mt-1">{createErrors.email}</p>}
                </div>

                {/* Mobile Number */}
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Mobile / Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    value={createForm.mobileNumber}
                    onChange={e => {
                      setCreateForm({ ...createForm, mobileNumber: e.target.value });
                      if (createErrors.mobileNumber) {
                        setCreateErrors(prev => ({ ...prev, mobileNumber: '' }));
                      }
                    }}
                    placeholder="10-digit mobile number (e.g. 9876543210)"
                    className={`w-full h-10 px-3 bg-white dark:bg-slate-800 border ${createErrors.mobileNumber ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'} rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white transition-colors`}
                  />
                  {createErrors.mobileNumber && <p className="text-[11px] text-rose-500 mt-1">{createErrors.mobileNumber}</p>}
                </div>

                {/* Password with Auto-generator */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      Temporary Password <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleGeneratePassword('create')}
                      className="no-glass text-[11px] font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Generate Secure</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showCreatePassword ? 'text' : 'password'}
                      value={createForm.password}
                      onChange={e => setCreateForm({ ...createForm, password: e.target.value })}
                      placeholder="Min 6 characters"
                      className={`w-full h-10 px-3 pr-10 bg-white dark:bg-slate-800 border ${createErrors.password ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'} rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white font-mono transition-colors`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCreatePassword(!showCreatePassword)}
                      aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                      className="no-glass absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                    >
                      {showCreatePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {createErrors.password && <p className="text-[11px] text-rose-500 mt-1">{createErrors.password}</p>}
                </div>

                {/* Confirm Password */}
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm Password <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={createForm.confirmPassword}
                    onChange={e => setCreateForm({ ...createForm, confirmPassword: e.target.value })}
                    placeholder="Repeat password"
                    className={`w-full h-10 px-3 bg-white dark:bg-slate-800 border ${createErrors.confirmPassword ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'} rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white font-mono transition-colors`}
                  />
                  {createErrors.confirmPassword && <p className="text-[11px] text-rose-500 mt-1">{createErrors.confirmPassword}</p>}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200/80 dark:border-slate-800">
                {admin && (
                  <button
                    type="button"
                    onClick={() => setMode('view')}
                    className="no-glass h-10 px-4 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="no-glass h-10 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 active:bg-sky-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'Creating Account...' : 'Create & Handover Access'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Mode 3: RESET EXISTING PASSWORD */}
          {mode === 'reset' && admin && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-800/60 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-sky-100/80 dark:bg-sky-900/50 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-sky-900 dark:text-sky-200">
                    Reset Password for {admin.fullName}
                  </p>
                  <p className="text-sky-800/90 dark:text-sky-300/90 mt-0.5">
                    Update customer login credentials so they can regain immediate access to their portal.
                  </p>
                </div>
              </div>

              {resetError && (
                <div className="flex items-center gap-2 p-3 text-xs text-rose-700 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{resetError}</span>
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">New Password</label>
                    <button
                      type="button"
                      onClick={() => handleGeneratePassword('reset')}
                      className="no-glass text-[11px] font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Generate Secure</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      value={resetPassword}
                      onChange={e => setResetPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full h-10 px-3 pr-10 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white font-mono transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(!showResetPassword)}
                      title={showResetPassword ? "Hide password" : "Show password"}
                      aria-label={showResetPassword ? "Hide password" : "Show password"}
                      className="no-glass absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                    >
                      {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Confirm New Password</label>
                  <div className="relative">
                    <input
                      type={showConfirmResetPassword ? 'text' : 'password'}
                      value={confirmResetPassword}
                      onChange={e => setConfirmResetPassword(e.target.value)}
                      placeholder="Repeat new password"
                      className="w-full h-10 px-3 pr-10 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 dark:text-white font-mono transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmResetPassword(!showConfirmResetPassword)}
                      title={showConfirmResetPassword ? "Hide password" : "Show password"}
                      aria-label={showConfirmResetPassword ? "Hide password" : "Show password"}
                      className="no-glass absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                    >
                      {showConfirmResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="no-glass h-10 px-4 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="no-glass h-10 px-5 rounded-xl bg-sky-600 hover:bg-sky-700 active:bg-sky-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{loading ? 'Updating...' : 'Save New Password'}</span>
                </button>
              </div>
            </form>
          )}

        </div>

        {/* Modal Footer - Only displayed in 'view' mode to avoid duplicate Close actions on form screens */}
        {mode === 'view' && (
          <div className="px-6 py-3.5 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              School Tenant ID:{' '}
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                #{school.schoolId}
              </span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="no-glass h-9 px-4 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-xs transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
