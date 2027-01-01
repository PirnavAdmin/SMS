import React, { useEffect, useState } from 'react';
import {
  CalendarPlus,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  bookDoctorAppointmentFromGrowthApi,
  createCheckupScheduleApi,
  createPrescriptionApi,
  createReferralApi,
  deleteCheckupScheduleApi,
  downloadMedicalDocumentApi,
  fetchAvailableDoctorsApi,
  fetchCheckupSchedulesApi,
  fetchCheckupTrackingApi,
  fetchHealthMeasurementsApi,
  fetchHealthNotificationsApi,
  fetchHealthReportApi,
  fetchHealthSettingsApi,
  fetchInfirmaryVisitsApi,
  fetchMedicalDocumentsApi,
  fetchMedicationRecordsApi,
  fetchPrescriptionsApi,
  fetchReferralsApi,
  fetchStudentHealthProfilesApi,
  generateUpcomingCheckupsApi,
  recordCheckupResultApi,
  recordHealthMeasurementApi,
  updateCheckupScheduleApi,
  updateHealthSettingsApi,
  uploadMedicalDocumentApi,
} from '../../../api/healthApi';
import { PaginationBar } from './PaginationBar';
import { PersonSearchPicker } from './PersonSearchPicker';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { useToast } from '../../../context/ToastContext';
import { exportToExcel } from '../../../utils/excelExport';
import {
  fieldClass,
  validateBloodPressureText,
  validateCustomIntervalDays,
  validateEmail,
  validateHeightCm,
  validateWeightKg,
} from './healthValidation';
import type {
  DoctorOption,
} from '../../../api/healthApi';
import type {
  HealthCheckupSchedule,
  HealthMeasurement,
  HealthModuleSettings,
  MedicalPrescription,
  StudentHealthSummary,
} from '../../../types/health';

export const BloodGroupRecordsView: React.FC = () => {
  const [rows, setRows] = useState<StudentHealthSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [bgFilter, setBgFilter] = useState('All');
  const [bgSearch, setBgSearch] = useState('');
  const [bgStatusFilter, setBgStatusFilter] = useState('All');

  useEffect(() => {
    fetchStudentHealthProfilesApi(bgSearch.trim() || undefined, bgFilter, page, pageSize)
      .then((res) => { setRows(res.items); setTotal(res.total); })
      .catch(() => { setRows([]); setTotal(0); });
  }, [bgFilter, bgSearch, page]);

  const filteredRows = bgStatusFilter === 'All'
    ? rows
    : rows.filter((r) => r.bloodGroupStatus === bgStatusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', 'Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
            <button
              key={bg}
              type="button"
              onClick={() => { setBgFilter(bg); setPage(1); }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                bgFilter === bg
                  ? 'bg-[var(--primary-color)] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[var(--primary-color)]/40'
              }`}
            >
              {bg}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={bgSearch}
            onChange={(e) => { setBgSearch(e.target.value); setPage(1); }}
            placeholder="Search student or admission no..."
            className="w-full sm:w-52 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[var(--primary-color)] focus:outline-none"
          />
          <select
            value={bgStatusFilter}
            onChange={(e) => setBgStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="All">All Statuses</option>
            <option value="Verified">Verified</option>
            <option value="Not Verified">Not Verified</option>
            <option value="Unknown">Unknown</option>
          </select>
          <button
            type="button"
            onClick={() => exportToExcel(filteredRows.map((r) => ({
              AdmissionNo: r.admissionNumber,
              StudentName: r.studentName,
              Class: `${r.className} ${r.sectionName}`.trim(),
              BloodGroup: r.bloodGroup,
              VerificationStatus: r.bloodGroupStatus,
              EmergencyContact: r.emergencyContactPhone || '',
            })), 'Blood_Group_Records')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--secondary-color)]/30 bg-[var(--secondary-color)]/10 px-3.5 py-2 text-xs font-semibold text-[var(--secondary-color)] hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" /> Export Excel
          </button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-slate-200 text-center text-xs">
          <thead className="bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3 text-center whitespace-nowrap">Admission No</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">Student Name</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">Class &amp; Section</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">Blood Group</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">Verification Status</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">Emergency Contact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={6} className={`px-4 py-6 text-center font-medium ${bgSearch.trim() || bgStatusFilter !== 'All' || bgFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
                  {bgSearch.trim()
                    ? `No students found matching "${bgSearch.trim()}".`
                    : 'No blood group records match the selected filters.'}
                </td>
              </tr>
            ) : filteredRows.map((r) => (
              <tr key={r.studentId} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 text-center font-medium text-slate-700 whitespace-nowrap">{r.admissionNumber}</td>
                <td className="px-4 py-3 text-center font-semibold text-slate-900 whitespace-nowrap">{r.studentName}</td>
                <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">{r.className} {r.sectionName}</td>
                <td className="px-4 py-3 text-center font-bold text-[var(--primary-color)] whitespace-nowrap">{r.bloodGroup}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                    r.bloodGroupStatus === 'Verified'
                      ? 'bg-[var(--primary-color)]/10 text-[var(--primary-color)]'
                      : r.bloodGroupStatus === 'Not Verified'
                        ? 'bg-[var(--secondary-color)]/10 text-[var(--secondary-color)]'
                        : 'bg-slate-100 text-slate-600'
                  }`}>
                    {r.bloodGroupStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">{r.emergencyContactPhone || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
    </div>
  );
};

export const HeightWeightMonitoringView: React.FC = () => {
  const { addToast } = useToast();
  const [measurements, setMeasurements] = useState<HealthMeasurement[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [healthFilter, setHealthFilter] = useState<'All' | 'Healthy' | 'Unhealthy'>('All');
  const [growthSearch, setGrowthSearch] = useState('');
  const [measFormError, setMeasFormError] = useState('');
  const [form, setForm] = useState({
    personType: '' as '' | 'Student' | 'Staff',
    studentId: '',
    staffId: '',
    heightCm: '',
    weightKg: '',
    notes: '',
  });

  const load = () => {
    fetchHealthMeasurementsApi(
      form.personType || 'All',
      undefined,
      undefined,
      page,
      pageSize,
      healthFilter === 'All' ? undefined : healthFilter.toLowerCase()
    )
      .then((res) => { setMeasurements(res.items); setTotal(res.total); })
      .catch(() => { setMeasurements([]); setTotal(0); });
  };

  useEffect(() => {
    load();
  }, [page, form.personType, healthFilter]);

  const [measErrors, setMeasErrors] = useState<Record<string, string>>({});
  const [isSavingMeas, setIsSavingMeas] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingMeas) return;
    const errs: Record<string, string> = {};
    if (!form.personType) {
      errs.personType = 'Select patient type.';
    } else if (form.personType === 'Student' && !form.studentId) {
      errs.patient = 'Select a student from the list.';
    } else if (form.personType === 'Staff' && !form.staffId) {
      errs.patient = 'Select a staff member from the list.';
    }
    const hErr = validateHeightCm(form.heightCm, true);
    const wErr = validateWeightKg(form.weightKg, true);
    if (hErr) errs.heightCm = hErr;
    if (wErr) errs.weightKg = wErr;
    const heightCm = Number(form.heightCm);
    const weightKg = Number(form.weightKg);
    setMeasErrors(errs);
    if (Object.keys(errs).length > 0) {
      setMeasFormError(Object.values(errs)[0]);
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setMeasFormError('');
    setIsSavingMeas(true);
    try {
      await recordHealthMeasurementApi({
        personType: form.personType,
        studentId: form.personType === 'Student' ? Number(form.studentId) : null,
        staffId: form.personType === 'Staff' ? Number(form.staffId) : null,
        heightCm,
        weightKg,
        notes: form.notes,
      });
      addToast('success', 'Measurement saved.');
      setForm({ personType: '', studentId: '', staffId: '', heightCm: '', weightKg: '', notes: '' });
      load();
    } catch (err: any) {
      addToast('error', err.message || 'Unable to save measurement.');
    } finally {
      setIsSavingMeas(false);
    }
  };

  const isHealthyCategory = (cat?: string) => (cat || '').toLowerCase().includes('healthy');
  const healthyCount = measurements.filter((m) => isHealthyCategory(m.growthReferenceCategory)).length;
  const unhealthyCount = measurements.length - healthyCount;

  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [bookingTarget, setBookingTarget] = useState<HealthMeasurement | null>(null);
  const [bookingSaving, setBookingSaving] = useState(false);

  useEffect(() => {
    if (!bookingTarget) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [bookingTarget]);
  const [bookingErrors, setBookingErrors] = useState<Record<string, string>>({});
  const [bookingForm, setBookingForm] = useState({
    doctorUserId: '',
    doctorName: '',
    doctorEmail: '',
    scheduledDate: '',
    reason: '',
    notes: '',
    appointmentMode: '' as '' | 'Virtual' | 'In-Person',
  });

  const openBookDoctorModal = async (m: HealthMeasurement) => {
    setBookingTarget(m);
    setBookingErrors({});
    setBookingForm({
      doctorUserId: '',
      doctorName: '',
      doctorEmail: '',
      scheduledDate: '',
      reason: '',
      notes: '',
      appointmentMode: '',
    });

    try {
      const list = await fetchAvailableDoctorsApi();
      setDoctors(list);
    } catch {
      setDoctors([]);
    }
  };

  const handleBookDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingTarget) return;
    const errs: Record<string, string> = {};
    if (!bookingForm.doctorName.trim()) errs.doctorName = 'Select or enter the doctor name.';
    const emailErr = validateEmail(bookingForm.doctorEmail);
    if (emailErr) errs.doctorEmail = emailErr;
    if (!bookingForm.appointmentMode) errs.appointmentMode = 'Select appointment mode.';
    if (!bookingForm.scheduledDate) errs.scheduledDate = 'Select appointment date & time.';
    if (!bookingForm.reason.trim()) errs.reason = 'Enter appointment reason.';
    setBookingErrors(errs);
    if (Object.keys(errs).length > 0) {
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setBookingSaving(true);
    try {
      const res = await bookDoctorAppointmentFromGrowthApi({
        personType: bookingTarget.personType,
        studentId: bookingTarget.studentId ?? null,
        staffId: bookingTarget.staffId ?? null,
        measurementId: bookingTarget.id,
        doctorUserId: bookingForm.doctorUserId ? Number(bookingForm.doctorUserId) : null,
        doctorName: bookingForm.doctorName.trim(),
        doctorEmail: bookingForm.doctorEmail.trim() || undefined,
        scheduledDate: new Date(bookingForm.scheduledDate).toISOString(),
        reason: bookingForm.reason.trim(),
        notes: bookingForm.notes.trim() || undefined,
        appointmentMode: bookingForm.appointmentMode as 'Virtual' | 'In-Person',
      });
      const notes: string[] = ['Doctor appointment scheduled'];
      if (res.parentMessaged || res.parentEmailSent) notes.push('parent notified');
      if (res.doctorMessaged || res.doctorEmailSent) notes.push('doctor notified');
      addToast(`${notes.join(' • ')}.`, 'success');
      setBookingTarget(null);
    } catch (err: any) {
      addToast(err?.message || 'Failed to book doctor appointment.', 'error');
    } finally {
      setBookingSaving(false);
    }
  };

  const handlePrintMeasurements = () => {
    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) {
      addToast('Please allow pop-ups to print the report.', 'error');
      return;
    }
    const rowsHtml = measurements
      .map((m) => {
        const healthy = isHealthyCategory(m.growthReferenceCategory);
        return `<tr>
          <td>${new Date(m.measurementDate).toLocaleDateString()}</td>
          <td>${m.personName ?? '-'} (${m.personType})</td>
          <td>${m.heightCm} cm</td>
          <td>${m.weightKg} kg</td>
          <td><strong>${m.bmi}</strong></td>
          <td>${healthy ? 'Healthy' : 'Needs Attention'}</td>
          <td>${m.growthReferenceCategory ?? '-'}</td>
          <td>${m.recordedBy ?? '-'}</td>
        </tr>`;
      })
      .join('');

    const primaryHex = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim() || '#1e293b';
    win.document.write(`<!doctype html><html><head><title>Height & Weight Monitoring Report</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
        h2 { margin: 0 0 4px; color: ${primaryHex}; }
        p { margin: 0 0 16px; font-size: 12px; color: #475569; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: center; }
        th { background: #f1f5f9; }
      </style></head><body>
      <h2>Height &amp; Weight Monitoring Report (${form.personType || 'All'})</h2>
      <p>Health Filter: ${healthFilter} &bull; Generated: ${new Date().toLocaleString()} &bull; Records: ${measurements.length}</p>
      <table><thead><tr>
        <th>Date</th><th>Patient</th><th>Height</th><th>Weight</th><th>BMI</th><th>Health Status</th><th>Growth Reference</th><th>Recorded By</th>
      </tr></thead><tbody>${rowsHtml}</tbody></table>
      <script>window.onload = function(){ window.print(); };</script>
    </body></html>`);
    win.document.close();
  };

  return (
    <div className="space-y-2.5">
      <form data-skip-global-validation="true" noValidate onSubmit={handleSubmit} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 md:grid-cols-6 items-start text-xs">
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Type <span className="text-rose-600">*</span>
          </label>
          <select
            value={form.personType}
            onChange={(e) => { setForm({ ...form, personType: e.target.value as '' | 'Student' | 'Staff', studentId: '', staffId: '' }); if (measErrors.personType) setMeasErrors((p) => ({ ...p, personType: '' })); setPage(1); }}
            className={`w-full rounded-xl border p-2 ${measErrors.personType ? 'border-red-400' : 'border-slate-200'}`}
          >
            <option value="">Select Type</option>
            <option value="Student">Student</option>
            <option value="Staff">Staff</option>
          </select>
          {measErrors.personType && <p className="mt-1 text-[11px] font-medium text-red-600">{measErrors.personType}</p>}
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            {form.personType || 'Patient'} <span className="text-[var(--secondary-color)]">*</span>
          </label>
          <PersonSearchPicker
            personType={form.personType === 'Staff' ? 'Staff' : 'Student'}
            selectedId={form.personType === 'Student' ? form.studentId : form.staffId}
            required
            error={Boolean(measErrors.patient)}
            onSelect={(p) => {
              if (measErrors.patient) setMeasErrors((prev) => ({ ...prev, patient: '' }));
              if (!p) setForm({ ...form, studentId: '', staffId: '' });
              else if (p.kind === 'Student') setForm({ ...form, studentId: String(p.data.studentId), staffId: '' });
              else setForm({ ...form, staffId: String(p.data.staffId), studentId: '' });
            }}
          />
          {measErrors.patient && <p className="mt-1 text-[11px] font-medium text-red-600">{measErrors.patient}</p>}
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Height (cm) <span className="text-[var(--secondary-color)]">*</span>
          </label>
          <input
            type="text"
            inputMode="decimal"
            placeholder="e.g. 145"
            value={form.heightCm}
            onChange={(e) => {
              const val = e.target.value;
              setForm({ ...form, heightCm: val });
              setMeasErrors((p) => ({ ...p, heightCm: validateHeightCm(val, true) }));
            }}
            className={fieldClass(Boolean(measErrors.heightCm))}
          />
          {measErrors.heightCm && <p className="mt-1 text-[11px] font-medium text-red-600">{measErrors.heightCm}</p>}
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Weight (kg) <span className="text-[var(--secondary-color)]">*</span>
          </label>
          <input
            type="text"
            inputMode="decimal"
            placeholder="e.g. 42"
            value={form.weightKg}
            onChange={(e) => {
              const val = e.target.value;
              setForm({ ...form, weightKg: val });
              setMeasErrors((p) => ({ ...p, weightKg: validateWeightKg(val, true) }));
            }}
            className={fieldClass(Boolean(measErrors.weightKg))}
          />
          {measErrors.weightKg && <p className="mt-1 text-[11px] font-medium text-red-600">{measErrors.weightKg}</p>}
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">Notes</label>
          <input placeholder="Optional notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-xl border border-slate-200 p-2" />
        </div>
        <div className="md:pt-[22px]">
          <button type="submit" disabled={isSavingMeas} className="w-full rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed">
            {isSavingMeas ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
              </>
            ) : (
              'Record Measurement'
            )}
          </button>
        </div>
      </form>

      {measFormError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {measFormError}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
        <div className="w-full sm:w-64">
          <input
            value={growthSearch}
            onChange={(e) => setGrowthSearch(e.target.value)}
            placeholder="Search patient or notes..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-[var(--primary-color)] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <span className="font-semibold text-slate-600">Health Status:</span>
          {([
            { id: 'All', label: 'All' },
            { id: 'Healthy', label: `Healthy (${healthyCount})` },
            { id: 'Unhealthy', label: `Needs Attention (${unhealthyCount})` },
          ] as const).map((hf) => (
            <button
              key={hf.id}
              type="button"
              onClick={() => { setHealthFilter(hf.id); setPage(1); }}
              className={`rounded-xl px-3 py-1.5 font-semibold whitespace-nowrap transition cursor-pointer ${
                healthFilter === hf.id
                  ? hf.id === 'Unhealthy'
                    ? 'bg-[var(--secondary-color)] text-white shadow-sm'
                    : 'bg-[var(--primary-color)] text-white shadow-sm'
                  : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {hf.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handlePrintMeasurements}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>

      {(() => {
        const q = growthSearch.trim().toLowerCase();
        const filteredMeasurements = q
          ? measurements.filter((m) =>
              [m.personName, m.personType, m.growthReferenceCategory, m.recordedBy, m.notes]
                .some((val) => String(val || '').toLowerCase().includes(q))
            )
          : measurements;
        return (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-slate-200 text-center text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Date</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Patient</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Height (cm)</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Weight (kg)</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">BMI</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Health Status</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Pediatric / Growth Reference</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Recorded By</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMeasurements.length === 0 ? (
                  <tr>
                    <td colSpan={9} className={`px-4 py-6 text-center font-medium ${q ? 'text-red-600' : 'text-slate-400'}`}>
                      {q
                        ? `No measurements found matching "${growthSearch.trim()}".`
                        : 'No matching measurements found.'}
                    </td>
                  </tr>
                ) : filteredMeasurements.map((m) => {
                  const healthy = isHealthyCategory(m.growthReferenceCategory);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">{new Date(m.measurementDate).toLocaleDateString()}</td>
                      <td className="px-4 py-3 text-center font-semibold text-slate-900 whitespace-nowrap">{m.personName} ({m.personType})</td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">{m.heightCm} cm</td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">{m.weightKg} kg</td>
                      <td className="px-4 py-3 text-center font-bold text-[var(--primary-color)] whitespace-nowrap">{m.bmi}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                          healthy
                            ? 'bg-[var(--primary-color)]/10 text-[var(--primary-color)]'
                            : 'bg-[var(--secondary-color)]/10 text-[var(--secondary-color)]'
                        }`}>
                          {healthy ? 'Healthy' : 'Needs Attention'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-slate-700">{m.growthReferenceCategory}</td>
                      <td className="px-4 py-3 text-center text-slate-500 whitespace-nowrap">{m.recordedBy}</td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => openBookDoctorModal(m)}
                          className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                            healthy
                              ? 'border border-[var(--primary-color)]/30 text-[var(--primary-color)] hover:bg-[var(--primary-color)]/5'
                              : 'bg-[var(--secondary-color)] text-white hover:opacity-90'
                          }`}
                        >
                          <Stethoscope className="h-3 w-3" /> Book Doctor
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })()}
      <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />

      {bookingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" noValidate onSubmit={handleBookDoctor} className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-xl text-xs">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 pt-4 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Send to Doctor &amp; Book Appointment</h3>
                <p className="text-[11px] text-slate-500">
                  {bookingTarget.personName} ({bookingTarget.personType}) • BMI {bookingTarget.bmi}
                </p>
              </div>
              <button type="button" onClick={() => setBookingTarget(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3 space-y-3 custom-scrollbar">
            {doctors.length > 0 && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Select Concerned Doctor <span className="text-rose-600">*</span>
                </label>
                <select
                  value={bookingForm.doctorUserId || bookingForm.doctorName}
                  onChange={(e) => {
                    if (!e.target.value) {
                      setBookingForm({ ...bookingForm, doctorUserId: '', doctorName: '', doctorEmail: '' });
                      return;
                    }
                    const doc = doctors.find((d) => String(d.userId ?? d.fullName) === e.target.value);
                    if (doc) {
                      setBookingForm({
                        ...bookingForm,
                        doctorUserId: doc.userId ? String(doc.userId) : '',
                        doctorName: doc.fullName,
                        doctorEmail: doc.email || '',
                      });
                      if (bookingErrors.doctorName) setBookingErrors((p) => ({ ...p, doctorName: '' }));
                    }
                  }}
                  className={`w-full rounded-xl border p-2 ${bookingErrors.doctorName ? 'border-red-400' : 'border-slate-200'}`}
                >
                  <option value="">Select Doctor</option>
                  {doctors.map((d) => (
                    <option key={d.userId ?? d.fullName} value={d.userId ? String(d.userId) : d.fullName}>
                      {d.fullName} {d.email ? `(${d.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Doctor Name <span className="text-rose-600">*</span>
              </label>
              <input
                required
                placeholder="Enter doctor name"
                value={bookingForm.doctorName}
                onChange={(e) => { setBookingForm({ ...bookingForm, doctorName: e.target.value }); if (bookingErrors.doctorName) setBookingErrors((p) => ({ ...p, doctorName: '' })); }}
                className={`w-full rounded-xl border p-2 ${bookingErrors.doctorName ? 'border-red-400' : 'border-slate-200'}`}
              />
              {bookingErrors.doctorName && <p className="mt-1 text-[11px] font-medium text-red-600">{bookingErrors.doctorName}</p>}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">Doctor Email (optional)</label>
              <input
                type="email"
                placeholder="Enter doctor email"
                value={bookingForm.doctorEmail}
                onChange={(e) => {
                  const val = e.target.value;
                  setBookingForm({ ...bookingForm, doctorEmail: val });
                  setBookingErrors((p) => ({ ...p, doctorEmail: validateEmail(val) }));
                }}
                className={fieldClass(Boolean(bookingErrors.doctorEmail))}
              />
              {bookingErrors.doctorEmail && <p className="mt-1 text-[11px] font-medium text-red-600">{bookingErrors.doctorEmail}</p>}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Appointment Mode <span className="text-rose-600">*</span>
              </label>
              <select
                value={bookingForm.appointmentMode}
                onChange={(e) => { setBookingForm({ ...bookingForm, appointmentMode: e.target.value as '' | 'Virtual' | 'In-Person' }); if (bookingErrors.appointmentMode) setBookingErrors((p) => ({ ...p, appointmentMode: '' })); }}
                className={`w-full rounded-xl border p-2 ${bookingErrors.appointmentMode ? 'border-red-400' : 'border-slate-200'}`}
              >
                <option value="">Select Mode</option>
                <option value="Virtual">Virtual Consultation (Video Call)</option>
                <option value="In-Person">In-Person (Medical Room)</option>
              </select>
              {bookingErrors.appointmentMode && <p className="mt-1 text-[11px] font-medium text-red-600">{bookingErrors.appointmentMode}</p>}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Appointment Date &amp; Time <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="datetime-local"
                value={bookingForm.scheduledDate}
                onChange={(e) => { setBookingForm({ ...bookingForm, scheduledDate: e.target.value }); if (bookingErrors.scheduledDate) setBookingErrors((p) => ({ ...p, scheduledDate: '' })); }}
                className={`w-full rounded-xl border p-2 ${bookingErrors.scheduledDate ? 'border-red-400' : 'border-slate-200'}`}
              />
              {bookingErrors.scheduledDate && <p className="mt-1 text-[11px] font-medium text-red-600">{bookingErrors.scheduledDate}</p>}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Reason <span className="text-rose-600">*</span>
              </label>
              <input
                required
                placeholder="Enter appointment reason"
                value={bookingForm.reason}
                onChange={(e) => { setBookingForm({ ...bookingForm, reason: e.target.value }); if (bookingErrors.reason) setBookingErrors((p) => ({ ...p, reason: '' })); }}
                className={`w-full rounded-xl border p-2 ${bookingErrors.reason ? 'border-red-400' : 'border-slate-200'}`}
              />
              {bookingErrors.reason && <p className="mt-1 text-[11px] font-medium text-red-600">{bookingErrors.reason}</p>}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">Notes</label>
              <textarea
                rows={2}
                placeholder="Additional clinical instructions..."
                value={bookingForm.notes}
                onChange={(e) => setBookingForm({ ...bookingForm, notes: e.target.value })}
                className="w-full rounded-lg border border-slate-200 p-2"
              />
            </div>

            <p className="rounded-lg bg-sky-50 p-2 text-[11px] text-sky-800">
              Booking sends an email &amp; in-app message to both the parent/patient and the concerned doctor, and adds this appointment to both portals.
            </p>
            </div>

            <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button type="button" onClick={() => setBookingTarget(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={bookingSaving} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5">
                {bookingSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Booking & Notifying...
                  </>
                ) : (
                  'Confirm & Notify'
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const PeriodicCheckupsView: React.FC = () => {
  const { addToast } = useToast();
  const [schedules, setSchedules] = useState<HealthCheckupSchedule[]>([]);
  const [selectedSchedule, setSelectedSchedule] = useState<HealthCheckupSchedule | null>(null);
  const [tracking, setTracking] = useState<any[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const [resultTarget, setResultTarget] = useState<any>(null);

  const [schedForm, setSchedForm] = useState({
    examinationName: '',
    examinationType: '',
    frequencyType: '',
    customIntervalDays: '',
    scheduledDate: '',
    targetClasses: '',
    location: '',
    requiresParentConsent: false,
    notifyParents: true,
  });

  const [resForm, setResForm] = useState({
    heightCm: '',
    weightKg: '',
    bloodPressure: '',
    visionResult: '',
    dentalResult: '',
    hearingResult: '',
    doctorsFindings: '',
    recommendations: '',
    followUpRequired: false,
  });

  const load = () => {
    fetchCheckupSchedulesApi().then(setSchedules).catch(() => setSchedules([]));
  };

  useEffect(() => {
    load();
  }, []);

  const openTracking = async (s: HealthCheckupSchedule) => {
    setSelectedSchedule(s);
    const list = await fetchCheckupTrackingApi(s.id).catch(() => []);
    setTracking(list);
  };

  const computeNextScheduledDate = (dateStr: string, freq: string, customDays: string) => {
    if (!dateStr || freq === 'OneTime') return null;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return null;
    if (freq === 'Quarterly') d.setMonth(d.getMonth() + 3);
    else if (freq === 'SemiAnnual') d.setMonth(d.getMonth() + 6);
    else if (freq === 'Annual') d.setFullYear(d.getFullYear() + 1);
    else if (freq === 'CustomDays') d.setDate(d.getDate() + Math.max(1, Number(customDays || 90)));
    return d.toLocaleDateString();
  };

  const openCreateModal = () => {
    setEditingScheduleId(null);
    setSchedErrors({});
    setSchedForm({
      examinationName: '',
      examinationType: '',
      frequencyType: '',
      customIntervalDays: '',
      scheduledDate: '',
      targetClasses: '',
      location: '',
      requiresParentConsent: false,
      notifyParents: true,
    });
    setShowNew(true);
  };

  const openEditModal = (s: HealthCheckupSchedule) => {
    setEditingScheduleId(s.id);
    setSchedForm({
      examinationName: s.examinationName,
      examinationType: s.examinationType,
      frequencyType: s.frequencyType,
      customIntervalDays: s.customIntervalDays ? String(s.customIntervalDays) : '',
      scheduledDate: new Date(s.scheduledDate).toISOString().slice(0, 10),
      targetClasses: s.targetClasses || 'ALL',
      location: s.location || '',
      requiresParentConsent: s.requiresParentConsent,
      notifyParents: s.notifyParents,
    });
    setShowNew(true);
  };

  const handleDeleteSchedule = async (s: HealthCheckupSchedule) => {
    try {
      await deleteCheckupScheduleApi(s.id);
      addToast(`Deleted "${s.examinationName}".`, 'success');
      if (selectedSchedule?.id === s.id) setSelectedSchedule(null);
      load();
    } catch (err: any) {
      addToast(err.message || 'Failed to delete schedule', 'error');
    }
  };

  const [schedErrors, setSchedErrors] = useState<Record<string, string>>({});
  const [isSavingSched, setIsSavingSched] = useState(false);

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingSched) return;
    const errs: Record<string, string> = {};
    if (!schedForm.examinationName.trim()) {
      errs.examinationName = 'Enter examination name.';
    }
    if (!schedForm.examinationType) {
      errs.examinationType = 'Select examination type.';
    }
    if (!schedForm.frequencyType) {
      errs.frequencyType = 'Select frequency.';
    }
    if (!schedForm.scheduledDate) {
      errs.scheduledDate = 'Select scheduled date.';
    }
    if (schedForm.frequencyType === 'CustomDays') {
      const intervalErr = validateCustomIntervalDays(schedForm.customIntervalDays, true);
      if (intervalErr) errs.customIntervalDays = intervalErr;
    }
    setSchedErrors(errs);
    if (Object.keys(errs).length > 0) {
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setIsSavingSched(true);
    try {
      const payload = {
        ...schedForm,
        customIntervalDays: schedForm.frequencyType === 'CustomDays' ? Number(schedForm.customIntervalDays || 90) : null,
      };
      if (editingScheduleId) {
        await updateCheckupScheduleApi(editingScheduleId, payload);
        addToast('success', 'Checkup schedule updated.');
      } else {
        await createCheckupScheduleApi(payload);
        addToast('success', 'Checkup schedule created.');
      }
      setShowNew(false);
      setEditingScheduleId(null);
      load();
    } catch (err: any) {
      addToast(err.message || 'Failed to save schedule', 'error');
    } finally {
      setIsSavingSched(false);
    }
  };

  const [resErrors, setResErrors] = useState<Record<string, string>>({});
  const [isSavingResult, setIsSavingResult] = useState(false);
  const handleRecordResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchedule || !resultTarget || isSavingResult) return;
    const errs: Record<string, string> = {};
    const hErr = validateHeightCm(resForm.heightCm, false);
    const wErr = validateWeightKg(resForm.weightKg, false);
    const bpErr = validateBloodPressureText(resForm.bloodPressure);
    if (hErr) errs.heightCm = hErr;
    if (wErr) errs.weightKg = wErr;
    if (bpErr) errs.bloodPressure = bpErr;
    setResErrors(errs);
    if (Object.keys(errs).length > 0) {
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setIsSavingResult(true);
    try {
      await recordCheckupResultApi({
        scheduleId: selectedSchedule.id,
        personType: 'Student',
        studentId: resultTarget.studentId,
        heightCm: resForm.heightCm ? Number(resForm.heightCm) : null,
        weightKg: resForm.weightKg ? Number(resForm.weightKg) : null,
        bloodPressure: resForm.bloodPressure,
        visionResult: resForm.visionResult,
        dentalResult: resForm.dentalResult,
        hearingResult: resForm.hearingResult,
        doctorsFindings: resForm.doctorsFindings,
        recommendations: resForm.recommendations,
        followUpRequired: resForm.followUpRequired,
      });
      addToast('Examination result recorded.', 'success');
      setResultTarget(null);
      setResForm({
        heightCm: '',
        weightKg: '',
        bloodPressure: '',
        visionResult: '',
        dentalResult: '',
        hearingResult: '',
        doctorsFindings: '',
        recommendations: '',
        followUpRequired: false,
      });
      openTracking(selectedSchedule);
      load();
    } catch (err: any) {
      addToast(err.message || 'Failed to record result', 'error');
    } finally {
      setIsSavingResult(false);
    }
  };

  const [schedSearch, setSchedSearch] = useState('');
  const [schedStatusFilter, setSchedStatusFilter] = useState('All');

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={schedSearch}
            onChange={(e) => setSchedSearch(e.target.value)}
            placeholder="Search checkup or type..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8.5 pr-3 text-xs focus:border-[var(--primary-color)] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <select
            value={schedStatusFilter}
            onChange={(e) => setSchedStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Overdue">Overdue</option>
          </select>
          <button
            type="button"
            onClick={async () => {
              const r = await generateUpcomingCheckupsApi();
              addToast('success', `Generated ${r.generatedCount} checkup(s).`);
              load();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" /> Auto-Generate Recurring
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-color)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <CalendarPlus className="h-4 w-4" /> Schedule Checkup
          </button>
        </div>
      </div>

      {(() => {
        const q = schedSearch.trim().toLowerCase();
        const filteredSchedules = schedules.filter((s) => {
          if (schedStatusFilter === 'Overdue' && !s.isOverdue) return false;
          if (schedStatusFilter === 'Active' && s.isOverdue) return false;
          if (!q) return true;
          return [s.examinationName, s.examinationType, s.location, s.frequencyType]
            .some((val) => String(val || '').toLowerCase().includes(q));
        });
        if (filteredSchedules.length === 0) {
          return (
            <div className={`rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs font-medium ${q || schedStatusFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
              {q
                ? `No checkup schedules found matching "${schedSearch.trim()}".`
                : 'No checkup schedules match the selected filter.'}
            </div>
          );
        }
        return (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredSchedules.map((s) => (
              <div key={s.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{s.examinationName}</h4>
                    <p className="text-xs text-slate-500">
                      {s.examinationType} • {s.frequencyType} • {new Date(s.scheduledDate).toLocaleDateString()}
                      {s.nextAutoGenerateDate && (
                        <span className="ml-1.5 text-[var(--primary-color)]">
                          (Next: {new Date(s.nextAutoGenerateDate).toLocaleDateString()})
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                      s.isOverdue
                        ? 'bg-[var(--secondary-color)]/10 text-[var(--secondary-color)]'
                        : 'bg-[var(--primary-color)]/10 text-[var(--primary-color)]'
                    }`}>
                      {s.isOverdue ? 'Overdue' : s.status}
                    </span>
                <button
                  type="button"
                  onClick={() => openEditModal(s)}
                  title="Edit Schedule"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSchedule(s)}
                  title="Delete Schedule"
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
              <span>Completed: <strong>{s.completedCount ?? 0}</strong></span>
              <span>Due: <strong>{s.dueCount ?? 0}</strong></span>
              <span>Awaiting Consent: <strong>{s.pendingConsentCount ?? 0}</strong></span>
              <span>Missed: <strong>{s.missedCount ?? 0}</strong></span>
            </div>
            <button
              type="button"
              onClick={() => openTracking(s)}
              className="rounded-xl border border-[var(--primary-color)]/25 bg-[var(--primary-color)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--primary-color)] hover:opacity-85 cursor-pointer"
            >
              View Student Status &amp; Record Results
            </button>
          </div>
        ))}
          </div>
        );
      })()}

      {selectedSchedule && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">Tracking: {selectedSchedule.examinationName}</h4>
            <button type="button" onClick={() => setSelectedSchedule(null)} className="text-xs text-slate-500 cursor-pointer">Close</button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-center text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-center whitespace-nowrap">Student</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">Class</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">Consent</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">Status</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tracking.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-400">No students assigned to this schedule.</td>
                  </tr>
                ) : tracking.map((t) => (
                  <tr key={t.studentId} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 text-center font-semibold whitespace-nowrap">{t.studentName}</td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">{t.className} {t.sectionName}</td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">{t.consentStatus}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                        t.trackingStatus === 'Completed'
                          ? 'bg-[var(--primary-color)]/10 text-[var(--primary-color)]'
                          : 'bg-[var(--secondary-color)]/10 text-[var(--secondary-color)]'
                      }`}>{t.trackingStatus}</span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setResultTarget(t)}
                        className="rounded-xl bg-[var(--primary-color)] px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
                      >
                        Record Result
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" noValidate onSubmit={handleCreateSchedule} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">
                {editingScheduleId ? 'Edit Periodic Health Checkup' : 'Schedule Periodic Health Checkup'}
              </h3>
              <button type="button" onClick={() => setShowNew(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div>
              <input required placeholder="Examination Name (e.g. Annual Dental & Vision Camp)" value={schedForm.examinationName} onChange={(e) => { setSchedForm({ ...schedForm, examinationName: e.target.value }); if (schedErrors.examinationName) setSchedErrors((p) => ({ ...p, examinationName: '' })); }} className={`w-full rounded-xl border p-2 ${schedErrors.examinationName ? 'border-red-400' : 'border-slate-200'}`} />
              {schedErrors.examinationName && <p className="mt-1 text-[11px] font-medium text-red-600">{schedErrors.examinationName}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <select value={schedForm.examinationType} onChange={(e) => { setSchedForm({ ...schedForm, examinationType: e.target.value }); if (schedErrors.examinationType) setSchedErrors((p) => ({ ...p, examinationType: '' })); }} className={`w-full rounded-xl border p-2 ${schedErrors.examinationType ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Examination Type</option>
                  <option>General Physical Examination</option>
                  <option>Height and Weight Measurement</option>
                  <option>Vision Screening</option>
                  <option>Dental Examination</option>
                  <option>Hearing Screening</option>
                  <option>Blood Pressure Measurement</option>
                </select>
                {schedErrors.examinationType && <p className="mt-1 text-[11px] font-medium text-red-600">{schedErrors.examinationType}</p>}
              </div>
              <div>
                <select value={schedForm.frequencyType} onChange={(e) => { setSchedForm({ ...schedForm, frequencyType: e.target.value }); if (schedErrors.frequencyType) setSchedErrors((p) => ({ ...p, frequencyType: '' })); }} className={`w-full rounded-xl border p-2 ${schedErrors.frequencyType ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Frequency</option>
                  <option value="Quarterly">Every 3 Months (Quarterly)</option>
                  <option value="SemiAnnual">Every 6 Months (Semi-Annual)</option>
                  <option value="Annual">Annually</option>
                  <option value="CustomDays">Custom Recurring Interval (Days)</option>
                  <option value="OneTime">One-Time Examination</option>
                </select>
                {schedErrors.frequencyType && <p className="mt-1 text-[11px] font-medium text-red-600">{schedErrors.frequencyType}</p>}
              </div>
            </div>
            {schedForm.frequencyType === 'CustomDays' && (
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Custom Interval (Days, e.g. 90)"
                  value={schedForm.customIntervalDays}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSchedForm({ ...schedForm, customIntervalDays: val });
                    setSchedErrors((p) => ({ ...p, customIntervalDays: validateCustomIntervalDays(val, true) }));
                  }}
                  className={fieldClass(Boolean(schedErrors.customIntervalDays))}
                />
                {schedErrors.customIntervalDays && <p className="mt-1 text-[11px] font-medium text-red-600">{schedErrors.customIntervalDays}</p>}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Scheduled Date</label>
                <input type="date" required value={schedForm.scheduledDate} onChange={(e) => { setSchedForm({ ...schedForm, scheduledDate: e.target.value }); if (schedErrors.scheduledDate) setSchedErrors((p) => ({ ...p, scheduledDate: '' })); }} className={`w-full rounded-xl border p-2 ${schedErrors.scheduledDate ? 'border-red-400' : 'border-slate-200'}`} />
                {schedErrors.scheduledDate && <p className="mt-1 text-[11px] font-medium text-red-600">{schedErrors.scheduledDate}</p>}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Location</label>
                <input placeholder="Location" value={schedForm.location} onChange={(e) => setSchedForm({ ...schedForm, location: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={schedForm.requiresParentConsent} onChange={(e) => setSchedForm({ ...schedForm, requiresParentConsent: e.target.checked })} />
              Requires Parent Consent
            </label>
            {computeNextScheduledDate(schedForm.scheduledDate, schedForm.frequencyType, schedForm.customIntervalDays) && (
              <div className="rounded-xl bg-[var(--primary-color)]/10 px-3 py-2 text-[11px] text-[var(--primary-color)]">
                Next Auto-Scheduled Date: <strong>{computeNextScheduledDate(schedForm.scheduledDate, schedForm.frequencyType, schedForm.customIntervalDays)}</strong>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNew(false)} disabled={isSavingSched} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={isSavingSched} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed">
                {isSavingSched ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  'Save'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {resultTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" noValidate onSubmit={handleRecordResult} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">Record Examination Result: {resultTarget.studentName}</h3>
              <button type="button" onClick={() => { setResultTarget(null); setResErrors({}); }}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Height (cm)"
                  value={resForm.heightCm}
                  onChange={(e) => {
                    const val = e.target.value;
                    setResForm({ ...resForm, heightCm: val });
                    setResErrors((p) => ({ ...p, heightCm: validateHeightCm(val, false) }));
                  }}
                  className={fieldClass(Boolean(resErrors.heightCm))}
                />
                {resErrors.heightCm && <p className="mt-1 text-[11px] font-medium text-red-600">{resErrors.heightCm}</p>}
              </div>
              <div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Weight (kg)"
                  value={resForm.weightKg}
                  onChange={(e) => {
                    const val = e.target.value;
                    setResForm({ ...resForm, weightKg: val });
                    setResErrors((p) => ({ ...p, weightKg: validateWeightKg(val, false) }));
                  }}
                  className={fieldClass(Boolean(resErrors.weightKg))}
                />
                {resErrors.weightKg && <p className="mt-1 text-[11px] font-medium text-red-600">{resErrors.weightKg}</p>}
              </div>
              <div>
                <input
                  placeholder="BP (e.g. 120/80)"
                  value={resForm.bloodPressure}
                  onChange={(e) => {
                    const val = e.target.value;
                    setResForm({ ...resForm, bloodPressure: val });
                    setResErrors((p) => ({ ...p, bloodPressure: validateBloodPressureText(val) }));
                  }}
                  className={fieldClass(Boolean(resErrors.bloodPressure))}
                />
                {resErrors.bloodPressure && <p className="mt-1 text-[11px] font-medium text-red-600">{resErrors.bloodPressure}</p>}
              </div>
              <input placeholder="Vision Result" value={resForm.visionResult} onChange={(e) => setResForm({ ...resForm, visionResult: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
              <input placeholder="Dental Result" value={resForm.dentalResult} onChange={(e) => setResForm({ ...resForm, dentalResult: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
              <input placeholder="Hearing Result" value={resForm.hearingResult} onChange={(e) => setResForm({ ...resForm, hearingResult: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
            </div>
            <textarea placeholder="Doctor's Findings" value={resForm.doctorsFindings} onChange={(e) => setResForm({ ...resForm, doctorsFindings: e.target.value })} rows={2} className="w-full rounded-lg border border-slate-200 p-2" />
            <textarea placeholder="Recommendations" value={resForm.recommendations} onChange={(e) => setResForm({ ...resForm, recommendations: e.target.value })} rows={2} className="w-full rounded-lg border border-slate-200 p-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResultTarget(null)} disabled={isSavingResult} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={isSavingResult} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed">
                {isSavingResult ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  'Save Result'
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const PrescriptionsView: React.FC = () => {
  const { addToast } = useToast();
  const [list, setList] = useState<MedicalPrescription[]>([]);
  const [students, setStudents] = useState<StudentHealthSummary[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    personType: '' as '' | 'Student' | 'Staff',
    studentId: '',
    staffId: '',
    doctorName: '',
    doctorRegistrationNo: '',
    diagnosis: '',
    medicineName: '',
    dosage: '',
    route: '',
    frequency: '',
    duration: '',
    instructions: '',
  });

  const load = () => {
    fetchPrescriptionsApi(undefined, undefined, 1, 50)
      .then((res) => setList(res.items))
      .catch(() => setList([]));
    fetchStudentHealthProfilesApi(undefined, undefined, 1, 100)
      .then((res) => setStudents(res.items))
      .catch(() => setStudents([]));
  };

  useEffect(() => {
    load();
  }, []);

  const [rxFormErrors, setRxFormErrors] = useState<Record<string, string>>({});
  const [isSavingRx, setIsSavingRx] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingRx) return;
    const errs: Record<string, string> = {};
    if (!form.personType) {
      errs.personType = 'Select patient type.';
    } else if (form.personType === 'Student' && !form.studentId) {
      errs.patient = 'Select a student from the list.';
    } else if (form.personType === 'Staff' && !form.staffId) {
      errs.patient = 'Select a staff member from the list.';
    }
    if (!form.doctorName.trim()) {
      errs.doctorName = 'Enter doctor name.';
    }
    if (!form.diagnosis.trim() && !form.medicineName.trim() && !file) {
      errs.general = 'Enter diagnosis, medicine name, or attach a file.';
    }
    setRxFormErrors(errs);
    if (Object.keys(errs).length > 0) {
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setIsSavingRx(true);
    try {
      let documentUrl: string | undefined;
      let documentName: string | undefined;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('personType', form.personType);
        if (form.personType === 'Student' && form.studentId) fd.append('studentId', form.studentId);
        if (form.personType === 'Staff' && form.staffId) fd.append('staffId', form.staffId);
        fd.append('documentType', 'Prescription');
        fd.append('title', `Prescription - ${form.doctorName}`);
        const doc = await uploadMedicalDocumentApi(fd);
        documentUrl = doc.fileUrl;
        documentName = doc.fileName;
      }

      await createPrescriptionApi({
        personType: form.personType,
        studentId: form.personType === 'Student' && form.studentId ? Number(form.studentId) : null,
        staffId: form.personType === 'Staff' && form.staffId ? Number(form.staffId) : null,
        doctorName: form.doctorName,
        doctorRegistrationNo: form.doctorRegistrationNo,
        diagnosis: form.diagnosis,
        documentUrl,
        documentName,
        items: form.medicineName
          ? [{
              medicineName: form.medicineName,
              dosage: form.dosage,
              route: form.route,
              frequency: form.frequency,
              duration: form.duration,
              instructions: form.instructions,
            }]
          : [],
      });
      addToast('success', 'Prescription saved.');
      setShowNew(false);
      setFile(null);
      setForm({
        personType: '',
        studentId: '',
        staffId: '',
        doctorName: '',
        doctorRegistrationNo: '',
        diagnosis: '',
        medicineName: '',
        dosage: '',
        route: '',
        frequency: '',
        duration: '',
        instructions: '',
      });
      load();
    } catch (err: any) {
      addToast('error', err.message || 'Unable to save prescription.');
    } finally {
      setIsSavingRx(false);
    }
  };

  const [rxSearch, setRxSearch] = useState('');
  const [rxTypeFilter, setRxTypeFilter] = useState('All');

  const qRx = rxSearch.trim().toLowerCase();
  const filteredRxList = list.filter((rx) => {
    if (rxTypeFilter !== 'All' && rx.personType !== rxTypeFilter) return false;
    if (!qRx) return true;
    return [rx.prescriptionCode, rx.doctorName, rx.diagnosis, rx.doctorRegistrationNo]
      .some((val) => String(val || '').toLowerCase().includes(qRx));
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 rounded-2xl border border-[var(--primary-color)]/20 bg-[var(--primary-color)]/5 p-3 text-xs text-slate-800">
        <span className="flex items-center gap-2 font-medium">
          <ShieldAlert className="h-4 w-4 text-[var(--primary-color)] shrink-0" />
          Only authorized Doctors, Nurses, or Medical Staff can create or upload prescriptions.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={rxSearch}
            onChange={(e) => setRxSearch(e.target.value)}
            placeholder="Search Rx code, doctor, diagnosis..."
            className="w-full sm:w-52 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[var(--primary-color)] focus:outline-none"
          />
          <select
            value={rxTypeFilter}
            onChange={(e) => setRxTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="All">All Types</option>
            <option value="Student">Student</option>
            <option value="Staff">Staff</option>
          </select>
          <button
            type="button"
            onClick={() => { setRxFormErrors({}); setShowNew(true); }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-color)] px-3.5 py-2 font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Record / Upload Prescription
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {filteredRxList.length === 0 ? (
          <div className={`rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs font-medium ${qRx || rxTypeFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
            {qRx
              ? `No prescriptions found matching "${rxSearch.trim()}".`
              : rxTypeFilter !== 'All'
                ? `No ${rxTypeFilter.toLowerCase()} prescriptions found.`
                : 'No prescriptions recorded yet.'}
          </div>
        ) : filteredRxList.map((rx) => (
          <div key={rx.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-[var(--primary-color)]">{rx.prescriptionCode}</span>
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">v{rx.version}</span>
                <span className="ml-2 font-semibold text-slate-800">{rx.doctorName}</span>
                {rx.doctorRegistrationNo && <span className="ml-1 text-slate-500">({rx.doctorRegistrationNo})</span>}
              </div>
              <span className="text-slate-500">{new Date(rx.prescriptionDate).toLocaleDateString()}</span>
            </div>
            {rx.diagnosis && <div className="text-slate-700"><strong>Diagnosis:</strong> {rx.diagnosis}</div>}
            {rx.items?.length > 0 && (
              <div className="rounded-lg bg-slate-50 p-2.5 space-y-1">
                {(rx.items ?? []).map((it, idx) => (
                  <div key={idx} className="flex flex-wrap justify-between">
                    <span className="font-semibold text-slate-800">{it.medicineName} ({it.dosage})</span>
                    <span className="text-slate-600">{it.route} • {it.frequency} • {it.duration}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" noValidate onSubmit={handleSubmit} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">Record / Upload Doctor Prescription</h3>
              <button type="button" onClick={() => setShowNew(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Patient Type *</label>
                <select
                  value={form.personType}
                  onChange={(e) => { setForm({ ...form, personType: e.target.value as '' | 'Student' | 'Staff', studentId: '', staffId: '' }); if (rxFormErrors.personType) setRxFormErrors((p) => ({ ...p, personType: '' })); }}
                  className={`w-full rounded-xl border p-2 ${rxFormErrors.personType ? 'border-red-400' : 'border-slate-200'}`}
                >
                  <option value="">Select Type</option>
                  <option value="Student">Student</option>
                  <option value="Staff">Staff</option>
                </select>
                {rxFormErrors.personType && <p className="mt-1 text-[11px] font-medium text-red-600">{rxFormErrors.personType}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-slate-700">{form.personType || 'Patient'} *</label>
                <PersonSearchPicker
                  personType={form.personType === 'Staff' ? 'Staff' : 'Student'}
                  selectedId={form.personType === 'Student' ? form.studentId : form.staffId}
                  required
                  error={Boolean(rxFormErrors.patient)}
                  onSelect={(p) => {
                    if (rxFormErrors.patient) setRxFormErrors((prev) => ({ ...prev, patient: '' }));
                    if (!p) setForm({ ...form, studentId: '', staffId: '' });
                    else if (p.kind === 'Student') setForm({ ...form, studentId: String(p.data.studentId), staffId: '' });
                    else setForm({ ...form, staffId: String(p.data.staffId), studentId: '' });
                  }}
                />
                {rxFormErrors.patient && <p className="mt-1 text-[11px] font-medium text-red-600">{rxFormErrors.patient}</p>}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <input required placeholder="Doctor Name" value={form.doctorName} onChange={(e) => { setForm({ ...form, doctorName: e.target.value }); if (rxFormErrors.doctorName) setRxFormErrors((p) => ({ ...p, doctorName: '' })); }} className={`w-full rounded-xl border p-2 ${rxFormErrors.doctorName ? 'border-red-400' : 'border-slate-200'}`} />
                {rxFormErrors.doctorName && <p className="mt-1 text-[11px] font-medium text-red-600">{rxFormErrors.doctorName}</p>}
              </div>
              <input placeholder="Medical Reg. No" value={form.doctorRegistrationNo} onChange={(e) => setForm({ ...form, doctorRegistrationNo: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
            </div>
            {rxFormErrors.general && <p className="text-[11px] font-medium text-red-600">{rxFormErrors.general}</p>}
            <textarea placeholder="Diagnosis / Clinical Findings" value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} rows={2} className="w-full rounded-lg border border-slate-200 p-2" />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Medicine Name" value={form.medicineName} onChange={(e) => setForm({ ...form, medicineName: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Dosage (e.g. 250mg)" value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Frequency (e.g. BID)" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Duration (e.g. 5 Days)" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 p-2.5 cursor-pointer">
              <Upload className="h-4 w-4 text-[var(--primary-color)]" />
              <span>{file ? file.name : 'Attach original PDF / Image prescription (optional)'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNew(false)} disabled={isSavingRx} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={isSavingRx} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed">
                {isSavingRx ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  'Save'
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const MedicalListsView: React.FC<{
  mode: 'assessments' | 'medications' | 'first-aid' | 'referrals' | 'notifications' | 'documents';
}> = ({ mode }) => {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [listSearch, setListSearch] = useState('');
  const [listStatusFilter, setListStatusFilter] = useState('All');
  const pageSize = 25;

  useEffect(() => {
    setPage(1);
    setListSearch('');
    setListStatusFilter('All');
  }, [mode]);

  useEffect(() => {
    if (mode === 'medications')
      fetchMedicationRecordsApi(page, pageSize).then((r) => { setItems(r.items); setTotal(r.total); }).catch(() => { setItems([]); setTotal(0); });
    else if (mode === 'referrals')
      fetchReferralsApi(page, pageSize).then((r) => { setItems(r.items); setTotal(r.total); }).catch(() => { setItems([]); setTotal(0); });
    else if (mode === 'notifications')
      fetchHealthNotificationsApi(undefined, page, pageSize).then((r) => { setItems(r.items); setTotal(r.total); }).catch(() => { setItems([]); setTotal(0); });
    else if (mode === 'documents')
      fetchMedicalDocumentsApi(undefined, undefined, page, pageSize).then((r) => { setItems(r.items); setTotal(r.total); }).catch(() => { setItems([]); setTotal(0); });
    else
      fetchInfirmaryVisitsApi(undefined, undefined, page, pageSize)
        .then((r) => { setItems(mode === 'first-aid' ? r.items.filter((x) => x.firstAid) : r.items); setTotal(r.total); })
        .catch(() => { setItems([]); setTotal(0); });
  }, [mode, page]);

  const statuses = Array.from(
    new Set(
      items.map((it) => String(it.status || it.deliveryStatus || it.visitOutcome || it.route || 'Recorded'))
    )
  );
  const qList = listSearch.trim().toLowerCase();
  const filteredItems = items.filter((it) => {
    const st = String(it.status || it.deliveryStatus || it.visitOutcome || it.route || 'Recorded');
    if (listStatusFilter !== 'All' && st !== listStatusFilter) return false;
    if (!qList) return true;
    return [it.visitCode, it.patientName, it.medicineName, it.referredToHospital, it.title, it.documentType, it.assessmentNotes, it.firstAid, it.dosage, it.reason, it.message, it.fileName, st]
      .some((val) => String(val || '').toLowerCase().includes(qList));
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <input
          value={listSearch}
          onChange={(e) => setListSearch(e.target.value)}
          placeholder="Search records..."
          className="w-full sm:w-64 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[var(--primary-color)] focus:outline-none"
        />
        <select
          value={listStatusFilter}
          onChange={(e) => setListStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="All">All Statuses</option>
          {statuses.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
      <table className="min-w-full divide-y divide-slate-200 text-center text-xs">
        <thead className="bg-slate-50 font-semibold text-slate-600">
          <tr>
            <th className="px-4 py-3 text-center whitespace-nowrap">Date / ID</th>
            <th className="px-4 py-3 text-center whitespace-nowrap">Title / Subject</th>
            <th className="px-4 py-3 text-center whitespace-nowrap">Details</th>
            <th className="px-4 py-3 text-center whitespace-nowrap">Status / Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {filteredItems.length === 0 ? (
            <tr>
              <td colSpan={4} className={`px-4 py-6 text-center font-medium ${qList || listStatusFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
                {qList
                  ? `No records found matching "${listSearch.trim()}".`
                  : listStatusFilter !== 'All'
                    ? `No records found with status "${listStatusFilter}".`
                    : 'No records found.'}
              </td>
            </tr>
          ) : filteredItems.map((it, idx) => (
            <tr key={it.id ?? idx} className="hover:bg-slate-50/70">
              <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">
                {it.visitCode || (it.sentAt && new Date(it.sentAt).toLocaleString()) || (it.uploadedAt && new Date(it.uploadedAt).toLocaleString()) || (it.referralDate && new Date(it.referralDate).toLocaleDateString()) || (it.administeredAt && new Date(it.administeredAt).toLocaleString()) || `#${it.id}`}
              </td>
              <td className="px-4 py-3 text-center font-semibold text-slate-900">
                {it.patientName || it.medicineName || it.referredToHospital || it.title || it.documentType}
              </td>
              <td className="px-4 py-3 text-center text-slate-600">
                {it.assessmentNotes || it.firstAid || it.dosage || it.reason || it.message || it.fileName || '-'}
              </td>
              <td className="px-4 py-3 text-center">
                {mode === 'documents' ? (
                  <button
                    type="button"
                    onClick={() => downloadMedicalDocumentApi(it.id, it.fileName)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary-color)]/10 px-3 py-1.5 font-semibold text-[var(--primary-color)] hover:opacity-85 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                ) : (
                  <span className="inline-flex rounded-full bg-[var(--primary-color)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary-color)] whitespace-nowrap">
                    {it.status || it.deliveryStatus || it.visitOutcome || it.route || 'Recorded'}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
    </div>
  );
};

const REPORT_TYPES = [
  { id: 'daily-register', label: 'Daily Medical Register' },
  { id: 'monthly-infirmary', label: 'Monthly Medical Report' },
  { id: 'annual-infirmary', label: 'Annual Medical Report' },
  { id: 'student-history', label: 'Student Medical History' },
  { id: 'staff-history', label: 'Staff Medical History' },
  { id: 'blood-group', label: 'Blood Group Summary' },
  { id: 'growth', label: 'Height & Weight Growth Report' },
  { id: 'checkup-results', label: 'Periodic Health Examination Report' },
  { id: 'checkup-completion', label: 'Examination Completion Report' },
  { id: 'overdue-checkups', label: 'Overdue Health Checkup Report' },
  { id: 'first-aid', label: 'First Aid Report' },
  { id: 'medicines', label: 'Medicine Administration Report' },
  { id: 'prescriptions', label: 'Prescription Report' },
  { id: 'referrals', label: 'Hospital Referral Report' },
  { id: 'parent-notifications', label: 'Parent Notification Report' },
  { id: 'follow-ups', label: 'Follow-up Appointment Report' },
];

export const HealthReportsView: React.FC = () => {
  const [reportType, setReportType] = useState('');
  const [reportSearch, setReportSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reportError, setReportError] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const load = () => {
    if (!reportType) {
      setReportError('Select a report type.');
      setRows([]);
      setTotal(0);
      return;
    }
    if (fromDate && toDate && toDate < fromDate) {
      setReportError('To date cannot be earlier than from date.');
      return;
    }
    setReportError('');
    fetchHealthReportApi(reportType, { fromDate, toDate, page, pageSize })
      .then((res) => { setRows(res.items); setTotal(res.total); })
      .catch(() => { setRows([]); setTotal(0); });
  };

  useEffect(() => {
    if (!reportType) {
      setRows([]);
      setTotal(0);
      return;
    }
    load();
  }, [reportType, page]);

  const qReport = reportSearch.trim().toLowerCase();
  const filteredRows = qReport
    ? rows.filter((r) => Object.values(r).some((val) => String(val ?? '').toLowerCase().includes(qReport)))
    : rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs">
        <div className="relative w-full xl:w-56 shrink-0">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={reportSearch}
            onChange={(e) => setReportSearch(e.target.value)}
            placeholder="Search report records..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8.5 pr-3 text-xs focus:border-[var(--primary-color)] focus:outline-none"
          />
        </div>
        <div className="flex justify-center flex-1">
          <select
            value={reportType}
            onChange={(e) => { setReportType(e.target.value); setReportError(''); setPage(1); }}
            className={fieldClass(Boolean(reportError && !reportType), 'w-full sm:w-auto min-w-[220px] rounded-xl border p-2 text-center font-semibold text-slate-800 focus:outline-none')}
          >
            <option value="">Select Report Type</option>
            {REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          <div><input type="date" value={fromDate} onChange={(e) => { const v = e.target.value; setFromDate(v); setReportError(v && toDate && toDate < v ? 'To date cannot be earlier than from date.' : ''); }} className={fieldClass(Boolean(reportError && fromDate && toDate && toDate < fromDate), 'rounded-xl border p-2 focus:outline-none')} /></div>
          <div><input type="date" value={toDate} onChange={(e) => { const v = e.target.value; setToDate(v); setReportError(fromDate && v && v < fromDate ? 'To date cannot be earlier than from date.' : ''); }} className={fieldClass(Boolean(reportError && fromDate && toDate && toDate < fromDate), 'rounded-xl border p-2 focus:outline-none')} /></div>
          <button type="button" onClick={load} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer">Run Report</button>
          <button
            type="button"
            onClick={() => exportToExcel(filteredRows, `Health_Report_${reportType || 'export'}`)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--secondary-color)] px-3.5 py-2 font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--primary-color)]/30 bg-white px-3.5 py-2 font-semibold text-[var(--primary-color)] hover:bg-[var(--primary-color)]/5 whitespace-nowrap cursor-pointer"
          >
            <FileText className="h-4 w-4" /> Print / Save PDF
          </button>
        </div>
      </div>
      {reportError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {reportError}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div className="mb-2 font-semibold text-slate-700">{filteredRows.length} record(s) returned</div>
        {filteredRows.length === 0 ? (
          <div className={`py-8 text-center font-medium ${qReport ? 'text-red-600' : 'text-slate-400'}`}>
            {qReport
              ? `No report records found matching "${reportSearch.trim()}".`
              : reportType
                ? 'No records match the selected filters.'
                : 'Select a report type to view results.'}
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-center">
            <thead className="bg-slate-50 font-semibold text-slate-600">
              <tr>
                {Object.keys(filteredRows[0]).slice(0, 7).map((k) => <th key={k} className="px-3 py-2 text-center whitespace-nowrap">{k}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.slice(0, 100).map((r, i) => (
                <tr key={i} className="hover:bg-slate-50/70">
                  {Object.keys(filteredRows[0]).slice(0, 7).map((k) => (
                    <td key={k} className="px-3 py-2 text-center text-slate-700 max-w-[200px] truncate">{String(r[k] ?? '-')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
    </div>
  );
};

export const HealthSettingsView: React.FC = () => {
  const { addToast } = useToast();
  const [settings, setSettings] = useState<HealthModuleSettings | null>(null);

  useEffect(() => {
    fetchHealthSettingsApi().then(setSettings).catch(() => {});
  }, []);

  if (!settings) {
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner text="Loading..." />
      </div>
    );
  }

  const save = async () => {
    try {
      await updateHealthSettingsApi(settings);
      addToast('success', 'Settings saved.');
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to save settings.');
    }
  };

  return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 text-xs">
      <h3 className="text-base font-bold text-slate-900">Health &amp; Disclosure Policy Settings</h3>
      {[
        { key: 'notifyParentOnInfirmaryVisit', label: 'Automatically notify linked parents when a student visits the medical room' },
        { key: 'showTreatmentToParent', label: 'Display treatment & first-aid details in the Parent Portal' },
        { key: 'showMedicinesToParent', label: 'Display administered medicines in the Parent Portal' },
        { key: 'allowTeacherHealthAlerts', label: 'Allow restricted classroom safety alerts for teachers (no confidential records)' },
        { key: 'requireConsentForCheckups', label: 'Require parent consent by default for periodic health checkups' },
        { key: 'autoGenerateRecurringCheckups', label: 'Auto-generate upcoming recurring checkup schedules' },
      ].map((opt) => (
        <label key={opt.key} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 cursor-pointer">
          <span className="font-medium text-slate-700">{opt.label}</span>
          <input
            type="checkbox"
            checked={Boolean((settings as any)[opt.key])}
            onChange={(e) => setSettings({ ...settings, [opt.key]: e.target.checked })}
          />
        </label>
      ))}
      <div className="rounded-xl border border-[var(--secondary-color)]/25 bg-[var(--secondary-color)]/5 p-4 space-y-3">
        <div className="font-bold text-slate-900">Clinical Safety Feature Flags (Default OFF)</div>
        <p className="text-[11px] text-slate-600">
          Age-banded vital thresholds and clinical decision support must be reviewed by a qualified doctor before enabling.
        </p>
        {[
          { key: 'allergyCheckEnabled', label: 'Enable medicine-to-allergy conflict warning & required override reason' },
          { key: 'abnormalVitalsCheckEnabled', label: 'Enable age-banded abnormal vitals alert & doctor-referral prompt' },
          { key: 'useOfficialGrowthTables', label: 'Use official CDC 2000 BMI-for-age LMS z-score tables' },
        ].map((opt) => (
          <label key={opt.key} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--secondary-color)]/20 bg-white p-2.5 cursor-pointer">
            <span className="font-medium text-slate-700">{opt.label}</span>
            <input
              type="checkbox"
              checked={Boolean((settings as any)[opt.key])}
              onChange={(e) => setSettings({ ...settings, [opt.key]: e.target.checked })}
            />
          </label>
        ))}
        <input
          placeholder="Reviewed by Doctor (Name / Medical Reg. No)"
          value={settings.thresholdsReviewedByDoctor || ''}
          onChange={(e) => setSettings({ ...settings, thresholdsReviewedByDoctor: e.target.value })}
          className="w-full rounded-xl border border-slate-200 bg-white p-2"
        />
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={save} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 font-semibold text-white hover:opacity-90 cursor-pointer">Save Settings</button>
      </div>
    </div>
  );
};
