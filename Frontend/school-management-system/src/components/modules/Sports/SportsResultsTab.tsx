import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Award, Medal, Plus, Search, Edit2, Trash2, Upload, FileCheck2, Lock, X
} from 'lucide-react';
import {
  SportDisciplineDto,
  SportsAchievementDto,
  SportsEventDto,
  SportsLookupsResponse,
  SportsResultDto,
  SportsTeamDto,
  createSportsResultApi,
  deleteSportsResultApi,
  fetchSportsAchievementsApi,
  fetchSportsEventsApi,
  fetchSportsResultsApi,
  fetchSportsTeamsApi,
  updateSportsResultApi,
  uploadSportsFileApi,
} from '../../../api/sports';
import { useToast } from '../../../context/ToastContext';
import { useData } from '../../../context/DataContext';
import { CertificateTemplateConfig, GeneratedCertificateRecord } from '../../../types';
import { SearchableSelect } from '../../common/SearchableSelect';
import { DateInput } from '../../common/DateInput';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { resolveMediaUrl } from '../../../utils/mediaUtils';

interface SportsResultsTabProps {
  lookups: SportsLookupsResponse;
  disciplines: SportDisciplineDto[];
  academicYear: string;
  branch: string;
  canManage: boolean;
  canEditCompleted: boolean;
  onChanged?: () => void;
}

const POSITIONS = ['1st', '2nd', '3rd', 'Participation'] as const;
const MEDALS = ['Gold', 'Silver', 'Bronze', 'None'] as const;
const LEVELS = ['Intra-School', 'Inter-School', 'District', 'State', 'National'] as const;

export const SportsResultsTab: React.FC<SportsResultsTabProps> = ({
  lookups,
  disciplines,
  academicYear,
  branch,
  canManage,
  canEditCompleted,
  onChanged,
}) => {
  const { addToast } = useToast();
  const {
    saveGeneratedCertificates,
    certificateTemplates = [],
    schoolProfile,
    students: contextStudents = [],
  } = useData();

  const [subTab, setSubTab] = useState<'results' | 'achievements'>('results');
  const [results, setResults] = useState<SportsResultDto[]>([]);
  const [achievements, setAchievements] = useState<SportsAchievementDto[]>([]);
  const [events, setEvents] = useState<SportsEventDto[]>([]);
  const [teams, setTeams] = useState<SportsTeamDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [ayFilter, setAyFilter] = useState(academicYear || '');
  const [sportFilter, setSportFilter] = useState('');
  const [medalFilter, setMedalFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingResult, setEditingResult] = useState<SportsResultDto | null>(null);
  const [deletingResult, setDeletingResult] = useState<SportsResultDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingCert, setUploadingCert] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    academicYear: academicYear || lookups.academicYears[0] || '2026-27',
    eventId: '',
    sportId: '',
    competitionLevel: 'Intra-School',
    competitionCategory: '',
    participantType: 'Individual' as 'Individual' | 'Team',
    studentId: '',
    teamId: '',
    matchRound: 'Final',
    score: '',
    position: '1st' as '1st' | '2nd' | '3rd' | 'Participation',
    medalType: 'Gold' as 'Gold' | 'Silver' | 'Bronze' | 'None',
    achievementTitle: '',
    achievementDescription: '',
    achievementDate: new Date().toISOString().split('T')[0],
    certificateNumber: '',
    certificateFileUrl: '',
    remarks: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [resList, achList, evRes, tmRes] = await Promise.all([
        fetchSportsResultsApi({
          academicYear: ayFilter,
          sportId: sportFilter ? Number(sportFilter) : undefined,
          medal: medalFilter,
          level: levelFilter,
          search,
          branch,
          page,
          pageSize,
        }),
        fetchSportsAchievementsApi({
          academicYear: ayFilter,
          sportId: sportFilter ? Number(sportFilter) : undefined,
          medal: medalFilter,
          search,
          branch,
          page: 1,
          pageSize: 100,
        }),
        fetchSportsEventsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 200 }),
        fetchSportsTeamsApi({ academicYear: ayFilter, branch, page: 1, pageSize: 200 }),
      ]);
      setResults(Array.isArray(resList?.data) ? resList.data : []);
      setTotal(Number(resList?.total || 0));
      setAchievements(Array.isArray(achList?.data) ? achList.data : []);
      setEvents(Array.isArray(evRes?.data) ? evRes.data : []);
      setTeams(Array.isArray(tmRes?.data) ? tmRes.data : []);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sports results & achievements.', 'error');
    } finally {
      setLoading(false);
    }
  }, [ayFilter, sportFilter, medalFilter, levelFilter, search, branch, page, addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const medalStats = useMemo(() => {
    const counts = { Gold: 0, Silver: 0, Bronze: 0, Participation: 0 };
    results.forEach((r) => {
      if (r.medalType === 'Gold') counts.Gold += 1;
      else if (r.medalType === 'Silver') counts.Silver += 1;
      else if (r.medalType === 'Bronze') counts.Bronze += 1;
      else counts.Participation += 1;
    });
    return counts;
  }, [results]);

  const studentOptions = useMemo(
    () =>
      lookups.students.map((s) => ({
        value: String(s.studentId),
        label: `${s.studentName} (${s.admissionNumber}) - ${s.className} ${s.sectionName}`,
      })),
    [lookups.students],
  );

  const openCreate = () => {
    const firstEv = events[0];
    setEditingResult(null);
    setFormError(null);
    setForm({
      academicYear: ayFilter || academicYear || lookups.academicYears[0] || '2026-27',
      eventId: firstEv ? String(firstEv.eventId) : '',
      sportId: firstEv ? String(firstEv.sportId) : (disciplines[0] ? String(disciplines[0].sportId) : ''),
      competitionLevel: firstEv?.competitionLevel || 'Intra-School',
      competitionCategory: firstEv?.genderCategory || 'Both',
      participantType: 'Individual',
      studentId: '',
      teamId: '',
      matchRound: 'Final',
      score: '',
      position: '1st',
      medalType: 'Gold',
      achievementTitle: '',
      achievementDescription: '',
      achievementDate: firstEv?.eventDate ? String(firstEv.eventDate).split('T')[0] : new Date().toISOString().split('T')[0],
      certificateNumber: '',
      certificateFileUrl: '',
      remarks: '',
    });
    setIsModalOpen(true);
  };

  const openEdit = (r: SportsResultDto) => {
    if (r.eventStatus === 'Completed' && !canEditCompleted) {
      addToast('Results of completed events can only be modified by Principal / School Admin / Sports HOD.', 'warning');
      return;
    }
    setEditingResult(r);
    setFormError(null);
    setForm({
      academicYear: r.academicYear,
      eventId: String(r.eventId),
      sportId: String(r.sportId),
      competitionLevel: r.competitionLevel,
      competitionCategory: r.competitionCategory || '',
      participantType: r.participantType,
      studentId: r.studentId ? String(r.studentId) : '',
      teamId: r.teamId ? String(r.teamId) : '',
      matchRound: r.matchRound || '',
      score: r.score || '',
      position: (r.position as any) || '1st',
      medalType: (r.medalType as any) || 'None',
      achievementTitle: r.achievementTitle || '',
      achievementDescription: r.achievementDescription || '',
      achievementDate: r.achievementDate ? String(r.achievementDate).split('T')[0] : new Date().toISOString().split('T')[0],
      certificateNumber: r.certificateNumber || '',
      certificateFileUrl: r.certificateFileUrl || '',
      remarks: r.remarks || '',
    });
    setIsModalOpen(true);
  };

  const handleCertUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCert(true);
    try {
      const url = await uploadSportsFileApi(file, 'certificates');
      setForm((prev) => ({ ...prev, certificateFileUrl: url }));
      addToast('Certificate file uploaded.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Certificate upload failed.', 'error');
    } finally {
      setUploadingCert(false);
    }
  };

  const handlePositionChange = (pos: typeof POSITIONS[number]) => {
    const autoMedal = pos === '1st' ? 'Gold' : pos === '2nd' ? 'Silver' : pos === '3rd' ? 'Bronze' : 'None';
    setForm((prev) => ({ ...prev, position: pos, medalType: autoMedal }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.eventId) {
      setFormError('Please select a sports event.');
      return;
    }
    if (!form.sportId) {
      setFormError('Please select a sport.');
      return;
    }
    if (form.participantType === 'Individual' && !form.studentId) {
      setFormError('Please select the student.');
      return;
    }
    if (form.participantType === 'Team' && !form.teamId) {
      setFormError('Please select the team.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        academicYear: form.academicYear,
        eventId: Number(form.eventId),
        sportId: Number(form.sportId),
        competitionLevel: form.competitionLevel,
        competitionCategory: form.competitionCategory.trim() || null,
        participantType: form.participantType,
        studentId: form.participantType === 'Individual' ? Number(form.studentId) : null,
        teamId: form.participantType === 'Team' ? Number(form.teamId) : null,
        matchRound: form.matchRound.trim() || null,
        score: form.score.trim() || null,
        position: form.position,
        medalType: form.medalType,
        achievementTitle: form.achievementTitle.trim() || `${form.position} Place - ${form.competitionLevel}`,
        achievementDescription: form.achievementDescription.trim() || null,
        achievementDate: form.achievementDate || undefined,
        certificateNumber: form.certificateNumber.trim() || null,
        certificateFileUrl: form.certificateFileUrl || null,
        remarks: form.remarks.trim() || null,
        branchName: branch && branch !== 'All Branches' ? branch : undefined,
      };

      if (editingResult) {
        await updateSportsResultApi(editingResult.resultId, payload);
        addToast('Result updated & achievements synced.', 'success');
      } else {
        await createSportsResultApi(payload);
        addToast('Result recorded & student achievements assigned.', 'success');
      }
      setIsModalOpen(false);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save result.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingResult) return;
    setSaving(true);
    try {
      await deleteSportsResultApi(deletingResult.resultId);
      addToast('Result removed.', 'success');
      setDeletingResult(null);
      await loadData();
      onChanged?.();
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete result.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const issueCertificateToModule = async (item: {
    studentId: number;
    studentName: string;
    admissionNumber: string;
    className?: string;
    sportName: string;
    eventName?: string;
    competitionLevel: string;
    position: string;
    medalType: string;
    achievementTitle?: string;
    achievementDate: string;
    certificateNumber?: string;
    academicYear: string;
  }) => {
    const isWinner = ['1st', '2nd', '3rd'].includes(item.position) || ['Gold', 'Silver', 'Bronze'].includes(item.medalType);
    const certTypeId = isWinner ? 'CT-SPORTS-WINNER' : 'CT-SPORTS-PARTICIPATION';
    const certTypeName = isWinner ? 'Sports Winner Certificate' : 'Sports Participation Certificate';
    const matchedStudent = contextStudents.find(
      (s) => String(s.admissionNo) === String(item.admissionNumber) || String(s.id) === String(item.studentId),
    );
    const lookupStu = lookups.students.find((s) => s.studentId === item.studentId);

    const existingTemplate = (certificateTemplates as CertificateTemplateConfig[]).find(
      (t) => t.certificateTypeId === certTypeId || t.certificateTypeName === certTypeName,
    );
    const fallbackTemplate: CertificateTemplateConfig = existingTemplate || {
      id: `TPL-${certTypeId}`,
      certificateType: 'Sports Certificate',
      certificateTypeId: certTypeId,
      certificateTypeName: certTypeName,
      title: certTypeName,
      subTitle: schoolProfile?.schoolName || 'School Sports & Athletics Department',
      headerStyle: 'Royal Gold Crest',
      themeColor: '#059669',
      showLogo: true,
      showSchoolHeader: true,
      showSeal: true,
      signatory1: 'Head of Physical Education',
      signatory2: 'Principal',
    };

    const certNumber = item.certificateNumber || `SPR-CERT-${Date.now().toString().slice(-6)}`;
    const todayStr = new Date().toISOString().split('T')[0];

    const record: GeneratedCertificateRecord = {
      id: `REC-SPR-${item.studentId}-${Date.now()}`,
      certificateNumber: certNumber,
      certificateTypeId: certTypeId,
      certificateTypeName: certTypeName,
      studentId: matchedStudent?.id || String(item.studentId),
      admissionNo: item.admissionNumber,
      studentName: item.studentName,
      className: item.className || lookupStu?.className || matchedStudent?.className || '',
      section: lookupStu?.sectionName || matchedStudent?.section || '',
      academicYear: item.academicYear,
      branch: matchedStudent?.branch || (branch && branch !== 'All Branches' ? branch : '') || '',
      issueDate: todayStr,
      status: 'Issued',
      generatedBy: 'Sports Management Module',
      remarks: item.achievementTitle || `${item.position} in ${item.sportName} (${item.eventName || ''})`,
      fieldDataSnapshot: {
        studentName: item.studentName,
        admissionNumber: item.admissionNumber,
        class: item.className || lookupStu?.className || '',
        section: lookupStu?.sectionName || '',
        academicYear: item.academicYear,
        sportName: item.sportName,
        eventName: item.eventName || 'School Sports Event',
        competitionLevel: item.competitionLevel,
        position: item.position,
        medalType: item.medalType,
        achievementDate: formatToDDMMYYYY(item.achievementDate),
        certificateNumber: certNumber,
        issueDate: todayStr,
      },
      templateSnapshot: fallbackTemplate,
    };

    try {
      await saveGeneratedCertificates([record]);
      addToast(`${certTypeName} (${certNumber}) issued & synced to Certificates module.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to generate certificate.', 'error');
    }
  };

  const medalBadge = (m: string) => {
    if (m === 'Gold') return 'bg-amber-100 text-amber-800 border-amber-300';
    if (m === 'Silver') return 'bg-slate-200 text-slate-800 border-slate-300';
    if (m === 'Bronze') return 'bg-orange-100 text-orange-800 border-orange-300';
    return 'bg-slate-50 text-slate-600 border-slate-200';
  };

  return (
    <div className="space-y-4">
      {/* Medal Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Gold Medals', val: medalStats.Gold, cls: 'bg-amber-50 border-amber-200 text-amber-800' },
          { label: 'Silver Medals', val: medalStats.Silver, cls: 'bg-slate-100 border-slate-300 text-slate-800' },
          { label: 'Bronze Medals', val: medalStats.Bronze, cls: 'bg-orange-50 border-orange-200 text-orange-800' },
          { label: 'Participations', val: medalStats.Participation, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
        ].map((card) => (
          <div key={card.label} className={`p-3.5 rounded-2xl border ${card.cls} flex items-center justify-between`}>
            <div>
              <div className="text-[11px] font-semibold uppercase opacity-80">{card.label}</div>
              <div className="text-xl font-bold mt-0.5">{card.val}</div>
            </div>
            <Medal className="w-6 h-6 opacity-70" />
          </div>
        ))}
      </div>

      {/* Filters & View Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              onClick={() => setSubTab('results')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${subTab === 'results' ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'}`}
            >
              Event Results
            </button>
            <button
              onClick={() => setSubTab('achievements')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${subTab === 'achievements' ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700' : 'text-slate-500'}`}
            >
              Student Achievements ({achievements.length})
            </button>
          </div>

          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search student, team, event..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <select
            value={ayFilter}
            onChange={(e) => { setAyFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            value={sportFilter}
            onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="">All Sports</option>
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
            ))}
          </select>
          <select
            value={medalFilter}
            onChange={(e) => { setMedalFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            <option value="All">All Medals</option>
            {MEDALS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {canManage && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm"
          >
            <Plus className="w-4 h-4" /> Record Result
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Results & Achievements..." />
      ) : subTab === 'results' ? (
        results.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center">
            <Award className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800 dark:text-white">No Results Recorded Yet</h3>
            <p className="text-xs text-slate-500 mt-1">Record individual or team standings to automatically credit student achievements.</p>
          </div>
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Event & Sport</th>
                    <th className="px-4 py-3">Winner / Participant</th>
                    <th className="px-4 py-3">Position / Medal</th>
                    <th className="px-4 py-3">Score / Round</th>
                    <th className="px-4 py-3">Certificate</th>
                    {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {results.map((r) => {
                    const locked = r.eventStatus === 'Completed' && !canEditCompleted;
                    return (
                      <tr key={r.resultId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-semibold">{r.resultCode}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{r.eventName}</div>
                          <div className="text-slate-500">{r.sportName} • {r.competitionLevel}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">
                            {r.participantType === 'Team' ? `${r.teamName} (Team)` : r.studentName}
                          </div>
                          {r.admissionNumber && <div className="text-[11px] text-slate-400">{r.admissionNumber}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${medalBadge(r.medalType)}`}>
                            {r.position} • {r.medalType}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div>{r.score || '—'}</div>
                          <div className="text-[11px] text-slate-400">{r.matchRound || ''}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            {r.certificateFileUrl && (
                              <a
                                href={resolveMediaUrl(r.certificateFileUrl)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 hover:underline font-medium"
                              >
                                View Upload
                              </a>
                            )}
                            {r.studentId && canManage && (
                              <button
                                onClick={() =>
                                  issueCertificateToModule({
                                    studentId: r.studentId!,
                                    studentName: r.studentName || '',
                                    admissionNumber: r.admissionNumber || '',
                                    sportName: r.sportName,
                                    eventName: r.eventName,
                                    competitionLevel: r.competitionLevel,
                                    position: r.position,
                                    medalType: r.medalType,
                                    achievementTitle: r.achievementTitle,
                                    achievementDate: r.achievementDate,
                                    certificateNumber: r.certificateNumber,
                                    academicYear: r.academicYear,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                              >
                                <FileCheck2 className="w-3.5 h-3.5" /> Issue Certificate
                              </button>
                            )}
                          </div>
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right">
                            {locked ? (
                              <span title="Event completed - Authorized Admins only" className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Lock className="w-3.5 h-3.5" /> Locked
                              </span>
                            ) : (
                              <>
                                <button onClick={() => openEdit(r)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg mr-1">
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => setDeletingResult(r)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={total}
              itemsPerPage={pageSize}
              onPageChange={setPage}
              label="results"
            />
          </>
        )
      ) : achievements.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
          No student achievements recorded yet.
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Achievement Title</th>
                <th className="px-4 py-3">Sport & Level</th>
                <th className="px-4 py-3">Medal</th>
                <th className="px-4 py-3">Date</th>
                {canManage && <th className="px-4 py-3 text-right">Certificate Module</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {achievements.map((a) => (
                <tr key={a.achievementId}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{a.studentName}</div>
                    <div className="text-[11px] text-slate-400">{a.admissionNumber}</div>
                  </td>
                  <td className="px-4 py-3">{a.className}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{a.achievementTitle}</div>
                    {a.teamName && <div className="text-[11px] text-slate-400">Team: {a.teamName}</div>}
                  </td>
                  <td className="px-4 py-3">{a.sportName} • {a.competitionLevel}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${medalBadge(a.medalType)}`}>
                      {a.position} ({a.medalType})
                    </span>
                  </td>
                  <td className="px-4 py-3">{formatToDDMMYYYY(a.achievementDate)}</td>
                  {canManage && (
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() =>
                          issueCertificateToModule({
                            studentId: a.studentId,
                            studentName: a.studentName,
                            admissionNumber: a.admissionNumber,
                            className: a.className,
                            sportName: a.sportName,
                            eventName: a.eventName,
                            competitionLevel: a.competitionLevel,
                            position: a.position,
                            medalType: a.medalType,
                            achievementTitle: a.achievementTitle,
                            achievementDate: a.achievementDate,
                            certificateNumber: a.certificateNumber,
                            academicYear: a.academicYear,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" /> Generate
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingResult ? `Edit Result — ${editingResult.resultCode}` : 'Record Sports Result & Achievement'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Academic Year *</label>
                  <select
                    value={form.academicYear}
                    onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {lookups.academicYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sports Event *</label>
                  <select
                    value={form.eventId}
                    onChange={(e) => {
                      const ev = events.find((x) => String(x.eventId) === e.target.value);
                      setForm((prev) => ({
                        ...prev,
                        eventId: e.target.value,
                        sportId: ev ? String(ev.sportId) : prev.sportId,
                        competitionLevel: ev ? ev.competitionLevel : prev.competitionLevel,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  >
                    <option value="">-- Select Event --</option>
                    {events.map((ev) => (
                      <option key={ev.eventId} value={ev.eventId}>
                        {ev.eventName} ({ev.sportName} - {ev.eventStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Sport *</label>
                  <select
                    value={form.sportId}
                    onChange={(e) => setForm({ ...form, sportId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    required
                  >
                    <option value="">-- Select Sport --</option>
                    {disciplines.map((d) => (
                      <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Competition Level</label>
                  <select
                    value={form.competitionLevel}
                    onChange={(e) => setForm({ ...form, competitionLevel: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Participant Type</label>
                  <select
                    value={form.participantType}
                    onChange={(e) => setForm({ ...form, participantType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="Individual">Individual Student</option>
                    <option value="Team">Team (Credits all squad members)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {form.participantType === 'Individual' ? 'Student *' : 'Team *'}
                  </label>
                  {form.participantType === 'Individual' ? (
                    <SearchableSelect
                      options={studentOptions}
                      value={form.studentId}
                      onChange={(val) => setForm({ ...form, studentId: val })}
                      placeholder="Select student..."
                    />
                  ) : (
                    <select
                      value={form.teamId}
                      onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="">-- Select Team --</option>
                      {teams.map((t) => (
                        <option key={t.teamId} value={t.teamId}>{t.teamName} ({t.sportName})</option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Position</label>
                  <select
                    value={form.position}
                    onChange={(e) => handlePositionChange(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {POSITIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Medal Type</label>
                  <select
                    value={form.medalType}
                    onChange={(e) => setForm({ ...form, medalType: e.target.value as any })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {MEDALS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Match / Round</label>
                  <input
                    type="text"
                    value={form.matchRound}
                    onChange={(e) => setForm({ ...form, matchRound: e.target.value })}
                    placeholder="e.g. Final"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Score / Timing / Distance</label>
                  <input
                    type="text"
                    value={form.score}
                    onChange={(e) => setForm({ ...form, score: e.target.value })}
                    placeholder="e.g. 11.42s / 3-1"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Achievement Title</label>
                  <input
                    type="text"
                    value={form.achievementTitle}
                    onChange={(e) => setForm({ ...form, achievementTitle: e.target.value })}
                    placeholder="e.g. Gold Medal - U-14 100m Sprint"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Achievement Date</label>
                  <DateInput
                    value={form.achievementDate}
                    onChange={(e) => setForm({ ...form, achievementDate: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Certificate Number</label>
                  <input
                    type="text"
                    value={form.certificateNumber}
                    onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                    placeholder="Auto or manual cert no"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Upload Certificate / Proof</label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    <span>{uploadingCert ? 'Uploading...' : form.certificateFileUrl ? 'Uploaded (Click to replace)' : 'Upload File'}</span>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={handleCertUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Achievement Description / Remarks</label>
                <textarea
                  rows={2}
                  value={form.achievementDescription}
                  onChange={(e) => setForm({ ...form, achievementDescription: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingResult ? 'Update Result' : 'Save Result'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      <ConfirmModal
        isOpen={!!deletingResult}
        title="Delete Result"
        message={`Delete result "${deletingResult?.resultCode}"? Linked achievement records will also be removed.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeletingResult(null)}
      />
    </div>
  );
};
