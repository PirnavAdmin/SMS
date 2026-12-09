import React, { useEffect, useState } from 'react';
import {
  CalendarPlus,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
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
import { useToast } from '../../../context/ToastContext';
import { exportToExcel } from '../../../utils/excelExport';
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

  useEffect(() => {
    fetchStudentHealthProfilesApi(undefined, bgFilter, page, pageSize)
      .then((res) => { setRows(res.items); setTotal(res.total); })
      .catch(() => { setRows([]); setTotal(0); });
  }, [bgFilter, page]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {['All', 'Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
            <button
              key={bg}
              type="button"
              onClick={() => setBgFilter(bg)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                bgFilter === bg ? 'bg-[#087bae] text-white' : 'border border-slate-200 bg-white text-slate-600'
              }`}
            >
              {bg}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => exportToExcel(rows.map((r) => ({
            AdmissionNo: r.admissionNumber,
            StudentName: r.studentName,
            Class: `${r.className} ${r.sectionName}`.trim(),
            BloodGroup: r.bloodGroup,
            VerificationStatus: r.bloodGroupStatus,
            EmergencyContact: r.emergencyContactPhone || '',
          })), 'Blood_Group_Records')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Excel
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Admission No</th>
              <th className="px-4 py-3">Student Name</th>
              <th className="px-4 py-3">Class &amp; Section</th>
              <th className="px-4 py-3">Blood Group</th>
              <th className="px-4 py-3">Verification Status</th>
              <th className="px-4 py-3">Emergency Contact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.studentId}>
                <td className="px-4 py-3 font-medium text-slate-700">{r.admissionNumber}</td>
                <td className="px-4 py-3 font-semibold text-slate-900">{r.studentName}</td>
                <td className="px-4 py-3 text-slate-600">{r.className} {r.sectionName}</td>
                <td className="px-4 py-3 font-bold text-sky-700">{r.bloodGroup}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    r.bloodGroupStatus === 'Verified'
                      ? 'bg-emerald-50 text-emerald-700'
                      : r.bloodGroupStatus === 'Not Verified'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}>
                    {r.bloodGroupStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600">{r.emergencyContactPhone || '-'}</td>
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
  const [form, setForm] = useState({
    personType: 'Student' as 'Student' | 'Staff',
    studentId: '',
    staffId: '',
    heightCm: '',
    weightKg: '',
    notes: '',
  });

  const load = () => {
    fetchHealthMeasurementsApi(
      form.personType,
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.personType === 'Student' && !form.studentId) {
      addToast('Please select a student from the search dropdown.', 'error');
      return;
    }
    if (form.personType === 'Staff' && !form.staffId) {
      addToast('Please select a staff member from the search dropdown.', 'error');
      return;
    }
    const heightCm = Number(form.heightCm);
    const weightKg = Number(form.weightKg);
    if (!Number.isFinite(heightCm) || heightCm < 30 || heightCm > 250 || !Number.isFinite(weightKg) || weightKg < 2 || weightKg > 300) {
      addToast('Enter Height in cm (30–250, e.g. 145) and Weight in kg (2–300, e.g. 42).', 'error');
      return;
    }
    try {
      await recordHealthMeasurementApi({
        personType: form.personType,
        studentId: form.personType === 'Student' ? Number(form.studentId) : null,
        staffId: form.personType === 'Staff' ? Number(form.staffId) : null,
        heightCm,
        weightKg,
        notes: form.notes,
      });
      addToast('Growth measurement saved.', 'success');
      setForm({ ...form, studentId: '', staffId: '', heightCm: '', weightKg: '', notes: '' });
      load();
    } catch (err: any) {
      addToast(err.message || 'Failed to save measurement', 'error');
    }
  };

  const isHealthyCategory = (cat?: string) => (cat || '').toLowerCase().includes('healthy');
  const healthyCount = measurements.filter((m) => isHealthyCategory(m.growthReferenceCategory)).length;
  const unhealthyCount = measurements.length - healthyCount;

  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [bookingTarget, setBookingTarget] = useState<HealthMeasurement | null>(null);
  const [bookingSaving, setBookingSaving] = useState(false);
  const [bookingForm, setBookingForm] = useState({
    doctorUserId: '',
    doctorName: '',
    doctorEmail: '',
    scheduledDate: '',
    reason: '',
    notes: '',
    appointmentMode: 'Virtual' as 'Virtual' | 'In-Person',
  });

  const openBookDoctorModal = async (m: HealthMeasurement) => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    tomorrow.setMinutes(0, 0, 0);
    const localIso = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    setBookingTarget(m);
    setBookingForm({
      doctorUserId: '',
      doctorName: '',
      doctorEmail: '',
      scheduledDate: localIso,
      reason: `BMI ${m.bmi} — ${m.growthReferenceCategory || 'Growth evaluation'}`,
      notes: m.notes || '',
      appointmentMode: 'Virtual',
    });

    try {
      const list = await fetchAvailableDoctorsApi();
      setDoctors(list);
      if (list.length > 0) {
        setBookingForm((prev) => ({
          ...prev,
          doctorUserId: list[0].userId ? String(list[0].userId) : '',
          doctorName: list[0].fullName,
          doctorEmail: list[0].email || '',
        }));
      }
    } catch {
      setDoctors([]);
    }
  };

  const handleBookDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingTarget) return;
    if (!bookingForm.doctorName.trim()) {
      addToast('Please select or enter the doctor name.', 'error');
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
        appointmentMode: bookingForm.appointmentMode,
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

    win.document.write(`<!doctype html><html><head><title>Height & Weight Monitoring Report</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
        h2 { margin: 0 0 4px; color: #087bae; }
        p { margin: 0 0 16px; font-size: 12px; color: #475569; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
        th { background: #f1f5f9; }
      </style></head><body>
      <h2>Height &amp; Weight Monitoring Report (${form.personType})</h2>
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
      <form data-skip-global-validation="true" onSubmit={handleSubmit} className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 md:grid-cols-6 items-end text-xs">
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Type <span className="text-rose-600">*</span>
          </label>
          <select
            value={form.personType}
            onChange={(e) => { setForm({ ...form, personType: e.target.value as 'Student' | 'Staff', studentId: '', staffId: '' }); setPage(1); }}
            className="w-full rounded-lg border border-slate-200 p-2"
          >
            <option value="Student">Student</option>
            <option value="Staff">Staff</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            {form.personType} <span className="text-rose-600">*</span>
          </label>
          <PersonSearchPicker
            personType={form.personType}
            selectedId={form.personType === 'Student' ? form.studentId : form.staffId}
            required
            onSelect={(p) => {
              if (!p) setForm({ ...form, studentId: '', staffId: '' });
              else if (p.kind === 'Student') setForm({ ...form, studentId: String(p.data.studentId), staffId: '' });
              else setForm({ ...form, staffId: String(p.data.staffId), studentId: '' });
            }}
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Height (cm) <span className="text-rose-600">*</span>
          </label>
          <input required type="number" step="0.1" min="30" max="250" placeholder="e.g. 145 (30-250)" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Weight (kg) <span className="text-rose-600">*</span>
          </label>
          <input required type="number" step="0.1" min="2" max="300" placeholder="e.g. 42 (2-300)" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-700">Notes</label>
          <input placeholder="Optional notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
        </div>
        <button type="submit" className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer">Record Measurement</button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-600">Health Status:</span>
          {([
            { id: 'All', label: 'All' },
            { id: 'Healthy', label: `Healthy (${healthyCount})` },
            { id: 'Unhealthy', label: `Not Healthy / Attention (${unhealthyCount})` },
          ] as const).map((hf) => (
            <button
              key={hf.id}
              type="button"
              onClick={() => { setHealthFilter(hf.id); setPage(1); }}
              className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                healthFilter === hf.id
                  ? hf.id === 'Healthy'
                    ? 'bg-emerald-600 text-white'
                    : hf.id === 'Unhealthy'
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-800 text-white'
                  : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {hf.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={handlePrintMeasurements}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" /> Print
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">Height (cm)</th>
              <th className="px-4 py-3">Weight (kg)</th>
              <th className="px-4 py-3">BMI</th>
              <th className="px-4 py-3">Health Status</th>
              <th className="px-4 py-3">Pediatric / Growth Reference</th>
              <th className="px-4 py-3">Recorded By</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {measurements.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-slate-400">
                  No matching measurements found.
                </td>
              </tr>
            ) : measurements.map((m) => {
              const healthy = isHealthyCategory(m.growthReferenceCategory);
              return (
                <tr key={m.id}>
                  <td className="px-4 py-3 text-slate-600">{new Date(m.measurementDate).toLocaleDateString()}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{m.personName} ({m.personType})</td>
                  <td className="px-4 py-3">{m.heightCm} cm</td>
                  <td className="px-4 py-3">{m.weightKg} kg</td>
                  <td className="px-4 py-3 font-bold text-sky-700">{m.bmi}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      healthy ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}>
                      {healthy ? 'Healthy' : 'Needs Attention'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{m.growthReferenceCategory}</td>
                  <td className="px-4 py-3 text-slate-500">{m.recordedBy}</td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => openBookDoctorModal(m)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        healthy
                          ? 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                          : 'bg-rose-600 text-white hover:bg-rose-700'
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
      <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />

      {bookingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" onSubmit={handleBookDoctor} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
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

            {doctors.length > 0 && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Select Concerned Doctor <span className="text-rose-600">*</span>
                </label>
                <select
                  value={bookingForm.doctorUserId || bookingForm.doctorName}
                  onChange={(e) => {
                    const doc = doctors.find((d) => String(d.userId ?? d.fullName) === e.target.value);
                    if (doc) {
                      setBookingForm({
                        ...bookingForm,
                        doctorUserId: doc.userId ? String(doc.userId) : '',
                        doctorName: doc.fullName,
                        doctorEmail: doc.email || '',
                      });
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 p-2"
                >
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
                placeholder="e.g. Dr. Ramesh Kumar"
                value={bookingForm.doctorName}
                onChange={(e) => setBookingForm({ ...bookingForm, doctorName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 p-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">Doctor Email (optional)</label>
              <input
                type="email"
                placeholder="doctor@school.org"
                value={bookingForm.doctorEmail}
                onChange={(e) => setBookingForm({ ...bookingForm, doctorEmail: e.target.value })}
                className="w-full rounded-lg border border-slate-200 p-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Appointment Mode <span className="text-rose-600">*</span>
              </label>
              <select
                value={bookingForm.appointmentMode}
                onChange={(e) => setBookingForm({ ...bookingForm, appointmentMode: e.target.value as 'Virtual' | 'In-Person' })}
                className="w-full rounded-lg border border-slate-200 p-2"
              >
                <option value="Virtual">Virtual Consultation (Video Call)</option>
                <option value="In-Person">In-Person (Medical Room)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Appointment Date &amp; Time <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="datetime-local"
                value={bookingForm.scheduledDate}
                onChange={(e) => setBookingForm({ ...bookingForm, scheduledDate: e.target.value })}
                className="w-full rounded-lg border border-slate-200 p-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Reason <span className="text-rose-600">*</span>
              </label>
              <input
                required
                value={bookingForm.reason}
                onChange={(e) => setBookingForm({ ...bookingForm, reason: e.target.value })}
                className="w-full rounded-lg border border-slate-200 p-2"
              />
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

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setBookingTarget(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={bookingSaving} className="rounded-lg bg-[#087bae] px-4 py-1.5 font-semibold text-white cursor-pointer disabled:opacity-60">
                {bookingSaving ? 'Booking & Notifying...' : 'Confirm & Notify'}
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
    examinationType: 'General Physical Examination',
    frequencyType: 'SemiAnnual',
    customIntervalDays: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    targetClasses: 'ALL',
    location: 'School Medical Room',
    requiresParentConsent: false,
    notifyParents: true,
  });

  const [resForm, setResForm] = useState({
    heightCm: '',
    weightKg: '',
    bloodPressure: '',
    visionResult: 'Normal',
    dentalResult: 'Healthy',
    hearingResult: 'Normal',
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
    setSchedForm({
      examinationName: '',
      examinationType: 'General Physical Examination',
      frequencyType: 'SemiAnnual',
      customIntervalDays: '',
      scheduledDate: new Date().toISOString().slice(0, 10),
      targetClasses: 'ALL',
      location: 'School Medical Room',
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
      location: s.location || 'School Medical Room',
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

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...schedForm,
        customIntervalDays: schedForm.frequencyType === 'CustomDays' ? Number(schedForm.customIntervalDays || 90) : null,
      };
      if (editingScheduleId) {
        await updateCheckupScheduleApi(editingScheduleId, payload);
        addToast('Health checkup schedule updated & next recurring date recalculated.', 'success');
      } else {
        await createCheckupScheduleApi(payload);
        addToast('Health checkup schedule created.', 'success');
      }
      setShowNew(false);
      setEditingScheduleId(null);
      load();
    } catch (err: any) {
      addToast(err.message || 'Failed to save schedule', 'error');
    }
  };

  const handleRecordResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchedule || !resultTarget) return;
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
      openTracking(selectedSchedule);
      load();
    } catch (err: any) {
      addToast(err.message || 'Failed to record result', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#087bae] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <CalendarPlus className="h-4 w-4" /> Schedule Checkup
          </button>
          <button
            type="button"
            onClick={async () => {
              const r = await generateUpcomingCheckupsApi();
              addToast(`Generated ${r.generatedCount} upcoming recurring checkup(s).`, 'success');
              load();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" /> Auto-Generate Recurring
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {schedules.map((s) => (
          <div key={s.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{s.examinationName}</h4>
                <p className="text-xs text-slate-500">
                  {s.examinationType} • {s.frequencyType} • {new Date(s.scheduledDate).toLocaleDateString()}
                  {s.nextAutoGenerateDate && (
                    <span className="ml-1.5 text-sky-700">
                      (Next: {new Date(s.nextAutoGenerateDate).toLocaleDateString()})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  s.isOverdue ? 'bg-rose-50 text-rose-700' : 'bg-sky-50 text-sky-700'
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
              className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 cursor-pointer"
            >
              View Student Status &amp; Record Results
            </button>
          </div>
        ))}
      </div>

      {selectedSchedule && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900">Tracking: {selectedSchedule.examinationName}</h4>
            <button type="button" onClick={() => setSelectedSchedule(null)} className="text-xs text-slate-500 cursor-pointer">Close</button>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Class</th>
                  <th className="px-3 py-2">Consent</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tracking.map((t) => (
                  <tr key={t.studentId}>
                    <td className="px-3 py-2 font-semibold">{t.studentName}</td>
                    <td className="px-3 py-2">{t.className} {t.sectionName}</td>
                    <td className="px-3 py-2">{t.consentStatus}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        t.trackingStatus === 'Completed' ? 'bg-emerald-50 text-emerald-700' :
                        t.trackingStatus === 'Overdue' ? 'bg-rose-50 text-rose-700' :
                        'bg-amber-50 text-amber-700'
                      }`}>{t.trackingStatus}</span>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => setResultTarget(t)}
                        className="rounded-md bg-[#087bae] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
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
          <form data-skip-global-validation="true" onSubmit={handleCreateSchedule} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">
                {editingScheduleId ? 'Edit Periodic Health Checkup' : 'Schedule Periodic Health Checkup'}
              </h3>
              <button type="button" onClick={() => setShowNew(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <input required placeholder="Examination Name (e.g. Annual Dental & Vision Camp)" value={schedForm.examinationName} onChange={(e) => setSchedForm({ ...schedForm, examinationName: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
            <div className="grid grid-cols-2 gap-2">
              <select value={schedForm.examinationType} onChange={(e) => setSchedForm({ ...schedForm, examinationType: e.target.value })} className="rounded-lg border border-slate-200 p-2">
                <option>General Physical Examination</option>
                <option>Height and Weight Measurement</option>
                <option>Vision Screening</option>
                <option>Dental Examination</option>
                <option>Hearing Screening</option>
                <option>Blood Pressure Measurement</option>
              </select>
              <select value={schedForm.frequencyType} onChange={(e) => setSchedForm({ ...schedForm, frequencyType: e.target.value })} className="rounded-lg border border-slate-200 p-2">
                <option value="Quarterly">Every 3 Months (Quarterly)</option>
                <option value="SemiAnnual">Every 6 Months (Semi-Annual)</option>
                <option value="Annual">Annually</option>
                <option value="CustomDays">Custom Recurring Interval (Days)</option>
                <option value="OneTime">One-Time Examination</option>
              </select>
            </div>
            {schedForm.frequencyType === 'CustomDays' && (
              <input type="number" min={1} placeholder="Custom Interval (Days, e.g. 90)" value={schedForm.customIntervalDays} onChange={(e) => setSchedForm({ ...schedForm, customIntervalDays: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Scheduled Date</label>
                <input type="date" required value={schedForm.scheduledDate} onChange={(e) => setSchedForm({ ...schedForm, scheduledDate: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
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
              <div className="rounded-lg bg-sky-50 px-3 py-2 text-[11px] text-sky-800">
                Next Auto-Scheduled Date: <strong>{computeNextScheduledDate(schedForm.scheduledDate, schedForm.frequencyType, schedForm.customIntervalDays)}</strong>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNew(false)} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer">Save Schedule</button>
            </div>
          </form>
        </div>
      )}

      {resultTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" onSubmit={handleRecordResult} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">Record Examination Result: {resultTarget.studentName}</h3>
              <button type="button" onClick={() => setResultTarget(null)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" step="0.1" placeholder="Height (cm)" value={resForm.heightCm} onChange={(e) => setResForm({ ...resForm, heightCm: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input type="number" step="0.1" placeholder="Weight (kg)" value={resForm.weightKg} onChange={(e) => setResForm({ ...resForm, weightKg: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="BP (if applicable)" value={resForm.bloodPressure} onChange={(e) => setResForm({ ...resForm, bloodPressure: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Vision Result" value={resForm.visionResult} onChange={(e) => setResForm({ ...resForm, visionResult: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Dental Result" value={resForm.dentalResult} onChange={(e) => setResForm({ ...resForm, dentalResult: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Hearing Result" value={resForm.hearingResult} onChange={(e) => setResForm({ ...resForm, hearingResult: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
            </div>
            <textarea placeholder="Doctor's Findings" value={resForm.doctorsFindings} onChange={(e) => setResForm({ ...resForm, doctorsFindings: e.target.value })} rows={2} className="w-full rounded-lg border border-slate-200 p-2" />
            <textarea placeholder="Recommendations" value={resForm.recommendations} onChange={(e) => setResForm({ ...resForm, recommendations: e.target.value })} rows={2} className="w-full rounded-lg border border-slate-200 p-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResultTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer">Save Result</button>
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
    personType: 'Student' as 'Student' | 'Staff',
    studentId: '',
    staffId: '',
    doctorName: '',
    doctorRegistrationNo: '',
    diagnosis: '',
    medicineName: '',
    dosage: '',
    route: 'Oral',
    frequency: 'Twice Daily',
    duration: '5 Days',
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.personType === 'Student' && !form.studentId) {
      addToast('Please select a student.', 'error');
      return;
    }
    if (form.personType === 'Staff' && !form.staffId) {
      addToast('Please select a staff member.', 'error');
      return;
    }
    if (!form.diagnosis.trim() && !form.medicineName.trim() && !file) {
      addToast('Enter a diagnosis/medicine or attach a prescription file.', 'error');
      return;
    }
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
      addToast('Prescription recorded cleanly.', 'success');
      setShowNew(false);
      setFile(null);
      load();
    } catch (err: any) {
      addToast(err.message || 'Only authorized doctors/medical personnel can prescribe.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-100 bg-sky-50/70 p-3 text-xs text-sky-900">
        <span className="flex items-center gap-2 font-medium">
          <ShieldAlert className="h-4 w-4 text-sky-600" />
          Prescriptions can only be created or uploaded by authorized Doctors, Nurses, or Medical Staff. No AI auto-prescribing.
        </span>
        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#087bae] px-3.5 py-1.5 font-semibold text-white cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Record / Upload Prescription
        </button>
      </div>

      <div className="space-y-3">
        {list.map((rx) => (
          <div key={rx.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-sky-700">{rx.prescriptionCode}</span>
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">v{rx.version}</span>
                <span className="ml-2 font-semibold text-slate-800">Dr. {rx.doctorName}</span>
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
          <form data-skip-global-validation="true" onSubmit={handleSubmit} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">Record / Upload Doctor Prescription</h3>
              <button type="button" onClick={() => setShowNew(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Patient Type *</label>
                <select
                  value={form.personType}
                  onChange={(e) => setForm({ ...form, personType: e.target.value as 'Student' | 'Staff', studentId: '', staffId: '' })}
                  className="w-full rounded-lg border border-slate-200 p-2"
                >
                  <option value="Student">Student</option>
                  <option value="Staff">Staff</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-slate-700">{form.personType} *</label>
                <PersonSearchPicker
                  personType={form.personType}
                  selectedId={form.personType === 'Student' ? form.studentId : form.staffId}
                  required
                  onSelect={(p) => {
                    if (!p) setForm({ ...form, studentId: '', staffId: '' });
                    else if (p.kind === 'Student') setForm({ ...form, studentId: String(p.data.studentId), staffId: '' });
                    else setForm({ ...form, staffId: String(p.data.staffId), studentId: '' });
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Doctor Name" value={form.doctorName} onChange={(e) => setForm({ ...form, doctorName: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Medical Reg. No" value={form.doctorRegistrationNo} onChange={(e) => setForm({ ...form, doctorRegistrationNo: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
            </div>
            <textarea placeholder="Diagnosis / Clinical Findings" value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} rows={2} className="w-full rounded-lg border border-slate-200 p-2" />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Medicine Name" value={form.medicineName} onChange={(e) => setForm({ ...form, medicineName: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Dosage (e.g. 250mg)" value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Frequency (e.g. BID)" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Duration (e.g. 5 Days)" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 p-2.5 cursor-pointer">
              <Upload className="h-4 w-4 text-sky-600" />
              <span>{file ? file.name : 'Attach original PDF / Image prescription (optional)'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNew(false)} className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer">Save Prescription</button>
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
  const pageSize = 25;

  useEffect(() => {
    setPage(1);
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

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
        <thead className="bg-slate-50 font-semibold text-slate-600">
          <tr>
            <th className="px-4 py-3">Date / ID</th>
            <th className="px-4 py-3">Title / Subject</th>
            <th className="px-4 py-3">Details</th>
            <th className="px-4 py-3">Status / Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.length === 0 ? (
            <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">No records found.</td></tr>
          ) : items.map((it, idx) => (
            <tr key={it.id ?? idx}>
              <td className="px-4 py-3 text-slate-600">
                {it.visitCode || (it.sentAt && new Date(it.sentAt).toLocaleString()) || (it.uploadedAt && new Date(it.uploadedAt).toLocaleString()) || (it.referralDate && new Date(it.referralDate).toLocaleDateString()) || (it.administeredAt && new Date(it.administeredAt).toLocaleString()) || `#${it.id}`}
              </td>
              <td className="px-4 py-3 font-semibold text-slate-900">
                {it.patientName || it.medicineName || it.referredToHospital || it.title || it.documentType}
              </td>
              <td className="px-4 py-3 text-slate-600">
                {it.assessmentNotes || it.firstAid || it.dosage || it.reason || it.message || it.fileName || '-'}
              </td>
              <td className="px-4 py-3">
                {mode === 'documents' ? (
                  <button
                    type="button"
                    onClick={() => downloadMedicalDocumentApi(it.id, it.fileName)}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2.5 py-1 font-semibold text-sky-700 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </button>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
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
  { id: 'daily-register', label: '1. Daily Medical Register' },
  { id: 'monthly-infirmary', label: '2. Monthly Medical Report' },
  { id: 'annual-infirmary', label: '3. Annual Medical Report' },
  { id: 'student-history', label: '4. Student Medical History' },
  { id: 'staff-history', label: '5. Staff Medical History' },
  { id: 'blood-group', label: '6. Blood Group Summary' },
  { id: 'growth', label: '7. Height & Weight Growth Report' },
  { id: 'checkup-results', label: '8. Periodic Health Examination Report' },
  { id: 'checkup-completion', label: '9. Examination Completion Report' },
  { id: 'overdue-checkups', label: '10. Overdue Health Checkup Report' },
  { id: 'first-aid', label: '11. First Aid Report' },
  { id: 'medicines', label: '12. Medicine Administration Report' },
  { id: 'prescriptions', label: '13. Prescription Report' },
  { id: 'referrals', label: '14. Hospital Referral Report' },
  { id: 'parent-notifications', label: '15. Parent Notification Report' },
  { id: 'follow-ups', label: '16. Follow-up Appointment Report' },
];

export const HealthReportsView: React.FC = () => {
  const [reportType, setReportType] = useState('daily-register');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const load = () => {
    fetchHealthReportApi(reportType, { fromDate, toDate, page, pageSize })
      .then((res) => { setRows(res.items); setTotal(res.total); })
      .catch(() => { setRows([]); setTotal(0); });
  };

  useEffect(() => {
    load();
  }, [reportType, page]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
        <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="rounded-lg border border-slate-200 p-2 font-semibold text-slate-800">
          {REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <div><input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-lg border border-slate-200 p-2" /></div>
        <div><input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded-lg border border-slate-200 p-2" /></div>
        <button type="button" onClick={load} className="rounded-lg bg-[#087bae] px-3 py-2 font-semibold text-white cursor-pointer">Run Report</button>
        <button
          type="button"
          onClick={() => exportToExcel(rows, `Health_Report_${reportType}`)}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 font-semibold text-emerald-700 cursor-pointer"
        >
          <FileSpreadsheet className="h-4 w-4" /> Export Excel
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 cursor-pointer"
        >
          <FileText className="h-4 w-4" /> Print / Save PDF
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div className="mb-2 font-semibold text-slate-700">{rows.length} record(s) returned</div>
        {rows.length === 0 ? (
          <div className="py-8 text-center text-slate-400">No records match the selected filters.</div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-left">
            <thead className="bg-slate-50 font-semibold text-slate-600">
              <tr>
                {Object.keys(rows[0]).slice(0, 7).map((k) => <th key={k} className="px-3 py-2">{k}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.slice(0, 100).map((r, i) => (
                <tr key={i}>
                  {Object.keys(rows[0]).slice(0, 7).map((k) => (
                    <td key={k} className="px-3 py-2 text-slate-700 max-w-[200px] truncate">{String(r[k] ?? '-')}</td>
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

  if (!settings) return <div className="p-6 text-xs text-slate-500">Loading settings...</div>;

  const save = async () => {
    await updateHealthSettingsApi(settings);
    addToast('Health & Privacy disclosure settings saved.', 'success');
  };

  return (
    <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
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
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
        <div className="font-bold text-amber-900">Clinical Safety Feature Flags (Default OFF)</div>
        <p className="text-[11px] text-amber-800">
          Age-banded vital thresholds and clinical decision support must be reviewed by a qualified doctor before enabling.
        </p>
        {[
          { key: 'allergyCheckEnabled', label: 'Enable medicine-to-allergy conflict warning & required override reason' },
          { key: 'abnormalVitalsCheckEnabled', label: 'Enable age-banded abnormal vitals alert & doctor-referral prompt' },
          { key: 'useOfficialGrowthTables', label: 'Use official CDC 2000 BMI-for-age LMS z-score tables' },
        ].map((opt) => (
          <label key={opt.key} className="flex items-center justify-between rounded-lg border border-amber-200 bg-white p-2.5 cursor-pointer">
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
          className="w-full rounded-lg border border-amber-200 bg-white p-2"
        />
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={save} className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer">Save Settings</button>
      </div>
    </div>
  );
};
