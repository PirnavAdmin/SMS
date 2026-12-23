import React, { useState, useMemo, useEffect } from 'react';
import {
  GraduationCap, Award, BookOpen, CheckCircle2, AlertTriangle,
  Plus, Search, Filter, Download, Printer, UserCheck, Users, FileText,
  MapPin, Sparkles, Star, ChevronRight, X, Eye, Edit, Trash2,
  FileCheck, ShieldCheck, Check, Layers, BarChart3, TrendingUp, HelpCircle,
  Megaphone, ExternalLink, Send, SlidersHorizontal, RefreshCw
} from 'lucide-react';
import { useData } from '../../../../context/DataContext';
import { useToast } from '../../../../context/ToastContext';
import { useAuth } from '../../../../context/AuthContext';
import { ConfirmModal } from '../../../common/ConfirmModal';
import { Pagination } from '../../../common/Pagination';
import { exportToExcel } from '../../../../utils/excelExport';
import { getInitialsAvatar, resolveMediaUrl } from '../../../../utils/mediaUtils';
import {
  isAssessmentVisibleToUser,
  isStaffIdMatch,
  isTrainingManagerRole,
  isWorkshopVisibleToUser,
  resolveCurrentUserStaffIds,
} from '../../../../utils/trainingAccess';
import {
  WorkshopTraining, EmployeeAssessment, IssuedCertificate,
  TrainingCategory, AssessmentType, AssessmentCategory, AssessmentMode, TrainingParticipant, AssessmentResult, Staff
} from '../../../../types';

export const TrainingContainerView: React.FC = () => {
  const {
    staff, workshops, addWorkshop, updateWorkshop, deleteWorkshop, markWorkshopAttendance, submitWorkshopFeedback,
    employeeAssessments, addAssessment, updateAssessment, deleteAssessment, saveAssessmentResults,
    issuedCertificates, issueCertificate, reissueCertificate, logActivity, fetchFacultyTrainingData,
    branches = []
  } = useData();

  useEffect(() => {
    if (fetchFacultyTrainingData) {
      fetchFacultyTrainingData();
    }
  }, []);

  const { addToast } = useToast();
  const { user, role, selectedBranch } = useAuth();
  const defaultBranch = selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches'
    ? selectedBranch
    : ((branches?.[0]?.name || (branches?.[0] as any)?.branchName || '') as string);
  const canManageTraining = isTrainingManagerRole(user?.role || role);

  // Active Sub-Tab: 'dashboard' | 'workshops' | 'assessments' | 'certificates' | 'reports' | 'profile-view'
  const [activeTab, setActiveTab] = useState<'dashboard' | 'workshops' | 'assessments' | 'certificates' | 'reports' | 'profile-view'>(() => {
    try {
      const target = sessionStorage.getItem('training_target_tab');
      if (target === 'workshops' || target === 'assessments' || target === 'certificates' || target === 'reports' || target === 'profile-view' || target === 'dashboard') {
        sessionStorage.removeItem('training_target_tab');
        return target;
      }
    } catch { }
    return 'dashboard';
  });

  useEffect(() => {
    try {
      localStorage.removeItem('training_active_tab');
    } catch { }
    const handleOpenTab = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === 'workshops' || detail === 'assessments' || detail === 'certificates' || detail === 'reports' || detail === 'profile-view' || detail === 'dashboard') {
        setActiveTab(detail);
        try {
          sessionStorage.removeItem('training_target_tab');
        } catch { }
      }
    };
    window.addEventListener('open_training_tab', handleOpenTab);
    return () => window.removeEventListener('open_training_tab', handleOpenTab);
  }, []);

  const currentUserIdentity = useMemo(
    () => resolveCurrentUserStaffIds(user, staff),
    [user, staff]
  );

  // Role-scoped datasets: managers see all; individual staff/teachers see only their assigned/role-targeted programs
  const visibleWorkshops = useMemo(() => {
    if (canManageTraining) return workshops;
    return workshops.filter(w => isWorkshopVisibleToUser(w, user, user?.role || role, staff));
  }, [canManageTraining, workshops, user, role, staff]);

  const visibleAssessments = useMemo(() => {
    if (canManageTraining) return employeeAssessments;
    return employeeAssessments.filter(a => isAssessmentVisibleToUser(a, user, user?.role || role, staff));
  }, [canManageTraining, employeeAssessments, user, role, staff]);

  const visibleCertificates = useMemo(() => {
    if (canManageTraining) return issuedCertificates;
    return issuedCertificates.filter(c => {
      if (currentUserIdentity.staffId && isStaffIdMatch(c.employeeId, currentUserIdentity.staffId)) {
        return true;
      }
      const nameLower = currentUserIdentity.fullName.toLowerCase();
      return Boolean(nameLower && String(c.employeeName || '').trim().toLowerCase() === nameLower);
    });
  }, [canManageTraining, issuedCertificates, currentUserIdentity]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');

  // Selected Employee & Staff Type Filter for Profile Professional Development View
  const [profileStaffTypeFilter, setProfileStaffTypeFilter] = useState<'All' | 'Teaching Staff' | 'Non-Teaching Staff'>('All');
  const [profileSearchQuery, setProfileSearchQuery] = useState('');
  const [profileDepartmentFilter, setProfileDepartmentFilter] = useState('All');
  const [profileCurrentPage, setProfileCurrentPage] = useState(1);
  const [profilePageSize, setProfilePageSize] = useState(10);
  const [selectedStaffForPortfolio, setSelectedStaffForPortfolio] = useState<Staff | null>(null);

  // Modals
  const [isAddWorkshopModalOpen, setIsAddWorkshopModalOpen] = useState(false);
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [selectedWorkshopForAttendance, setSelectedWorkshopForAttendance] = useState<WorkshopTraining | null>(null);

  const [isAddAssessmentModalOpen, setIsAddAssessmentModalOpen] = useState(false);
  const [isEvaluateModalOpen, setIsEvaluateModalOpen] = useState(false);
  const [selectedAssessmentForEvaluation, setSelectedAssessmentForEvaluation] = useState<EmployeeAssessment | null>(null);

  const [selectedCertificateForPreview, setSelectedCertificateForPreview] = useState<IssuedCertificate | null>(null);

  // Delete Confirmation States
  const [deletingWorkshop, setDeletingWorkshop] = useState<WorkshopTraining | null>(null);
  const [deletingAssessment, setDeletingAssessment] = useState<EmployeeAssessment | null>(null);

  // Workshop Form State
  const [workshopForm, setWorkshopForm] = useState({
    workshopName: '',
    category: '' as any,
    type: 'Internal' as 'Internal' | 'External',
    trainerName: '',
    organization: '',
    branch: (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || defaultBranch,
    department: '',
    applicableDesignation: '',
    venue: '',
    startDate: '',
    endDate: '',
    startTime: '',
    endTime: '',
    capacity: '' as any,
    description: '',
    targetRoleType: '' as any
  });

  const handleOpenCreateWorkshopModal = () => {
    setWorkshopForm({
      workshopName: '',
      category: '' as any,
      type: 'Internal',
      trainerName: '',
      organization: '',
      branch: (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || defaultBranch,
      department: '',
      applicableDesignation: '',
      venue: '',
      startDate: '',
      endDate: '',
      startTime: '',
      endTime: '',
      capacity: '' as any,
      description: '',
      targetRoleType: '' as any
    });
    setSelectedEmployeeIds([]);
    setIsAddWorkshopModalOpen(true);
  };

  // Participant Filter for Workshop Creation
  const [participantFilters, setParticipantFilters] = useState({
    branch: 'All',
    department: 'All',
    designation: 'All',
    subject: 'All'
  });
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);

  // 2-Step Assessment Scheduling Wizard State
  const [assessmentWizardStep, setAssessmentWizardStep] = useState<1 | 2>(1);

  const [wizardStep1, setWizardStep1] = useState<{
    assessmentName: string;
    assessmentType: any;
    category: any;
    description: string;
    totalMarks: number | '';
    passingMarks: number | '';
    gradingScheme: any;
    instructions: string;
  }>({
    assessmentName: '',
    assessmentType: '',
    category: '',
    description: '',
    totalMarks: '',
    passingMarks: '',
    gradingScheme: '',
    instructions: ''
  });

  const [wizardStep2, setWizardStep2] = useState({
    targetEmployeeType: '',
    academicYear: '2025-2026',
    branch: (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || defaultBranch,
    department: 'All',
    designation: 'All',
    subject: 'All',
    employmentType: 'Permanent',
    experienceRange: 'All',
    assessmentDate: '',
    startTime: '',
    endTime: '',
    venue: '',
    mode: 'Offline' as AssessmentMode,
    evaluatorName: '',
    coEvaluatorName: '',
    options: {
      notifyParticipants: false,
      addToCalendar: false,
      allowReassessment: false,
      publishImmediately: false,
      generateCertificatesOnCompletion: false
    }
  });

  const handleOpenCreateAssessmentModal = () => {
    setWizardStep1({
      assessmentName: '',
      assessmentType: '',
      category: '',
      description: '',
      totalMarks: '',
      passingMarks: '',
      gradingScheme: '',
      instructions: ''
    });
    setWizardStep2({
      targetEmployeeType: '',
      academicYear: '2025-2026',
      branch: (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || defaultBranch,
      department: 'All',
      designation: 'All',
      subject: 'All',
      employmentType: 'Permanent',
      experienceRange: 'All',
      assessmentDate: '',
      startTime: '',
      endTime: '',
      venue: '',
      mode: 'Offline',
      evaluatorName: '',
      coEvaluatorName: '',
      options: {
        notifyParticipants: true,
        addToCalendar: true,
        allowReassessment: false,
        publishImmediately: true,
        generateCertificatesOnCompletion: true
      }
    });
    setSelectedAssessmentCandidateIds([]);
    setAssessmentWizardStep(1);
    setIsAddAssessmentModalOpen(true);
  };

  const [assessmentCandidateSearch, setAssessmentCandidateSearch] = useState('');
  const [selectedAssessmentCandidateIds, setSelectedAssessmentCandidateIds] = useState<string[]>([]);

  const availableDepartments = useMemo(() => {
    const depts = new Set<string>();
    staff.forEach(s => { if (s.department) depts.add(s.department); });
    return Array.from(depts);
  }, [staff]);

  const availableDesignations = useMemo(() => {
    const desigs = new Set<string>();
    staff.forEach(s => { if (s.designation) desigs.add(s.designation); });
    return Array.from(desigs);
  }, [staff]);

  // Matching Candidates for Assessment Wizard Step 2
  const matchingAssessmentCandidates = useMemo(() => {
    const list = staff.filter(s => {
      const isTeacherRole = s.role === 'Teacher' || s.role === 'Teaching' || (s as any).employeeType === 'Teaching Staff' ||
        (s.department || '').toLowerCase().includes('teach') || (s.department || '').toLowerCase().includes('academic') ||
        (s.designation || '').toLowerCase().includes('teacher') || (s.designation || '').toLowerCase().includes('faculty') ||
        !s.role;

      const matchesRole = (wizardStep2.targetEmployeeType as string) === 'Both' || (wizardStep2.targetEmployeeType as string) === 'All Staff' ||
        (wizardStep2.targetEmployeeType === 'Teaching Staff' ? isTeacherRole : !isTeacherRole);

      const matchesBranch = wizardStep2.branch === 'All' || wizardStep2.branch === 'All Branches' || !s.branch || s.branch === 'All Branches' ||
        s.branch.toLowerCase() === wizardStep2.branch.toLowerCase();

      const matchesDept = wizardStep2.department === 'All' || wizardStep2.department === 'All Departments' || !wizardStep2.department ||
        (wizardStep2.department === 'Academics' ? (isTeacherRole || s.department === 'Academics' || s.department === 'Teaching' || s.department === 'Science' || s.department === 'Mathematics' || s.department === 'English') : (s.department?.toLowerCase() === wizardStep2.department?.toLowerCase()));

      const matchesDesig = wizardStep2.designation === 'All' || wizardStep2.designation === 'All Designations' || !wizardStep2.designation ||
        (s.designation?.toLowerCase() === wizardStep2.designation?.toLowerCase());

      const staffSubject = (s as any).subject || s.qualification || '';
      const matchesSubject = wizardStep2.subject === 'All' || !staffSubject || staffSubject.toLowerCase() === wizardStep2.subject.toLowerCase();
      const matchesSearch = `${s.firstName} ${s.lastName} ${s.department} ${s.designation} ${s.id}`.toLowerCase().includes(assessmentCandidateSearch.toLowerCase());

      return matchesRole && matchesBranch && matchesDept && matchesDesig && matchesSubject && matchesSearch;
    });
    return list.length > 0 ? list : staff;
  }, [staff, wizardStep2, assessmentCandidateSearch]);

  // Candidate selection is controlled manually by the user or Select All dropdown
  // Evaluation Form Results State
  const [evaluationScores, setEvaluationScores] = useState<Record<string, { marksObtained: number | ''; remarks: string }>>({});

  // ==========================================
  // FILTERED DATASETS
  // ==========================================
  const filteredWorkshops = useMemo(() => {
    return visibleWorkshops.filter(w => {
      const matchesSearch = w.workshopName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        w.trainerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        w.category.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesDept = departmentFilter === 'All' || departmentFilter === 'All Departments' || w.department === departmentFilter || !w.department;
      return matchesSearch && matchesDept;
    });
  }, [visibleWorkshops, searchQuery, departmentFilter]);

  const filteredAssessments = useMemo(() => {
    return visibleAssessments.filter(a => {
      const matchesSearch = a.assessmentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.assessmentType.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesDept = departmentFilter === 'All' || departmentFilter === 'All Departments' || a.department === departmentFilter;
      return matchesSearch && matchesDept;
    });
  }, [visibleAssessments, searchQuery, departmentFilter]);

  const filteredCertificates = useMemo(() => {
    return visibleCertificates.filter(c => {
      const matchesSearch = c.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.programName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.certificateNumber.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesSearch;
    });
  }, [visibleCertificates, searchQuery]);

  // Compute Dashboard Metrics
  const metrics = useMemo(() => {
    const upcomingWorkshops = visibleWorkshops.filter(w => w.status === 'Scheduled').length;
    const upcomingAssessments = visibleAssessments.filter(a => a.status === 'Scheduled').length;
    const ongoingPrograms = visibleWorkshops.filter(w => w.status === 'Ongoing').length;
    const completedPrograms = visibleWorkshops.filter(w => w.status === 'Completed').length;
    const totalParticipantsCount = visibleWorkshops.reduce((acc, w) => acc + w.participants.length, 0);
    const totalCertificates = visibleCertificates.length;
    const pendingAssessments = visibleAssessments.filter(a => a.status === 'Scheduled' || a.status === 'In Progress').length;

    // Average Assessment Score
    let totalPctSum = 0;
    let totalResultsCount = 0;
    visibleAssessments.forEach(a => {
      a.results.forEach(r => {
        if (!canManageTraining && currentUserIdentity.staffId && !isStaffIdMatch(r.employeeId, currentUserIdentity.staffId)) {
          return;
        }
        totalPctSum += r.percentage;
        totalResultsCount++;
      });
    });
    const avgScore = totalResultsCount > 0 ? Math.round(totalPctSum / totalResultsCount) : 0;

    return {
      upcomingWorkshops, upcomingAssessments, ongoingPrograms, completedPrograms,
      totalParticipantsCount, totalCertificates, pendingAssessments, avgScore
    };
  }, [visibleWorkshops, visibleAssessments, visibleCertificates, canManageTraining, currentUserIdentity]);

  // Matching Employee Selection List
  const candidateEmployees = useMemo(() => {
    const list = staff.filter(s => {
      const isTeacherRole = s.role === 'Teacher' || s.role === 'Teaching' || (s as any).employeeType === 'Teaching Staff' ||
        (s.department || '').toLowerCase().includes('teach') || (s.department || '').toLowerCase().includes('academic') ||
        (s.designation || '').toLowerCase().includes('teacher') || (s.designation || '').toLowerCase().includes('faculty') ||
        !s.role;

      const matchesRole = (workshopForm.targetRoleType as string) === 'All Staff' || (workshopForm.targetRoleType as string) === 'Both' ||
        (workshopForm.targetRoleType === 'Teaching Staff' ? isTeacherRole : !isTeacherRole);

      const matchesBranch = participantFilters.branch === 'All' || participantFilters.branch === 'All Branches' || !s.branch || s.branch === 'All Branches' ||
        s.branch.toLowerCase() === participantFilters.branch.toLowerCase();

      const matchesDept = participantFilters.department === 'All' || participantFilters.department === 'All Departments' ||
        s.department?.toLowerCase() === participantFilters.department?.toLowerCase();

      const matchesDesig = participantFilters.designation === 'All' || participantFilters.designation === 'All Designations' ||
        s.designation?.toLowerCase() === participantFilters.designation?.toLowerCase();

      return matchesRole && matchesBranch && matchesDept && matchesDesig;
    });
    return list.length > 0 ? list : staff;
  }, [staff, workshopForm.targetRoleType, participantFilters]);

  // Handle Select All Employees
  const handleSelectAllCandidates = () => {
    if (selectedEmployeeIds.length === candidateEmployees.length) {
      setSelectedEmployeeIds([]);
    } else {
      setSelectedEmployeeIds(candidateEmployees.map(s => s.id));
    }
  };

  const todayDateStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  // Workshop Creation Submit
  const handleAddWorkshopSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workshopForm.workshopName.trim()) {
      addToast('warning', 'Validation Error', 'Please enter workshop name.');
      return;
    }
    if (!workshopForm.category) {
      addToast('warning', 'Validation Error', 'Please select workshop category.');
      return;
    }
    if (!workshopForm.targetRoleType) {
      addToast('warning', 'Validation Error', 'Please select target role type.');
      return;
    }
    if (selectedEmployeeIds.length === 0) {
      addToast('warning', 'Validation Error', 'Please select at least one employee participant.');
      return;
    }
    if (!workshopForm.startDate) {
      addToast('warning', 'Validation Error', 'Please select workshop start date.');
      return;
    }
    if (workshopForm.startDate < todayDateStr) {
      addToast('warning', 'Validation Error', 'Start date cannot be before today.');
      return;
    }
    if (!workshopForm.endDate) {
      addToast('warning', 'Validation Error', 'Please select workshop end date.');
      return;
    }
    if (workshopForm.endDate < workshopForm.startDate) {
      addToast('warning', 'Validation Error', 'End date cannot be before start date.');
      return;
    }
    if (!workshopForm.startTime) {
      addToast('warning', 'Validation Error', 'Please select workshop start time.');
      return;
    }
    if (!workshopForm.endTime) {
      addToast('warning', 'Validation Error', 'Please select workshop end time.');
      return;
    }

    const assignedParticipants: TrainingParticipant[] = selectedEmployeeIds.map(empId => {
      const s = staff.find(st => st.id === empId);
      return {
        employeeId: empId,
        employeeName: s ? `${s.firstName} ${s.lastName}` : 'Staff Member',
        employeeRole: s?.role === 'Teacher' ? 'Teaching Staff' : 'Non-Teaching Staff',
        department: s?.department || 'General',
        designation: s?.designation || 'Staff',
        branch: s?.branch || (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || defaultBranch,
        attendanceStatus: 'Pending'
      };
    });

    addWorkshop({
      workshopName: workshopForm.workshopName.trim(),
      category: workshopForm.category,
      type: workshopForm.type,
      trainerName: workshopForm.trainerName,
      organization: workshopForm.organization,
      branch: workshopForm.branch,
      department: workshopForm.department,
      applicableDesignation: workshopForm.applicableDesignation,
      venue: workshopForm.venue,
      startDate: workshopForm.startDate,
      endDate: workshopForm.endDate,
      startTime: workshopForm.startTime,
      endTime: workshopForm.endTime,
      capacity: Number(workshopForm.capacity) || assignedParticipants.length,
      description: workshopForm.description,
      targetRoleType: workshopForm.targetRoleType,
      status: 'Scheduled',
      participants: assignedParticipants
    });

    addToast('success', 'Workshop Created', `Workshop created and ${assignedParticipants.length} employee${assignedParticipants.length === 1 ? '' : 's'} notified.`);
    setIsAddWorkshopModalOpen(false);
    setSelectedEmployeeIds([]);
  };

  // Attendance Submission Submit
  const handleSaveAttendance = (workshopId: string) => {
    if (!selectedWorkshopForAttendance) return;
    markWorkshopAttendance(workshopId, selectedWorkshopForAttendance.participants.map(p => ({
      employeeId: p.employeeId,
      status: p.attendanceStatus === 'Pending' ? 'Present' : p.attendanceStatus
    })));

    addToast('success', 'Attendance Recorded', 'Attendance recorded successfully.');
    setIsAttendanceModalOpen(false);
    setSelectedWorkshopForAttendance(null);
  };

  // Assessment Wizard Step 1 Validation & Proceed
  const handleProceedToStep2 = () => {
    if (!wizardStep1.assessmentName.trim()) {
      addToast('warning', 'Validation Error', 'Assessment Name is mandatory.');
      return;
    }
    if (!wizardStep1.assessmentType) {
      addToast('warning', 'Validation Error', 'Please select Assessment Type.');
      return;
    }
    if (!wizardStep1.category) {
      addToast('warning', 'Validation Error', 'Please select Assessment Category.');
      return;
    }
    if (!wizardStep1.totalMarks || Number(wizardStep1.totalMarks) <= 0) {
      addToast('warning', 'Validation Error', 'Total Marks must be greater than zero.');
      return;
    }
    if (!wizardStep1.passingMarks || Number(wizardStep1.passingMarks) <= 0) {
      addToast('warning', 'Validation Error', 'Passing Marks must be greater than zero.');
      return;
    }
    if (Number(wizardStep1.passingMarks) > Number(wizardStep1.totalMarks)) {
      addToast('warning', 'Validation Error', 'Passing Marks cannot exceed Total Marks.');
      return;
    }
    setAssessmentWizardStep(2);
  };

  // Final Assessment Scheduling Submission
  const handleScheduleWizardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wizardStep2.targetEmployeeType) {
      addToast('warning', 'Validation Error', 'Please select Employee Type.');
      return;
    }
    if (selectedAssessmentCandidateIds.length === 0) {
      addToast('warning', 'No Participants Selected', 'Please select at least one employee for the assessment.');
      return;
    }
    if (!wizardStep2.assessmentDate) {
      addToast('warning', 'Validation Error', 'Please select assessment date.');
      return;
    }
    if (wizardStep2.assessmentDate < todayDateStr) {
      addToast('warning', 'Validation Error', 'Assessment date cannot be before today.');
      return;
    }
    if (!wizardStep2.startTime) {
      addToast('warning', 'Validation Error', 'Please select start time.');
      return;
    }
    if (!wizardStep2.endTime) {
      addToast('warning', 'Validation Error', 'Please select end time.');
      return;
    }
    if (!wizardStep2.evaluatorName.trim()) {
      addToast('warning', 'Validation Error', 'Please enter Main Evaluator name.');
      return;
    }

    const assignedResults: AssessmentResult[] = selectedAssessmentCandidateIds.map(empId => {
      const s = staff.find(st => st.id === empId);
      return {
        employeeId: empId,
        employeeName: s ? `${s.firstName} ${s.lastName}` : 'Staff Member',
        department: s?.department || 'Academics',
        designation: s?.designation || 'Staff',
        branch: s?.branch || wizardStep2.branch || (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || defaultBranch,
        marksObtained: 0,
        totalMarks: Number(wizardStep1.totalMarks),
        percentage: 0,
        grade: 'F',
        result: 'Pending'
      };
    });

    addAssessment({
      assessmentName: wizardStep1.assessmentName.trim(),
      assessmentType: wizardStep1.assessmentType,
      category: wizardStep1.category,
      description: wizardStep1.description,
      gradingScheme: wizardStep1.gradingScheme || 'Letter Grade (A+, A, B, C, F)',
      department: wizardStep2.department,
      applicableDesignation: wizardStep2.designation,
      branch: wizardStep2.branch,
      academicYear: wizardStep2.academicYear,
      targetEmployeeType: (wizardStep2.targetEmployeeType || 'Teaching Staff') as any,
      date: wizardStep2.assessmentDate,
      startTime: wizardStep2.startTime,
      endTime: wizardStep2.endTime,
      durationMinutes: 120,
      venue: wizardStep2.venue,
      mode: wizardStep2.mode,
      totalMarks: Number(wizardStep1.totalMarks),
      passingMarks: Number(wizardStep1.passingMarks),
      instructions: wizardStep1.instructions,
      evaluatorName: wizardStep2.evaluatorName,
      coEvaluatorName: wizardStep2.coEvaluatorName,
      options: wizardStep2.options,
      status: 'Scheduled',
      results: assignedResults
    });

    addToast(
      'success',
      'Assessment Scheduled',
      wizardStep2.options.notifyParticipants
        ? `Assessment scheduled and ${assignedResults.length} candidate${assignedResults.length === 1 ? '' : 's'} notified.`
        : 'Assessment scheduled successfully.'
    );
    setIsAddAssessmentModalOpen(false);
    setAssessmentWizardStep(1);
  };

  // Open Evaluation Modal
  const handleOpenRecordResults = (assessment: EmployeeAssessment) => {
    setSelectedAssessmentForEvaluation(assessment);
    const initialScores: Record<string, { marksObtained: number | ''; remarks: string }> = {};
    assessment.results.forEach(r => {
      const isEvaluated = r.result === 'Pass' || r.result === 'Fail' || (r.marksObtained > 0 && r.result !== 'Pending');
      initialScores[r.employeeId] = {
        marksObtained: isEvaluated ? r.marksObtained : '',
        remarks: r.evaluatorRemarks || ''
      };
    });
    setEvaluationScores(initialScores);
    setIsEvaluateModalOpen(true);
  };

  // Save Assessment Evaluation
  const handleSaveEvaluation = (assessmentId: string) => {
    if (!selectedAssessmentForEvaluation) return;

    // Validate all candidate marks
    for (const r of selectedAssessmentForEvaluation.results) {
      const scoreData = evaluationScores[r.employeeId];
      const marks = scoreData?.marksObtained;
      if (marks === '' || marks === undefined || marks === null) {
        addToast('warning', 'Marks Required', `Please enter evaluation score for ${r.employeeName}.`);
        return;
      }
      const numMarks = Number(marks);
      if (isNaN(numMarks) || numMarks < 0) {
        addToast('warning', 'Invalid Score', `Please enter a valid non-negative score for ${r.employeeName}.`);
        return;
      }
      if (numMarks > selectedAssessmentForEvaluation.totalMarks) {
        addToast('error', 'Score Limit Exceeded', `Score for ${r.employeeName} (${numMarks}) cannot exceed maximum marks (${selectedAssessmentForEvaluation.totalMarks}).`);
        return;
      }
    }

    const updatedResults: AssessmentResult[] = selectedAssessmentForEvaluation.results.map(r => {
      const scoreData = evaluationScores[r.employeeId];
      const marksObtained = Number(scoreData?.marksObtained ?? 0);
      const total = selectedAssessmentForEvaluation.totalMarks;
      const pct = total > 0 ? Math.round((marksObtained / total) * 100) : 0;
      const isPass = marksObtained >= selectedAssessmentForEvaluation.passingMarks;

      let grade = 'F';
      if (pct >= 90) grade = 'A+';
      else if (pct >= 80) grade = 'A';
      else if (pct >= 70) grade = 'B+';
      else if (pct >= 60) grade = 'B';
      else if (pct >= 50) grade = 'C';

      return {
        ...r,
        marksObtained,
        percentage: pct,
        grade,
        result: isPass ? 'Pass' : 'Fail',
        evaluatorRemarks: scoreData?.remarks || 'Evaluated successfully.',
        evaluatedDate: new Date().toISOString().split('T')[0]
      };
    });

    saveAssessmentResults(assessmentId, updatedResults);
    addToast('success', 'Results Evaluated', 'Evaluation saved successfully.');
    setIsEvaluateModalOpen(false);
    setSelectedAssessmentForEvaluation(null);
  };

  // Excel Export for Reports
  const handleExportReportCSV = () => {
    const headers = ['Category', 'Name', 'Type', 'Branch', 'Department', 'Date', 'Status', 'Participants/Candidates', 'Pass Rate / Attendance'];
    const workshopRows = workshops.map(w => [
      'Workshop',
      w.workshopName,
      w.category,
      w.branch,
      w.department || 'All',
      w.startDate,
      w.status,
      w.participants.length,
      `${w.attendancePct || 0}%`
    ]);
    const assessmentRows = employeeAssessments.map(a => [
      'Assessment',
      a.assessmentName,
      a.assessmentType,
      a.branch,
      a.department,
      a.date,
      a.status,
      a.results.length,
      'Evaluated'
    ]);

    try {
      exportToExcel([headers, ...workshopRows, ...assessmentRows], `Training_Assessments_Report_${new Date().toISOString().split('T')[0]}`, 'Reports');
      addToast('success', 'Export Complete', 'Report exported to Excel.');
    } catch (err: any) {
      console.error("Training export error:", err);
      addToast('error', 'Export Failed', err.message || 'Failed to export reports.');
    }
  };

  // Filter staff by category for Profile View
  const isTeachingStaffMember = (s: Staff): boolean => {
    const cat = (s.employeeCategory || '').toLowerCase();
    const role = (s.role || '').toLowerCase();
    const desig = (s.designation || '').toLowerCase();
    return (
      (cat.includes('teaching') && !cat.includes('non-teaching')) ||
      cat === 'teacher' ||
      role === 'teacher' ||
      role.includes('teacher') ||
      desig.includes('teacher') ||
      desig.includes('professor') ||
      desig.includes('faculty')
    );
  };

  const staffDepartments = useMemo(() => {
    const set = new Set<string>();
    staff.forEach(s => {
      if (s.department && s.department.trim()) set.add(s.department.trim());
    });
    return Array.from(set).sort();
  }, [staff]);

  const profileStaffList = useMemo(() => {
    let list = staff;
    if (!canManageTraining) {
      return list.filter(s =>
        (currentUserIdentity.staffId && isStaffIdMatch(s.id, currentUserIdentity.staffId)) ||
        (currentUserIdentity.staffRecord && s.id === currentUserIdentity.staffRecord.id)
      );
    }
    if (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches') {
      list = list.filter(s => !s.branch || s.branch === selectedBranch || s.branch === 'All');
    }
    if (profileStaffTypeFilter === 'Teaching Staff') {
      list = list.filter(isTeachingStaffMember);
    } else if (profileStaffTypeFilter === 'Non-Teaching Staff') {
      list = list.filter(s => !isTeachingStaffMember(s));
    }
    if (profileDepartmentFilter !== 'All') {
      list = list.filter(s => s.department === profileDepartmentFilter);
    }
    if (profileSearchQuery.trim()) {
      const q = profileSearchQuery.toLowerCase();
      list = list.filter(s =>
        `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().includes(q) ||
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.empId && s.empId.toLowerCase().includes(q)) ||
        (s.designation && s.designation.toLowerCase().includes(q)) ||
        (s.department && s.department.toLowerCase().includes(q))
      );
    }
    return list;
  }, [staff, canManageTraining, currentUserIdentity, selectedBranch, profileStaffTypeFilter, profileDepartmentFilter, profileSearchQuery]);

  const paginatedStaffList = useMemo(() => {
    const start = (profileCurrentPage - 1) * profilePageSize;
    return profileStaffList.slice(start, start + profilePageSize);
  }, [profileStaffList, profileCurrentPage, profilePageSize]);

  const getStaffDevelopmentSummary = (staffId: string) => {
    const memberWorkshops = workshops.filter(w => w.participants && w.participants.some(p => isStaffIdMatch(p.employeeId, staffId)));
    const memberAssessments = employeeAssessments.filter(a => a.results && a.results.some(r => isStaffIdMatch(r.employeeId, staffId)));
    const memberCertificates = issuedCertificates.filter(c => isStaffIdMatch(c.employeeId, staffId));

    let totalScore = 0;
    let scoreCount = 0;
    memberAssessments.forEach(a => {
      const res = a.results.find(r => isStaffIdMatch(r.employeeId, staffId));
      if (res && typeof res.percentage === 'number') {
        totalScore += res.percentage;
        scoreCount++;
      }
    });
    const avgScore = scoreCount > 0 ? Math.round(totalScore / scoreCount) : null;

    return {
      workshops: memberWorkshops,
      assessments: memberAssessments,
      certificates: memberCertificates,
      avgScore
    };
  };

  return (
    <div className="space-y-6 animate-in fade-in">

      {/* Module Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-100 dark:border-slate-800 bg-gradient-to-r from-sky-50/70 to-white dark:from-slate-900 dark:to-slate-900 px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-sm">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#172334] dark:text-white">
              Faculty Development & Training
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportReportCSV}
            className="px-3.5 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" /> Export CSV
          </button>

          {canManageTraining && (
            <>
              <button
                onClick={() => handleOpenCreateAssessmentModal()}
                className="px-3.5 py-2 rounded-lg bg-[var(--primary-color)] hover:opacity-90 text-white text-xs font-semibold shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                Schedule Assessment
              </button>

              <button
                onClick={() => handleOpenCreateWorkshopModal()}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                Create Workshop / FDP
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 overflow-x-auto tab-scrollbar">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`flex-1 py-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'dashboard'
              ? 'bg-[var(--primary-color)] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
        >
          <Layers className="w-3.5 h-3.5" /> Dashboard
        </button>

        <button
          onClick={() => setActiveTab('workshops')}
          className={`flex-1 py-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'workshops'
              ? 'bg-[var(--primary-color)] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
        >
          <BookOpen className="w-3.5 h-3.5" /> Workshops & FDPs ({visibleWorkshops.length})
        </button>

        <button
          onClick={() => setActiveTab('assessments')}
          className={`flex-1 py-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'assessments'
              ? 'bg-[var(--primary-color)] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
        >
          <FileCheck className="w-3.5 h-3.5" /> Competency Evaluations ({visibleAssessments.length})
        </button>

        <button
          onClick={() => setActiveTab('certificates')}
          className={`flex-1 py-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'certificates'
              ? 'bg-[var(--primary-color)] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
        >
          <Award className="w-3.5 h-3.5" /> Earned Certificates ({visibleCertificates.length})
        </button>

        <button
          onClick={() => setActiveTab('reports')}
          className={`flex-1 py-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'reports'
              ? 'bg-[var(--primary-color)] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
        >
          <BarChart3 className="w-3.5 h-3.5" /> Development Reports
        </button>

        <button
          onClick={() => setActiveTab('profile-view')}
          className={`flex-1 py-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'profile-view'
              ? 'bg-[var(--primary-color)] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
        >
          <UserCheck className="w-3.5 h-3.5" /> Staff Profiles
        </button>
      </div>

      {/* SUB-TAB 1: DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          {/* Summary Metric Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveTab('workshops')}
              className="flex items-center justify-between rounded-xl border border-sky-100/80 dark:border-slate-800 bg-gradient-to-br from-sky-50/95 via-sky-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Upcoming Workshops</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.upcomingWorkshops}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Scheduled sessions</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-color)] text-white shadow-md shadow-sky-500/20">
                <BookOpen className="h-5 w-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('assessments')}
              className="flex items-center justify-between rounded-xl border border-cyan-100/80 dark:border-slate-800 bg-gradient-to-br from-cyan-50/95 via-cyan-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Upcoming Tests</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.upcomingAssessments}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Scheduled evaluations</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500 text-white shadow-md shadow-cyan-500/20">
                <FileCheck className="h-5 w-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('workshops')}
              className="flex items-center justify-between rounded-xl border border-indigo-100/80 dark:border-slate-800 bg-gradient-to-br from-indigo-50/95 via-indigo-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Ongoing Programs</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.ongoingPrograms}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">In progress</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-md shadow-indigo-500/20">
                <Layers className="h-5 w-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('workshops')}
              className="flex items-center justify-between rounded-xl border border-emerald-100/80 dark:border-slate-800 bg-gradient-to-br from-emerald-50/95 via-emerald-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Completed FDPs</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.completedPrograms}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Verified completions</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-500/20">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile-view')}
              className="flex items-center justify-between rounded-xl border border-amber-100/80 dark:border-slate-800 bg-gradient-to-br from-amber-50/95 via-amber-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Participants</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.totalParticipantsCount}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Enrolled faculty</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-md shadow-amber-500/20">
                <Users className="h-5 w-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('certificates')}
              className="flex items-center justify-between rounded-xl border border-rose-100/80 dark:border-slate-800 bg-gradient-to-br from-rose-50/95 via-rose-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Certificates Issued</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.totalCertificates}</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Awarded credentials</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-md shadow-rose-500/20">
                <Award className="h-5 w-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className="flex items-center justify-between rounded-xl border border-teal-100/80 dark:border-slate-800 bg-gradient-to-br from-teal-50/95 via-teal-50/60 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Avg Score</p>
                <p className="mt-0.5 text-2xl font-extrabold text-[#172334] dark:text-white">{metrics.avgScore}%</p>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Evaluation average</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-md shadow-teal-500/20">
                <TrendingUp className="h-5 w-5" />
              </div>
            </button>
          </div>

          {/* Widgets Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            {/* Upcoming Training & Workshops Widget */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[var(--primary-color)]" /> Scheduled Training Programs & FDPs
                </h3>
                <button onClick={() => setActiveTab('workshops')} className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer">View Catalog</button>
              </div>

              <div className="space-y-2.5">
                {visibleWorkshops.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No workshops assigned yet.</p>
                ) : visibleWorkshops.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">No training programs scheduled yet.</div>
                ) : (
                  workshops.map(w => (
                    <div key={w.id} className="p-3 rounded-xl bg-sky-50/40 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/40 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
                          {w.category}
                        </span>
                        <h4 className="font-bold text-slate-900 dark:text-white mt-1">{w.workshopName}</h4>
                        <p className="text-[11px] text-slate-500">Trainer: {w.trainerName} ({w.organization}) • Venue: {w.venue}</p>
                      </div>
                      <span className="font-mono font-bold text-[11px] text-slate-700 dark:text-slate-300 shrink-0">
                        {w.startDate}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Competency Assessments Radar */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-[var(--primary-color)]" /> Employee Competency Assessments
                </h3>
                <button onClick={() => setActiveTab('assessments')} className="text-xs font-semibold text-[var(--primary-color)] hover:underline cursor-pointer">View All</button>
              </div>

              <div className="space-y-2.5">
                {visibleAssessments.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No assessments assigned yet.</p>
                ) : visibleAssessments.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">No competency assessments scheduled yet.</div>
                ) : (
                  employeeAssessments.map(a => (
                    <div key={a.id} className="p-3 rounded-xl bg-sky-50/40 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/40 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
                          {a.assessmentType}
                        </span>
                        <h4 className="font-bold text-slate-900 dark:text-white mt-1">{a.assessmentName}</h4>
                        <p className="text-[11px] text-slate-500">Evaluator: {a.evaluatorName} • Dept: {a.department}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-bold text-[var(--primary-color)] block">{a.date}</span>
                        <span className="text-[10px] text-slate-400">{a.results.length} Candidates</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* SUB-TAB 2: WORKSHOPS & TRAINING */}
      {activeTab === 'workshops' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-sky-300 dark:border-sky-700 shadow-sm">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-500" /> Workshops & Training Catalog
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredWorkshops.length === 0 ? (
              <div className="md:col-span-2 p-10 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-sky-300 dark:border-sky-700 shadow-sm text-xs font-semibold">
                {canManageTraining ? 'No workshops found. Create one to get started.' : 'No workshops assigned to you yet.'}
              </div>
            ) : filteredWorkshops.map(w => (
              <div key={w.id} className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 shadow-sm space-y-3">
                <div className="flex justify-between items-start">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-sky-100 text-sky-800 border border-sky-200">
                    {w.category}
                  </span>
                  <div className="flex items-center gap-1">
                    {canManageTraining ? (
                      <>
                        <button
                          onClick={() => {
                            setSelectedWorkshopForAttendance(w);
                            setIsAttendanceModalOpen(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold text-[10px] hover:bg-emerald-100 flex items-center gap-1 cursor-pointer"
                        >
                          <UserCheck className="w-3 h-3" /> Attendance ({w.attendancePct || 0}%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingWorkshop(w)}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-all cursor-pointer"
                          title="Delete Workshop"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold text-[10px] flex items-center gap-1">
                        <UserCheck className="w-3 h-3" /> {(() => {
                          const mine = w.participants.find(p =>
                            currentUserIdentity.staffId && isStaffIdMatch(p.employeeId, currentUserIdentity.staffId)
                          );
                          return mine?.attendanceStatus || 'Enrolled';
                        })()}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">{w.workshopName}</h4>
                  <p className="text-xs text-slate-500 mt-1">{w.description}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-2 border-t border-sky-100 dark:border-sky-900/40">
                  <span>📅 <strong>Dates:</strong> {w.startDate} - {w.endDate}</span>
                  <span>⏰ <strong>Time:</strong> {w.startTime} - {w.endTime}</span>
                  <span>👤 <strong>Trainer:</strong> {w.trainerName} ({w.organization})</span>
                  <span>📍 <strong>Venue:</strong> {w.venue}</span>
                  <span>🏢 <strong>Branch:</strong> {w.branch}</span>
                  <span>👥 <strong>Enrolled:</strong> {w.participants.length} Employees</span>
                  {w.targetRoleType && (
                    <span>🎯 <strong>Target Role:</strong> {w.targetRoleType}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: ASSESSMENTS */}
      {activeTab === 'assessments' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-sky-300 dark:border-sky-700 shadow-sm">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-sky-500" /> Employee Competency Assessments
              </h3>
            </div>
            {canManageTraining && (
              <button
                onClick={() => handleOpenCreateAssessmentModal()}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-md"
              >
                <Plus className="w-4 h-4" /> Schedule Assessment
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAssessments.length === 0 ? (
              <div className="md:col-span-2 p-10 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-sky-300 dark:border-sky-700 shadow-sm text-xs font-semibold">
                {canManageTraining ? 'No assessments scheduled yet.' : 'No assessments assigned to you yet.'}
              </div>
            ) : filteredAssessments.map(a => (
              <div key={a.id} className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 shadow-sm space-y-3">
                <div className="flex justify-between items-start">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-sky-100 text-sky-800 border border-sky-200">
                    {a.assessmentType}
                  </span>
                  {canManageTraining ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenRecordResults(a)}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 font-bold text-[10px] hover:bg-sky-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Edit className="w-3 h-3" /> Record Results
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingAssessment(a)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-all cursor-pointer"
                        title="Delete Assessment"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 font-bold text-[10px]">
                      {(() => {
                        const mine = a.results.find(r =>
                          currentUserIdentity.staffId && isStaffIdMatch(r.employeeId, currentUserIdentity.staffId)
                        );
                        if (!mine) return a.status || 'Scheduled';
                        return mine.result === 'Pass' || mine.result === 'Fail'
                          ? `${mine.result} (${mine.marksObtained}/${a.totalMarks})`
                          : 'Assigned';
                      })()}
                    </span>
                  )}
                </div>

                <div>
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">{a.assessmentName}</h4>
                  <p className="text-xs text-slate-500 mt-1">{a.instructions}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-2 border-t border-sky-100 dark:border-sky-900/40">
                  <span>📅 <strong>Date:</strong> {a.date} ({a.durationMinutes || 120} min)</span>
                  <span>💯 <strong>Passing Marks:</strong> {a.passingMarks} / {a.totalMarks}</span>
                  <span>👤 <strong>Evaluator:</strong> {a.evaluatorName}</span>
                  <span>🏢 <strong>Branch:</strong> {a.branch}</span>
                  {a.targetEmployeeType && (
                    <span>🎯 <strong>Target Role:</strong> {a.targetEmployeeType}</span>
                  )}
                  <span>👥 <strong>Candidates:</strong> {a.results.length}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: CERTIFICATES */}
      {activeTab === 'certificates' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-sky-300 dark:border-sky-700 shadow-sm">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" /> Issued Employee Certificates Registry
              </h3>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-sky-300 dark:border-sky-700 shadow-sm overflow-hidden p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-[10px] text-slate-400 font-extrabold">
                  <tr>
                    <th className="p-3">Cert No</th>
                    <th className="p-3">Employee Name</th>
                    <th className="p-3">Program Name</th>
                    <th className="p-3">Program Type</th>
                    <th className="p-3">Completion Date</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCertificates.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="p-3 font-mono font-bold text-brand-600">{c.certificateNumber}</td>
                      <td className="p-3 font-bold text-slate-900 dark:text-white">{c.employeeName}</td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">{c.programName}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-100 text-amber-800">
                          {c.programType}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-slate-500">{c.completionDate}</td>
                      <td className="p-3 font-bold text-emerald-600">{c.status}</td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => setSelectedCertificateForPreview(c)}
                          className="px-3 py-1 bg-amber-600 text-white font-bold rounded-lg text-[10px] hover:bg-amber-500"
                        >
                          Preview & Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-sky-300 dark:border-sky-700 shadow-sm">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-500" /> Executive Training & Competency Reports
              </h3>
            </div>
            <button onClick={handleExportReportCSV} className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl">Export Report</button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 shadow-sm space-y-3">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">Workshop Participation Summary</h4>
              <div className="space-y-2 text-xs">
                {visibleWorkshops.map(w => (
                  <div key={w.id} className="flex justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <span>{w.workshopName}</span>
                    <span className="font-bold">{w.participants.length} Enrolled ({w.attendancePct || 0}% Attended)</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 shadow-sm space-y-3">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">Assessment Pass / Fail Breakdown</h4>
              <div className="space-y-2 text-xs">
                {visibleAssessments.map(a => {
                  const passCount = a.results.filter(r => r.result === 'Pass').length;
                  return (
                    <div key={a.id} className="flex justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800">
                      <span>{a.assessmentName}</span>
                      <span className="font-bold text-emerald-600">{passCount} / {a.results.length} Passed</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 6: STAFF PROFILES PROFESSIONAL DEVELOPMENT SHOWCASE */}
      {activeTab === 'profile-view' && (
        <div className="space-y-6">
          {/* Header & Filter Controls Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-sky-300 dark:border-sky-700 shadow-sm">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-sky-500" /> Employee Profile Professional Development View
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search */}
              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search staff..."
                  value={profileSearchQuery}
                  onChange={e => { setProfileSearchQuery(e.target.value); setProfileCurrentPage(1); }}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-sky-200 dark:border-sky-800 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              {/* Staff Type */}
              <select
                value={profileStaffTypeFilter}
                onChange={e => { setProfileStaffTypeFilter(e.target.value as any); setProfileCurrentPage(1); }}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 font-bold text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
                aria-label="Filter staff type"
              >
                <option value="All">All Staff Types</option>
                <option value="Teaching Staff">Teaching Staff</option>
                <option value="Non-Teaching Staff">Non-Teaching Staff</option>
              </select>

              {/* Department */}
              {staffDepartments.length > 0 && (
                <select
                  value={profileDepartmentFilter}
                  onChange={e => { setProfileDepartmentFilter(e.target.value); setProfileCurrentPage(1); }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 font-bold text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
                  aria-label="Filter department"
                >
                  <option value="All">All Departments</option>
                  {staffDepartments.map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              )}

              <span className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-black text-xs border border-sky-200 dark:border-sky-800 shrink-0">
                {profileStaffList.length} Staff
              </span>
            </div>
          </div>

          {/* Table View */}
          {profileStaffList.length === 0 ? (
            <div className="p-12 text-center text-slate-500 bg-white dark:bg-slate-900 rounded-3xl border border-sky-300 dark:border-sky-700 shadow-sm space-y-2">
              <UserCheck className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-bold text-sm">No staff members found matching your search or filters.</p>
              <button
                type="button"
                onClick={() => { setProfileSearchQuery(''); setProfileStaffTypeFilter('All'); setProfileDepartmentFilter('All'); setProfileCurrentPage(1); }}
                className="text-xs font-bold text-sky-600 hover:underline cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-sky-300 dark:border-sky-700 shadow-sm overflow-hidden p-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-[10px] text-slate-400 font-extrabold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3">Staff / Employee</th>
                      <th className="p-3">Designation</th>
                      <th className="p-3">Department</th>
                      <th className="p-3 text-center">Workshops</th>
                      <th className="p-3 text-center">Evaluations</th>
                      <th className="p-3 text-center">Certificates</th>
                      <th className="p-3 text-center">Avg Score</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedStaffList.map(s => {
                      const summary = getStaffDevelopmentSummary(s.id);
                      const fullName = `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.name || 'Staff Member';

                      return (
                        <tr key={s.id} className="hover:bg-sky-50/40 dark:hover:bg-sky-950/20 transition-colors">
                          <td className="p-3">
                            <div>
                              <div className="font-bold text-sm text-slate-900 dark:text-white truncate max-w-[200px]" title={fullName}>
                                {fullName}
                              </div>
                              <div className="text-xs font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                                {s.empId || s.id}
                              </div>
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-xs text-slate-800 dark:text-slate-200">
                              {s.designation || s.role || 'Faculty'}
                            </div>
                          </td>
                          <td className="p-3">
                            {s.department ? (
                              <span className="inline-block text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {s.department}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">—</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-extrabold text-xs border border-sky-200/80 dark:border-sky-800/80">
                              <BookOpen className="w-3.5 h-3.5 text-sky-500" />
                              {summary.workshops.length}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-extrabold text-xs border border-purple-200/80 dark:border-purple-800/80">
                              <CheckCircle2 className="w-3.5 h-3.5 text-purple-500" />
                              {summary.assessments.length}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-extrabold text-xs border border-amber-200/80 dark:border-amber-800/80">
                              <Award className="w-3.5 h-3.5 text-amber-500" />
                              {summary.certificates.length}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            {summary.avgScore !== null ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black text-xs border border-emerald-200/80 dark:border-emerald-800/80">
                                <Award className="w-3.5 h-3.5 text-emerald-500" />
                                {summary.avgScore}%
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">No score</span>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedStaffForPortfolio(s)}
                              title="View Portfolio"
                              aria-label={`View Portfolio of ${fullName}`}
                              className="p-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900 text-sky-600 dark:text-sky-300 hover:text-sky-700 border border-sky-200 dark:border-sky-800 transition-colors cursor-pointer shadow-2xs hover:shadow-xs inline-flex items-center justify-center"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Neat Pagination */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 mt-2">
                <Pagination
                  currentPage={profileCurrentPage}
                  totalItems={profileStaffList.length}
                  itemsPerPage={profilePageSize}
                  onPageChange={setProfileCurrentPage}
                  onItemsPerPageChange={(n) => { setProfilePageSize(n); setProfileCurrentPage(1); }}
                  itemsPerPageOptions={[10, 20, 50]}
                  label="staff members"
                />
              </div>
            </div>
          )}

          {/* Detailed Portfolio Modal for Selected Staff */}
          {selectedStaffForPortfolio && (() => {
            const summary = getStaffDevelopmentSummary(selectedStaffForPortfolio.id);
            const fullName = `${selectedStaffForPortfolio.firstName || ''} ${selectedStaffForPortfolio.lastName || ''}`.trim() || selectedStaffForPortfolio.name || 'Staff Member';
            const avatarUrl = resolveMediaUrl(selectedStaffForPortfolio.avatar) || getInitialsAvatar(fullName, selectedStaffForPortfolio.email);

            return (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
                <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col text-xs [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                  {/* Modal Header */}
                  <div className="flex justify-between items-start border-b border-sky-100 dark:border-sky-900/40 pb-4">
                    <div className="flex items-center gap-4">
                      <img
                        src={avatarUrl}
                        alt={fullName}
                        className="w-16 h-16 rounded-full object-cover border-2 border-brand-500 shadow-sm shrink-0"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = getInitialsAvatar(fullName, selectedStaffForPortfolio.email);
                        }}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-lg font-black text-slate-900 dark:text-white">{fullName}</h3>
                          <span className="font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-800">
                            {selectedStaffForPortfolio.empId || selectedStaffForPortfolio.id}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {selectedStaffForPortfolio.designation} • {selectedStaffForPortfolio.department} Department ({selectedStaffForPortfolio.branch || defaultBranch})
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Email: {selectedStaffForPortfolio.email || 'N/A'} • Phone: {selectedStaffForPortfolio.phone || 'N/A'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStaffForPortfolio(null)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* 3 Detail Columns in Modal */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 overflow-y-auto pr-1">
                    {/* Workshops Attended */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-extrabold text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-sky-500" /> Workshops ({summary.workshops.length})
                        </h4>
                      </div>
                      <div className="space-y-2">
                        {summary.workshops.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-center text-slate-400 text-xs italic">
                            No workshops attended yet.
                          </div>
                        ) : (
                          summary.workshops.map(w => (
                            <div key={w.id} className="p-3 rounded-2xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs space-y-1">
                              <p className="font-bold text-slate-900 dark:text-white">{w.workshopName}</p>
                              <span className="inline-block px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-sky-100 text-sky-800">
                                {w.category}
                              </span>
                              <p className="text-[10px] text-slate-500">Venue: {w.venue || 'Campus'}</p>
                              <p className="text-[10px] text-sky-600 font-bold">Completed • {w.startDate}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Competency Assessments */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-extrabold text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <FileCheck className="w-3.5 h-3.5 text-purple-500" /> Evaluations ({summary.assessments.length})
                        </h4>
                      </div>
                      <div className="space-y-2">
                        {summary.assessments.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-center text-slate-400 text-xs italic">
                            No assessments completed.
                          </div>
                        ) : (
                          summary.assessments.map(a => {
                            const res = a.results.find(r => isStaffIdMatch(r.employeeId, selectedStaffForPortfolio.id));
                            return (
                              <div key={a.id} className="p-3 rounded-2xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800 text-xs space-y-1">
                                <p className="font-bold text-slate-900 dark:text-white">{a.assessmentName}</p>
                                <div className="flex items-center justify-between text-[11px] font-bold text-purple-700 dark:text-purple-300">
                                  <span>Score: {res?.marksObtained ?? 0} / {a.totalMarks}</span>
                                  <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/60 text-[10px] font-black">
                                    {res?.percentage || 0}%
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-500">Evaluator: {a.evaluatorName || 'Main'}</p>
                                {res?.evaluatorRemarks && <p className="text-[10px] text-slate-400 italic font-mono">Remarks: {res.evaluatorRemarks}</p>}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Earned Certificates */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-extrabold text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-amber-500" /> Certificates ({summary.certificates.length})
                        </h4>
                      </div>
                      <div className="space-y-2">
                        {summary.certificates.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-center text-slate-400 text-xs italic">
                            No certificates issued yet.
                          </div>
                        ) : (
                          summary.certificates.map(c => (
                            <div key={c.id} className="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs space-y-2">
                              <div>
                                <p className="font-bold text-slate-900 dark:text-white">{c.programName}</p>
                                <p className="text-[10px] font-mono text-amber-700 dark:text-amber-400 font-bold">{c.certificateNumber}</p>
                                <p className="text-[10px] text-slate-400">Issued: {c.completionDate}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedCertificateForPreview(c)}
                                className="w-full py-1.5 px-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-[10px] font-black flex items-center justify-center gap-1 transition-colors cursor-pointer"
                              >
                                <Download className="w-3 h-3" /> Preview & Download
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Modal Footer */}
                  <div className="pt-3 border-t border-sky-100 dark:border-sky-900/40 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setSelectedStaffForPortfolio(null)}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs transition-colors cursor-pointer"
                    >
                      Close Portfolio
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* CREATE WORKSHOP MODAL */}
      {isAddWorkshopModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col text-xs [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex justify-between items-center border-b border-sky-100 dark:border-sky-900/40 pb-3">
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-sky-600" /> Create Employee Workshop / FDP
              </h3>
              <button onClick={() => setIsAddWorkshopModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <span className="text-[10px] font-black uppercase text-slate-400 shrink-0">Quick Presets:</span>
              {[
                { title: 'AI & Machine Learning Tools in Modern Education', category: 'AI Training' },
                { title: 'POCSO & Child Safety Awareness Training', category: 'POCSO Awareness' },
                { title: 'CBSE NEP 2020 Pedagogical Alignment Workshop', category: 'Faculty Development Program (FDP)' },
                { title: 'Teacher Wellness, Resilience & Stress Management', category: 'Leadership Training' }
              ].map((preset, pIdx) => (
                <button
                  key={pIdx}
                  type="button"
                  onClick={() => {
                    setWorkshopForm({
                      ...workshopForm,
                      workshopName: preset.title,
                      category: preset.category as any
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800 text-[10px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                >
                  + {preset.category}
                </button>
              ))}
            </div>

            <form onSubmit={handleAddWorkshopSubmit} className="flex-1 overflow-y-auto space-y-3 pr-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              <div>
                <label className="block font-bold text-slate-900 dark:text-white mb-1">Workshop Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="Enter workshop / training title..."
                  value={workshopForm.workshopName}
                  onChange={e => setWorkshopForm({ ...workshopForm, workshopName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Category <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={workshopForm.category}
                    onChange={e => setWorkshopForm({ ...workshopForm, category: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold text-xs cursor-pointer"
                  >
                    <option value="">Select Category...</option>
                    <option value="Faculty Development Program (FDP)">Faculty Development Program (FDP)</option>
                    <option value="Subject Training">Subject Training</option>
                    <option value="Teaching Methodology">Teaching Methodology</option>
                    <option value="Classroom Management">Classroom Management</option>
                    <option value="Smart Classroom Training">Smart Classroom Training</option>
                    <option value="ERP Training">ERP Training</option>
                    <option value="AI Training">AI Training</option>
                    <option value="Leadership Training">Leadership Training</option>
                    <option value="POCSO Awareness">POCSO Awareness</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Target Role Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={workshopForm.targetRoleType}
                    onChange={e => setWorkshopForm({ ...workshopForm, targetRoleType: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold text-xs cursor-pointer"
                  >
                    <option value="">Select Target Role...</option>
                    <option value="Teaching Staff">Teaching Staff</option>
                    <option value="Non-Teaching Staff">Non-Teaching Staff</option>
                    <option value="All Staff">All Staff (Both)</option>
                  </select>
                </div>
              </div>

              {/* Dynamic Employee Selector */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border space-y-2 font-semibold">
                <div className="flex items-center justify-between bg-sky-50/70 dark:bg-slate-800/80 p-2.5 rounded-xl border border-sky-100 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={
                          candidateEmployees.length > 0 &&
                          selectedEmployeeIds.length === candidateEmployees.length
                        }
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedEmployeeIds(candidateEmployees.map(s => s.id));
                          } else {
                            setSelectedEmployeeIds([]);
                          }
                        }}
                        className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                      <span>Select All Employees ({candidateEmployees.length})</span>
                    </label>
                    <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                      • {selectedEmployeeIds.length} Selected
                    </span>
                  </div>
                  {selectedEmployeeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedEmployeeIds([])}
                      className="text-[11px] font-extrabold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Clear Selection
                    </button>
                  )}
                </div>

                {/* Candidate Selection Dropdown Menu */}
                <select
                  value=""
                  onChange={e => {
                    const val = e.target.value;
                    if (!val) return;
                    if (val === 'SELECT_ALL') {
                      setSelectedEmployeeIds(candidateEmployees.map(s => s.id));
                    } else if (val === 'DESELECT_ALL') {
                      setSelectedEmployeeIds([]);
                    } else {
                      if (!selectedEmployeeIds.includes(val)) {
                        setSelectedEmployeeIds([...selectedEmployeeIds, val]);
                      } else {
                        setSelectedEmployeeIds(selectedEmployeeIds.filter(id => id !== val));
                      }
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-xs font-bold text-slate-900 dark:text-white cursor-pointer outline-none hover:border-sky-500 shadow-xs"
                >
                  <option value="">Select Employee from Dropdown...</option>
                  <optgroup label="⚡ Selection Actions">
                    <option value="SELECT_ALL">Select All Employees ({candidateEmployees.length})</option>
                    <option value="DESELECT_ALL">Deselect All Employees</option>
                  </optgroup>
                  <optgroup label="👥 Available Staff Members">
                    {candidateEmployees.map(emp => {
                      const isSelected = selectedEmployeeIds.includes(emp.id);
                      return (
                        <option key={emp.id} value={emp.id}>
                          {isSelected ? '✓ [Selected] ' : '+ [Add] '} {emp.firstName} {emp.lastName} — {emp.designation || emp.role} ({emp.department || 'Academics'})
                        </option>
                      );
                    })}
                  </optgroup>
                </select>

                <div className="max-h-36 overflow-y-auto space-y-1 pr-1 border rounded-xl p-1 bg-white/50 dark:bg-slate-900/50">
                  {candidateEmployees.length === 0 ? (
                    <div className="p-3 text-center text-xs font-bold text-slate-400">
                      No staff members found matching target role. Try selecting "All Staff" above.
                    </div>
                  ) : (
                    candidateEmployees.map(emp => (
                      <label key={emp.id} className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${selectedEmployeeIds.includes(emp.id) ? 'bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedEmployeeIds.includes(emp.id)}
                            onChange={e => {
                              if (e.target.checked) setSelectedEmployeeIds([...selectedEmployeeIds, emp.id]);
                              else setSelectedEmployeeIds(selectedEmployeeIds.filter(id => id !== emp.id));
                            }}
                            className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                          />
                          <span className="font-extrabold text-xs text-slate-900 dark:text-white">{emp.firstName} {emp.lastName}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium">{emp.designation || emp.role} • {emp.department || 'Academics'}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              {/* Schedule, Venue & Expert Configuration */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border space-y-3">
                <span className="font-extrabold text-xs text-slate-900 dark:text-white block">Schedule, Venue & Expert</span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Start Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="date"
                      required
                      min={todayDateStr}
                      value={workshopForm.startDate}
                      onChange={e => {
                        const nextStart = e.target.value;
                        setWorkshopForm(prev => ({
                          ...prev,
                          startDate: nextStart,
                          endDate: prev.endDate && prev.endDate < nextStart ? nextStart : prev.endDate
                        }));
                      }}
                      onClick={e => (e.target as any).showPicker?.()}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-mono font-bold text-xs cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">End Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="date"
                      required
                      min={workshopForm.startDate || todayDateStr}
                      value={workshopForm.endDate}
                      onChange={e => setWorkshopForm({ ...workshopForm, endDate: e.target.value })}
                      onClick={e => (e.target as any).showPicker?.()}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-mono font-bold text-xs cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Start Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="time"
                      required
                      value={workshopForm.startTime}
                      onChange={e => setWorkshopForm({ ...workshopForm, startTime: e.target.value })}
                      onClick={e => (e.target as any).showPicker?.()}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">End Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="time"
                      required
                      value={workshopForm.endTime}
                      onChange={e => setWorkshopForm({ ...workshopForm, endTime: e.target.value })}
                      onClick={e => (e.target as any).showPicker?.()}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Venue / Location</label>
                    <input
                      type="text"
                      placeholder="e.g. Main Auditorium"
                      value={workshopForm.venue}
                      onChange={e => setWorkshopForm({ ...workshopForm, venue: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Trainer Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Dr. Jane Smith"
                      value={workshopForm.trainerName}
                      onChange={e => setWorkshopForm({ ...workshopForm, trainerName: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Organization</label>
                    <input
                      type="text"
                      placeholder="e.g. Training Institute"
                      value={workshopForm.organization}
                      onChange={e => setWorkshopForm({ ...workshopForm, organization: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-xs"
                    />
                  </div>
                </div>
              </div>

            </form>
            <div className="flex justify-end gap-2 pt-2 border-t border-sky-100 dark:border-sky-900/40">
              <button type="button" onClick={() => setIsAddWorkshopModalOpen(false)} className="px-4 py-2 bg-slate-200 dark:bg-slate-800 rounded-xl font-bold">Cancel</button>
              <button type="submit" onClick={handleAddWorkshopSubmit} className="px-5 py-2 bg-brand-600 text-white font-bold rounded-xl shadow-md">Create & Notify Employees</button>
            </div>
          </div>
        </div>
      )}

      {/* SCHOOL ASSESSMENT SCHEDULER MODAL */}
      {isAddAssessmentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-3xl max-w-3xl w-full p-6 shadow-2xl flex flex-col max-h-[88vh] text-xs">

            {/* Modal Header (Fixed Top) */}
            <div className="flex justify-between items-center pb-3 shrink-0 border-b border-sky-100 dark:border-sky-900/40 mb-3">
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <FileCheck className="w-5 h-5 text-sky-600" /> Faculty Training & Evaluation Scheduler
                </h3>
              </div>
              <button
                type="button"
                onClick={() => { setIsAddAssessmentModalOpen(false); setAssessmentWizardStep(1); }}
                className="p-1 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* STEP PROGRESS INDICATOR (Fixed Top) */}
            <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-2xl border border-slate-200/60 dark:border-slate-800 shrink-0 mb-4">
              <div
                onClick={() => setAssessmentWizardStep(1)}
                className={`flex-1 flex items-center gap-2.5 p-2 rounded-xl cursor-pointer transition-all ${assessmentWizardStep === 1
                    ? 'bg-sky-600 text-white font-bold shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border'
                  }`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-[11px] ${assessmentWizardStep === 1 ? 'bg-white text-sky-600' : 'bg-slate-100 dark:bg-slate-800 text-slate-700'
                  }`}>
                  1
                </div>
                <div>
                  <p className="text-[9px] uppercase font-black opacity-80">Step 1 of 2</p>
                  <p className="text-xs font-bold leading-tight">Assessment Details</p>
                </div>
              </div>

              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />

              <div
                onClick={() => {
                  if (wizardStep1.assessmentName.trim()) setAssessmentWizardStep(2);
                }}
                className={`flex-1 flex items-center gap-2.5 p-2 rounded-xl transition-all ${assessmentWizardStep === 2
                    ? 'bg-sky-600 text-white font-bold shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border opacity-75'
                  }`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-[11px] ${assessmentWizardStep === 2 ? 'bg-white text-sky-600' : 'bg-slate-100 dark:bg-slate-800 text-slate-700'
                  }`}>
                  2
                </div>
                <div>
                  <p className="text-[9px] uppercase font-black opacity-80">Step 2 of 2</p>
                  <p className="text-xs font-bold leading-tight">Schedule & Participants</p>
                </div>
              </div>
            </div>

            {/* SCROLLABLE BODY AREA */}
            <div className="flex-1 overflow-y-auto min-h-0 pr-1.5 space-y-4">
              {assessmentWizardStep === 1 ? (
                <div className="space-y-4">
                  {/* Quick Evaluation Presets */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    <span className="text-[10px] font-black uppercase text-slate-400 shrink-0">Quick Presets:</span>
                    {[
                      { name: 'Digital Pedagogy & Smart Classroom Skills Assessment', type: 'Digital Skills Test', category: 'Knowledge', marks: 100, pass: 40 },
                      { name: 'Subject Knowledge Mastery & Curriculum Evaluation', type: 'Subject Knowledge Test', category: 'Knowledge', marks: 100, pass: 50 },
                      { name: 'Classroom Discipline & Student Engagement Evaluation', type: 'Classroom Observation', category: 'Observation', marks: 50, pass: 25 },
                      { name: 'POCSO & Child Protection Compliance Quiz', type: 'Safety Assessment', category: 'Validation', marks: 50, pass: 35 }
                    ].map((preset, pIdx) => (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => {
                          setWizardStep1({
                            ...wizardStep1,
                            assessmentName: preset.name,
                            assessmentType: preset.type as any,
                            category: preset.category as any,
                            totalMarks: preset.marks,
                            passingMarks: preset.pass
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800 text-[10px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                      >
                        + {preset.type}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="block font-bold text-slate-900 dark:text-white mb-1">Assessment Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Digital Pedagogy & Smart Board Competency Test"
                      value={wizardStep1.assessmentName}
                      onChange={e => setWizardStep1({ ...wizardStep1, assessmentName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border text-xs font-semibold focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-900 dark:text-white mb-1">Assessment Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <select
                        required
                        value={wizardStep1.assessmentType}
                        onChange={e => setWizardStep1({ ...wizardStep1, assessmentType: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold text-xs cursor-pointer"
                      >
                        <option value="">Select Assessment Type...</option>
                        <option value="Subject Knowledge Test">Subject Knowledge Test</option>
                        <option value="Teaching Competency">Teaching Competency</option>
                        <option value="Practical Demonstration">Practical Demonstration</option>
                        <option value="Classroom Observation">Classroom Observation</option>
                        <option value="Viva">Viva / Interview</option>
                        <option value="Online Assessment">Online Assessment</option>
                        <option value="Offline Assessment">Offline Assessment</option>
                        <option value="Digital Skills Test">Digital Skills Test</option>
                        <option value="Safety Assessment">Safety Assessment</option>
                        <option value="Internal Promotion Assessment">Internal Promotion Assessment</option>
                        <option value="Compliance Assessment">Compliance Assessment</option>
                        <option value="Custom Assessment">Custom Assessment</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-900 dark:text-white mb-1">Assessment Category <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <select
                        required
                        value={wizardStep1.category}
                        onChange={e => setWizardStep1({ ...wizardStep1, category: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold text-xs cursor-pointer"
                      >
                        <option value="">Select Assessment Category...</option>
                        <option value="Knowledge">Knowledge</option>
                        <option value="Practical">Practical</option>
                        <option value="Observation">Observation</option>
                        <option value="Interview">Interview</option>
                        <option value="Certification">Certification</option>
                        <option value="Performance Evaluation">Performance Evaluation</option>
                        <option value="Validation">Validation</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-900 dark:text-white mb-1">Total Marks <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <input
                        type="number"
                        min={1}
                        placeholder="e.g. 100"
                        value={wizardStep1.totalMarks}
                        onChange={e => setWizardStep1({ ...wizardStep1, totalMarks: e.target.value === '' ? '' : Math.max(1, Number(e.target.value)) })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-900 dark:text-white mb-1">Passing Marks <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <input
                        type="number"
                        min={1}
                        max={Number(wizardStep1.totalMarks) || 100}
                        placeholder="e.g. 40"
                        value={wizardStep1.passingMarks}
                        onChange={e => setWizardStep1({ ...wizardStep1, passingMarks: e.target.value === '' ? '' : Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-900 dark:text-white mb-1">Grading Scheme</label>
                      <select
                        value={wizardStep1.gradingScheme}
                        onChange={e => setWizardStep1({ ...wizardStep1, gradingScheme: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-semibold text-xs cursor-pointer"
                      >
                        <option value="">Select Grading Scheme...</option>
                        <option value="Letter Grade (A+, A, B, C, F)">Letter Grade (A+, A, B, C, F)</option>
                        <option value="Percentage (%)">Percentage (%)</option>
                        <option value="Pass / Fail Only">Pass / Fail Only</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-900 dark:text-white mb-1">Description</label>
                    <textarea
                      rows={2}
                      placeholder="Enter overview of assessment goals and competencies measured..."
                      value={wizardStep1.description}
                      onChange={e => setWizardStep1({ ...wizardStep1, description: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-900 dark:text-white mb-1">Assessment Instructions</label>
                    <textarea
                      rows={2}
                      placeholder="Specify guidelines for candidates during the test..."
                      value={wizardStep1.instructions}
                      onChange={e => setWizardStep1({ ...wizardStep1, instructions: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Target Audience Filters */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border space-y-3">
                    <span className="font-extrabold text-xs text-slate-900 dark:text-white block">1. Participant Selection Filters</span>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block font-semibold text-[10px] text-slate-500 mb-0.5">Employee Type</label>
                        <select
                          value={wizardStep2.targetEmployeeType}
                          onChange={e => setWizardStep2({ ...wizardStep2, targetEmployeeType: e.target.value as any })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        >
                          <option value="">Select Employee Type...</option>
                          <option value="Teaching Staff">Teaching Staff</option>
                          <option value="Non-Teaching Staff">Non-Teaching Staff</option>
                          <option value="Both">Both (All Staff)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[10px] text-slate-500 mb-0.5">Branch <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <select
                          value={wizardStep2.branch}
                          onChange={e => setWizardStep2({ ...wizardStep2, branch: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        >
                          <option value="All">All Branches</option>
                          {branches.map((b: any) => {
                            const bName = typeof b === 'string' ? b : b?.name || b?.branchName;
                            if (!bName) return null;
                            return <option key={bName} value={bName}>{bName}</option>;
                          })}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[10px] text-slate-500 mb-0.5">Department <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <select
                          value={wizardStep2.department}
                          onChange={e => setWizardStep2({ ...wizardStep2, department: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        >
                          <option value="All">All Departments</option>
                          <option value="Academics">Academics (Teaching Staff)</option>
                          {availableDepartments.map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-[10px] text-slate-500 mb-0.5">Designation</label>
                        <select
                          value={wizardStep2.designation}
                          onChange={e => setWizardStep2({ ...wizardStep2, designation: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        >
                          <option value="All">All Designations</option>
                          {availableDesignations.map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 space-y-2">
                      <div className="flex items-center justify-between bg-sky-50/70 dark:bg-slate-800/80 p-2.5 rounded-xl border border-sky-100 dark:border-slate-700">
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={
                                matchingAssessmentCandidates.length > 0 &&
                                selectedAssessmentCandidateIds.length === matchingAssessmentCandidates.length
                              }
                              onChange={e => {
                                if (e.target.checked) {
                                  setSelectedAssessmentCandidateIds(matchingAssessmentCandidates.map(s => s.id));
                                } else {
                                  setSelectedAssessmentCandidateIds([]);
                                }
                              }}
                              className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                            />
                            <span>Select All Employees ({matchingAssessmentCandidates.length})</span>
                          </label>
                          <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                            • {selectedAssessmentCandidateIds.length} Selected
                          </span>
                        </div>
                        {selectedAssessmentCandidateIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedAssessmentCandidateIds([])}
                            className="text-[11px] font-extrabold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            Clear Selection
                          </button>
                        )}
                      </div>

                      {/* Single Dropdown to Select Candidates directly */}
                      <div className="relative">
                        <select
                          value=""
                          onChange={e => {
                            const val = e.target.value;
                            if (!val) return;
                            if (val === 'SELECT_ALL') {
                              setSelectedAssessmentCandidateIds(matchingAssessmentCandidates.map(s => s.id));
                            } else if (val === 'DESELECT_ALL') {
                              setSelectedAssessmentCandidateIds([]);
                            } else if (val === 'SELECT_1') {
                              setSelectedAssessmentCandidateIds(matchingAssessmentCandidates.slice(0, 1).map(s => s.id));
                            } else if (val === 'SELECT_2') {
                              setSelectedAssessmentCandidateIds(matchingAssessmentCandidates.slice(0, 2).map(s => s.id));
                            } else if (val === 'SELECT_3') {
                              setSelectedAssessmentCandidateIds(matchingAssessmentCandidates.slice(0, 3).map(s => s.id));
                            } else {
                              if (!selectedAssessmentCandidateIds.includes(val)) {
                                setSelectedAssessmentCandidateIds([...selectedAssessmentCandidateIds, val]);
                              } else {
                                setSelectedAssessmentCandidateIds(selectedAssessmentCandidateIds.filter(id => id !== val));
                              }
                            }
                          }}
                          className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-extrabold text-slate-900 dark:text-white outline-none cursor-pointer hover:border-sky-500 focus:ring-2 focus:ring-sky-500/20 shadow-xs"
                        >
                          <option value="">Select Candidate from Dropdown...</option>
                          <optgroup label="⚡ Selection Actions">
                            <option value="SELECT_ALL">Select All Candidates ({matchingAssessmentCandidates.length})</option>
                            <option value="DESELECT_ALL">Deselect All Candidates</option>
                          </optgroup>
                          <optgroup label="👥 Available Staff Members">
                            {matchingAssessmentCandidates.map(emp => {
                              const isSelected = selectedAssessmentCandidateIds.includes(emp.id);
                              return (
                                <option key={emp.id} value={emp.id}>
                                  {isSelected ? '✓ [Selected] ' : '+ [Add] '} {emp.firstName} {emp.lastName} — {emp.designation || emp.role} ({emp.department || 'Academics'})
                                </option>
                              );
                            })}
                          </optgroup>
                        </select>
                      </div>

                      <div className="max-h-40 overflow-y-auto space-y-1 pr-1 border rounded-xl p-1 bg-white/50 dark:bg-slate-900/50">
                        {matchingAssessmentCandidates.length === 0 ? (
                          <div className="p-4 text-center text-xs font-bold text-slate-400">
                            No staff members found matching the selected filters.
                          </div>
                        ) : (
                          matchingAssessmentCandidates.map(emp => (
                            <label key={emp.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-sky-50/60 dark:hover:bg-slate-800 cursor-pointer transition-colors">
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={selectedAssessmentCandidateIds.includes(emp.id)}
                                  onChange={e => {
                                    if (e.target.checked) setSelectedAssessmentCandidateIds([...selectedAssessmentCandidateIds, emp.id]);
                                    else setSelectedAssessmentCandidateIds(selectedAssessmentCandidateIds.filter(id => id !== emp.id));
                                  }}
                                  className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                                />
                                <div>
                                  <span className="font-extrabold text-xs text-slate-900 dark:text-white block">{emp.firstName} {emp.lastName}</span>
                                  <span className="text-[10px] font-bold text-slate-400 font-mono">{emp.id}</span>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold text-[10px]">{emp.designation || emp.role}</span>
                                <span className="text-[10px] text-slate-400 block font-medium">{emp.department || 'General'}{emp.branch ? ` • ${emp.branch}` : ''}</span>
                              </div>
                            </label>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Schedule & Timing Details */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border space-y-3">
                    <span className="font-extrabold text-xs text-slate-900 dark:text-white block">2. Date, Time & Venue Configuration</span>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold mb-1">Assessment Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <input
                          type="date"
                          required
                          min={todayDateStr}
                          value={wizardStep2.assessmentDate}
                          onChange={e => setWizardStep2({ ...wizardStep2, assessmentDate: e.target.value })}
                          onClick={e => (e.target as any).showPicker?.()}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-mono font-bold text-xs cursor-pointer"
                        />
                      </div>

                      <div>
                        <label className="block font-bold mb-1">Start Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <input
                          type="time"
                          required
                          value={wizardStep2.startTime}
                          onChange={e => setWizardStep2({ ...wizardStep2, startTime: e.target.value })}
                          onClick={e => (e.target as any).showPicker?.()}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        />
                      </div>

                      <div>
                        <label className="block font-bold mb-1">End Time <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                        <input
                          type="time"
                          required
                          value={wizardStep2.endTime}
                          onChange={e => setWizardStep2({ ...wizardStep2, endTime: e.target.value })}
                          onClick={e => (e.target as any).showPicker?.()}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold mb-1">Assessment Mode</label>
                        <select
                          value={wizardStep2.mode}
                          onChange={e => setWizardStep2({ ...wizardStep2, mode: e.target.value as any })}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border font-bold text-xs cursor-pointer"
                        >
                          <option value="Offline">Offline (Exam Hall)</option>
                          <option value="Online">Online (Computer Portal)</option>
                          <option value="Practical">Practical Demonstration</option>
                          <option value="Classroom Observation">Classroom Observation</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold mb-1">Venue / Location</label>
                        <input
                          type="text"
                          placeholder="e.g. Smart Assessment Hall A"
                          value={wizardStep2.venue}
                          onChange={e => setWizardStep2({ ...wizardStep2, venue: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Evaluator Assignment & Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Main Evaluator <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Academic Director"
                        value={wizardStep2.evaluatorName}
                        onChange={e => setWizardStep2({ ...wizardStep2, evaluatorName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                      />
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Co-Evaluator (Optional)</label>
                      <input
                        type="text"
                        placeholder="e.g. Vice Principal"
                        value={wizardStep2.coEvaluatorName}
                        onChange={e => setWizardStep2({ ...wizardStep2, coEvaluatorName: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                      />
                    </div>
                  </div>

                  {/* Checkboxes Configuration */}
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border grid grid-cols-2 gap-2 font-semibold">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wizardStep2.options.notifyParticipants}
                        onChange={e => setWizardStep2({ ...wizardStep2, options: { ...wizardStep2.options, notifyParticipants: e.target.checked } })}
                      />
                      <span>Notify Participants (In-App / Email)</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wizardStep2.options.addToCalendar}
                        onChange={e => setWizardStep2({ ...wizardStep2, options: { ...wizardStep2.options, addToCalendar: e.target.checked } })}
                      />
                      <span>Add to Academic Calendar</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wizardStep2.options.generateCertificatesOnCompletion}
                        onChange={e => setWizardStep2({ ...wizardStep2, options: { ...wizardStep2.options, generateCertificatesOnCompletion: e.target.checked } })}
                      />
                      <span>Auto Certificates on Pass</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wizardStep2.options.publishImmediately}
                        onChange={e => setWizardStep2({ ...wizardStep2, options: { ...wizardStep2.options, publishImmediately: e.target.checked } })}
                      />
                      <span>Publish Schedule Immediately</span>
                    </label>
                  </div>

                  {/* REVIEW SUMMARY SUMMARY CARD */}
                  <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 space-y-2">
                    <h4 className="font-extrabold text-xs text-sky-900 dark:text-sky-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-sky-600" /> Review Assessment Summary
                    </h4>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                      <p><strong>Name:</strong> {wizardStep1.assessmentName || 'Not Set'}</p>
                      <p><strong>Type:</strong> {wizardStep1.assessmentType} ({wizardStep1.category})</p>
                      <p><strong>Candidates:</strong> {selectedAssessmentCandidateIds.length} Employees</p>
                      <p><strong>Schedule:</strong> {wizardStep2.assessmentDate || 'Date Not Set'} ({wizardStep2.startTime || 'Start Time Not Set'} - {wizardStep2.endTime || 'End Time Not Set'})</p>
                      <p><strong>Evaluator:</strong> {wizardStep2.evaluatorName || 'Not Assigned'}</p>
                      <p><strong>Passing Score:</strong> {wizardStep1.passingMarks} / {wizardStep1.totalMarks} Marks</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer (Fixed Bottom, Always Visible, Never Cut Off!) */}
            <div className="flex items-center justify-between pt-3.5 mt-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
              {assessmentWizardStep === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsAddAssessmentModalOpen(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleProceedToStep2}
                    className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    Next: Schedule & Participants <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setAssessmentWizardStep(1)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    ← Back to Step 1
                  </button>
                  <button
                    type="button"
                    onClick={handleScheduleWizardSubmit}
                    className="px-6 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Confirm & Schedule Assessment
                  </button>
                </>
              )}
            </div>

          </div>
        </div>
      )}

      {/* RECORD ATTENDANCE MODAL */}
      {isAttendanceModalOpen && selectedWorkshopForAttendance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col text-xs">
            <div className="flex justify-between items-center border-b border-sky-100 dark:border-sky-900/40 pb-3">
              <h3 className="font-bold text-slate-900 dark:text-white">Record Workshop Attendance: {selectedWorkshopForAttendance.workshopName}</h3>
              <button onClick={() => setIsAttendanceModalOpen(false)}><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2">
              {selectedWorkshopForAttendance.participants.map(p => (
                <div key={p.employeeId} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 flex justify-between items-center border border-slate-100 dark:border-slate-700">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{p.employeeName}</p>
                    <p className="text-[10px] text-slate-500">{p.designation} • {p.department}</p>
                  </div>
                  <select
                    value={p.attendanceStatus}
                    onChange={e => {
                      const val = e.target.value as any;
                      setSelectedWorkshopForAttendance({
                        ...selectedWorkshopForAttendance,
                        participants: selectedWorkshopForAttendance.participants.map(item => item.employeeId === p.employeeId ? { ...item, attendanceStatus: val } : item)
                      });
                    }}
                    className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-xs"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Excused">Excused</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-sky-100 dark:border-sky-900/40">
              <button onClick={() => setIsAttendanceModalOpen(false)} className="px-4 py-2 bg-slate-200 dark:bg-slate-700 rounded-xl font-bold">Cancel</button>
              <button onClick={() => handleSaveAttendance(selectedWorkshopForAttendance.id)} className="px-5 py-2 bg-emerald-600 text-white font-bold rounded-xl shadow-md">Save Attendance</button>
            </div>
          </div>
        </div>
      )}

      {/* RECORD EVALUATION MODAL */}
      {isEvaluateModalOpen && selectedAssessmentForEvaluation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col text-xs">
            <div className="flex justify-between items-center border-b border-sky-100 dark:border-sky-900/40 pb-3">
              <h3 className="font-bold text-slate-900 dark:text-white">Record Evaluation Marks: {selectedAssessmentForEvaluation.assessmentName}</h3>
              <button onClick={() => setIsEvaluateModalOpen(false)}><X className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3">
              {selectedAssessmentForEvaluation.results.map(r => (
                <div key={r.employeeId} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 space-y-2">
                  <div className="flex justify-between items-center">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{r.employeeName}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{r.designation} • {r.department}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-600 dark:text-slate-300">Score:</span>
                      <input
                        type="number"
                        min={0}
                        max={selectedAssessmentForEvaluation.totalMarks}
                        placeholder="--"
                        value={evaluationScores[r.employeeId]?.marksObtained ?? ''}
                        onChange={e => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setEvaluationScores(prev => ({
                              ...prev,
                              [r.employeeId]: { ...prev[r.employeeId], marksObtained: '', remarks: prev[r.employeeId]?.remarks || '' }
                            }));
                            return;
                          }
                          const val = Number(raw);
                          if (val > selectedAssessmentForEvaluation.totalMarks) {
                            addToast('warning', 'Score Limit Exceeded', `Score cannot exceed maximum marks (${selectedAssessmentForEvaluation.totalMarks}).`);
                            return;
                          }
                          setEvaluationScores(prev => ({
                            ...prev,
                            [r.employeeId]: { ...prev[r.employeeId], marksObtained: val, remarks: prev[r.employeeId]?.remarks || '' }
                          }));
                        }}
                        className={`w-20 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border font-mono font-bold text-right text-xs outline-none focus:ring-2 ${evaluationScores[r.employeeId]?.marksObtained !== '' &&
                            Number(evaluationScores[r.employeeId]?.marksObtained) > selectedAssessmentForEvaluation.totalMarks
                            ? 'border-rose-500 text-rose-600 focus:ring-rose-500/20'
                            : 'border-slate-300 dark:border-slate-700 focus:ring-sky-500/20'
                          }`}
                      />
                      <span className="font-bold text-slate-400">/ {selectedAssessmentForEvaluation.totalMarks}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-sky-100 dark:border-sky-900/40">
              <button onClick={() => setIsEvaluateModalOpen(false)} className="px-4 py-2 bg-slate-200 rounded-xl font-bold">Cancel</button>
              <button onClick={() => handleSaveEvaluation(selectedAssessmentForEvaluation.id)} className="px-5 py-2 bg-sky-600 text-white font-bold rounded-xl shadow-md">Publish Results & Certificates</button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE CERTIFICATE MODAL */}
      {selectedCertificateForPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-3xl max-w-2xl w-full p-8 shadow-2xl space-y-6 text-center text-slate-900 dark:text-white relative">
            <button onClick={() => setSelectedCertificateForPreview(null)} className="absolute top-4 right-4 text-slate-400"><X className="w-6 h-6" /></button>

            {/* Certificate Header */}
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-2">
                <GraduationCap className="w-8 h-8 text-amber-500" />
                <h2 className="text-xl font-black italic tracking-widest text-amber-600">PIRNAV SCHOOLS ERP</h2>
              </div>
              <p className="text-[10px] uppercase font-bold tracking-widest text-slate-400">Centre for Professional Excellence & Faculty Development</p>
            </div>

            <div className="border-t border-b border-amber-200/60 dark:border-amber-900/40 py-6 space-y-3">
              <h3 className="text-2xl font-serif font-black text-slate-900 dark:text-white uppercase tracking-wide">Certificate of Achievement</h3>
              <p className="text-xs text-slate-500 italic">This is proudly presented to</p>
              <h4 className="text-xl font-black text-brand-600 dark:text-brand-400 underline decoration-amber-400">{selectedCertificateForPreview.employeeName}</h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                for successful completion and high performance in the <strong>{selectedCertificateForPreview.programType}</strong> program titled:
              </p>
              <p className="text-base font-extrabold text-slate-900 dark:text-white mt-1">"{selectedCertificateForPreview.programName}"</p>
            </div>

            <div className="flex justify-between items-center text-left text-xs text-slate-500 pt-2 font-mono">
              <div>
                <p><strong>Certificate No:</strong> {selectedCertificateForPreview.certificateNumber}</p>
                <p><strong>Issue Date:</strong> {selectedCertificateForPreview.completionDate}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-800 dark:text-slate-200">{selectedCertificateForPreview.issuedBy}</p>
                <p className="text-[10px] text-slate-400">Authorized Signatory</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t">
              <button
                onClick={() => window.print()}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold rounded-xl flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Certificate
              </button>
              <button
                onClick={() => setSelectedCertificateForPreview(null)}
                className="px-5 py-2 bg-amber-600 text-white font-bold rounded-xl shadow-md"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workshop Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deletingWorkshop}
        title="Delete Workshop / FDP"
        message={`Are you sure you want to delete '${deletingWorkshop?.workshopName || 'this workshop'}'? This action cannot be undone.`}
        confirmLabel="Delete Workshop"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={() => {
          if (deletingWorkshop) {
            deleteWorkshop(deletingWorkshop.id);
            addToast('error', 'Workshop Deleted', 'Workshop removed successfully.');
            setDeletingWorkshop(null);
          }
        }}
        onCancel={() => setDeletingWorkshop(null)}
      />

      {/* Assessment Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deletingAssessment}
        title="Delete Assessment Evaluation"
        message={`Are you sure you want to delete '${deletingAssessment?.assessmentName || 'this assessment'}'? This action cannot be undone.`}
        confirmLabel="Delete Assessment"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={() => {
          if (deletingAssessment) {
            deleteAssessment(deletingAssessment.id);
            addToast('error', 'Assessment Deleted', 'Evaluation assessment removed successfully.');
            setDeletingAssessment(null);
          }
        }}
        onCancel={() => setDeletingAssessment(null)}
      />

    </div>
  );
};
export default TrainingContainerView;
