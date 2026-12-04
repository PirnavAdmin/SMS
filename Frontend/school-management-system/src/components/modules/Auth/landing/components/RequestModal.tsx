import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CalendarCheck, CheckCircle2, Send, Mail, Loader2, AlertCircle } from 'lucide-react';
import { useToast } from '../../../../../context/ToastContext';
import { submitDemoRequestApi, DemoRequestItem } from '../../../../../api/superadmin';

interface RequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyName?: string;
  supportEmail?: string;
}

export const RequestModal: React.FC<RequestModalProps> = ({
  isOpen,
  onClose,
  companyName,
  supportEmail,
}) => {
  const { addToast } = useToast();
  const [fullName, setFullName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [userRole, setUserRole] = useState('School Administrator');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTimeSlot, setPreferredTimeSlot] = useState('Morning (9 AM - 12 PM)');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<DemoRequestItem | null>(null);

  const todayStr = new Date().toISOString().split('T')[0];

  useEffect(() => {
    if (isOpen) {
      setErrors({});
      setSubmitError(null);
      setSubmittedRecord(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (!fullName.trim() || fullName.trim().length < 2) {
      nextErrors.fullName = 'Please enter your full name.';
    }
    if (!schoolName.trim() || schoolName.trim().length < 2) {
      nextErrors.schoolName = 'Please enter your school or institution name.';
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 10) {
      nextErrors.phone = 'Please enter a valid 10-digit phone number.';
    }
    if (preferredDate && preferredDate < todayStr) {
      nextErrors.preferredDate = 'Preferred date cannot be in the past.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const resetFormFields = () => {
    setFullName('');
    setSchoolName('');
    setEmail('');
    setPhone('');
    setUserRole('School Administrator');
    setPreferredDate('');
    setPreferredTimeSlot('Morning (9 AM - 12 PM)');
    setMessage('');
    setErrors({});
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !validate()) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const saved = await submitDemoRequestApi({
        fullName: fullName.trim(),
        schoolName: schoolName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        userRole,
        preferredDate: preferredDate || undefined,
        preferredTimeSlot,
        notes: message.trim() || undefined,
      });

      setSubmittedRecord(saved);
      addToast(
        'success',
        'Demo Request Submitted',
        `Reference ${saved.referenceNo} received for ${saved.schoolName}.`,
      );
    } catch (err: any) {
      const msg = err?.message || 'Unable to submit demo request. Please try again.';
      setSubmitError(msg);
      addToast('error', 'Submission Failed', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    if (submittedRecord) {
      resetFormFields();
    }
    setSubmittedRecord(null);
    setErrors({});
    setSubmitError(null);
    onClose();
  };

  const mailtoSubject = encodeURIComponent(
    `[Book a Demo] ${submittedRecord?.schoolName || schoolName.trim() || 'School Inquiry'} (${submittedRecord?.referenceNo || ''})`,
  );
  const mailtoBody = encodeURIComponent(
    `Reference: ${submittedRecord?.referenceNo || '-'}\nName: ${submittedRecord?.fullName || fullName}\nRole: ${submittedRecord?.userRole || userRole}\nSchool: ${submittedRecord?.schoolName || schoolName}\nEmail: ${submittedRecord?.email || email}\nPhone: ${submittedRecord?.phone || phone}\nPreferred Date: ${submittedRecord?.preferredDate || preferredDate || 'Flexible'} (${submittedRecord?.preferredTimeSlot || preferredTimeSlot})\nNotes: ${submittedRecord?.notes || message || 'N/A'}`,
  );

  return createPortal(
    <div
      data-lenis-prevent
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0f172a]/50 p-4 backdrop-blur-sm overscroll-contain"
      onClick={() => {
        if (!isSubmitting) handleResetAndClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-modal-title"
        data-lenis-prevent
        className="relative flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#dceaf2] bg-white shadow-[0_24px_60px_rgba(15,23,42,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#eef4f8] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e5f5fc] text-[#087bae]">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 id="request-modal-title" className="text-base font-bold text-[#172334] sm:text-lg">
                {submittedRecord ? 'Demo Scheduled' : 'Book a Demo'}
              </h3>
              <p className="text-xs text-[#64748b]">
                {submittedRecord
                  ? `${companyName ? `${companyName} • ` : ''}Reference ${submittedRecord.referenceNo}`
                  : 'Schedule a live walkthrough tailored for your school.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleResetAndClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#64748b] transition-colors hover:bg-[#f0f9fd] hover:text-[#172334] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          data-lenis-prevent
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
        >
          {submittedRecord ? (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#ecfdf5] text-[#10b981]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h4 className="text-lg font-bold text-[#172334]">
                  Thank you, {submittedRecord.fullName}!
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-[#64748b] sm:text-sm">
                  Your demo request has been recorded with reference{' '}
                  <span className="font-mono font-bold text-[#087bae]">{submittedRecord.referenceNo}</span>.
                  {submittedRecord.emailSent
                    ? ' A confirmation email has been dispatched to your inbox.'
                    : ' Our onboarding team will reach out shortly to confirm your session.'}
                </p>
              </div>

              <div className="mx-auto max-w-md space-y-1.5 rounded-xl border border-[#dceaf2] bg-[#f5f9fc] p-4 text-left text-xs text-[#475569]">
                <div><span className="font-semibold text-[#172334]">School:</span> {submittedRecord.schoolName}</div>
                <div><span className="font-semibold text-[#172334]">Contact:</span> {submittedRecord.email} • {submittedRecord.phone}</div>
                <div><span className="font-semibold text-[#172334]">Role:</span> {submittedRecord.userRole}</div>
                <div>
                  <span className="font-semibold text-[#172334]">Preferred Slot:</span>{' '}
                  {submittedRecord.preferredDate || 'Flexible Date'} ({submittedRecord.preferredTimeSlot})
                </div>
                {submittedRecord.notes && (
                  <div><span className="font-semibold text-[#172334]">Notes:</span> {submittedRecord.notes}</div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {supportEmail && (
                  <a
                    href={`mailto:${supportEmail}?subject=${mailtoSubject}&body=${mailtoBody}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dceaf2] bg-white px-4 py-2 text-xs font-semibold text-[#087bae] hover:bg-[#f0f9fd] transition-colors"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Send Copy via Email
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="rounded-xl bg-[#087bae] px-5 py-2 text-xs font-semibold text-white hover:bg-[#076996] transition-colors cursor-pointer sm:text-sm"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form id="landing-demo-form" data-skip-global-validation="true" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              {submitError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#172334]">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    disabled={isSubmitting}
                    placeholder="e.g. Rajesh Sharma"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (errors.fullName) setErrors((p) => ({ ...p, fullName: '' }));
                    }}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none transition-colors ${
                      errors.fullName ? 'border-rose-400 bg-rose-50/40' : 'border-[#dceaf2] bg-[#f8fbfd] focus:border-[#087bae] focus:bg-white'
                    }`}
                  />
                  {errors.fullName && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.fullName}</p>}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#172334]">
                    School / Institution Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    disabled={isSubmitting}
                    placeholder="e.g. Greenwood Public School"
                    value={schoolName}
                    onChange={(e) => {
                      setSchoolName(e.target.value);
                      if (errors.schoolName) setErrors((p) => ({ ...p, schoolName: '' }));
                    }}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none transition-colors ${
                      errors.schoolName ? 'border-rose-400 bg-rose-50/40' : 'border-[#dceaf2] bg-[#f8fbfd] focus:border-[#087bae] focus:bg-white'
                    }`}
                  />
                  {errors.schoolName && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.schoolName}</p>}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#172334]">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    disabled={isSubmitting}
                    placeholder="Enter email address"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errors.email) setErrors((p) => ({ ...p, email: '' }));
                    }}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none transition-colors ${
                      errors.email ? 'border-rose-400 bg-rose-50/40' : 'border-[#dceaf2] bg-[#f8fbfd] focus:border-[#087bae] focus:bg-white'
                    }`}
                  />
                  {errors.email && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.email}</p>}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#172334]">
                    Phone / Mobile Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    disabled={isSubmitting}
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setPhone(digits);
                      if (errors.phone) setErrors((p) => ({ ...p, phone: '' }));
                    }}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none transition-colors ${
                      errors.phone ? 'border-rose-400 bg-rose-50/40' : 'border-[#dceaf2] bg-[#f8fbfd] focus:border-[#087bae] focus:bg-white'
                    }`}
                  />
                  {errors.phone && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.phone}</p>}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#172334]">Your Role</label>
                  <select
                    disabled={isSubmitting}
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value)}
                    className="w-full rounded-xl border border-[#dceaf2] bg-[#f8fbfd] px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none focus:border-[#087bae] focus:bg-white cursor-pointer"
                  >
                    <option value="School Administrator">School Administrator</option>
                    <option value="Principal / Director">Principal / Director</option>
                    <option value="Trustee / Management">Trustee / Management</option>
                    <option value="IT / Operations Head">IT / Operations Head</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#172334]">Preferred Time Slot</label>
                  <select
                    disabled={isSubmitting}
                    value={preferredTimeSlot}
                    onChange={(e) => setPreferredTimeSlot(e.target.value)}
                    className="w-full rounded-xl border border-[#dceaf2] bg-[#f8fbfd] px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none focus:border-[#087bae] focus:bg-white cursor-pointer"
                  >
                    <option value="Morning (9 AM - 12 PM)">Morning (9 AM - 12 PM)</option>
                    <option value="Afternoon (12 PM - 4 PM)">Afternoon (12 PM - 4 PM)</option>
                    <option value="Evening (4 PM - 7 PM)">Evening (4 PM - 7 PM)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#172334]">Preferred Demo Date</label>
                <input
                  type="date"
                  min={todayStr}
                  disabled={isSubmitting}
                  value={preferredDate}
                  onChange={(e) => {
                    setPreferredDate(e.target.value);
                    if (errors.preferredDate) setErrors((p) => ({ ...p, preferredDate: '' }));
                  }}
                  className="w-full rounded-xl border border-[#dceaf2] bg-[#f8fbfd] px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none focus:border-[#087bae] focus:bg-white"
                />
                {errors.preferredDate && <p className="mt-1 text-[11px] font-semibold text-rose-500">{errors.preferredDate}</p>}
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#172334]">Notes / Requirements</label>
                <textarea
                  rows={2}
                  disabled={isSubmitting}
                  placeholder="Optional message or modules you want to focus on..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full resize-none rounded-xl border border-[#dceaf2] bg-[#f8fbfd] px-3.5 py-2.5 text-xs font-medium text-[#172334] outline-none focus:border-[#087bae] focus:bg-white"
                />
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        {!submittedRecord && (
          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-[#eef4f8] bg-[#f8fbfd] px-5 py-3 sm:px-6">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleResetAndClose}
              className="rounded-xl border border-[#dceaf2] bg-white px-4 py-2 text-xs font-semibold text-[#64748b] hover:text-[#172334] disabled:opacity-50 transition-colors cursor-pointer sm:text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="landing-demo-form"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#087bae] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#076996] disabled:opacity-60 transition-colors cursor-pointer sm:text-sm"
            >
              {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {isSubmitting ? 'Submitting...' : 'Book a Demo'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
