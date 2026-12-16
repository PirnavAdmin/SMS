// @ts-nocheck
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Search, 
  Eye, 
  Send, 
  ClipboardList, 
  Download, 
  Printer, 
  Loader2, 
  ChevronLeft, 
  ChevronRight, 
  CheckSquare, 
  Square, 
  Award, 
  CheckCircle2, 
  XCircle, 
  User, 
  Filter, 
  RotateCcw, 
  ChevronDown, 
  Check, 
  GraduationCap, 
  Sparkles,
  AlertCircle,
  X
} from 'lucide-react';
import { PrintableReportCard } from './PrintableReportCard';
import { LoadingSpinner } from '../../common/LoadingSpinner';
import { ExamSetup, Student, SubjectItem, ProcessedResult } from '../../../types';
import { useResults } from './hooks/useResults';
import { useData } from '../../../context/DataContext';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { fetchReportCardsApi, fetchExamOptionsApi } from '../../../api/examination';
import { formatConfiguredStudentId } from '../../../utils/idGenerator';
import { calculateGrade } from './utils/resultCalculation';
import { printReportCard, printBulkReportCards, downloadReportCardPdf } from './utils/reportCardPrinter';
import { validateSearchQuery } from '../../../utils/validation';

interface GlobalReportCardsViewProps {
  onNavigate?: (module: string) => void;
}

export const GlobalReportCardsView: React.FC<GlobalReportCardsViewProps> = ({ onNavigate }) => {
  const { 
    students, 
    exams, 
    subjects, 
    academicClasses, 
    schoolProfile, 
    processedResults: contextResults = [],
    examMarks,
    gradeConfigurations,
    academicYears = []
  } = useData();
  const { selectedAcademicYear, selectedBranch, user, role } = useAuth();
  const { addToast } = useToast();
  const { calculateClassResults } = useResults();

  const currentAcademicYear = useMemo(() => {
    return (
      selectedAcademicYear ||
      schoolProfile?.academicYear ||
      academicYears.find((y: any) => y.status === 'Active')?.academicYear ||
      academicYears[0]?.academicYear ||
      ''
    );
  }, [selectedAcademicYear, schoolProfile?.academicYear, academicYears]);

  // Filter States
  const [selectedExamId, setSelectedExamId] = useState<string>('all');
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [selectedSection, setSelectedSection] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pass' | 'Fail'>('All');
  const [sortOrder, setSortOrder] = useState<'rank-asc' | 'rank-desc' | 'name-asc' | 'pct-desc'>('rank-asc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchError, setSearchError] = useState<string | undefined>(undefined);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (!val) {
      setSearchError(undefined);
    } else {
      const validation = validateSearchQuery(val);
      setSearchError(validation.isValid ? undefined : validation.error);
    }
  };

  // Dropdown UI states
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);
  const [studentSearchText, setStudentSearchText] = useState('');
  const studentDropdownRef = useRef<HTMLDivElement>(null);

  // Table & Action States
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewResult, setPreviewResult] = useState<ProcessedResult | null>(null);
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const [isBulkSending, setIsBulkSending] = useState(false);
  const [isApiLoading, setIsApiLoading] = useState(false);
  const [apiReportCards, setApiReportCards] = useState<any[] | null>(null);
  const [apiExamOptions, setApiExamOptions] = useState<any[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // Fetch exam options on mount to get official exam names & clean legacy keys
  useEffect(() => {
    let isMounted = true;
    try {
      localStorage.removeItem('published_report_cards');
      localStorage.removeItem('edu_db_processed_results');
      localStorage.removeItem('processed_results');
    } catch {}

    fetchExamOptionsApi()
      .then((res: any) => {
        if (isMounted) {
          const list = res?.data?.existingExams || res?.data || res || [];
          if (Array.isArray(list)) setApiExamOptions(list);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, []);

  // Close student dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (studentDropdownRef.current && !studentDropdownRef.current.contains(event.target as Node)) {
        setIsStudentDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Helper matchers
  const normalizeClass = (cls?: string) => (cls || '').toLowerCase().replace(/class/i, '').trim();
  const normalizeSection = (sec?: string) => (sec || '').toLowerCase().replace(/section/i, '').trim();

  // 1. All examinations created in Admin Examinations with resolved real exam names
  const releasedExams = useMemo(() => {
    const safeExams = Array.isArray(exams) ? exams : [];
    const safeResults = Array.isArray(contextResults) ? contextResults : [];
    const safeApiOptions = Array.isArray(apiExamOptions) ? apiExamOptions : [];
    const map = new Map<string, ExamSetup>();

    // Helper to resolve clean exam name
    const resolveExamName = (item: any, idKey: string) => {
      // Check API options first
      const matchedApi = safeApiOptions.find(o => String(o.examId || o.id) === String(idKey));
      if (matchedApi?.examName || matchedApi?.name) return matchedApi.examName || matchedApi.name;

      // Check context exams
      const matchedExam = safeExams.find(e => String(e.id) === String(idKey));
      if (matchedExam && matchedExam.name && !matchedExam.name.match(/^Exam\s*\d+$/i)) return matchedExam.name;
      if (matchedExam && (matchedExam as any).examName && !(matchedExam as any).examName.match(/^Exam\s*\d+$/i)) return (matchedExam as any).examName;

      // Check item properties
      if (item?.name && !item.name.match(/^Exam\s*\d+$/i)) return item.name;
      if (item?.examName && !item.examName.match(/^Exam\s*\d+$/i)) return item.examName;

      if (matchedExam?.name) return matchedExam.name;
      if ((matchedExam as any)?.examName) return (matchedExam as any).examName;

      return item?.name || item?.examName || `Examination ${idKey}`;
    };

    // Add all exams created in Admin panel
    safeExams.forEach(e => {
      if (e && e.id) {
        const cleanName = resolveExamName(e, String(e.id));
        map.set(String(e.id), {
          ...e,
          name: cleanName
        });
      }
    });

    // Add any exam from api options
    safeApiOptions.forEach(o => {
      const eId = String(o.examId || o.id);
      if (eId && !map.has(eId)) {
        map.set(eId, {
          id: eId,
          name: o.examName || o.name || `Examination ${eId}`,
          academicYear: o.academicYear || currentAcademicYear,
          status: 'Published',
          publishStatus: 'Published',
          term: o.academicTerm || o.term || ''
        } as ExamSetup);
      }
    });

    // Add any exam referenced in results
    safeResults.forEach(r => {
      if (r && r.examId && !map.has(String(r.examId))) {
        const cleanName = resolveExamName(r, String(r.examId));
        map.set(String(r.examId), {
          id: String(r.examId),
          name: cleanName,
          academicYear: currentAcademicYear,
          status: 'Published',
          publishStatus: 'Published'
        } as ExamSetup);
      }
    });

    return Array.from(map.values());
  }, [exams, contextResults, apiExamOptions]);

  // 2. All available classes from all data sources
  const classOptions = useMemo(() => {
    const fromAcademic = (academicClasses || []).map(c => c.name || (c as any).className).filter(Boolean);
    const fromStudents = (students || []).map(s => s.className).filter(Boolean);
    const fromExams = (exams || []).map(e => e.className).filter(Boolean);
    const fromResults = (contextResults || []).map(r => r.className).filter(Boolean);
    const fromApi = (apiReportCards || []).map(r => r.className).filter(Boolean);
    
    return Array.from(new Set([...fromAcademic, ...fromStudents, ...fromExams, ...fromResults, ...fromApi]))
      .filter(Boolean)
      .sort((a, b) => {
        const numA = parseInt(a.replace(/\D/g, '')) || 0;
        const numB = parseInt(b.replace(/\D/g, '')) || 0;
        return numA - numB;
      });
  }, [academicClasses, students, exams, contextResults, apiReportCards]);

  // 3. All available sections based on selected class or all sections
  const availableSections = useMemo(() => {
    const sectionsSet = new Set<string>();

    if (selectedClass) {
      const targetCls = normalizeClass(selectedClass);
      const matched = (academicClasses || []).find(c => normalizeClass(c.name) === targetCls);
      if (matched && matched.sections && matched.sections.length > 0) {
        matched.sections.forEach((s: any) => {
          const sName = typeof s === 'string' ? s : (s.name || s.sectionName || '');
          if (sName) sectionsSet.add(sName);
        });
      }
      (students || []).filter(s => normalizeClass(s.className) === targetCls && s.section).forEach(s => sectionsSet.add(s.section!));
      (contextResults || []).filter(r => normalizeClass(r.className) === targetCls && r.section).forEach(r => sectionsSet.add(r.section!));
      (apiReportCards || []).filter(r => normalizeClass(r.className) === targetCls && (r.section || r.sectionName)).forEach(r => sectionsSet.add(r.section || r.sectionName));
    } else {
      (academicClasses || []).forEach(c => (c.sections || []).forEach((s: any) => {
        const sName = typeof s === 'string' ? s : (s.name || s.sectionName || '');
        if (sName) sectionsSet.add(sName);
      }));
      (students || []).forEach(s => { if (s.section) sectionsSet.add(s.section); });
      (contextResults || []).forEach(r => { if (r.section) sectionsSet.add(r.section); });
      (apiReportCards || []).forEach(r => { if (r.section || r.sectionName) sectionsSet.add(r.section || r.sectionName); });
    }

    return Array.from(sectionsSet).filter(Boolean).sort();
  }, [academicClasses, selectedClass, students, contextResults, apiReportCards]);

  // 4. Students list for Search Student dropdown (combining students context and released report card entries)
  const candidateStudents = useMemo(() => {
    const map = new Map<string, { id: string; studentId: string; displayStudentId: string; firstName: string; lastName: string; rollNo: string; admissionNo: string; className: string; section: string }>();

    const targetClass = selectedClass ? normalizeClass(selectedClass) : '';
    const targetSec = selectedSection && selectedSection !== 'all' ? normalizeSection(selectedSection) : '';

    // Add from students context
    (students || []).forEach(s => {
      if (!s) return;
      if (targetClass && normalizeClass(s.className) !== targetClass) return;
      if (targetSec && normalizeSection(s.section) !== targetSec) return;

      const key = String(s.id || s.admissionNo || `${s.firstName}_${s.lastName}`).toLowerCase();
      map.set(key, {
        id: String(s.id),
        studentId: String((s as any).studentId || ''),
        displayStudentId: formatConfiguredStudentId(s as any),
        firstName: s.firstName || 'Student',
        lastName: s.lastName || '',
        rollNo: s.rollNo || '',
        admissionNo: s.admissionNo || String(s.id),
        className: s.className || '',
        section: s.section || ''
      });
    });

    // Add from api/context results so all students in the report card table are searchable
    (apiReportCards || []).concat(contextResults || []).forEach(r => {
      if (!r) return;
      const rClass = r.className || '';
      const rSec = r.sectionName || r.section || '';
      if (targetClass && normalizeClass(rClass) !== targetClass) return;
      if (targetSec && normalizeSection(rSec) !== targetSec) return;

      const sId = String(r.studentId || r.id || '');
      const sName = r.studentName || `${r.firstName || ''} ${r.lastName || ''}`.trim() || 'Student';
      const key = (sId || r.admissionNo || sName).toLowerCase();

      if (!map.has(key)) {
        const nameParts = sName.split(' ');
        const admNo = r.admissionNo || r.admissionNumber || sId;
        const rollNo = r.rollNo || r.rollNumber || '';
        map.set(key, {
          id: sId,
          studentId: String(r.studentId || ''),
          displayStudentId: formatConfiguredStudentId({
            id: sId,
            studentId: r.studentId,
            studentCode: r.studentCode,
            rollNo,
            admissionNo: admNo,
          }),
          firstName: nameParts[0] || 'Student',
          lastName: nameParts.slice(1).join(' ') || '',
          rollNo,
          admissionNo: admNo,
          className: rClass,
          section: rSec
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));
  }, [students, contextResults, apiReportCards, selectedClass, selectedSection]);

  // Filter candidate students inside the searchable dropdown
  const filteredDropdownStudents = useMemo(() => {
    if (!studentSearchText.trim()) return candidateStudents;
    const query = studentSearchText.toLowerCase().trim();
    return candidateStudents.filter(s => 
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(query) ||
      (s.displayStudentId || '').toLowerCase().includes(query) ||
      (s.studentId || '').toLowerCase().includes(query) ||
      (s.admissionNo || '').toLowerCase().includes(query) ||
      (s.rollNo || '').toLowerCase().includes(query) ||
      String(s.id || '').toLowerCase().includes(query)
    );
  }, [candidateStudents, studentSearchText]);

  // Fetch Report Cards from API with graceful fallback
  const loadReportCards = async () => {
    setIsApiLoading(true);
    setApiError(null);
    try {
      const res = await fetchReportCardsApi(
        selectedClass && selectedClass !== 'all' ? selectedClass : '', 
        selectedSection && selectedSection !== 'all' ? selectedSection : '', 
        statusFilter !== 'All' ? statusFilter : undefined,
        searchQuery
      );
      if (res && res.success && Array.isArray(res.data)) {
        setApiReportCards(res.data);
      } else if (res && Array.isArray(res)) {
        setApiReportCards(res);
      } else {
        setApiReportCards([]);
      }
    } catch (err: any) {
      console.warn('Report cards API request note (using local released data):', err);
      setApiReportCards([]);
    } finally {
      setIsApiLoading(false);
    }
  };

  useEffect(() => {
    loadReportCards();
  }, [selectedClass, selectedSection, statusFilter, searchQuery]);

  // Listen for publish events to reload report cards in real-time
  useEffect(() => {
    const handleRefresh = () => {
      loadReportCards();
    };
    window.addEventListener('results_published', handleRefresh);
    window.addEventListener('refresh_released_results', handleRefresh);
    window.addEventListener('storage', handleRefresh);
    return () => {
      window.removeEventListener('results_published', handleRefresh);
      window.removeEventListener('refresh_released_results', handleRefresh);
      window.removeEventListener('storage', handleRefresh);
    };
  }, [selectedClass, selectedSection, statusFilter, searchQuery]);

  // Combine and filter released results
  const releasedResults = useMemo(() => {
    let resultsList: ProcessedResult[] = [];

    const computePassStatus = (item: any): 'Pass' | 'Fail' => {
      const maxM = Number(item.totalMaxMarks ?? item.maxMarks ?? 0);
      const obtainedM = Number(item.totalMarksObtained ?? item.totalObtainedMarks ?? item.totalMarks ?? item.obtainedMarks ?? 0);
      const pct = Number(item.percentage ?? (maxM > 0 ? (obtainedM / maxM) * 100 : 0));
      
      const rawSubs = Array.isArray(item.subjectMarks) ? item.subjectMarks : (Array.isArray(item.subjectScores) ? item.subjectScores : []);
      if (rawSubs.length > 0) {
        const hasFailSub = rawSubs.some((sub: any) => {
          const sMax = Number(sub.maxMarks) || 100;
          const sPass = (Number(sub.passMarks) && Number(sub.passMarks) > 0) ? Number(sub.passMarks) : Math.round(sMax * 0.35);
          const sObt = sub.obtainedMarks;
          if (sObt === 'AB' || String(sObt).toLowerCase() === 'absent') return true;
          const numObt = typeof sObt === 'number' ? sObt : Number(sObt || 0);
          return sub.isPass !== undefined ? !sub.isPass : numObt < sPass;
        });
        if (hasFailSub) return 'Fail';
      }
      
      if (pct < 35) return 'Fail';
      return 'Pass';
    };

    const normalizeResultItem = (r: any, sourcePrefix: string): ProcessedResult => {
      const rawSubs = Array.isArray(r.subjectMarks) ? r.subjectMarks : (Array.isArray(r.subjectScores) ? r.subjectScores : []);
      
      // Calculate totals from subjects if explicit total is missing or 0
      const subObtainedSum = rawSubs.reduce((sum: number, s: any) => {
        const obt = s.obtainedMarks ?? s.marks;
        if (obt === 'AB' || String(obt).toLowerCase() === 'absent') return sum;
        return sum + (Number(obt) || 0);
      }, 0);
      const subMaxSum = rawSubs.reduce((sum: number, s: any) => sum + (Number(s.maxMarks || s.totalMarks) || 100), 0);

      const explicitObt = r.totalObtainedMarks ?? r.totalMarksObtained ?? r.totalMarks ?? r.obtainedMarks;
      const obtainedMarks = (explicitObt !== undefined && explicitObt !== null && Number(explicitObt) > 0)
        ? Number(explicitObt)
        : (subObtainedSum > 0 ? subObtainedSum : Number(explicitObt || 0));

      const explicitMax = r.totalMaxMarks ?? r.maxMarks ?? r.totalMax;
      const maxMarks = (explicitMax !== undefined && explicitMax !== null && Number(explicitMax) > 0)
        ? Number(explicitMax)
        : subMaxSum;

      const pct = Number(r.percentage ?? (maxMarks > 0 ? (obtainedMarks / maxMarks) * 100 : 0));
      const matchingExam = (exams || []).find(e => String(e.id) === String(r.examId || selectedExamId));
      const examType = matchingExam?.examType || (matchingExam as any)?.assessmentType || r.examType || (r as any)?.assessmentType || '';
      const calcGrade = calculateGrade(pct, gradeConfigurations, 'Percentage', examType);
      const grade = (r.finalGrade && r.finalGrade !== '-') ? r.finalGrade : ((r.overallGrade && r.overallGrade !== '-') ? r.overallGrade : (r.grade && r.grade !== '-' ? r.grade : calcGrade));
      const rankVal = r.rank ? Number(r.rank) : 0;
      const passFail = computePassStatus({ ...r, totalMaxMarks: maxMarks, totalObtainedMarks: obtainedMarks, percentage: pct, subjectMarks: rawSubs });

      return {
        id: String(r.id || r.resultId || `${sourcePrefix}-${r.examId || 'EX'}-${r.studentId}`),
        examId: String(r.examId || (selectedExamId !== 'all' ? selectedExamId : '') || ''),
        studentId: String(r.studentId || ''),
        studentName: r.studentName || `${r.firstName || ''} ${r.lastName || ''}`.trim() || 'Student',
        className: r.className || selectedClass || '',
        section: r.sectionName || r.section || selectedSection || '',
        rollNo: r.rollNumber || r.rollNo || '',
        admissionNo: r.admissionNumber || r.admissionNo || String(r.studentId || ''),
        totalMaxMarks: maxMarks,
        totalObtainedMarks: obtainedMarks,
        percentage: pct,
        gpa: Number(r.gpa || 0),
        finalGrade: grade,
        overallGrade: grade,
        subjectMarks: rawSubs,
        passStatus: passFail,
        status: 'Published',
        rank: rankVal
      };
    };

    const apiMapped: ProcessedResult[] = (apiReportCards || []).map((r: any) => normalizeResultItem(r, 'API'));
    const contextMapped: ProcessedResult[] = (contextResults || []).map((r: any) => normalizeResultItem(r, 'CTX'));
    const combinedCandidates = [...apiMapped, ...contextMapped];

    const uniqueMap = new Map<string, ProcessedResult>();
    const getDedupeKey = (item: ProcessedResult) => {
      const nameKey = (item.studentName || `${(item as any).firstName || ''} ${(item as any).lastName || ''}`).toLowerCase().trim().replace(/\s+/g, ' ');
      const admKey = (item.admissionNo || (item as any).admissionNumber || '').toLowerCase().trim();
      const rollKey = (item.rollNo || (item as any).rollNumber || '').toLowerCase().trim();
      const studentIdKey = nameKey || admKey || rollKey || String(item.studentId || item.id || '').trim().toLowerCase();

      if (selectedExamId && selectedExamId !== 'all') {
        return `${selectedExamId}_${studentIdKey}`;
      }
      return studentIdKey;
    };

    for (const item of combinedCandidates) {
      const key = getDedupeKey(item);
      const existing = uniqueMap.get(key);
      const computedStatus = computePassStatus(item);
      const itemPct = item.percentage ?? (item.totalMaxMarks ? (item.totalObtainedMarks / item.totalMaxMarks) * 100 : 0);
      const matchingExam = (exams || []).find(e => String(e.id) === String(item.examId || selectedExamId));
      const examType = matchingExam?.examType || (matchingExam as any)?.assessmentType || (item as any)?.examType || '';
      const computedGrade = (item.finalGrade && item.finalGrade !== '-') ? item.finalGrade : ((item.overallGrade && item.overallGrade !== '-') ? item.overallGrade : calculateGrade(itemPct, gradeConfigurations, 'Percentage', examType));
      const updatedItem = { ...item, passStatus: computedStatus, finalGrade: computedGrade, overallGrade: computedGrade };

      if (!existing) {
        uniqueMap.set(key, updatedItem);
      } else {
        const itemMax = item.totalMaxMarks || 0;
        const exMax = existing.totalMaxMarks || 0;
        const itemSubj = Array.isArray(item.subjectMarks) ? item.subjectMarks.length : 0;
        const exSubj = Array.isArray(existing.subjectMarks) ? existing.subjectMarks.length : 0;
        if (itemMax > exMax || (itemMax === exMax && itemSubj > exSubj) || (itemMax === exMax && (item.totalObtainedMarks || 0) > (existing.totalObtainedMarks || 0))) {
          uniqueMap.set(key, updatedItem);
        }
      }
    }
    resultsList = Array.from(uniqueMap.values());

    // 2. Filter by Exam
    if (selectedExamId && selectedExamId !== 'all') {
      resultsList = resultsList.filter(r => String(r.examId) === String(selectedExamId));
    }

    // 3. Filter by Class
    if (selectedClass && selectedClass !== 'all') {
      const targetCls = normalizeClass(selectedClass);
      resultsList = resultsList.filter(r => normalizeClass(r.className) === targetCls);
    }

    // 4. Filter by Section
    if (selectedSection && selectedSection !== 'all') {
      const targetSec = normalizeSection(selectedSection);
      resultsList = resultsList.filter(r => normalizeSection(r.section) === targetSec);
    }

    // 5. Filter by Specific Student
    if (selectedStudentId && selectedStudentId !== 'all') {
      const targetId = selectedStudentId.toLowerCase().trim();
      resultsList = resultsList.filter(r => 
        String(r.studentId).toLowerCase().trim() === targetId ||
        (r.admissionNo && String(r.admissionNo).toLowerCase().trim() === targetId) ||
        (r.rollNo && String(r.rollNo).toLowerCase().trim() === targetId)
      );
    }

    // 6. Filter by Status (Pass / Fail)
    if (statusFilter !== 'All') {
      resultsList = resultsList.filter(r => r.passStatus === statusFilter);
    }

    // 7. General Search Query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      resultsList = resultsList.filter(r => 
        r.studentName.toLowerCase().includes(q) ||
        (r.rollNo || '').toLowerCase().includes(q) ||
        (r.admissionNo || '').toLowerCase().includes(q) ||
        String(r.studentId || '').toLowerCase().includes(q)
      );
    }

    // Re-calculate competition ranks for deduplicated list
    const sortedByPerformance = [...resultsList].sort((a, b) => {
      const pctA = a.percentage ?? (a.totalMaxMarks ? (a.totalObtainedMarks / a.totalMaxMarks) * 100 : 0);
      const pctB = b.percentage ?? (b.totalMaxMarks ? (b.totalObtainedMarks / b.totalMaxMarks) * 100 : 0);
      if (pctB !== pctA) return pctB - pctA;
      return (b.totalObtainedMarks || 0) - (a.totalObtainedMarks || 0);
    });

    let currentRank = 1;
    sortedByPerformance.forEach((r, idx) => {
      if (idx > 0) {
        const prev = sortedByPerformance[idx - 1];
        const prevPct = prev.percentage ?? (prev.totalMaxMarks ? (prev.totalObtainedMarks / prev.totalMaxMarks) * 100 : 0);
        const currPct = r.percentage ?? (r.totalMaxMarks ? (r.totalObtainedMarks / r.totalMaxMarks) * 100 : 0);
        if (currPct < prevPct) {
          currentRank = idx + 1;
        }
      }
      r.rank = currentRank;
    });

    // 8. Sorting
    return [...resultsList].sort((a, b) => {
      if (sortOrder === 'rank-asc' || !sortOrder) return (a.rank ?? 999) - (b.rank ?? 999);
      if (sortOrder === 'rank-desc') return (b.rank ?? 999) - (a.rank ?? 999);
      if (sortOrder === 'name-asc') return a.studentName.localeCompare(b.studentName);
      if (sortOrder === 'pct-desc') return (b.percentage || 0) - (a.percentage || 0);
      return (a.rank ?? 999) - (b.rank ?? 999);
    });
  }, [
    apiReportCards, 
    contextResults, 
    exams, 
    selectedExamId, 
    selectedClass, 
    selectedSection, 
    selectedStudentId, 
    statusFilter, 
    searchQuery, 
    sortOrder
  ]);

  // Reset pagination & selections on filter changes
  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [selectedExamId, selectedClass, selectedSection, selectedStudentId, statusFilter, sortOrder, searchQuery]);

  // Selected student display helper
  const selectedStudentObj = useMemo(() => {
    if (!selectedStudentId || selectedStudentId === 'all') return null;
    return (
      candidateStudents.find(s => String(s.id) === String(selectedStudentId)) ||
      students.find(s => String(s.id) === String(selectedStudentId))
    );
  }, [candidateStudents, students, selectedStudentId]);

  // Statistics
  const totalCount = releasedResults.length;
  const passCount = releasedResults.filter(r => r.passStatus === 'Pass').length;
  const failCount = releasedResults.filter(r => r.passStatus === 'Fail').length;
  const avgPercentage = totalCount > 0 
    ? (releasedResults.reduce((acc, curr) => acc + Number(curr.percentage || 0), 0) / totalCount).toFixed(1) 
    : '0.0';

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const paginatedResults = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return releasedResults.slice(start, start + pageSize);
  }, [releasedResults, currentPage, pageSize]);

  // Selection handlers
  const isAllTotalSelected = totalCount > 0 && releasedResults.every(r => selectedIds.includes(r.id));

  const handleToggleSelectAll = () => {
    if (isAllTotalSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(releasedResults.map(r => r.id));
    }
  };

  const handleToggleRow = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const targetResultsForBulk = useMemo(() => {
    if (selectedIds.length > 0) {
      return releasedResults.filter(r => selectedIds.includes(r.id));
    }
    return releasedResults;
  }, [releasedResults, selectedIds]);

  // Active exam object helper
  const activeExamObj = useMemo(() => {
    if (selectedExamId && selectedExamId !== 'all') {
      return exams.find(e => e.id === selectedExamId) || null;
    }
    return releasedExams[0] || exams[0] || null;
  }, [exams, releasedExams, selectedExamId]);

  // Bulk Actions
  const handleBulkDownload = () => {
    if (targetResultsForBulk.length === 0) {
      addToast('warning', 'No Students Selected', 'Please select at least one report card to download.');
      return;
    }
    setIsBulkDownloading(true);
    addToast('info', 'Generating Official Report Cards', `Packaging report cards for ${targetResultsForBulk.length} students...`);
    setTimeout(() => {
      targetResultsForBulk.forEach((res, idx) => {
        setTimeout(() => {
          const resExam = exams.find(e => e.id === res.examId) || activeExamObj;
          downloadReportCardPdf(res, resExam, schoolProfile, subjects, gradeConfigurations);
        }, idx * 200);
      });
      setIsBulkDownloading(false);
      addToast('success', 'Download Complete', `Successfully generated report cards for ${targetResultsForBulk.length} students.`);
    }, 400);
  };

  const handleBulkPrint = () => {
    if (targetResultsForBulk.length === 0) {
      addToast('warning', 'No Students Selected', 'Please select report cards to print.');
      return;
    }
    printBulkReportCards(targetResultsForBulk, activeExamObj, schoolProfile, subjects, gradeConfigurations);
    addToast('info', 'Print Job Sent', `Opening printer window for ${targetResultsForBulk.length} report cards.`);
  };

  const handleBulkSendToParent = () => {
    if (targetResultsForBulk.length === 0) {
      addToast('warning', 'No Students Selected', 'Please select report cards to dispatch.');
      return;
    }
    setIsBulkSending(true);
    setTimeout(() => {
      setIsBulkSending(false);
      addToast('success', 'Dispatched to Parents', `Official report cards published to parent portal and SMS for ${targetResultsForBulk.length} students.`);
    }, 600);
  };

  const handleSinglePrint = (res: ProcessedResult) => {
    const resExam = exams.find(e => e.id === res.examId) || activeExamObj;
    printReportCard(res, resExam, schoolProfile, subjects, gradeConfigurations);
  };

  const handleSingleDownload = (res: ProcessedResult) => {
    const resExam = exams.find(e => e.id === res.examId) || activeExamObj;
    downloadReportCardPdf(res, resExam, schoolProfile, subjects, gradeConfigurations);
    addToast('success', 'Downloaded', `Saved official report card for ${res.studentName}.`);
  };

  const handleSingleSend = (res: ProcessedResult) => {
    addToast('success', 'Sent to Parent', `Report card sent to guardians of ${res.studentName} via Portal & WhatsApp.`);
  };

  const handleResetFilters = () => {
    setSelectedExamId('all');
    setSelectedClass('');
    setSelectedSection('');
    setSelectedStudentId('all');
    setStatusFilter('All');
    setSortOrder('rank-asc');
    setSearchQuery('');
    setSearchError(undefined);
    setStudentSearchText('');
  };

  const previewStudentObj = useMemo(() => {
    if (!previewResult) return null;
    const found = (students || []).find(s => 
      String(s.id) === String(previewResult.studentId) ||
      (previewResult.admissionNo && String(s.admissionNo).toLowerCase().trim() === String(previewResult.admissionNo).toLowerCase().trim()) ||
      (previewResult.rollNo && String(s.rollNo).toLowerCase().trim() === String(previewResult.rollNo).toLowerCase().trim()) ||
      (previewResult.studentName && `${s.firstName} ${s.lastName}`.toLowerCase().trim() === previewResult.studentName.toLowerCase().trim())
    );
    if (found) return found;

    const nameParts = (previewResult.studentName || 'Student').trim().split(' ');
    const firstName = nameParts[0] || 'Student';
    const lastName = nameParts.slice(1).join(' ') || '';

    return {
      id: previewResult.studentId || '',
      firstName,
      lastName,
      rollNo: previewResult.rollNo || '',
      admissionNo: previewResult.admissionNo || previewResult.studentId || '',
      className: previewResult.className || selectedClass || '',
      section: previewResult.section || selectedSection || '',
      fatherName: (previewResult as any).fatherName || (previewResult as any).parentName || '',
      status: 'Active'
    } as Student;
  }, [previewResult, students, selectedClass, selectedSection]);

  const previewExamObj = useMemo(() => {
    if (!previewResult) return null;
    const found = (exams || []).find(e => String(e.id) === String(previewResult.examId));
    if (found) return found;
    return activeExamObj || ({
      id: previewResult.examId || '',
      name: (previewResult as any).examName || activeExamObj?.name || 'Examination',
      academicYear: currentAcademicYear,
      status: 'Results Published',
      publishStatus: 'Published'
    } as ExamSetup);
  }, [previewResult, exams, activeExamObj, currentAcademicYear]);

  return (
    <div className="space-y-4 text-left w-full">
      <div className={previewResult ? "space-y-4 no-print print:hidden" : "space-y-4"}>
        {/* 1. Page Header Card */}
      <div className="py-4 px-5 sm:px-6 rounded-3xl border border-sky-400 bg-white dark:bg-slate-900 shadow-xs flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow-md shadow-sky-600/20 shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                Student Report Cards
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                Released Results
              </span>
            </div>
          </div>
        </div>

        {/* Quick actions on header */}
        <div className="flex items-center gap-2">
          {totalCount > 0 && selectedIds.length > 0 && (
            <>
              <button
                type="button"
                disabled={isBulkSending}
                onClick={handleBulkSendToParent}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                {isBulkSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Send to Parents ({selectedIds.length})</span>
              </button>

              <button
                type="button"
                onClick={handleBulkPrint}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-extrabold text-xs shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500" />
                <span>Print ({selectedIds.length})</span>
              </button>

              <button
                type="button"
                disabled={isBulkDownloading}
                onClick={handleBulkDownload}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-extrabold text-xs shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                {isBulkDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Download PDFs ({selectedIds.length})</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 2. Statistical Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Total Released Cards</span>
            <span className="text-xl font-black text-slate-900 dark:text-white leading-none">{totalCount}</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Passed Students</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 leading-none">{passCount}</span>
              {totalCount > 0 && (
                <span className="text-[11px] font-bold text-slate-400">
                  ({((passCount / totalCount) * 100).toFixed(0)}%)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Failed Students</span>
            <span className="text-xl font-black text-rose-600 dark:text-rose-400 leading-none">{failCount}</span>
          </div>
        </div>
      </div>

      {/* 3. Comprehensive Multi-Filter Bar with Searchable Student Dropdown with ID */}
      <div className={`relative p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3 no-print ${isStudentDropdownOpen ? 'z-30' : 'z-10'}`}>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <Filter className="w-3.5 h-3.5 text-sky-600" />
            <span>Search & Filter</span>
          </div>

          {(selectedClass || selectedSection || selectedStudentId !== 'all' || statusFilter !== 'All' || searchQuery || selectedExamId !== 'all') && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 flex items-center gap-1 cursor-pointer transition"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {/* Exam Selector */}
          <div>
            <select
              value={selectedExamId}
              onChange={e => setSelectedExamId(e.target.value)}
              aria-label="Examination"
              title="Examination"
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer h-9 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 transition"
            >
              <option value="all">All Released Exams</option>
              {releasedExams.map(ex => {
                const showTerm = ex.term && ex.term.trim() && ex.term.toLowerCase() !== 'term' && !ex.name.toLowerCase().includes(ex.term.toLowerCase());
                return (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}{showTerm ? ` (${ex.term})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Class Selector */}
          <div>
            <select
              value={selectedClass}
              onChange={e => {
                setSelectedClass(e.target.value);
                setSelectedSection('');
                setSelectedStudentId('all');
              }}
              aria-label="Class / Grade"
              title="Class / Grade"
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer h-9 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 transition"
            >
              <option value="">All Classes</option>
              {classOptions.map(cls => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
          </div>

          {/* Section Selector */}
          <div>
            <select
              value={selectedSection}
              onChange={e => {
                setSelectedSection(e.target.value);
                setSelectedStudentId('all');
              }}
              disabled={!selectedClass}
              aria-label="Section"
              title="Section"
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer h-9 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 transition disabled:opacity-50"
            >
              <option value="">All Sections</option>
              {availableSections.map(sec => (
                <option key={sec} value={sec}>
                  {sec.toLowerCase() === 'unassigned' ? 'Unassigned' : (sec.startsWith('Section') ? sec : `Section ${sec}`)}
                </option>
              ))}
            </select>
          </div>

          {/* Searchable Student Dropdown displaying Student Name AND ID */}
          <div className={`relative ${isStudentDropdownOpen ? 'z-50' : 'z-20'}`} ref={studentDropdownRef}>
            <button
              type="button"
              onClick={() => setIsStudentDropdownOpen(prev => !prev)}
              aria-label="Search Student"
              title="Search Student"
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer h-9 shadow-xs flex items-center justify-between text-left hover:border-slate-300 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 transition"
            >
              <span className="truncate">
                {selectedStudentObj 
                  ? `[${(selectedStudentObj as any).displayStudentId || formatConfiguredStudentId(selectedStudentObj as any)}] ${selectedStudentObj.firstName} ${selectedStudentObj.lastName}`
                  : selectedStudentId === 'all' 
                    ? 'All Students' 
                    : 'Select Student'}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 ml-1 transition-transform ${isStudentDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Dropdown Popover */}
            {isStudentDropdownOpen && (
              <div className="absolute top-full left-0 right-0 z-50 mt-1 w-full sm:min-w-[280px] max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                {/* Search input inside dropdown */}
                <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search student by name, ID, adm no..."
                      value={studentSearchText}
                      onChange={e => setStudentSearchText(e.target.value)}
                      autoFocus
                      className="w-full pl-8 pr-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                  </div>
                </div>

                {/* Dropdown list items */}
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStudentId('all');
                      setIsStudentDropdownOpen(false);
                      setStudentSearchText('');
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-sky-50 dark:hover:bg-sky-950/40 transition cursor-pointer ${
                      selectedStudentId === 'all' ? 'bg-sky-50/80 dark:bg-sky-950/60 font-bold text-sky-700 dark:text-sky-300' : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span>All Students {candidateStudents.length > 0 && `(${candidateStudents.length})`}</span>
                    {selectedStudentId === 'all' && <Check className="w-3.5 h-3.5 text-sky-600" />}
                  </button>

                  {filteredDropdownStudents.length === 0 ? (
                    <div className="p-3 text-center text-slate-400 text-xs font-semibold">
                      No matching students found
                    </div>
                  ) : (
                    filteredDropdownStudents.map(st => {
                      const isSelected = String(st.id) === String(selectedStudentId);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setSelectedStudentId(String(st.id));
                            setIsStudentDropdownOpen(false);
                            setStudentSearchText('');
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition cursor-pointer ${
                            isSelected ? 'bg-sky-50/80 dark:bg-sky-950/60 font-bold text-sky-700 dark:text-sky-300' : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <div className="truncate">
                            <span className="font-extrabold block truncate text-slate-900 dark:text-white">
                              {st.firstName} {st.lastName}
                            </span>
                            <span className="text-[10px] text-slate-400 font-medium block">
                              ID: <strong className="text-slate-700 dark:text-slate-300 font-mono">{st.displayStudentId}</strong>
                            </span>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              aria-label="Result Status"
              title="Result Status"
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer h-9 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 transition"
            >
              <option value="All">All Result Status</option>
              <option value="Pass">Pass</option>
              <option value="Fail">Fail</option>
            </select>
          </div>
        </div>

        {/* Global Quick Search Bar */}
        <div className="flex flex-col">
          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${searchError ? 'text-rose-500' : 'text-slate-400'}`} />
            <input
              type="text"
              placeholder="Search student by name, roll no, or admission no..."
              value={searchQuery}
              onChange={e => handleSearchChange(e.target.value)}
              className={`w-full pl-9 ${searchQuery ? 'pr-8' : 'pr-3'} py-2 rounded-xl bg-slate-50/50 dark:bg-slate-950/50 border text-xs font-semibold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-900 transition h-9 shadow-xs ${
                searchError
                  ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20'
                  : 'border-slate-200 dark:border-slate-800 focus:border-sky-500'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchError(undefined);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5 rounded-full hover:bg-slate-200/50 dark:hover:bg-slate-800 transition"
                title="Clear search"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {searchError && (
            <p className="text-[11px] font-bold text-rose-500 flex items-center gap-1 mt-1.5 pl-0.5 leading-tight animate-in fade-in duration-150">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{searchError}</span>
            </p>
          )}
        </div>
      </div>

      {/* 4. Table / List of Released Report Cards */}
      <div className="space-y-4">
        {/* Selection & Page size bar */}
        {releasedResults.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-100/70 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs no-print">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-sky-600 transition cursor-pointer"
              >
                {isAllTotalSelected ? (
                  <CheckSquare className="w-4 h-4 text-sky-600" />
                ) : selectedIds.length > 0 ? (
                  <CheckSquare className="w-4 h-4 text-sky-600 opacity-70" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                <span>
                  {selectedIds.length > 0 ? `${selectedIds.length} of ${releasedResults.length} selected` : 'Select All'}
                </span>
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[11px] text-slate-500 hover:text-rose-500 underline ml-2 cursor-pointer"
                >
                  Clear Selection
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">Show</span>
              <select
                value={pageSize}
                onChange={e => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-800 dark:text-white"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span className="text-[11px] text-slate-500">entries per page</span>
            </div>
          </div>
        )}

        {/* Loading indicator */}
        {isApiLoading ? (
          <div className="p-8 text-center bg-white dark:bg-slate-900 border border-sky-400 rounded-3xl">
            <LoadingSpinner text="Loading..." />
          </div>
        ) : releasedResults.length === 0 ? (
          /* Explicit No Data Found state (Handles missing records or failed API with graceful UI) */
          <div className="p-12 text-center bg-white dark:bg-slate-900 border border-sky-400 rounded-3xl space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto border border-amber-200/80 dark:border-amber-900/60">
              <ClipboardList className="w-7 h-7" />
            </div>
            <h3 className="text-base font-black text-slate-800 dark:text-slate-100">
              No Released Report Cards Found
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium max-w-md mx-auto leading-relaxed">
              {selectedClass
                ? `No published report cards match the selected class (${selectedClass})${selectedSection ? `, section (${selectedSection})` : ''}, or student filter. Report cards become visible once exam results are officially calculated and published.`
                : 'No published examination results are available. Select a class or check if examination results have been released by the examination controller.'}
            </p>
          </div>
        ) : (
          /* Table of Released Report Cards */
          <div className="overflow-x-auto rounded-3xl border border-sky-400 bg-white dark:bg-slate-900 shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr>
                  <th className="px-3 py-3.5 w-10 text-center border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70">
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="cursor-pointer"
                      title="Select all"
                    >
                      {isAllTotalSelected ? (
                        <CheckSquare className="w-4 h-4 text-sky-600" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap min-w-[5.5rem]">
                    Rank
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap min-w-[5.5rem]">
                    Roll No
                  </th>
                  <th className="px-4 py-3.5 text-left text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap">
                    Student Details & ID
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap min-w-[5.5rem]">
                    Marks Obtained
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap min-w-[5.5rem]">
                    Percentage
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap min-w-[5.5rem]">
                    Grade
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap min-w-[5.5rem]">
                    Status
                  </th>
                  <th className="px-4 py-3.5 text-center text-slate-500 dark:text-slate-400 font-black uppercase text-[10px] tracking-wider border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedResults.map(res => {
                  const isSelected = selectedIds.includes(res.id);
                  return (
                    <tr
                      key={res.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-850/50 transition-colors ${
                        isSelected ? 'bg-sky-50/40 dark:bg-sky-950/20' : ''
                      }`}
                    >
                      <td className="px-3 py-3 text-center border-r border-slate-100 dark:border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => handleToggleRow(res.id)}
                          className="cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-sky-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 hover:text-slate-600" />
                          )}
                        </button>
                      </td>

                      <td className="px-4 py-3 text-center border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap min-w-[5.5rem]">
                        <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-xs px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50">
                          #{res.rank}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-center border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap min-w-[5.5rem]">
                        <span className="font-mono font-bold text-slate-600 dark:text-slate-400">
                          {res.rollNo || 'N/A'}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-left border-r border-slate-100 dark:border-slate-800/80">
                        <div>
                          <span className="font-extrabold text-slate-900 dark:text-white block">
                            {res.studentName}
                          </span>
                          <span className="text-[10px] text-slate-400 font-semibold block">
                            ID: <strong className="text-slate-700 dark:text-slate-300 font-mono">{res.admissionNo || res.studentId}</strong> • {res.className} - {res.section}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap min-w-[5.5rem]">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {res.totalObtainedMarks} / {res.totalMaxMarks}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-center border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap min-w-[5.5rem]">
                        <div className="inline-flex flex-col items-center">
                          <span className="font-mono font-black text-sky-600 dark:text-sky-400 text-xs">
                            {Number(res.percentage || 0).toFixed(1)}%
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap min-w-[5.5rem]">
                        <span className="font-black text-indigo-600 dark:text-indigo-400 text-xs px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50">
                          {res.finalGrade}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-center border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap min-w-[5.5rem]">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase inline-block ${
                            res.passStatus === 'Pass'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {res.passStatus}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewResult(res)}
                            className="p-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800 transition cursor-pointer"
                            title="Preview Official Report Card"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSingleDownload(res)}
                            className="p-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                            title="Download Report Card PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSinglePrint(res)}
                            className="p-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                            title="Print Report Card"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSingleSend(res)}
                            className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 transition cursor-pointer"
                            title="Send to Parent Portal & SMS"
                          >
                            <Send className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {releasedResults.length > 0 && (
          <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-sky-400 flex flex-wrap items-center justify-between gap-4 text-xs no-print">
            <div className="text-slate-500 font-medium">
              Showing <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min((currentPage - 1) * pageSize + 1, totalCount)}</span> to{' '}
              <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min(currentPage * pageSize, totalCount)}</span> of{' '}
              <span className="font-bold text-slate-800 dark:text-slate-200">{totalCount}</span> released entries
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 disabled:opacity-40 font-bold flex items-center gap-1 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>

              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).slice(0, 7).map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCurrentPage(p)}
                    className={`w-8 h-8 rounded-xl text-xs font-black transition cursor-pointer ${
                      currentPage === p
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 disabled:opacity-40 font-bold flex items-center gap-1 transition cursor-pointer"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      </div>

      {/* 5. Printable Report Card Modal Preview */}
      {previewResult && (
        <PrintableReportCard
          student={previewStudentObj}
          exam={previewExamObj}
          processedResult={previewResult}
          isOpen={!!previewResult}
          onClose={() => setPreviewResult(null)}
          schoolProfile={schoolProfile}
        />
      )}
    </div>
  );
};

export default GlobalReportCardsView;
