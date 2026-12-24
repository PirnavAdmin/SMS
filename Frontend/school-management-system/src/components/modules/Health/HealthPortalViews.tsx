import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Download,
  FileText,
  HeartPulse,
  MessageSquare,
  ShieldCheck,
  Stethoscope,
  Video,
} from 'lucide-react';
import {
  downloadMedicalDocumentApi,
  fetchCheckupSchedulesApi,
  fetchHealthNotificationsApi,
  fetchMyHealthPortalApi,
  fetchTeacherSafetyAlertsApi,
  submitCheckupConsentApi,
} from '../../../api/healthApi';
import { ParentStudentSelector, useParentWards } from '../../common/ParentStudentSelector';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { useToast } from '../../../context/ToastContext';
import { PediatricGrowthChart } from './HealthCharts';
import type { HealthCheckupSchedule, HealthNotification, StudentHealthDetailResponse } from '../../../types/health';

export const StudentHealthPortalView: React.FC = () => {
  const [detail, setDetail] = useState<StudentHealthDetailResponse | null>(null);
  const [schedules, setSchedules] = useState<HealthCheckupSchedule[]>([]);
  const [notifications, setNotifications] = useState<HealthNotification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchMyHealthPortalApi().catch(() => null),
      fetchCheckupSchedulesApi().catch(() => []),
      fetchHealthNotificationsApi(undefined, 1, 25).catch(() => ({ items: [], total: 0, page: 1, pageSize: 25 })),
    ])
      .then(([d, s, n]) => {
        setDetail(d);
        setSchedules(s);
        setNotifications(n.items);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <LoadingSpinner text="Loading..." />
      </div>
    );
  }
  if (!detail?.student) {
    return (
      <div className="m-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Your student health profile has not been linked yet. Please contact the School Medical Room.
      </div>
    );
  }

  return (
    <div className="space-y-4 p-1 sm:p-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-gradient-to-r from-[#f0f9ff] to-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">My Health &amp; Wellness</h1>
            <p className="text-xs text-slate-500">
              {detail.student.studentName} • {detail.student.className} {detail.student.sectionName}
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-white px-4 py-2 text-xs">
          <span className="text-slate-500">Blood Group: </span>
          <strong className="text-sky-700">{detail.profile.bloodGroup}</strong>
          <span className="ml-1.5 text-[11px] text-slate-500">({detail.profile.bloodGroupStatus})</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="font-semibold text-slate-500">Known Allergies</div>
          <div className="mt-1 font-semibold text-slate-900">{detail.profile.knownAllergies || 'None recorded'}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="font-semibold text-slate-500">Medical Conditions</div>
          <div className="mt-1 font-semibold text-slate-900">{detail.profile.existingMedicalConditions || 'None recorded'}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="font-semibold text-slate-500">Emergency Contact</div>
          <div className="mt-1 font-semibold text-slate-900">
            {detail.profile.emergencyContactName || '-'} ({detail.profile.emergencyContactPhone || '-'})
          </div>
        </div>
      </div>

      <PediatricGrowthChart measurements={detail.measurements || []} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Prescriptions &amp; Doctor Recommendations</h3>
          {detail.prescriptions.length === 0 ? (
            <div className="text-xs text-slate-400">No prescriptions recorded.</div>
          ) : detail.prescriptions.map((rx) => (
            <div key={rx.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
              <div className="flex justify-between font-semibold text-slate-800">
                <span>{rx.prescriptionCode} • {rx.doctorName}</span>
                <span className="text-slate-500">{new Date(rx.prescriptionDate).toLocaleDateString()}</span>
              </div>
              {rx.diagnosis && <div className="text-slate-600">{rx.diagnosis}</div>}
              {rx.items?.map((it, idx) => (
                <div key={idx} className="text-sky-800">• {it.medicineName} ({it.dosage}) — {it.frequency}, {it.duration}</div>
              ))}
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Medical Visits &amp; Checkup Results</h3>
          {(detail.visits ?? []).map((v) => (
            <div key={v.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-800">
                <span>{v.visitCode} • {v.complaintCategory}</span>
                <span>{new Date(v.visitDateTime).toLocaleDateString()}</span>
              </div>
              <div className="mt-1 text-slate-600">Outcome: {v.visitOutcome}</div>
            </div>
          ))}
          {(detail.checkupResults ?? []).map((r) => (
            <div key={r.id} className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-xs">
              <div className="font-semibold text-emerald-900">Checkup ({new Date(r.examinationDate).toLocaleDateString()})</div>
              <div className="text-emerald-800">{r.doctorsFindings || r.recommendations || 'Completed'}</div>
            </div>
          ))}
          {schedules.slice(0, 3).map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/50 p-2.5 text-xs">
              <span><CalendarClock className="inline h-3.5 w-3.5 mr-1 text-sky-600" /> {s.examinationName}</span>
              <span className="font-semibold text-sky-700">{new Date(s.scheduledDate).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Medical Documents</h3>
          {(detail.documents?.length ?? 0) === 0 ? (
            <div className="text-xs text-slate-400">No medical documents uploaded.</div>
          ) : (detail.documents ?? []).map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-xs">
              <span className="flex items-center gap-2 font-medium text-slate-800">
                <FileText className="h-4 w-4 text-sky-600" /> {d.title}
              </span>
              <button
                type="button"
                onClick={() => downloadMedicalDocumentApi(d.id, d.fileName)}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary-color)]/10 px-2.5 py-1 font-semibold text-[var(--primary-color)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </button>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Scheduled Doctor Appointments &amp; Notifications</h3>
          {((detail as any).followUps ?? []).map((a: any) => (
            <div key={`appt-${a.id}`} className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between font-semibold text-sky-900">
                <span>{a.assignedDoctor || '-'}</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] border border-sky-200">{a.status}</span>
              </div>
              <div className="text-slate-700">{new Date(a.scheduledDate).toLocaleString()}</div>
              {a.reason && <div className="text-slate-600">{a.reason}</div>}
              {a.onlineMeetingUrl && a.status === 'Scheduled' && (
                <a
                  href={a.onlineMeetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--secondary-color)] px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                >
                  <Video className="h-3 w-3" /> Join Virtual Consultation
                </a>
              )}
            </div>
          ))}
          {(detail.prescriptions ?? []).map((rx) => (
            <div key={`rx-${rx.id}`} className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-2.5 text-xs space-y-0.5">
              <div className="font-semibold text-emerald-900">{rx.prescriptionCode} • Dr. {rx.doctorName}</div>
              {rx.diagnosis && <div className="text-slate-700">{rx.diagnosis}</div>}
              {rx.items?.map((it, idx) => (
                <div key={idx} className="text-slate-600">• {it.medicineName} ({it.dosage}) — {it.frequency} {it.duration}</div>
              ))}
            </div>
          ))}
          {notifications.slice(0, 6).map((n) => (
            <div key={n.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
              <div className="font-semibold text-slate-800">{n.title}</div>
              <div className="text-slate-600">{n.message}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ParentHealthPortalView: React.FC<{ onNavigateModule?: (mod: string) => void }> = ({ onNavigateModule }) => {
  const { addToast } = useToast();
  const wards = useParentWards();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedStudentId = wards[selectedIndex]?.studentId;
  const [detail, setDetail] = useState<StudentHealthDetailResponse | null>(null);
  const [schedules, setSchedules] = useState<HealthCheckupSchedule[]>([]);
  const [notifications, setNotifications] = useState<HealthNotification[]>([]);

  const load = async (sid?: number) => {
    const [d, s, n] = await Promise.all([
      fetchMyHealthPortalApi(sid).catch(() => null),
      fetchCheckupSchedulesApi().catch(() => []),
      fetchHealthNotificationsApi(sid, 1, 25).catch(() => ({ items: [], total: 0, page: 1, pageSize: 25 })),
    ]);
    setDetail(d);
    setSchedules(s);
    setNotifications(n.items);
  };

  useEffect(() => {
    if (selectedStudentId) load(Number(selectedStudentId));
    else load();
  }, [selectedStudentId]);

  const handleConsent = async (scheduleId: number, status: 'Approved' | 'Declined') => {
    if (!detail?.student?.studentId) return;
    await submitCheckupConsentApi({
      scheduleId,
      studentId: detail.student.studentId,
      consentStatus: status,
    });
    addToast(`Checkup consent ${status.toLowerCase()}.`, 'success');
    load(detail.student.studentId);
  };

  return (
    <div className="space-y-4 p-1 sm:p-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-gradient-to-r from-[#f0f9ff] to-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Child Health &amp; Medical Portal</h1>
            <p className="text-xs text-slate-500">Growth history, medical visits, prescriptions, checkup consent &amp; medical documents</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ParentStudentSelector
            wards={wards}
            selectedIndex={selectedIndex}
            onSelect={setSelectedIndex}
          />
          <button
            type="button"
            onClick={() => onNavigateModule?.('communication')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-color)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
          >
            <MessageSquare className="h-4 w-4" /> Chat with Medical Room
          </button>
        </div>
      </div>

      {detail?.student ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Blood Group</div>
              <div className="mt-1 text-base font-bold text-sky-700">{detail.profile.bloodGroup}</div>
              <div className="text-[11px] text-slate-500">{detail.profile.bloodGroupStatus}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Allergies</div>
              <div className="mt-1 font-semibold text-slate-900">{detail.profile.knownAllergies || 'None'}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Medical Visits</div>
              <div className="mt-1 text-base font-bold text-slate-900">{detail.visits.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Prescriptions</div>
              <div className="mt-1 text-base font-bold text-slate-900">{detail.prescriptions.length}</div>
            </div>
          </div>

          <PediatricGrowthChart measurements={detail.measurements || []} />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Visit Timeline (Plain-Language Summary)</h3>
              {(detail.visits?.length ?? 0) === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  No medical visits recorded yet.
                </div>
              ) : (
                <div className="relative space-y-3 pl-4 before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-sky-100">
                  {(detail.visits ?? []).map((v) => {
                    const careNote = v.treatment || v.firstAid || 'observed in the medical room';
                    const outcomeText =
                      v.visitOutcome === 'Returned to Class'
                        ? 'Your child felt better and returned to class.'
                        : v.visitOutcome === 'Rest in Infirmary'
                          ? 'Your child is resting in the medical room under nurse supervision.'
                          : v.visitOutcome === 'Sent Home'
                            ? 'Your child was sent home to rest.'
                            : v.visitOutcome === 'Hospital Referral'
                              ? 'A doctor/hospital checkup was recommended.'
                              : `Current status: ${v.visitOutcome}.`;

                    return (
                      <div key={v.id} className="relative rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1.5">
                        <span className="absolute -left-[13px] top-4 h-2.5 w-2.5 rounded-full bg-[var(--primary-color)] ring-4 ring-white" />
                        <div className="flex flex-wrap items-center justify-between gap-1 font-semibold">
                          <span className="text-sky-700">{v.complaintCategory} ({v.visitCode})</span>
                          <span className="text-[11px] text-slate-500">{new Date(v.visitDateTime).toLocaleString()}</span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">
                          Visited the school medical room for <strong>{v.complaintCategory.toLowerCase()}</strong>. Care provided: {careNote}.{' '}
                          {v.medicineAdministered ? `Medicine given: ${v.medicineAdministered}. ` : ''}
                          {outcomeText}
                        </p>
                        <div className="flex flex-wrap justify-between text-[11px] text-slate-500 pt-0.5">
                          <span>Outcome: <strong className="text-slate-700">{v.visitOutcome}</strong></span>
                          <span>Parent Update: <strong className="text-slate-700">{v.parentContactStatus}</strong></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Upcoming Checkups &amp; Parental Consent</h3>
              {schedules.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-2">
                  <div className="flex justify-between font-semibold text-slate-800">
                    <span>{s.examinationName}</span>
                    <span>{new Date(s.scheduledDate).toLocaleDateString()}</span>
                  </div>
                  {s.requiresParentConsent && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => handleConsent(s.id, 'Approved')} className="rounded-md bg-emerald-600 px-3 py-1 font-semibold text-white cursor-pointer">
                        Approve Consent
                      </button>
                      <button type="button" onClick={() => handleConsent(s.id, 'Declined')} className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1 font-semibold text-rose-700 cursor-pointer">
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Prescriptions &amp; Secure Documents</h3>
              {(detail.prescriptions ?? []).map((rx) => (
                <div key={rx.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs space-y-0.5">
                  <div className="font-semibold">{rx.prescriptionCode} • {rx.doctorName}</div>
                  {rx.diagnosis && <div className="text-slate-700">{rx.diagnosis}</div>}
                  {rx.items?.map((it, i) => <div key={i} className="text-slate-600">• {it.medicineName} ({it.dosage}) — {it.frequency} {it.duration}</div>)}
                </div>
              ))}
              {(detail.documents ?? []).map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-xs">
                  <span>{d.title}</span>
                  <button type="button" onClick={() => downloadMedicalDocumentApi(d.id, d.fileName)} className="rounded-xl bg-[var(--primary-color)]/10 px-2.5 py-1 font-semibold text-[var(--primary-color)] cursor-pointer">
                    Download
                  </button>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Scheduled Doctor Appointments &amp; Notifications</h3>
              {((detail as any).followUps ?? []).map((a: any) => (
                <div key={`appt-${a.id}`} className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between font-semibold text-sky-900">
                    <span>{a.assignedDoctor || '-'}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] border border-sky-200">{a.status}</span>
                  </div>
                  <div className="text-slate-700">{new Date(a.scheduledDate).toLocaleString()}</div>
                  {a.reason && <div className="text-slate-600">{a.reason}</div>}
                  {a.onlineMeetingUrl && a.status === 'Scheduled' && (
                    <a
                      href={a.onlineMeetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--secondary-color)] px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                    >
                      <Video className="h-3 w-3" /> Join Virtual Consultation
                    </a>
                  )}
                </div>
              ))}
              {notifications.slice(0, 6).map((n) => (
                <div key={n.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                  <div className="font-semibold text-slate-800">{n.title}</div>
                  <div className="text-slate-600">{n.message}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          No linked child health records found.
        </div>
      )}
    </div>
  );
};

export const StaffHealthPortalView: React.FC = () => {
  const [detail, setDetail] = useState<any>(null);
  const [safetyAlerts, setSafetyAlerts] = useState<any[]>([]);
  const [tab, setTab] = useState<'my-health' | 'safety-alerts'>('my-health');

  useEffect(() => {
    fetchMyHealthPortalApi().then(setDetail).catch(() => setDetail(null));
    fetchTeacherSafetyAlertsApi().then(setSafetyAlerts).catch(() => setSafetyAlerts([]));
  }, []);

  return (
    <div className="space-y-4 p-1 sm:p-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 bg-gradient-to-r from-[#f0f9ff] to-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <Stethoscope className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">My Staff Health &amp; Safety Portal</h1>
            <p className="text-xs text-slate-500">Your personal medical records, prescriptions &amp; restricted classroom safety alerts</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('my-health')} className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${tab === 'my-health' ? 'bg-[var(--primary-color)] text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600'}`}>
            My Health Records
          </button>
          <button type="button" onClick={() => setTab('safety-alerts')} className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${tab === 'safety-alerts' ? 'bg-[var(--primary-color)] text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600'}`}>
            Classroom Safety Alerts ({safetyAlerts.length})
          </button>
        </div>
      </div>

      {tab === 'my-health' ? (
        !detail?.staff ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            No personal staff health record linked yet.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-slate-500">Blood Group</div>
                <div className="mt-1 text-base font-bold text-sky-700">{detail.profile.bloodGroup}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-slate-500">My Medical Visits</div>
                <div className="mt-1 text-base font-bold text-slate-900">{detail.visits?.length ?? 0}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="text-slate-500">My Prescriptions</div>
                <div className="mt-1 text-base font-bold text-slate-900">{detail.prescriptions?.length ?? 0}</div>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-slate-900">My Scheduled Doctor Appointments &amp; Prescriptions</h3>
                {(detail.followUps ?? []).map((a: any) => (
                  <div key={`staff-appt-${a.id}`} className="rounded-lg border border-sky-200 bg-sky-50/60 p-2.5 space-y-1">
                    <div className="flex items-center justify-between font-semibold text-sky-900">
                      <span>{a.assignedDoctor || '-'}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] border border-sky-200">{a.status}</span>
                    </div>
                    <div className="text-slate-700">{new Date(a.scheduledDate).toLocaleString()}</div>
                    {a.reason && <div className="text-slate-600">{a.reason}</div>}
                    {a.onlineMeetingUrl && a.status === 'Scheduled' && (
                      <a
                        href={a.onlineMeetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--secondary-color)] px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                      >
                        <Video className="h-3 w-3" /> Join Virtual Consultation
                      </a>
                    )}
                  </div>
                ))}
                {(detail.prescriptions ?? []).map((rx: any) => (
                  <div key={rx.id} className="rounded-lg bg-slate-50 p-2.5 space-y-0.5">
                    <div className="font-semibold">{rx.prescriptionCode} • {rx.doctorName}</div>
                    {rx.diagnosis && <div className="text-slate-600">{rx.diagnosis}</div>}
                    {(rx.items ?? []).map((it: any, idx: number) => (
                      <div key={idx} className="text-slate-600">• {it.medicineName} ({it.dosage}) — {it.frequency} {it.duration}</div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-slate-900">My Medical Documents</h3>
                {(detail.documents ?? []).map((d: any) => (
                  <div key={d.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5">
                    <span>{d.title}</span>
                    <button type="button" onClick={() => downloadMedicalDocumentApi(d.id, d.fileName)} className="rounded-xl bg-[var(--primary-color)]/10 px-2.5 py-1 font-semibold text-[var(--primary-color)] cursor-pointer">
                      Download
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-800">
            <ShieldCheck className="h-4 w-4" /> Restricted Classroom Safety Alerts (Minimum necessary emergency info only; confidential diagnoses &amp; prescriptions are excluded)
          </div>
          {safetyAlerts.length === 0 ? (
            <div className="text-slate-400">No active classroom safety alerts.</div>
          ) : safetyAlerts.map((a) => (
            <div key={a.studentId} className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/50 p-3">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">{a.studentName} ({a.className} {a.sectionName})</div>
                <div className="text-slate-700">{a.classroomSafetyAlert}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
