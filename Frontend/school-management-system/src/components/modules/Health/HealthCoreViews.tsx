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
import { useToast } from '../../../context/ToastContext';
import type {
  HealthDashboardResponse,
  InfirmaryVisit,
  StaffHealthSummary,
  StudentHealthDetailResponse,
  StudentHealthSummary,
} from '../../../types/health';
import { PediatricGrowthChart, SimpleBarChart } from './HealthCharts';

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
    frequency: 'Twice Daily',
    duration: '5 Days',
    instructions: '',
    markCompleted: true,
  });

  const openRxModal = (a: ScheduledDoctorAppointment) => {
    setRxTarget(a);
    setRxFile(null);
    setRxForm({
      doctorName: a.assignedDoctor || '',
      doctorRegistrationNo: '',
      diagnosis: a.reason || '',
      medicineName: '',
      dosage: '',
      frequency: 'Twice Daily',
      duration: '5 Days',
      instructions: '',
      markCompleted: true,
    });
  };

  const handleSaveAppointmentRx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rxTarget || rxSaving) return;
    if (!rxForm.diagnosis.trim() && !rxForm.medicineName.trim() && !rxFile) {
      addToast('Enter diagnosis/medicine or upload a prescription file.', 'error');
      return;
    }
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
        doctorName: rxForm.doctorName.trim() || rxTarget.assignedDoctor || 'Doctor',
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
      addToast('Prescription saved and visible to patient/parent.', 'success');
      setRxTarget(null);
      loadDashboard();
    } catch (err: any) {
      addToast(err?.message || 'Failed to save prescription.', 'error');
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
    return <div className="p-8 text-center text-sm text-slate-500">Loading Health &amp; Wellness telemetry...</div>;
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
      sub: 'All recorded visits',
      value: kpis.totalInfirmaryVisits,
      icon: HeartPulse,
      cardBg: 'bg-gradient-to-br from-sky-50/95 via-sky-50/60 to-white border-sky-100/80',
      badgeBg: 'bg-[#087bae] shadow-sky-500/20',
      tab: 'health-visits',
    },
    {
      label: "TODAY'S VISITS",
      sub: 'Logged today',
      value: kpis.todaysVisits,
      icon: Activity,
      cardBg: 'bg-gradient-to-br from-cyan-50/95 via-cyan-50/60 to-white border-cyan-100/80',
      badgeBg: 'bg-cyan-500 shadow-cyan-500/20',
      tab: 'health-visits',
    },
    {
      label: 'HEALTH PROFILES',
      sub: 'Students enrolled',
      value: kpis.totalStudentsWithProfiles,
      icon: Users,
      cardBg: 'bg-gradient-to-br from-emerald-50/95 via-emerald-50/60 to-white border-emerald-100/80',
      badgeBg: 'bg-emerald-600 shadow-emerald-500/20',
      tab: 'health-students',
    },
    {
      label: 'DUE FOR CHECKUPS',
      sub: 'Upcoming students',
      value: kpis.studentsDueForCheckups,
      icon: CalendarClock,
      cardBg: 'bg-gradient-to-br from-indigo-50/95 via-indigo-50/60 to-white border-indigo-100/80',
      badgeBg: 'bg-indigo-500 shadow-indigo-500/20',
      tab: 'health-checkups',
    },
    {
      label: 'OVERDUE CHECKUPS',
      sub: 'Action required',
      value: kpis.overdueExaminations,
      icon: AlertTriangle,
      cardBg: 'bg-gradient-to-br from-rose-50/95 via-rose-50/60 to-white border-rose-100/80',
      badgeBg: 'bg-rose-500 shadow-rose-500/20',
      tab: 'health-checkups',
    },
    {
      label: 'COMPLETED EXAMS',
      sub: 'Verified checkups',
      value: kpis.completedExaminations,
      icon: ClipboardCheck,
      cardBg: 'bg-gradient-to-br from-teal-50/95 via-teal-50/60 to-white border-teal-100/80',
      badgeBg: 'bg-teal-600 shadow-teal-500/20',
      tab: 'health-checkups',
    },
    {
      label: 'PENDING CONSENT',
      sub: 'Awaiting parent',
      value: kpis.pendingParentConsent,
      icon: UserCheck,
      cardBg: 'bg-gradient-to-br from-amber-50/95 via-amber-50/60 to-white border-amber-100/80',
      badgeBg: 'bg-amber-500 shadow-amber-500/20',
      tab: 'health-checkups',
    },
    {
      label: 'HOSPITAL REFERRALS',
      sub: 'External care',
      value: kpis.hospitalReferrals,
      icon: Hospital,
      cardBg: 'bg-gradient-to-br from-violet-50/95 via-violet-50/60 to-white border-violet-100/80',
      badgeBg: 'bg-violet-500 shadow-violet-500/20',
      tab: 'health-referrals',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onNavigateTab?.(c.tab)}
            className={`flex items-center justify-between rounded-xl border p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${c.cardBg}`}
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{c.label}</p>
              <p className="mt-0.5 text-2xl font-extrabold text-[#172334]">{c.value}</p>
              <p className="mt-0.5 text-xs font-medium text-slate-500">{c.sub}</p>
            </div>
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-md ${c.badgeBg}`}>
              <c.icon className="h-5 w-5" />
            </div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SimpleBarChart
          title="Monthly Medical Visits"
          items={(data?.charts?.monthlyVisits ?? []).map((x) => ({ label: x.label, value: x.count }))}
          barColor="#087bae"
        />
        <SimpleBarChart
          title="Common Health Complaints"
          items={(data?.charts?.commonComplaints ?? []).map((x) => ({ label: x.category, value: x.count }))}
          barColor="#0ea5e9"
        />
        <SimpleBarChart
          title="First Aid Cases by Category"
          items={(data?.charts?.firstAidCases ?? []).map((x) => ({ label: x.category, value: x.count }))}
          barColor="#10b981"
        />
        <SimpleBarChart
          title="Medical Referral Trends by Urgency"
          items={(data?.charts?.referralTrends ?? []).map((x) => ({ label: x.urgency, value: x.count }))}
          barColor="#f59e0b"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Scheduled Doctor Appointments ({appointments.length})</h3>
        </div>
        {appointments.length === 0 ? (
          <div className="text-xs text-slate-400">No upcoming doctor appointments scheduled.</div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3 text-xs">
            {appointments.map((a) => (
              <div key={a.id} className="rounded-xl border border-sky-100 bg-sky-50/40 p-3 space-y-1.5">
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>{a.personName} ({a.personType})</span>
                  <div className="flex items-center gap-1">
                    {a.meetingMode && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] text-indigo-700 border border-indigo-200">
                        {a.meetingMode === 'Online' ? 'Virtual' : a.meetingMode}
                      </span>
                    )}
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] text-sky-800">{a.status}</span>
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
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      <Video className="h-3 w-3" /> Join Call
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => openRxModal(a)}
                    className="rounded-md bg-[#087bae] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Write / Upload Rx
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateAppointmentStatusApi(a.id, 'Completed');
                      loadDashboard();
                    }}
                    className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Mark Completed
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateAppointmentStatusApi(a.id, 'Cancelled');
                      loadDashboard();
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 cursor-pointer"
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
            onSubmit={handleSaveAppointmentRx}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">
                Write / Upload Prescription — {rxTarget.personName} ({rxTarget.personType})
              </h3>
              <button type="button" onClick={() => setRxTarget(null)} className="cursor-pointer">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Doctor Name"
                value={rxForm.doctorName}
                onChange={(e) => setRxForm({ ...rxForm, doctorName: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
              />
              <input
                placeholder="Medical Reg. No (optional)"
                value={rxForm.doctorRegistrationNo}
                onChange={(e) => setRxForm({ ...rxForm, doctorRegistrationNo: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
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
                className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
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
  const [showCreate, setShowCreate] = useState(false);
  const [commModalVisit, setCommModalVisit] = useState<InfirmaryVisit | null>(null);
  const [commMessage, setCommMessage] = useState('');
  const [commHistory, setCommHistory] = useState<{ notifications: any[]; chats: any[] } | null>(null);

  const [form, setForm] = useState({
    personType: 'Student' as 'Student' | 'Staff',
    studentId: '',
    staffId: '',
    complaintCategory: 'Fever / Cold',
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
    visitOutcome: 'Returned to Class',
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
    if (form.personType === 'Student' && !form.studentId) {
      addToast('Please select a student from the search dropdown.', 'error');
      return;
    }
    if (form.personType === 'Staff' && !form.staffId) {
      addToast('Please select a staff member from the search dropdown.', 'error');
      return;
    }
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
        addToast(`Abnormal vitals detected — consider doctor referral: ${created.abnormalVitalsAlerts.join(' ')}`, 'warning');
      } else {
        addToast('Medical visit registered.', 'success');
      }
      setShowCreate(false);
      loadAll();
    } catch (err: any) {
      addToast(err.message || 'Failed to register visit', 'error');
    }
  };

  const openCommModal = async (v: InfirmaryVisit) => {
    setCommModalVisit(v);
    setCommMessage(`Update regarding ${v.patientName} (${v.visitCode}): ${v.complaintCategory}. Outcome: ${v.visitOutcome}.`);
    try {
      const hist = await fetchVisitCommHistoryApi(v.id);
      setCommHistory(hist);
    } catch {
      setCommHistory({ notifications: [], chats: [] });
    }
  };

  const handleSendChat = async () => {
    if (!commModalVisit) return;
    if (!window.confirm(`Send this message to ${commModalVisit.patientName}'s parent?`)) return;
    try {
      await sendVisitChatToParentApi(commModalVisit.id, commMessage);
      addToast('Message sent via existing PIRNAV Chat.', 'success');
      const hist = await fetchVisitCommHistoryApi(commModalVisit.id);
      setCommHistory(hist);
      loadAll();
    } catch (err: any) {
      addToast(err.message || 'Failed to send chat', 'error');
    }
  };

  const handleStartCall = async (callType: 'audio' | 'video') => {
    if (!commModalVisit) return;
    try {
      const res = await initiateVisitCallToParentApi(commModalVisit.id, callType);
      addToast(`Initiated ${callType} call with parent.`, 'success');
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
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">Today in the Medical Room</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {visits.filter((v) => new Date(v.visitDateTime).toDateString() === new Date().toDateString()).length}
          </div>
          <div className="text-[11px] text-slate-600">Visits logged today</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">Currently Resting / Observation</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {visits.filter((v) => v.visitOutcome === 'Rest in Infirmary' || v.visitOutcome === 'Under Observation').length}
          </div>
          <div className="text-[11px] text-slate-600">Active medical care on this page</div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">Referrals / Sent Home</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {visits.filter((v) => v.doctorReferralRequired || v.visitOutcome === 'Sent Home' || v.visitOutcome === 'Hospital Referral').length}
          </div>
          <div className="text-[11px] text-slate-600">Requires parent/doctor follow-up</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {['All', 'Student', 'Staff'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setFilterType(t); setPage(1); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                filterType === t ? 'bg-[#087bae] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#087bae] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#066591] cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Register Medical Visit
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Visit ID</th>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">Date &amp; Time</th>
              <th className="px-4 py-3">Category / Symptoms</th>
              <th className="px-4 py-3">Vitals</th>
              <th className="px-4 py-3">Treatment / First Aid</th>
              <th className="px-4 py-3">Outcome</th>
              <th className="px-4 py-3">Parent Comm</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Loading visits...</td></tr>
            ) : visits.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">No medical visits recorded yet.</td></tr>
            ) : visits.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-semibold text-sky-700">{v.visitCode}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-800">{v.patientName}</div>
                  <div className="text-[11px] text-slate-500">{v.personType} • {v.patientMeta}</div>
                </td>
                <td className="px-4 py-3 text-slate-600">{new Date(v.visitDateTime).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-800">{v.complaintCategory}</div>
                  <div className="text-[11px] text-slate-500 line-clamp-1">{v.symptoms || v.injuryDetails || '-'}</div>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {[v.temperature && `T:${v.temperature}`, v.bloodPressure && `BP:${v.bloodPressure}`, v.pulse && `P:${v.pulse}`, v.oxygenSaturation && `SpO2:${v.oxygenSaturation}`]
                    .filter(Boolean).join(' • ') || '-'}
                </td>
                <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate">{v.treatment || v.firstAid || v.medicineAdministered || '-'}</td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                    {v.visitOutcome}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {v.personType === 'Student' ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openCommModal(v)}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
                      >
                        <MessageSquare className="h-3 w-3" /> Chat / Call
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Send parent notification for ${v.patientName} (${v.visitCode})?`)) return;
                          await notifyParentForVisitApi(v.id);
                          addToast('Parent notification sent.', 'success');
                          loadAll();
                        }}
                        className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 cursor-pointer"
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

      <PaginationBar page={page} pageSize={pageSize} total={visitsTotal} onPageChange={setPage} />

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form data-skip-global-validation="true" onSubmit={handleCreateVisit} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Register Medical Visit</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Patient Type</label>
                <select value={form.personType} onChange={(e) => setForm({ ...form, personType: e.target.value as any })} className="mt-1 w-full rounded-lg border border-slate-200 p-2">
                  <option value="Student">Student</option>
                  <option value="Staff">Teacher / Staff</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">{form.personType === 'Student' ? 'Search & Select Student' : 'Search & Select Staff'}</label>
                <div className="mt-1">
                  <PersonSearchPicker
                    personType={form.personType}
                    selectedId={form.personType === 'Student' ? form.studentId : form.staffId}
                    required
                    onSelect={(person) => {
                      if (!person) {
                        setForm({ ...form, studentId: '', staffId: '' });
                      } else if (person.kind === 'Student') {
                        setForm({ ...form, studentId: String(person.data.studentId), staffId: '' });
                      } else {
                        setForm({ ...form, staffId: String(person.data.staffId), studentId: '' });
                      }
                    }}
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700">Quick Complaint Chips</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {['Fever / Cold', 'Headache / Migraine', 'Stomach Ache', 'Sports / Playground Injury', 'Allergic Reaction', 'Dizziness / Fatigue'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm({ ...form, complaintCategory: c })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                        form.complaintCategory === c ? 'bg-[#087bae] text-white border-[#087bae]' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700">Quick Outcome Chips</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {['Returned to Class', 'Rest in Infirmary', 'Sent Home', 'Hospital Referral', 'Under Observation'].map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setForm({ ...form, visitOutcome: o, doctorReferralRequired: o === 'Hospital Referral' })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                        form.visitOutcome === o ? 'bg-sky-700 text-white border-sky-700' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700">Quick First Aid Chips</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {['Rest & Hydration', 'Ice Pack', 'Antiseptic & Bandage', 'ORS Solution', 'Temperature Monitoring'].map((fa) => (
                    <button
                      key={fa}
                      type="button"
                      onClick={() => setForm({ ...form, firstAid: fa, treatment: form.treatment || fa })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                        form.firstAid === fa ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {fa}
                    </button>
                  ))}
                </div>
              </div>
              <input type="number" step="0.1" min={30} max={45} placeholder="Temperature °C (e.g. 37.2)" value={form.temperatureC} onChange={(e) => setForm({ ...form, temperatureC: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={40} max={260} placeholder="Systolic (mmHg)" value={form.systolic} onChange={(e) => setForm({ ...form, systolic: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
                <input type="number" min={20} max={180} placeholder="Diastolic (mmHg)" value={form.diastolic} onChange={(e) => setForm({ ...form, diastolic: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              </div>
              <input type="number" min={20} max={250} placeholder="Pulse (bpm)" value={form.pulseBpm} onChange={(e) => setForm({ ...form, pulseBpm: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input type="number" min={50} max={100} placeholder="SpO2 (%)" value={form.spo2} onChange={(e) => setForm({ ...form, spo2: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input type="number" step="0.1" placeholder="Height (cm, optional)" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input type="number" step="0.1" placeholder="Weight (kg, optional)" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
            </div>
            <textarea placeholder="Symptoms & Clinical Observations" value={form.symptoms} onChange={(e) => setForm({ ...form, symptoms: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2 text-xs" rows={2} />
            <textarea placeholder="First Aid & Treatment Provided" value={form.treatment} onChange={(e) => setForm({ ...form, treatment: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2 text-xs" rows={2} />
            <input placeholder="Medicine Administered (if any)" value={form.medicineAdministered} onChange={(e) => setForm({ ...form, medicineAdministered: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2 text-xs" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#087bae] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Save Visit</button>
            </div>
          </form>
        </div>
      )}

      {commModalVisit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Parent Communication ({commModalVisit.visitCode})</h3>
                <p className="text-xs text-slate-500">Uses existing PIRNAV Chat &amp; Jitsi Calling infrastructure</p>
              </div>
              <button type="button" onClick={() => setCommModalVisit(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <textarea value={commMessage} onChange={(e) => setCommMessage(e.target.value)} rows={3} className="w-full rounded-lg border border-slate-200 p-2.5 text-xs" />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleSendChat} className="inline-flex items-center gap-1.5 rounded-lg bg-[#087bae] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer">
                <MessageSquare className="h-3.5 w-3.5" /> Send Chat Message
              </button>
              <button type="button" onClick={() => handleStartCall('audio')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 cursor-pointer">
                <Phone className="h-3.5 w-3.5" /> Voice Call Parent
              </button>
              <button type="button" onClick={() => handleStartCall('video')} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-700 cursor-pointer">
                <Video className="h-3.5 w-3.5" /> Video Call Parent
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
  const [selected, setSelected] = useState<StudentHealthDetailResponse | null>(null);
  const [measForm, setMeasForm] = useState({ heightCm: '', weightKg: '', notes: '' });
  const [savingMeas, setSavingMeas] = useState(false);
  const [profileForm, setProfileForm] = useState({
    bloodGroup: 'Unknown',
    bloodGroupStatus: 'Unknown',
    knownAllergies: '',
    existingMedicalConditions: '',
    chronicConditions: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    classroomSafetyAlert: '',
    shareSafetyAlertWithTeachers: false,
  });

  const loadList = async () => {
    const res = await fetchStudentHealthProfilesApi(search, undefined, page, pageSize).catch(() => ({
      items: [],
      total: 0,
      page: 1,
      pageSize,
    }));
    setStudents(res.items);
    setTotal(res.total);
  };

  useEffect(() => {
    loadList();
  }, [search, page]);

  const openDetail = async (studentId: number) => {
    try {
      const detail = await fetchStudentHealthDetailApi(studentId);
      setSelected(detail);
      setProfileForm({
        bloodGroup: detail.profile?.bloodGroup || 'Unknown',
        bloodGroupStatus: detail.profile?.bloodGroupStatus || 'Unknown',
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
    const heightCm = Number(measForm.heightCm);
    const weightKg = Number(measForm.weightKg);
    if (!Number.isFinite(heightCm) || heightCm < 30 || heightCm > 250 || !Number.isFinite(weightKg) || weightKg < 2 || weightKg > 300) {
      addToast('Enter Height in cm (30–250, e.g. 145) and Weight in kg (2–300, e.g. 42).', 'error');
      return;
    }
    setSavingMeas(true);
    try {
      await recordHealthMeasurementApi({
        personType: 'Student',
        studentId: selected.student.studentId,
        heightCm,
        weightKg,
        notes: measForm.notes,
      });
      addToast('Measurement recorded with pediatric growth reference.', 'success');
      setMeasForm({ heightCm: '', weightKg: '', notes: '' });
      await openDetail(selected.student.studentId);
      loadList();
    } catch (err: any) {
      addToast(err?.message || 'Failed to record growth measurement.', 'error');
    } finally {
      setSavingMeas(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="lg:col-span-5 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search student by name, admission no..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <div className="max-h-[650px] overflow-y-auto space-y-2">
          {students.map((s) => (
            <button
              key={s.studentId}
              type="button"
              onClick={() => openDetail(s.studentId)}
              className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                selected?.student.studentId === s.studentId ? 'border-[#087bae] bg-sky-50/60' : 'border-slate-200 bg-white hover:border-sky-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">{s.studentName}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  s.bloodGroupStatus === 'Verified' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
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
              <span className="rounded-lg bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                {selected.visits.length} Visits • {selected.prescriptions.length} Prescriptions
              </span>
            </div>

            <form data-skip-global-validation="true" onSubmit={handleSaveProfile} className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-slate-700">
                  Blood Group (Never Auto-Assumed) <span className="text-rose-600">*</span>
                </label>
                <select value={profileForm.bloodGroup} onChange={(e) => setProfileForm({ ...profileForm, bloodGroup: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2">
                  {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">
                  Verification Status <span className="text-rose-600">*</span>
                </label>
                <select value={profileForm.bloodGroupStatus} onChange={(e) => setProfileForm({ ...profileForm, bloodGroupStatus: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2">
                  {BLOOD_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
              <input placeholder="Known Allergies" value={profileForm.knownAllergies} onChange={(e) => setProfileForm({ ...profileForm, knownAllergies: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Existing Medical Conditions" value={profileForm.existingMedicalConditions} onChange={(e) => setProfileForm({ ...profileForm, existingMedicalConditions: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Emergency Contact Name" value={profileForm.emergencyContactName} onChange={(e) => setProfileForm({ ...profileForm, emergencyContactName: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Emergency Contact Phone" value={profileForm.emergencyContactPhone} onChange={(e) => setProfileForm({ ...profileForm, emergencyContactPhone: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-2.5">
                <label className="flex items-center gap-2 font-medium text-slate-700">
                  <input type="checkbox" checked={profileForm.shareSafetyAlertWithTeachers} onChange={(e) => setProfileForm({ ...profileForm, shareSafetyAlertWithTeachers: e.target.checked })} />
                  Share restricted classroom safety alert with teachers (minimum info only)
                </label>
                <button type="submit" className="rounded-lg bg-[#087bae] px-4 py-1.5 font-semibold text-white cursor-pointer">Save Profile</button>
              </div>
            </form>

            <PediatricGrowthChart measurements={selected.measurements} />

            <form data-skip-global-validation="true" noValidate onSubmit={handleAddMeasurement} className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-end text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Height (cm) <span className="text-rose-600">*</span>
                </label>
                <input required type="number" step="0.1" min="30" max="250" placeholder="e.g. 145 (30-250)" value={measForm.heightCm} onChange={(e) => setMeasForm({ ...measForm, heightCm: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Weight (kg) <span className="text-rose-600">*</span>
                </label>
                <input required type="number" step="0.1" min="2" max="300" placeholder="e.g. 42 (2-300)" value={measForm.weightKg} onChange={(e) => setMeasForm({ ...measForm, weightKg: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Notes</label>
                <input placeholder="Optional notes" value={measForm.notes} onChange={(e) => setMeasForm({ ...measForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
              </div>
              <button type="submit" disabled={savingMeas} className="rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white cursor-pointer disabled:opacity-60">
                {savingMeas ? 'Recording...' : 'Record Growth'}
              </button>
            </form>

            {selected.measurements.length > 0 && (
              <div className="text-xs space-y-1">
                <div className="font-semibold text-slate-700">Latest Pediatric Growth Reference</div>
                <div className="rounded-lg bg-sky-50/70 p-2.5 text-sky-900">
                  BMI: <strong>{selected.measurements[0].bmi}</strong> — {selected.measurements[0].growthReferenceCategory}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {rxTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            data-skip-global-validation="true"
            onSubmit={handleSaveAppointmentRx}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">
                Write / Upload Prescription — {rxTarget.personName} ({rxTarget.personType})
              </h3>
              <button type="button" onClick={() => setRxTarget(null)} className="cursor-pointer">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Doctor Name"
                value={rxForm.doctorName}
                onChange={(e) => setRxForm({ ...rxForm, doctorName: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
              />
              <input
                placeholder="Medical Reg. No (optional)"
                value={rxForm.doctorRegistrationNo}
                onChange={(e) => setRxForm({ ...rxForm, doctorRegistrationNo: e.target.value })}
                className="rounded-lg border border-slate-200 p-2"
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
                className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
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

export const StaffHealthProfilesView: React.FC = () => {
  const { addToast } = useToast();
  const [staff, setStaff] = useState<StaffHealthSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    bloodGroup: 'Unknown',
    bloodGroupStatus: 'Unknown',
    heightCm: '',
    weightKg: '',
    knownAllergies: '',
    existingMedicalInfo: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });

  const load = async () => {
    const res = await fetchStaffHealthProfilesApi(search, page, pageSize).catch(() => ({
      items: [],
      total: 0,
      page: 1,
      pageSize,
    }));
    setStaff(res.items);
    setTotal(res.total);
  };

  useEffect(() => {
    load();
  }, [search, page]);

  const openDetail = async (staffId: number) => {
    try {
      const detail = await fetchStaffHealthDetailApi(staffId);
      setSelected(detail);
      setForm({
        bloodGroup: detail.profile?.bloodGroup || 'Unknown',
        bloodGroupStatus: detail.profile?.bloodGroupStatus || 'Unknown',
        heightCm: detail.profile?.heightCm?.toString() || '',
        weightKg: detail.profile?.weightKg?.toString() || '',
        knownAllergies: detail.profile?.knownAllergies || '',
        existingMedicalInfo: detail.profile?.existingMedicalInfo || '',
        emergencyContactName: detail.profile?.emergencyContactName || '',
        emergencyContactPhone: detail.profile?.emergencyContactPhone || '',
      });
    } catch (err: any) {
      addToast(err?.message || 'Unable to load staff health profile.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || saving) return;
    if (form.heightCm && (Number(form.heightCm) < 30 || Number(form.heightCm) > 250)) {
      addToast('Height must be in cm (30–250, e.g. 167).', 'error');
      return;
    }
    if (form.weightKg && (Number(form.weightKg) < 2 || Number(form.weightKg) > 300)) {
      addToast('Weight must be in kg (2–300, e.g. 68).', 'error');
      return;
    }
    setSaving(true);
    try {
      await upsertStaffHealthProfileApi({
        staffId: selected.staff.staffId,
        ...form,
        heightCm: form.heightCm ? Number(form.heightCm) : null,
        weightKg: form.weightKg ? Number(form.weightKg) : null,
      });
      addToast('Staff health profile updated.', 'success');
      await openDetail(selected.staff.staffId);
      await load();
    } catch (err: any) {
      addToast(err?.message || 'Failed to save staff health profile.', 'error');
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
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search teacher or staff..."
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
        />
        <div className="max-h-[600px] overflow-y-auto space-y-2">
          {staff.map((s) => (
            <button
              key={s.staffId}
              type="button"
              onClick={() => openDetail(s.staffId)}
              className={`w-full rounded-xl border p-3 text-left cursor-pointer ${
                selected?.staff?.staffId === s.staffId ? 'border-[#087bae] bg-sky-50/60' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex justify-between text-sm font-semibold text-slate-900">
                <span>{s.fullName}</span>
                <span className="text-xs text-sky-700">{s.bloodGroup}</span>
              </div>
              <div className="text-xs text-slate-500">
                {s.employeeId} • {s.designation || s.department} {s.bmi ? `• BMI ${s.bmi}` : ''}
              </div>
              <div className="mt-1.5">
                <SafetyBadges allergies={s.knownAllergies} chronic={s.existingMedicalInfo} />
              </div>
            </button>
          ))}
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Blood Group <span className="text-rose-600">*</span>
                </label>
                <select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2">
                  {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Verification Status <span className="text-rose-600">*</span>
                </label>
                <select value={form.bloodGroupStatus} onChange={(e) => setForm({ ...form, bloodGroupStatus: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2">
                  {BLOOD_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Height (cm)</label>
                <input type="number" step="any" min="30" max="250" placeholder="e.g. 167 (30-250)" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Weight (kg)</label>
                <input type="number" step="any" min="2" max="300" placeholder="e.g. 68 (2-300)" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2" />
              </div>
              <input placeholder="Known Allergies" value={form.knownAllergies} onChange={(e) => setForm({ ...form, knownAllergies: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Existing Medical Info" value={form.existingMedicalInfo} onChange={(e) => setForm({ ...form, existingMedicalInfo: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Emergency Contact Name" value={form.emergencyContactName} onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
              <input placeholder="Emergency Contact Phone" value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} className="rounded-lg border border-slate-200 p-2" />
            </div>
            {computedStaffBmi != null && (
              <div className="rounded-lg bg-sky-50/70 p-2.5 text-sky-900">
                BMI: <strong>{computedStaffBmi}</strong> — {staffBmiCategory}
              </div>
            )}
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="rounded-lg bg-[#087bae] px-4 py-2 font-semibold text-white cursor-pointer disabled:opacity-60">
                {saving ? 'Saving...' : 'Save Staff Profile'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
