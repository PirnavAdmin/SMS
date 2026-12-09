import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CreditCard,
  Download,
  Printer,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useData } from '../../../context/DataContext';
import {
  StudentIdCardRenderer,
  buildNormalizedStudentCardData,
} from '../../common/GlobalIdCards';
import {
  GLOBAL_ID_CARD_UPDATED_EVENT,
  GlobalIdCardConfig,
  loadGlobalIdCardConfig,
  syncGlobalIdCardConfigFromServer,
} from '../../../utils/idCardTemplates';

export const StudentVirtualIdView: React.FC = () => {
  const { user, role } = useAuth();
  const {
    students = [],
    admissions = [],
    studentTransports = [],
    studentHostels = [],
    schoolProfile,
  } = useData();

  const [cardView, setCardView] = useState<'both' | 'front' | 'back'>('both');
  const [globalConfig, setGlobalConfig] = useState<GlobalIdCardConfig>(() =>
    loadGlobalIdCardConfig()
  );

  useEffect(() => {
    let mounted = true;
    syncGlobalIdCardConfigFromServer()
      .then((cfg) => {
        if (mounted) setGlobalConfig(cfg);
      })
      .catch(() => {});
    const handleUpdate = () => setGlobalConfig(loadGlobalIdCardConfig());
    window.addEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, handleUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, handleUpdate);
    };
  }, []);

  const userEmail = (user?.email || '').toLowerCase().trim();
  const rawUserPhone = String(user?.phone || (user as any)?.mobileNumber || '').trim();
  const userPhoneDigits = rawUserPhone.replace(/\D/g, '');
  const userId = String(user?.id || '').trim().toLowerCase();
  const userAdm = String((user as any)?.admissionNo || (user as any)?.admNo || (user as any)?.admissionNumber || '')
    .trim()
    .toLowerCase();
  const userRoll = String((user as any)?.rollNo || (user as any)?.empId || '')
    .trim()
    .toLowerCase();
  const userStudentId = String((user as any)?.studentId || '')
    .trim()
    .toLowerCase();
  const rawUserName = (user?.name || (user as any)?.fullName || (user as any)?.studentName || '')
    .trim()
    .toLowerCase();
  const isNameReal =
    Boolean(rawUserName) && !['student', 'parent', 'user', 'demo', 'test', 'admin'].includes(rawUserName);
  const safeRole = (role || user?.role || '').toLowerCase().trim();

  const matchedStudent = useMemo(() => {
    const identifierFromPhone = /^(stu|adm|reg)-/i.test(rawUserPhone) ? rawUserPhone.toLowerCase() : '';
    const identifierFromEmail = /^([a-z0-9_-]+)@/i.exec(userEmail)?.[1]?.toLowerCase() || '';
    const regFromEmail = /^(stu|adm|reg)-/i.test(identifierFromEmail) ? identifierFromEmail : '';

    const foundStudent = (students || []).find((s: any) => {
      if (!s) return false;
      const stStatus = String(s.status || '').toLowerCase().trim();
      if (stStatus && ['inactive', 'rejected', 'deleted', 'left', 'discontinued'].includes(stStatus)) {
        return false;
      }

      const sId = String(s.id || '').trim().toLowerCase();
      const sAdm = String(s.admissionNo || s.admNo || s.admissionNumber || '').trim().toLowerCase();
      const sRoll = String(s.rollNo || s.rollNumber || s.registrationNo || '').trim().toLowerCase();
      const sStudentId = String(s.studentId || '').trim().toLowerCase();
      const sEmail = String(s.email || s.studentEmail || s.contactEmail || '').trim().toLowerCase();
      const sFatherEmail = String(s.fatherEmail || s.parentEmail || '').trim().toLowerCase();
      const sPhoneDigits = String(s.phone || s.mobileNumber || s.contactNumber || '').replace(/\D/g, '');
      const sFatherPhone = String(s.fatherPhone || s.motherPhone || '').replace(/\D/g, '');
      const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
      const sName = String(s.name || s.studentName || '').trim().toLowerCase();

      if (safeRole === 'parent') {
        if (userEmail && !userEmail.endsWith('@school.internal') && (sFatherEmail === userEmail || sEmail === userEmail)) {
          return true;
        }
        if (
          userPhoneDigits.length >= 10 &&
          ((sFatherPhone && (sFatherPhone.endsWith(userPhoneDigits) || userPhoneDigits.endsWith(sFatherPhone))) ||
            (sPhoneDigits && (sPhoneDigits.endsWith(userPhoneDigits) || userPhoneDigits.endsWith(sPhoneDigits))))
        ) {
          return true;
        }
      }

      const nameMatches =
        isNameReal &&
        (sFullName === rawUserName ||
          sName === rawUserName ||
          (s.firstName &&
            s.lastName &&
            rawUserName.includes(String(s.firstName).toLowerCase()) &&
            rawUserName.includes(String(s.lastName).toLowerCase())) ||
          (sName && (rawUserName.includes(sName) || sName.includes(rawUserName))));

      if (userAdm && (sAdm === userAdm || sRoll === userAdm)) return true;
      if (userRoll && (sRoll === userRoll || sAdm === userRoll || sStudentId === userRoll)) return true;
      if (userStudentId && (sId === userStudentId || sStudentId === userStudentId)) return true;
      if (identifierFromPhone && (sRoll === identifierFromPhone || sAdm === identifierFromPhone || sStudentId === identifierFromPhone)) {
        return true;
      }
      if (regFromEmail && (sRoll === regFromEmail || sAdm === regFromEmail || sStudentId === regFromEmail)) {
        return true;
      }
      if (nameMatches) return true;
      if (userEmail && !userEmail.endsWith('@school.internal') && sEmail === userEmail) return true;
      if (
        userPhoneDigits.length >= 10 &&
        sPhoneDigits &&
        (sPhoneDigits.endsWith(userPhoneDigits) || userPhoneDigits.endsWith(sPhoneDigits))
      ) {
        return true;
      }
      if (
        userId &&
        (sId === userId || sAdm === userId || sRoll === userId || sStudentId === userId) &&
        (!isNameReal || nameMatches || !sName)
      ) {
        return true;
      }
      return false;
    });

    if (foundStudent) return foundStudent;

    // Fallback to logged-in user identity metadata
    const displayName =
      user?.name && !['student', 'parent', 'user'].includes(user.name.toLowerCase())
        ? user.name
        : '';
    const nameParts = displayName.split(' ');
    return {
      id: (user as any)?.studentId || user?.id || '',
      studentId: (user as any)?.studentId || user?.id || '',
      firstName: nameParts[0] || '',
      lastName: nameParts.slice(1).join(' ') || '',
      admissionNo: (user as any)?.admissionNo || (user as any)?.rollNo || '',
      rollNo: (user as any)?.rollNo || '',
      className: (user as any)?.className || (user as any)?.class || '',
      section: (user as any)?.section || '',
      phone: user?.phone || '',
      email: user?.email || '',
      avatar: (user as any)?.avatar || '',
      academicYear: schoolProfile?.academicYear || '',
    };
  }, [
    students,
    user,
    safeRole,
    userEmail,
    rawUserPhone,
    userPhoneDigits,
    userId,
    userAdm,
    userRoll,
    userStudentId,
    rawUserName,
    isNameReal,
    schoolProfile?.academicYear,
  ]);

  const matchingAdmission = useMemo(() => {
    if (!matchedStudent) return null;
    return (
      (admissions || []).find(
        (a: any) =>
          (a.admissionNo && a.admissionNo === matchedStudent.admissionNo) ||
          (a.applicationNo &&
            (a.applicationNo === matchedStudent.admissionNo ||
              (matchedStudent as any).applicationNo === a.applicationNo)) ||
          (a.applicantName &&
            `${matchedStudent.firstName || ''} ${matchedStudent.lastName || ''}`.trim().toLowerCase() ===
              String(a.applicantName).trim().toLowerCase())
      ) || null
    );
  }, [admissions, matchedStudent]);

  const transportAllocation = useMemo(() => {
    if (!matchedStudent) return null;
    return (
      (studentTransports || []).find(
        (t: any) =>
          String(t.studentId) === String(matchedStudent.id) ||
          (matchedStudent.admissionNo && t.admissionNo === matchedStudent.admissionNo) ||
          (t.studentName &&
            `${matchedStudent.firstName || ''} ${matchedStudent.lastName || ''}`.trim().toLowerCase() ===
              String(t.studentName).trim().toLowerCase())
      ) || null
    );
  }, [studentTransports, matchedStudent]);

  const hostelAllocation = useMemo(() => {
    if (!matchedStudent) return null;
    return (
      (studentHostels || []).find(
        (h: any) =>
          String(h.studentId) === String(matchedStudent.id) ||
          (matchedStudent.admissionNo && h.admissionNo === matchedStudent.admissionNo)
      ) || null
    );
  }, [studentHostels, matchedStudent]);

  const normalizedStudent = useMemo(
    () =>
      buildNormalizedStudentCardData({
        student: {
          ...matchedStudent,
          hostelBlock:
            (matchedStudent as any)?.hostelBlock || hostelAllocation?.hostelName || undefined,
          hostelRoom:
            (matchedStudent as any)?.hostelRoom || hostelAllocation?.roomNo || undefined,
          studentType:
            (matchedStudent as any)?.studentType || (hostelAllocation ? 'Hosteller' : undefined),
        },
        matchingAdmission,
        transportAllocation,
        schoolProfile,
      }),
    [matchedStudent, hostelAllocation, matchingAdmission, transportAllocation, schoolProfile]
  );

  return (
    <div className="space-y-5 animate-in fade-in print:p-0">
      {/* Header Toolbar (hidden in print) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800/80 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-100 dark:border-sky-900/50 shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              Virtual Student ID Card
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
                <BadgeCheck className="w-3 h-3" /> Verified
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Official digital identity card synced with {schoolProfile?.name || 'institutional'} records
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700">
            {(['both', 'front', 'back'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCardView(mode)}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  cardView === mode
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode === 'both' ? 'Both Sides' : mode === 'front' ? 'Front Only' : 'Back Only'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-600" />
            Save PDF
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print ID Card
          </button>
        </div>
      </div>

      {/* Live Virtual ID Showcase */}
      <div className="p-4 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-start justify-center gap-6 print:border-none print:shadow-none print:p-0 print:bg-white">
        {(cardView === 'both' || cardView === 'front') && (
          <StudentIdCardRenderer
            student={normalizedStudent}
            school={schoolProfile}
            config={globalConfig.student}
            side="front"
          />
        )}
        {(cardView === 'both' || cardView === 'back') && (
          <StudentIdCardRenderer
            student={normalizedStudent}
            school={schoolProfile}
            config={globalConfig.student}
            side="back"
          />
        )}
      </div>
    </div>
  );
};

export default StudentVirtualIdView;
