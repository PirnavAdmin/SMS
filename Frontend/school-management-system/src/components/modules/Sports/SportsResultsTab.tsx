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
  getLocalTodayIso,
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
import { Badge } from '../../common/Badge';
import { formatToDDMMYYYY } from '../../../utils/dateValidation';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { SPORTS_UI } from './sportsStyles';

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
    academicYear: '',
    eventId: '',
    sportId: '',
    competitionLevel: '',
    competitionCategory: '',
    participantType: '' as '' | 'Individual' | 'Team',
    studentId: '',
    teamId: '',
    matchRound: '',
    score: '',
    position: '' as '' | '1st' | '2nd' | '3rd' | 'Participation',
    medalType: '' as '' | 'Gold' | 'Silver' | 'Bronze' | 'None',
    achievementTitle: '',
    achievementDescription: '',
    achievementDate: '',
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
    setAyFilter(academicYear || '');
  }, [academicYear]);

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
    setEditingResult(null);
    setFormError(null);
    setForm({
      academicYear: '',
      eventId: '',
      sportId: '',
      competitionLevel: '',
      competitionCategory: '',
      participantType: '',
      studentId: '',
      teamId: '',
      matchRound: '',
      score: '',
      position: '',
      medalType: '',
      achievementTitle: '',
      achievementDescription: '',
      achievementDate: '',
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
      achievementDate: r.achievementDate ? String(r.achievementDate).split('T')[0] : getLocalTodayIso(),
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

  const selectedEvent = useMemo(
    () => events.find((ev) => String(ev.eventId) === form.eventId) || null,
    [events, form.eventId],
  );

  const effectiveParticipantType = useMemo<'Individual' | 'Team' | ''>(() => {
    if (selectedEvent) {
      return selectedEvent.participantType === 'Team' ? 'Team' : 'Individual';
    }
    return form.participantType;
  }, [selectedEvent, form.participantType]);

  const selectableEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (editingResult?.eventId === ev.eventId) return true;
        if (String(ev.eventId) === form.eventId) return true;
        if ((ev.eventStatus || '').trim() === 'Cancelled') return false;
        if (form.academicYear && ev.academicYear && ev.academicYear !== form.academicYear) return false;
        return true;
      }),
    [events, editingResult, form.eventId, form.academicYear],
  );

  const selectableTeams = useMemo(
    () =>
      teams.filter((t) => {
        if (editingResult?.teamId === t.teamId) return true;
        if (form.teamId && String(t.teamId) === form.teamId) return true;
        if (t.teamStatus === 'Archived') return false;
        if (form.sportId && t.sportId !== Number(form.sportId)) return false;
        return true;
      }),
    [teams, editingResult, form.teamId, form.sportId],
  );

  const handlePositionChange = (pos: typeof POSITIONS[number]) => {
    const autoMedal = pos === '1st' ? 'Gold' : pos === '2nd' ? 'Silver' : pos === '3rd' ? 'Bronze' : 'None';
    setForm((prev) => ({ ...prev, position: pos, medalType: autoMedal }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!form.academicYear) {
      setFormError('Please select Academic Year.');
      return;
    }
    if (!form.eventId) {
      setFormError('Please select Sports Event.');
      return;
    }
    if (!form.sportId) {
      setFormError('Please select a sport.');
      return;
    }
    if (!effectiveParticipantType) {
      setFormError('Please select a Sports Event to determine participant type.');
      return;
    }
    if (effectiveParticipantType === 'Individual' && !form.studentId) {
      setFormError('Please select the student.');
      return;
    }
    if (effectiveParticipantType === 'Team' && !form.teamId) {
      setFormError('Please select the team.');
      return;
    }
    if (!form.position || !form.medalType) {
      setFormError('Please select Position and Medal Type.');
      return;
    }
    if (!form.matchRound.trim()) {
      setFormError('Please enter Match / Round.');
      return;
    }
    if (!form.achievementTitle.trim()) {
      setFormError('Please enter Achievement Title.');
      return;
    }
    if (!form.achievementDate) {
      setFormError('Please select Achievement Date.');
      return;
    }
    if (!form.achievementDescription.trim()) {
      setFormError('Please enter Achievement Description / Remarks.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        academicYear: form.academicYear,
        eventId: Number(form.eventId),
        sportId: Number(form.sportId),
        competitionLevel: form.competitionLevel || 'Intra-School',
        competitionCategory: form.competitionCategory.trim() || null,
        participantType: effectiveParticipantType,
        studentId: effectiveParticipantType === 'Individual' ? Number(form.studentId) : null,
        teamId: effectiveParticipantType === 'Team' ? Number(form.teamId) : null,
        matchRound: form.matchRound.trim(),
        score: form.score.trim() || null,
        position: form.position,
        medalType: form.medalType,
        achievementTitle: form.achievementTitle.trim(),
        achievementDescription: form.achievementDescription.trim(),
        achievementDate: form.achievementDate,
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
    const todayStr = getLocalTodayIso();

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

  const medalVariant = (m: string): 'yellow' | 'neutral' | 'warning' => {
    if (m === 'Gold') return 'yellow';
    if (m === 'Bronze') return 'warning';
    return 'neutral';
  };

  return (
    <div className="space-y-4">
      {/* Medal Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Gold Medals', val: medalStats.Gold, cls: 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/70 text-amber-800 dark:text-amber-300' },
          { label: 'Silver Medals', val: medalStats.Silver, cls: 'bg-slate-100/80 dark:bg-slate-800/60 border-slate-300/80 dark:border-slate-700 text-slate-800 dark:text-slate-200' },
          { label: 'Bronze Medals', val: medalStats.Bronze, cls: 'bg-orange-50/80 dark:bg-orange-950/30 border-orange-200/80 dark:border-orange-800/70 text-orange-800 dark:text-orange-300' },
          { label: 'Participations', val: medalStats.Participation, cls: 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300' },
        ].map((card) => (
          <div key={card.label} className={`glass-card p-3.5 sm:p-4 rounded-2xl border shadow-xs ${card.cls} flex items-center justify-between`}>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-85">{card.label}</div>
              <div className="text-xl sm:text-2xl font-black mt-0.5 tabular-nums">{card.val}</div>
            </div>
            <Medal className="w-6 h-6 opacity-75 shrink-0" />
          </div>
        ))}
      </div>

      {/* Filters & View Switch */}
      <div className={`${SPORTS_UI.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className={SPORTS_UI.subTabBar}>
            <button
              onClick={() => setSubTab('results')}
              className={SPORTS_UI.subTabBtn(subTab === 'results')}
            >
              Event Results
            </button>
            <button
              onClick={() => setSubTab('achievements')}
              className={SPORTS_UI.subTabBtn(subTab === 'achievements')}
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
              className={SPORTS_UI.searchInput}
            />
          </div>
          <select
            value={ayFilter}
            onChange={(e) => { setAyFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="">All Academic Years</option>
            {lookups.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            value={sportFilter}
            onChange={(e) => { setSportFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
          >
            <option value="">All Sports</option>
            {disciplines.map((d) => (
              <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
            ))}
          </select>
          <select
            value={medalFilter}
            onChange={(e) => { setMedalFilter(e.target.value); setPage(1); }}
            className={SPORTS_UI.filterSelect}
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
            className={SPORTS_UI.btnPrimary}
          >
            <Plus className="w-4 h-4" /> Record Result
          </button>
        )}
      </div>

      {loading ? (
        <LoadingSpinner text="Loading Results & Achievements..." />
      ) : subTab === 'results' ? (
        results.length === 0 ? (
          <div className={SPORTS_UI.emptyState}>
            <div className={SPORTS_UI.emptyIconBox}>
              <Award className="w-6 h-6" />
            </div>
            <h3 className={SPORTS_UI.emptyTitle}>No Results Recorded Yet</h3>
            <p className={SPORTS_UI.emptyText}>Record individual or team standings to automatically credit student achievements.</p>
          </div>
        ) : (
          <>
            <div className={SPORTS_UI.tableWrapper}>
              <div className="overflow-x-auto">
                <table className={SPORTS_UI.table}>
                  <thead>
                    <tr className={SPORTS_UI.theadTr}>
                      <th className={SPORTS_UI.th}>Code</th>
                      <th className={SPORTS_UI.th}>Event & Sport</th>
                      <th className={SPORTS_UI.th}>Winner / Participant</th>
                      <th className={SPORTS_UI.th}>Position / Medal</th>
                      <th className={SPORTS_UI.th}>Score / Round</th>
                      <th className={SPORTS_UI.th}>Certificate</th>
                      {canManage && <th className={`${SPORTS_UI.th} text-right`}>Actions</th>}
                    </tr>
                  </thead>
                  <tbody className={SPORTS_UI.tbody}>
                    {results.map((r) => {
                      const locked = r.eventStatus === 'Completed' && !canEditCompleted;
                      return (
                        <tr key={r.resultId} className={SPORTS_UI.tr}>
                          <td className={`${SPORTS_UI.td} font-mono font-semibold text-slate-900 dark:text-white`}>{r.resultCode}</td>
                          <td className={SPORTS_UI.td}>
                            <div className="font-bold text-slate-900 dark:text-white">{r.eventName}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{r.sportName} • {r.competitionLevel}</div>
                          </td>
                          <td className={SPORTS_UI.td}>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {r.participantType === 'Team' ? `${r.teamName} (Team)` : r.studentName}
                            </div>
                            {r.admissionNumber && <div className="text-[11px] text-slate-400 font-mono">{r.admissionNumber}</div>}
                          </td>
                          <td className={SPORTS_UI.td}>
                            <Badge size="sm" variant={medalVariant(r.medalType)}>
                              {r.position} • {r.medalType}
                            </Badge>
                          </td>
                          <td className={SPORTS_UI.td}>
                            <div className="font-semibold text-slate-900 dark:text-white">{r.score || '—'}</div>
                            <div className="text-[11px] text-slate-400 font-medium">{r.matchRound || ''}</div>
                          </td>
                          <td className={SPORTS_UI.td}>
                            <div className="flex flex-col gap-1">
                              {r.certificateFileUrl && (
                                <a
                                  href={resolveMediaUrl(r.certificateFileUrl)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-sky-600 dark:text-sky-400 hover:underline font-semibold"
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
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" /> Issue Certificate
                                </button>
                              )}
                            </div>
                          </td>
                          {canManage && (
                            <td className={`${SPORTS_UI.td} text-right`}>
                              {locked ? (
                                <span title="Event completed - Authorized Admins only" className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-semibold">
                                  <Lock className="w-3.5 h-3.5" /> Locked
                                </span>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button onClick={() => openEdit(r)} className={SPORTS_UI.iconBtnEdit}>
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button onClick={() => setDeletingResult(r)} className={SPORTS_UI.iconBtnDelete}>
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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
        <div className={SPORTS_UI.emptyState}>
          <div className={SPORTS_UI.emptyIconBox}>
            <Award className="w-6 h-6" />
          </div>
          <h3 className={SPORTS_UI.emptyTitle}>No Student Achievements</h3>
          <p className={SPORTS_UI.emptyText}>No student achievements recorded yet.</p>
        </div>
      ) : (
        <div className={SPORTS_UI.tableWrapper}>
          <div className="overflow-x-auto">
            <table className={SPORTS_UI.table}>
              <thead>
                <tr className={SPORTS_UI.theadTr}>
                  <th className={SPORTS_UI.th}>Student</th>
                  <th className={SPORTS_UI.th}>Class</th>
                  <th className={SPORTS_UI.th}>Achievement Title</th>
                  <th className={SPORTS_UI.th}>Sport & Level</th>
                  <th className={SPORTS_UI.th}>Medal</th>
                  <th className={SPORTS_UI.th}>Date</th>
                  {canManage && <th className={`${SPORTS_UI.th} text-right`}>Certificate Module</th>}
                </tr>
              </thead>
              <tbody className={SPORTS_UI.tbody}>
                {achievements.map((a) => (
                  <tr key={a.achievementId} className={SPORTS_UI.tr}>
                    <td className={SPORTS_UI.td}>
                      <div className="font-bold text-slate-900 dark:text-white">{a.studentName}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{a.admissionNumber}</div>
                    </td>
                    <td className={SPORTS_UI.td}>{a.className}</td>
                    <td className={SPORTS_UI.td}>
                      <div className="font-bold text-slate-900 dark:text-white">{a.achievementTitle}</div>
                      {a.teamName && <div className="text-[11px] text-slate-400 font-medium">Team: {a.teamName}</div>}
                    </td>
                    <td className={SPORTS_UI.td}>{a.sportName} • {a.competitionLevel}</td>
                    <td className={SPORTS_UI.td}>
                      <Badge size="sm" variant={medalVariant(a.medalType)}>
                        {a.position} ({a.medalType})
                      </Badge>
                    </td>
                    <td className={SPORTS_UI.td}>{formatToDDMMYYYY(a.achievementDate)}</td>
                    {canManage && (
                      <td className={`${SPORTS_UI.td} text-right`}>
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 rounded-lg cursor-pointer transition-colors"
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
        </div>
      )}

      {/* Modal */}
      {isModalOpen && createPortal(
        <div className={SPORTS_UI.modalBackdrop}>
          <div className={`${SPORTS_UI.modalBox} max-w-3xl`}>
            <div className={SPORTS_UI.modalHeader}>
              <h3 className={SPORTS_UI.modalTitle}>
                {editingResult ? `Edit Result — ${editingResult.resultCode}` : 'Record Sports Result & Achievement'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className={SPORTS_UI.modalCloseBtn}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className={SPORTS_UI.formError}>
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={SPORTS_UI.label}>Academic Year <span className="text-rose-500">*</span></label>
                  <select
                    value={form.academicYear}
                    onChange={(e) => {
                      const nextAy = e.target.value;
                      setForm((prev) => {
                        const currentEv = prev.eventId ? events.find((x) => String(x.eventId) === prev.eventId) : undefined;
                        const keepEv = !currentEv || !nextAy || currentEv.academicYear === nextAy;
                        return {
                          ...prev,
                          academicYear: nextAy,
                          eventId: keepEv ? prev.eventId : '',
                          sportId: keepEv ? prev.sportId : '',
                          competitionLevel: keepEv ? prev.competitionLevel : '',
                          participantType: keepEv ? prev.participantType : '',
                          studentId: keepEv ? prev.studentId : '',
                          teamId: keepEv ? prev.teamId : '',
                        };
                      });
                    }}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Academic Year</option>
                    {lookups.academicYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Sports Event <span className="text-rose-500">*</span></label>
                  <select
                    value={form.eventId}
                    onChange={(e) => {
                      const ev = events.find((x) => String(x.eventId) === e.target.value);
                      const evType: '' | 'Individual' | 'Team' = ev
                        ? (ev.participantType === 'Team' ? 'Team' : 'Individual')
                        : '';
                      setForm((prev) => ({
                        ...prev,
                        eventId: e.target.value,
                        academicYear: ev ? (ev.academicYear || prev.academicYear) : prev.academicYear,
                        sportId: ev ? String(ev.sportId) : '',
                        competitionLevel: ev ? ev.competitionLevel : '',
                        participantType: evType,
                        studentId: '',
                        teamId: '',
                      }));
                    }}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Event</option>
                    {selectableEvents.map((ev) => (
                      <option key={ev.eventId} value={ev.eventId}>
                        {ev.eventName} ({ev.sportName} • {ev.participantType === 'Team' ? 'Team' : 'Individual'} • {ev.eventStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Sport <span className="text-rose-500">*</span></label>
                  <select
                    value={form.sportId}
                    onChange={(e) => setForm({ ...form, sportId: e.target.value })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Sport</option>
                    {disciplines.map((d) => (
                      <option key={d.sportId} value={d.sportId}>{d.sportName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Competition Level</label>
                  <select
                    value={form.competitionLevel}
                    onChange={(e) => setForm({ ...form, competitionLevel: e.target.value })}
                    className={SPORTS_UI.select}
                  >
                    <option value="">Select Competition Level</option>
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Participant Type <span className="text-rose-500">*</span></label>
                  <select
                    value={effectiveParticipantType}
                    disabled
                    className={`${SPORTS_UI.select} disabled:opacity-75 disabled:cursor-not-allowed`}
                    required
                  >
                    <option value="">Select Sports Event First</option>
                    <option value="Individual">Individual Student (Configured by Event)</option>
                    <option value="Team">Team (Configured by Event)</option>
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>
                    {effectiveParticipantType === 'Team' ? (
                      <>Team <span className="text-rose-500">*</span></>
                    ) : (
                      <>Student <span className="text-rose-500">*</span></>
                    )}
                  </label>
                  {effectiveParticipantType === 'Team' ? (
                    <select
                      value={form.teamId}
                      onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                      className={SPORTS_UI.select}
                      required
                    >
                      <option value="">Select Team</option>
                      {selectableTeams.map((t) => (
                        <option key={t.teamId} value={t.teamId}>{t.teamName} ({t.sportName})</option>
                      ))}
                    </select>
                  ) : (
                    <SearchableSelect
                      options={studentOptions}
                      value={form.studentId}
                      onChange={(val) => setForm({ ...form, studentId: val })}
                      placeholder={effectiveParticipantType ? 'Select student...' : 'Select sports event first...'}
                      disabled={!effectiveParticipantType}
                    />
                  )}
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Position <span className="text-rose-500">*</span></label>
                  <select
                    value={form.position}
                    onChange={(e) => handlePositionChange(e.target.value as any)}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Position</option>
                    {POSITIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Medal Type <span className="text-rose-500">*</span></label>
                  <select
                    value={form.medalType}
                    onChange={(e) => setForm({ ...form, medalType: e.target.value as any })}
                    className={SPORTS_UI.select}
                    required
                  >
                    <option value="">Select Medal Type</option>
                    {MEDALS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Match / Round <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    value={form.matchRound}
                    onChange={(e) => setForm({ ...form, matchRound: e.target.value })}
                    placeholder="e.g. Final"
                    className={SPORTS_UI.input}
                    required
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Score / Timing / Distance</label>
                  <input
                    type="text"
                    value={form.score}
                    onChange={(e) => setForm({ ...form, score: e.target.value })}
                    placeholder="e.g. 11.42s / 3-1"
                    className={SPORTS_UI.input}
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Achievement Title <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    value={form.achievementTitle}
                    onChange={(e) => setForm({ ...form, achievementTitle: e.target.value })}
                    placeholder="e.g. Gold Medal - U-14 100m Sprint"
                    className={SPORTS_UI.input}
                    required
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Achievement Date <span className="text-rose-500">*</span></label>
                  <DateInput
                    value={form.achievementDate}
                    onChange={(e) => setForm({ ...form, achievementDate: e.target.value })}
                    className={`${SPORTS_UI.input} font-mono`}
                    required
                  />
                </div>

                <div>
                  <label className={SPORTS_UI.label}>Certificate Number</label>
                  <input
                    type="text"
                    value={form.certificateNumber}
                    onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                    placeholder="Auto or manual cert no"
                    className={SPORTS_UI.input}
                  />
                </div>
                <div>
                  <label className={SPORTS_UI.label}>Upload Certificate / Proof</label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                    <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>{uploadingCert ? 'Uploading...' : form.certificateFileUrl ? 'Uploaded (Click to replace)' : 'Upload File'}</span>
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={handleCertUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label className={SPORTS_UI.label}>Achievement Description / Remarks <span className="text-rose-500">*</span></label>
                <textarea
                  rows={2}
                  value={form.achievementDescription}
                  onChange={(e) => setForm({ ...form, achievementDescription: e.target.value })}
                  className={SPORTS_UI.input}
                  required
                />
              </div>

              <div className={SPORTS_UI.modalFooter}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className={SPORTS_UI.btnSecondary}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={SPORTS_UI.btnPrimary}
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
