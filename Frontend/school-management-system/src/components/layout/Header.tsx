import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search, Sun, Moon, Palette, Bell, Shield, LogOut, Key, Calendar, CheckCircle2,
  Megaphone, Building2, Plus, Edit, Trash2, ChevronDown, X, Menu, User, Sparkles, MessageSquare, Phone, Video, CreditCard
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { ThemeCustomizer } from '../ThemeCustomizer';
import { useData, formatAcademicYear } from '../../context/DataContext';
import { UserRole } from '../../types';
import { ConfirmModal } from '../common/ConfirmModal';
import { resolveMediaUrl, DEFAULT_USER_AVATAR, getInitialsAvatar } from '../../utils/mediaUtils';
import { fetchBranchesApi, createBranchApi, updateBranchApi, deleteBranchApi } from '../../api/settings';
import { fetchChatUnreadCountApi, markAllChatMessagesReadApi, setPendingChatTarget, UnreadChatMessageSummary } from '../../api/chatApi';
import { fetchReadNotificationIdsApi, markNotificationsReadApi } from '../../api/communication';
import { isAnnouncementAudienceMatch, getHeaderContextPermissions } from '../../utils/rbac';

interface HeaderProps {
  collapsed: boolean;
  setCollapsed: (val: boolean) => void;
  mobileOpen?: boolean;
  setMobileOpen?: (val: boolean | ((prev: boolean) => boolean)) => void;
  onOpenSearch: () => void;
  onOpenChangePass: () => void;
  onNavigate?: (module: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  collapsed,
  setCollapsed,
  mobileOpen = false,
  setMobileOpen,
  onOpenSearch,
  onOpenChangePass,
  onNavigate,
}) => {
  const { user, role, setRole, selectedBranch, setSelectedBranch, selectedAcademicYear, setSelectedAcademicYear, logout } = useAuth();
  const { isDarkMode, toggleDarkMode, primary } = useTheme();
  const [showThemeCustomizer, setShowThemeCustomizer] = useState(false);
  const { staff = [], announcements, students, admissions, academicClasses, dynamicFeeStructures, routeMasters, hostelMasters, driverMasters = [], busAttendants = [], vehicleAssignments = [], academicYears, branches = [], fetchBranches, fetchAnnouncements } = useData();

  const formatEmailToName = (email?: string): string => {
    if (!email || !email.includes('@')) return '';
    const username = email.split('@')[0];
    const parts = username.split(/[._-]/);
    return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  };

  const currentStaff = useMemo(() => {
    if (!user) return null;
    const userRole = (role || user.role || '').toLowerCase();
    // Admin, Super Admin, Student, Parent are NEVER in staff list
    if (['admin', 'super admin', 'superadmin', 'student', 'parent'].includes(userRole)) {
      return null;
    }

    const userEmail = (user.email || '').toLowerCase().trim();
    const userPhone = (user.phone || '').replace(/\D/g, '');
    const userId = String(user.id || (user as any)?.empId || '').trim();
    const userName = (user.name || '').toLowerCase().trim();

    // Priority 1: Exact user email match (unique and highest fidelity)
    if (userEmail) {
      const emailMatch = staff.find(s => s.email && s.email.toLowerCase().trim() === userEmail);
      if (emailMatch) return emailMatch;
    }

    if (userId) {
      const idMatch = staff.find(s => 
        (s.id && String(s.id).trim().toLowerCase() === userId.toLowerCase()) || 
        (s.empId && String(s.empId).trim().toLowerCase() === userId.toLowerCase()) ||
        ((s as any).employeeId && String((s as any).employeeId).trim().toLowerCase() === userId.toLowerCase())
      );
      if (idMatch) return idMatch;
    }

    if (userName && !userName.includes('admin')) {
      const nameMatch = staff.find(s => {
        const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
        return sFullName && (sFullName === userName || sFullName.includes(userName) || userName.includes(sFullName));
      });
      if (nameMatch) return nameMatch;
    }

    if (userPhone && userPhone.length >= 10) {
      const phoneMatch = staff.find(s => s.phone && s.phone.replace(/\D/g, '').endsWith(userPhone));
      if (phoneMatch) return phoneMatch;
    }

    // Match in driverMasters if Driver
    if (userRole === 'driver') {
      const driverMatch = (driverMasters || []).find(d =>
        (userEmail && d.email?.toLowerCase().trim() === userEmail) ||
        (userPhone && d.mobileNumber && d.mobileNumber.replace(/\D/g, '').endsWith(userPhone)) ||
        (userId && (d.employeeId?.toLowerCase() === userId.toLowerCase() || String(d.id) === userId))
      );
      if (driverMatch && driverMatch.driverName) {
        return {
          firstName: driverMatch.driverName,
          lastName: '',
          email: driverMatch.email || user.email,
        } as any;
      }
    }

    return null;
  }, [staff, driverMasters, user, role]);

  const displayName = useMemo(() => {
    return (user?.name || (user as any)?.username || (user?.email ? user.email.split('@')[0] : '') || '').trim();
  }, [user]);

  const [showRoleMenu, setShowRoleMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [showAYMenu, setShowAYMenu] = useState(false);
  const [branchSearch, setBranchSearch] = useState('');
  const [managedBranches, setManagedBranches] = useState<string[]>([]);
  const [inactiveBranches, setInactiveBranches] = useState<string[]>([]);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchDraftName, setBranchDraftName] = useState('');
  const [editingBranchName, setEditingBranchName] = useState<string | null>(null);
  const [deletingBranch, setDeletingBranch] = useState<string | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);
  const branchRef = useRef<HTMLDivElement>(null);
  const mobileBranchRef = useRef<HTMLDivElement>(null);
  const ayRef = useRef<HTMLDivElement>(null);
  const mobileAyRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const targetNode = e.target as Node;
      if (showNotifMenu && notifRef.current && !notifRef.current.contains(targetNode)) {
        setShowNotifMenu(false);
      }
      if (
        showBranchMenu &&
        branchRef.current && !branchRef.current.contains(targetNode) &&
        (!mobileBranchRef.current || !mobileBranchRef.current.contains(targetNode))
      ) {
        setShowBranchMenu(false);
      }
      if (
        showAYMenu &&
        ayRef.current && !ayRef.current.contains(targetNode) &&
        (!mobileAyRef.current || !mobileAyRef.current.contains(targetNode))
      ) {
        setShowAYMenu(false);
      }
      if (showUserMenu && userRef.current && !userRef.current.contains(targetNode)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [showNotifMenu, showBranchMenu, showAYMenu, showUserMenu]);

  useEffect(() => {
    const loadSettingsData = async () => {
      try {
        if (fetchBranches) await fetchBranches();
      } catch {}
      try {
        if (fetchAnnouncements) await fetchAnnouncements();
      } catch {}
    };
    loadSettingsData();

    const handleBranchesUpdated = () => {
      if (fetchBranches) fetchBranches();
    };
    window.addEventListener('branches_updated', handleBranchesUpdated);
    return () => {
      window.removeEventListener('branches_updated', handleBranchesUpdated);
    };
  }, [fetchBranches, fetchAnnouncements]);

  const roles: UserRole[] = [
    'Super Admin', 'Admin', 'Principal', 'HR', 'Accountant',
    'Teacher', 'Librarian', 'Transport Manager', 'Hostel Warden', 'Receptionist'
  ];

  const {
    isSuperAdmin,
    canViewBranch,
    canCreateBranch,
    canManageBranch,
    canViewAcademicYear,
    hasMobileSubRow,
  } = getHeaderContextPermissions(role, user?.role);

  const branchOptions = useMemo(() => {
    const fromApi = (branches || [])
      .filter((b: any) => b && b.status !== 'Inactive')
      .map((b: any) => typeof b === 'string' ? b : (b.name || b.branchName))
      .filter(Boolean);

    return Array.from(new Set(fromApi)).sort();
  }, [branches]);

  const authorizedBranches = useMemo(() => {
    return branchOptions;
  }, [branchOptions]);

  const filteredBranchOptions = authorizedBranches.filter(branch =>
    branch.toLowerCase().includes(branchSearch.toLowerCase())
  );

  useEffect(() => {
    if (authorizedBranches.length === 0) {
      if (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches') {
        setSelectedBranch('');
      }
    } else if (authorizedBranches.length > 0 && (!selectedBranch || (selectedBranch !== 'All' && selectedBranch !== 'All Branches' && !authorizedBranches.includes(selectedBranch)))) {
      if (canViewBranch) {
        setSelectedBranch(authorizedBranches[0]);
      } else if (!selectedBranch) {
        setSelectedBranch(user?.branch || authorizedBranches[0]);
      }
    }
  }, [selectedBranch, authorizedBranches, setSelectedBranch, canViewBranch, user?.branch]);

  const selectBranch = (branch: string) => {
    if (!canViewBranch || !authorizedBranches.includes(branch)) return;
    setSelectedBranch(branch);
    setShowBranchMenu(false);
    setBranchSearch('');
  };

  const openCreateBranch = () => {
    if (!canCreateBranch) return;
    setEditingBranchName(null);
    setBranchDraftName('');
    setBranchModalOpen(true);
    setShowBranchMenu(false);
  };

  const openEditBranch = (branch: string) => {
    if (!canManageBranch) return;
    setEditingBranchName(branch);
    setBranchDraftName(branch);
    setBranchModalOpen(true);
  };

  const saveBranch = async () => {
    const nextName = branchDraftName.trim();
    if (!nextName) return;

    try {
      if (editingBranchName) {
        const existing = (branches || []).find((b: any) => (b.name || b.branchName) === editingBranchName);
        if (existing) {
          await updateBranchApi(existing.id, { ...existing, name: nextName, address: existing.address || 'Main Campus' });
        }
      } else {
        await createBranchApi({ name: nextName, code: nextName.slice(0, 4).toUpperCase(), address: 'Main Campus', status: 'Active' });
      }
      if (fetchBranches) await fetchBranches();
      window.dispatchEvent(new Event('branches_updated'));
    } catch (err) {
      console.warn('Failed to save branch from header:', err);
    }

    setManagedBranches(prev => {
      const withoutEdited = editingBranchName ? prev.filter(branch => branch !== editingBranchName) : prev;
      return Array.from(new Set([...withoutEdited, nextName]));
    });
    if (editingBranchName && (inactiveBranches || []).includes(editingBranchName)) {
      setInactiveBranches(prev => (prev || []).filter(branch => branch !== editingBranchName));
    }
    setBranchModalOpen(false);
    setEditingBranchName(null);
    setBranchDraftName('');
    selectBranch(nextName);
  };

  const formatAYDisplay = (ay?: string) => {
    return formatAcademicYear(ay);
  };

  const ayOptions = useMemo(() => {
    // Map keyed by canonical formatted display string, e.g. "2026–27"
    const allYears = new Map<string, { id: string; academicYear: string; isCurrent: boolean; status?: string }>();

    const addOrMergeAY = (ay: any) => {
      const val = ay?.academicYear || ay?.year || ay?.academicYearName;
      if (!val || String(val).trim().length < 4) return;
      const rawYearStr = String(val).trim();
      const displayKey = formatAYDisplay(rawYearStr);
      if (!displayKey) return;

      const isCurrent = Boolean(
        ay.isCurrentAcademicYear ||
        ay.isCurrent ||
        ay.status === 'Active' ||
        ay.isActive
      );

      if (allYears.has(displayKey)) {
        const existing = allYears.get(displayKey)!;
        if (isCurrent) {
          existing.isCurrent = true;
          existing.status = 'Active';
          existing.academicYear = displayKey;
        }
      } else {
        allYears.set(displayKey, {
          id: ay.id || `AY-${displayKey}`,
          academicYear: displayKey,
          isCurrent,
          status: ay.status
        });
      }
    };

    // 1. Prioritize academic years configured in Settings / DataContext
    if (academicYears && Array.isArray(academicYears)) {
      academicYears.forEach(addOrMergeAY);
    }

    // Sort descending by start year
    return Array.from(allYears.values()).sort((a, b) => {
      const numA = parseInt(formatAYDisplay(a.academicYear).slice(0, 4), 10) || 0;
      const numB = parseInt(formatAYDisplay(b.academicYear).slice(0, 4), 10) || 0;
      return numB - numA;
    });
  }, [academicYears]);

  useEffect(() => {
    if (ayOptions.length > 0 && (!selectedAcademicYear || !ayOptions.some(a => formatAYDisplay(a.academicYear) === formatAYDisplay(selectedAcademicYear)))) {
      const current = ayOptions.find(a => a.isCurrent) || ayOptions[0];
      if (current) {
        setSelectedAcademicYear(current.academicYear);
      }
    } else if (ayOptions.length === 0 && selectedAcademicYear) {
      setSelectedAcademicYear('');
    }
  }, [ayOptions, selectedAcademicYear, setSelectedAcademicYear]);

  const confirmDeleteBranch = async () => {
    if (!deletingBranch || !canManageBranch) return;
    const branchToDelete = deletingBranch;
    setDeletingBranch(null);
    setShowBranchMenu(false);

    try {
      const existing = (branches || []).find((b: any) => 
        (b.name && b.name.toLowerCase() === branchToDelete.toLowerCase()) || 
        (b.branchName && b.branchName.toLowerCase() === branchToDelete.toLowerCase()) ||
        b.id === branchToDelete ||
        b.branchId === branchToDelete
      );
      const targetId = existing?.id || existing?.branchId || branchToDelete;
      await deleteBranchApi(targetId);
      if (fetchBranches) await fetchBranches();
      window.dispatchEvent(new Event('branches_updated'));
      window.dispatchEvent(new CustomEvent('branch_deleted', { detail: { name: branchToDelete } }));
    } catch (err) {
      console.warn('Failed to delete branch via API:', err);
    }

    setManagedBranches(prev => (prev || []).filter(b => b !== branchToDelete));
    if (selectedBranch === branchToDelete) {
      const fallback = branchOptions.find(b => b !== branchToDelete) || '';
      setSelectedBranch(fallback);
    }
  };

  const userNotifKey = useMemo(() => {
    return (user?.id || user?.email || user?.name || role || 'user').toString().toLowerCase().trim();
  }, [user, role]);

  const userNotifStorageKey = `sms_read_notif_ids_${userNotifKey}`;
  const userNotifSyncFlagKey = `sms_read_notif_synced_${userNotifKey}`;

  const pendingReadIdsRef = useRef<Set<string>>(new Set());

  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(userNotifStorageKey);
      if (saved) return JSON.parse(saved).map((id: any) => String(id));
    } catch {}
    return [];
  });

  const applyReadNotifIds = useCallback((ids: string[], storageKey: string) => {
    const normalized = Array.from(new Set(ids.map((id) => String(id).trim()).filter(Boolean)));
    setReadNotifIds((prev) => {
      if (
        prev.length === normalized.length &&
        prev.every((val, idx) => val === normalized[idx])
      ) {
        return prev;
      }
      return normalized;
    });
    try {
      localStorage.setItem(storageKey, JSON.stringify(normalized));
    } catch {}
  }, []);

  // Reload and sync read notification state from backend across devices/sessions
  useEffect(() => {
    pendingReadIdsRef.current.clear();

    try {
      const saved = localStorage.getItem(userNotifStorageKey);
      setReadNotifIds(saved ? JSON.parse(saved).map((id: any) => String(id)) : []);
    } catch {
      setReadNotifIds([]);
    }

    if (!user || isSuperAdmin) return;

    let isMounted = true;
    const syncReadNotifsFromServer = async () => {
      try {
        let hasSyncedOnce = false;
        try {
          hasSyncedOnce = localStorage.getItem(userNotifSyncFlagKey) === '1';
        } catch {}

        if (!hasSyncedOnce) {
          let localIds: string[] = [];
          try {
            const saved = localStorage.getItem(userNotifStorageKey);
            if (saved) {
              const parsed = JSON.parse(saved);
              if (Array.isArray(parsed)) {
                localIds = parsed.map((id: any) => String(id).trim()).filter(Boolean);
              }
            }
          } catch {}

          if (localIds.length > 0) {
            const syncRes = await markNotificationsReadApi(localIds);
            if (!isMounted || !syncRes || !syncRes.success) return;
            try {
              localStorage.setItem(userNotifSyncFlagKey, '1');
            } catch {}
            const serverIds = Array.isArray(syncRes.readIds)
              ? syncRes.readIds.map((id) => String(id))
              : localIds;
            const merged = Array.from(new Set([...serverIds, ...Array.from(pendingReadIdsRef.current)]));
            applyReadNotifIds(merged, userNotifStorageKey);
            return;
          }
        }

        const res = await fetchReadNotificationIdsApi();
        if (!isMounted || !res || !res.success || !Array.isArray(res.readIds)) return;
        try {
          localStorage.setItem(userNotifSyncFlagKey, '1');
        } catch {}
        const serverIds = res.readIds.map((id) => String(id));
        const merged = Array.from(new Set([...serverIds, ...Array.from(pendingReadIdsRef.current)]));
        applyReadNotifIds(merged, userNotifStorageKey);
      } catch {
        // Ignore transient failures or pre-migration backend; localStorage fallback remains intact
      }
    };

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      syncReadNotifsFromServer();
    };

    syncReadNotifsFromServer();
    const interval = setInterval(syncReadNotifsFromServer, 10000);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('notifications_read_updated', syncReadNotifsFromServer);

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('notifications_read_updated', syncReadNotifsFromServer);
    };
  }, [user, isSuperAdmin, userNotifStorageKey, userNotifSyncFlagKey, applyReadNotifIds]);

  // Listen to broadcast updates across modules
  useEffect(() => {
    const handleNotifUpdate = () => {
      if (fetchAnnouncements) {
        fetchAnnouncements();
      }
    };
    window.addEventListener('announcements_updated', handleNotifUpdate);
    window.addEventListener('circulars_updated', handleNotifUpdate);
    window.addEventListener('notifications_updated', handleNotifUpdate);
    return () => {
      window.removeEventListener('announcements_updated', handleNotifUpdate);
      window.removeEventListener('circulars_updated', handleNotifUpdate);
      window.removeEventListener('notifications_updated', handleNotifUpdate);
    };
  }, [fetchAnnouncements]);

  const userNotifications = useMemo(() => {
    const userRole = (role || user?.role || '').toLowerCase().trim();
    const isStudentLogin = userRole.includes('student');
    const userEmailLower = (user?.email || '').trim().toLowerCase();
    const userNameLower = (user?.name || (user as any)?.username || '').trim().toLowerCase();
    const matchedStudent = isStudentLogin
      ? (students || []).find(s =>
          (userEmailLower && (s as any).email?.trim().toLowerCase() === userEmailLower) ||
          (userNameLower && (
            (s as any).admissionNumber?.trim().toLowerCase() === userNameLower ||
            (s as any).name?.trim().toLowerCase() === userNameLower ||
            (s as any).studentName?.trim().toLowerCase() === userNameLower
          ))
        )
      : null;
    const studentClassLower = (
      (user as any)?.className ||
      (matchedStudent as any)?.className ||
      ''
    ).trim().toLowerCase();

    const todayStr = (() => {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    })();
    
    const filtered = (announcements || []).filter(item => {
      if (!item) return false;
      // Date crossed check: If notification date has crossed (strictly in the past), remove from active notifications
      if (item.date && item.date < todayStr) {
        return false;
      }
      if (!isAnnouncementAudienceMatch(item.targetAudience, item.category, userRole, item.title)) {
        return false;
      }
      if (isStudentLogin && studentClassLower && item.targetClass && item.targetClass.trim().toUpperCase() !== 'ALL') {
        const targetClasses = item.targetClass
          .split(',')
          .map(c => c.trim().toLowerCase())
          .filter(Boolean);
        if (targetClasses.length > 0 && !targetClasses.includes(studentClassLower)) {
          return false;
        }
      }
      return true;
    });

    const seen = new Set<string>();
    const deduplicated: typeof filtered = [];
    filtered.forEach(item => {
      const keyById = String(item.id);
      const keyByContent = `${(item.title || '').trim().toLowerCase()}_${item.date}_${(item.targetAudience || '').trim().toLowerCase()}_${(item.targetClass || '').trim().toLowerCase()}`;
      if (!seen.has(keyById) && !seen.has(keyByContent)) {
        seen.add(keyById);
        seen.add(keyByContent);
        deduplicated.push(item);
      }
    });

    return deduplicated;
  }, [announcements, role, user, students]);

  const [chatUnreadCount, setChatUnreadCount] = useState<number>(0);
  const [unreadChatSenders, setUnreadChatSenders] = useState<UnreadChatMessageSummary[]>([]);

  useEffect(() => {
    if (!user || isSuperAdmin) {
      setChatUnreadCount(0);
      setUnreadChatSenders([]);
      return;
    }

    let isMounted = true;
    const loadChatUnread = async () => {
      try {
        const res = await fetchChatUnreadCountApi();
        if (!isMounted || !res || !res.success) return;
        setChatUnreadCount(typeof res.unreadCount === 'number' ? res.unreadCount : 0);
        setUnreadChatSenders(Array.isArray(res.recentMessages) ? res.recentMessages : []);
      } catch {
        // Ignore transient polling failures
      }
    };

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      loadChatUnread();
    };

    loadChatUnread();
    const interval = setInterval(loadChatUnread, 10000);
    window.addEventListener('chat_unread_updated', loadChatUnread);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('chat_unread_updated', loadChatUnread);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [user, isSuperAdmin]);

  const unreadNotifications = useMemo(() => {
    return userNotifications.filter(a => !(readNotifIds || []).includes(String(a.id)));
  }, [userNotifications, readNotifIds]);

  const unreadCount = unreadNotifications.length + chatUnreadCount;

  const toggleNotifMenu = () => {
    setShowNotifMenu(prev => !prev);
  };

  const persistReadIdsToServer = useCallback(async (idsToMark: string[]) => {
    const cleanIds = Array.from(new Set(idsToMark.map((id) => String(id).trim()).filter(Boolean)));
    if (cleanIds.length === 0) return;
    const targetStorageKey = userNotifStorageKey;
    const targetSyncFlagKey = userNotifSyncFlagKey;
    try {
      const res = await markNotificationsReadApi(cleanIds);
      cleanIds.forEach((id) => pendingReadIdsRef.current.delete(id));
      if (res && res.success && Array.isArray(res.readIds)) {
        try {
          localStorage.setItem(targetSyncFlagKey, '1');
        } catch {}
        const merged = Array.from(
          new Set([...res.readIds.map((id) => String(id)), ...Array.from(pendingReadIdsRef.current)])
        );
        applyReadNotifIds(merged, targetStorageKey);
      }
    } catch {
      cleanIds.forEach((id) => pendingReadIdsRef.current.delete(id));
    }
  }, [userNotifStorageKey, userNotifSyncFlagKey, applyReadNotifIds]);

  const markAllAsRead = async () => {
    const allIds = userNotifications.map(a => String(a.id).trim()).filter(Boolean);
    if (allIds.length > 0) {
      allIds.forEach((id) => pendingReadIdsRef.current.add(id));
      const updated = Array.from(new Set([...(readNotifIds || []), ...allIds]));
      applyReadNotifIds(updated, userNotifStorageKey);
      persistReadIdsToServer(allIds);
    }

    if (chatUnreadCount > 0 || unreadChatSenders.length > 0) {
      const senderIds = Array.from(
        new Set(unreadChatSenders.map(c => c.senderId).filter(Boolean))
      );
      setChatUnreadCount(0);
      setUnreadChatSenders([]);
      window.dispatchEvent(new Event('chat_marked_all_read'));
      try {
        await markAllChatMessagesReadApi(senderIds);
      } catch {
        // Ignore transient failures; polling will resync if backend is unreachable
      }
      window.dispatchEvent(new Event('chat_unread_updated'));
    }
  };

  const markSingleAsRead = (id: string) => {
    const strId = String(id).trim();
    if (!strId) return;
    pendingReadIdsRef.current.add(strId);
    const updated = Array.from(new Set([...(readNotifIds || []), strId]));
    applyReadNotifIds(updated, userNotifStorageKey);
    persistReadIdsToServer([strId]);
  };

  const isBusAttendant = useMemo(() => {
    const userRole = (role || user?.role || '').toLowerCase().trim();
    if (!['driver', 'staff', 'bus attendant', 'attendant'].some(r => userRole.includes(r))) return false;
    const userEmail = (user?.email || '').trim().toLowerCase();
    const userName = (user?.name || '').trim().toLowerCase();
    const userEmpId = (user?.id || (user as any)?.empId || (user as any)?.employeeId || '').trim().toLowerCase();
    const userPhone = (user?.phone || '').trim();

    const fromAttendant = busAttendants.some(a =>
      (userEmpId && (a.employeeId?.toLowerCase() === userEmpId || String(a.id) === userEmpId)) ||
      (userPhone && a.mobileNumber?.replace(/\D/g, '').endsWith(userPhone.slice(-10))) ||
      (userName && a.attendantName?.toLowerCase().trim() === userName)
    );
    if (fromAttendant) return true;

    const fromStaff = staff.some(s => {
      const match = (userEmail && s.email?.toLowerCase().trim() === userEmail) ||
        (userEmpId && (s.empId?.toLowerCase() === userEmpId || (s as any).employeeId?.toLowerCase() === userEmpId || String(s.id) === userEmpId)) ||
        (userName && `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase() === userName);
      if (!match) return false;
      const des = (s.designation || '').toLowerCase();
      const roleStr = (s.role || (s as any).employeeCategory || '').toLowerCase();
      return des.includes('attendant') || des.includes('conductor') || des.includes('helper') || roleStr.includes('attendant');
    });
    if (fromStaff) return true;

    const fromAsgn = vehicleAssignments.some(va => {
      const vaAttName = (va.attendantName || '').toLowerCase().trim();
      const vaAttEmpId = (va.attendantEmployeeId || '').toLowerCase().trim();
      const vaAttId = (va.attendantId || '').toLowerCase().trim();
      return (userName && vaAttName === userName) || (userEmpId && (vaAttEmpId === userEmpId || vaAttId === userEmpId));
    });
    return fromAsgn;
  }, [role, user, busAttendants, staff, vehicleAssignments]);

  const displayRole = useMemo(() => {
    const userRole = (role || user?.role || '').toLowerCase().trim();
    const staffDesignation = (currentStaff?.designation || (user as any)?.designation || '').trim();
    if (userRole === 'parent' || (user?.role && user.role.toLowerCase() === 'parent') || (user?.email && user.email.toLowerCase().includes('parent'))) return 'Parent';
    if (userRole === 'student') return 'Student';
    if (userRole === 'superadmin' || userRole === 'super admin') return 'Super Admin';
    if (userRole === 'admin') return 'Admin';
    if (userRole === 'teacher') return staffDesignation || 'Teacher';
    if (userRole === 'principal') return 'Principal';
    if (userRole === 'hr') return 'HR';
    if (userRole === 'accountant') return 'Accountant';
    if (userRole === 'librarian') return 'Librarian';
    if (userRole === 'transport manager' || userRole === 'transportmanager') return 'Transport Manager';
    if (userRole === 'driver') return isBusAttendant ? 'Bus Attendant' : 'Driver';
    if (userRole === 'hostel warden' || userRole === 'warden') return 'Hostel Warden';
    if (userRole === 'receptionist') return 'Receptionist';
    if (userRole === 'canteen staff' || userRole.includes('canteen')) return staffDesignation || 'Canteen Staff';
    if (userRole === 'staff') return staffDesignation || (isBusAttendant ? 'Bus Attendant' : 'Staff');
    if (staffDesignation) return staffDesignation;
    if (role) return role.charAt(0).toUpperCase() + role.slice(1);
    if (user?.role) return user.role.charAt(0).toUpperCase() + user.role.slice(1);
    return 'User';
  }, [role, user, currentStaff, isBusAttendant]);

  const renderBranchDropdownContent = () => (
    <>
      {canManageBranch && (
        <button
          onClick={() => {
            setShowBranchMenu(false);
            window.dispatchEvent(new CustomEvent('settings_tab_change', { detail: { tab: 'campus' } }));
            if (onNavigate) {
              onNavigate('settings');
            }
          }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-bold text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-xl transition-colors mb-1 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            Add New Campus
          </span>
        </button>
      )}

      <div className="max-h-56 overflow-y-auto space-y-1 no-scrollbar">
        {branchOptions.map((branch, idx) => {
          const isSelected = selectedBranch === branch;
          const isInactive = (inactiveBranches || []).includes(branch);
          return (
            <div
              key={idx}
              onClick={() => selectBranch(branch)}
              className={`flex items-center justify-between group px-3 py-2 text-xs rounded-2xl transition-all font-semibold text-left cursor-pointer ${
                isSelected
                  ? 'btn-glass-primary font-extrabold'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-brand-500/12 dark:hover:bg-brand-500/20 hover:text-brand-600 dark:hover:text-brand-400'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  selectBranch(branch);
                }}
                className={`flex-1 flex items-center justify-between text-xs text-left cursor-pointer ${
                  isSelected ? 'text-white font-extrabold' : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="truncate">{branch}</span>
                {isInactive && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-normal ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                  }`}>
                    Inactive
                  </span>
                )}
              </button>
              {canManageBranch && (
                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 pl-1.5 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingBranchName(branch);
                      setBranchDraftName(branch);
                      setBranchModalOpen(true);
                    }}
                    className={`p-1 rounded ${
                      isSelected
                        ? 'hover:bg-white/20 text-white/90 hover:text-white'
                        : 'hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500'
                    } cursor-pointer`}
                    title="Edit branch"
                  >
                    <Edit className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeletingBranch(branch);
                    }}
                    className={`p-1 rounded ${
                      isSelected
                        ? 'hover:bg-white/20 text-white/90 hover:text-white'
                        : 'hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-500'
                    } cursor-pointer`}
                    title="Delete campus branch"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );

  const renderAYDropdownContent = () => (
    <div className="max-h-56 overflow-y-auto space-y-1 no-scrollbar">
      {ayOptions.map((item) => {
        const isSelected = selectedAcademicYear === item.academicYear || formatAYDisplay(selectedAcademicYear) === formatAYDisplay(item.academicYear);
        return (
          <button
            key={item.id}
            onClick={() => {
              setSelectedAcademicYear(item.academicYear);
              setShowAYMenu(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-2xl transition-all font-semibold text-left cursor-pointer ${
              isSelected
                ? 'btn-glass-primary font-extrabold'
                : 'text-slate-700 dark:text-slate-200 hover:bg-brand-500/12 dark:hover:bg-brand-500/20 hover:text-brand-600 dark:hover:text-brand-400'
            }`}
          >
            <span className="font-semibold">{formatAYDisplay(item.academicYear)}</span>
            {item.isCurrent && (
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${isSelected ? 'bg-white/20 text-white' : 'bg-sky-500/12 text-sky-600 dark:text-sky-400'}`}>
                Current
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <header
      className={`fixed top-0 right-0 z-40 bg-brand-50/90 dark:bg-brand-950/90 backdrop-blur-2xl border-b border-brand-200/80 dark:border-white/10 dark:border-slate-800 shadow-xs transition-all duration-300 left-0 ${
        collapsed ? 'lg:left-20' : 'lg:left-56'
      }`}
    >
      {/* Top Row: Hamburger, Search, Desktop Selectors, and Right Tools */}
      <div className="h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-4 px-2.5 sm:px-4 lg:px-6">
        <div className="flex items-center flex-1 min-w-0">
          {/* Sidebar Toggle Hamburger (iOS frosted squircle) */}
          <button
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileOpen?.((prev: boolean) => !prev);
              } else {
                setCollapsed(!collapsed);
              }
            }}
            className="w-9.5 h-9.5 sm:w-10 sm:h-10 rounded-2xl btn-glass-secondary flex items-center justify-center text-slate-600 dark:text-slate-300 mr-1.5 sm:mr-3 lg:mr-4 shrink-0 active:scale-95 cursor-pointer"
            title={window.innerWidth < 1024 ? (mobileOpen ? "Close menu" : "Open menu") : (collapsed ? "Expand sidebar" : "Collapse sidebar")}
          >
            <Menu className="w-5 h-5 stroke-[2.2]" />
          </button>

          {/* Search Button */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onOpenSearch}
              title="Search (⌘K)"
              aria-label="Search"
              className="flex items-center justify-center sm:justify-start gap-2 sm:gap-2.5 px-2.5 sm:px-3.5 py-2 rounded-2xl btn-glass-pill text-slate-500 dark:text-slate-400 text-xs font-semibold w-9.5 h-9.5 sm:w-36 md:w-52 lg:w-60 shrink-0 sm:shrink min-w-0 h-9.5 group cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-sky-500 transition-colors stroke-[2.2]" />
              <span className="truncate hidden sm:inline">Search...</span>
              <span className="ml-auto hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-lg bg-slate-200/60 dark:bg-slate-700/60 text-slate-400">⌘K</span>
            </button>

            {/* Desktop & Tablet Branch Selector (hidden on mobile < sm) */}
            {canViewBranch && (
              <div className="relative animate-in fade-in hidden sm:block" ref={branchRef}>
                <button
                  onClick={() => setShowBranchMenu(!showBranchMenu)}
                  className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-2xl btn-glass-pill text-xs h-9.5 cursor-pointer active:scale-95"
                >
                  <div className="w-5 h-5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Building2 className="w-3.5 h-3.5 stroke-[2.2]" />
                  </div>
                  <span className="max-w-28 md:max-w-36 truncate font-bold text-slate-900 dark:text-white">
                    {authorizedBranches.length > 0
                      ? (authorizedBranches.includes(selectedBranch) ? selectedBranch : authorizedBranches[0])
                      : (canCreateBranch ? "Add Campus" : "Select Campus")}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[2.2]" />
                </button>

                {showBranchMenu && (
                  <div className="absolute left-0 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-3xl glass-surface border border-white/60 dark:border-white/10 shadow-2xl z-50 p-2 animate-in fade-in zoom-in-95">
                    {renderBranchDropdownContent()}
                  </div>
                )}
              </div>
            )}

            {/* Desktop & Tablet Academic Year Selector (hidden on mobile < sm) */}
            {canViewAcademicYear && (
              <div className="relative animate-in fade-in hidden sm:block" ref={ayRef}>
                <button
                  onClick={() => setShowAYMenu(!showAYMenu)}
                  className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-2xl btn-glass-pill text-xs h-9.5 cursor-pointer active:scale-95"
                >
                  <div className="w-5 h-5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5 stroke-[2.2]" />
                  </div>
                  <span className="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap hidden lg:inline">Academic Year:</span>
                  <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap max-w-[75px] md:max-w-none truncate">
                    {ayOptions.length > 0 ? (formatAYDisplay(selectedAcademicYear) || formatAYDisplay(ayOptions[0].academicYear)) : "Select Academic Year"}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[2.2]" />
                </button>

                {showAYMenu && (
                  <div className="absolute left-0 mt-2 w-56 max-w-[calc(100vw-2rem)] rounded-3xl glass-surface border border-white/60 dark:border-white/10 shadow-2xl z-50 p-2 animate-in fade-in zoom-in-95 space-y-1">
                    {renderAYDropdownContent()}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right side tools: Notifications & User Profile */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* AI Assistant Quick Access (Temporarily disabled)
          <button
            type="button"
            onClick={() => onNavigate?.('ai-assistant')}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-2xl bg-gradient-to-r from-sky-500/10 to-indigo-500/10 hover:from-sky-500/20 hover:to-indigo-500/20 border border-sky-400/30 text-sky-700 dark:text-sky-300 font-bold text-xs shadow-xs active:scale-95 cursor-pointer transition-all"
            title="Open AI School ERP Assistant"
          >
            <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 stroke-[2.2] animate-pulse" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
          */}

          {/* Theme Customizer Quick Studio Toggle */}
          <button
            type="button"
            onClick={() => setShowThemeCustomizer((prev) => !prev)}
            className="w-8.5 h-8.5 sm:w-9.5 sm:h-9.5 rounded-2xl btn-glass-secondary flex items-center justify-center relative cursor-pointer active:scale-95"
            title="Customize Theme Colors"
          >
            <Palette className="w-4 sm:w-4.5 h-4 sm:h-4.5 stroke-[2.2]" style={{ color: 'var(--primary-color)' }} />
            <span
              className="absolute top-1.5 right-1.5 w-1.5 sm:w-2 h-1.5 sm:h-2 rounded-full ring-2 ring-white dark:ring-slate-900"
              style={{ backgroundColor: 'var(--secondary-color)' }}
            />
          </button>

          {/* Dark Mode Toggle */}
          <button
            onClick={toggleDarkMode}
            className="w-8.5 h-8.5 sm:w-9.5 sm:h-9.5 rounded-2xl btn-glass-secondary flex items-center justify-center cursor-pointer active:scale-95"
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDarkMode ? <Sun className="w-4 sm:w-4.5 h-4 sm:h-4.5 text-amber-400 stroke-[2.2]" /> : <Moon className="w-4 sm:w-4.5 h-4 sm:h-4.5 text-slate-600 stroke-[2.2]" />}
          </button>

          {/* Notifications Dropdown (Hidden for SuperAdmin) */}
          {!isSuperAdmin && (
            <div className="relative" ref={notifRef}>
            <button
              onClick={toggleNotifMenu}
              className="w-8.5 h-8.5 sm:w-9.5 sm:h-9.5 rounded-2xl btn-glass-secondary flex items-center justify-center relative cursor-pointer active:scale-95"
              title={unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? 's' : ''}` : 'Notifications'}
            >
              <Bell className="w-4 sm:w-4.5 h-4 sm:h-4.5 text-slate-600 dark:text-slate-300 stroke-[2.2]" />
              {unreadCount > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-[16px] sm:min-w-[18px] h-[16px] sm:h-[18px] px-1 rounded-full text-white text-[9px] sm:text-[10px] font-black leading-none flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-sm animate-in zoom-in-75"
                  style={{ backgroundColor: 'var(--secondary-color)' }}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifMenu && (
              <div className="fixed left-1/2 -translate-x-1/2 top-[76px] w-[min(360px,calc(100vw-2rem))] lg:absolute lg:top-auto lg:left-1/2 lg:-translate-x-1/2 lg:right-auto lg:mt-2 lg:w-[360px] rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95">
                {/* Header */}
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-6 h-6 rounded-lg bg-amber-500/12 flex items-center justify-center shrink-0"
                      style={{ color: 'var(--secondary-color)' }}
                    >
                      <Megaphone className="w-3.5 h-3.5 stroke-[2.2]" />
                    </div>
                    <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                      Notifications
                    </h3>
                    {unreadCount > 0 && (
                      <span
                        className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/15 border border-amber-500/25"
                        style={{ color: 'var(--secondary-color)' }}
                      >
                        {unreadCount > 9 ? '9+' : unreadCount} new
                      </span>
                    )}
                  </div>
                  {(unreadCount > 0 || unreadChatSenders.length > 0) && (
                    <button
                      type="button"
                      onClick={markAllAsRead}
                      className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.2]" />
                      Mark all read
                    </button>
                  )}
                </div>

                {/* Notification List */}
                <div className="max-h-72 overflow-y-auto p-1.5 space-y-1 no-scrollbar">
                  {userNotifications.length === 0 && unreadChatSenders.length === 0 ? (
                    <div className="text-center py-4 px-3">
                      <Bell className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-1.5 opacity-60" />
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No notifications yet</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">You're all caught up!</p>
                    </div>
                  ) : (
                    <>
                      {unreadChatSenders.map((chat) => {
                        const lowerText = (chat.text || '').toLowerCase();
                        const isCallLog = lowerText.includes('voice call') || lowerText.includes('video call');
                        const isVideoCallLog = lowerText.includes('video call');
                        return (
                        <div
                          key={`chat-${chat.senderId}-${chat.messageId}`}
                          onClick={() => {
                            setPendingChatTarget(String(chat.senderId || ''), chat.senderName || '');
                            window.dispatchEvent(new CustomEvent('open_chat_contact', { detail: chat.senderId }));
                            setShowNotifMenu(false);
                            if (onNavigate) {
                              onNavigate('chat');
                            }
                          }}
                          className="px-2.5 py-2 rounded-xl border shadow-2xs transition-all cursor-pointer bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/15"
                        >
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: 'var(--secondary-color)' }}
                              />
                              {isCallLog ? (
                                isVideoCallLog ? (
                                  <Video className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--secondary-color)' }} />
                                ) : (
                                  <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--secondary-color)' }} />
                                )
                              ) : (
                                <MessageSquare className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--secondary-color)' }} />
                              )}
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {chat.senderName}
                              </span>
                            </div>
                            <span
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded-md text-white shrink-0 tracking-wide uppercase"
                              style={{ backgroundColor: 'var(--secondary-color)' }}
                            >
                              {isCallLog
                                ? (lowerText.includes('missed') ? 'Missed Call' : 'Call')
                                : (chat.unreadCount > 1 ? `${chat.unreadCount} Messages` : 'Message')}
                            </span>
                          </div>
                          {chat.text && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed mb-1">
                              {chat.text}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
                            <span className="capitalize">{chat.senderRole || 'Direct Chat'}</span>
                            <span>{chat.timestamp}</span>
                          </div>
                        </div>
                        );
                      })}

                      {userNotifications.map((ann) => {
                      const isUnread = !(readNotifIds || []).includes(String(ann.id));
                      return (
                        <div
                          key={ann.id}
                          onClick={() => {
                            markSingleAsRead(ann.id);
                            if (onNavigate) {
                              setShowNotifMenu(false);
                              const notifId = String(ann.id);
                              const isSportsEventNotif =
                                notifId.startsWith('sports-event-') ||
                                (ann.category === 'SPORTS' && (ann.title || '').startsWith('Sports Event:'));
                              const isTrainingWorkshopNotif =
                                notifId.startsWith('training-workshop-') || ann.category === 'WORKSHOP';
                              const isTrainingAssessmentNotif =
                                notifId.startsWith('training-assessment-') || ann.category === 'ASSESSMENT';
                              if (isTrainingWorkshopNotif || isTrainingAssessmentNotif) {
                                const targetTab = isTrainingAssessmentNotif ? 'assessments' : 'workshops';
                                try {
                                  sessionStorage.setItem('training_target_tab', targetTab);
                                } catch {}
                                window.dispatchEvent(new CustomEvent('open_training_tab', { detail: targetTab }));
                                onNavigate('training');
                              } else if (notifId.startsWith('faculty-added-') || ann.category === 'FACULTY') {
                                onNavigate('staff');
                              } else {
                                onNavigate(isSportsEventNotif ? 'sports-events' : 'communication');
                              }
                            }
                          }}
                          className={`px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                            isUnread
                              ? 'bg-sky-500/10 border-sky-500/25 hover:bg-sky-500/15 shadow-2xs'
                              : 'bg-white/40 dark:bg-slate-800/40 border-slate-100 dark:border-slate-800/60 hover:bg-white/70 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {isUnread && (
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                              )}
                              <span className={`text-xs truncate ${isUnread ? 'font-bold text-slate-900 dark:text-white' : 'font-medium text-slate-700 dark:text-slate-300'}`}>
                                {ann.title}
                              </span>
                            </div>
                            {ann.category && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 tracking-wide uppercase">
                                {ann.category}
                              </span>
                            )}
                          </div>
                          {ann.content && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed mb-1">
                              {ann.content}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
                            {ann.author ? <span>{ann.author}</span> : <span />}
                            <span>{ann.date}</span>
                          </div>
                        </div>
                      );
                    })}
                    </>
                  )}
                </div>

                {/* Footer */}
                {(userNotifications.length > 0 || unreadChatSenders.length > 0) && onNavigate && (
                  <div className="px-2 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-white/40 dark:bg-slate-900/40 text-center">
                    <button
                      onClick={() => {
                        if (unreadChatSenders.length > 0 && userNotifications.length === 0) {
                          const firstUnread = unreadChatSenders[0];
                          setPendingChatTarget(String(firstUnread.senderId || ''), firstUnread.senderName || '');
                          window.dispatchEvent(new CustomEvent('open_chat_contact', { detail: firstUnread.senderId }));
                        }
                        setShowNotifMenu(false);
                        onNavigate(unreadChatSenders.length > 0 && userNotifications.length === 0 ? 'chat' : 'communication');
                      }}
                      className="w-full py-1 text-xs font-bold hover:bg-amber-500/10 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1 active:scale-98"
                      style={{ color: 'var(--secondary-color)' }}
                    >
                      <span>{unreadChatSenders.length > 0 && userNotifications.length === 0 ? 'Open Direct Chat' : 'View All in Communication Hub'}</span>
                      <span>→</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* User Profile */}
          <div className="relative" ref={userRef}>
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="flex items-center gap-1.5 sm:gap-2.5 py-1 px-1.5 sm:px-2.5 rounded-2xl btn-glass-pill transition-all cursor-pointer active:scale-95"
            >
              <img
                key={user?.avatar || currentStaff?.avatar || `avatar-${primary}`}
                src={resolveMediaUrl(user?.avatar || currentStaff?.avatar) || getInitialsAvatar(displayName, user?.email, primary)}
                alt=""
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  const fallback = getInitialsAvatar(displayName, user?.email, primary);
                  if (target.src !== fallback) {
                    target.src = fallback;
                  }
                }}
                className="w-7 h-7 sm:w-7.5 sm:h-7.5 rounded-full object-cover ring-2 ring-sky-500/30 shrink-0"
              />
              {displayName && (
                <div className="hidden lg:block text-left max-w-[100px] xl:max-w-[140px] truncate">
                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight truncate">{displayName}</p>
                  {displayRole && (
                    <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                      {displayRole}
                    </p>
                  )}
                </div>
              )}
            </button>

            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-3xl glass-surface border border-white/60 dark:border-white/10 shadow-2xl z-50 p-2 animate-in fade-in zoom-in-95 space-y-1">
                <div className="p-3 bg-white/60 dark:bg-slate-800/60 rounded-2xl border border-white/50 dark:border-white/5 mb-1.5 shadow-2xs">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{displayName}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{displayRole} • {currentStaff?.email || user?.email}</p>
                </div>

                {['student', 'parent'].includes((role || '').toLowerCase()) && (
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      onNavigate?.('virtual-id');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-brand-500/12 dark:hover:bg-brand-500/20 hover:text-brand-600 dark:hover:text-brand-400 rounded-2xl transition-all cursor-pointer active:scale-98 group"
                  >
                    <CreditCard className="w-4 h-4 text-sky-500 group-hover:scale-110 transition-transform stroke-[2.2]" />
                    <span>Virtual ID Card</span>
                  </button>
                )}

                {['Admin', 'Super Admin', 'Principal', 'HR', 'Receptionist', 'Transport Manager', 'Teacher', 'Librarian', 'Hostel Warden', 'Accountant', 'Driver', 'Staff'].some(r => (role || '').toLowerCase().includes(r.toLowerCase())) && (
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      const cleanRole = (role || '').toLowerCase();
                      if (cleanRole.includes('super')) {
                        onNavigate?.('superadmin-profile');
                      } else if (cleanRole.includes('driver') || isBusAttendant) {
                        onNavigate?.('driver-profile');
                      } else if (['teacher', 'librarian', 'warden', 'hostel warden', 'accountant', 'finance', 'hr', 'receptionist', 'transport manager', 'staff'].some(r => cleanRole.includes(r))) {
                        onNavigate?.('teacher-profile');
                      } else {
                        try {
                          localStorage.setItem("settings_active_tab", "my-profile");
                          sessionStorage.setItem("settings_active_tab", "my-profile");
                          window.dispatchEvent(new CustomEvent("settings_tab_changed", { detail: "my-profile" }));
                        } catch {}
                        onNavigate?.('settings');
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-brand-500/12 dark:hover:bg-brand-500/20 hover:text-brand-600 dark:hover:text-brand-400 rounded-2xl transition-all cursor-pointer active:scale-98 group"
                  >
                    <User className="w-4 h-4 text-brand-500 group-hover:scale-110 transition-transform stroke-[2.2]" />
                    <span>My Profile</span>
                  </button>
                )}

                <button
                  onClick={() => { setShowUserMenu(false); onOpenChangePass(); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-brand-500/12 dark:hover:bg-brand-500/20 hover:text-brand-600 dark:hover:text-brand-400 rounded-2xl transition-all cursor-pointer active:scale-98 group"
                >
                  <Key className="w-4 h-4 text-amber-500 group-hover:scale-110 transition-transform stroke-[2.2]" />
                  <span>Change Password</span>
                </button>

                <button
                  onClick={() => { setShowUserMenu(false); if (onNavigate) onNavigate('dashboard'); logout(); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 dark:hover:bg-rose-500/20 hover:text-rose-700 dark:hover:text-rose-300 rounded-2xl transition-all cursor-pointer active:scale-98 group"
                >
                  <LogOut className="w-4 h-4 stroke-[2.2] group-hover:scale-110 transition-transform" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Sub-Row: Branch & Academic Year Selectors (visible on mobile < sm, hidden on desktop sm:) */}
      {hasMobileSubRow && (
        <div className="flex sm:hidden items-center gap-2 px-2.5 pb-2.5 pt-1 border-t border-brand-200/40 dark:border-brand-800/30">
          {/* Mobile Campus Selector */}
          {canViewBranch && (
            <div className="relative flex-1 min-w-0" ref={mobileBranchRef}>
              <button
                type="button"
                onClick={() => setShowBranchMenu(!showBranchMenu)}
                className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-2xl btn-glass-pill text-xs h-9 cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-5 h-5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Building2 className="w-3.5 h-3.5 stroke-[2.2]" />
                  </div>
                  <span className="truncate font-bold text-slate-900 dark:text-white text-[11px]">
                    {authorizedBranches.length > 0
                      ? (authorizedBranches.includes(selectedBranch) ? selectedBranch : authorizedBranches[0])
                      : (canCreateBranch ? "Add Campus" : "Campus")}
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[2.2]" />
              </button>

              {showBranchMenu && (
                <div className="absolute left-0 top-full mt-1.5 w-60 max-w-[calc(100vw-1.5rem)] rounded-3xl glass-surface border border-white/60 dark:border-white/10 shadow-2xl z-50 p-2 animate-in fade-in zoom-in-95">
                  {renderBranchDropdownContent()}
                </div>
              )}
            </div>
          )}

          {/* Mobile Academic Year Selector */}
          {canViewAcademicYear && (
            <div className="relative flex-1 min-w-0" ref={mobileAyRef}>
              <button
                type="button"
                onClick={() => setShowAYMenu(!showAYMenu)}
                className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-2xl btn-glass-pill text-xs h-9 cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-5 h-5 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Calendar className="w-3.5 h-3.5 stroke-[2.2]" />
                  </div>
                  <span className="truncate font-bold text-slate-900 dark:text-white text-[11px]">
                    {ayOptions.length > 0 ? (formatAYDisplay(selectedAcademicYear) || formatAYDisplay(ayOptions[0].academicYear)) : "Select Academic Year"}
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 stroke-[2.2]" />
              </button>

              {showAYMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-56 max-w-[calc(100vw-1.5rem)] rounded-3xl glass-surface border border-white/60 dark:border-white/10 shadow-2xl z-50 p-2 animate-in fade-in zoom-in-95 space-y-1">
                  {renderAYDropdownContent()}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {branchModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl glass-surface border border-white/60 dark:border-white/10 shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">{editingBranchName ? 'Edit Branch' : 'Create Branch'}</h3>
                <p className="text-xs text-slate-500">Branch will be available immediately from the header selector.</p>
              </div>
              <button
                onClick={() => {
                  setBranchModalOpen(false);
                  setEditingBranchName(null);
                  setBranchDraftName('');
                }}
                className="w-7 h-7 rounded-full btn-glass-secondary flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Branch Name</label>
            <input
              value={branchDraftName}
              onChange={e => setBranchDraftName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveBranch()}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-brand-500 mb-4"
              placeholder="e.g. East Campus"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setBranchModalOpen(false);
                  setEditingBranchName(null);
                  setBranchDraftName('');
                }}
                className="px-4 py-2.5 rounded-2xl text-xs font-bold btn-glass-secondary active:scale-95 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={saveBranch}
                className="px-5 py-2.5 rounded-2xl text-xs font-black btn-glass-primary active:scale-95 cursor-pointer"
              >
                {editingBranchName ? 'Save Branch' : 'Create Branch'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal
        isOpen={!!deletingBranch}
        title="Delete Campus Branch"
        message={`Are you sure you want to permanently delete "${deletingBranch}"? This campus will be removed from system configurations.`}
        confirmLabel="Delete Campus"
        variant="danger"
        onConfirm={confirmDeleteBranch}
        onCancel={() => setDeletingBranch(null)}
      />

      {/* Theme Customizer Modal Dialog */}
      {showThemeCustomizer && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-md animate-in fade-in"
          onClick={() => setShowThemeCustomizer(false)}
        >
          <div
            className="glass-surface rounded-2xl sm:rounded-3xl max-w-xl w-full shadow-2xl border border-white/60 dark:border-white/10 relative my-auto overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <ThemeCustomizer onClose={() => setShowThemeCustomizer(false)} />
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};
