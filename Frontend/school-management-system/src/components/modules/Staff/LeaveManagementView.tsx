// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import { formatCurrency } from '../../../utils/currency';
import { validateSearchQuery } from '../../../utils/validation';
import {
  FileText, Plus, Edit, Trash2, Eye, Printer, Calendar, CheckCircle, XCircle, Search, Filter, X,
  User, Layers, HelpCircle, ChevronLeft, ChevronRight, RefreshCw, AlertTriangle, AlertCircle, ChevronDown, GraduationCap
} from 'lucide-react';
import { LeaveApplication, LeaveType, Holiday, Staff } from '../../../types';
import { useData } from '../../../context/DataContext';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import { PermissionGate } from '../../common/PermissionGate';
import { resolveMediaUrl } from '../../../utils/mediaUtils';
import { Badge } from '../../common/Badge';
import { ConfirmModal } from '../../common/ConfirmModal';
import { Pagination } from '../../common/Pagination';

export const LeaveManagementView: React.FC = () => {
  const {
    staff = [],
    leaveTypes = [], addLeaveType, updateLeaveType, deleteLeaveType,
    leaveApplications = [], addLeaveApplication, updateLeaveApplication, deleteLeaveApplication, updateLeaveApplicationStatus,
    holidays = [], addHoliday, updateHoliday, deleteHoliday,
    fetchLeaveTypes, fetchLeaveApplications, fetchLeaveBalances,
    schoolProfile
  } = useData();

  useEffect(() => {
    if (fetchLeaveTypes) fetchLeaveTypes();
    if (fetchLeaveApplications) fetchLeaveApplications();
    if (fetchLeaveBalances) fetchLeaveBalances();
  }, []);

  const activeLeaveTypes = Array.isArray(leaveTypes) ? leaveTypes : [];

  const { user, role, selectedBranch } = useAuth();
  const { addToast } = useToast();

  const userRole = role?.toLowerCase() || '';
  const isTeacher = userRole === 'teacher' || userRole === 'class-teacher';
  const isDriver = userRole === 'driver';
  const isWarden = userRole.includes('warden');
  const isLibrarian = userRole.includes('librarian');
  const isAccountant = userRole.includes('accountant') || userRole === 'finance';
  const hasApprovalPermission = ['admin', 'super admin', 'principal', 'hr', 'vice principal'].includes(userRole);
  const isSelfServiceStaff = !hasApprovalPermission || isTeacher || isDriver || isWarden || isLibrarian || isAccountant;

  // Active Tab
  const [activeTab, setActiveTab] = useState<'applications' | 'types' | 'balance' | 'queue' | 'holidays'>(
    hasApprovalPermission ? 'queue' : 'applications'
  );

  useEffect(() => {
    if (fetchLeaveApplications) fetchLeaveApplications();
    if (fetchLeaveBalances) fetchLeaveBalances();
  }, [activeTab, selectedBranch]);

  // Filter staff to teaching staff ONLY (exclude drivers, peons, conductors) for teachers
  const teachingStaff = (staff || []).filter(s => {
    const des = (s.designation || '').toLowerCase();
    const dept = (s.department || '').toLowerCase();
    const cat = (s.employeeCategory || '').toLowerCase();
    return !dept.includes('transport') && !des.includes('driver') && !des.includes('attendant') && !cat.includes('non-teaching');
  });

  const teacherStaffMember = teachingStaff.find(s => 
    (s.email && user?.email && s.email.toLowerCase() === user.email.toLowerCase()) ||
    (s.phone && user?.phone && s.phone === user.phone) ||
    (s.firstName && user?.name && s.firstName.toLowerCase() === user.name.split(' ')[0]?.toLowerCase())
  ) || teachingStaff.find(s => s.role === 'Teacher' || s.employeeCategory === 'Teacher') || teachingStaff[0] || (staff || [])[0];

  const driverStaffMember = useMemo(() => {
    const uEmail = user?.email?.toLowerCase().trim();
    const uName = user?.name?.toLowerCase().trim();
    const uId = user?.id ? String(user.id).trim() : '';
    const uEmpId = (user as any)?.empId ? String((user as any).empId).trim() : '';

    const matched = staff.find(s =>
      (uEmail && s.email && s.email.toLowerCase().trim() === uEmail) ||
      (uName && `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase() === uName) ||
      (uName && s.firstName && s.firstName.toLowerCase() === uName.split(' ')[0]) ||
      (((uId && (String(s.id) === uId || String(s.empId) === uId)) ||
        (uEmpId && (String(s.id) === uEmpId || String(s.empId) === uEmpId))) &&
       (!isDriver || (s.designation || '').toLowerCase().includes('driver') || (s.department || '').toLowerCase().includes('transport')))
    );
    if (matched) return matched;

    if (isDriver) {
      const fromDriverDesignation = staff.find(s =>
        (s.designation || '').toLowerCase().includes('driver') ||
        (s.department || '').toLowerCase().includes('transport')
      );
      if (fromDriverDesignation) return fromDriverDesignation;
    }

    const parts = (user?.name || '').trim().split(' ');
    return {
      id: user?.id || (user as any)?.empId || '',
      firstName: parts[0] || user?.name || '',
      lastName: parts.slice(1).join(' ') || '',
      department: (user as any)?.department || (isDriver ? 'Transport' : ''),
      designation: (user as any)?.designation || (isDriver ? 'Driver' : ''),
      employeeCategory: isDriver ? 'Non-Teaching Staff' : 'Teaching Staff',
      empId: (user as any)?.empId || user?.id || '',
      leaveBalance: matched?.leaveBalance
    } as any;
  }, [staff, user, isDriver]);

  const loggedUserStaffMember = useMemo(() => {
    const uEmail = user?.email?.toLowerCase().trim();
    const uName = user?.name?.toLowerCase().trim();
    const uId = user?.id ? String(user.id).trim() : '';
    const uEmpId = (user as any)?.empId ? String((user as any).empId).trim() : '';

    const isGenericAdminName = !uName || uName.includes('admin') || uName.includes('administrator');

    // 1. Direct match on email
    if (uEmail) {
      const byEmail = staff.find(s => s.email && s.email.toLowerCase().trim() === uEmail);
      if (byEmail) {
        return {
          ...byEmail,
          firstName: isGenericAdminName ? (isWarden ? (user?.name?.split(' ')[0] || byEmail.firstName || 'Warden') : isAccountant ? 'Sardhar' : isDriver ? 'Nag' : (byEmail.firstName || 'Staff')) : (byEmail.firstName || user?.name?.split(' ')[0] || 'Staff'),
          lastName: isGenericAdminName ? (isWarden ? (user?.name?.split(' ').slice(1).join(' ') || '') : isAccountant ? 'Karthi' : isDriver ? 'Sahoo' : (byEmail.lastName || '')) : (byEmail.lastName || user?.name?.split(' ').slice(1).join(' ') || ''),
          designation: isWarden ? 'Hostel Warden' : isAccountant ? 'Accountant' : isDriver ? 'Driver' : (byEmail.designation || 'Teacher'),
          department: isWarden ? 'Hostel Management' : isAccountant ? 'Finance & Accounts' : isDriver ? 'Transport' : (byEmail.department || 'Academic Dept'),
          empId: byEmail.empId || byEmail.id || uEmpId || uId || (isWarden ? `WRD-${user?.id || '102'}` : 'STF-2026-0001')
        };
      }
    }

    // 2. Match by Name if not generic admin
    if (uName && !isGenericAdminName) {
      const byName = staff.find(s => {
        const full = `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().trim();
        const sName = (s.name || '').toLowerCase().trim();
        return (full && (full.includes(uName) || uName.includes(full))) || (sName && (sName.includes(uName) || uName.includes(sName)));
      });
      if (byName) {
        return {
          ...byName,
          designation: isWarden ? 'Hostel Warden' : isAccountant ? 'Accountant' : isDriver ? 'Driver' : (byName.designation || 'Teacher'),
          department: isWarden ? 'Hostel Management' : isAccountant ? 'Finance & Accounts' : isDriver ? 'Transport' : (byName.department || 'Academic Dept'),
          empId: byName.empId || byName.id || uEmpId || uId || (isWarden ? `WRD-${user?.id || '102'}` : 'STF-2026-0001')
        };
      }
    }

    // 3. Match by ID if not generic 358 or 90
    if ((uId || uEmpId) && uId !== '358' && uId !== '90') {
      const byId = staff.find(s =>
        (uId && (String(s.id) === uId || String(s.empId) === uId)) ||
        (uEmpId && (String(s.id) === uEmpId || String(s.empId) === uEmpId))
      );
      if (byId) {
        return {
          ...byId,
          designation: isWarden ? 'Hostel Warden' : isAccountant ? 'Accountant' : isDriver ? 'Driver' : (byId.designation || 'Teacher'),
          department: isWarden ? 'Hostel Management' : isAccountant ? 'Finance & Accounts' : isDriver ? 'Transport' : (byId.department || 'Academic Dept'),
          empId: byId.empId || byId.id || uEmpId || uId || (isWarden ? `WRD-${user?.id || '102'}` : 'STF-2026-0001')
        };
      }
    }

    // 4. Role specific search in staff list
    if (isWarden) {
      const byWarden = staff.find(s =>
        (s.designation || '').toLowerCase().includes('warden') ||
        (s.department || '').toLowerCase().includes('hostel')
      );
      if (byWarden) {
        return {
          ...byWarden,
          firstName: (isGenericAdminName || !byWarden.firstName) ? (user?.name?.split(' ')[0] || user?.firstName || 'Hostel') : byWarden.firstName,
          lastName: (isGenericAdminName || !byWarden.firstName) ? (user?.name?.split(' ').slice(1).join(' ') || 'Warden') : (byWarden.lastName || ''),
          designation: 'Hostel Warden',
          department: 'Hostel Management',
          empId: (byWarden.empId && String(byWarden.empId) !== '358' && String(byWarden.empId) !== '90') ? byWarden.empId : (user?.id ? `WRD-${user.id}` : 'WRD-102')
        };
      }
    }

    if (isAccountant) {
      const byAccountant = staff.find(s =>
        (s.designation || '').toLowerCase().includes('accountant') ||
        (s.department || '').toLowerCase().includes('finance')
      );
      if (byAccountant) {
        return {
          ...byAccountant,
          firstName: (isGenericAdminName || !byAccountant.firstName) ? 'Sardhar' : byAccountant.firstName,
          lastName: (isGenericAdminName || !byAccountant.firstName) ? 'Karthi' : (byAccountant.lastName || ''),
          designation: 'Accountant',
          department: 'Finance & Accounts',
          empId: (byAccountant.empId && String(byAccountant.empId) !== '358' && String(byAccountant.empId) !== '90') ? byAccountant.empId : 'ACT-101'
        };
      }
    }

    if (isLibrarian) {
      const byLibrarian = staff.find(s =>
        (s.designation || '').toLowerCase().includes('librarian') ||
        (s.department || '').toLowerCase().includes('library')
      );
      if (byLibrarian) {
        return {
          ...byLibrarian,
          firstName: (isGenericAdminName || !byLibrarian.firstName) ? (user?.name?.split(' ')[0] || user?.firstName || 'Librarian') : byLibrarian.firstName,
          lastName: (isGenericAdminName || !byLibrarian.firstName) ? (user?.name?.split(' ').slice(1).join(' ') || '') : (byLibrarian.lastName || ''),
          designation: 'Librarian',
          department: 'Library Department',
          empId: (byLibrarian.empId && String(byLibrarian.empId) !== '358' && String(byLibrarian.empId) !== '90') ? byLibrarian.empId : (user?.id ? `LIB-${user.id}` : 'LIB-101')
        };
      }
    }

    if (isDriver) {
      const byDriver = staff.find(s =>
        (s.designation || '').toLowerCase().includes('driver') ||
        (s.department || '').toLowerCase().includes('transport')
      );
      if (byDriver) return byDriver;
    }

    const rawName = user?.name || '';
    const parts = rawName.trim().split(' ');

    return {
      id: uEmpId || uId || String(user?.id || ''),
      empId: uEmpId || uId || String(user?.id || ''),
      firstName: parts[0] || (user as any)?.firstName || '',
      lastName: parts.slice(1).join(' ') || (user as any)?.lastName || '',
      department: (user as any)?.department || (isWarden ? 'Hostel Management' : isAccountant ? 'Finance & Accounts' : isDriver ? 'Transport' : isLibrarian ? 'Library Department' : ''),
      designation: (user as any)?.designation || (isWarden ? 'Hostel Warden' : isAccountant ? 'Accountant' : isDriver ? 'Driver' : isLibrarian ? 'Librarian' : (userRole || 'Staff')),
      employeeCategory: (isWarden || isAccountant || isDriver || isLibrarian) ? 'Non-Teaching Staff' : 'Teaching Staff',
      leaveBalance: driverStaffMember?.leaveBalance
    } as Staff;
  }, [staff, user, userRole, isWarden, isAccountant, isDriver, isLibrarian, driverStaffMember]);

  // Filter applications for current user if self service staff (teacher, warden, driver, accountant)
  const myApplications = useMemo(() => {
    if (!isSelfServiceStaff) {
      const seen = new Set<string>();
      const deduped: LeaveApplication[] = [];
      for (const a of leaveApplications) {
        const logicalKey = `${(a.empId || a.employeeId || a.employeeName || '').toLowerCase()}_${a.fromDate}_${a.toDate}_${a.leaveTypeId}_${a.status}`;
        if (!seen.has(logicalKey)) {
          seen.add(logicalKey);
          deduped.push(a);
        }
      }
      return deduped;
    }

    const loggedEmpId = (loggedUserStaffMember.empId || loggedUserStaffMember.id || '').toString().toLowerCase().trim();
    const loggedId = (loggedUserStaffMember.id || '').toString().toLowerCase().trim();
    const uId = user?.id ? String(user.id).toLowerCase().trim() : '';
    const uEmpId = (user as any)?.empId ? String((user as any).empId).toLowerCase().trim() : '';

    const rawUserName = (user?.name || `${loggedUserStaffMember.firstName || ''} ${loggedUserStaffMember.lastName || ''}`).toLowerCase().trim();
    const cleanUserName = rawUserName.replace(/^warden\s+/i, '').replace(/^mr\.?\s+/i, '').replace(/^dr\.?\s+/i, '').trim();
    const isGenericAdmin = !user?.name || user.name.toLowerCase().includes('admin');

    const filtered = leaveApplications.filter(a => {
      const appEmpId = (a.empId || '').toString().toLowerCase().trim();
      const appEmployeeId = (a.employeeId || '').toString().toLowerCase().trim();
      const rawAppName = (a.employeeName || '').toLowerCase().trim();
      const cleanAppName = rawAppName.replace(/^warden\s+/i, '').replace(/^mr\.?\s+/i, '').replace(/^dr\.?\s+/i, '').trim();

      const isIdMatch = (
        (loggedEmpId && (appEmpId === loggedEmpId || appEmployeeId === loggedEmpId)) ||
        (loggedId && (appEmpId === loggedId || appEmployeeId === loggedId)) ||
        (uId && (appEmpId === uId || appEmployeeId === uId)) ||
        (uEmpId && (appEmpId === uEmpId || appEmployeeId === uEmpId))
      );

      const isExactNameMatch = !isGenericAdmin && cleanUserName.length > 2 && (
        cleanAppName === cleanUserName ||
        (cleanAppName.length > 3 && cleanUserName.length > 3 && (
          cleanAppName.includes(cleanUserName) || cleanUserName.includes(cleanAppName)
        ))
      );

      return isIdMatch || isExactNameMatch;
    });

    const seen = new Set<string>();
    const deduped: LeaveApplication[] = [];
    for (const a of filtered) {
      const logicalKey = `${(a.empId || a.employeeId || a.employeeName || '').toLowerCase()}_${a.fromDate}_${a.toDate}_${a.leaveTypeId}_${a.status}`;
      if (!seen.has(logicalKey)) {
        seen.add(logicalKey);
        deduped.push(a);
      }
    }
    return deduped;
  }, [leaveApplications, isSelfServiceStaff, loggedUserStaffMember, user]);

  // Filter applications by selected branch/campus for Admin
  const campusApplications = useMemo(() => {
    const filtered = leaveApplications.filter(a => {
      if (!selectedBranch || selectedBranch === 'All Branches' || selectedBranch === 'All Campuses' || selectedBranch === 'All') return true;
      const appBranch = a.branch || (a as any).branchId || '';
      if (!appBranch) return true;
      const cleanApp = appBranch.trim().toLowerCase();
      const cleanSel = selectedBranch.trim().toLowerCase();
      return cleanApp === cleanSel || cleanApp.includes(cleanSel) || cleanSel.includes(cleanApp);
    });

    const seen = new Set<string>();
    const deduped: LeaveApplication[] = [];
    for (const a of filtered) {
      const logicalKey = `${(a.empId || a.employeeId || a.employeeName || '').toLowerCase()}_${a.fromDate}_${a.toDate}_${a.leaveTypeId}_${a.status}`;
      if (!seen.has(logicalKey)) {
        seen.add(logicalKey);
        deduped.push(a);
      }
    }
    return deduped;
  }, [leaveApplications, selectedBranch]);

  // Filter States
  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState<string | undefined>(undefined);

  const handleSearchChange = (val: string) => {
    setQuery(val);
    if (!val) {
      setSearchError(undefined);
    } else {
      const validation = validateSearchQuery(val);
      setSearchError(validation.isValid ? undefined : validation.error);
    }
  };

  useEffect(() => {
    if (query) {
      const validation = validateSearchQuery(query);
      setSearchError(validation.isValid ? undefined : validation.error);
    } else {
      setSearchError(undefined);
    }
  }, [activeTab]);
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterDept, setFilterDept] = useState('All');
  const [filterType, setFilterType] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [balanceCategoryFilter, setBalanceCategoryFilter] = useState<'All' | 'Teaching Staff' | 'Non-Teaching Staff'>('All');
  const [balanceCurrentPage, setBalanceCurrentPage] = useState(1);
  const [balancePageSize, setBalancePageSize] = useState(10);

  // Pagination states for all other tabs
  const [appsCurrentPage, setAppsCurrentPage] = useState(1);
  const [appsPageSize, setAppsPageSize] = useState(8);

  const [queueCurrentPage, setQueueCurrentPage] = useState(1);
  const [queuePageSize, setQueuePageSize] = useState(8);

  const [typesCurrentPage, setTypesCurrentPage] = useState(1);
  const [typesPageSize, setTypesPageSize] = useState(6);

  const [holidaysCurrentPage, setHolidaysCurrentPage] = useState(1);
  const [holidaysPageSize, setHolidaysPageSize] = useState(8);

  useEffect(() => {
    setBalanceCurrentPage(1);
  }, [query, balanceCategoryFilter, selectedBranch]);

  useEffect(() => {
    setAppsCurrentPage(1);
  }, [query, filterCategory, filterStatus, filterType, selectedBranch]);

  useEffect(() => {
    setQueueCurrentPage(1);
  }, [selectedBranch]);

  useEffect(() => {
    setTypesCurrentPage(1);
  }, [selectedBranch]);

  useEffect(() => {
    setHolidaysCurrentPage(1);
  }, [selectedBranch]);

  const filteredStaffForBalance = useMemo(() => {
    if (isSelfServiceStaff) {
      if (loggedUserStaffMember) {
        return [loggedUserStaffMember];
      }
      return [];
    }

    const isTeaching = (s: Staff) => {
      return (
        s.employeeCategory === "Teacher" ||
        s.employeeCategory === "Teaching Staff" ||
        s.role === "Teacher"
      );
    };

    return (staff || []).filter(s => {
      const matchesQuery = Boolean(searchError) || !query.trim() || `${s.firstName} ${s.lastName}`.toLowerCase().includes(query.trim().toLowerCase());
      
      let matchesCategory = true;
      if (balanceCategoryFilter === 'Teaching Staff') {
        matchesCategory = isTeaching(s);
      } else if (balanceCategoryFilter === 'Non-Teaching Staff') {
        matchesCategory = !isTeaching(s);
      }

      let matchesBranch = true;
      if (selectedBranch && selectedBranch !== 'All Branches' && selectedBranch !== 'All Campuses' && selectedBranch !== 'All') {
        const staffBranch = (s as any).branch || s.branchId || '';
        if (staffBranch) {
          const cleanStaffB = staffBranch.trim().toLowerCase();
          const cleanSelB = selectedBranch.trim().toLowerCase();
          matchesBranch = cleanStaffB === cleanSelB || cleanStaffB.includes(cleanSelB) || cleanSelB.includes(cleanStaffB);
        }
      }

      return matchesQuery && matchesCategory && matchesBranch;
    });
  }, [isSelfServiceStaff, loggedUserStaffMember, staff, query, searchError, balanceCategoryFilter, selectedBranch]);

  const totalBalancePages = Math.ceil(filteredStaffForBalance.length / balancePageSize) || 1;

  const paginatedStaffForBalance = useMemo(() => {
    const start = (balanceCurrentPage - 1) * balancePageSize;
    return filteredStaffForBalance.slice(start, start + balancePageSize);
  }, [filteredStaffForBalance, balanceCurrentPage, balancePageSize]);

  // Memoized applications list & pagination
  const filteredApplicationsList = useMemo(() => {
    const baseApps = isSelfServiceStaff ? myApplications : campusApplications;
    return baseApps.filter(app => {
      const qClean = query.trim().toLowerCase();
      const nameMatch = !qClean || 
        app.employeeName.toLowerCase().includes(qClean) ||
        (app.empId && app.empId.toLowerCase().includes(qClean));
      const catMatch = filterCategory === 'All' || app.employeeCategory === filterCategory;
      const statusMatch = filterStatus === 'All' || (app.status || '').toLowerCase() === filterStatus.toLowerCase();
      const typeMatch = filterType === 'All' || app.leaveTypeName === filterType;
      return nameMatch && catMatch && statusMatch && typeMatch;
    });
  }, [isSelfServiceStaff, myApplications, campusApplications, query, filterCategory, filterStatus, filterType]);

  const paginatedApplicationsList = useMemo(() => {
    const start = (appsCurrentPage - 1) * appsPageSize;
    return filteredApplicationsList.slice(start, start + appsPageSize);
  }, [filteredApplicationsList, appsCurrentPage, appsPageSize]);

  // Memoized queue pending list & pagination
  const pendingQueueApps = useMemo(() => {
    return campusApplications.filter(app => (app.status || '').toLowerCase() === 'pending');
  }, [campusApplications]);

  const paginatedQueueApps = useMemo(() => {
    const start = (queueCurrentPage - 1) * queuePageSize;
    return pendingQueueApps.slice(start, start + queuePageSize);
  }, [pendingQueueApps, queueCurrentPage, queuePageSize]);

  // Memoized leave types pagination
  const paginatedLeaveTypes = useMemo(() => {
    const start = (typesCurrentPage - 1) * typesPageSize;
    return activeLeaveTypes.slice(start, start + typesPageSize);
  }, [activeLeaveTypes, typesCurrentPage, typesPageSize]);

  // Memoized holidays pagination
  const paginatedHolidays = useMemo(() => {
    const start = (holidaysCurrentPage - 1) * holidaysPageSize;
    return holidays.slice(start, start + holidaysPageSize);
  }, [holidays, holidaysCurrentPage, holidaysPageSize]);

  // Modals / Drawer triggers
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [editingApplication, setEditingApplication] = useState<LeaveApplication | null>(null);
  const [viewingApplication, setViewingApplication] = useState<LeaveApplication | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelTargetApp, setCancelTargetApp] = useState<LeaveApplication | null>(null);

  // Leave Type Modals
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<LeaveType | null>(null);
  const [allowanceVal, setAllowanceVal] = useState<string>('');
  const [consecutiveVal, setConsecutiveVal] = useState<string>('');
  const [typeFormErrors, setTypeFormErrors] = useState<{
    annualAllowance?: string;
    maxConsecutiveDays?: string;
  }>({});

  useEffect(() => {
    if (isTypeModalOpen) {
      setAllowanceVal(editingType ? String(editingType.annualAllowance ?? editingType.maxDays ?? '') : '');
      setConsecutiveVal(editingType ? String(editingType.maxConsecutiveDays ?? '') : '');
      setTypeFormErrors({});
    }
  }, [isTypeModalOpen, editingType]);

  const handleAllowanceChange = (raw: string) => {
    const hasInvalidChars = /[^\d]/.test(raw);
    const digitsOnly = raw.replace(/\D/g, '');
    const num = Number(digitsOnly);

    if (hasInvalidChars) {
      setTypeFormErrors((prev) => ({
        ...prev,
        annualAllowance: 'Only numeric digits (0-9) are allowed.'
      }));
    } else if (digitsOnly.length > 3 || num > 365) {
      setTypeFormErrors((prev) => ({
        ...prev,
        annualAllowance: 'Annual allowance cannot exceed 365 days (maximum 3 digits).'
      }));
    } else if (digitsOnly === '0') {
      setTypeFormErrors((prev) => ({
        ...prev,
        annualAllowance: 'Annual allowance must be at least 1 day.'
      }));
    } else {
      setTypeFormErrors((prev) => {
        const next = { ...prev };
        delete next.annualAllowance;
        return next;
      });
    }

    const truncated = digitsOnly.slice(0, 3);
    setAllowanceVal(truncated);

    if (consecutiveVal) {
      const consNum = Number(consecutiveVal);
      const newAllowNum = Number(truncated);
      if (newAllowNum > 0 && consNum > newAllowNum) {
        setTypeFormErrors((prev) => ({
          ...prev,
          maxConsecutiveDays: `Max consecutive days cannot exceed annual allowance (${newAllowNum} days).`
        }));
      } else if (consNum <= 365) {
        setTypeFormErrors((prev) => {
          const next = { ...prev };
          delete next.maxConsecutiveDays;
          return next;
        });
      }
    }
  };

  const handleConsecutiveChange = (raw: string) => {
    const hasInvalidChars = /[^\d]/.test(raw);
    const digitsOnly = raw.replace(/\D/g, '');
    const consNum = Number(digitsOnly);
    const allowNum = Number(allowanceVal);

    if (hasInvalidChars) {
      setTypeFormErrors((prev) => ({
        ...prev,
        maxConsecutiveDays: 'Only numeric digits (0-9) are allowed.'
      }));
    } else if (digitsOnly.length > 3 || consNum > 365) {
      setTypeFormErrors((prev) => ({
        ...prev,
        maxConsecutiveDays: 'Max consecutive days cannot exceed 365 days (maximum 3 digits).'
      }));
    } else if (allowanceVal && allowNum > 0 && consNum > allowNum) {
      setTypeFormErrors((prev) => ({
        ...prev,
        maxConsecutiveDays: `Max consecutive days cannot exceed annual allowance (${allowNum} ${allowNum === 1 ? 'day' : 'days'}).`
      }));
    } else {
      setTypeFormErrors((prev) => {
        const next = { ...prev };
        delete next.maxConsecutiveDays;
        return next;
      });
    }

    const truncated = digitsOnly.slice(0, 3);
    setConsecutiveVal(truncated);
  };

  // Holiday Modals
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null);

  // Approval remarks
  const [selectedQueueApp, setSelectedQueueApp] = useState<LeaveApplication | null>(null);
  const [approvalRemarks, setApprovalRemarks] = useState('');
  const [queueActionType, setQueueActionType] = useState<LeaveApplication['status'] | null>(null);

  // Auto-calculated LOP warning modal state
  const [lopWarning, setLopWarning] = useState<{
    show: boolean;
    available: number;
    requested: number;
    appData: Omit<LeaveApplication, 'id'> | null;
  }>({ show: false, available: 0, requested: 0, appData: null });

  // Summaries Calculations
  const targetList = isSelfServiceStaff ? myApplications : campusApplications;
  const pendingCount = targetList.filter(a => (a.status || '').toLowerCase() === 'pending').length;
  const approvedCount = targetList.filter(a => (a.status || '').toLowerCase() === 'approved').length;
  const rejectedCount = targetList.filter(a => ['rejected', 'cancelled', 'canceled'].includes((a.status || '').toLowerCase())).length;

  const approvedDays = targetList
    .filter(a => (a.status || '').toLowerCase() === 'approved')
    .reduce((sum, a) => sum + (Number(a.numberOfDays) || 0), 0);
  const pendingDays = targetList
    .filter(a => (a.status || '').toLowerCase() === 'pending')
    .reduce((sum, a) => sum + (Number(a.numberOfDays) || 0), 0);
  const rejectedDays = targetList
    .filter(a => ['rejected', 'cancelled', 'canceled'].includes((a.status || '').toLowerCase()))
    .reduce((sum, a) => sum + (Number(a.numberOfDays) || 0), 0);
  
  // Dynamic allowance resolution from database configured leave types
  const getLeaveTypeAllowance = (codeOrName: string): number => {
    const q = codeOrName.toLowerCase();
    const found = activeLeaveTypes.find(t => 
      (t.code && t.code.toLowerCase() === q) || 
      (t.name && t.name.toLowerCase().includes(q))
    );
    return found ? (Number(found.annualAllowance) || Number(found.maxDays) || 0) : 0;
  };

  // Helper function to get approved leave days for an employee by type
  const getEmployeeApprovedUsedLeaves = (empId: string, empCode?: string) => {
    const cleanId = String(empId || '').trim().toLowerCase();
    const cleanCode = String(empCode || '').trim().toLowerCase();
    const apps = leaveApplications.filter(app => {
      const isApproved = (app.status || '').toLowerCase() === 'approved';
      if (!isApproved) return false;
      const appStaffId = String(app.employeeId || '').trim().toLowerCase();
      const appEmpId = String(app.empId || '').trim().toLowerCase();
      return (cleanId && (appStaffId === cleanId || appEmpId === cleanId)) ||
             (cleanCode && (appStaffId === cleanCode || appEmpId === cleanCode));
    });

    const seen = new Set<string>();
    let casual = 0;
    let sick = 0;
    let earned = 0;
    let other = 0;

    apps.forEach(app => {
      const key = `${app.id}_${app.fromDate}_${app.toDate}`;
      if (seen.has(key)) return;
      seen.add(key);

      const tName = (app.leaveType || app.leaveTypeName || '').toLowerCase();
      const days = Number(app.numberOfDays) || 0;
      if (tName.includes('casual')) casual += days;
      else if (tName.includes('sick')) sick += days;
      else if (tName.includes('earned') || tName.includes('paid')) earned += days;
      else other += days;
    });

    return { casual, sick, earned, other, total: casual + sick + earned + other };
  };

  const getEmployeeRemainingBalances = (s: Staff) => {
    const bal = s?.leaveBalance || {};
    const defaultCasual = getLeaveTypeAllowance('cl') || getLeaveTypeAllowance('casual') || 10;
    const defaultSick = getLeaveTypeAllowance('sl') || getLeaveTypeAllowance('sick') || 10;
    const defaultEarned = getLeaveTypeAllowance('pl') || getLeaveTypeAllowance('el') || getLeaveTypeAllowance('earned') || getLeaveTypeAllowance('paid') || 15;

    const used = getEmployeeApprovedUsedLeaves(s?.id, s?.empId);

    // Initial default or API balance
    let casual = bal.casual !== undefined ? bal.casual : Math.max(0, defaultCasual - used.casual);
    let sick = bal.sick !== undefined ? bal.sick : Math.max(0, defaultSick - used.sick);
    let earned = bal.paid !== undefined ? bal.paid : Math.max(0, defaultEarned - used.earned);

    // Reconcile other approved leaves (e.g. maternity/paternity) so total remaining + total used = total allowance
    const totalAllowance = defaultCasual + defaultSick + defaultEarned;
    const currentSum = casual + sick + earned;
    if (used.other > 0 && currentSum + used.total > totalAllowance) {
      const excess = (currentSum + used.total) - totalAllowance;
      casual = Math.max(0, casual - excess);
    }

    return {
      casual: Math.max(0, casual),
      sick: Math.max(0, sick),
      earned: Math.max(0, earned),
      total: Math.max(0, casual) + Math.max(0, sick) + Math.max(0, earned)
    };
  };

  // Aggregate total remaining leave balance for current active staff
  const totalBalance = staff.reduce((sum, s) => {
    const rem = getEmployeeRemainingBalances(s);
    return sum + rem.total;
  }, 0);

  // Overlap date checker
  const hasOverlappingLeaves = (empId: string, from: string, to: string, skipId?: string) => {
    const start = new Date(from);
    const end = new Date(to);
    const cleanEmpId = (empId || '').toString().toLowerCase().trim();
    const cleanName = (user?.name || `${loggedUserStaffMember.firstName || ''} ${loggedUserStaffMember.lastName || ''}`).toLowerCase().trim();

    return leaveApplications.some(app => {
      if (app.id === skipId || app.status === 'Rejected' || app.status === 'Cancelled') return false;
      const appEmpId = (app.empId || app.employeeId || '').toString().toLowerCase().trim();
      const appEmployeeId = (app.employeeId || '').toString().toLowerCase().trim();
      const appName = (app.employeeName || '').toLowerCase().trim();

      const isMatch = (
        (cleanEmpId && (appEmpId === cleanEmpId || appEmployeeId === cleanEmpId)) ||
        (cleanName && appName && (cleanName === appName || appName.includes(cleanName) || cleanName.includes(appName)))
      );
      if (!isMatch) return false;

      const appStart = new Date(app.fromDate);
      const appEnd = new Date(app.toDate);
      return start <= appEnd && end >= appStart;
    });
  };

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State for Apply Leave
  const [applyForm, setApplyForm] = useState({
    employeeId: '',
    leaveTypeId: '',
    fromDate: '',
    toDate: '',
    isHalfDay: false,
    halfDayPeriod: 'First Half' as 'First Half' | 'Second Half',
    reason: '',
    attachments: [] as string[]
  });

  const selectedStaffMember = isSelfServiceStaff
    ? loggedUserStaffMember
    : (staff.find(s => s.id === applyForm.employeeId) || loggedUserStaffMember);
  const selectedLeaveType = leaveTypes.find(t => t.id === applyForm.leaveTypeId);

  const calculateDays = (from: string, to: string, half: boolean) => {
    if (half) return from ? 0.5 : 0;
    if (!from || !to) return 0;
    const start = new Date(from);
    const end = new Date(to);
    const diff = end.getTime() - start.getTime();
    if (diff < 0) return 0;
    return Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
  };

  const requestedDays = calculateDays(applyForm.fromDate, applyForm.toDate, applyForm.isHalfDay);
  const hasValidDates = applyForm.isHalfDay
    ? Boolean(applyForm.fromDate)
    : Boolean(applyForm.fromDate && applyForm.toDate && applyForm.toDate >= applyForm.fromDate);
  const isInvalidDateRange = Boolean(!applyForm.isHalfDay && applyForm.fromDate && applyForm.toDate && applyForm.toDate < applyForm.fromDate);

  const validateLeaveReason = (val: string): { isValid: boolean; error?: string } => {
    const trimmed = (val || '').trim();
    if (!trimmed) {
      return { isValid: false, error: 'Reason for leave is required.' };
    }
    if (trimmed.length < 10) {
      return { isValid: false, error: 'Please enter at least 10 characters explaining your leave reason.' };
    }
    if (/(.)\1{3,}/i.test(trimmed)) {
      return { isValid: false, error: 'Reason contains invalid repetitive characters.' };
    }
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length < 2) {
      return { isValid: false, error: 'Please enter a clear explanation containing at least 2 words.' };
    }
    for (const word of words) {
      const cleanWord = word.replace(/[^a-zA-Z]/g, '');
      if (cleanWord.length >= 12 && !/\b(hospitalization|unavailability|transportation|rehabilitation|administration|congratulations|appointment)\b/i.test(cleanWord)) {
        return { isValid: false, error: 'Please enter a valid, meaningful leave reason.' };
      }
      if (cleanWord.length >= 6 && !/[aeiouy]/i.test(cleanWord)) {
        return { isValid: false, error: 'Please enter a valid, meaningful leave reason.' };
      }
      if (/[bcdfghjklmnpqrstvwxyz]{6,}/i.test(cleanWord)) {
        return { isValid: false, error: 'Please enter a valid, meaningful leave reason.' };
      }
    }
    return { isValid: true };
  };

  const leaveReasonValidation = validateLeaveReason(applyForm.reason);

  const isApplyFormValid = Boolean(
    applyForm.leaveTypeId &&
    hasValidDates &&
    !isInvalidDateRange &&
    leaveReasonValidation.isValid &&
    (isSelfServiceStaff || applyForm.employeeId)
  );

  const formatLeaveDateRange = (from?: string, to?: string) => {
    if (!from && !to) return '-';
    if (!to) return from || '-';
    if (!from) return to || '-';
    return `${from} to ${to}`;
  };

  const getAvailableBalance = (s: Staff, typeName: string) => {
    const rem = getEmployeeRemainingBalances(s);
    const name = typeName.toLowerCase();
    if (name.includes('casual') || name === 'cl') return rem.casual;
    if (name.includes('sick') || name === 'sl') return rem.sick;
    if (name.includes('earned') || name.includes('paid') || name === 'pl' || name === 'el') return rem.earned;
    return getLeaveTypeAllowance(typeName) || 99; // Loss of pay or unlimited allowance
  };

  // Submit Leave application
  const handleApplySubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const employee = isSelfServiceStaff
      ? loggedUserStaffMember
      : (staff.find(s => s.id === applyForm.employeeId) || loggedUserStaffMember);

    const lType = activeLeaveTypes.find(t => t.id === applyForm.leaveTypeId)
      || leaveTypes.find(t => t.id === applyForm.leaveTypeId)
      || activeLeaveTypes.find(t => t.name.toLowerCase() === (applyForm.leaveTypeId || '').toLowerCase())
      || (editingApplication ? { id: applyForm.leaveTypeId, name: editingApplication.leaveTypeName, isPaid: true } : null)
      || activeLeaveTypes[0];

    if (!lType || !employee || !applyForm.reason.trim()) {
      addToast('warning', 'Missing Details', 'Please provide a reason for your leave request.');
      return;
    }

    const reasonValidation = validateLeaveReason(applyForm.reason);
    if (!reasonValidation.isValid) {
      addToast('error', 'Invalid Reason', reasonValidation.error || 'Please provide a meaningful reason for your leave request.');
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    if (!editingApplication && applyForm.fromDate && applyForm.fromDate < todayStr) {
      addToast('error', 'Invalid Date', 'Leave cannot be requested for past dates.');
      return;
    }

    const effectiveToDate = applyForm.isHalfDay ? applyForm.fromDate : applyForm.toDate;

    if (!applyForm.fromDate || !effectiveToDate) {
      addToast('warning', 'Missing Dates', 'Please select both from and to dates.');
      return;
    }

    if (effectiveToDate < applyForm.fromDate) {
      addToast('error', 'Invalid Date Range', 'End date cannot be earlier than start date.');
      return;
    }

    if (hasOverlappingLeaves(employee.id, applyForm.fromDate, effectiveToDate, editingApplication?.id)) {
      addToast('error', 'Date Overlap', 'Leave has already been applied for the selected dates.');
      return;
    }

    const availableBal = getAvailableBalance(employee, lType.name);
    const empBranch = (employee as any).branch || (employee as any).branchId || selectedBranch || '';

    const effectiveDays = applyForm.isHalfDay ? 0.5 : calculateDays(applyForm.fromDate, effectiveToDate, false);

    const appData: Omit<LeaveApplication, 'id'> = {
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      empId: employee.empId,
      department: employee.department,
      designation: employee.designation,
      branch: empBranch,
      branchId: (employee as any).branchId || (employee as any).branch || (selectedBranch as any)?.id || empBranch,
      employeeCategory: employee.employeeCategory || (employee.role === 'Teacher' ? 'Teacher' : 'Staff'),
      leaveTypeId: lType.id,
      leaveTypeName: lType.name,
      fromDate: applyForm.fromDate,
      toDate: effectiveToDate,
      isHalfDay: applyForm.isHalfDay,
      halfDayPeriod: applyForm.isHalfDay ? applyForm.halfDayPeriod : undefined,
      numberOfDays: effectiveDays,
      reason: applyForm.reason,
      attachments: applyForm.attachments,
      status: editingApplication ? editingApplication.status : 'Pending',
      appliedDate: editingApplication ? editingApplication.appliedDate : new Date().toISOString().split('T')[0]
    };

    // Balance validation
    if (lType.isPaid && effectiveDays > availableBal) {
      setLopWarning({
        show: true,
        available: availableBal,
        requested: effectiveDays,
        appData
      });
      return;
    }

    saveApplication(appData);
  };

  const saveApplication = async (appData: Omit<LeaveApplication, 'id'>) => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      if (editingApplication) {
        await updateLeaveApplication(editingApplication.id, appData);
        addToast('success', 'Request Updated', 'Leave application updated.');
        setEditingApplication(null);
      } else {
        await addLeaveApplication(appData);
      }
      setIsApplyOpen(false);
      resetApplyForm();
    } catch (err) {
      console.warn('Error saving application:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleContinueAsLop = () => {
    if (lopWarning.appData) {
      const lopType = leaveTypes.find(t => t.code === 'LOP') || leaveTypes[leaveTypes.length - 1];
      const updatedData: Omit<LeaveApplication, 'id'> = {
        ...lopWarning.appData,
        leaveTypeId: lopType.id,
        leaveTypeName: lopType.name
      };
      saveApplication(updatedData);
    }
    setLopWarning({ show: false, available: 0, requested: 0, appData: null });
  };

  const resetApplyForm = () => {
    setApplyForm({
      employeeId: '',
      leaveTypeId: '',
      fromDate: '',
      toDate: '',
      isHalfDay: false,
      halfDayPeriod: 'First Half',
      reason: '',
      attachments: []
    });
  };

  const openEditApplication = (app: LeaveApplication) => {
    setEditingApplication(app);

    // Resolve matching leave type from activeLeaveTypes using ID, numeric ID, name, or code
    const appTypeIdStr = String(app.leaveTypeId || '').trim();
    const appTypeIdDigits = appTypeIdStr.replace(/\D/g, '');
    const appTypeName = (app.leaveTypeName || '').trim().toLowerCase();
    const appTypeCode = ((app as any).leaveTypeCode || '').trim().toLowerCase();

    const matchedType = activeLeaveTypes.find(t => {
      const tIdStr = String(t.id).trim();
      const tIdDigits = tIdStr.replace(/\D/g, '');
      const tName = (t.name || '').trim().toLowerCase();
      const tCode = (t.code || '').trim().toLowerCase();

      // 1. Direct ID match
      if (appTypeIdStr && tIdStr.toLowerCase() === appTypeIdStr.toLowerCase()) return true;
      // 2. Exact Name match (e.g. "Sick Leave" === "Sick Leave")
      if (appTypeName && tName === appTypeName) return true;
      // 3. Exact Code match (e.g. "SL" === "SL")
      if (appTypeCode && tCode === appTypeCode) return true;
      // 4. Numeric ID match (e.g. "2" matches "LT-002" or vice-versa)
      if (appTypeIdDigits && tIdDigits && appTypeIdDigits === tIdDigits) return true;
      // 5. Partial/normalized name match (e.g. "sick" in "sick leave")
      if (appTypeName && (tName.includes(appTypeName) || appTypeName.includes(tName))) return true;

      return false;
    });

    const resolvedLeaveTypeId = matchedType ? matchedType.id : (app.leaveTypeId || app.leaveTypeName || (app as any).leaveType || '');

    setApplyForm({
      employeeId: app.employeeId,
      leaveTypeId: resolvedLeaveTypeId,
      fromDate: app.fromDate,
      toDate: app.toDate || '',
      isHalfDay: app.isHalfDay,
      halfDayPeriod: app.halfDayPeriod || 'First Half',
      reason: app.reason,
      attachments: app.attachments
    });
    setIsApplyOpen(true);
  };

  const triggerCancelApplication = (app: LeaveApplication) => {
    setCancelTargetApp(app);
    setConfirmCancelId(app.id);
  };

  const confirmCancel = () => {
    if (confirmCancelId) {
      if (cancelTargetApp?.status === 'Approved') {
        updateLeaveApplicationStatus(confirmCancelId, 'Rejected', 'Cancelled by employee after approval');
        addToast('info', 'Approved Leave Cancelled', 'The approved leave request has been cancelled.');
      } else {
        deleteLeaveApplication(confirmCancelId);
        addToast('info', 'Leave Application Deleted', 'Pending leave application has been deleted.');
      }
      setConfirmCancelId(null);
      setCancelTargetApp(null);
    }
  };

  // Leave Type Form Handlers
  const handleTypeSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const data = new FormData(e.target as HTMLFormElement);
    const rawName = (data.get('name') as string)?.trim();
    const rawCode = (data.get('code') as string)?.trim();
    const rawAllowance = data.get('annualAllowance');
    const rawCarryForward = data.get('carryForward');
    const rawMaxConsecutive = data.get('maxConsecutiveDays');
    const rawRequiresAttachment = data.get('requiresAttachment');
    const rawIsPaid = data.get('isPaid');
    const rawStatus = data.get('status');

    if (!rawName || !rawCode) {
      addToast('warning', 'Missing Details', 'Please fill in Leave Name and Leave Code.');
      return;
    }

    if (rawAllowance === '' || rawAllowance === null || /[^\d]/.test(String(rawAllowance).trim()) || isNaN(Number(rawAllowance))) {
      setTypeFormErrors((prev) => ({
        ...prev,
        annualAllowance: 'Only numeric digits (0-9) are allowed.'
      }));
      addToast('warning', 'Invalid Input', 'Only numeric digits (0-9) are allowed for Annual Allowance.');
      return;
    }

    const allowanceNum = Number(rawAllowance);
    if (allowanceNum < 1 || allowanceNum > 365 || String(rawAllowance).trim().length > 3) {
      setTypeFormErrors((prev) => ({
        ...prev,
        annualAllowance: 'Annual allowance must be between 1 and 365 days (maximum 3 digits).'
      }));
      addToast('warning', 'Invalid Allowance', 'Annual allowance must be between 1 and 365 days (maximum 3 digits).');
      return;
    }

    if (rawMaxConsecutive !== '' && rawMaxConsecutive !== null) {
      if (/[^\d]/.test(String(rawMaxConsecutive).trim())) {
        setTypeFormErrors((prev) => ({
          ...prev,
          maxConsecutiveDays: 'Only numeric digits (0-9) are allowed.'
        }));
        addToast('warning', 'Invalid Input', 'Only numeric digits (0-9) are allowed for Max Consecutive Days.');
        return;
      }
      const maxConsecutiveNum = Number(rawMaxConsecutive);
      if (isNaN(maxConsecutiveNum) || maxConsecutiveNum < 0 || maxConsecutiveNum > 365 || String(rawMaxConsecutive).trim().length > 3) {
        setTypeFormErrors((prev) => ({
          ...prev,
          maxConsecutiveDays: 'Max consecutive days must be between 0 and 365 days (maximum 3 digits).'
        }));
        addToast('warning', 'Invalid Consecutive Days', 'Max consecutive days must be between 0 and 365 days (maximum 3 digits).');
        return;
      }
      if (allowanceNum > 0 && maxConsecutiveNum > allowanceNum) {
        setTypeFormErrors((prev) => ({
          ...prev,
          maxConsecutiveDays: `Max consecutive days cannot exceed annual allowance (${allowanceNum} ${allowanceNum === 1 ? 'day' : 'days'}).`
        }));
        addToast('warning', 'Invalid Consecutive Days', `Max consecutive days cannot exceed annual allowance (${allowanceNum} ${allowanceNum === 1 ? 'day' : 'days'}).`);
        return;
      }
    }

    if (!rawCarryForward || !rawRequiresAttachment || !rawIsPaid || !rawStatus) {
      addToast('warning', 'Selection Required', 'Please select all configuration options.');
      return;
    }

    const payload: Omit<LeaveType, 'id'> = {
      name: rawName,
      code: rawCode.toUpperCase(),
      annualAllowance: Number(rawAllowance),
      maxDays: Number(rawAllowance),
      carryForward: rawCarryForward === 'true',
      maxConsecutiveDays: rawMaxConsecutive !== '' && rawMaxConsecutive !== null ? Number(rawMaxConsecutive) : 0,
      requiresAttachment: rawRequiresAttachment === 'true',
      requiresDocument: rawRequiresAttachment === 'true',
      isPaid: rawIsPaid === 'true',
      status: rawStatus as 'Active' | 'Inactive'
    };

    if (editingType) {
      updateLeaveType(editingType.id, payload);
      addToast('success', 'Leave Type Updated');
    } else {
      addLeaveType(payload);
      addToast('success', 'Leave Type Registered');
    }
    setIsTypeModalOpen(false);
    setEditingType(null);
    setTypeFormErrors({});
  };

  const handleToggleLeaveTypeStatus = (t: any) => {
    const newStatus: 'Active' | 'Inactive' = t.status === 'Active' ? 'Inactive' : 'Active';
    updateLeaveType(t.id, {
      ...t,
      status: newStatus
    });
    addToast('success', 'Status Updated', `${t.name} is now ${newStatus}.`);
  };

  // Holiday Form Handlers
  const handleHolidaySubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const data = new FormData(e.target as HTMLFormElement);
    const payload: Omit<Holiday, 'id'> = {
      name: data.get('name') as string,
      startDate: data.get('startDate') as string,
      endDate: data.get('endDate') as string,
      type: data.get('type') as any,
      branch: data.get('branch') as string || 'All Branches',
      description: data.get('description') as string
    };

    if (editingHoliday) {
      updateHoliday(editingHoliday.id, payload);
      addToast('success', 'Holiday Updated');
    } else {
      addHoliday(payload);
      addToast('success', 'Holiday Registered');
    }
    setIsHolidayModalOpen(false);
    setEditingHoliday(null);
  };

  // Approval Process submission
  const handleApprovalSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!selectedQueueApp || !queueActionType) return;
    if (queueActionType === 'Rejected' && !approvalRemarks) {
      addToast('warning', 'Remarks Required', 'Please provide a reason for rejecting this leave application.');
      return;
    }

    updateLeaveApplicationStatus(selectedQueueApp.id, queueActionType, approvalRemarks, 'Principal / HR Administrator');
    if (queueActionType === 'Approved') {
      const isApplicantTeacher = (selectedQueueApp.employeeCategory || selectedQueueApp.designation || '').toLowerCase().includes('teach') || (selectedQueueApp.department || '').toLowerCase().includes('academic');
      if (isApplicantTeacher) {
        addToast('info', 'Leisure Replacement Available', `You can assign leisure teachers to cover classes for ${selectedQueueApp.employeeName} in Timetable > Substitution.`);
      }
    }
    setSelectedQueueApp(null);
    setApprovalRemarks('');
    setQueueActionType(null);
  };

  // Printing application layout with official school template
  const handlePrintApplication = (app: LeaveApplication) => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const logoUrl = resolveMediaUrl(schoolProfile?.logoUrl);
      const schoolName = schoolProfile?.name || 'School Management System';
      const tagline = schoolProfile?.tagline || 'Empowering Minds, Shaping Tomorrow';
      const address = schoolProfile?.address || '';
      const phone = schoolProfile?.phone || '+91 9123456789';
      const email = schoolProfile?.email || 'contact@pirnavschools.edu';
      const academicYearStr = schoolProfile?.academicYear || '';

      printWindow.document.write(`
        <html>
          <head>
            <title>Leave Application Slip - ${app.employeeName}</title>
            <style>
              body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 35px; color: #1e293b; line-height: 1.5; }
              .header-container { display: flex; align-items: center; justify-content: space-between; gap: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; }
              .school-logo { width: 110px; height: 110px; object-fit: contain; flex-shrink: 0; border-radius: 14px; }
              .school-details { flex: 1; text-align: center; }
              .school-name { font-size: 24px; font-weight: 900; color: #0f172a; text-transform: uppercase; letter-spacing: 0.8px; margin: 0; text-align: center; }
              .school-tagline { font-size: 12px; font-weight: 700; color: #0369a1; font-style: italic; margin-top: 2px; text-align: center; }
              .school-address { font-size: 11px; font-weight: 600; color: #475569; margin-top: 3px; text-align: center; }
              .school-meta { font-size: 10px; font-weight: 700; color: #64748b; margin-top: 4px; display: flex; justify-content: center; align-items: center; gap: 8px; flex-wrap: wrap; text-align: center; }
              .title-bar { text-align: center; margin-top: 14px; margin-bottom: 20px; }
              .title { font-size: 14px; font-weight: 900; color: #0f172a; background: #f0f9ff; display: inline-block; padding: 6px 18px; border-radius: 6px; border: 1px solid #bae6fd; text-transform: uppercase; }
              .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 20px; font-size: 13px; }
              .card { background: #f8fafc; padding: 14px; border-radius: 10px; border: 1px solid #e2e8f0; }
              .label { color: #64748b; font-size: 11px; font-weight: 700; text-transform: uppercase; }
              .value { font-weight: 700; color: #0f172a; margin-top: 2px; }
              .reason-box { margin-top: 20px; padding: 15px; background: #f8fafc; border-radius: 10px; border: 1px solid #e2e8f0; font-size: 13px; }
              .footer-sign { margin-top: 70px; display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; color: #475569; }
            </style>
          </head>
          <body>
            <div class="header-container">
              ${logoUrl ? `<img src="${logoUrl}" alt="${schoolName}" class="school-logo" />` : `<div style="width:100px; height:100px; background:#0284c7; color:#ffffff; border-radius:16px; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:36px; flex-shrink:0;">P</div>`}
              <div class="school-details">
                <h1 class="school-name">${schoolName}</h1>
                ${tagline ? `<div class="school-tagline">${tagline}</div>` : ''}
                <div class="school-address">${address}</div>
                <div class="school-meta">Ph: ${phone} • Email: ${email} • Acad. Year: ${academicYearStr}</div>
              </div>
            </div>
            <div class="title-bar">
              <div class="title">Official Leave Application Slip</div>
            </div>
            
            <div class="grid">
              <div class="card"><div class="label">Employee Name</div><div class="value">${app.employeeName}</div></div>
              <div class="card"><div class="label">Employee ID</div><div class="value">${app.empId}</div></div>
              <div class="card"><div class="label">Department</div><div class="value">${app.department}</div></div>
              <div class="card"><div class="label">Designation</div><div class="value">${app.designation || 'Faculty Member'}</div></div>
              <div class="card"><div class="label">Leave Type</div><div class="value">${app.leaveTypeName}</div></div>
              <div class="card"><div class="label">Leave Duration</div><div class="value">${app.numberOfDays} ${Number(app.numberOfDays) === 1 ? 'Day' : 'Days'} (${formatLeaveDateRange(app.fromDate, app.toDate)})</div></div>
              <div class="card"><div class="label">Applied Date</div><div class="value">${app.appliedDate}</div></div>
              <div class="card"><div class="label">Application Status</div><div class="value" style="color: ${app.status === 'Approved' ? '#16a34a' : (app.status === 'Pending' ? '#d97706' : '#dc2626')}">${app.status.toUpperCase()}</div></div>
              <div class="card" style="grid-column: span 2;"><div class="label">Reason for Leave</div><div class="value" style="font-weight: 500; margin-top: 4px; line-height: 1.5;">${app.reason || 'None provided'}</div></div>
              ${app.approverRemarks ? `
                <div class="card" style="grid-column: span 2; border-color: #fecaca; background: #fff5f5;">
                  <div class="label" style="color: #991b1b;">Approver Comments</div>
                  <div class="value" style="font-weight: 500; margin-top: 4px; line-height: 1.5; color: #991b1b;">${app.approverRemarks}</div>
                </div>
              ` : ''}
            </div>

            <div class="footer-sign">
              <div>__________________________________<br/>Employee Signature</div>
              <div>__________________________________<br/>Authorized HR / Principal Signature</div>
            </div>
            <script>window.print();</script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-brand-600" /> Leave Management
          </h2>
        </div>

        {userRole !== 'admin' && userRole !== 'superadmin' && (
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setEditingApplication(null);
                resetApplyForm();
                if (isDriver && driverStaffMember) {
                  setApplyForm(prev => ({ ...prev, employeeId: driverStaffMember.id }));
                } else if (isTeacher && teacherStaffMember) {
                  setApplyForm(prev => ({ ...prev, employeeId: teacherStaffMember.id }));
                }
                setIsApplyOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold shadow-lg shadow-brand-500/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Apply for Leave
            </button>
          </div>
        )}
      </div>

      {/* Dashboard Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-600 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-sky-500 dark:text-sky-400">Approved Leaves</span>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-lg font-black text-sky-600 dark:text-sky-400">
              {approvedDays} {approvedDays === 1 ? 'Day' : 'Days'}
            </p>
            <span className="text-xs text-slate-400 font-semibold">
              ({approvedCount} {approvedCount === 1 ? 'Application' : 'Applications'})
            </span>
          </div>
        </div>
        <div className="glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-600 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-amber-500 dark:text-amber-400">Pending Approvals</span>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-lg font-black text-amber-600 dark:text-amber-400">
              {pendingCount} {pendingCount === 1 ? 'Application' : 'Applications'}
            </p>
            {pendingDays > 0 && (
              <span className="text-xs text-slate-400 font-semibold">
                ({pendingDays} {pendingDays === 1 ? 'Day' : 'Days'})
              </span>
            )}
          </div>
        </div>
        <div className="glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-rose-400 dark:border-rose-600 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-rose-500 dark:text-rose-400">Rejected / Cancelled</span>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-lg font-black text-rose-600 dark:text-rose-400">
              {rejectedDays} {rejectedDays === 1 ? 'Day' : 'Days'}
            </p>
            <span className="text-xs text-slate-400 font-semibold">
              ({rejectedCount} {rejectedCount === 1 ? 'Application' : 'Applications'})
            </span>
          </div>
        </div>
      </div>

      {/* Internal Tabs Layout */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-sky-100 dark:border-sky-900/50 py-1.5">
        {hasApprovalPermission && (
          <button
            onClick={() => setActiveTab('queue')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all relative cursor-pointer ${
              activeTab === 'queue'
                ? 'btn-glass-primary text-white shadow-xs !overflow-visible'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            Approval Queue
            {pendingCount > 0 && (
              <span className={`absolute -top-1 -right-1 w-4 h-4 rounded-full font-mono text-[9px] flex items-center justify-center shadow-xs ${
                activeTab === 'queue' ? 'bg-white text-rose-600 font-black' : 'bg-rose-500 text-white'
              }`}>
                {pendingCount}
              </span>
            )}
          </button>
        )}
        <button
          onClick={() => setActiveTab('applications')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'applications'
              ? 'btn-glass-primary text-white shadow-xs !overflow-visible'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          Leave Applications
        </button>
        {hasApprovalPermission && (
          <button
            onClick={() => setActiveTab('types')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'types'
                ? 'btn-glass-primary text-white shadow-xs !overflow-visible'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            Leave Types
          </button>
        )}
        <button
          onClick={() => setActiveTab('balance')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'balance'
              ? 'btn-glass-primary text-white shadow-xs !overflow-visible'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          Leave Balance
        </button>
      </div>

      {/* TAB CONTENT: APPLICATIONS */}
      {activeTab === 'applications' && (
        <div className="space-y-4">
          {/* Advanced Filter Header */}
          <div className="glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 shadow-xs flex flex-col sm:flex-row items-start justify-between gap-3">
            <div className="w-full sm:w-64">
              <div className="relative w-full">
                <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 transition-colors z-10 ${searchError ? 'text-rose-500' : 'text-slate-400'}`} />
                <input
                  type="text"
                  maxLength={30}
                  placeholder="Search employee name..."
                  value={query}
                  onChange={e => handleSearchChange(e.target.value)}
                  className={`w-full pl-8 pr-8 h-10 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border outline-none transition-all ${
                    searchError
                      ? 'border-rose-500 ring-1 ring-rose-500/20 text-rose-900 dark:text-rose-100 bg-rose-50/20'
                      : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:border-brand-500'
                  }`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSearchError(undefined);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 z-10 cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {searchError && (
                <p className="text-[11px] font-bold text-rose-500 mt-1 flex items-center gap-1 animate-in fade-in">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{searchError}</span>
                </p>
              )}
            </div>
            
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {!isSelfServiceStaff && (
                <div className="relative">
                  <select
                    value={filterCategory}
                    onChange={e => setFilterCategory(e.target.value)}
                    className="appearance-none pl-3.5 pr-9 h-10 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer outline-none transition-all shadow-sm"
                  >
                    <option value="All">All Categories</option>
                    <option value="Teacher">Teachers</option>
                    <option value="Staff">Staff</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              )}

              <div className="relative">
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="appearance-none pl-3.5 pr-9 h-10 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer outline-none transition-all shadow-sm"
                >
                  <option value="All">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative">
                <select
                  value={filterType}
                  onChange={e => setFilterType(e.target.value)}
                  className="appearance-none pl-3.5 pr-9 h-10 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer outline-none transition-all shadow-sm"
                >
                  <option value="All">All Leave Types</option>
                  {activeLeaveTypes.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Applications list table */}
          <div className="glass-card rounded-2xl overflow-hidden border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase border-b border-sky-100 dark:border-sky-900/50">
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">S.No.</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Employee</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Emp ID</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Department</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Leave Type</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">From - To Date</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Requested Days</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Applied On</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100/60 dark:divide-sky-900/30 font-medium">
                  {filteredApplicationsList.length === 0 ? (
                    query.trim() ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center">
                          <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                              <Search className="w-5 h-5" />
                            </div>
                            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                              No matching records found
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              No leave applications match &ldquo;<span className="font-semibold text-slate-700 dark:text-slate-200">{query.trim()}</span>&rdquo;. Please check your spelling or adjust your filters.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setQuery('');
                                setSearchError(undefined);
                              }}
                              className="mt-1 text-xs font-bold text-brand-600 hover:text-brand-700 underline cursor-pointer"
                            >
                              Clear Search
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-slate-400 font-bold italic">
                          No leave applications found. Click "+ Apply for Leave" above to file a new leave request.
                        </td>
                      </tr>
                    )
                  ) : (
                    paginatedApplicationsList.map((app, idx) => (
                      <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-500 text-center whitespace-nowrap">
                          {(appsCurrentPage - 1) * appsPageSize + idx + 1}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-800 dark:text-slate-100 text-center whitespace-nowrap">{app.employeeName}</td>
                        <td className="py-3.5 px-4 font-mono text-center whitespace-nowrap">{app.empId}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">{app.department}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="font-semibold text-sky-600 block">{app.leaveTypeName}</span>
                          {app.isHalfDay && <span className="block text-[9px] text-amber-600 font-semibold">{app.halfDayPeriod ? `Half Day (${app.halfDayPeriod})` : 'Half Day'}</span>}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap font-mono text-slate-700 dark:text-slate-300">
                          {formatLeaveDateRange(app.fromDate, app.toDate)}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white text-center whitespace-nowrap">{app.numberOfDays} {Number(app.numberOfDays) === 1 ? 'Day' : 'Days'}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap font-mono text-slate-500">{app.appliedDate}</td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <Badge variant={app.status === 'Approved' ? 'success' : (app.status === 'Pending' ? 'warning' : 'danger')}>
                            {app.status}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button onClick={() => setViewingApplication(app)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-700 transition-colors" title="View Leave Application">
                              <Eye className="w-4 h-4" />
                            </button>
                            {app.status === 'Pending' && (
                              <>
                                <button onClick={() => openEditApplication(app)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 hover:text-blue-800 transition-colors" title="Edit Request">
                                  <Edit className="w-4 h-4" />
                                </button>
                                <button onClick={() => triggerCancelApplication(app)} className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-900/20 text-rose-600 hover:text-rose-800 transition-colors" title="Delete Pending Request">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {app.status === 'Approved' && (
                              <button onClick={() => triggerCancelApplication(app)} className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-900/20 text-rose-600 hover:text-rose-800 transition-colors" title="Cancel Approved Leave">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Neat Table Footer with Integrated Pagination */}
            {filteredApplicationsList.length > 0 && (
              <div className="px-5 py-3.5 border-t border-sky-100 dark:border-sky-900/40 bg-slate-50/60 dark:bg-slate-900/40 rounded-b-2xl">
                <Pagination
                  currentPage={appsCurrentPage}
                  totalItems={filteredApplicationsList.length}
                  itemsPerPage={appsPageSize}
                  onPageChange={setAppsCurrentPage}
                  onItemsPerPageChange={(n) => { setAppsPageSize(n); setAppsCurrentPage(1); }}
                  showBorder={false}
                  className="pt-0 pb-0"
                  label="applications"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT: LEAVE TYPES MASTER */}
      {activeTab === 'types' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-extrabold uppercase text-slate-400 tracking-wider">Leave Category Configuration</h3>
            <button
              onClick={() => { setEditingType(null); setIsTypeModalOpen(true); }}
              className="px-3 py-1.5 bg-brand-600 hover:bg-brand-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" /> Configure Leave Type
            </button>
          </div>

          {activeLeaveTypes.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 border border-dashed border-sky-200 dark:border-sky-800 rounded-3xl">
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">No leave types configured yet.</p>
              <p className="text-xs text-slate-400 mt-1">Click "+ Configure Leave Type" above to create your first leave category.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {paginatedLeaveTypes.map(t => (
                <div key={t.id} className="p-5 bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-3xl space-y-3 relative group hover:border-sky-400 hover:shadow-md transition-all">
                  <div className="flex justify-between items-center">
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">{t.name}</h4>
                      <span className="font-mono text-[10px] text-sky-600 font-bold uppercase">{t.code}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleLeaveTypeStatus(t)}
                      title={`Click to mark as ${t.status === 'Active' ? 'Inactive' : 'Active'}`}
                      className="cursor-pointer transition-transform active:scale-95"
                    >
                      <Badge variant={t.status === 'Active' ? 'success' : 'danger'}>{t.status}</Badge>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-sky-100 dark:border-sky-900/50">
                    <div><span className="text-slate-400">Allowance:</span> <span className="font-bold text-slate-800 dark:text-slate-200">{t.annualAllowance} {Number(t.annualAllowance) === 1 ? 'Day' : 'Days'}/yr</span></div>
                    <div><span className="text-slate-400">Carry Forward:</span> <span className="font-bold text-slate-800 dark:text-slate-200">{t.carryForward ? 'Yes' : 'No'}</span></div>
                    <div><span className="text-slate-400">Max Consecutive:</span> <span className="font-bold text-slate-800 dark:text-slate-200">{t.maxConsecutiveDays} {Number(t.maxConsecutiveDays) === 1 ? 'Day' : 'Days'}</span></div>
                    <div><span className="text-slate-400">Type:</span> <span className={`font-bold ${t.isPaid ? 'text-brand-600 dark:text-brand-400' : 'text-amber-600 dark:text-amber-400'}`}>{t.isPaid ? 'Paid' : 'Unpaid (LOP)'}</span></div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-sky-100 dark:border-sky-900/50 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => { setEditingType(t); setIsTypeModalOpen(true); }} className="p-1 text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"><Edit className="w-4 h-4" /></button>
                    <button onClick={() => deleteLeaveType(t.id)} className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Neat Pagination Footer for Leave Types */}
          {activeLeaveTypes.length > 0 && (
            <div className="px-5 py-3.5 border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 rounded-2xl shadow-xs">
              <Pagination
                currentPage={typesCurrentPage}
                totalItems={activeLeaveTypes.length}
                itemsPerPage={typesPageSize}
                itemsPerPageOptions={[6, 9, 12, 24]}
                onPageChange={setTypesCurrentPage}
                onItemsPerPageChange={(n) => { setTypesPageSize(n); setTypesCurrentPage(1); }}
                showBorder={false}
                className="pt-0 pb-0"
                label="leave types"
              />
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: LEAVE BALANCE */}
      {activeTab === 'balance' && (
        <div className="space-y-4">
          {!isSelfServiceStaff && (
            <div className="glass-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 shadow-xs flex flex-col sm:flex-row items-start justify-between gap-3">
              <div className="w-full sm:w-64">
                <div className="relative w-full">
                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 transition-colors z-10 ${searchError ? 'text-rose-500' : 'text-slate-400'}`} />
                  <input
                    type="text"
                    maxLength={30}
                    placeholder="Search by staff..."
                    value={query}
                    onChange={e => handleSearchChange(e.target.value)}
                    className={`w-full pl-8 pr-8 h-10 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border outline-none transition-all ${
                      searchError
                        ? 'border-rose-500 ring-1 ring-rose-500/20 text-rose-900 dark:text-rose-100 bg-rose-50/20'
                        : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:border-brand-500'
                    }`}
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setSearchError(undefined);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 z-10 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {searchError && (
                  <p className="text-[11px] font-bold text-rose-500 mt-1 flex items-center gap-1 animate-in fade-in">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{searchError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative w-full sm:w-48">
                  <select
                    value={balanceCategoryFilter}
                    onChange={e => setBalanceCategoryFilter(e.target.value as any)}
                    className="w-full pl-3.5 pr-9 h-10 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-semibold text-slate-700 dark:text-slate-200 cursor-pointer appearance-none"
                  >
                    <option value="All">All Categories</option>
                    <option value="Teaching Staff">Teaching Staff</option>
                    <option value="Non-Teaching Staff">Non-Teaching Staff</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>
          )}

          <div className="glass-card rounded-2xl overflow-hidden border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 shadow-xs">
            <table className="w-full text-center border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase border-b border-sky-100 dark:border-sky-900/50">
                  <th className="py-3.5 px-4 text-center">S.No.</th>
                  <th className="py-3.5 px-4 text-center">Employee</th>
                  <th className="py-3.5 px-4 text-center">Casual Leave Balance</th>
                  <th className="py-3.5 px-4 text-center">Sick Leave Balance</th>
                  <th className="py-3.5 px-4 text-center">Earned Leave Balance</th>
                  <th className="py-3.5 px-4 text-center">Used Leave Balance</th>
                  <th className="py-3.5 px-4 text-center">Total Remaining Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100/60 dark:divide-sky-900/30 font-medium text-slate-700 dark:text-slate-300">
                {paginatedStaffForBalance.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                        <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                          <Search className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                          No matching records found
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {query.trim() ? (
                            <>No employee balance records match &ldquo;<span className="font-semibold text-slate-700 dark:text-slate-200">{query.trim()}</span>&rdquo;. Please check your spelling or adjust your filters.</>
                          ) : (
                            'No employee leave balance records found.'
                          )}
                        </p>
                        {query.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setQuery('');
                              setSearchError(undefined);
                            }}
                            className="mt-1 text-xs font-bold text-brand-600 hover:text-brand-700 underline cursor-pointer"
                          >
                            Clear Search
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedStaffForBalance.map((s, idx) => {
                    const rem = getEmployeeRemainingBalances(s);
                    const used = getEmployeeApprovedUsedLeaves(s.id, s.empId);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-mono font-bold text-slate-500 text-center">{(balanceCurrentPage - 1) * balancePageSize + idx + 1}</td>
                        <td className="py-3 px-4 text-center">
                          <p className="font-bold text-slate-800 dark:text-slate-100">{s.firstName} {s.lastName}</p>
                          <p className="text-[10px] text-slate-400">{s.designation} • {s.empId}</p>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-300 text-center">{rem.casual} {rem.casual === 1 ? 'Day' : 'Days'}</td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-300 text-center">{rem.sick} {rem.sick === 1 ? 'Day' : 'Days'}</td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-300 text-center">{rem.earned} {rem.earned === 1 ? 'Day' : 'Days'}</td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-300 text-center">{used.total} {used.total === 1 ? 'Day' : 'Days'}</td>
                        <td className="py-3 px-4 font-mono font-black text-brand-600 dark:text-brand-400 text-center">{rem.total} {rem.total === 1 ? 'Day' : 'Days'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Neat Table Footer with Integrated Pagination */}
            {!isSelfServiceStaff && filteredStaffForBalance.length > 0 && (
              <div className="px-5 py-3.5 border-t border-sky-100 dark:border-sky-900/40 bg-slate-50/60 dark:bg-slate-900/40 rounded-b-2xl">
                <Pagination
                  currentPage={balanceCurrentPage}
                  totalItems={filteredStaffForBalance.length}
                  itemsPerPage={balancePageSize}
                  onPageChange={setBalanceCurrentPage}
                  onItemsPerPageChange={(n) => { setBalancePageSize(n); setBalanceCurrentPage(1); }}
                  showBorder={false}
                  className="pt-0 pb-0"
                  label="staff records"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT: APPROVAL QUEUE */}
      {activeTab === 'queue' && hasApprovalPermission && (
        <div className="space-y-4 animate-in fade-in">
          <div className="glass-card rounded-2xl overflow-hidden border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase border-b border-sky-100 dark:border-sky-900/50">
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">S.No.</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Employee</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Leave Type</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Applied Date</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">From - To Date</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Requested Days</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Reason</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100/60 dark:divide-sky-900/30 font-medium">
                  {pendingQueueApps.length === 0 ? (
                    <tr><td colSpan={8} className="text-center py-8 text-slate-400 font-bold italic">All pending leave applications processed.</td></tr>
                  ) : (
                    paginatedQueueApps.map((app, idx) => (
                      <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono font-bold text-slate-500 text-center whitespace-nowrap">
                          {(queueCurrentPage - 1) * queuePageSize + idx + 1}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <p className="font-bold text-slate-800 dark:text-slate-100">{app.employeeName}</p>
                          <p className="text-[10px] text-slate-400">{app.designation} • {app.empId || app.employeeId}</p>
                        </td>
                        <td className="py-3 px-4 font-semibold text-sky-600 text-center whitespace-nowrap">{app.leaveTypeName}</td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">{app.appliedDate}</td>
                        <td className="py-3 px-4 text-center font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">{formatLeaveDateRange(app.fromDate, app.toDate)}</td>
                        {(() => {
                          const reqDays = Number(app.numberOfDays || (app as any).daysCount || 1);
                          return (
                            <td className="py-3 px-4 font-bold text-slate-900 dark:text-white text-center whitespace-nowrap">
                              {reqDays} {reqDays === 1 ? 'Day' : 'Days'}
                            </td>
                          );
                        })()}
                        <td className="py-3 px-4 text-slate-500 italic max-w-xs truncate text-center">{app.reason}</td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <PermissionGate permission="staff.leave.leave_management.approve">
                              <button
                                onClick={() => { setSelectedQueueApp(app); setQueueActionType('Approved'); }}
                                className="px-2.5 py-1 bg-brand-50 text-brand-700 hover:bg-brand-100 font-bold rounded-lg cursor-pointer"
                              >
                                Approve
                              </button>
                            </PermissionGate>
                            <PermissionGate permission="staff.leave.leave_management.reject">
                              <button
                                onClick={() => { setSelectedQueueApp(app); setQueueActionType('Rejected'); }}
                                className="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold rounded-lg cursor-pointer"
                              >
                                Reject
                              </button>
                              <button
                                onClick={() => { setSelectedQueueApp(app); setQueueActionType('Sent Back'); }}
                                className="px-2.5 py-1 bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold rounded-lg cursor-pointer"
                              >
                                Send Back
                              </button>
                            </PermissionGate>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Neat Table Footer with Integrated Pagination */}
            {pendingQueueApps.length > 0 && (
              <div className="px-5 py-3.5 border-t border-sky-100 dark:border-sky-900/40 bg-slate-50/60 dark:bg-slate-900/40 rounded-b-2xl">
                <Pagination
                  currentPage={queueCurrentPage}
                  totalItems={pendingQueueApps.length}
                  itemsPerPage={queuePageSize}
                  onPageChange={setQueueCurrentPage}
                  onItemsPerPageChange={(n) => { setQueuePageSize(n); setQueueCurrentPage(1); }}
                  showBorder={false}
                  className="pt-0 pb-0"
                  label="applications"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB CONTENT: HOLIDAY CALENDAR */}
      {activeTab === 'holidays' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-extrabold uppercase text-slate-400 tracking-wider">Holidays Calendar</h3>
            <button
              onClick={() => { setEditingHoliday(null); setIsHolidayModalOpen(true); }}
              className="px-3 py-1.5 bg-brand-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Add Holiday
            </button>
          </div>

          <div className="glass-card rounded-2xl overflow-hidden border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase border-b border-sky-100 dark:border-sky-900/50">
                    <th className="py-3 px-4">Holiday Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">From Date</th>
                    <th className="py-3 px-4">To Date</th>
                    <th className="py-3 px-4">Applicable Branch</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100/60 dark:divide-sky-900/30 font-medium">
                  {holidays.length === 0 ? (
                    <tr><td colSpan={7} className="text-center py-8 text-slate-400 font-bold italic">No holidays scheduled in the calendar.</td></tr>
                  ) : (
                    paginatedHolidays.map(h => (
                      <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold text-slate-800 dark:text-slate-100">{h.name}</td>
                        <td className="py-3 px-4"><Badge variant="info">{h.type}</Badge></td>
                        <td className="py-3 px-4 font-mono">{h.startDate}</td>
                        <td className="py-3 px-4 font-mono">{h.endDate}</td>
                        <td className="py-3 px-4 font-semibold text-slate-600 dark:text-slate-400">{h.branch || 'All Branches'}</td>
                        <td className="py-3 px-4 text-slate-400">{h.description || 'No description'}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => { setEditingHoliday(h); setIsHolidayModalOpen(true); }} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 rounded cursor-pointer"><Edit className="w-4 h-4" /></button>
                            <button onClick={() => deleteHoliday(h.id)} className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 rounded cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Neat Table Footer with Integrated Pagination */}
            {holidays.length > 0 && (
              <div className="px-5 py-3.5 border-t border-sky-100 dark:border-sky-900/40 bg-slate-50/60 dark:bg-slate-900/40 rounded-b-2xl">
                <Pagination
                  currentPage={holidaysCurrentPage}
                  totalItems={holidays.length}
                  itemsPerPage={holidaysPageSize}
                  onPageChange={setHolidaysCurrentPage}
                  onItemsPerPageChange={(n) => { setHolidaysPageSize(n); setHolidaysCurrentPage(1); }}
                  showBorder={false}
                  className="pt-0 pb-0"
                  label="holidays"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: APPLY / EDIT LEAVE APPLICATION - COMPACT SINGLE-FRAME */}
      {isApplyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-4 sm:p-5 shadow-2xl space-y-2.5 my-auto">
            
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                {editingApplication ? 'Edit Leave Application' : 'Apply For Leave'}
              </h3>
              <button 
                type="button" 
                onClick={() => setIsApplyOpen(false)}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4 shrink-0" />
              </button>
            </div>

            <form onSubmit={handleApplySubmit} className="space-y-2.5 text-xs">
              
              {/* Employee Selection */}
              <div>
                <label className="block font-bold mb-0.5 text-slate-700 dark:text-slate-300 text-[11px]">
                  Applicant Employee <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                {isSelfServiceStaff ? (
                  <input
                    type="text"
                    disabled
                    readOnly
                    value={`${loggedUserStaffMember.firstName || ''} ${loggedUserStaffMember.lastName || ''}`.trim() + ` (${loggedUserStaffMember.empId || loggedUserStaffMember.id} - ${loggedUserStaffMember.designation || 'Staff'})`}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-not-allowed outline-none text-xs"
                  />
                ) : (
                  <select
                    required
                    value={applyForm.employeeId}
                    onChange={e => setApplyForm({ ...applyForm, employeeId: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer text-xs"
                  >
                    <option value="">Select Staff Member</option>
                    {staff.map(s => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.empId} - {s.designation})</option>)}
                  </select>
                )}
              </div>

              {selectedStaffMember && (
                (() => {
                  const rem = getEmployeeRemainingBalances(selectedStaffMember);
                  const used = getEmployeeApprovedUsedLeaves(selectedStaffMember.id, selectedStaffMember.empId);
                  return (
                    <div className="p-2 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
                      <div><span className="text-slate-400">Branch:</span> <span className="font-bold">{(selectedStaffMember as any).branch || selectedBranch || '-'}</span></div>
                      <div><span className="text-slate-400">Department:</span> <span className="font-bold">{selectedStaffMember.department}</span></div>
                      <div><span className="text-slate-400">Designation:</span> <span className="font-bold">{selectedStaffMember.designation}</span></div>
                      <div className="col-span-2 pt-1 mt-0.5 border-t border-slate-200 dark:border-slate-700 text-brand-700 dark:text-brand-400 font-bold flex gap-3">
                        <span>Casual: {rem.casual}</span>
                        <span>Sick: {rem.sick}</span>
                        <span>Paid: {rem.earned}</span>
                        <span className="text-slate-500">Used: {used.total}</span>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* Leave Type & Half Day Inline */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-0.5 text-slate-700 dark:text-slate-300 text-[11px]">
                    Leave Type <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <select
                    required
                    value={applyForm.leaveTypeId}
                    onChange={e => setApplyForm({ ...applyForm, leaveTypeId: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer text-xs"
                  >
                    <option value="">Select Leave Type</option>
                    {activeLeaveTypes.map(t => <option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}
                    {applyForm.leaveTypeId && !activeLeaveTypes.some(t => t.id === applyForm.leaveTypeId) && (
                      <option value={applyForm.leaveTypeId}>
                        {editingApplication?.leaveTypeName || applyForm.leaveTypeId}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-0.5 text-slate-700 dark:text-slate-300 text-[11px]">
                    Duration Type
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-700 dark:text-slate-300 text-xs">
                      <input
                        type="checkbox"
                        checked={applyForm.isHalfDay}
                        onChange={e => {
                          const checked = e.target.checked;
                          setApplyForm(prev => ({
                            ...prev,
                            isHalfDay: checked,
                            toDate: checked ? prev.fromDate : prev.toDate
                          }));
                        }}
                        className="rounded text-brand-600"
                      />
                      <span>Half Day</span>
                    </label>

                    {applyForm.isHalfDay && (
                      <select
                        value={applyForm.halfDayPeriod}
                        onChange={e => setApplyForm(prev => ({ ...prev, halfDayPeriod: e.target.value as any }))}
                        className="px-2 py-0.5 text-[10px] rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer outline-none font-bold"
                      >
                        <option value="First Half">First Half</option>
                        <option value="Second Half">Second Half</option>
                      </select>
                    )}
                  </div>
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-0.5 text-slate-700 dark:text-slate-300 text-[11px]">
                    From Date <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={editingApplication ? undefined : new Date().toISOString().split('T')[0]}
                    value={applyForm.fromDate}
                    onChange={e => {
                      const newFrom = e.target.value;
                      setApplyForm(prev => ({
                        ...prev,
                        fromDate: newFrom,
                        toDate: prev.isHalfDay
                          ? newFrom
                          : (prev.toDate && prev.toDate < newFrom ? newFrom : prev.toDate)
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-0.5 text-slate-700 dark:text-slate-300 text-[11px]">
                    To Date <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <input
                    type="date"
                    required={!applyForm.isHalfDay}
                    min={applyForm.fromDate || new Date().toISOString().split('T')[0]}
                    value={applyForm.toDate}
                    disabled={applyForm.isHalfDay}
                    onChange={e => setApplyForm(prev => ({ ...prev, toDate: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/40 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Reason */}
              <div>
                <label className="block font-bold mb-0.5 text-slate-700 dark:text-slate-300 text-[11px]">
                  Reason for Request <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <textarea
                  required
                  placeholder="Explain why you are applying for leave (minimum 10 characters and 2 words)..."
                  value={applyForm.reason}
                  onChange={e => setApplyForm({ ...applyForm, reason: e.target.value })}
                  className={`w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border h-14 resize-none outline-none text-xs ${
                    applyForm.reason && !leaveReasonValidation.isValid
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:border-sky-500'
                  }`}
                />
                {applyForm.reason && !leaveReasonValidation.isValid && (
                  <p className="text-[11px] font-bold text-rose-500 mt-1 pl-0.5">{leaveReasonValidation.error}</p>
                )}
              </div>

              {/* Submissions Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white text-[11px]">
                  Total duration:{' '}
                  {isInvalidDateRange ? (
                    <span className="text-rose-500 font-semibold text-[11px]">Invalid date range</span>
                  ) : hasValidDates && requestedDays > 0 ? (
                    <span className="text-sky-600 font-extrabold">{requestedDays} {requestedDays === 1 ? 'Day' : 'Days'}</span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500 font-medium text-[11px] italic">Select dates to calculate duration</span>
                  )}
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setIsApplyOpen(false)} className="px-3.5 py-1.5 font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs transition-colors">Cancel</button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !isApplyFormValid}
                    className="px-4 py-1.5 font-extrabold text-white bg-brand-600 hover:bg-brand-500 rounded-lg text-xs shadow-md transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? 'Submitting...' : editingApplication ? 'Save Changes' : 'Submit Request'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOP BALANCE WARNING DIALOG */}
      {lopWarning.show && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="glass-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-sm w-full p-6 shadow-2xl text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Leave Balance Exceeded</h3>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-2 space-y-1">
                <p>Available Balance: <strong className="text-slate-800 dark:text-white">{lopWarning.available} {lopWarning.available === 1 ? 'Day' : 'Days'}</strong></p>
                <p>Requested Leave: <strong className="text-slate-800 dark:text-white">{lopWarning.requested} {lopWarning.requested === 1 ? 'Day' : 'Days'}</strong></p>
                <p className="pt-2 text-rose-600 dark:text-rose-400 font-semibold">Would you like to file the excess request as Loss of Pay (LOP) unpaid leave?</p>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLopWarning({ show: false, available: 0, requested: 0, appData: null })}
                className="px-4 py-2 text-xs font-semibold btn-glass-secondary rounded-xl cursor-pointer"
              >
                Cancel Application
              </button>
              <button
                type="button"
                onClick={handleContinueAsLop}
                className="px-4 py-2 text-xs font-bold btn-glass-primary rounded-xl cursor-pointer"
              >
                Continue as LOP
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG: APPROVAL REMARKS/QUEUE ACTIONS */}
      {selectedQueueApp && queueActionType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="glass-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {queueActionType} Leave Request
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Are you sure you want to {queueActionType.toLowerCase()} leave request for <strong className="text-slate-900 dark:text-white">{selectedQueueApp.employeeName}</strong>?
            </p>
            
            <form onSubmit={handleApprovalSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Approver Remarks / Reason {queueActionType === 'Rejected' && <span className="text-rose-500 font-bold ml-0.5">*</span>}
                </label>
                <textarea
                  required={queueActionType === 'Rejected'}
                  placeholder="Provide comments or reason for rejection/approval..."
                  value={approvalRemarks}
                  onChange={e => setApprovalRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white h-16 resize-none outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setSelectedQueueApp(null); setQueueActionType(null); }}
                  className="px-4 py-2 text-xs font-semibold btn-glass-secondary rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
                    queueActionType === 'Approved' ? 'btn-glass-primary' : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  Confirm {queueActionType}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DIALOG: VIEW DETAILS (PREVIEW MODAL WITH SCHOOL BRANDING) */}
      {viewingApplication && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                  <FileText className="w-4.5 h-4.5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Leave Application</h3>
              </div>
              <button 
                type="button"
                onClick={() => setViewingApplication(null)} 
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5 shrink-0" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Employee & Application Details Grid */}
              <div className="grid grid-cols-2 gap-2.5 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Employee Name</span>
                  <p className="font-bold text-slate-900 dark:text-white mt-0.5">{viewingApplication.employeeName}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Emp ID</span>
                  <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">{viewingApplication.empId}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Department</span>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mt-0.5">{viewingApplication.department}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Designation</span>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mt-0.5">{viewingApplication.designation || 'Faculty Member'}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Leave Type</span>
                  <p className="font-bold text-sky-600 mt-0.5">{viewingApplication.leaveTypeName}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Status</span>
                  <div className="mt-0.5">
                    <Badge variant={viewingApplication.status === 'Approved' ? 'success' : (viewingApplication.status === 'Pending' ? 'warning' : 'danger')}>
                      {viewingApplication.status}
                    </Badge>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Leave Period</span>
                  <p className="font-semibold text-slate-700 dark:text-slate-300 mt-0.5">{formatLeaveDateRange(viewingApplication.fromDate, viewingApplication.toDate)}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400">Total Duration</span>
                  <p className="font-black text-slate-900 dark:text-white mt-0.5">{viewingApplication.numberOfDays} {Number(viewingApplication.numberOfDays) === 1 ? 'Day' : 'Days'} {viewingApplication.isHalfDay ? `(Half Day - ${viewingApplication.halfDayPeriod})` : ''}</p>
                </div>

                {/* Reason for Leave integrated consistently in the details card */}
                <div className="col-span-2 pt-2.5 mt-0.5 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Reason for Leave</span>
                  <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed break-words">{viewingApplication.reason || 'None provided'}</p>
                </div>

                {viewingApplication.approverRemarks && (
                  <div className="col-span-2 pt-2.5 border-t border-rose-200/60 dark:border-rose-900/40">
                    <span className="text-[10px] uppercase font-bold text-rose-500">Approver Remarks</span>
                    <p className="font-medium text-rose-800 dark:text-rose-300 mt-0.5 leading-relaxed break-words">{viewingApplication.approverRemarks}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 font-mono">Applied on: {viewingApplication.appliedDate}</span>
              <button 
                type="button"
                onClick={() => setViewingApplication(null)} 
                className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM CANCEL / DELETE MODAL */}
      <ConfirmModal
        isOpen={!!confirmCancelId}
        title={cancelTargetApp?.status === 'Approved' ? "Cancel Approved Leave" : "Delete Leave Application"}
        message={
          cancelTargetApp?.status === 'Approved'
            ? "Are you sure you want to cancel this approved leave request?"
            : "Are you sure you want to delete this pending leave request before approval?"
        }
        onConfirm={confirmCancel}
        onCancel={() => { setConfirmCancelId(null); setCancelTargetApp(null); }}
      />

      {/* MASTER FORM MODAL: LEAVE TYPES */}
      {isTypeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingType ? 'Edit Leave Type' : 'Configure Leave Type'}
              </h3>
              <button 
                type="button" 
                onClick={() => { setIsTypeModalOpen(false); setEditingType(null); setTypeFormErrors({}); }}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4 shrink-0" />
              </button>
            </div>

            <form key={editingType ? editingType.id : 'new'} onSubmit={handleTypeSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Leave Name <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <input 
                  type="text" 
                  name="name" 
                  required 
                  placeholder="e.g. Casual Leave"
                  defaultValue={editingType?.name || ''} 
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none text-slate-800 dark:text-slate-100" 
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Leave Code <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <input 
                    type="text" 
                    name="code" 
                    placeholder="e.g. CL" 
                    required 
                    defaultValue={editingType?.code || ''} 
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none font-mono uppercase text-slate-800 dark:text-slate-100" 
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Annual Allowance (Days) <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <input 
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    name="annualAllowance" 
                    placeholder="e.g. 10" 
                    required 
                    maxLength={3}
                    value={allowanceVal}
                    onChange={(e) => handleAllowanceChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) ||
                        (e.ctrlKey || e.metaKey)
                      ) {
                        return;
                      }
                      if (!/^[0-9]$/.test(e.key)) {
                        e.preventDefault();
                        setTypeFormErrors((prev) => ({
                          ...prev,
                          annualAllowance: 'Only numeric digits (0-9) are allowed.'
                        }));
                        return;
                      }
                      const input = e.currentTarget;
                      const selLen = (input.selectionEnd ?? 0) - (input.selectionStart ?? 0);
                      if (allowanceVal.length >= 3 && selLen === 0) {
                        e.preventDefault();
                        setTypeFormErrors((prev) => ({
                          ...prev,
                          annualAllowance: 'Annual allowance cannot exceed 3 digits (maximum 365 days).'
                        }));
                      }
                    }}
                    onPaste={(e) => {
                      e.preventDefault();
                      handleAllowanceChange(e.clipboardData.getData('text'));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border ${
                      typeFormErrors.annualAllowance
                        ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20'
                        : 'border-slate-200 dark:border-slate-700'
                    } outline-none text-slate-800 dark:text-slate-100 transition-colors`} 
                  />
                  {typeFormErrors.annualAllowance && (
                    <p className="text-[10px] text-rose-500 font-bold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {typeFormErrors.annualAllowance}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Carry Forward <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <select 
                    name="carryForward" 
                    required
                    defaultValue={editingType ? String(editingType.carryForward ?? false) : ''} 
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer text-slate-800 dark:text-slate-100"
                  >
                    <option value="" disabled>Select Option</option>
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Max Consecutive Days
                  </label>
                  <input 
                    type="text" 
                    inputMode="numeric"
                    pattern="[0-9]*"
                    name="maxConsecutiveDays" 
                    placeholder="e.g. 5"
                    maxLength={3}
                    value={consecutiveVal}
                    onChange={(e) => handleConsecutiveChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) ||
                        (e.ctrlKey || e.metaKey)
                      ) {
                        return;
                      }
                      if (!/^[0-9]$/.test(e.key)) {
                        e.preventDefault();
                        setTypeFormErrors((prev) => ({
                          ...prev,
                          maxConsecutiveDays: 'Only numeric digits (0-9) are allowed.'
                        }));
                        return;
                      }
                      const input = e.currentTarget;
                      const selLen = (input.selectionEnd ?? 0) - (input.selectionStart ?? 0);
                      if (consecutiveVal.length >= 3 && selLen === 0) {
                        e.preventDefault();
                        setTypeFormErrors((prev) => ({
                          ...prev,
                          maxConsecutiveDays: 'Max consecutive days cannot exceed 3 digits (maximum 365 days).'
                        }));
                      }
                    }}
                    onPaste={(e) => {
                      e.preventDefault();
                      handleConsecutiveChange(e.clipboardData.getData('text'));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border ${
                      typeFormErrors.maxConsecutiveDays
                        ? 'border-rose-500 focus:border-rose-500 ring-1 ring-rose-500/20'
                        : 'border-slate-200 dark:border-slate-700'
                    } outline-none text-slate-800 dark:text-slate-100 transition-colors`} 
                  />
                  {typeFormErrors.maxConsecutiveDays && (
                    <p className="text-[10px] text-rose-500 font-bold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {typeFormErrors.maxConsecutiveDays}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Requires Attachment <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <select 
                    name="requiresAttachment" 
                    required
                    defaultValue={editingType ? String(editingType.requiresAttachment ?? editingType.requiresDocument ?? false) : ''} 
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer text-slate-800 dark:text-slate-100"
                  >
                    <option value="" disabled>Select Option</option>
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Is Paid Leave <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <select 
                    name="isPaid" 
                    required
                    defaultValue={editingType ? String(editingType.isPaid ?? true) : ''} 
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer text-slate-800 dark:text-slate-100"
                  >
                    <option value="" disabled>Select Option</option>
                    <option value="true">Paid</option>
                    <option value="false">Unpaid (LOP)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Status <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <select 
                  name="status" 
                  required
                  defaultValue={editingType?.status || ''} 
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer text-slate-800 dark:text-slate-100"
                >
                  <option value="" disabled>Select Option</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <button 
                  type="button" 
                  onClick={() => { setIsTypeModalOpen(false); setEditingType(null); setTypeFormErrors({}); }} 
                  className="px-4 py-2 font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="px-5 py-2 font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-sm transition-colors"
                >
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MASTER FORM MODAL: HOLIDAY CALENDAR */}
      {isHolidayModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="glass-surface bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{editingHoliday ? 'Edit Holiday' : 'Add Calendar Holiday'}</h3>
            <form onSubmit={handleHolidaySubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Holiday Name <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input type="text" name="name" required defaultValue={editingHoliday?.name || ''} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/20" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Start Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input type="date" name="startDate" required defaultValue={editingHoliday?.startDate || ''} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/20" />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">End Date <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input type="date" name="endDate" required defaultValue={editingHoliday?.endDate || ''} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/20" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Holiday Type <span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select name="type" required defaultValue={editingHoliday?.type || ''} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none cursor-pointer focus:ring-2 focus:ring-sky-500/20">
                    <option value="" disabled>Select Option</option>
                    <option value="National">National Holiday</option>
                    <option value="School">School Holiday</option>
                    <option value="Festival">Festival Holiday</option>
                    <option value="Branch">Branch Specific Holiday</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Applicable Branch</label>
                  <input type="text" name="branch" placeholder="e.g. Branch Name" defaultValue={editingHoliday?.branch || ''} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500/20" />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Description / Notes</label>
                <textarea name="description" defaultValue={editingHoliday?.description || ''} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white h-16 resize-none outline-none focus:ring-2 focus:ring-sky-500/20" />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsHolidayModalOpen(false)} className="px-4 py-2 font-semibold btn-glass-secondary rounded-xl cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 font-bold btn-glass-primary rounded-xl cursor-pointer">Save Holiday</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
export default LeaveManagementView;
