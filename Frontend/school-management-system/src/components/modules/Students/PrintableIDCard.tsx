import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Shield, X } from 'lucide-react';
import { Student } from '../../../types';
import { useData } from '../../../context/DataContext';
import { StudentIdCardRenderer, buildNormalizedStudentCardData } from '../../common/GlobalIdCards';
import {
  GLOBAL_ID_CARD_UPDATED_EVENT,
  GlobalIdCardConfig,
  loadGlobalIdCardConfig,
  syncGlobalIdCardConfigFromServer,
} from '../../../utils/idCardTemplates';

interface PrintableIDCardProps {
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
}

export const PrintableIDCard: React.FC<PrintableIDCardProps> = ({
  student,
  isOpen,
  onClose,
}) => {
  const { schoolProfile, admissions, studentTransports, students } = useData();
  const [globalConfig, setGlobalConfig] = useState<GlobalIdCardConfig>(() => loadGlobalIdCardConfig());

  useEffect(() => {
    let mounted = true;
    syncGlobalIdCardConfigFromServer()
      .then((cfg) => {
        if (mounted) setGlobalConfig(cfg);
      })
      .catch(() => {});
    const onUpdate = () => setGlobalConfig(loadGlobalIdCardConfig());
    window.addEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, onUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(GLOBAL_ID_CARD_UPDATED_EVENT, onUpdate);
    };
  }, []);

  const liveStudent = useMemo(() => {
    if (!student) return student;
    const found = (students || []).find(
      (s) => s.id === student.id || (student.admissionNo && s.admissionNo === student.admissionNo)
    );
    return found || student;
  }, [students, student]);

  const matchingAdmission = useMemo(() => {
    if (!liveStudent) return null;
    return (
      (admissions || []).find(
        (a) =>
          (a.admissionNo && a.admissionNo === liveStudent.admissionNo) ||
          (a.applicationNo &&
            (a.applicationNo === liveStudent.admissionNo ||
              (liveStudent as any).applicationNo === a.applicationNo)) ||
          (a.applicantName &&
            `${liveStudent.firstName} ${liveStudent.lastName}`.trim().toLowerCase() ===
              a.applicantName.trim().toLowerCase())
      ) || null
    );
  }, [admissions, liveStudent]);

  const transportAllocation = useMemo(() => {
    if (!liveStudent) return null;
    return (
      (studentTransports || []).find(
        (t) =>
          t.studentId === liveStudent.id ||
          (liveStudent.admissionNo && t.admissionNo === liveStudent.admissionNo) ||
          (t.studentName &&
            `${liveStudent.firstName} ${liveStudent.lastName}`.trim().toLowerCase() ===
              t.studentName.trim().toLowerCase())
      ) || null
    );
  }, [studentTransports, liveStudent]);

  const normalizedStudent = useMemo(() => {
    if (!liveStudent) return null;
    return buildNormalizedStudentCardData({
      student: liveStudent,
      matchingAdmission,
      transportAllocation,
      schoolProfile,
    });
  }, [liveStudent, matchingAdmission, transportAllocation, schoolProfile]);

  if (!isOpen || !liveStudent || !normalizedStudent) return null;

  const handlePrint = () => window.print();
  const isLandscape = globalConfig.student.templateId === 'landscape-wave';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md animate-in fade-in print:p-0 print:bg-white print:fixed print:inset-0">
      <div
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl ${
          isLandscape ? 'max-w-5xl' : 'max-w-3xl'
        } w-full p-6 shadow-2xl space-y-6 max-h-[95vh] overflow-y-auto print:shadow-none print:border-none print:max-w-none print:w-full print:p-4 print:overflow-visible`}
      >
        {/* Controls Bar (hidden in print) */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 print:hidden">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              Official Student Identity Card (Front & Back)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Both Cards Container */}
        <div
          className="flex flex-wrap justify-center items-start gap-6 print:flex print:flex-wrap print:justify-center print:gap-4 print:m-0"
        >
          <StudentIdCardRenderer
            student={normalizedStudent}
            school={schoolProfile}
            config={globalConfig.student}
            side="front"
            printMode
          />
          <StudentIdCardRenderer
            student={normalizedStudent}
            school={schoolProfile}
            config={globalConfig.student}
            side="back"
            printMode
          />
        </div>

        {/* Action Buttons (hidden in print) */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl"
          >
            Close
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 text-xs font-bold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950 hover:bg-brand-100 rounded-xl flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Download Cards (PDF)
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 text-xs font-bold text-white bg-brand-600 hover:bg-brand-500 rounded-xl shadow-lg flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> Print Both Sides
          </button>
        </div>
      </div>
    </div>
  );
};
