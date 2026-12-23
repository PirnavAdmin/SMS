import React, { useState, useMemo } from 'react';
import { 
  BarChart3, Download, UserCheck, Users, IndianRupee, CalendarCheck, 
  Search, Filter, Printer, RefreshCw, Layers, ShieldCheck, CheckCircle2, ChevronLeft, ChevronRight, Edit3, HelpCircle
} from 'lucide-react';
import { useData } from '../../../../context/DataContext';
import { useAuth } from '../../../../context/AuthContext';
import { ExportButton } from '../../../common/ExportButton';
import { SchoolPrintHeader } from '../../../common/SchoolPrintHeader';
import { formatPhoneNumber } from '../../../../utils/validation';
import { formatDateDDMMYYYY } from '../../../../utils/dateValidation';
import { matchesClassName } from '../../../../utils/classSorter';

export const ReportsView: React.FC = () => {
  const { students, staff, feePayments, examMarks, academicClasses } = useData();
  const { selectedAcademicYear } = useAuth();

  // Dropdown Filter States
  const [selectedModule, setSelectedModule] = useState<string>(''); // Default empty prompt
  const [manualModuleInput, setManualModuleInput] = useState<string>('');
  
  const [selectedClass, setSelectedClass] = useState<string>(''); // Default empty prompt
  const [manualClassInput, setManualClassInput] = useState<string>('');

  const [selectedDepartment, setSelectedDepartment] = useState<string>(''); // Default empty prompt
  const [manualDeptInput, setManualDeptInput] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Active module key
  const activeTab = useMemo(() => {
    if (selectedModule === 'MANUAL') return 'students';
    return selectedModule || 'students';
  }, [selectedModule]);

  // Handle module change and reset irrelevant filter states
  const handleModuleChange = (newModule: string) => {
    setSelectedModule(newModule);
    if (newModule !== 'MANUAL') {
      setManualModuleInput('');
    }
    // Clean up irrelevant filters when switching module to prevent hidden stale filters
    if (newModule === 'students' || newModule === 'fees' || newModule === 'exams') {
      setSelectedDepartment('');
      setManualDeptInput('');
    } else if (newModule === 'staff') {
      setSelectedClass('');
      setManualClassInput('');
    }
  };

  // Determine relevance of class and department filters per selected module
  const isClassFilterRelevant = useMemo(() => {
    if (!selectedModule) return true;
    return selectedModule === 'students' || selectedModule === 'fees' || selectedModule === 'exams' || selectedModule === 'MANUAL';
  }, [selectedModule]);

  const isDeptFilterRelevant = useMemo(() => {
    if (!selectedModule) return true;
    return selectedModule === 'staff' || selectedModule === 'MANUAL';
  }, [selectedModule]);

  // Context-aware search placeholder
  const searchPlaceholder = useMemo(() => {
    switch (selectedModule) {
      case 'students':
        return 'Search by student name, ID, class...';
      case 'staff':
        return 'Search by employee name, ID, department...';
      case 'fees':
        return 'Search by receipt, student name...';
      case 'exams':
        return 'Search by student ID, subject...';
      default:
        return 'Search records by name, ID, or keywords...';
    }
  }, [selectedModule]);

  // Reset page when filters change
  React.useEffect(() => {
    setPage(1);
  }, [selectedModule, selectedClass, selectedDepartment, searchQuery, manualModuleInput, manualClassInput, manualDeptInput]);

  // Effective filter values (handles dropdown selection OR manual input)
  const effectiveClass = selectedClass === 'MANUAL' ? manualClassInput : selectedClass;
  const effectiveDept = selectedDepartment === 'MANUAL' ? manualDeptInput : selectedDepartment;

  // Active query term from search box or manual query input
  const effectiveQuery = (searchQuery || (selectedModule === 'MANUAL' ? manualModuleInput : '')).toLowerCase().trim();

  // Live Auto-Rendering Data Computations
  const totalRevenue = useMemo(() => {
    return (feePayments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }, [feePayments]);

  const activeStudentsCount = useMemo(() => {
    return (students || []).filter(s => s.status === 'Active').length;
  }, [students]);

  const activeStaffCount = useMemo(() => {
    return (staff || []).filter(s => s.status === 'Active' || (s as any).status === 'Active').length;
  }, [staff]);

  // Filtered Student List
  const filteredStudents = useMemo(() => {
    if (!selectedModule && !searchQuery && !manualModuleInput) return [];
    return (students || []).filter(s => {
      const q = effectiveQuery;
      const matchesSearch = !q || `${s.firstName} ${s.lastName} ${s.admissionNo} ${s.className} ${s.id || ''}`.toLowerCase().includes(q);
      const matchesClass = !effectiveClass || effectiveClass === 'All' || matchesClassName(s.className, effectiveClass);
      return matchesSearch && matchesClass;
    });
  }, [students, effectiveQuery, effectiveClass, selectedModule, manualModuleInput, searchQuery]);

  // Filtered Staff List
  const filteredStaff = useMemo(() => {
    if (!selectedModule && !searchQuery && !manualModuleInput) return [];
    return (staff || []).filter(s => {
      const q = effectiveQuery;
      const matchesSearch = !q || `${s.firstName} ${s.lastName} ${s.empId} ${s.department} ${s.designation}`.toLowerCase().includes(q);
      const matchesDept = !effectiveDept || effectiveDept === 'All' || (s.department || '').toLowerCase().includes(effectiveDept.toLowerCase());
      return matchesSearch && matchesDept;
    });
  }, [staff, effectiveQuery, effectiveDept, selectedModule, manualModuleInput, searchQuery]);

  // Filtered Fee Payments (Filters by Academic Class and Search Query)
  const filteredFeePayments = useMemo(() => {
    if (!selectedModule && !searchQuery && !manualModuleInput) return [];
    const q = effectiveQuery;
    return (feePayments || []).filter(p => {
      const matchesSearch = !q || `${p.studentName || ''} ${p.receiptNo || ''} ${p.paymentMode || ''} ${p.feeHeadName || ''} ${p.className || ''}`.toLowerCase().includes(q);
      
      // Resolve class from payment record or look up student
      let paymentClass = p.className || '';
      if (!paymentClass && p.studentId) {
        const matchedStudent = students.find(s => String(s.id) === String(p.studentId) || s.admissionNo === p.admissionNo || s.admissionNo === p.studentId);
        if (matchedStudent) paymentClass = matchedStudent.className;
      }

      const matchesClass = !effectiveClass || effectiveClass === 'All' || matchesClassName(paymentClass, effectiveClass);
      return matchesSearch && matchesClass;
    });
  }, [feePayments, effectiveQuery, effectiveClass, selectedModule, students, manualModuleInput, searchQuery]);

  // Filtered Exam Marks
  const filteredExamMarks = useMemo(() => {
    if (!selectedModule && !searchQuery && !manualModuleInput) return [];
    const q = effectiveQuery;
    return (examMarks || []).filter(m => {
      const matchesSearch = !q || `${m.studentId} ${m.subject} ${m.grade || ''}`.toLowerCase().includes(q);
      const matchesClass = !effectiveClass || effectiveClass === 'All' || matchesClassName((m as any).className, effectiveClass);
      return matchesSearch && matchesClass;
    });
  }, [examMarks, effectiveQuery, effectiveClass, selectedModule, manualModuleInput, searchQuery]);

  // Student map helper for quick lookup
  const studentMap = useMemo(() => {
    const map = new Map<string, any>();
    students.forEach(s => {
      if (s.id) map.set(String(s.id), s);
      if (s.admissionNo) map.set(s.admissionNo, s);
    });
    return map;
  }, [students]);

  // Get active dataset for pagination and export
  const currentDataset = useMemo(() => {
    switch (activeTab) {
      case 'students':
        return filteredStudents.map(s => ({
          ...s,
          phone: formatPhoneNumber(s.fatherPhone || s.phone || (s as any).motherPhone || (s as any).guardianPhone)
        }));
      case 'staff':
        return filteredStaff.map(st => ({
          ...st,
          phone: formatPhoneNumber(st.phone || (st as any).mobileNumber || (st as any).mobile)
        }));
      case 'fees':
        return filteredFeePayments.map(p => ({
          ...p,
          formattedDate: formatDateDDMMYYYY(p.paymentDate || (p as any).date)
        }));
      case 'exams':
        return filteredExamMarks;
      default:
        return [];
    }
  }, [activeTab, filteredStudents, filteredStaff, filteredFeePayments, filteredExamMarks]);

  const [isPrinting, setIsPrinting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(currentDataset.length / pageSize));
  const paginatedData = useMemo(() => {
    if (isPrinting) return currentDataset;
    const start = (page - 1) * pageSize;
    return currentDataset.slice(start, start + pageSize);
  }, [currentDataset, page, pageSize, isPrinting]);

  const handlePrintReport = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
      setIsPrinting(false);
    }, 150);
  };

  const reportTitle = useMemo(() => {
    if (activeTab === 'students') return 'OFFICIAL STUDENT DIRECTORY REPORT';
    if (activeTab === 'staff') return 'FACULTY & STAFF REPORT';
    if (activeTab === 'fees') return 'FINANCIAL FEE LEDGER REPORT';
    if (activeTab === 'exams') return 'ACADEMIC EXAM MARKS REPORT';
    return 'SCHOOL ADMINISTRATIVE MASTER REPORT';
  }, [activeTab]);

  // Compute number of active visible filter columns to layout nicely
  const visibleFilterCount = (isClassFilterRelevant ? 1 : 0) + (isDeptFilterRelevant ? 1 : 0) + 2; // +2 for Module and Search

  return (
    <div id="printable-content" className="printable-area space-y-6 animate-in fade-in text-left">
      
      {/* Official School Header for Print Output */}
      <SchoolPrintHeader
        title={reportTitle}
        subtitle={`Filter: ${effectiveClass && effectiveClass !== 'All' ? `Class ${effectiveClass}` : 'All Classes'}${effectiveDept && effectiveDept !== 'All' ? ` • Dept: ${effectiveDept}` : ''} • Total Records: ${currentDataset.length}`}
        academicYear={selectedAcademicYear}
      />

      {/* Top Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 dark:border-slate-800 bg-gradient-to-r from-sky-50/70 to-white dark:from-slate-900 dark:to-slate-900 px-3.5 py-2.5 print:hidden">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <BarChart3 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#172334] dark:text-white">
              School Administration Reports Hub
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live student, staff, finance, and academic report exports
            </p>
          </div>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handlePrintReport}
            className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer h-[34px]"
          >
            <Printer className="w-3.5 h-3.5" /> Print Report
          </button>

          <ExportButton
            data={currentDataset as any[]}
            filename={`school_admin_report`}
            label="Export Filtered CSV"
          />
        </div>
      </div>

      {/* Real-time KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs print:hidden">
        <div className="flex items-center justify-between rounded-xl border border-sky-100/80 dark:border-slate-800 bg-gradient-to-br from-sky-50/95 via-sky-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Active Students</p>
            <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{activeStudentsCount}</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Students enrolled</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-md shadow-sky-500/20">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-emerald-100/80 dark:border-slate-800 bg-gradient-to-br from-emerald-50/95 via-emerald-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Faculty & Staff</p>
            <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{activeStaffCount}</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Active employees</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-500/20">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-cyan-100/80 dark:border-slate-800 bg-gradient-to-br from-cyan-50/95 via-cyan-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Fee Revenue Collected</p>
            <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">₹{totalRevenue.toLocaleString('en-IN')}</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Total payments</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500 text-white shadow-md shadow-cyan-500/20">
            <IndianRupee className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-amber-100/80 dark:border-slate-800 bg-gradient-to-br from-amber-50/95 via-amber-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Exam Marks Sheets</p>
            <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{examMarks.length}</p>
            <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Recorded entries</p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-md shadow-amber-500/20">
            <CalendarCheck className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* EXPLICIT DROPDOWN FILTERS & SEARCH TOOLBAR */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3 text-xs print:hidden">

        {/* Dynamic Context-Aware Filters Grid (expands to fill row when irrelevant filters are hidden) */}
        <div className={`grid grid-cols-1 md:grid-cols-2 ${visibleFilterCount === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-12'} gap-3 items-end`}>
          
          {/* 1. Report Module Dropdown */}
          <div className={visibleFilterCount === 3 ? 'lg:col-span-1' : 'lg:col-span-3'}>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Report Module <span className="text-rose-500 font-bold ml-0.5">*</span>
            </label>
            <select
              value={selectedModule}
              onChange={e => handleModuleChange(e.target.value)}
              title={
                selectedModule === 'students' ? 'Student Directory Report' :
                selectedModule === 'staff' ? 'Staff HR & Payroll Report' :
                selectedModule === 'fees' ? 'Financial Fee Ledger Report' :
                selectedModule === 'exams' ? 'Academic Exam Marks Report' :
                selectedModule === 'MANUAL' ? 'Custom / Manual Report Entry' :
                '-- Select Report Module --'
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-xs cursor-pointer outline-none focus:border-sky-500 h-[38px] truncate"
            >
              <option value="">-- Select Report Module --</option>
              <option value="students">🎓 Student Directory Report ({students.length})</option>
              <option value="staff">👥 Staff HR & Payroll Report ({staff.length})</option>
              <option value="fees">💳 Financial Fee Ledger Report ({feePayments.length})</option>
              <option value="exams">📝 Academic Exam Marks Report ({examMarks.length})</option>
              <option value="MANUAL">✍️ Custom / Manual Report Entry</option>
            </select>
          </div>

          {/* 2. Academic Class Dropdown (displayed only when relevant to the report type) */}
          {isClassFilterRelevant && (
            <div className={visibleFilterCount === 3 ? 'lg:col-span-1' : 'lg:col-span-3'}>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Academic Class Filter
              </label>
              <select
                value={selectedClass}
                onChange={e => {
                  setSelectedClass(e.target.value);
                  if (e.target.value !== 'MANUAL') setManualClassInput('');
                }}
                title={selectedClass ? `Class: ${selectedClass}` : '-- Select Academic Class --'}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-xs cursor-pointer outline-none focus:border-sky-500 h-[38px] truncate"
              >
                <option value="">-- Select Academic Class --</option>
                <option value="All">All Academic Classes</option>
                {academicClasses.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
                <option value="MANUAL">✍️ Custom / Manual Class Entry</option>
              </select>
            </div>
          )}

          {/* 3. Department / Role Filter (displayed only when relevant to staff or custom) */}
          {isDeptFilterRelevant && (
            <div className={visibleFilterCount === 3 ? 'lg:col-span-1' : 'lg:col-span-3'}>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Department / Category Filter
              </label>
              <select
                value={selectedDepartment}
                onChange={e => {
                  setSelectedDepartment(e.target.value);
                  if (e.target.value !== 'MANUAL') setManualDeptInput('');
                }}
                title={selectedDepartment ? `Department: ${selectedDepartment}` : '-- Select Department --'}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-xs cursor-pointer outline-none focus:border-sky-500 h-[38px] truncate"
              >
                <option value="">-- Select Department --</option>
                <option value="All">All Departments</option>
                <option value="Academics">Academics</option>
                <option value="Administration">Administration</option>
                <option value="Sports">Sports & Physical Ed.</option>
                <option value="Accounts">Accounts & Finance</option>
                <option value="Transport">Transport Cell</option>
                <option value="MANUAL">✍️ Custom / Manual Dept Entry</option>
              </select>
            </div>
          )}

          {/* 4. Search Filtered Records */}
          <div className={visibleFilterCount === 3 ? 'lg:col-span-1' : 'lg:col-span-3'}>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Search Filtered Records
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                title={searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold outline-none focus:border-sky-500 transition h-[38px] text-xs"
              />
            </div>
          </div>

        </div>

        {/* Custom / Manual Input Panel (Issues 1 & 2: Clear labels, placeholders, and guidance) */}
        {(selectedModule === 'MANUAL' || selectedClass === 'MANUAL' || selectedDepartment === 'MANUAL') && (
          <div className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 space-y-2.5 animate-in fade-in">
            <div className="flex items-center gap-1.5 text-sky-700 dark:text-sky-300 font-black text-xs">
              <Edit3 className="w-4 h-4" />
              <span>Custom / Manual Entry Details</span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {selectedModule === 'MANUAL' && (
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    Custom Report Query / Keywords
                  </label>
                  <input
                    type="text"
                    placeholder="Enter custom report title or search keywords..."
                    value={manualModuleInput}
                    onChange={e => setManualModuleInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="text-[10px] text-slate-400">Filters live records across all matching fields.</p>
                </div>
              )}

              {selectedClass === 'MANUAL' && (
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    Manual Academic Class
                  </label>
                  <input
                    type="text"
                    placeholder="Type class name (e.g. Class 10-A)..."
                    value={manualClassInput}
                    onChange={e => setManualClassInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="text-[10px] text-slate-400">Matches any student class with this prefix.</p>
                </div>
              )}

              {selectedDepartment === 'MANUAL' && (
                <div className="space-y-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 text-[11px]">
                    Manual Department
                  </label>
                  <input
                    type="text"
                    placeholder="Type department name (e.g. Transport Cell)..."
                    value={manualDeptInput}
                    onChange={e => setManualDeptInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="text-[10px] text-slate-400">Matches faculty/staff department.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* LIVE DATA TABLE PREVIEW */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-4 space-y-4 text-xs">
        
        {!selectedModule && !searchQuery ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400 flex items-center justify-center mx-auto border border-sky-200 dark:border-sky-800">
              <Filter className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">No Filter Selected</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                Please select a report module & category filter from the dropdowns above or use manual entry to display live matching records.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* 1. STUDENT DIRECTORY REPORT TABLE */}
            {activeTab === 'students' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse table-auto text-xs print:min-w-0">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                      <th className="px-3.5 py-3 whitespace-nowrap w-[16%]">Admission No</th>
                      <th className="px-3.5 py-3 w-[22%]">Student Name</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[16%]">Class & Section</th>
                      <th className="px-3.5 py-3 w-[20%]">Guardian Details</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[14%]">Phone Number</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[12%]">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {paginatedData.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                          No student records found matching the selected filter dropdown or search query.
                        </td>
                      </tr>
                    ) : (
                      (paginatedData as any[]).map(s => (
                        <tr key={s.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-3.5 py-3 font-mono font-bold text-sky-600 whitespace-nowrap">{s.admissionNo}</td>
                          <td className="px-3.5 py-3 font-extrabold text-slate-900 dark:text-white">
                            {s.firstName} {s.lastName}
                          </td>
                          <td className="px-3.5 py-3 font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {s.className} - {s.section || 'A'}
                          </td>
                          <td className="px-3.5 py-3 text-slate-500 dark:text-slate-400">{s.fatherName || s.motherName || 'N/A'}</td>
                          <td className="px-3.5 py-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">{formatPhoneNumber(s.fatherPhone || s.phone || (s as any).motherPhone || (s as any).guardianPhone)}</td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 whitespace-nowrap inline-block print:border-none print:bg-transparent print:p-0 print:text-slate-900 print:text-xs print:font-semibold">
                              {s.status || 'Active'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* 2. STAFF HR REPORT TABLE (Issue 7 & 10: Fluid responsive columns without scrollbar; clean text in print) */}
            {activeTab === 'staff' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse table-auto text-xs print:min-w-0">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                      <th className="px-3.5 py-3 whitespace-nowrap w-[15%]">Emp ID</th>
                      <th className="px-3.5 py-3 w-[22%]">Employee Name</th>
                      <th className="px-3.5 py-3 w-[18%]">Department</th>
                      <th className="px-3.5 py-3 w-[18%]">Designation</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[12%]">Role Type</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[15%]">Contact Phone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {paginatedData.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                          No faculty or staff records found matching the selected filter dropdown or search query.
                        </td>
                      </tr>
                    ) : (
                      (paginatedData as any[]).map(st => (
                        <tr key={st.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-3.5 py-3 font-mono font-bold text-sky-600 whitespace-nowrap">{st.empId || st.id}</td>
                          <td className="px-3.5 py-3 font-extrabold text-slate-900 dark:text-white">
                            {st.firstName} {st.lastName}
                          </td>
                          <td className="px-3.5 py-3 font-bold text-slate-700 dark:text-slate-300">{st.department || 'Academics'}</td>
                          <td className="px-3.5 py-3 text-slate-600 dark:text-slate-300">{st.designation || st.role}</td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 whitespace-nowrap inline-block print:border-none print:bg-transparent print:p-0 print:text-slate-900 print:text-xs print:font-semibold">
                              {st.employeeCategory || (st.role === 'Teacher' ? 'Teaching' : 'Staff')}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">{formatPhoneNumber(st.phone || (st as any).mobileNumber || (st as any).mobile)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* 3. FINANCIAL FEE LEDGER REPORT TABLE (Issue 3: Filter by class, display student class, format payment date) */}
            {activeTab === 'fees' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse table-auto text-xs print:min-w-0">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                      <th className="px-3.5 py-3 whitespace-nowrap w-[16%]">Receipt No</th>
                      <th className="px-3.5 py-3 w-[24%]">Student Name & Class</th>
                      <th className="px-3.5 py-3 w-[18%]">Fee Category</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[14%]">Amount Paid</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[14%]">Payment Mode</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[14%]">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {paginatedData.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                          No financial fee transactions matching the selected filter dropdown or search query.
                        </td>
                      </tr>
                    ) : (
                      (paginatedData as any[]).map(p => {
                        const studentObj = studentMap.get(String(p.studentId)) || studentMap.get(p.admissionNo);
                        const displayClass = p.className || studentObj?.className || '';
                        const displaySection = studentObj?.section ? ` - ${studentObj.section}` : '';

                        return (
                          <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="px-3.5 py-3 font-mono font-bold text-sky-600 whitespace-nowrap">{p.receiptNo || p.id}</td>
                            <td className="px-3.5 py-3">
                              <p className="font-extrabold text-slate-900 dark:text-white">{p.studentName || 'Student'}</p>
                              {displayClass && (
                                <p className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold mt-0.5">
                                  Class: {displayClass}{displaySection}
                                </p>
                              )}
                            </td>
                            <td className="px-3.5 py-3 font-bold text-slate-700 dark:text-slate-300">{p.feeHeadName || p.category || 'Tuition Fee'}</td>
                            <td className="px-3.5 py-3 font-mono font-black text-emerald-600 whitespace-nowrap">₹{Number(p.amount || 0).toLocaleString('en-IN')}</td>
                            <td className="px-3.5 py-3 font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">{p.paymentMode || 'Online'}</td>
                            <td className="px-3.5 py-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {formatDateDDMMYYYY(p.paymentDate || (p as any).date)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* 4. ACADEMIC EXAM MARKS REPORT TABLE */}
            {activeTab === 'exams' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse table-auto text-xs print:min-w-0">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                      <th className="px-3.5 py-3 whitespace-nowrap w-[15%]">Student ID</th>
                      <th className="px-3.5 py-3 w-[25%]">Exam / Subject</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[15%]">Marks Obtained</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[15%]">Total Marks</th>
                      <th className="px-3.5 py-3 whitespace-nowrap w-[15%]">Grade</th>
                      <th className="px-3.5 py-3 w-[15%]">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {paginatedData.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                          No academic exam marks sheets matching the selected filter dropdown or search query.
                        </td>
                      </tr>
                    ) : (
                      (paginatedData as any[]).map(m => (
                        <tr key={m.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-3.5 py-3 font-mono font-bold text-sky-600 whitespace-nowrap">{m.studentId}</td>
                          <td className="px-3.5 py-3 font-extrabold text-slate-900 dark:text-white">{m.subject}</td>
                          <td className="px-3.5 py-3 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">{m.marksObtained}</td>
                          <td className="px-3.5 py-3 font-mono text-slate-500 whitespace-nowrap">{m.totalMarks}</td>
                          <td className="px-3.5 py-3 font-bold text-emerald-600 whitespace-nowrap">{m.grade || 'A1'}</td>
                          <td className="px-3.5 py-3 text-slate-500">{m.remarks || 'Evaluated'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* PAGINATION FOOTER */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs print:hidden">
                <span className="text-slate-500 font-medium">
                  Showing <span className="font-bold text-slate-900 dark:text-white">{Math.min((page - 1) * pageSize + 1, currentDataset.length)}</span> to{' '}
                  <span className="font-bold text-slate-900 dark:text-white">{Math.min(page * pageSize, currentDataset.length)}</span> of{' '}
                  <span className="font-bold text-slate-900 dark:text-white">{currentDataset.length}</span> records
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer flex items-center gap-1 font-bold text-xs shadow-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Prev
                  </button>

                  <span className="px-3 py-1.5 font-bold text-slate-700 dark:text-slate-300">
                    Page {page} of {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer flex items-center gap-1 font-bold text-xs shadow-xs"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  );
};
