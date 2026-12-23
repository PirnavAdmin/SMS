import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  HeartPulse,
  Hospital,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Stethoscope,
  Upload,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  createInfirmaryVisitApi,
  createPrescriptionApi,
  fetchHealthDashboardApi,
  fetchScheduledAppointmentsApi,
  fetchStaffHealthDetailApi,
  fetchStaffHealthProfilesApi,
  fetchStudentHealthDetailApi,
  fetchStudentHealthProfilesApi,
  fetchInfirmaryVisitsApi,
  fetchVisitCommHistoryApi,
  initiateVisitCallToParentApi,
  notifyParentForVisitApi,
  recordHealthMeasurementApi,
  sendVisitChatToParentApi,
  updateAppointmentStatusApi,
  uploadMedicalDocumentApi,
  upsertStaffHealthProfileApi,
  upsertStudentHealthProfileApi,
  type ScheduledDoctorAppointment,
} from '../../../api/healthApi';
import { PaginationBar } from './PaginationBar';
import { PersonSearchPicker, SafetyBadges } from './PersonSearchPicker';
import { ConfirmModal } from '../../common/ConfirmModal';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { useToast } from '../../../context/ToastContext';
import type {
  HealthDashboardResponse,
  InfirmaryVisit,
  StaffHealthSummary,
  StudentHealthDetailResponse,
  StudentHealthSummary,
} from '../../../types/health';
import { PediatricGrowthChart, SimpleBarChart } from './HealthCharts';
import {
  fieldClass,
  validateDiastolic,
  validateHeightCm,
  validatePhone,
  validatePulseBpm,
  validateSpO2,
  validateSystolic,
  validateTemperatureC,
  validateWeightKg,
} from './healthValidation';

const BLOOD_GROUPS = ['Unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const BLOOD_STATUSES = ['Unknown', 'Not Verified', 'Verified'];

export const HealthDashboardView: React.FC<{ onNavigateTab?: (tab: string) => void }> = ({ onNavigateTab }) => {
  const { addToast } = useToast();
  const [data, setData] = useState<HealthDashboardResponse | null>(null);
  const [appointments, setAppointments] = useState<ScheduledDoctorAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [rxTarget, setRxTarget] = useState<ScheduledDoctorAppointment | null>(null);
  const [rxFile, setRxFile] = useState<File | null>(null);
  const [rxSaving, setRxSaving] = useState(false);
  const [rxForm, setRxForm] = useState({
    doctorName: '',
    doctorRegistrationNo: '',
    diagnosis: '',
    medicineName: '',
    dosage: '',
    frequency: '',
    duration: '',
    instructions: '',
    markCompleted: true,
  });

  const [rxFormError, setRxFormError] = useState('');

  const openRxModal = (a: ScheduledDoctorAppointment) => {
    setRxTarget(a);
    setRxFile(null);
    setRxFormError('');
    setRxForm({
      doctorName: '',
      doctorRegistrationNo: '',
      diagnosis: '',
      medicineName: '',
      dosage: '',
      frequency: '',
      duration: '',
      instructions: '',
      markCompleted: true,
    });
  };

  const handleSaveAppointmentRx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rxTarget || rxSaving) return;
    if (!rxForm.doctorName.trim()) {
      const msg = 'Enter doctor name.';
      setRxFormError(msg);
      addToast('warning', msg);
      return;
    }
    if (!rxForm.diagnosis.trim() && !rxForm.medicineName.trim() && !rxFile) {
      const msg = 'Enter a diagnosis, medicine name, or attach a prescription file.';
      setRxFormError(msg);
      addToast('error', msg);
      return;
    }
    setRxFormError('');
    setRxSaving(true);
    try {
      let documentUrl: string | undefined;
      let documentName: string | undefined;
      if (rxFile) {
        const fd = new FormData();
        fd.append('file', rxFile);
        fd.append('personType', rxTarget.personType);
        if (rxTarget.personType === 'Student' && rxTarget.studentId) fd.append('studentId', String(rxTarget.studentId));
        if (rxTarget.personType === 'Staff' && rxTarget.staffId) fd.append('staffId', String(rxTarget.staffId));
        fd.append('documentType', 'Prescription');
        fd.append('title', `Prescription - ${rxTarget.personName} (${rxForm.doctorName || 'Doctor'})`);
        const doc = await uploadMedicalDocumentApi(fd);
        documentUrl = doc.fileUrl;
        documentName = doc.fileName;
      }

      await createPrescriptionApi({
        personType: rxTarget.personType,
        studentId: rxTarget.personType === 'Student' ? rxTarget.studentId : null,
        staffId: rxTarget.personType === 'Staff' ? rxTarget.staffId : null,
        doctorName: rxForm.doctorName.trim(),
        doctorRegistrationNo: rxForm.doctorRegistrationNo.trim() || undefined,
        diagnosis: rxForm.diagnosis.trim() || undefined,
        documentUrl,
        documentName,
        items: rxForm.medicineName.trim()
          ? [{
              medicineName: rxForm.medicineName.trim(),
              dosage: rxForm.dosage.trim(),
              route: 'Oral',
              frequency: rxForm.frequency.trim(),
              duration: rxForm.duration.trim(),
              instructions: rxForm.instructions.trim(),
            }]
          : [],
      });

      if (rxForm.markCompleted) {
        await updateAppointmentStatusApi(rxTarget.id, 'Completed');
      }
      addToast('success', 'Prescription saved.');
      setRxTarget(null);
      loadDashboard();
    } catch (err: any) {
      const msg = err?.message || 'Unable to save prescription.';
      setRxFormError(msg);
      addToast('error', msg);
    } finally {
      setRxSaving(false);
    }
  };

  const loadDashboard = () => {
    Promise.all([
      fetchHealthDashboardApi().catch(() => null),
      fetchScheduledAppointmentsApi('Scheduled').catch(() => []),
    ])
      .then(([d, appts]) => {
        setData(d);
        setAppointments(appts);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner text="Loading..." />
      </div>
    );
  }

  const kpis = data?.kpis ?? {
    totalInfirmaryVisits: 0,
    todaysVisits: 0,
    totalStudentsWithProfiles: 0,
    studentsDueForCheckups: 0,
    overdueExaminations: 0,
    completedExaminations: 0,
    pendingParentConsent: 0,
    hospitalReferrals: 0,
  };

  const cards = [
    {
      label: 'TOTAL MEDICAL VISITS',
      value: kpis.totalInfirmaryVisits,
      icon: HeartPulse,
      isSecondary: false,
      tab: 'health-visits',
    },
    {
      label: "TODAY'S VISITS",
      value: kpis.todaysVisits,
      icon: Activity,
      isSecondary: true,
      tab: 'health-visits',
    },
    {
      label: 'HEALTH PROFILES',
      value: kpis.totalStudentsWithProfiles,
      icon: Users,
      isSecondary: false,
      tab: 'health-students',
    },
    {
      label: 'DUE FOR CHECKUPS',
      value: kpis.studentsDueForCheckups,
      icon: CalendarClock,
      isSecondary: true,
      tab: 'health-checkups',
    },
    {
      label: 'OVERDUE CHECKUPS',
      value: kpis.overdueExaminations,
      icon: AlertTriangle,
      isSecondary: true,
      tab: 'health-checkups',
    },
    {
      label: 'COMPLETED EXAMS',
      value: kpis.completedExaminations,
      icon: ClipboardCheck,
      isSecondary: false,
      tab: 'health-checkups',
    },
    {
      label: 'PENDING CONSENT',
      value: kpis.pendingParentConsent,
      icon: UserCheck,
      isSecondary: true,
      tab: 'health-checkups',
    },
    {
      label: 'HOSPITAL REFERRALS',
      value: kpis.hospitalReferrals,
      icon: Hospital,
      isSecondary: false,
      tab: 'health-referrals',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const accent = c.isSecondary ? 'var(--secondary-color)' : 'var(--primary-color)';
          return (
            <button
              key={c.label}
              type="button"
              onClick={() => onNavigateTab?.(c.tab)}
              className="flex items-center justify-between gap-2 rounded-2xl border bg-white px-4 py-3 text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer min-w-0"
              style={{ borderColor: `color-mix(in srgb, ${accent} 22%, #e2e8f0)` }}
            >
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">{c.label}</p>
                <p className="mt-0.5 text-xl font-extrabold text-slate-900 leading-tight">{c.value}</p>
              </div>
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                style={{ backgroundColor: accent }}
              >
                <c.icon className="h-4.5 w-4.5" />
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SimpleBarChart
          title="Monthly Medical Visits"
          items={(data?.charts?.monthlyVisits ?? []).map((x) => ({ label: x.label, value: x.count }))}
          barColor="var(--primary-color)"
        />
        <SimpleBarChart
          title="Common Health Complaints"
          items={(data?.charts?.commonComplaints ?? []).map((x) => ({ label: x.category, value: x.count }))}
          barColor="var(--secondary-color)"
        />
        <SimpleBarChart
          title="First Aid Cases by Category"
          items={(data?.charts?.firstAidCases ?? []).map((x) => ({ label: x.category, value: x.count }))}
          barColor="var(--primary-color)"
        />
        <SimpleBarChart
          title="Medical Referral Trends by Urgency"
          items={(data?.charts?.referralTrends ?? []).map((x) => ({ label: x.urgency, value: x.count }))}
          barColor="var(--secondary-color)"
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Scheduled Doctor Appointments ({appointments.length})</h3>
        </div>
        {appointments.length === 0 ? (
          <div className="text-xs text-slate-400">No upcoming doctor appointments scheduled.</div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3 text-xs">
            {appointments.map((a) => (
              <div key={a.id} className="rounded-xl border border-[var(--primary-color)]/15 bg-[var(--primary-color)]/5 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                  <span className="truncate">{a.personName} ({a.personType})</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {a.meetingMode && (
                      <span className="rounded-full bg-[var(--secondary-color)]/10 px-2 py-0.5 text-[10px] text-[var(--secondary-color)] border border-[var(--secondary-color)]/25">
                        {a.meetingMode === 'Online' ? 'Virtual' : a.meetingMode}
                      </span>
                    )}
                    <span className="rounded-full bg-[var(--primary-color)]/10 px-2 py-0.5 text-[10px] text-[var(--primary-color)]">{a.status}</span>
                  </div>
                </div>
                <div className="text-slate-600">Doctor: <strong>{a.assignedDoctor || 'Doctor'}</strong></div>
                <div className="text-slate-600">{new Date(a.scheduledDate).toLocaleString()}</div>
                {a.reason && <div className="text-slate-500">{a.reason}</div>}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {a.onlineMeetingUrl && (
                    <a
                      href={a.onlineMeetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--secondary-color)] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                    >
                      <Video className="h-3 w-3" /> Join Call
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => openRxModal(a)}
                    className="rounded-lg bg-[var(--primary-color)] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 cursor-pointer"
                  >
                    Write / Upload Rx
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateAppointmentStatusApi(a.id, 'Completed');
                      addToast('success', 'Appointment marked completed.');
                      loadDashboard();
                    }}
                    className="rounded-lg border border-[var(--primary-color)]/30 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[var(--primary-color)] hover:bg-[var(--primary-color)]/5 cursor-pointer"
                  >
                    Mark Completed
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateAppointmentStatusApi(a.id, 'Cancelled');
                      addToast('info', 'Appointment cancelled.');
                      loadDashboard();
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {rxTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            data-skip-global-validation="true"
            noValidate
            onSubmit={handleSaveAppointmentRx}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">
                Write / Upload Prescription — {rxTarget.personName} ({rxTarget.personType})
              </h3>
              <button type="button" onClick={() => setRxTarget(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            {rxFormError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {rxFormError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <input
                  required
                  placeholder="Doctor Name"
                  value={rxForm.doctorName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRxForm({ ...rxForm, doctorName: val });
                    if (rxFormError && val.trim()) setRxFormError('');
                  }}
                  className={fieldClass(Boolean(rxFormError && !rxForm.doctorName.trim()), 'w-full rounded-xl border p-2 focus:outline-none')}
                />
                {rxFormError && !rxForm.doctorName.trim() && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">Enter doctor name.</p>
                )}
              </div>
              <input
                placeholder="Medical Reg. No (optional)"
                value={rxForm.doctorRegistrationNo}
                onChange={(e) => setRxForm({ ...rxForm, doctorRegistrationNo: e.target.value })}
                className={fieldClass(false, 'w-full rounded-xl border p-2 focus:outline-none')}
              />
            </div>
            <textarea
              placeholder="Diagnosis / Clinical Advice"
              rows={2}
              value={rxForm.diagnosis}
              onChange={(e) => setRxForm({ ...rxForm, diagnosis: e.target.value })}
              className="w-full rounded-lg border border-slate-200 p-2"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Medicine Name"
                value={rxForm.medicineName}
                onChange={(e) => setRxForm({ ...rxForm, medicineName: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
              />
              <input
                placeholder="Dosage (e.g. 250mg)"
                value={rxForm.dosage}
                onChange={(e) => setRxForm({ ...rxForm, dosage: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
              />
              <input
                placeholder="Frequency (e.g. Twice Daily)"
                value={rxForm.frequency}
                onChange={(e) => setRxForm({ ...rxForm, frequency: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
              />
              <input
                placeholder="Duration (e.g. 5 Days)"
                value={rxForm.duration}
                onChange={(e) => setRxForm({ ...rxForm, duration: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
              />
            </div>
            <input
              placeholder="Instructions (e.g. After meals)"
              value={rxForm.instructions}
              onChange={(e) => setRxForm({ ...rxForm, instructions: e.target.value })}
              className="w-full rounded-lg border border-slate-200 p-2"
            />
            <label className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 p-2.5 cursor-pointer">
              <Upload className="h-4 w-4 text-sky-600" />
              <span>{rxFile ? rxFile.name : 'Upload signed PDF / Image prescription (optional)'}</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => setRxFile(e.target.files?.[0] || null)}
              />
            </label>
            <label className="flex items-center gap-2 text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={rxForm.markCompleted}
                onChange={(e) => setRxForm({ ...rxForm, markCompleted: e.target.checked })}
              />
              Mark appointment as Completed after saving prescription
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRxTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rxSaving}
                className="rounded-lg bg-[var(--primary-color)] px-4 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {rxSaving ? 'Saving...' : 'Save & Send Prescription'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const InfirmaryVisitsView: React.FC = () => {
  const { addToast } = useToast();
  const [visits, setVisits] = useState<InfirmaryVisit[]>([]);
  const [visitsTotal, setVisitsTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [students, setStudents] = useState<StudentHealthSummary[]>([]);
  const [staff, setStaff] = useState<StaffHealthSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('All');
  const [visitSearch, setVisitSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('All');
  const [showCreate, setShowCreate] = useState(false);
  const [visitModalError, setVisitModalError] = useState('');
  const [commModalVisit, setCommModalVisit] = useState<InfirmaryVisit | null>(null);
  const [commMessage, setCommMessage] = useState('');
  const [commError, setCommError] = useState('');
  const [commHistory, setCommHistory] = useState<{ notifications: any[]; chats: any[] } | null>(null);
  const [visitErrors, setVisitErrors] = useState<Record<string, string>>({});
  const [savingVisit, setSavingVisit] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [form, setForm] = useState({
    personType: '' as '' | 'Student' | 'Staff',
    studentId: '',
    staffId: '',
    complaintCategory: '',
    symptoms: '',
    injuryDetails: '',
    temperature: '',
    bloodPressure: '',
    pulse: '',
    oxygenSaturation: '',
    temperatureC: '',
    systolic: '',
    diastolic: '',
    pulseBpm: '',
    spo2: '',
    heightCm: '',
    weightKg: '',
    assessmentNotes: '',
    treatment: '',
    firstAid: '',
    medicineAdministered: '',
    parentContacted: true,
    doctorReferralRequired: false,
    visitOutcome: '',
    autoNotifyParent: true,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [v, s, st] = await Promise.all([
        fetchInfirmaryVisitsApi(filterType, undefined, page, pageSize),
        fetchStudentHealthProfilesApi(undefined, undefined, 1, 100).catch(() => ({ items: [], total: 0, page: 1, pageSize: 100 })),
        fetchStaffHealthProfilesApi(undefined, 1, 100).catch(() => ({ items: [], total: 0, page: 1, pageSize: 100 })),
      ]);
      setVisits(v.items);
      setVisitsTotal(v.total);
      setStudents(s.items);
      setStaff(st.items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [filterType, page]);

  const handleCreateVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingVisit) return;
    const errs: Record<string, string> = {};
    if (!form.personType) {
      errs.personType = 'Please select patient type.';
    } else if (form.personType === 'Student' && !form.studentId) {
      errs.patient = 'Please select a student from the list.';
    } else if (form.personType === 'Staff' && !form.staffId) {
      errs.patient = 'Please select a staff member from the list.';
    }
    if (!form.complaintCategory) {
      errs.complaintCategory = 'Please select a complaint category.';
    }
    if (!form.visitOutcome) {
      errs.visitOutcome = 'Please select a visit outcome.';
    }
    const tErr = validateTemperatureC(form.temperatureC);
    if (tErr) errs.temperatureC = tErr;
    const sysErr = validateSystolic(form.systolic, form.diastolic);
    if (sysErr) errs.systolic = sysErr;
    const diaErr = validateDiastolic(form.diastolic, form.systolic);
    if (diaErr) errs.diastolic = diaErr;
    const pErr = validatePulseBpm(form.pulseBpm);
    if (pErr) errs.pulseBpm = pErr;
    const sErr = validateSpO2(form.spo2);
    if (sErr) errs.spo2 = sErr;
    const hErr = validateHeightCm(form.heightCm, false);
    if (hErr) errs.heightCm = hErr;
    const wErr = validateWeightKg(form.weightKg, false);
    if (wErr) errs.weightKg = wErr;
    setVisitErrors(errs);
    if (Object.keys(errs).length > 0) {
      setVisitModalError(Object.values(errs)[0]);
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setVisitModalError('');
    setSavingVisit(true);
    try {
      const created = await createInfirmaryVisitApi({
        personType: form.personType,
        studentId: form.personType === 'Student' ? Number(form.studentId) : null,
        staffId: form.personType === 'Staff' ? Number(form.staffId) : null,
        complaintCategory: form.complaintCategory,
        symptoms: form.symptoms,
        injuryDetails: form.injuryDetails,
        temperature: form.temperature || (form.temperatureC ? `${form.temperatureC} °C` : ''),
        bloodPressure: form.bloodPressure || (form.systolic && form.diastolic ? `${form.systolic}/${form.diastolic}` : ''),
        pulse: form.pulse || (form.pulseBpm ? `${form.pulseBpm} bpm` : ''),
        oxygenSaturation: form.oxygenSaturation || (form.spo2 ? `${form.spo2}%` : ''),
        temperatureC: form.temperatureC ? Number(form.temperatureC) : null,
        systolic: form.systolic ? Number(form.systolic) : null,
        diastolic: form.diastolic ? Number(form.diastolic) : null,
        pulseBpm: form.pulseBpm ? Number(form.pulseBpm) : null,
        spo2: form.spo2 ? Number(form.spo2) : null,
        heightCm: form.heightCm ? Number(form.heightCm) : null,
        weightKg: form.weightKg ? Number(form.weightKg) : null,
        assessmentNotes: form.assessmentNotes,
        treatment: form.treatment,
        firstAid: form.firstAid,
        medicineAdministered: form.medicineAdministered,
        parentContacted: form.parentContacted,
        doctorReferralRequired: form.doctorReferralRequired,
        visitOutcome: form.visitOutcome,
        autoNotifyParent: form.autoNotifyParent,
      });
      if (created?.promptReferToDoctor && created.abnormalVitalsAlerts?.length) {
        addToast('warning', 'Abnormal vitals detected. Consider doctor referral.');
      } else {
        addToast('success', 'Medical visit saved.');
      }
      setVisitErrors({});
      setVisitModalError('');
      setForm({
        personType: '',
        studentId: '',
        staffId: '',
        complaintCategory: '',
        symptoms: '',
        injuryDetails: '',
        temperature: '',
        bloodPressure: '',
        pulse: '',
        oxygenSaturation: '',
        temperatureC: '',
        systolic: '',
        diastolic: '',
        pulseBpm: '',
        spo2: '',
        heightCm: '',
        weightKg: '',
        assessmentNotes: '',
        treatment: '',
        firstAid: '',
        medicineAdministered: '',
        parentContacted: true,
        doctorReferralRequired: false,
        visitOutcome: '',
        autoNotifyParent: true,
      });
      setShowCreate(false);
      loadAll();
    } catch (err: any) {
      const raw = err?.message || '';
      const friendlyMsg = raw.toLowerCase().includes('configured execution strategy')
        ? 'Could not save visit. Please restart the backend and try again.'
        : (raw || 'Unable to save visit.');
      setVisitModalError(friendlyMsg);
      addToast('error', friendlyMsg);
    } finally {
      setSavingVisit(false);
    }
  };

  const openCommModal = async (v: InfirmaryVisit) => {
    setCommModalVisit(v);
    setCommMessage('');
    setCommError('');
    try {
      const hist = await fetchVisitCommHistoryApi(v.id);
      setCommHistory(hist);
    } catch {
      setCommHistory({ notifications: [], chats: [] });
    }
  };

  const handleSendChat = async () => {
    if (!commModalVisit) return;
    if (!commMessage.trim()) {
      setCommError('Enter a message before sending.');
      addToast('warning', 'Enter a message before sending.');
      return;
    }
    setCommError('');
    setConfirmState({
      title: 'Send Message',
      message: `Send this message to ${commModalVisit.patientName}'s parent?`,
      onConfirm: async () => {
        try {
          await sendVisitChatToParentApi(commModalVisit.id, commMessage.trim());
          addToast('success', 'Message sent.');
          const hist = await fetchVisitCommHistoryApi(commModalVisit.id);
          setCommHistory(hist);
          loadAll();
        } catch (err: any) {
          addToast('error', err?.message || 'Unable to send message.');
        }
      },
    });
  };

  const handleStartCall = async (callType: 'audio' | 'video') => {
    if (!commModalVisit) return;
    try {
      const res = await initiateVisitCallToParentApi(commModalVisit.id, callType);
      addToast('success', `${callType === 'video' ? 'Video' : 'Voice'} call started.`);
      const url = callType === 'audio'
        ? `${res.meetingUrl}#config.startAudioOnly=true&config.startWithVideoMuted=true`
        : res.meetingUrl;
      window.open(url, '_blank', 'noopener,noreferrer');
      const hist = await fetchVisitCommHistoryApi(commModalVisit.id);
      setCommHistory(hist);
      loadAll();
    } catch (err: any) {
      addToast(err.message || 'Failed to start call', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--primary-color)]/20 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--primary-color)]">Today in Medical Room</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {visits.filter((v) => new Date(v.visitDateTime).toDateString() === new Date().toDateString()).length}
          </div>
          <div className="text-[11px] text-slate-500">Visits logged today</div>
        </div>
        <div className="rounded-2xl border border-[var(--secondary-color)]/25 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--secondary-color)]">Resting / Observation</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {visits.filter((v) => v.visitOutcome === 'Rest in Infirmary' || v.visitOutcome === 'Under Observation').length}
          </div>
          <div className="text-[11px] text-slate-500">Active care on this page</div>
        </div>
        <div className="rounded-2xl border border-[var(--primary-color)]/20 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--primary-color)]">Referrals / Sent Home</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {visits.filter((v) => v.doctorReferralRequired || v.visitOutcome === 'Sent Home' || v.visitOutcome === 'Hospital Referral').length}
          </div>
          <div className="text-[11px] text-slate-500">Requires follow-up</div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="relative w-full lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={visitSearch}
            onChange={(e) => setVisitSearch(e.target.value)}
            placeholder="Search student ID, patient, complaint..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8.5 pr-3 text-xs focus:border-[var(--primary-color)] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <select
            value={filterType}
            onChange={(e) => { setFilterType(e.target.value); setPage(1); }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[var(--primary-color)] focus:outline-none cursor-pointer"
          >
            <option value="All">All Types</option>
            <option value="Student">Student</option>
            <option value="Staff">Staff</option>
          </select>
          <select
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[var(--primary-color)] focus:outline-none cursor-pointer"
          >
            <option value="All">All Outcomes</option>
            <option value="Returned to Class">Returned to Class</option>
            <option value="Rest in Infirmary">Rest in Infirmary</option>
            <option value="Sent Home">Sent Home</option>
            <option value="Hospital Referral">Hospital Referral</option>
            <option value="Under Observation">Under Observation</option>
          </select>
          <button
            type="button"
            onClick={() => { setVisitErrors({}); setVisitModalError(''); setShowCreate(true); }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-color)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Register Medical Visit
          </button>
        </div>
      </div>

      {(() => {
        const studentMap = new Map(students.map((s) => [s.studentId, s]));
        const staffMap = new Map(staff.map((sf) => [sf.staffId, sf]));
        const getDisplayId = (v: InfirmaryVisit) => {
          if (v.personType === 'Student') {
            const st = v.studentId ? studentMap.get(v.studentId) : undefined;
            const adm = (v.admissionNumber || st?.admissionNumber || '').trim();
            const roll = (v.rollNumber || st?.rollNumber || '').trim();
            if (roll.toUpperCase().startsWith('STU-')) return roll;
            if (adm.toUpperCase().startsWith('STU-')) return adm;
            return adm || roll || (v.studentId ? String(v.studentId) : '-');
          }
          const sf = v.staffId ? staffMap.get(v.staffId) : undefined;
          return (v.employeeId || sf?.employeeId || '').trim() || (v.staffId ? String(v.staffId) : '-');
        };
        const q = visitSearch.trim().toLowerCase();
        const filteredVisits = visits.filter((v) => {
          const matchesOutcome = outcomeFilter === 'All' || v.visitOutcome === outcomeFilter;
          if (!matchesOutcome) return false;
          if (!q) return true;
          return [getDisplayId(v), v.visitCode, v.patientName, v.complaintCategory, v.symptoms, v.visitOutcome, v.treatment, v.firstAid]
            .some((val) => String(val || '').toLowerCase().includes(q));
        });
        return (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
            <table className="min-w-full divide-y divide-slate-200 text-center text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Student ID</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Patient</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Date &amp; Time</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Category / Symptoms</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Vitals</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Treatment / First Aid</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Outcome</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Parent Comm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center">
                      <LoadingSpinner size="sm" text="Loading..." />
                    </td>
                  </tr>
                ) : filteredVisits.length === 0 ? (
                  <tr>
                    <td colSpan={8} className={`px-4 py-6 text-center font-medium ${q || outcomeFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
                      {q
                        ? `No medical visits found matching "${visitSearch.trim()}".`
                        : outcomeFilter !== 'All'
                          ? `No medical visits found for outcome "${outcomeFilter}".`
                          : 'No medical visits recorded yet.'}
                    </td>
                  </tr>
                ) : filteredVisits.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-center font-semibold text-[var(--primary-color)] whitespace-nowrap">{getDisplayId(v)}</td>
                    <td className="px-4 py-3 text-center">
                      <div className="font-semibold text-slate-800">{v.patientName}</div>
                      <div className="text-[11px] text-slate-500">{v.personType} • {v.patientMeta}</div>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600 whitespace-nowrap">{new Date(v.visitDateTime).toLocaleString()}</td>
                    <td className="px-4 py-3 text-center">
                      <div className="font-medium text-slate-800">{v.complaintCategory}</div>
                      <div className="text-[11px] text-slate-500 line-clamp-1">{v.symptoms || v.injuryDetails || '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600">
                      {[v.temperature && `T:${v.temperature}`, v.bloodPressure && `BP:${v.bloodPressure}`, v.pulse && `P:${v.pulse}`, v.oxygenSaturation && `SpO2:${v.oxygenSaturation}`]
                        .filter(Boolean).join(' • ') || '-'}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600 max-w-[200px] truncate">{v.treatment || v.firstAid || v.medicineAdministered || '-'}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-flex rounded-full bg-[var(--primary-color)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary-color)] whitespace-nowrap">
                        {v.visitOutcome}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {v.personType === 'Student' ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCommModal(v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--primary-color)]/25 bg-[var(--primary-color)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--primary-color)] hover:opacity-85 whitespace-nowrap cursor-pointer"
                          >
                            <MessageSquare className="h-3 w-3" /> Chat / Call
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmState({
                                title: 'Send Notification',
                                message: `Send parent notification for ${v.patientName} (${v.visitCode})?`,
                                onConfirm: async () => {
                                  await notifyParentForVisitApi(v.id);
                                  addToast('success', 'Notification sent.');
                                  loadAll();
                                },
                              });
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                            title="Send Notification"
                          >
                            {v.parentContactStatus}
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">Staff Visit</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })()}

      <PaginationBar page={page} pageSize={pageSize} total={visitsTotal} onPageChange={setPage} />

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" noValidate onSubmit={handleCreateVisit} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Register Medical Visit</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            {visitModalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {visitModalError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Patient Type</label>
                <select value={form.personType} onChange={(e) => { setForm({ ...form, personType: e.target.value as any, studentId: '', staffId: '' }); if (visitErrors.personType) setVisitErrors((p) => ({ ...p, personType: '' })); }} className={`mt-1 w-full rounded-xl border p-2 ${visitErrors.personType ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Patient Type</option>
                  <option value="Student">Student</option>
                  <option value="Staff">Teacher / Staff</option>
                </select>
                {visitErrors.personType && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.personType}</p>}
              </div>
              <div>
                <label className="font-semibold text-slate-700">{form.personType === 'Staff' ? 'Search & Select Staff' : form.personType === 'Student' ? 'Search & Select Student' : 'Search & Select Patient'}</label>
                <div className="mt-1">
                  <PersonSearchPicker
                    personType={form.personType === 'Staff' ? 'Staff' : 'Student'}
                    selectedId={form.personType === 'Student' ? form.studentId : form.staffId}
                    required
                    error={Boolean(visitErrors.patient)}
                    onSelect={(person) => {
                      if (visitErrors.patient) setVisitErrors((prev) => ({ ...prev, patient: '' }));
                      if (!person) {
                        setForm({ ...form, studentId: '', staffId: '' });
                      } else if (person.kind === 'Student') {
                        setForm({ ...form, studentId: String(person.data.studentId), staffId: '' });
                      } else {
                        setForm({ ...form, staffId: String(person.data.staffId), studentId: '' });
                      }
                    }}
                  />
                  {visitErrors.patient && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.patient}</p>}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700">Quick Complaint Chips</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {['Fever / Cold', 'Headache / Migraine', 'Stomach Ache', 'Sports / Playground Injury', 'Allergic Reaction', 'Dizziness / Fatigue'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => { setForm({ ...form, complaintCategory: c }); if (visitErrors.complaintCategory) setVisitErrors((p) => ({ ...p, complaintCategory: '' })); }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                        form.complaintCategory === c ? 'bg-[var(--primary-color)] text-white border-[var(--primary-color)]' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                {visitErrors.complaintCategory && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.complaintCategory}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700">Quick Outcome Chips</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {['Returned to Class', 'Rest in Infirmary', 'Sent Home', 'Hospital Referral', 'Under Observation'].map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => { setForm({ ...form, visitOutcome: o, doctorReferralRequired: o === 'Hospital Referral' }); if (visitErrors.visitOutcome) setVisitErrors((p) => ({ ...p, visitOutcome: '' })); }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition ${
                        form.visitOutcome === o
                          ? 'bg-[var(--secondary-color)] text-white border-[var(--secondary-color)]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
                {visitErrors.visitOutcome && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.visitOutcome}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700">Quick First Aid Chips</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {['Rest & Hydration', 'Ice Pack', 'Antiseptic & Bandage', 'ORS Solution', 'Temperature Monitoring'].map((fa) => (
                    <button
                      key={fa}
                      type="button"
                      onClick={() => setForm({ ...form, firstAid: fa, treatment: form.treatment || fa })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition ${
                        form.firstAid === fa
                          ? 'bg-[var(--primary-color)] text-white border-[var(--primary-color)]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {fa}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Temperature °C (e.g. 37.2)"
                  value={form.temperatureC}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, temperatureC: val });
                    setVisitErrors((p) => ({ ...p, temperatureC: validateTemperatureC(val) }));
                  }}
                  className={fieldClass(Boolean(visitErrors.temperatureC))}
                />
                {visitErrors.temperatureC && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.temperatureC}</p>}
              </div>
              <div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Systolic (mmHg)"
                    value={form.systolic}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm({ ...form, systolic: val });
                      setVisitErrors((p) => ({
                        ...p,
                        systolic: validateSystolic(val, form.diastolic),
                        diastolic: validateDiastolic(form.diastolic, val),
                      }));
                    }}
                    className={fieldClass(Boolean(visitErrors.systolic))}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Diastolic (mmHg)"
                    value={form.diastolic}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm({ ...form, diastolic: val });
                      setVisitErrors((p) => ({
                        ...p,
                        systolic: validateSystolic(form.systolic, val),
                        diastolic: validateDiastolic(val, form.systolic),
                      }));
                    }}
                    className={fieldClass(Boolean(visitErrors.diastolic))}
                  />
                </div>
                {(visitErrors.systolic || visitErrors.diastolic) && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.systolic || visitErrors.diastolic}</p>}
              </div>
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Pulse (bpm)"
                  value={form.pulseBpm}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, pulseBpm: val });
                    setVisitErrors((p) => ({ ...p, pulseBpm: validatePulseBpm(val) }));
                  }}
                  className={fieldClass(Boolean(visitErrors.pulseBpm))}
                />
                {visitErrors.pulseBpm && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.pulseBpm}</p>}
              </div>
              <div>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="SpO2 (%)"
                  value={form.spo2}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, spo2: val });
                    setVisitErrors((p) => ({ ...p, spo2: validateSpO2(val) }));
                  }}
                  className={fieldClass(Boolean(visitErrors.spo2))}
                />
                {visitErrors.spo2 && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.spo2}</p>}
              </div>
              <div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Height (cm, optional)"
                  value={form.heightCm}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, heightCm: val });
                    setVisitErrors((p) => ({ ...p, heightCm: validateHeightCm(val, false) }));
                  }}
                  className={fieldClass(Boolean(visitErrors.heightCm))}
                />
                {visitErrors.heightCm && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.heightCm}</p>}
              </div>
              <div>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Weight (kg, optional)"
                  value={form.weightKg}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, weightKg: val });
                    setVisitErrors((p) => ({ ...p, weightKg: validateWeightKg(val, false) }));
                  }}
                  className={fieldClass(Boolean(visitErrors.weightKg))}
                />
                {visitErrors.weightKg && <p className="mt-1 text-[11px] font-medium text-red-600">{visitErrors.weightKg}</p>}
              </div>
            </div>
            <textarea placeholder="Symptoms & Clinical Observations" value={form.symptoms} onChange={(e) => setForm({ ...form, symptoms: e.target.value })} className="w-full rounded-xl border border-slate-200 p-2 text-xs" rows={2} />
            <textarea placeholder="First Aid & Treatment Provided" value={form.treatment} onChange={(e) => setForm({ ...form, treatment: e.target.value })} className="w-full rounded-xl border border-slate-200 p-2 text-xs" rows={2} />
            <input placeholder="Medicine Administered (if any)" value={form.medicineAdministered} onChange={(e) => setForm({ ...form, medicineAdministered: e.target.value })} className="w-full rounded-xl border border-slate-200 p-2 text-xs" />
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">Cancel</button>
              <button type="submit" disabled={savingVisit} className="rounded-xl bg-[var(--primary-color)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">{savingVisit ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}

      {commModalVisit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Parent Communication ({commModalVisit.visitCode})</h3>
              <button type="button" onClick={() => setCommModalVisit(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <div>
              <textarea
                placeholder="Write a message to parent..."
                value={commMessage}
                onChange={(e) => {
                  const val = e.target.value;
                  setCommMessage(val);
                  if (commError && val.trim()) setCommError('');
                }}
                rows={3}
                className={fieldClass(Boolean(commError), 'w-full rounded-xl border p-2.5 text-xs focus:outline-none')}
              />
              {commError && <p className="mt-1 text-[11px] font-medium text-red-600">{commError}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleSendChat} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-color)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer">
                <MessageSquare className="h-3.5 w-3.5" /> Send Message
              </button>
              <button type="button" onClick={() => handleStartCall('audio')} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--secondary-color)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer">
                <Phone className="h-3.5 w-3.5" /> Voice Call
              </button>
              <button type="button" onClick={() => handleStartCall('video')} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--primary-color)]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[var(--primary-color)] hover:bg-[var(--primary-color)]/5 cursor-pointer">
                <Video className="h-3.5 w-3.5" /> Video Call
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-2 text-xs">
              <div className="font-semibold text-slate-700">Communication History</div>
              {commHistory?.chats?.length ? commHistory.chats.map((c: any) => (
                <div key={c.messageId} className="rounded-lg bg-white p-2 border border-slate-100">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>{c.senderName} → {c.receiverName}</span>
                    <span>{new Date(c.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="mt-1 text-slate-800">{c.messageText}</div>
                </div>
              )) : <div className="text-slate-400">No chat or call logs for this visit yet.</div>}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || 'Confirm'}
        message={confirmState?.message || ''}
        confirmText="Send"
        variant="info"
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          const action = confirmState?.onConfirm;
          setConfirmState(null);
          if (action) await action();
        }}
      />
    </div>
  );
};

export const StudentHealthProfilesView: React.FC = () => {
  const { addToast } = useToast();
  const [students, setStudents] = useState<StudentHealthSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [search, setSearch] = useState('');
  const [bloodGroupFilter, setBloodGroupFilter] = useState('All');
  const [studentListError, setStudentListError] = useState('');
  const [studentFormError, setStudentFormError] = useState('');
  const [selected, setSelected] = useState<StudentHealthDetailResponse | null>(null);
  const [measForm, setMeasForm] = useState({ heightCm: '', weightKg: '', notes: '' });
  const [measErrors, setMeasErrors] = useState<Record<string, string>>({});
  const [savingMeas, setSavingMeas] = useState(false);
  const [profileForm, setProfileForm] = useState({
    bloodGroup: '',
    bloodGroupStatus: '',
    knownAllergies: '',
    existingMedicalConditions: '',
    chronicConditions: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    classroomSafetyAlert: '',
    shareSafetyAlertWithTeachers: false,
  });

  const loadList = async () => {
    setStudentListError('');
    try {
      const res = await fetchStudentHealthProfilesApi(search, bloodGroupFilter === 'All' ? undefined : bloodGroupFilter, page, pageSize);
      setStudents(res.items);
      setTotal(res.total);
    } catch {
      setStudents([]);
      setTotal(0);
      setStudentListError('Unable to load student health profiles.');
    }
  };

  useEffect(() => {
    loadList();
  }, [search, bloodGroupFilter, page]);

  const [profileErrors, setProfileErrors] = useState<Record<string, string>>({});
  const openDetail = async (studentId: number) => {
    try {
      const detail = await fetchStudentHealthDetailApi(studentId);
      setSelected(detail);
      setProfileErrors({});
      setProfileForm({
        bloodGroup: detail.profile?.bloodGroup || '',
        bloodGroupStatus: detail.profile?.bloodGroupStatus || '',
        knownAllergies: detail.profile?.knownAllergies || '',
        existingMedicalConditions: detail.profile?.existingMedicalConditions || '',
        chronicConditions: detail.profile?.chronicConditions || '',
        emergencyContactName: detail.profile?.emergencyContactName || '',
        emergencyContactPhone: detail.profile?.emergencyContactPhone || '',
        classroomSafetyAlert: detail.profile?.classroomSafetyAlert || '',
        shareSafetyAlertWithTeachers: Boolean(detail.profile?.shareSafetyAlertWithTeachers),
      });
    } catch (err: any) {
      addToast(err?.message || 'Unable to load student health profile.', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const errs: Record<string, string> = {};
    if (!profileForm.bloodGroup) errs.bloodGroup = 'Select blood group.';
    if (!profileForm.bloodGroupStatus) errs.bloodGroupStatus = 'Select verification status.';
    const phoneErr = validatePhone(profileForm.emergencyContactPhone);
    if (phoneErr) errs.emergencyContactPhone = phoneErr;
    setProfileErrors(errs);
    if (Object.keys(errs).length > 0) {
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    try {
      await upsertStudentHealthProfileApi({ studentId: selected.student.studentId, ...profileForm });
      addToast('Student health profile saved.', 'success');
      await openDetail(selected.student.studentId);
      loadList();
    } catch (err: any) {
      addToast(err?.message || 'Failed to save student health profile.', 'error');
    }
  };

  const handleAddMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || savingMeas) return;
    const errs: Record<string, string> = {};
    const hErr = validateHeightCm(measForm.heightCm, true);
    const wErr = validateWeightKg(measForm.weightKg, true);
    if (hErr) errs.heightCm = hErr;
    if (wErr) errs.weightKg = wErr;
    const heightCm = Number(measForm.heightCm);
    const weightKg = Number(measForm.weightKg);
    setMeasErrors(errs);
    if (Object.keys(errs).length > 0) {
      setStudentFormError(Object.values(errs)[0]);
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setStudentFormError('');
    setSavingMeas(true);
    try {
      await recordHealthMeasurementApi({
        personType: 'Student',
        studentId: selected.student.studentId,
        heightCm,
        weightKg,
        notes: measForm.notes,
      });
      addToast('success', 'Measurement saved.');
      setMeasErrors({});
      setMeasForm({ heightCm: '', weightKg: '', notes: '' });
      await openDetail(selected.student.studentId);
      loadList();
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to save measurement.');
    } finally {
      setSavingMeas(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="lg:col-span-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student by name, admission no..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-[var(--primary-color)] focus:outline-none"
            />
          </div>
          <select
            value={bloodGroupFilter}
            onChange={(e) => { setBloodGroupFilter(e.target.value); setPage(1); }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="All">All Blood Groups</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>
        </div>
        {studentListError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {studentListError}
          </div>
        )}
        <div className="max-h-[650px] overflow-y-auto space-y-2">
          {students.length === 0 ? (
            <div className={`rounded-xl border border-dashed border-slate-200 bg-white p-5 text-center text-xs font-medium ${search.trim() || bloodGroupFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
              {search.trim()
                ? `No students found matching "${search.trim()}".`
                : bloodGroupFilter !== 'All'
                  ? `No students found with blood group "${bloodGroupFilter}".`
                  : 'No student records found.'}
            </div>
          ) : students.map((s) => (
            <button
              key={s.studentId}
              type="button"
              onClick={() => openDetail(s.studentId)}
              className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                selected?.student.studentId === s.studentId ? 'border-[var(--primary-color)] bg-[var(--primary-color)]/5' : 'border-slate-200 bg-white hover:border-[var(--primary-color)]/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">{s.studentName}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  s.bloodGroupStatus === 'Verified'
                    ? 'bg-[var(--primary-color)]/10 text-[var(--primary-color)]'
                    : 'bg-[var(--secondary-color)]/10 text-[var(--secondary-color)]'
                }`}>
                  {s.bloodGroup} ({s.bloodGroupStatus})
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.admissionNumber} • {s.className} {s.sectionName} {s.latestBmi ? `• BMI ${s.latestBmi}` : ''}
              </div>
              <div className="mt-1.5">
                <SafetyBadges
                  allergies={s.knownAllergies}
                  chronic={s.chronicConditions || s.existingMedicalConditions}
                  safetyAlert={s.classroomSafetyAlert}
                />
              </div>
            </button>
          ))}
        </div>
        <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
      </div>

      <div className="lg:col-span-7">
        {!selected ? (
          <div className="flex h-72 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white text-xs text-slate-500">
            Select a student to view or manage their complete Health Profile &amp; Pediatric Growth History.
          </div>
        ) : (
          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selected.student.studentName}</h3>
                <p className="text-xs text-slate-500">
                  {selected.student.admissionNumber} • {selected.student.className} {selected.student.sectionName} • DOB:{' '}
                  {selected.student.dateOfBirth ? new Date(selected.student.dateOfBirth).toLocaleDateString() : 'N/A'}
                </p>
              </div>
              <span className="rounded-lg bg-[var(--primary-color)]/10 px-3 py-1 text-xs font-semibold text-[var(--primary-color)]">
                {selected.visits.length} Visits • {selected.prescriptions.length} Prescriptions
              </span>
            </div>

            <form data-skip-global-validation="true" noValidate onSubmit={handleSaveProfile} className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-slate-700">
                  Blood Group (Never Auto-Assumed) <span className="text-rose-600">*</span>
                </label>
                <select value={profileForm.bloodGroup} onChange={(e) => { setProfileForm({ ...profileForm, bloodGroup: e.target.value }); if (profileErrors.bloodGroup) setProfileErrors((p) => ({ ...p, bloodGroup: '' })); }} className={`mt-1 w-full rounded-xl border p-2 ${profileErrors.bloodGroup ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Blood Group</option>
                  {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                </select>
                {profileErrors.bloodGroup && <p className="mt-1 text-[11px] font-medium text-red-600">{profileErrors.bloodGroup}</p>}
              </div>
              <div>
                <label className="font-semibold text-slate-700">
                  Verification Status <span className="text-rose-600">*</span>
                </label>
                <select value={profileForm.bloodGroupStatus} onChange={(e) => { setProfileForm({ ...profileForm, bloodGroupStatus: e.target.value }); if (profileErrors.bloodGroupStatus) setProfileErrors((p) => ({ ...p, bloodGroupStatus: '' })); }} className={`mt-1 w-full rounded-xl border p-2 ${profileErrors.bloodGroupStatus ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Status</option>
                  {BLOOD_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                {profileErrors.bloodGroupStatus && <p className="mt-1 text-[11px] font-medium text-red-600">{profileErrors.bloodGroupStatus}</p>}
              </div>
              <input placeholder="Known Allergies" value={profileForm.knownAllergies} onChange={(e) => setProfileForm({ ...profileForm, knownAllergies: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Existing Medical Conditions" value={profileForm.existingMedicalConditions} onChange={(e) => setProfileForm({ ...profileForm, existingMedicalConditions: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Emergency Contact Name" value={profileForm.emergencyContactName} onChange={(e) => setProfileForm({ ...profileForm, emergencyContactName: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
              <div>
                <input
                  placeholder="Emergency Contact Phone"
                  value={profileForm.emergencyContactPhone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProfileForm({ ...profileForm, emergencyContactPhone: val });
                    setProfileErrors((p) => ({ ...p, emergencyContactPhone: validatePhone(val) }));
                  }}
                  className={fieldClass(Boolean(profileErrors.emergencyContactPhone))}
                />
                {profileErrors.emergencyContactPhone && <p className="mt-1 text-[11px] font-medium text-red-600">{profileErrors.emergencyContactPhone}</p>}
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-2.5">
                <label className="flex items-center gap-2 font-medium text-slate-700">
                  <input type="checkbox" checked={profileForm.shareSafetyAlertWithTeachers} onChange={(e) => setProfileForm({ ...profileForm, shareSafetyAlertWithTeachers: e.target.checked })} />
                  Share restricted classroom safety alert with teachers (minimum info only)
                </label>
                <button type="submit" className="rounded-lg bg-[var(--primary-color)] px-4 py-1.5 font-semibold text-white cursor-pointer">Save Profile</button>
              </div>
            </form>

            <PediatricGrowthChart measurements={selected.measurements} />

            {studentFormError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {studentFormError}
              </div>
            )}

            <form data-skip-global-validation="true" noValidate onSubmit={handleAddMeasurement} className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-start text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Height (cm) <span className="text-[var(--secondary-color)]">*</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 145"
                  value={measForm.heightCm}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMeasForm({ ...measForm, heightCm: val });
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
                  value={measForm.weightKg}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMeasForm({ ...measForm, weightKg: val });
                    setMeasErrors((p) => ({ ...p, weightKg: validateWeightKg(val, true) }));
                  }}
                  className={fieldClass(Boolean(measErrors.weightKg))}
                />
                {measErrors.weightKg && <p className="mt-1 text-[11px] font-medium text-red-600">{measErrors.weightKg}</p>}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Notes</label>
                <input placeholder="Optional notes" value={measForm.notes} onChange={(e) => setMeasForm({ ...measForm, notes: e.target.value })} className="w-full rounded-xl border border-slate-200 p-2" />
              </div>
              <div className="sm:pt-[22px]">
                <button type="submit" disabled={savingMeas} className="w-full rounded-xl bg-[var(--primary-color)] px-3 py-2 font-semibold text-white hover:opacity-90 cursor-pointer disabled:opacity-60">
                  {savingMeas ? 'Saving...' : 'Record Growth'}
                </button>
              </div>
            </form>

            {selected.measurements.length > 0 && (
              <div className="text-xs space-y-1">
                <div className="font-semibold text-slate-700">Latest Pediatric Growth Reference</div>
                <div className="rounded-xl bg-[var(--primary-color)]/8 p-2.5 text-slate-800">
                  BMI: <strong>{selected.measurements[0].bmi}</strong> — {selected.measurements[0].growthReferenceCategory}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const StaffHealthProfilesView: React.FC = () => {
  const { addToast } = useToast();
  const [staff, setStaff] = useState<StaffHealthSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [search, setSearch] = useState('');
  const [staffBgFilter, setStaffBgFilter] = useState('All');
  const [staffListError, setStaffListError] = useState('');
  const [staffFormError, setStaffFormError] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    bloodGroup: '',
    bloodGroupStatus: '',
    heightCm: '',
    weightKg: '',
    knownAllergies: '',
    existingMedicalInfo: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });

  const load = async () => {
    setStaffListError('');
    try {
      const res = await fetchStaffHealthProfilesApi(search, page, pageSize);
      setStaff(res.items);
      setTotal(res.total);
    } catch {
      setStaff([]);
      setTotal(0);
      setStaffListError('Unable to load staff health profiles.');
    }
  };

  useEffect(() => {
    load();
  }, [search, page]);

  const openDetail = async (staffId: number) => {
    try {
      const detail = await fetchStaffHealthDetailApi(staffId);
      setSelected(detail);
      setForm({
        bloodGroup: detail.profile?.bloodGroup || '',
        bloodGroupStatus: detail.profile?.bloodGroupStatus || '',
        heightCm: detail.profile?.heightCm?.toString() || '',
        weightKg: detail.profile?.weightKg?.toString() || '',
        knownAllergies: detail.profile?.knownAllergies || '',
        existingMedicalInfo: detail.profile?.existingMedicalInfo || '',
        emergencyContactName: detail.profile?.emergencyContactName || '',
        emergencyContactPhone: detail.profile?.emergencyContactPhone || '',
      });
      setStaffErrors({});
    } catch (err: any) {
      addToast(err?.message || 'Unable to load staff health profile.', 'error');
    }
  };

  const [staffErrors, setStaffErrors] = useState<Record<string, string>>({});
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || saving) return;
    const errs: Record<string, string> = {};
    if (!form.bloodGroup) errs.bloodGroup = 'Select blood group.';
    if (!form.bloodGroupStatus) errs.bloodGroupStatus = 'Select verification status.';
    const hErr = validateHeightCm(form.heightCm, false);
    const wErr = validateWeightKg(form.weightKg, false);
    const phoneErr = validatePhone(form.emergencyContactPhone);
    if (hErr) errs.heightCm = hErr;
    if (wErr) errs.weightKg = wErr;
    if (phoneErr) errs.emergencyContactPhone = phoneErr;
    setStaffErrors(errs);
    if (Object.keys(errs).length > 0) {
      setStaffFormError(Object.values(errs)[0]);
      addToast('warning', Object.values(errs)[0]);
      return;
    }
    setStaffFormError('');
    setSaving(true);
    try {
      await upsertStaffHealthProfileApi({
        staffId: selected.staff.staffId,
        ...form,
        heightCm: form.heightCm ? Number(form.heightCm) : null,
        weightKg: form.weightKg ? Number(form.weightKg) : null,
      });
      addToast('success', 'Staff profile saved.');
      await openDetail(selected.staff.staffId);
      await load();
    } catch (err: any) {
      addToast('error', err?.message || 'Unable to save staff profile.');
    } finally {
      setSaving(false);
    }
  };

  const liveH = Number(form.heightCm);
  const liveW = Number(form.weightKg);
  const computedStaffBmi =
    liveH >= 30 && liveH <= 250 && liveW >= 2 && liveW <= 300
      ? Number((liveW / ((liveH / 100) * (liveH / 100))).toFixed(2))
      : selected?.profile?.bmi ?? null;
  const staffBmiCategory =
    computedStaffBmi == null
      ? null
      : computedStaffBmi < 18.5
        ? 'Underweight (Adult Reference)'
        : computedStaffBmi < 25
          ? 'Healthy Weight (Adult Reference)'
          : computedStaffBmi < 30
            ? 'Overweight (Adult Reference)'
            : 'Obesity Range (Adult Reference)';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="lg:col-span-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search teacher or staff..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-[var(--primary-color)] focus:outline-none"
            />
          </div>
          <select
            value={staffBgFilter}
            onChange={(e) => setStaffBgFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="All">All Blood Groups</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>
        </div>
        {staffListError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {staffListError}
          </div>
        )}
        <div className="max-h-[600px] overflow-y-auto space-y-2">
          {(() => {
            const filteredStaff = staffBgFilter === 'All'
              ? staff
              : staff.filter((s) => (s.bloodGroup || 'Unknown') === staffBgFilter);
            if (filteredStaff.length === 0) {
              return (
                <div className={`rounded-xl border border-dashed border-slate-200 bg-white p-5 text-center text-xs font-medium ${search.trim() || staffBgFilter !== 'All' ? 'text-red-600' : 'text-slate-400'}`}>
                  {search.trim()
                    ? `No staff found matching "${search.trim()}".`
                    : staffBgFilter !== 'All'
                      ? `No staff found with blood group "${staffBgFilter}".`
                      : 'No staff records found.'}
                </div>
              );
            }
            return filteredStaff.map((s) => (
            <button
              key={s.staffId}
              type="button"
              onClick={() => openDetail(s.staffId)}
              className={`w-full rounded-xl border p-3 text-left cursor-pointer ${
                selected?.staff?.staffId === s.staffId ? 'border-[var(--primary-color)] bg-[var(--primary-color)]/5' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex justify-between text-sm font-semibold text-slate-900">
                <span>{s.fullName}</span>
                <span className="text-xs text-[var(--primary-color)]">{s.bloodGroup}</span>
              </div>
              <div className="text-xs text-slate-500">
                {s.employeeId} • {s.designation || s.department} {s.bmi ? `• BMI ${s.bmi}` : ''}
              </div>
              <div className="mt-1.5">
                <SafetyBadges allergies={s.knownAllergies} chronic={s.existingMedicalInfo} />
              </div>
            </button>
          ));
          })()}
        </div>
        <PaginationBar page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
      </div>

      <div className="lg:col-span-7">
        {!selected ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white text-xs text-slate-500">
            Select a teacher or staff member to manage their Health Profile.
          </div>
        ) : (
          <form data-skip-global-validation="true" noValidate onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-xs">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">{selected.staff.fullName}</h3>
              <p className="text-slate-500">{selected.staff.designation} • {selected.staff.department}</p>
            </div>
            {staffFormError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {staffFormError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Blood Group <span className="text-rose-600">*</span>
                </label>
                <select value={form.bloodGroup} onChange={(e) => { setForm({ ...form, bloodGroup: e.target.value }); if (staffErrors.bloodGroup) setStaffErrors((p) => ({ ...p, bloodGroup: '' })); }} className={`w-full rounded-xl border p-2 ${staffErrors.bloodGroup ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Blood Group</option>
                  {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                </select>
                {staffErrors.bloodGroup && <p className="mt-1 text-[11px] font-medium text-red-600">{staffErrors.bloodGroup}</p>}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Verification Status <span className="text-rose-600">*</span>
                </label>
                <select value={form.bloodGroupStatus} onChange={(e) => { setForm({ ...form, bloodGroupStatus: e.target.value }); if (staffErrors.bloodGroupStatus) setStaffErrors((p) => ({ ...p, bloodGroupStatus: '' })); }} className={`w-full rounded-xl border p-2 ${staffErrors.bloodGroupStatus ? 'border-red-400' : 'border-slate-200'}`}>
                  <option value="">Select Status</option>
                  {BLOOD_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                {staffErrors.bloodGroupStatus && <p className="mt-1 text-[11px] font-medium text-red-600">{staffErrors.bloodGroupStatus}</p>}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Height (cm)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 167"
                  value={form.heightCm}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, heightCm: val });
                    setStaffErrors((p) => ({ ...p, heightCm: validateHeightCm(val, false) }));
                  }}
                  className={fieldClass(Boolean(staffErrors.heightCm))}
                />
                {staffErrors.heightCm && <p className="mt-1 text-[11px] font-medium text-red-600">{staffErrors.heightCm}</p>}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Weight (kg)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 68"
                  value={form.weightKg}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, weightKg: val });
                    setStaffErrors((p) => ({ ...p, weightKg: validateWeightKg(val, false) }));
                  }}
                  className={fieldClass(Boolean(staffErrors.weightKg))}
                />
                {staffErrors.weightKg && <p className="mt-1 text-[11px] font-medium text-red-600">{staffErrors.weightKg}</p>}
              </div>
              <input placeholder="Known Allergies" value={form.knownAllergies} onChange={(e) => setForm({ ...form, knownAllergies: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
              <input placeholder="Existing Medical Info" value={form.existingMedicalInfo} onChange={(e) => setForm({ ...form, existingMedicalInfo: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
              <input placeholder="Emergency Contact Name" value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} className="rounded-xl border border-slate-200 p-2" />
              <div>
                <input
                  placeholder="Emergency Contact Phone"
                  value={form.emergencyContactPhone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, emergencyContactPhone: val });
                    setStaffErrors((p) => ({ ...p, emergencyContactPhone: validatePhone(val) }));
                  }}
                  className={fieldClass(Boolean(staffErrors.emergencyContactPhone))}
                />
                {staffErrors.emergencyContactPhone && <p className="mt-1 text-[11px] font-medium text-red-600">{staffErrors.emergencyContactPhone}</p>}
              </div>
            </div>
            {computedStaffBmi != null && (
              <div className="rounded-lg bg-sky-50/70 p-2.5 text-sky-900">
                BMI: <strong>{computedStaffBmi}</strong> — {staffBmiCategory}
              </div>
            )}
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="rounded-lg bg-[var(--primary-color)] px-4 py-2 font-semibold text-white cursor-pointer disabled:opacity-60">
                {saving ? 'Saving...' : 'Save Staff Profile'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
