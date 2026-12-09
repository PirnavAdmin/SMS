import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CreditCard,
  Edit3,
  Eye,
  GraduationCap,
  Palette,
  PenTool,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useData } from '../../../context/DataContext';
import { useToast } from '../../../context/ToastContext';
import { uploadIdCardSignatureFileApi } from '../../../api/settings';
import { fetchStudentByIdApi } from '../../../api/students';
import { fetchStaffByIdApi } from '../../../api/staff';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import {
  GlobalIdCardConfig,
  loadGlobalIdCardConfig,
  saveGlobalIdCardConfig,
  syncGlobalIdCardConfigFromServer,
} from '../../../utils/idCardTemplates';
import {
  StaffIdCardRenderer,
  StudentIdCardRenderer,
  buildNormalizedStaffCardData,
  buildNormalizedStudentCardData,
} from '../../common/GlobalIdCards';

const STUDENT_COLOR_PRESETS = [
  { name: 'Emerald Ocean', primary: '#0f766e', secondary: '#0f2942', accent: '#14b8a6' },
  { name: 'Royal Sky', primary: '#0284c7', secondary: '#0c4a6e', accent: '#38bdf8' },
  { name: 'Indigo Pulse', primary: '#4338ca', secondary: '#1e1b4b', accent: '#6366f1' },
  { name: 'Crimson Slate', primary: '#be123c', secondary: '#1e293b', accent: '#f43f5e' },
];

const STAFF_COLOR_PRESETS = [
  { name: 'Corporate Navy', primary: '#07143b', secondary: '#0088e8', tint: '#eaf4fd' },
  { name: 'Teal Executive', primary: '#0f2942', secondary: '#0d9488', tint: '#ecfdf5' },
  { name: 'Slate Indigo', primary: '#1e1b4b', secondary: '#4f46e5', tint: '#eef2ff' },
  { name: 'Burgundy Gold', primary: '#3b0a18', secondary: '#d97706', tint: '#fffbeb' },
];

export const IdCardSettingsTab: React.FC = () => {
  const {
    schoolProfile,
    students = [],
    staff = [],
    admissions = [],
    studentTransports = [],
    fetchStudents,
    fetchStaff,
  } = useData() as any;
  const { addToast } = useToast();

  const [config, setConfig] = useState<GlobalIdCardConfig>(() => loadGlobalIdCardConfig());
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(loadGlobalIdCardConfig()));
  const [activeEntity, setActiveEntity] = useState<'student' | 'staff'>('student');
  const [previewSide, setPreviewSide] = useState<'both' | 'front' | 'back'>('both');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [liveStudentDetail, setLiveStudentDetail] = useState<any | null>(null);
  const [liveStaffDetail, setLiveStaffDetail] = useState<any | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingSig, setIsUploadingSig] = useState(false);
  const [isLoadingDb, setIsLoadingDb] = useState(true);

  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  const directoryFetchersRef = useRef({ fetchStudents, fetchStaff });
  directoryFetchersRef.current = { fetchStudents, fetchStaff };

  useEffect(() => {
    let mounted = true;
    setIsLoadingDb(true);
    const { fetchStudents: refreshStudents, fetchStaff: refreshStaff } = directoryFetchersRef.current;

    if (typeof refreshStudents === 'function') {
      Promise.resolve(refreshStudents(true)).catch(() => {});
    }
    if (typeof refreshStaff === 'function') {
      Promise.resolve(refreshStaff()).catch(() => {});
    }

    syncGlobalIdCardConfigFromServer()
      .then((synced) => {
        if (!mounted) return;
        const snapshot = JSON.stringify(synced);
        setSavedSnapshot(snapshot);
        if (!isEditingRef.current) {
          setConfig(synced);
        }
      })
      .catch(() => {
        // Initial DB config not set yet; keep structural defaults
      })
      .finally(() => {
        if (mounted) setIsLoadingDb(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedStudentId) {
      setLiveStudentDetail(null);
      return;
    }
    let mounted = true;
    fetchStudentByIdApi(selectedStudentId)
      .then((res: any) => {
        if (!mounted) return;
        const raw = res?.data ?? res;
        if (raw && typeof raw === 'object') setLiveStudentDetail(raw);
      })
      .catch(() => {
        if (mounted) setLiveStudentDetail(null);
      });
    return () => {
      mounted = false;
    };
  }, [selectedStudentId]);

  useEffect(() => {
    if (!selectedStaffId) {
      setLiveStaffDetail(null);
      return;
    }
    let mounted = true;
    fetchStaffByIdApi(selectedStaffId)
      .then((res: any) => {
        if (!mounted) return;
        const raw = res?.data ?? res;
        if (raw && typeof raw === 'object') setLiveStaffDetail(raw);
      })
      .catch(() => {
        if (mounted) setLiveStaffDetail(null);
      });
    return () => {
      mounted = false;
    };
  }, [selectedStaffId]);

  const isDirty = useMemo(() => JSON.stringify(config) !== savedSnapshot, [config, savedSnapshot]);

  const realStudents = useMemo(() => (Array.isArray(students) ? students.filter(Boolean) : []), [students]);
  const realStaff = useMemo(() => (Array.isArray(staff) ? staff.filter(Boolean) : []), [staff]);

  const resolveEnrolledStudentId = useMemo(() => {
    const admList = Array.isArray(admissions) ? admissions : [];
    return (st: any): string => {
      if (!st) return '';
      const stAdm = String(st.admissionNo || st.admissionNumber || '').trim();
      const stReg = String(st.registrationNo || st.registrationNumber || '').trim();
      const stFullName = `${st.firstName || ''} ${st.lastName || ''}`.trim().toLowerCase() || String(st.studentName || st.name || '').trim().toLowerCase();
      const matchingAdm = admList.find((a: any) =>
        (a?.admissionNo && stAdm && String(a.admissionNo).trim() === stAdm) ||
        (a?.registrationNo && (stReg ? String(a.registrationNo).trim() === stReg : stAdm && String(a.registrationNo).trim() === stAdm)) ||
        (a?.applicationNo && stAdm && String(a.applicationNo).trim() === stAdm) ||
        (st.id && a?.id && String(a.id) === String(st.id)) ||
        (stFullName && a?.applicantName && String(a.applicantName).trim().toLowerCase() === stFullName)
      );

      const postEnrollCandidates = [
        st.rollNo,
        st.rollNumber,
        st.studentId,
        matchingAdm?.studentId,
        matchingAdm?.rollNo,
        matchingAdm?.registrationNo,
        st.registrationNo,
        st.registrationNumber,
      ]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean);

      const stuPrefixed = postEnrollCandidates.find((v) => v.toUpperCase().startsWith('STU-'));
      if (stuPrefixed) return stuPrefixed;

      const customFormatted = postEnrollCandidates.find(
        (v) => isNaN(Number(v)) && !/^(ADM|REG|APP)-/i.test(v)
      );
      if (customFormatted) return customFormatted;

      const fallbackFormatted = [
        ...postEnrollCandidates,
        st.admissionNo,
        st.admissionNumber,
      ]
        .map((v) => String(v ?? '').trim())
        .find((v) => Boolean(v) && isNaN(Number(v)));
      if (fallbackFormatted) return fallbackFormatted;

      return (
        postEnrollCandidates[0] ||
        stAdm ||
        String(st.id ?? '').trim()
      );
    };
  }, [admissions]);

  const selectedStudentRecord = useMemo(() => {
    if (!selectedStudentId || realStudents.length === 0) return null;
    return realStudents.find((s: any) => String(s.id) === String(selectedStudentId)) || null;
  }, [realStudents, selectedStudentId]);

  const selectedStaffRecord = useMemo(() => {
    if (!selectedStaffId || realStaff.length === 0) return null;
    return realStaff.find((s: any) => String(s.id) === String(selectedStaffId)) || null;
  }, [realStaff, selectedStaffId]);

  const previewStudent = useMemo(() => {
    if (!selectedStudentRecord) return null;
    const rawDetail = liveStudentDetail && String(liveStudentDetail.id ?? liveStudentDetail.studentId ?? '') === String(selectedStudentRecord.id)
      ? liveStudentDetail
      : null;
    const mergedStudent = rawDetail
      ? {
          ...selectedStudentRecord,
          ...rawDetail,
          firstName: rawDetail.firstName || selectedStudentRecord.firstName,
          lastName: rawDetail.lastName || selectedStudentRecord.lastName,
          name: rawDetail.studentName || rawDetail.name || selectedStudentRecord.name,
          admissionNo: rawDetail.admissionNumber || rawDetail.admissionNo || selectedStudentRecord.admissionNo,
          rollNo: rawDetail.rollNumber || rawDetail.rollNo || selectedStudentRecord.rollNo,
          studentId:
            (typeof rawDetail.rollNumber === 'string' && rawDetail.rollNumber.trim() && isNaN(Number(rawDetail.rollNumber.trim()))
              ? rawDetail.rollNumber.trim()
              : '') ||
            (typeof selectedStudentRecord.studentId === 'string' && selectedStudentRecord.studentId.trim() && isNaN(Number(selectedStudentRecord.studentId.trim()))
              ? selectedStudentRecord.studentId.trim()
              : '') ||
            rawDetail.rollNumber ||
            selectedStudentRecord.rollNo ||
            rawDetail.studentId ||
            selectedStudentRecord.studentId,
          className: rawDetail.className || rawDetail.class || selectedStudentRecord.className,
          section: (rawDetail.sectionName || rawDetail.section || selectedStudentRecord.section || '').replace(/^Section\s*/i, '').trim(),
          dob: (rawDetail.dateOfBirth ? String(rawDetail.dateOfBirth).split('T')[0] : rawDetail.dob) || selectedStudentRecord.dob,
          fatherPhone: rawDetail.fatherMobile || rawDetail.fatherPhone || rawDetail.parentPhone || selectedStudentRecord.fatherPhone,
          motherPhone: rawDetail.motherMobile || rawDetail.motherPhone || selectedStudentRecord.motherPhone,
          phone: rawDetail.mobileNumber || rawDetail.phone || selectedStudentRecord.phone,
          emergencyContact: rawDetail.emergencyContact || rawDetail.fatherMobile || rawDetail.parentPhone || selectedStudentRecord.emergencyContact,
          address: rawDetail.address || rawDetail.presentAddress || rawDetail.permanentAddress || selectedStudentRecord.address,
          avatar: rawDetail.avatar || rawDetail.profilePhoto || rawDetail.photoUrl || selectedStudentRecord.avatar,
          branch: rawDetail.branchName || rawDetail.branch || selectedStudentRecord.branch,
          academicYear: rawDetail.academicYearName || rawDetail.academicYear || selectedStudentRecord.academicYear,
        }
      : selectedStudentRecord;
    const adm = (Array.isArray(admissions) ? admissions : []).find(
      (a: any) => a.admissionNo && a.admissionNo === mergedStudent.admissionNo
    );
    const transport = (Array.isArray(studentTransports) ? studentTransports : []).find(
      (t: any) =>
        String(t.studentId) === String(mergedStudent.id) ||
        (mergedStudent.admissionNo && t.admissionNo === mergedStudent.admissionNo)
    );
    return buildNormalizedStudentCardData({
      student: mergedStudent,
      matchingAdmission: adm,
      transportAllocation: transport,
      schoolProfile,
    });
  }, [selectedStudentRecord, liveStudentDetail, admissions, studentTransports, schoolProfile]);

  const previewStaff = useMemo(() => {
    if (!selectedStaffRecord) return null;
    const rawDetail = liveStaffDetail && String(liveStaffDetail.id ?? liveStaffDetail.staffId ?? '') === String(selectedStaffRecord.id)
      ? liveStaffDetail
      : null;
    const mergedStaff = rawDetail ? { ...selectedStaffRecord, ...rawDetail } : selectedStaffRecord;
    return buildNormalizedStaffCardData({
      staff: mergedStaff,
      schoolProfile,
    });
  }, [selectedStaffRecord, liveStaffDetail, schoolProfile]);

  const updateStudentCfg = (patch: Partial<GlobalIdCardConfig['student']>) => {
    setConfig((prev) => ({
      ...prev,
      student: { ...prev.student, ...patch },
    }));
  };

  const updateStaffCfg = (patch: Partial<GlobalIdCardConfig['staff']>) => {
    setConfig((prev) => ({
      ...prev,
      staff: { ...prev.staff, ...patch },
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const saved = await saveGlobalIdCardConfig(config);
      setConfig(saved);
      setSavedSnapshot(JSON.stringify(saved));
      setIsEditing(false);
      addToast(
        'success',
        'ID Card Templates Saved',
        'Global Student & Staff ID Card designs have been saved to database.'
      );
    } catch (err: any) {
      addToast('error', 'Save Failed', err?.message || 'Unable to save ID card templates to database.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelEdit = () => {
    try {
      setConfig(JSON.parse(savedSnapshot));
    } catch {
      setConfig(loadGlobalIdCardConfig());
    }
    setIsEditing(false);
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingSig(true);
    try {
      const res: any = await uploadIdCardSignatureFileApi(file, activeEntity);
      const uploadedUrl = res?.signatureUrl || res?.data?.signatureUrl || '';
      if (!uploadedUrl) {
        throw new Error('Server did not return uploaded signature URL.');
      }

      const nextConfig: GlobalIdCardConfig =
        activeEntity === 'student'
          ? {
              ...config,
              student: { ...config.student, signatureImageUrl: uploadedUrl, showSignature: true },
            }
          : {
              ...config,
              staff: { ...config.staff, signatureImageUrl: uploadedUrl, showSignature: true },
            };

      const saved = await saveGlobalIdCardConfig(nextConfig);
      setConfig(saved);
      setSavedSnapshot(JSON.stringify(saved));
      addToast('success', 'Signature Uploaded & Synced', 'Signature image saved to database and applied to ID cards.');
    } catch (err: any) {
      addToast('error', 'Signature Upload Failed', err?.message || 'Unable to upload signature image.');
    } finally {
      setIsUploadingSig(false);
    }
  };

  const handleRemoveSignature = async () => {
    const nextConfig: GlobalIdCardConfig =
      activeEntity === 'student'
        ? { ...config, student: { ...config.student, signatureImageUrl: '' } }
        : { ...config, staff: { ...config.staff, signatureImageUrl: '' } };

    setIsSaving(true);
    try {
      const saved = await saveGlobalIdCardConfig(nextConfig);
      setConfig(saved);
      setSavedSnapshot(JSON.stringify(saved));
      addToast('info', 'Signature Removed', 'Uploaded signature image removed from database.');
    } catch (err: any) {
      addToast('error', 'Update Failed', err?.message || 'Unable to remove signature image.');
    } finally {
      setIsSaving(false);
    }
  };

  const activeSignatureUrl =
    activeEntity === 'student' ? config.student.signatureImageUrl : config.staff.signatureImageUrl;

  return (
    <div className="space-y-3.5 animate-in fade-in">
      {/* Top Action Header */}
      <div className="px-3.5 py-2.5 sm:px-4 sm:py-2.5 rounded-2xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-800/60 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-100/90 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center border border-amber-200/90 dark:border-amber-700/60 shrink-0">
            <CreditCard className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base leading-tight">
              ID Card Configuration
            </h3>
            <p className="text-[11px] font-semibold text-amber-800/90 dark:text-amber-300/90 leading-tight mt-0.5">
              {!isEditing
                ? 'Click Edit Design to customize Student & Staff ID card templates.'
                : 'Editing unlocked — customize template settings and click Save to Database.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!isEditing ? (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Design
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCancelEdit}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-white/80 dark:bg-slate-800 hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || isLoadingDb}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                  isDirty
                    ? 'bg-amber-600 hover:bg-amber-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                } disabled:opacity-60`}
              >
                {isSaving ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Role Switcher */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setActiveEntity('student')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeEntity === 'student'
              ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          Student ID Card Template
        </button>

        <button
          type="button"
          onClick={() => setActiveEntity('staff')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeEntity === 'staff'
              ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          Staff ID Card Template
        </button>
      </div>

      {/* Designer Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Controls */}
        <div className="xl:col-span-5 space-y-4">
          <fieldset
            disabled={!isEditing}
            className={`space-y-4 min-w-0 border-0 p-0 m-0 transition-opacity ${
              !isEditing ? 'opacity-65 pointer-events-none select-none' : ''
            }`}
          >
          {activeEntity === 'student' ? (
            <>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Layout Style
                  </h4>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateStudentCfg({
                        templateId: 'landscape-wave',
                        primaryColor: '#0f766e',
                        secondaryColor: '#0f2942',
                        accentColor: '#14b8a6',
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      config.student.templateId === 'landscape-wave'
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Modern Landscape Wave
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Horizontal wave header, circular photo & clean back
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateStudentCfg({
                        templateId: 'classic-portrait',
                        primaryColor: '#0369a1',
                        secondaryColor: '#075985',
                        accentColor: '#38bdf8',
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      config.student.templateId === 'classic-portrait'
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Classic Portrait Card
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Vertical 2-sided layout with school header & signature
                    </p>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-sky-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Theme Colors
                  </h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STUDENT_COLOR_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() =>
                        updateStudentCfg({
                          primaryColor: p.primary,
                          secondaryColor: p.secondary,
                          accentColor: p.accent,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-bold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span
                        className="w-3 h-3 rounded-full inline-block"
                        style={{ background: `linear-gradient(135deg, ${p.accent}, ${p.secondary})` }}
                      />
                      {p.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="block">Primary</span>
                    <input
                      type="color"
                      value={config.student.primaryColor}
                      onChange={(e) => updateStudentCfg({ primaryColor: e.target.value })}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-700"
                    />
                  </label>
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="block">Secondary</span>
                    <input
                      type="color"
                      value={config.student.secondaryColor}
                      onChange={(e) => updateStudentCfg({ secondaryColor: e.target.value })}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-700"
                    />
                  </label>
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="block">Highlight</span>
                    <input
                      type="color"
                      value={config.student.accentColor}
                      onChange={(e) => updateStudentCfg({ accentColor: e.target.value })}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-700"
                    />
                  </label>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Layout Style
                  </h4>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateStaffCfg({
                        templateId: 'corporate-wave',
                        primaryColor: '#07143b',
                        secondaryColor: '#0088e8',
                        tableTintColor: '#eaf4fd',
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      config.staff.templateId === 'corporate-wave'
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Corporate Geometric Wave
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Executive chevron wave, role pill, table & QR code
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateStaffCfg({
                        templateId: 'classic-portrait',
                        primaryColor: '#0f172a',
                        secondaryColor: '#0284c7',
                        tableTintColor: '#f8fafc',
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      config.staff.templateId === 'classic-portrait'
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Classic Portrait Card
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Institutional portrait style matching Classic cards
                    </p>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-sky-600" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Theme Colors
                  </h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  {STAFF_COLOR_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() =>
                        updateStaffCfg({
                          primaryColor: p.primary,
                          secondaryColor: p.secondary,
                          tableTintColor: p.tint,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-bold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span
                        className="w-3 h-3 rounded-full inline-block"
                        style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}
                      />
                      {p.name}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="block">Header Dark</span>
                    <input
                      type="color"
                      value={config.staff.primaryColor}
                      onChange={(e) => updateStaffCfg({ primaryColor: e.target.value })}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-700"
                    />
                  </label>
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="block">Accent Wave</span>
                    <input
                      type="color"
                      value={config.staff.secondaryColor}
                      onChange={(e) => updateStaffCfg({ secondaryColor: e.target.value })}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-700"
                    />
                  </label>
                  <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 space-y-1">
                    <span className="block">Table Tint</span>
                    <input
                      type="color"
                      value={config.staff.tableTintColor}
                      onChange={(e) => updateStaffCfg({ tableTintColor: e.target.value })}
                      className="w-full h-8 rounded-lg cursor-pointer border border-slate-200 dark:border-slate-700"
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {/* Shared Principal / Authorized Signature Uploader */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PenTool className="w-4 h-4 text-sky-600" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Principal / Authorized Signature Upload
                </h4>
              </div>
              {activeSignatureUrl && isEditing && (
                <button
                  type="button"
                  onClick={handleRemoveSignature}
                  className="text-[10px] font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Remove
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700">
              <div className="w-28 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                {activeSignatureUrl ? (
                  <img
                    src={resolveMediaUrl(activeSignatureUrl)}
                    alt="Uploaded Signature"
                    className="max-h-10 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[9.5px] text-slate-400 font-semibold text-center leading-tight">
                    No signature image uploaded
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-colors ${
                    !isEditing || isUploadingSig ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingSig ? 'Uploading...' : activeSignatureUrl ? 'Replace Signature' : 'Upload Signature'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleSignatureUpload}
                    disabled={!isEditing || isUploadingSig}
                    className="hidden"
                  />
                </label>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                  PNG with transparent background works best. Saved directly to database.
                </p>
              </div>
            </div>
          </div>

          {/* Card Copy & Field Toggles */}
          {activeEntity === 'student' ? (
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-600" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Card Text & Dynamic Fields
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Card Header Title</label>
                  <input
                    type="text"
                    value={config.student.cardTitle}
                    onChange={(e) => updateStudentCfg({ cardTitle: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Session / Valid Till (blank = auto)
                  </label>
                  <input
                    type="text"
                    placeholder={schoolProfile?.academicYear || 'Auto Session'}
                    value={config.student.validTill}
                    onChange={(e) => updateStudentCfg({ validTill: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Signature Label</label>
                  <input
                    type="text"
                    value={config.student.signatoryLabel}
                    onChange={(e) => updateStudentCfg({ signatoryLabel: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Optional Back Note (leave blank for clean backside)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Optional short note..."
                    value={config.student.instructions}
                    onChange={(e) => updateStudentCfg({ instructions: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                {(
                  [
                    ['showPhoto', 'Student Photo'],
                    ['showBarcode', 'Barcode'],
                    ['showQrCode', 'QR Verification'],
                    ['showAcademicYear', 'Academic Session'],
                    ['showClassSection', 'Class & Section'],
                    ['showRollNo', 'Roll Number'],
                    ['showDob', 'Date of Birth'],
                    ['showBloodGroup', 'Blood Group'],
                    ['showAddress', 'Address (Back)'],
                    ['showEmergencyContact', 'Emergency Contact (Back)'],
                    ['showSignature', 'Principal Signature'],
                    ['showPrincipalName', 'Principal Name Text'],
                    ['showFatherDetails', "Father's Details (Back)"],
                    ['showMotherDetails', "Mother's Details (Back)"],
                    ['showTransportOrHostel', 'Transport / Hostel (Back)'],
                    ['showWavePattern', 'Subtle Wave Pattern'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(config.student[key])}
                      onChange={(e) => updateStudentCfg({ [key]: e.target.checked })}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span className="font-medium">{label}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-600" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Card Text & Dynamic Fields
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Card Header Title</label>
                  <input
                    type="text"
                    value={config.staff.cardTitle}
                    onChange={(e) => updateStaffCfg({ cardTitle: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Valid Till (blank = auto session)
                  </label>
                  <input
                    type="text"
                    placeholder={schoolProfile?.academicYear || 'Auto Session'}
                    value={config.staff.validTill}
                    onChange={(e) => updateStaffCfg({ validTill: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Address Header Label</label>
                  <input
                    type="text"
                    value={config.staff.addressHeaderLabel}
                    onChange={(e) => updateStaffCfg({ addressHeaderLabel: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Signature Label</label>
                  <input
                    type="text"
                    value={config.staff.signatoryLabel}
                    onChange={(e) => updateStaffCfg({ signatoryLabel: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    Terms &amp; Conditions (supports <code className="text-sky-600">{'{{schoolName}}'}</code>)
                  </label>
                  <textarea
                    rows={2}
                    value={config.staff.noteTemplate}
                    onChange={(e) => updateStaffCfg({ noteTemplate: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                {(
                  [
                    ['showPhoto', 'Staff Photo'],
                    ['showDesignation', 'Designation Badge'],
                    ['showDepartment', 'Department'],
                    ['showEmployeeId', 'Employee ID'],
                    ['showJoiningDate', 'Date of Joining'],
                    ['showPhone', 'Contact Phone'],
                    ['showEmail', 'Email Address'],
                    ['showQrCode', 'QR Verification'],
                    ['showBarcode', 'Barcode'],
                    ['showSignature', 'Signature Block'],
                    ['showPrincipalName', 'Principal Name Text'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(config.staff[key])}
                      onChange={(e) => updateStaffCfg({ [key]: e.target.checked })}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span className="font-medium">{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          </fieldset>
        </div>

        {/* Right Live Preview Canvas (100% Real DB Records) */}
        <div className="xl:col-span-7 p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-sky-600" />
              {activeEntity === 'student' ? 'Student ID Card Preview' : 'Staff ID Card Preview'}
            </h4>

            <div className="flex items-center gap-2 flex-wrap">
              {activeEntity === 'student' && (
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 w-auto min-w-[210px] max-w-full sm:max-w-[320px]"
                >
                  <option value="">Select Student</option>
                  {realStudents.map((st: any) => {
                    const labelName =
                      `${st.firstName || ''} ${st.lastName || ''}`.trim() ||
                      st.studentName ||
                      st.fullName ||
                      st.name ||
                      'Student';
                    const labelCode = resolveEnrolledStudentId(st);
                    return (
                      <option key={st.id} value={String(st.id)}>
                        {labelName} ({labelCode})
                      </option>
                    );
                  })}
                </select>
              )}

              {activeEntity === 'staff' && (
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 w-auto min-w-[210px] max-w-full sm:max-w-[320px]"
                >
                  <option value="">Select Staff</option>
                  {realStaff.map((sf: any) => {
                    const labelName =
                      sf.name ||
                      `${sf.firstName || ''} ${sf.lastName || ''}`.trim() ||
                      sf.fullName ||
                      'Staff';
                    const labelCode = sf.empId || sf.employeeId || sf.id;
                    return (
                      <option key={sf.id} value={String(sf.id)}>
                        {labelName} ({labelCode})
                      </option>
                    );
                  })}
                </select>
              )}

              <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-[11px] font-bold border border-slate-200 dark:border-slate-700">
                {(['both', 'front', 'back'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPreviewSide(mode)}
                    className={`px-3 py-1 rounded-lg capitalize transition-all cursor-pointer ${
                      previewSide === mode
                        ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {mode === 'both' ? 'Both Sides' : `${mode} Only`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-6 rounded-2xl bg-slate-100/80 dark:bg-slate-950/60 border border-dashed border-slate-300 dark:border-slate-700 flex flex-wrap items-start justify-center gap-6">
            {activeEntity === 'student' ? (
              previewStudent ? (
                <>
                  {(previewSide === 'both' || previewSide === 'front') && (
                    <StudentIdCardRenderer
                      student={previewStudent}
                      school={schoolProfile}
                      config={config.student}
                      side="front"
                    />
                  )}
                  {(previewSide === 'both' || previewSide === 'back') && (
                    <StudentIdCardRenderer
                      student={previewStudent}
                      school={schoolProfile}
                      config={config.student}
                      side="back"
                    />
                  )}
                </>
              ) : (
                <p className="text-xs font-semibold text-slate-500 py-10 text-center">
                  {realStudents.length === 0
                    ? 'No student records found in the database yet. Add a student in Student Directory to preview live ID cards.'
                    : 'Please select a student from the dropdown above to preview their Student ID card.'}
                </p>
              )
            ) : previewStaff ? (
              <>
                {(previewSide === 'both' || previewSide === 'front') && (
                  <StaffIdCardRenderer
                    staff={previewStaff}
                    school={schoolProfile}
                    config={config.staff}
                    side="front"
                  />
                )}
                {(previewSide === 'both' || previewSide === 'back') && (
                  <StaffIdCardRenderer
                    staff={previewStaff}
                    school={schoolProfile}
                    config={config.staff}
                    side="back"
                  />
                )}
              </>
            ) : (
              <p className="text-xs font-semibold text-slate-500 py-10 text-center">
                {realStaff.length === 0
                  ? 'No staff records found in the database yet. Add a staff member in Staff Directory to preview live ID cards.'
                  : 'Please select a staff member from the dropdown above to preview their Staff ID card.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
