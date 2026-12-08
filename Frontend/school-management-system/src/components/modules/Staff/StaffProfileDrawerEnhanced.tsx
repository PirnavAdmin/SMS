import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  UserRound,
  Briefcase,
  CalendarCheck2,
  WalletCards,
  FileText,
  CalendarDays,
  Award,
  LayoutGrid,
  Eye,
  Download,
  ShieldCheck,
  Sparkles,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  Clock,
  AlertCircle,
  Calendar,
  Printer,
  CreditCard
} from 'lucide-react';
import { Staff, StaffDocument, StaffEducationRecord, StaffExperienceRecord } from '../../../types';
import { StaffLetterType, GeneratedStaffLetterRecord, StaffLetterRequest } from '../../../types/staffLetter';
import { fetchStaffLetterRequestsApi } from '../../../api/staffLetters';
import { useData } from '../../../context/DataContext';
import { Badge } from '../../common/Badge';
import { formatCurrency } from '../../../utils/currency';
import { fetchStaffByIdApi } from '../../../api/staff';
import { StaffLetterModal } from './Letters/StaffLetterModal';
import { PayslipModal } from './PayslipModal';
import { normalizeStaffType } from './staffFlowOptions';
import { getLettersForStaff } from '../../../utils/staffLetterTemplates';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { StaffIdCardRenderer, buildNormalizedStaffCardData } from '../../common/GlobalIdCards';
import {
  GLOBAL_ID_CARD_UPDATED_EVENT,
  GlobalIdCardConfig,
  loadGlobalIdCardConfig,
  syncGlobalIdCardConfigFromServer,
} from '../../../utils/idCardTemplates';

type DrawerTab =
  | 'overview'
  | 'employment'
  | 'personal'
  | 'education'
  | 'experience'
  | 'bank'
  | 'documents'
  | 'payroll'
  | 'attendance'
  | 'leave'
  | 'idcard'
;

interface StaffProfileDrawerProps {
  staff: Staff | null;
  isOpen: boolean;
  onClose: () => void;
}

const tabs: { id: DrawerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'employment', label: 'Employment', icon: Briefcase },
  { id: 'personal', label: 'Personal', icon: UserRound },
  { id: 'education', label: 'Education', icon: Award },
  { id: 'experience', label: 'Experience', icon: Briefcase },
  { id: 'bank', label: 'Bank', icon: WalletCards },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'payroll', label: 'Payroll', icon: WalletCards },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck2 },
  { id: 'leave', label: 'Leave', icon: CalendarDays },
  { id: 'idcard', label: 'Staff ID Card', icon: CreditCard },
];

function getCategoryLabel(category?: string | null) {
  return normalizeStaffType(category || undefined);
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizeStaffRecord(raw: any): Staff {
  if (!raw) return raw;

  const rawDocs = raw.documents || [];
  const normalizedDocs = rawDocs.map((d: any) => {
    const title = d.title || d.documentTitle || d.documentType || d.name || 'Document';
    const type = d.type || d.documentType || d.docType || 'Certificate';
    const uploadedDate = d.uploadedDate || d.uploadedAt || d.uploadDate || '';
    const verificationStatus = d.verificationStatus || (d.isVerified ? 'Verified' : (d.status || 'Pending Verification'));
    const rawUrl = d.fileUrl || d.url || d.filePath || d.documentPath || d.path || d.file || (d as any).file_url || '';
    const fileUrl = rawUrl ? resolveMediaUrl(rawUrl) : '';
    return {
      ...d,
      id: d.id || String(Math.random()),
      title,
      documentTitle: title,
      type,
      documentType: type,
      uploadedDate: typeof uploadedDate === 'string' ? uploadedDate.split('T')[0] : '',
      uploadedAt: uploadedDate,
      verificationStatus,
      status: verificationStatus,
      fileUrl,
    };
  });

  const rawQuals = raw.qualifications || [];
  const normalizedQuals = rawQuals.map((q: any) => {
    const highestQualification = q.highestQualification || q.qualificationDegree || q.qualification || q.degree || '';
    const university = q.university || q.boardUniversity || q.institutionCollege || '';
    const year = (q.year || q.passingYear || '').toString();
    const percentage = (q.percentage || q.percentageCgpa || '').toString();
    const specialization = q.specialization || q.specializationSubject || '';
    return {
      ...q,
      id: q.id || String(Math.random()),
      highestQualification,
      qualificationDegree: highestQualification,
      university,
      boardUniversity: university,
      institutionCollege: q.institutionCollege || university,
      year,
      passingYear: year,
      percentage,
      percentageCgpa: percentage,
      specialization,
      specializationSubject: specialization,
      bed: q.bed || undefined,
      med: q.med || undefined,
      phd: q.phd || undefined,
    };
  });

  const rawExp = raw.experienceRecords || [];
  const normalizedExp = rawExp.map((e: any) => {
    const org = e.organization || e.previousOrganization || e.previousSchool || e.school || '';
    const desig = e.designation || e.designationHeld || e.role || '';
    const from = e.joiningDate || e.fromDate || '';
    const to = e.relievingDate || e.toDate || '';
    const exp = e.totalExperience || (e.yearsOfExperience ? `${e.yearsOfExperience} years` : '');
    return {
      ...e,
      id: e.id || String(Math.random()),
      organization: org,
      previousOrganization: org,
      previousSchool: org,
      designation: desig,
      designationHeld: desig,
      joiningDate: from,
      fromDate: from,
      relievingDate: to,
      toDate: to,
      totalExperience: exp,
      certificateFileName: e.certificateFileName || '',
      certificateFileUrl: e.certificateFileUrl || '',
    };
  });

  const photoDoc = normalizedDocs.find((d: any) => /photo|profile/i.test(`${d.title || ''} ${d.type || ''}`));
  const avatar = raw.avatar || raw.profilePhoto || photoDoc?.fileUrl || (raw as any).photo?.fileUrl || '';
  const totalExp = normalizedExp.reduce((total: number, rec: any) => {
    const parsed = parseFloat(String(rec.totalExperience || '').replace(/[^\d.]/g, '')) || Number(rec.yearsOfExperience) || 0;
    return total + parsed;
  }, 0) || Number(raw.experienceYears) || 0;

  const empId = raw.empId || raw.employeeId || raw.EmployeeId || raw.teacherCode || (raw as any).employeeCode || '';
  const status = raw.status || (raw.isActive === false ? 'Inactive' : (raw.isActive === true ? 'Active' : (raw.status || 'Active')));
  const panNumber = raw.panNumber || raw.PanNumber || (raw as any).panNo || (raw as any).pan || '';
  const aadhaarNumber = raw.aadhaarNumber || raw.AadhaarNumber || (raw as any).aadhaar || '';
  const dob = raw.dob || raw.dateOfBirth ? String(raw.dob || raw.dateOfBirth).split('T')[0] : '';
  const joiningDate = raw.joiningDate ? String(raw.joiningDate).split('T')[0] : '';
  const employeeCategory = normalizeStaffType(raw.employeeCategory || raw.category || (raw.role === 'Teacher' ? 'Teaching Staff' : 'Non-Teaching Staff'));
  const role = raw.role || raw.systemRole || (employeeCategory === 'Teaching Staff' ? 'Teacher' : 'Staff');
  const id = String(raw.staffId || raw.StaffId || raw.id || '');
  const branch = raw.branch || raw.branchName || raw.BranchName || '';
  const phone = raw.phone || raw.Phone || (raw as any).mobile || '';
  const alternateMobile = raw.alternateMobile || raw.AlternateMobile || (raw as any).alternatePhone || '';

  return {
    ...raw,
    id,
    empId,
    employeeId: empId,
    status,
    panNumber,
    aadhaarNumber,
    dob,
    joiningDate,
    employeeCategory,
    role,
    branch,
    phone,
    alternateMobile,
    avatar,
    profilePhoto: avatar,
    qualifications: normalizedQuals,
    experienceRecords: normalizedExp,
    documents: normalizedDocs,
    experienceYears: totalExp,
    highestQualification: normalizedQuals[0]?.highestQualification || raw.highestQualification || raw.qualification || '',
    qualification: normalizedQuals[0]?.highestQualification || raw.qualification || raw.highestQualification || '',
    specialization: normalizedQuals[0]?.specialization || raw.specialization || raw.qualification || '',
    bankDetails: {
      accountHolderName: raw.bankDetails?.accountHolderName || raw.accountHolderName || '',
      accountNumber: raw.bankDetails?.accountNumber || raw.accountNumber || '',
      bankName: raw.bankDetails?.bankName || raw.bankName || '',
      branch: raw.bankDetails?.branch || raw.branchName || raw.branch || '',
      ifscCode: raw.bankDetails?.ifscCode || raw.ifscCode || '',
      upiId: raw.bankDetails?.upiId || raw.upiId || '',
    },
    grossSalary: raw.grossSalary ?? raw.salary ?? raw.monthlySalary ?? 0,
    netSalary: raw.netSalary ?? raw.salary ?? raw.monthlySalary ?? 0,
  } as Staff;
}

function matchesRequiredDoc(doc: StaffDocument, requiredDoc: string) {
  const docLabel = normalize(doc.title || (doc as any).documentTitle || (doc as any).name || (doc as any).fileName || '');
  const docType = normalize(String(doc.type || (doc as any).documentType || ''));
  const docCombined = `${docLabel} ${docType}`.trim();
  const req = normalize(requiredDoc);

  if (!req || !docCombined) return false;
  if (docLabel === req || docType === req || docCombined === req) return true;
  if (docCombined.includes(req) || req.includes(docLabel) || req.includes(docType)) return true;

  if (req.includes('photo') || req.includes('profile picture') || req.includes('avatar') || req.includes('passport')) {
    return docCombined.includes('photo') || docCombined.includes('profile') || docCombined.includes('avatar');
  }
  if (req.includes('aadhaar') || req.includes('adhar')) {
    return docCombined.includes('aadhaar') || docCombined.includes('adhar');
  }
  if (req.includes('pan')) {
    return docCombined.includes('pan');
  }
  if (req.includes('degree') || req.includes('qualification') || req.includes('graduation')) {
    return docCombined.includes('degree') || docCombined.includes('qualification') || docCombined.includes('graduation') || docCombined.includes('certificate');
  }
  if (req.includes('bed') || req.includes('med') || req.includes('b ed') || req.includes('m ed')) {
    return docCombined.includes('bed') || docCombined.includes('med') || docCombined.includes('b ed') || docCombined.includes('m ed') || docCombined.includes('degree') || docCombined.includes('education');
  }
  if (req.includes('experience')) {
    return docCombined.includes('experience');
  }
  if (req.includes('joining') || req.includes('offer') || req.includes('appointment')) {
    return docCombined.includes('joining') || docCombined.includes('offer') || docCombined.includes('appointment');
  }
  if (req.includes('bank') || req.includes('passbook')) {
    return docCombined.includes('bank') || docCombined.includes('passbook') || docCombined.includes('statement') || docCombined.includes('cheque');
  }
  if (req.includes('police')) {
    return docCombined.includes('police');
  }
  if (req.includes('medical')) {
    return docCombined.includes('medical');
  }
  if (req.includes('resume') || req.includes('cv')) {
    return docCombined.includes('resume') || docCombined.includes('cv');
  }
  return false;
}

const MetricCard: React.FC<{ label: string; value: string | number | undefined | null; tone?: 'brand' | 'emerald' | 'amber' | 'slate' }> = ({
  label,
  value,
  tone = 'slate'
}) => {
  const toneClass =
    tone === 'brand'
      ? 'from-brand-600 to-sky-500 text-white'
      : tone === 'emerald'
        ? 'from-emerald-500 to-emerald-600 text-white'
        : tone === 'amber'
          ? 'from-amber-500 to-amber-600 text-white'
          : 'from-slate-100 to-slate-50 text-slate-900 dark:from-slate-800 dark:to-slate-900 dark:text-white';

  return (
    <div className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br ${toneClass} p-2.5`}>
      <p className="text-[9px] uppercase tracking-[0.25em] font-black opacity-80">{label}</p>
      <p className="text-sm font-black mt-0.5 truncate">{value || '—'}</p>
    </div>
  );
};

const InfoLine: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-3 py-1.5">
    <p className="text-[9px] uppercase tracking-[0.2em] font-black text-slate-400">{label}</p>
    <div className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">{value || 'Not Provided'}</div>
  </div>
);

const SectionBlock: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children
}) => (
  <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
    <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
      <h3 className="text-xs font-black text-slate-900 dark:text-white">{title}</h3>
    </div>
    <div className="p-3">{children}</div>
  </section>
);

export const StaffProfileDrawer: React.FC<StaffProfileDrawerProps> = ({ staff: staffProp, isOpen, onClose }) => {
  const {
    staff: allStaff = [],
    salaryStructures = [],
    employeeSalaryAssignments = [],
    getRequiredDocuments,
    attendance = [],
    timetable = [],
    teacherAssignments = [],
    payslips = [],
    leaveApplications = [],
    leaveTypes = [],
    workshops = [],
    employeeAssessments = [],
    issuedCertificates = [],
    auditLogs = [],
    loadMonthlyStaffAttendance,
    fetchPayslips,
    fetchLeaveApplications,
    schoolProfile
  } = useData();

  const safeStaffList = Array.isArray(allStaff) ? allStaff : [];
  const initialMatched = useMemo(() => {
    const found = safeStaffList.find(s =>
      (s?.id && staffProp?.id && String(s.id) === String(staffProp.id)) ||
      (staffProp?.empId && s?.empId && s.empId.toLowerCase() === staffProp.empId.toLowerCase())
    );
    return normalizeStaffRecord(found || staffProp);
  }, [safeStaffList, staffProp]);

  const [liveStaff, setLiveStaff] = useState<Staff | null>(null);

  useEffect(() => {
    let isMounted = true;
    const targetId = staffProp?.id || initialMatched?.id;
    if (isOpen && targetId) {
      const numId = parseInt(String(targetId), 10);
      if (!isNaN(numId)) {
        fetchStaffByIdApi(numId)
          .then((res: any) => {
            if (isMounted && res?.data) {
              setLiveStaff(normalizeStaffRecord({ ...(initialMatched || {}), ...res.data }));
            }
          })
          .catch((err) => {
            console.warn('Live staff fetch from API error:', err);
          });
      }
    }
    return () => {
      isMounted = false;
    };
  }, [isOpen, staffProp?.id, initialMatched?.id]);

  const staff = liveStaff || initialMatched;
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [previewDoc, setPreviewDoc] = useState<StaffDocument | null>(null);
  const [viewingPayslip, setViewingPayslip] = useState<any>(null);
  const [imgErr, setImgErr] = useState(false);
  const [idCardView, setIdCardView] = useState<'both' | 'front' | 'back'>('both');
  const [isIdCardPrintOpen, setIsIdCardPrintOpen] = useState(false);
  const [globalIdCardConfig, setGlobalIdCardConfig] = useState<GlobalIdCardConfig>(() => loadGlobalIdCardConfig());

  useEffect(() => {
    let mounted = true;
    syncGlobalIdCardConfigFromServer()
      .then((cfg) => {
        if (mounted) setGlobalIdCardConfig(cfg);
      })
      .catch(() => {});
    const onUpdate = () => setGlobalIdCardConfig(loadGlobalIdCardConfig());
    window.addEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, onUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, onUpdate);
    };
  }, []);

  // Staff Letter Generation & Viewer State
  const [letterModalOpen, setLetterModalOpen] = useState(false);
  const [selectedLetterType, setSelectedLetterType] = useState<StaffLetterType>('offer');
  const [selectedLetterRecord, setSelectedLetterRecord] = useState<GeneratedStaffLetterRecord | undefined>(undefined);
  const [staffLetters, setStaffLetters] = useState<GeneratedStaffLetterRecord[]>([]);

  // Keep only the last updated letter per letterType (e.g. 1 offer letter, 1 relieving letter, 1 experience letter)
  const latestStaffLetters = useMemo(() => {
    const sorted = [...staffLetters].sort((a, b) => {
      const d1 = new Date(b.issueDate || (b as any).updatedAt || (b as any).createdAt || 0).getTime();
      const d2 = new Date(a.issueDate || (a as any).updatedAt || (a as any).createdAt || 0).getTime();
      return d1 - d2;
    });

    const seen = new Set<string>();
    const unique: GeneratedStaffLetterRecord[] = [];
    for (const ltr of sorted) {
      if (!seen.has(ltr.letterType)) {
        seen.add(ltr.letterType);
        unique.push(ltr);
      }
    }
    return unique;
  }, [staffLetters]);

  const [staffRequests, setStaffRequests] = useState<StaffLetterRequest[]>([]);

  const refreshStaffLetters = async () => {
    if (staff?.id || staff?.empId) {
      setStaffLetters(getLettersForStaff(staff.empId || staff.id));
      try {
        const res = await fetchStaffLetterRequestsApi({ staffId: staff.empId || staff.id });
        if (Array.isArray(res?.data)) {
          setStaffRequests(res.data);
        }
      } catch (err) {
        console.warn('Could not fetch requests in drawer:', err);
      }
    }
  };

  useEffect(() => {
    refreshStaffLetters();
    window.addEventListener('staff_letters_updated', refreshStaffLetters);
    window.addEventListener('staff_requests_updated', refreshStaffLetters);
    return () => {
      window.removeEventListener('staff_letters_updated', refreshStaffLetters);
      window.removeEventListener('staff_requests_updated', refreshStaffLetters);
    };
  }, [staff?.id, staff?.empId]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('overview');
      setImgErr(false);
      refreshStaffLetters();
      if (typeof fetchPayslips === 'function') fetchPayslips().catch(() => {});
      if (typeof fetchLeaveApplications === 'function') fetchLeaveApplications().catch(() => {});
      if (typeof loadMonthlyStaffAttendance === 'function') {
        const d = new Date();
        loadMonthlyStaffAttendance(d.getMonth() + 1, d.getFullYear()).catch(() => {});
      }
    }
  }, [isOpen, staff?.id]);

  const fullName = staff ? `${staff.firstName} ${staff.lastName}`.trim() : '';
  const department = staff?.department || 'Not Provided';
  const designation = staff?.designation || 'Not Provided';
  const currentAssignment = Array.isArray(employeeSalaryAssignments) ? employeeSalaryAssignments.find(a => a.employeeId === staff?.id) : undefined;
  const currentStructure = Array.isArray(salaryStructures) ? salaryStructures.find(s => s.id === currentAssignment?.salaryStructureId) : undefined;

  const requiredDocs = useMemo(() => {
    if (typeof getRequiredDocuments === 'function') {
      return getRequiredDocuments(staff?.department, staff?.designation) || [];
    }
    return [];
  }, [getRequiredDocuments, staff?.department, staff?.designation]);

  const staffDocs = Array.isArray(staff?.documents) ? staff.documents : [];
  const uploadedRequiredCount = (Array.isArray(requiredDocs) ? requiredDocs : []).filter(req => staffDocs.some(doc => matchesRequiredDoc(doc, req))).length;
  const attendanceLogs = (Array.isArray(attendance) ? attendance : []).filter(item => 
    item && (item.entityType === 'Staff' || (item as any).role === 'Staff' || (item as any).role === 'Teacher') && (
      String(item.entityId) === String(staff?.id) || 
      item.entityId === staff?.empId || 
      (item as any).employeeId === staff?.id || 
      (item as any).employeeId === staff?.empId || 
      ((item as any).name && (item as any).name.toLowerCase() === fullName.toLowerCase())
    )
  );
  const teacherTimetable = (Array.isArray(timetable) ? timetable : []).filter(item => item && (String(item.teacherId) === String(staff?.id) || item.teacherId === staff?.empId || item.teacherName === fullName));
  const classAssignments = (Array.isArray(teacherAssignments) ? teacherAssignments : []).filter(item => item && (String(item.teacherId) === String(staff?.id) || item.teacherId === staff?.empId || item.teacherName === fullName));
  const payslipHistory = (Array.isArray(payslips) ? payslips : []).filter(item => 
    item && (
      String(item.employeeId) === String(staff?.id) || 
      item.employeeId === staff?.empId || 
      (item as any).empId === staff?.empId || 
      ((item as any).employeeName && (item as any).employeeName.toLowerCase() === fullName.toLowerCase())
    )
  ).slice(0, 5);
  const leaveHistory = (Array.isArray(leaveApplications) ? leaveApplications : []).filter(item => 
    item && (
      String(item.employeeId) === String(staff?.id) || 
      item.employeeId === staff?.empId || 
      (item as any).empId === staff?.empId || 
      ((item as any).applicantName && (item as any).applicantName.toLowerCase() === fullName.toLowerCase()) || 
      ((item as any).employeeName && (item as any).employeeName.toLowerCase() === fullName.toLowerCase())
    )
  ).slice(0, 5);
  const workshopCount = (Array.isArray(workshops) ? workshops : []).filter(w => Array.isArray(w?.participants) && w.participants.some(p => p.employeeId === staff?.id)).length;
  const assessmentResults = (Array.isArray(employeeAssessments) ? employeeAssessments : []).flatMap(a => Array.isArray(a?.results) ? a.results.filter(r => r.employeeId === staff?.id) : []);
  const certificates = (Array.isArray(issuedCertificates) ? issuedCertificates : []).filter(c => c && c.employeeId === staff?.id);
  const recentLogs = (Array.isArray(auditLogs) ? auditLogs : [])
    .filter(log => (log?.details || '').toLowerCase().includes((staff?.empId || '').toLowerCase()) || (log?.details || '').toLowerCase().includes(fullName.toLowerCase()))
    .slice(0, 8);

  const attendanceCounts = attendanceLogs.reduce(
    (acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  if (!isOpen || !staff) return null;

  const grossSalary = staff.grossSalary ?? staff.salary ?? 0;
  const netSalary = staff.netSalary ?? staff.salary ?? 0;
  const profileStatus = staff.profileStatus || ((staff.currentAddress || staff.residentialAddress || staff.permanentAddress || staff.bankDetails?.accountNumber) ? 'Completed' : 'Incomplete');
  const subjectList = Array.from(
    new Set([
      ...(staff.assignedSubjects || []),
      staff.primarySubject,
      staff.secondarySubject
    ].filter(Boolean) as string[])
  );
  const classList = Array.from(new Set([...(staff.assignedClasses || []), ...classAssignments.map(c => `${c.className}-${c.section}`)]));
  const qualificationDocs = staffDocs.filter(doc => /certificate|degree|qualification|resume|education/i.test(`${doc.title || (doc as any).documentTitle || ''} ${doc.type || (doc as any).documentType || ''}`));
  
  const formatAttendanceDate = (dateStr: string) => {
    if (!dateStr) return { day: '--', month: '--', full: '--', weekday: '--' };
    try {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        const day = String(d.getDate()).padStart(2, '0');
        const month = d.toLocaleString('en-US', { month: 'short' });
        const weekday = d.toLocaleString('en-US', { weekday: 'short' });
        const year = d.getFullYear();
        return { day, month, full: `${day} ${month} ${year}`, weekday };
      }
    } catch {}
    return { day: '--', month: '--', full: dateStr, weekday: '--' };
  };

  const formatPunchTime = (timeStr?: string) => {
    if (!timeStr || timeStr === '--' || timeStr === 'undefined' || timeStr === 'null') {
      return 'Not Marked';
    }
    return timeStr;
  };

  const educationRecords = (staff.qualifications || []) as StaffEducationRecord[];
  const experienceRecords = (staff.experienceRecords || []) as StaffExperienceRecord[];
  const visibleTabs = tabs;

  const renderOverview = () => (
    <div className="space-y-5">
      <SectionBlock title="Profile Summary" subtitle="A quick glance at the staff record.">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <MetricCard label="Status" value={staff.status} tone={staff.status === 'Active' ? 'emerald' : 'amber'} />
          <MetricCard label="Employee ID" value={staff.empId} tone="brand" />
          <MetricCard label="Department" value={department} tone="slate" />
          <MetricCard label="Designation" value={designation} tone="slate" />
          <MetricCard label="Profile Status" value={profileStatus} tone={profileStatus === 'Completed' ? 'emerald' : 'amber'} />
        </div>
      </SectionBlock>

      <SectionBlock title="Quick Facts" subtitle="Core information commonly needed by HR and admin teams.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InfoLine label="Employee Category" value={getCategoryLabel(staff.employeeCategory || staff.role)} />
          <InfoLine label="Branch" value={staff.branch || '—'} />
          <InfoLine label="Joining Date" value={staff.joiningDate} />
          <InfoLine label="Experience" value={`${staff.experienceYears || 0} years`} />
          <InfoLine label="PAN Number" value={staff.panNumber || (staff as any).panNo || (staff as any).pan || 'Not Provided'} />
          <InfoLine label="Aadhaar Number" value={staff.aadhaarNumber || (staff as any).aadhaar || 'Not Provided'} />
          <InfoLine label="Profile Status" value={profileStatus} />
          <InfoLine label="Classes" value={classList.length > 0 ? classList.join(', ') : 'Not Assigned'} />
        </div>
      </SectionBlock>

      <SectionBlock title="Salary Snapshot" subtitle="Latest dynamic payroll and compensation records.">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <MetricCard label="Gross Salary" value={formatCurrency(grossSalary)} tone="brand" />
          <MetricCard label="Net Salary" value={formatCurrency(netSalary)} tone="emerald" />
          <MetricCard label="Salary Structure" value={staff.salaryStructureName || currentStructure?.structureName || 'Standard Scale'} tone="slate" />
        </div>
      </SectionBlock>
    </div>
  );

  const renderPersonal = () => (
    <SectionBlock title="Personal Details" subtitle="Identity, communication, and address information.">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="First Name" value={staff.firstName} />
        <InfoLine label="Middle Name" value={(staff as any).middleName} />
        <InfoLine label="Last Name" value={staff.lastName} />
        <InfoLine label="Gender" value={staff.gender} />
        <InfoLine label="Date of Birth" value={staff.dob} />
        <InfoLine label="Blood Group" value={(staff as any).bloodGroup} />
        <InfoLine label="Mobile Number" value={staff.phone || (staff as any).mobileNumber || (staff as any).mobile} />
        <InfoLine label="Alternate Mobile" value={(() => {
          const raw = (staff as any).alternateMobile || (staff as any).alternateMobileNumber || (staff as any).alternatePhone;
          if (!raw) return undefined;
          const str = String(raw).trim();
          return str.replace(/\D/g, "").length >= 5 ? str : undefined;
        })()} />
        <InfoLine label="Aadhaar Number" value={(staff as any).aadhaarNumber} />
        <InfoLine label="PAN Number" value={(staff as any).panNumber || (staff as any).panNo || (staff as any).pan} />
        <InfoLine label="Father's Name" value={(staff as any).fatherName} />
        <InfoLine label="Mother's Name" value={(staff as any).motherName} />
        <InfoLine label="Marital Status" value={(staff as any).maritalStatus} />
        <InfoLine label="Nationality" value={(staff as any).nationality} />
        <InfoLine label="Residential Address" value={(staff as any).residentialAddress || staff.address} />
        <InfoLine label="Permanent Address" value={(staff as any).permanentAddress} />
        <InfoLine label="City" value={(staff as any).city} />
        <InfoLine label="State" value={(staff as any).state} />
        <InfoLine label="District" value={(staff as any).district} />
        <InfoLine label="PIN Code" value={(staff as any).pinCode} />
      </div>
    </SectionBlock>
  );

  const renderEmployment = () => (
    <SectionBlock title="Employment Information" subtitle="Department, designation, and HR setup.">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="Employee Category" value={getCategoryLabel(staff.employeeCategory || staff.role)} />
        <InfoLine label="Branch" value={staff.branch || '—'} />
        <InfoLine label="Department" value={department} />
        <InfoLine label="Designation" value={designation} />
        <InfoLine label="Employee Code" value={staff.empId || staff.teacherCode || (staff as any).employeeCode || 'Not Assigned'} />
        <InfoLine label="Status" value={(staff as any).employmentStatus || staff.status || 'Active'} />
        <InfoLine label="Employment Type" value={(staff as any).employeeType || staff.employmentType || 'Permanent'} />
        <InfoLine label="Date of Joining" value={staff.joiningDate} />
        <InfoLine label="PAN Number" value={staff.panNumber || (staff as any).panNo || (staff as any).pan || 'Not Provided'} />
        <InfoLine label="Aadhaar Number" value={staff.aadhaarNumber || (staff as any).aadhaar || 'Not Provided'} />
      </div>
    </SectionBlock>
  );

  const renderEducation = () => (
    <SectionBlock title="Education" subtitle="Educational background and qualification records.">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <MetricCard label="Records" value={educationRecords.length || (staff.qualification || staff.highestQualification ? 1 : 0)} tone="brand" />
        <MetricCard label="Highest Qualification" value={staff.highestQualification || staff.qualification || educationRecords[0]?.highestQualification || 'Not Provided'} tone="emerald" />
      </div>

      <div className="mt-5 space-y-3">
        {educationRecords.length > 0 ? (
          educationRecords.map((record, index) => {
            const hasBed = Boolean(record.bed && String(record.bed).trim() && record.bed !== 'Not Provided');
            const hasMed = Boolean(record.med && String(record.med).trim() && record.med !== 'Not Provided');
            const hasPhd = Boolean(record.phd && String(record.phd).trim() && record.phd !== 'Not Provided');
            const specVal = record.specialization || (record as any).specializationSubject;
            const hasSpec = Boolean(specVal && String(specVal).trim() && specVal !== 'Not Provided');
            const hasExtra = hasBed || hasMed || hasPhd || hasSpec;

            const universityAndYear = [
              record.university || (record as any).boardUniversity || (record as any).institutionCollege,
              record.year || (record as any).passingYear
            ].filter(Boolean).join(' | ');

            const percentageVal = record.percentage || (record as any).percentageCgpa;

            return (
              <div key={record.id || `${index}`} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {record.highestQualification || (record as any).qualificationDegree || (record as any).qualification || 'Degree / Qualification'}
                    </p>
                    {universityAndYear && (
                      <p className="text-[10px] text-slate-500">
                        {universityAndYear}
                      </p>
                    )}
                  </div>
                  {percentageVal && percentageVal !== 'N/A' && (
                    <Badge variant="info" size="sm">{percentageVal}%</Badge>
                  )}
                </div>
                {hasExtra && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {hasBed && <InfoLine label="B.Ed" value={record.bed} />}
                    {hasMed && <InfoLine label="M.Ed" value={record.med} />}
                    {hasPhd && <InfoLine label="Ph.D" value={record.phd} />}
                    {hasSpec && <InfoLine label="Specialization" value={specVal} />}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InfoLine label="Highest Qualification" value={staff.highestQualification || staff.qualification || 'Not Provided'} />
            <InfoLine label="Qualification Summary" value={staff.qualification || staff.highestQualification || 'Not Provided'} />
            {staff.specialization && staff.specialization !== 'Not Provided' && (
              <InfoLine label="Specialization" value={staff.specialization} />
            )}
            {Boolean(staff.experienceYears) && (
              <InfoLine label="Experience" value={`${staff.experienceYears} years`} />
            )}
          </div>
        )}
      </div>


    </SectionBlock>
  );

  const renderExperience = () => (
    <SectionBlock title="Experience" subtitle="Previous organizations and work history.">
      <div className="space-y-3">
        {experienceRecords.length > 0 ? (
          experienceRecords.map((record, index) => {
            const joining = record.joiningDate || (record as any).fromDate;
            const relieving = record.relievingDate || (record as any).toDate;
            const hasDates = Boolean((joining && joining !== 'Not Provided') || (relieving && relieving !== 'Not Provided'));
            const expDuration = record.totalExperience || (record as any).yearsOfExperience;

            return (
              <div key={record.id || `${index}`} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {record.organization || record.previousSchool || (record as any).previousOrganization || 'Experience Record'}
                    </p>
                    {(record.designation || (record as any).designationHeld) && (
                      <p className="text-[10px] text-slate-500">
                        {record.designation || (record as any).designationHeld}
                      </p>
                    )}
                  </div>
                  {expDuration && (
                    <Badge variant="info" size="sm">
                      {String(expDuration).includes('year') ? expDuration : `${expDuration} years`}
                    </Badge>
                  )}
                </div>

                {hasDates && (
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {joining && joining !== 'Not Provided' && (
                      <InfoLine label="Joining Date" value={joining} />
                    )}
                    {relieving && relieving !== 'Not Provided' && (
                      <InfoLine label="Relieving Date" value={relieving} />
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InfoLine label="Total Experience" value={`${staff.experienceYears || 0} years`} />
            {(staff as any).previousOrganization && (
              <InfoLine label="Previous Organization" value={(staff as any).previousOrganization} />
            )}
            {(staff as any).previousDesignation && (
              <InfoLine label="Designation" value={(staff as any).previousDesignation} />
            )}
          </div>
        )}
      </div>
    </SectionBlock>
  );

  const renderBank = () => {
    const bank = (staff.bankDetails || {}) as any;
    return (
      <SectionBlock title="Bank Details" subtitle="Read-only salary disbursement account information.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InfoLine label="Account Holder Name" value={bank.accountHolderName || (staff as any).accountHolderName} />
          <InfoLine label="Bank Name" value={bank.bankName || (staff as any).bankName} />
          <InfoLine label="Branch" value={bank.branch || (staff as any).branchName || (staff as any).branch} />
          <InfoLine label="Account Number" value={bank.accountNumber || (staff as any).accountNumber} />
          <InfoLine label="IFSC Code" value={bank.ifscCode || (staff as any).ifscCode} />
          <InfoLine label="PAN Number" value={staff.panNumber || (staff as any).panNo || (staff as any).pan || 'Not Provided'} />
          <InfoLine label="UPI ID" value={bank.upiId || (staff as any).upiId || 'Not Provided'} />
        </div>
      </SectionBlock>
    );
  };

  const renderQualification = () => (
    <SectionBlock title="Qualification" subtitle="Educational background and certification records.">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="Highest Qualification" value={staff.highestQualification || staff.qualification} />
        <InfoLine label="Qualification Summary" value={staff.qualification} />
        <InfoLine label="Specialization" value={staff.specialization || 'Not Provided'} />
        <InfoLine label="Experience" value={`${staff.experienceYears || 0} years`} />
        <InfoLine label="Teacher Code" value={staff.teacherCode || 'Not Provided'} />
        <InfoLine label="Qualification Documents" value={qualificationDocs.length > 0 ? `${qualificationDocs.length} files attached` : 'None uploaded'} />
      </div>
      <div className="mt-5 space-y-2">
        {qualificationDocs.length === 0 ? (
          <p className="text-sm text-slate-500 italic">No qualification certificates or degree files are attached.</p>
        ) : (
          qualificationDocs.map(doc => (
            <div key={doc.id} className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{doc.title}</p>
                <p className="text-[10px] text-slate-500">{doc.type} | Uploaded {doc.uploadedDate}</p>
              </div>
              <Badge variant="info" size="sm">{doc.verificationStatus || 'Pending Verification'}</Badge>
            </div>
          ))
        )}
      </div>
    </SectionBlock>
  );

    const renderAttendance = () => {
    const presentCount = attendanceCounts['Present'] || 0;
    const halfDayCount = (attendanceCounts['HalfDay'] || 0) + (attendanceCounts['Half Day'] || 0);
    const absentCount = attendanceCounts['Absent'] || 0;
    const lateCount = attendanceCounts['Late'] || 0;
    const leaveCount = attendanceCounts['Leave'] || 0;
    const totalMarked = attendanceLogs.length;
    const attendanceRate = totalMarked > 0 
      ? Math.min(100, Math.round(((presentCount + (halfDayCount * 0.5)) / totalMarked) * 100))
      : 100;

    return (
      <SectionBlock title="Attendance" subtitle="Recent attendance records and summary counts.">
        {/* Executive Summary Card with Soft Modern Tones */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black border border-emerald-200/80 dark:border-emerald-800/60 shrink-0">
                <CalendarCheck2 className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-black text-slate-900 dark:text-white">{attendanceRate}%</span>
                  <span className="text-xs font-bold text-slate-400">Attendance Rate</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {totalMarked > 0 
                    ? `${presentCount + halfDayCount} days present/half-day out of ${totalMarked} recorded sessions` 
                    : 'No attendance logs recorded yet'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 self-start sm:self-auto">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {totalMarked} Records
              </span>
            </div>
          </div>

          {/* Metric Chips Row (soft modern colors, NOT solid neon blocks) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40 text-center">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Present</p>
              <p className="text-lg font-black text-emerald-800 dark:text-emerald-200 mt-0.5">{presentCount}</p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/40 text-center">
              <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">Half Day</p>
              <p className="text-lg font-black text-amber-800 dark:text-amber-200 mt-0.5">{halfDayCount}</p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/40 text-center">
              <p className="text-[10px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">Absent</p>
              <p className="text-lg font-black text-rose-800 dark:text-rose-200 mt-0.5">{absentCount}</p>
            </div>
            <div className="p-3 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/40 text-center">
              <p className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-sky-300">Late</p>
              <p className="text-lg font-black text-sky-800 dark:text-sky-200 mt-0.5">{lateCount || '—'}</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/40 text-center">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">Leave</p>
              <p className="text-lg font-black text-slate-800 dark:text-slate-200 mt-0.5">{leaveCount || '—'}</p>
            </div>
          </div>
        </div>

        {/* Activity Logs List */}
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-xs font-black uppercase tracking-[0.35em] text-slate-400">Recent Attendance Logs</h4>
            <Badge variant="neutral" size="sm">{attendanceLogs.length} Records</Badge>
          </div>
          {attendanceLogs.length === 0 ? (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-center">
              <p className="text-sm text-slate-500 italic">No attendance records found for this staff member in the current branch.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {attendanceLogs.map(item => {
                const dateObj = formatAttendanceDate(item.date);
                const inTime = formatPunchTime(item.inTime);
                const outTime = formatPunchTime(item.outTime);
                const isPresent = item.status === 'Present';
                const isHalfDay = (item.status as string) === 'HalfDay' || (item.status as string) === 'Half Day';
                const isAbsent = item.status === 'Absent';
                const isLate = item.status === 'Late';

                return (
                  <div
                    key={item.id || `${item.date}-${item.entityId}-${item.inTime}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs hover:border-slate-300 dark:hover:border-slate-700 transition gap-3"
                  >
                    {/* Left: Date Display */}
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center shrink-0 border border-slate-200/60 dark:border-slate-700/60">
                        <span className="text-[10px] font-black uppercase text-slate-400">{dateObj.weekday || dateObj.month}</span>
                        <span className="text-base font-black text-slate-800 dark:text-slate-100 leading-tight">{dateObj.day}</span>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{dateObj.full}</p>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>In: <strong className="text-slate-700 dark:text-slate-300 font-medium">{inTime}</strong></span>
                          <span className="text-slate-300 dark:text-slate-600">&bull;</span>
                          <span>Out: <strong className="text-slate-700 dark:text-slate-300 font-medium">{outTime}</strong></span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Status Pill */}
                    <div className="flex items-center gap-2 self-start sm:self-auto">
                      {isPresent && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Present
                        </span>
                      )}
                      {isHalfDay && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> Half Day
                        </span>
                      )}
                      {isAbsent && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" /> Absent
                        </span>
                      )}
                      {isLate && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800">
                          <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> Late
                        </span>
                      )}
                      {!isPresent && !isHalfDay && !isAbsent && !isLate && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                          {item.status || 'Marked'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionBlock>
    );
  };

  const renderSubjects = () => (
    <SectionBlock title="Subjects" subtitle="Mapped subjects and specializations.">
      <div className="flex flex-wrap gap-2">
        {subjectList.length > 0 ? (
          subjectList.map(subject => (
            <Badge key={subject} variant="info" size="sm">{subject}</Badge>
          ))
        ) : (
          <p className="text-sm text-slate-500 italic">No subject allocation found.</p>
        )}
      </div>
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="Primary Subject" value={staff.primarySubject} />
        <InfoLine label="Secondary Subject" value={staff.secondarySubject} />
        <InfoLine label="Specialization" value={staff.specialization || staff.qualification} />
        <InfoLine label="Teaching Eligibility" value={staff.isClassTeacherEligible ? 'Eligible' : 'Not Eligible'} />
      </div>
    </SectionBlock>
  );

  const renderClasses = () => (
    <SectionBlock title="Classes" subtitle="Homeroom and class allocation information.">
      <div className="flex flex-wrap gap-2">
        {classList.length > 0 ? (
          classList.map(cls => (
            <Badge key={cls} variant="neutral" size="sm">{cls}</Badge>
          ))
        ) : (
          <p className="text-sm text-slate-500 italic">No class allocation found.</p>
        )}
      </div>
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="Class Teacher" value={staff.isClassTeacherEligible ? 'Yes' : 'No'} />
        <InfoLine label="Maximum Periods" value={staff.dailyWorkloadLimit || 'Not set'} />
        <InfoLine label="Weekly Workload" value={staff.weeklyWorkloadLimit || 'Not set'} />
        <InfoLine label="House / Club / Lab" value={[ (staff as any).houseAssigned, (staff as any).clubAssignment, (staff as any).labAssigned ].filter(Boolean).join(' | ')} />
      </div>
    </SectionBlock>
  );

  const renderTimetable = () => (
    <SectionBlock title="Timetable" subtitle="Current timetable bindings for this teacher.">
      <div className="space-y-2">
        {teacherTimetable.length === 0 ? (
          <p className="text-sm text-slate-500 italic">No timetable slots found for this teacher.</p>
        ) : (
          teacherTimetable.slice(0, 10).map(slot => (
            <div key={slot.id} className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{slot.day} | {slot.timeSlot}</p>
                <p className="text-[10px] text-slate-500">{slot.className}-{slot.section} | {slot.subject}</p>
              </div>
              <Badge variant="info" size="sm">{slot.roomNo}</Badge>
            </div>
          ))
        )}
      </div>
    </SectionBlock>
  );

  const renderSalary = () => (
    <SectionBlock title="Salary" subtitle="Current salary and compensation profile.">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MetricCard label="Gross Salary" value={formatCurrency(grossSalary)} tone="brand" />
        <MetricCard label="Net Salary" value={formatCurrency(netSalary)} tone="emerald" />
        <MetricCard label="CTC" value={formatCurrency(grossSalary + (staff as any).employerPF + (staff as any).employeePF)} tone="amber" />
      </div>
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="Salary Structure" value={staff.salaryStructureName || currentStructure?.structureName} />
        <InfoLine label="Salary Effective Date" value={staff.salaryStructureEffectiveDate || (staff as any).salaryEffectiveDate} />
        <InfoLine label="Basic Salary" value={formatCurrency(Number((staff as any).basicSalary) || 0)} />
        <InfoLine label="Allowances Total" value={formatCurrency((Number((staff as any).hra) || 0) + (Number((staff as any).da) || 0) + (Number((staff as any).specialAllowance) || 0) + (Number((staff as any).medicalAllowance) || 0) + (Number((staff as any).travelAllowance) || 0) + (Number((staff as any).foodAllowance) || 0) + (Number((staff as any).conveyance) || 0) + (Number((staff as any).performanceAllowance) || 0) + (Number((staff as any).otherAllowances) || 0))} />
      </div>
    </SectionBlock>
  );

    const renderPayroll = () => {
    const structureName = staff.salaryStructureName || currentStructure?.structureName || 'Standard Scale';
    const effectiveDate = staff.salaryStructureEffectiveDate || (staff as any).salaryEffectiveDate || 'Effective Date Not Set';
    const standardDeductions = Math.max(0, grossSalary - netSalary);
    const latestPayslip = payslipHistory[0];

    return (
      <SectionBlock title="Payroll" subtitle="Read-only salary structure, effective date, and payslip history.">
        {/* Executive Compensation Overview Card */}
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center font-black border border-sky-200/80 dark:border-sky-800/60 shrink-0">
                <WalletCards className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Monthly Net Salary</p>
                <p className="text-2xl font-black text-slate-900 dark:text-white leading-tight">{formatCurrency(netSalary)}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Briefcase className="w-3.5 h-3.5 text-slate-400" /> Structure: {structureName}
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <CalendarDays className="w-3.5 h-3.5 text-slate-400" /> {effectiveDate}
              </span>
            </div>
          </div>

          {/* Metric Chips Row (soft modern colors, NOT solid neon blocks) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Gross Salary</p>
              <p className="text-base font-black text-slate-900 dark:text-white mt-0.5">{formatCurrency(grossSalary)}</p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Deductions</p>
              <p className="text-base font-black text-rose-600 dark:text-rose-400 mt-0.5">{formatCurrency(standardDeductions)}</p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Latest Payslip</p>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <p className="text-base font-black text-slate-900 dark:text-white truncate">{latestPayslip?.month || 'No Payslips'}</p>
                {latestPayslip && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    latestPayslip.status === 'Paid'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300'
                  }`}>
                    {latestPayslip.status}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Payslip History Section */}
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-xs font-black uppercase tracking-[0.35em] text-slate-400">Payslip History</h4>
            <Badge variant="info" size="sm">{payslipHistory.length} Records</Badge>
          </div>

          {payslipHistory.length === 0 ? (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 text-center">
              <p className="text-sm text-slate-500 italic">No payroll history found for this staff member.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {payslipHistory.map(p => {
                const payGross = Number(p.grossSalary || p.basicSalary || 0);
                let payNet = Number(p.netSalary) || 0;

                // Deductions calculation safely handled
                let payDeductions = 0;
                if (Array.isArray(p.deductions) && p.deductions.length > 0) {
                  payDeductions = p.deductions.reduce((s, d) => s + (Number(d.amount) || 0), 0);
                } else if (payGross > payNet && payNet > 0) {
                  payDeductions = payGross - payNet;
                } else {
                  const pf = Number(p.pfDeduction) || 0;
                  const leave = Number(p.leaveDeduction) || Number(p.lopDeduction) || 0;
                  const other = Number(p.otherDeductions) || 0;
                  payDeductions = pf + leave + other;
                }

                // Avoid crazy deductions exceeding gross due to test data
                if (payDeductions > payGross && payGross > 0) {
                  payDeductions = Math.min(payDeductions, payGross);
                }
                if (payNet === 0 && payGross > 0) {
                  payNet = Math.max(0, payGross - payDeductions);
                }

                return (
                  <div
                    key={p.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs hover:border-sky-300 dark:hover:border-sky-800 transition gap-4"
                  >
                    {/* Left: Month & Role */}
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-100 dark:border-sky-900/40">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{p.month}</p>
                        <p className="text-[11px] text-slate-500">{p.department || department} &bull; {p.designation || designation}</p>
                      </div>
                    </div>

                    {/* Middle: Financial Breakdown */}
                    <div className="grid grid-cols-3 gap-4 text-center sm:text-right py-2 sm:py-0 border-y sm:border-y-0 border-slate-100 dark:border-slate-800">
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400">Gross</p>
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">{formatCurrency(payGross)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400">Deductions</p>
                        <p className="text-xs font-bold text-rose-600 dark:text-rose-400 mt-0.5">-{formatCurrency(payDeductions)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400">Net Pay</p>
                        <p className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{formatCurrency(payNet)}</p>
                      </div>
                    </div>

                    {/* Right: Status & Action */}
                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                        p.status === 'Paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300'
                      }`}>
                        {p.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewingPayslip(p)}
                        className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-xs font-bold border border-sky-200 dark:border-sky-800 flex items-center gap-1.5 cursor-pointer transition shadow-2xs"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionBlock>
    );
  };

  const renderDocuments = () => (
    <SectionBlock title="Documents & Letters" subtitle="Official institutional letters, uploaded employee records and requirement checklist.">
      {/* Official HR Letters Section */}
      <div className="mb-6 p-5 rounded-3xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" /> Official Institutional Letters & HR Documents
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedLetterType('offer');
                setSelectedLetterRecord(staffLetters.find(l => l.letterType === 'offer'));
                setLetterModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" /> Offer Letter
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedLetterType('relieving');
                setSelectedLetterRecord(staffLetters.find(l => l.letterType === 'relieving'));
                setLetterModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Relieving Letter
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedLetterType('experience');
                setSelectedLetterRecord(staffLetters.find(l => l.letterType === 'experience'));
                setLetterModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" /> Experience Letter
            </button>
          </div>
        </div>

        {/* Pending Requests Notice for this staff member */}
        {staffRequests.filter((r) => r.status === 'Pending').map((pReq) => (
          <div
            key={pReq.id}
            className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500 text-white shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Pending Request: {pReq.requestType === 'relieving' ? 'Relieving & Clearance Letter' : 'Experience Certificate'}
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Requested on {pReq.createdAt ? String(pReq.createdAt).split('T')[0] : 'Recently'}. Reason: {pReq.reason || 'Not specified'}
                  {pReq.relievingDate ? ` • Relieving: ${pReq.relievingDate}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedLetterType(pReq.requestType);
                setSelectedLetterRecord(undefined);
                setLetterModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" /> Generate & Approve
            </button>
          </div>
        ))}

        {/* List of Issued Letters for this staff member */}
        <div className="space-y-2">
          {latestStaffLetters.length === 0 ? (
            <div className="p-3 bg-white/70 dark:bg-slate-900/60 rounded-2xl border border-sky-100 dark:border-slate-800 text-center text-xs text-slate-500 italic">
              No official HR letters generated yet. Click any button above to generate a new Offer or Relieving Letter.
            </div>
          ) : (
            latestStaffLetters.map((ltr) => (
              <div
                key={ltr.id}
                className="flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 shadow-2xs"
              >
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl text-xs font-black ${
                    ltr.letterType === 'offer'
                      ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                      : ltr.letterType === 'relieving'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                  }`}>
                    {ltr.letterType === 'offer' ? <FileText className="w-4 h-4" /> : ltr.letterType === 'relieving' ? <ShieldCheck className="w-4 h-4" /> : <Award className="w-4 h-4" />}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {ltr.letterType === 'offer' ? 'Offer & Appointment Letter' : ltr.letterType === 'relieving' ? 'Relieving Order & Clearance' : 'Service & Experience Certificate'}
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      Ref: <strong>{ltr.letterNumber}</strong> &bull; Issued on {ltr.issueDate}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                    {ltr.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLetterType(ltr.letterType);
                      setSelectedLetterRecord(ltr);
                      setLetterModalOpen(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 text-xs font-bold border border-sky-200 dark:border-sky-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" /> View / Print
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        <MetricCard label="Uploaded" value={staffDocs.length} tone="brand" />
        <MetricCard label="Pending" value={staffDocs.filter(doc => !doc.verificationStatus || doc.verificationStatus === 'Pending Verification').length} tone="amber" />
        <MetricCard label="Verified" value={staffDocs.filter(doc => doc.verificationStatus === 'Verified').length} tone="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-[0.35em] text-slate-400">Required Checklist</h4>
            <Badge variant="info" size="sm">{uploadedRequiredCount} / {requiredDocs.length} Uploaded</Badge>
          </div>
          <div className="space-y-2">
            {requiredDocs.length === 0 ? (
              <p className="text-sm text-slate-500 italic">No requirements configured for this department/designation.</p>
            ) : (
              requiredDocs.map(req => {
                const uploaded = staffDocs.find(doc => matchesRequiredDoc(doc, req));
                return (
                  <div key={req} className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{req}</p>
                      <p className="text-[10px] text-slate-500">{uploaded ? uploaded.title : 'Missing'}</p>
                    </div>
                    <Badge variant={uploaded ? 'success' : 'warning'} size="sm">{uploaded ? 'Uploaded' : 'Pending'}</Badge>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-[0.35em] text-slate-400">Uploaded Documents</h4>
            <Badge variant="neutral" size="sm">{staffDocs.length} Files</Badge>
          </div>
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {staffDocs.length === 0 ? (
              <p className="text-sm text-slate-500 italic">No documents uploaded yet.</p>
            ) : (
              staffDocs.map(doc => (
                <div key={doc.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{doc.title}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5">{doc.type} | Uploaded {doc.uploadedDate}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="p-2 rounded-xl text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/50"
                        title="Preview"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {doc.fileUrl && doc.fileUrl !== '#' && (
                        <a
                          href={doc.fileUrl}
                          download={doc.title}
                          className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                          title="Download"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </SectionBlock>
  );

  const renderLeave = () => {
    const getLeaveTypeAllowance = (codeOrName: string): number => {
      const q = codeOrName.toLowerCase();
      const found = (leaveTypes || []).find(t => 
        (t.code && t.code.toLowerCase() === q) || 
        (t.name && t.name.toLowerCase().includes(q))
      );
      return found ? (Number(found.annualAllowance) || Number(found.maxDays) || 0) : 0;
    };

    const baseBal = staff.leaveBalance || {};
    const defaultCasual = getLeaveTypeAllowance('cl') || getLeaveTypeAllowance('casual');
    const defaultSick = getLeaveTypeAllowance('sl') || getLeaveTypeAllowance('sick');
    const defaultEarned = getLeaveTypeAllowance('pl') || getLeaveTypeAllowance('el') || getLeaveTypeAllowance('earned') || getLeaveTypeAllowance('paid');

    const remCasual = Math.max(0, baseBal.casual !== undefined ? baseBal.casual : defaultCasual);
    const remSick = Math.max(0, baseBal.sick !== undefined ? baseBal.sick : defaultSick);
    const remPaid = Math.max(0, baseBal.paid !== undefined ? baseBal.paid : defaultEarned);

    return (
      <SectionBlock title="Leave" subtitle="Leave balances and recent applications.">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <MetricCard label="Casual Leave" value={remCasual} tone="emerald" />
          <MetricCard label="Sick Leave" value={remSick} tone="amber" />
          <MetricCard label="Paid Leave" value={remPaid} tone="brand" />
        </div>
        <div className="mt-5 space-y-2">
          {leaveHistory.length === 0 ? (
            <p className="text-sm text-slate-500 italic">No leave applications found for this staff member.</p>
          ) : (
            leaveHistory.map(item => (
              <div key={item.id} className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{item.leaveTypeName}</p>
                  <p className="text-[10px] text-slate-500">{item.fromDate} to {item.toDate} | {item.numberOfDays} {Number(item.numberOfDays) === 1 ? 'day' : 'days'}</p>
                </div>
                <Badge variant={item.status === 'Approved' ? 'success' : item.status === 'Rejected' ? 'danger' : 'warning'} size="sm">
                  {item.status}
                </Badge>
              </div>
            ))
          )}
        </div>
      </SectionBlock>
    );
  };

  const renderPerformance = () => (
    <SectionBlock title="Performance" subtitle="Training, assessment, and certification snapshot.">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MetricCard label="Workshops" value={workshopCount} tone="brand" />
        <MetricCard label="Assessments" value={assessmentResults.length} tone="amber" />
        <MetricCard label="Certificates" value={certificates.length} tone="emerald" />
      </div>
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoLine label="Latest Assessment Grade" value={assessmentResults[0]?.grade} />
        <InfoLine label="Latest Assessment Result" value={assessmentResults[0]?.result} />
        <InfoLine label="Certificate Number" value={certificates[0]?.certificateNumber} />
        <InfoLine label="Workshop Participation" value={workshopCount > 0 ? 'Recorded' : 'Not Recorded'} />
      </div>
    </SectionBlock>
  );

  const renderActivity = () => (
    <SectionBlock title="Activity Log" subtitle="Recent actions and audit entries for this staff member.">
      <div className="space-y-2">
        {recentLogs.length === 0 ? (
          <p className="text-sm text-slate-500 italic">No activity log entries found for this staff member.</p>
        ) : (
          recentLogs.map(log => (
            <div key={log.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{log.action}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">{log.timestamp} | {log.userName}</p>
                </div>
                <Badge variant="info" size="sm">{log.userRole}</Badge>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{log.details}</p>
            </div>
          ))
        )}
      </div>
    </SectionBlock>
  );

  const normalizedStaffCard = buildNormalizedStaffCardData({
    staff,
    schoolProfile,
  });

  const renderStaffIdCard = () => (
    <div className="space-y-5 animate-in fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand-600" /> Official Staff Identity Card
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Dynamically generated from Global Settings ID Card Configuration & live staff credentials
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700">
            {(['both', 'front', 'back'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setIdCardView(mode)}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  idCardView === mode
                    ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode === 'both' ? 'Both Sides' : mode === 'front' ? 'Front Only' : 'Back Only'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsIdCardPrintOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print ID Cards
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-center gap-6 py-2">
        {(idCardView === 'both' || idCardView === 'front') && (
          <StaffIdCardRenderer
            staff={normalizedStaffCard}
            school={schoolProfile}
            config={globalIdCardConfig.staff}
            side="front"
          />
        )}
        {(idCardView === 'both' || idCardView === 'back') && (
          <StaffIdCardRenderer
            staff={normalizedStaffCard}
            school={schoolProfile}
            config={globalIdCardConfig.staff}
            side="back"
          />
        )}
      </div>
    </div>
  );

  const renderTab = () => {
    switch (activeTab) {
      case 'overview':
        return renderOverview();
      case 'employment':
        return renderEmployment();
      case 'personal':
        return renderPersonal();
      case 'education':
        return renderEducation();
      case 'experience':
        return renderExperience();
      case 'bank':
        return renderBank();
      case 'documents':
        return renderDocuments();
      case 'payroll':
        return renderPayroll();
      case 'attendance':
        return renderAttendance();
      case 'leave':
        return renderLeave();
      case 'idcard':
        return renderStaffIdCard();
      default:
        return renderOverview();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex justify-end animate-in fade-in">
      <div className="w-full max-w-5xl h-full bg-slate-50 dark:bg-slate-950 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-in slide-in-from-right-16">
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                {(() => {
                  const resolvedAvatar = 
                    staff.avatar || 
                    (staff as any).profilePhoto || 
                    (staff as any).photo?.fileUrl || 
                    staffDocs.find(d => /photo|profile/i.test(`${d.title || (d as any).documentTitle || ''} ${d.type || (d as any).documentType || ''}`))?.fileUrl || 
                    '';
                  return !imgErr && resolvedAvatar ? (
                    <img
                      src={resolvedAvatar}
                      alt={fullName}
                      onError={() => setImgErr(true)}
                      className="w-12 h-12 rounded-2xl object-cover ring-2 ring-white dark:ring-slate-900 shadow-md"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-950/40 dark:text-brand-400 ring-2 ring-white dark:ring-slate-900 shadow-md flex items-center justify-center text-xs font-black uppercase">
                      {((staff.firstName?.[0] || '') + (staff.lastName?.[0] || '')).toUpperCase() || <UserRound className="w-5 h-5 text-slate-400" />}
                    </div>
                  );
                })()}
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-slate-900 shadow-sm ${
                    (staff.status || 'Active').toLowerCase() === 'active'
                      ? 'bg-emerald-500'
                      : (staff.status || '').toLowerCase() === 'inactive'
                        ? 'bg-amber-500'
                        : (staff.status || '').toLowerCase() === 'resigned'
                          ? 'bg-rose-500'
                          : 'bg-slate-400'
                  }`}
                  title={`Status: ${staff.status || 'Active'}`}
                />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-slate-900 dark:text-white truncate">{fullName}</h2>
                  <Badge variant="info" size="sm">{staff.empId || 'No ID'}</Badge>
                </div>
                <p className="text-xs text-slate-500 font-bold mt-0.5">{designation} | {department}</p>
                <p className="text-[10px] text-slate-400 font-medium">{staff.branch ? `Branch: ${staff.branch} | ` : ''}Role: {staff.role === 'Teacher' ? 'Teacher' : (staff.role === 'Staff' ? 'Non-Teaching Staff' : staff.role || 'Non-Teaching Staff')}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
            >
              <X className="w-3.5 h-3.5" /> Close
            </button>
          </div>

          <div className="mt-2.5 overflow-x-auto">
            <div className="flex items-center gap-1.5 min-w-max">
              {visibleTabs.map(tab => {
                const TabIcon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                      active
                        ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5">
          <div className="w-full">
            {renderTab()}
          </div>
        </div>
      </div>

      {previewDoc && (
        <div className="fixed inset-0 z-[75] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-sm font-black text-slate-900 dark:text-white">{previewDoc.title}</p>
                <p className="text-[11px] text-slate-500 mt-1">{previewDoc.type} | Uploaded {previewDoc.uploadedDate || 'Recently'}</p>
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const resolvedUrl = resolveMediaUrl(previewDoc.fileUrl || (previewDoc as any).url || (previewDoc as any).filePath);
                  if (resolvedUrl && resolvedUrl !== '#') {
                    return (
                      <a
                        href={resolvedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-xs font-bold hover:bg-sky-100 flex items-center gap-1 border border-sky-200 dark:border-sky-800"
                        title="Open in new window"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open
                      </a>
                    );
                  }
                  return null;
                })()}
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 bg-slate-50 dark:bg-slate-950 flex items-center justify-center min-h-[300px]">
              {(() => {
                const rawUrl = previewDoc.fileUrl || (previewDoc as any).url || (previewDoc as any).filePath || (previewDoc as any).path;
                const resolvedUrl = resolveMediaUrl(rawUrl);

                if (!resolvedUrl || resolvedUrl === '#') {
                  return (
                    <div className="h-[50vh] flex flex-col items-center justify-center text-center p-6 gap-3">
                      <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-800">
                        <FileText className="w-8 h-8" />
                      </div>
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{previewDoc.title}</p>
                      <p className="text-xs text-slate-500 max-w-sm">
                        This document record was verified and registered in the system. If you recently updated it, the file will display as soon as synchronization completes.
                      </p>
                      <Badge variant="warning" size="sm">{previewDoc.verificationStatus || 'Pending Verification'}</Badge>
                    </div>
                  );
                }

                const isImage =
                  resolvedUrl.startsWith('data:image') ||
                  resolvedUrl.startsWith('blob:') ||
                  /\.(jpe?g|png|webp|gif|svg)($|\?)/i.test(resolvedUrl) ||
                  /photo|picture|avatar|image/i.test(previewDoc.type || previewDoc.title || '');

                if (isImage) {
                  return (
                    <img
                      src={resolvedUrl}
                      alt={previewDoc.title}
                      className="max-h-[70vh] max-w-full mx-auto object-contain rounded-2xl shadow-lg ring-1 ring-slate-200 dark:ring-slate-800"
                    />
                  );
                }

                return (
                  <iframe
                    src={resolvedUrl}
                    title={previewDoc.title}
                    className="w-full h-[70vh] rounded-2xl border-0 bg-white shadow-xs"
                  />
                );
              })()}
            </div>
            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
              <div>
                <span className="text-xs text-slate-400 font-mono">Status: {previewDoc.verificationStatus || 'Attached'}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="px-4 py-2 rounded-2xl bg-brand-600 text-white text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      
      {viewingPayslip && (
        <PayslipModal
          payslip={viewingPayslip}
          staffMember={staff}
          onClose={() => setViewingPayslip(null)}
        />
      )}

      {staff && (
        <StaffLetterModal
          staff={staff}
          isOpen={letterModalOpen}
          onClose={() => setLetterModalOpen(false)}
          initialType={selectedLetterType}
          existingRecord={selectedLetterRecord}
        />
      )}

      {isIdCardPrintOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md animate-in fade-in print:p-0 print:bg-white print:fixed print:inset-0">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-6 max-h-[95vh] overflow-y-auto print:shadow-none print:border-none print:max-w-none print:w-full print:p-4 print:overflow-visible">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-brand-600" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Official Staff Identity Card (Front & Back)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsIdCardPrintOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap justify-center items-start gap-6 print:flex print:flex-wrap print:justify-center print:gap-4 print:m-0">
              <StaffIdCardRenderer
                staff={normalizedStaffCard}
                school={schoolProfile}
                config={globalIdCardConfig.staff}
                side="front"
                printMode
              />
              <StaffIdCardRenderer
                staff={normalizedStaffCard}
                school={schoolProfile}
                config={globalIdCardConfig.staff}
                side="back"
                printMode
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 print:hidden">
              <button
                type="button"
                onClick={() => setIsIdCardPrintOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-bold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950 hover:bg-brand-100 rounded-xl flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Download Cards (PDF)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-bold text-white bg-brand-600 hover:bg-brand-500 rounded-xl shadow-lg flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Both Sides
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffProfileDrawer;
