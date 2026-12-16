import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types';
import { loginApi, sendOtpApi, verifyOtpApi, resetPasswordWithOtpApi, changePasswordApi } from '../api/login';
import { fetchUserProfileApi, getLocalUserProfile, saveLocalUserProfile, getActiveUserKey } from '../api/profile';
import { DEFAULT_USER_AVATAR } from '../utils/mediaUtils';
import { fetchBranchesApi, fetchAcademicYearsApi } from '../api/settings';
import { setActiveBranchHeader, setActiveAcademicYearHeader, cancelPendingRequests } from '../api/client';
import { readFiltersFromUrl, clearFilterParamsFromUrl } from '../hooks/useGlobalFilters';
import { setActiveTenantIdentifier, clearActiveTenantIdentifier } from '../utils/subdomain';
import { fetchMyPermissionsApi, EffectiveDataScope, MyPermissionsResponse } from '../api/rbac';

interface AuthContextType {
  user: User | null;
  role: UserRole;
  token: string | null;
  isAuthenticated: boolean;
  selectedBranch: string;
  setSelectedBranch: (branch: string) => void;
  selectedAcademicYear: string;
  setSelectedAcademicYear: (academicYear: string) => void;
  login: (emailOrPhone: string, password?: string, role?: UserRole) => Promise<boolean>;
  logout: () => void;
  setRole: (role: UserRole) => void;
  changePassword: (oldPass: string, newPass: string, confirmPass?: string) => Promise<boolean>;
  sendOtp: (emailOrPhone: string) => Promise<boolean>;
  verifyOtp: (emailOrPhone: string, otpCode: string) => Promise<boolean>;
  resetPasswordWithOtp: (emailOrPhone: string, otpCode: string, newPassword: string) => Promise<boolean>;
  setUser: (user: User | null) => void;
  dynamicPermissions: string[];
  dataScope: EffectiveDataScope | null;
  permissionsLoaded: boolean;
  permissionsFallback: boolean;
  isSuperAdmin: boolean;
  selectedBranchId: number | null;
  hasPermission: (permissionCode: string) => boolean;
  hasAnyPermission: (permissionCodes: string[]) => boolean;
  refreshPermissions: () => Promise<boolean>;
}

const STATIC_UNSPLASH_AVATAR = 'images.unsplash.com/photo-1573496359142-b8d87734a5a2';

const isPlaceholderProfileName = (name?: string): boolean => {
  const n = (name || '').trim().toLowerCase();
  return !n || n === 'administrator' || n === 'admin' || n === 'super admin' || n === 'superadmin' || n === 'pirnavsms' || n === 'vasantha gokul' || n === 'user';
};

const getNameFromJwt = (jwt?: string | null): string => {
  if (!jwt) return '';
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return '';
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const payload = JSON.parse(atob(b64));
    const claimName =
      payload?.['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] ||
      payload?.unique_name ||
      payload?.name ||
      '';
    return typeof claimName === 'string' ? claimName.trim() : '';
  } catch {
    return '';
  }
};

const getTenantSlugFromJwt = (jwt?: string | null): string => {
  if (!jwt) return '';
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return '';
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const payload = JSON.parse(atob(b64));
    return payload?.tenant_slug || (payload?.TenantId === 'tenant-default' ? 'default' : '') || '';
  } catch {
    return '';
  }
};

export const normalizeUserRole = (roleStr: string): UserRole => {
  const clean = (roleStr || "").toLowerCase().replace(/[_\s-]+/g, " ").trim();
  if (clean === "superadmin" || clean === "super admin") return "Super Admin";
  if (clean === "admin") return "Admin";
  if (clean === "principal") return "Principal";
  if (clean === "teacher" || clean === "faculty") return "Teacher";
  if (clean === "warden" || clean === "hostel warden" || clean === "hostelwarden") return "Hostel Warden";
  if (clean === "librarian") return "Librarian";
  if (clean === "driver" || clean === "bus attendant" || clean === "bus driver" || clean === "chauffeur") return "Driver";
  if (clean === "transport manager" || clean === "transportmanager" || clean === "transport") return "Transport Manager";
  if (clean === "accountant" || clean === "finance") return "Accountant";
  if (clean === "hr") return "HR";
  if (clean === "receptionist") return "Receptionist";
  if (clean === "parent") return "Parent";
  if (clean === "student") return "Student";
  if (clean === "sports hod" || clean === "head of physical education") return "Sports HOD";
  if (clean === "sports coach" || clean === "assistant sports coach" || clean === "athletics coach") return "Sports Coach";
  if (clean.includes("canteen") || clean.includes("cafeteria") || clean.includes("mess supervisor") || clean.includes("mess manager") || clean.includes("kitchen") || clean === "chef" || clean === "cook") return "Canteen Staff";
  if (clean === "staff" || clean === "non teaching" || clean === "non-teaching") return "Staff";
  return "Staff";
};

const defaultAuthContextValue: AuthContextType = {
  user: null,
  role: 'Admin',
  token: null,
  isAuthenticated: false,
  selectedBranch: '',
  setSelectedBranch: () => {},
  selectedAcademicYear: '',
  setSelectedAcademicYear: () => {},
  login: async () => false,
  logout: () => {},
  setRole: () => {},
  changePassword: async () => false,
  sendOtp: async () => false,
  verifyOtp: async () => false,
  resetPasswordWithOtp: async () => false,
  setUser: () => {},
  dynamicPermissions: [],
  dataScope: null,
  permissionsLoaded: false,
  permissionsFallback: false,
  isSuperAdmin: false,
  selectedBranchId: null,
  hasPermission: () => false,
  hasAnyPermission: () => false,
  refreshPermissions: async () => false,
};

const AuthContext = createContext<AuthContextType>(defaultAuthContextValue);

const formatEmailToName = (email: string): string => {
  if (!email) return "User";
  const username = email.split('@')[0];
  const parts = username.split(/[._-]/);
  return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
};

export const TOKEN_EXPIRATION_MS = 24 * 60 * 60 * 1000; // 24 Hours in ms

export const isTokenValid = (): boolean => {
  const token = localStorage.getItem('auth_token');
  if (!token || token === 'null' || token === 'undefined' || token === 'offline-bypass-dev-token') return false;

  // 1. Check JWT expiration timestamp if token is a standard JWT
  let hasValidJwtExp = false;
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4 !== 0) {
        b64 += '=';
      }
      const payload = JSON.parse(atob(b64));
      if (payload && typeof payload.exp === 'number') {
        const expMs = payload.exp * 1000;
        if (Date.now() >= expMs) {
          return false;
        }
        hasValidJwtExp = true;
      }
    }
  } catch {}

  if (hasValidJwtExp) return true;

  // 2. Check 24-hour token timestamp
  const timestampStr = localStorage.getItem('auth_token_timestamp');
  if (timestampStr) {
    const timestamp = Number(timestampStr);
    if (!isNaN(timestamp)) {
      const age = Date.now() - timestamp;
      if (age >= TOKEN_EXPIRATION_MS) {
        return false;
      }
      return true;
    }
  } else {
    try {
      localStorage.setItem('auth_token_timestamp', String(Date.now()));
    } catch {}
    return true;
  }

  return true;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const hadPreviousSession = Boolean(
        localStorage.getItem('auth_user') ||
        localStorage.getItem('auth_token') ||
        localStorage.getItem('auth_token_timestamp')
      );

      if (!isTokenValid()) {
        if (hadPreviousSession) {
          localStorage.setItem('session_timeout_occurred', 'true');
          const currentMod = localStorage.getItem('active_module');
          if (currentMod && currentMod !== 'dashboard' && !localStorage.getItem('session_resume_module')) {
            localStorage.setItem('session_resume_module', currentMod);
          }
        }
        localStorage.removeItem('auth_user');
        localStorage.removeItem('user');
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_token_timestamp');
        localStorage.removeItem('roles');
        localStorage.removeItem('active_selected_class_id');
        localStorage.removeItem('active_class_tab');
        localStorage.removeItem('training_active_tab');
        localStorage.removeItem('staff_attendance_active_tab');
        return null;
      }
      const saved = localStorage.getItem('auth_user');
      const savedToken = localStorage.getItem('auth_token');
      if (saved && savedToken && savedToken !== 'offline-bypass-dev-token') {
        const parsed = JSON.parse(saved);
        if (parsed) {
          parsed.isFirstLogin = false;
          const staffMetaStr = `${parsed.designation || ''} ${parsed.department || ''}`;
          const staffMetaRole = staffMetaStr.trim() ? normalizeUserRole(staffMetaStr) : null;
          const normRole = staffMetaRole === 'Canteen Staff' ? 'Canteen Staff' : normalizeUserRole(parsed.role || '');
          if (normRole === 'Parent' || (!parsed.role && parsed.email && parsed.email.toLowerCase().includes('parent'))) {
            parsed.role = 'Parent';
          } else if (parsed.role || normRole === 'Canteen Staff') {
            parsed.role = normRole;
          }

          const userKey = getActiveUserKey(parsed.email || parsed.id);
          const localProfile = getLocalUserProfile(userKey);

          if (isPlaceholderProfileName(parsed.name)) {
            const jwtName = getNameFromJwt(savedToken);
            parsed.name = !isPlaceholderProfileName(jwtName) ? jwtName : '';
          }

          if (parsed.avatar && String(parsed.avatar).includes(STATIC_UNSPLASH_AVATAR)) {
            parsed.avatar = '';
          }

          if (localProfile) {
            const profileEmail = (localProfile.email || '').trim().toLowerCase();
            const userEmail = (parsed.email || '').trim().toLowerCase();
            const isEmailMatch = !profileEmail || !userEmail || profileEmail === userEmail;

            if (isEmailMatch) {
              if (localProfile.name && !isPlaceholderProfileName(localProfile.name)) {
                parsed.name = localProfile.name;
              }
              if (localProfile.avatar && !localProfile.avatar.includes(STATIC_UNSPLASH_AVATAR)) {
                parsed.avatar = localProfile.avatar;
              }
              if (localProfile.phone) {
                parsed.phone = localProfile.phone;
              }
              if (localProfile.branch) {
                parsed.branch = localProfile.branch;
              }
            }
          }

          if (!parsed.name) {
            parsed.name = '';
          }

          localStorage.setItem('auth_user', JSON.stringify(parsed));
          localStorage.setItem('user', JSON.stringify(parsed));
        }
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });

  const [role, setRoleState] = useState<UserRole>(() => {
    if (!user?.role && user?.email && user.email.toLowerCase().includes('parent')) return 'Parent';
    const metaRole = `${user?.designation || ''} ${user?.department || ''}`.trim();
    if (metaRole && normalizeUserRole(metaRole) === 'Canteen Staff') return 'Canteen Staff';
    return user ? normalizeUserRole(user.role) : 'Admin';
  });

  const [token, setToken] = useState<string | null>(() => {
    if (!isTokenValid()) return null;
    const t = localStorage.getItem('auth_token');
    return t || null;
  });

  const [rbacPayload, setRbacPayload] = useState<MyPermissionsResponse | null>(null);
  const [permissionsLoaded, setPermissionsLoaded] = useState<boolean>(false);
  const [permissionsFallback, setPermissionsFallback] = useState<boolean>(false);
  const [branchMap, setBranchMap] = useState<Record<string, number>>({});
  const isHandlingExpiryRef = React.useRef(false);

  const refreshPermissions = React.useCallback(async (): Promise<boolean> => {
    const activeToken = localStorage.getItem('auth_token');
    if (!activeToken || activeToken === 'null' || activeToken === 'undefined') {
      setRbacPayload(null);
      setPermissionsFallback(false);
      setPermissionsLoaded(false);
      return false;
    }
    try {
      const res = await fetchMyPermissionsApi();
      setRbacPayload(res);
      setPermissionsFallback(false);
      setPermissionsLoaded(true);
      return true;
    } catch (err) {
      console.warn('RBAC /api/rbac/my-permissions failed; failing closed:', err);
      setRbacPayload(null);
      setPermissionsFallback(false);
      setPermissionsLoaded(true);
      return false;
    }
  }, []);

  useEffect(() => {
    const handleRefresh = () => {
      if (localStorage.getItem('auth_token')) {
        refreshPermissions();
      }
    };
    window.addEventListener('rbac_permission_refresh', handleRefresh);
    return () => window.removeEventListener('rbac_permission_refresh', handleRefresh);
  }, [refreshPermissions]);

  useEffect(() => {
    if (token && user) {
      refreshPermissions();
      fetchBranchesApi()
        .then((res: any) => {
          const list = (res?.success && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
          const nextMap: Record<string, number> = {};
          for (const b of list) {
            const id = Number(b?.branchId ?? b?.id);
            if (!isNaN(id) && id > 0) {
              if (b?.branchName) nextMap[String(b.branchName).trim().toLowerCase()] = id;
              if (b?.name) nextMap[String(b.name).trim().toLowerCase()] = id;
              if (b?.branchCode) nextMap[String(b.branchCode).trim().toLowerCase()] = id;
            }
          }
          setBranchMap(nextMap);
        })
        .catch(() => {});
    } else {
      setRbacPayload(null);
      setPermissionsLoaded(false);
      setBranchMap({});
    }
  }, [token, user?.id, refreshPermissions]);

  // State strictly initialized and derived from URL query parameters only when authenticated
  const initialHasValidSession = isTokenValid();
  const initialUrlFilters = initialHasValidSession ? readFiltersFromUrl() : { branchId: '', branchName: '', academicYearId: '', academicYearName: '' };
  const [selectedBranch, setSelectedBranchState] = useState<string>(() => initialUrlFilters.branchName || initialUrlFilters.branchId || '');
  const [selectedAcademicYear, setSelectedAcademicYearState] = useState<string>(() => initialUrlFilters.academicYearName || initialUrlFilters.academicYearId || '');

  const selectedBranchId = React.useMemo<number | null>(() => {
    const raw = (selectedBranch || '').trim();
    if (!raw || raw.toLowerCase() === 'all' || raw.toLowerCase() === 'all branches') return null;
    if (/^\d+$/.test(raw)) {
      const num = Number(raw);
      return num > 0 ? num : null;
    }
    const mapped = branchMap[raw.toLowerCase()];
    return typeof mapped === 'number' && mapped > 0 ? mapped : null;
  }, [selectedBranch, branchMap]);

  const dynamicPermissions = React.useMemo(() => {
    if (!rbacPayload || !permissionsLoaded) return [];
    const rawBranch = (selectedBranch || '').trim();
    const isBranchSpecified = Boolean(rawBranch) && rawBranch.toLowerCase() !== 'all' && rawBranch.toLowerCase() !== 'all branches';

    if (isBranchSpecified) {
      if (selectedBranchId === null) {
        return [];
      }
      if (rbacPayload.branchPermissions?.[selectedBranchId]) {
        return rbacPayload.branchPermissions[selectedBranchId];
      }
      if (rbacPayload.dataScope?.allBranches || rbacPayload.dataScope?.allowedBranchIds?.includes(selectedBranchId)) {
        return rbacPayload.globalPermissions || [];
      }
      return [];
    }

    return rbacPayload.globalPermissions || [];
  }, [rbacPayload, permissionsLoaded, selectedBranch, selectedBranchId]);

  const hasPermission = React.useCallback(
    (permissionCode: string): boolean => {
      if (!permissionCode) return false;
      if (rbacPayload?.isSuperAdmin && permissionCode.startsWith('superadmin.')) return true;
      if (!permissionsLoaded) return false;
      return dynamicPermissions.includes(permissionCode);
    },
    [dynamicPermissions, permissionsLoaded, rbacPayload?.isSuperAdmin]
  );

  const hasAnyPermission = React.useCallback(
    (permissionCodes: string[]): boolean => permissionCodes.some((c) => hasPermission(c)),
    [hasPermission]
  );

  // Synchronize state when browser URL changes (e.g. popstate or pushState)
  useEffect(() => {
    const syncFromUrl = () => {
      const urlFilters = readFiltersFromUrl();
      const b = urlFilters.branchName || urlFilters.branchId;
      const ay = urlFilters.academicYearName || urlFilters.academicYearId;
      setSelectedBranchState(b || '');
      if (ay) setSelectedAcademicYearState(ay);
    };

    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('global_filters_changed', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('global_filters_changed', syncFromUrl);
    };
  }, []);

  useEffect(() => {
    if (!token || !user) {
      clearFilterParamsFromUrl();
      setSelectedBranchState('');
      setSelectedAcademicYearState('');
      setActiveBranchHeader('');
      setActiveAcademicYearHeader('');
      return;
    }

    const handleSync = async () => {
      const urlFilters = readFiltersFromUrl();
      let currentBranch = urlFilters.branchName || urlFilters.branchId;
      let currentAY = urlFilters.academicYearName || urlFilters.academicYearId;

      // If either filter is missing from URL, query default context from backend API
      if (!currentBranch || !currentAY) {
        try {
          const defRes = await fetch('/api/user/default-context');
          if (defRes.ok) {
            const defJson = await defRes.json();
            const defData = defJson?.data || defJson;
            if (defData) {
              if (!currentBranch) currentBranch = defData.defaultBranchName || defData.defaultBranchId;
              if (!currentAY) currentAY = defData.activeAcademicYearName || defData.activeAcademicYearId;
            }
          }
        } catch {}
      }

      // Fallback to branches API if still missing
      if (!currentBranch) {
        try {
          const res: any = await fetchBranchesApi();
          const branchList = (res?.success && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
          const validBranchNames = branchList
            .filter((b: any) => b && b.status !== 'Inactive')
            .map((b: any) => typeof b === 'string' ? b : (b.name || b.branchName))
            .filter(Boolean);

          if (validBranchNames.length > 0) {
            currentBranch = validBranchNames[0];
          }
        } catch {}
      }

      // Fallback to academic-years API if still missing
      if (!currentAY) {
        try {
          const ayRes: any = await fetchAcademicYearsApi();
          const ayList = (ayRes?.success && Array.isArray(ayRes.data)) ? ayRes.data : (Array.isArray(ayRes) ? ayRes : []);
          if (ayList.length > 0) {
            const active = ayList.find((a: any) => a.isCurrentAcademicYear || a.isCurrent || a.status === 'Active') || ayList[0];
            const val = active?.academicYear || active?.academicYearName || active?.year;
            if (val) currentAY = val;
          }
        } catch {}
      }

      // Update state, headers, and URL query params (without localStorage)
      if (currentBranch) {
        setSelectedBranchState(currentBranch);
        setActiveBranchHeader(currentBranch);
      }
      if (currentAY) {
        setSelectedAcademicYearState(currentAY);
        setActiveAcademicYearHeader(currentAY);
      }

      if (typeof window !== 'undefined' && (currentBranch || currentAY)) {
        const url = new URL(window.location.href);
        if (currentBranch) url.searchParams.set('branch', currentBranch);
        if (currentAY) url.searchParams.set('academicYear', currentAY);
        window.history.replaceState({}, '', url.toString());
      }
    };

    handleSync();
    window.addEventListener('branches_updated', handleSync);
    window.addEventListener('academic_years_updated', handleSync);

    return () => {
      window.removeEventListener('branches_updated', handleSync);
      window.removeEventListener('academic_years_updated', handleSync);
    };
  }, [token, user?.id, user?.email]);

  const handleSetBranch = (branch: string) => {
    setSelectedBranchState(branch);
    setActiveBranchHeader(branch);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (branch) {
        url.searchParams.set('branch', branch);
        if (/^\d+$/.test(branch.trim())) {
          url.searchParams.set('branchId', branch.trim());
        } else {
          url.searchParams.delete('branchId');
        }
      } else {
        url.searchParams.delete('branch');
        url.searchParams.delete('branchId');
      }
      window.history.pushState({}, '', url.toString());
    }

    window.dispatchEvent(new CustomEvent('global_context_branch_changed', { detail: { branch } }));
    window.dispatchEvent(new CustomEvent('global_filters_changed', { detail: { branch } }));
  };

  const handleSetAcademicYear = (academicYear: string) => {
    setSelectedAcademicYearState(academicYear);
    setActiveAcademicYearHeader(academicYear);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (academicYear) {
        url.searchParams.set('academicYear', academicYear);
        if (/^\d+$/.test(academicYear.trim())) {
          url.searchParams.set('academicYearId', academicYear.trim());
        } else {
          url.searchParams.delete('academicYearId');
        }
      } else {
        url.searchParams.delete('academicYear');
        url.searchParams.delete('academicYearId');
      }
      window.history.pushState({}, '', url.toString());
    }

    window.dispatchEvent(new CustomEvent('global_context_academic_year_changed', { detail: { academicYear } }));
    window.dispatchEvent(new CustomEvent('global_filters_changed', { detail: { academicYear } }));
  };

  useEffect(() => {
    setActiveBranchHeader(selectedBranch);
  }, [selectedBranch]);

  useEffect(() => {
    setActiveAcademicYearHeader(selectedAcademicYear);
  }, [selectedAcademicYear]);

  const setRole = (newRole: UserRole) => {
    const normalized = normalizeUserRole(newRole);
    setRoleState(normalized);
    if (user) {
      const updated = { ...user, role: normalized };
      setUser(updated);
      localStorage.setItem('auth_user', JSON.stringify(updated));
    }
  };

  useEffect(() => {
    if (token && user?.email) {
      const userKey = getActiveUserKey(user.email);
      fetchUserProfileApi(userKey)
        .then((res) => {
          const data = res?.data;
          if (data && (data.avatar || data.name)) {
            if (data.email && user.email && data.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) return;
            if (user.role !== 'Admin' && data.name === 'Pirnavsms') return;

            setUser((prev) => {
              if (!prev) return prev;
              const hasUploadedAvatar = prev.avatar && prev.avatar.startsWith('data:image/');
              const cleanPrevAvatar = prev.avatar && !prev.avatar.includes(STATIC_UNSPLASH_AVATAR) ? prev.avatar : '';
              const cleanDataAvatar = data.avatar && !data.avatar.includes(STATIC_UNSPLASH_AVATAR) ? data.avatar : '';
              const nextAvatar = hasUploadedAvatar ? prev.avatar : (cleanDataAvatar || cleanPrevAvatar);
              const cleanPrevName = isPlaceholderProfileName(prev.name) ? '' : prev.name;
              const cleanDataName = isPlaceholderProfileName(data.name) ? '' : data.name;
              const nextName = cleanDataName || cleanPrevName;
              const next = {
                ...prev,
                name: nextName,
                phone: data.phone || prev.phone,
                avatar: nextAvatar,
                branch: data.branch || prev.branch,
              };
              localStorage.setItem('auth_user', JSON.stringify(next));
              localStorage.setItem('user', JSON.stringify(next));
              return next;
            });
          }
        })
        .catch(() => {});
    }
  }, [token, user?.email, user?.role]);

  const logout = () => {
    cancelPendingRequests();
    try {
      window.dispatchEvent(new CustomEvent('auth_logout'));
      window.dispatchEvent(new CustomEvent('auth_user_changed', { detail: null }));
    } catch {}
    setSelectedBranchState('');
    setSelectedAcademicYearState('');
    setActiveBranchHeader('');
    setActiveAcademicYearHeader('');
    clearFilterParamsFromUrl();
    try {
      const isTimeout = localStorage.getItem('session_timeout_occurred') === 'true';
      if (!isTimeout) {
        localStorage.removeItem('session_resume_module');
        localStorage.removeItem('settings_active_tab');
        try { sessionStorage.removeItem('settings_active_tab'); } catch {}
        localStorage.setItem('active_module', 'dashboard');
      } else {
        const currentMod = localStorage.getItem('active_module');
        if (currentMod && currentMod !== 'dashboard') {
          localStorage.setItem('session_resume_module', currentMod);
        }
      }
    } catch {}
    setUser(null);
    setToken(null);
    clearActiveTenantIdentifier();
    localStorage.removeItem('auth_user');
    localStorage.removeItem('user');
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_token_timestamp');
    localStorage.removeItem('roles');
    localStorage.removeItem('active_selected_class_id');
    localStorage.removeItem('active_class_tab');
    localStorage.removeItem('training_active_tab');
    localStorage.removeItem('staff_attendance_active_tab');
    localStorage.removeItem('settings_active_tab');
    try { sessionStorage.removeItem('settings_active_tab'); } catch {}
  };

  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
    };

    window.addEventListener('auth_unauthorized', handleUnauthorized);
    window.addEventListener('session_expired', handleUnauthorized);

    return () => {
      window.removeEventListener('auth_unauthorized', handleUnauthorized);
      window.removeEventListener('session_expired', handleUnauthorized);
    };
  }, []);

  useEffect(() => {
    const checkSessionValidity = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (token && !isTokenValid()) {
        console.warn('Session expired: token duration reached.');
        try {
          localStorage.setItem('session_timeout_occurred', 'true');
        } catch {}
        logout();
        window.dispatchEvent(new CustomEvent('session_expired'));
      }
    };

    // Check periodically every 30 seconds and on tab focus/visibility change
    const interval = setInterval(checkSessionValidity, 15000);
    window.addEventListener('focus', checkSessionValidity);
    window.addEventListener('visibilitychange', checkSessionValidity);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkSessionValidity);
      window.removeEventListener('visibilitychange', checkSessionValidity);
    };
  }, [token]);

  const login = async (emailOrPhone: string, password?: string, chosenRole?: UserRole): Promise<boolean> => {
    try {
      const response = await loginApi(emailOrPhone, password, chosenRole);
      const realToken = response?.token;
      if (!realToken) {
        throw new Error('No authentication token received.');
      }

      const roles: string[] = response?.roles || [];
      const normalizedRoles = roles.map(r => normalizeUserRole(r));

      // If user attempted login via specific portal (e.g. Administrator Portal)
      if (chosenRole) {
        const targetRole = normalizeUserRole(chosenRole);
        if (targetRole === 'Super Admin') {
          if (!normalizedRoles.includes('Super Admin')) {
            throw new Error('This account does not have Super Administrator privileges. Please sign in via the appropriate portal.');
          }
        } else if (targetRole === 'Admin') {
          if (!normalizedRoles.includes('Admin') && !normalizedRoles.includes('Super Admin')) {
            throw new Error('This account does not have Administrator privileges. Please sign in via the appropriate portal.');
          }
        } else if (targetRole === 'Hostel Warden') {
          if (!normalizedRoles.includes('Hostel Warden') && !normalizedRoles.includes('Admin')) {
            throw new Error('This account does not have Hostel Warden privileges. Please sign in via the appropriate portal.');
          }
        }
      }

      let mappedRole: UserRole = 'Student';
      if (chosenRole && normalizeUserRole(chosenRole) === 'Parent') {
        mappedRole = 'Parent';
      } else if (chosenRole && normalizedRoles.includes(normalizeUserRole(chosenRole))) {
        mappedRole = normalizeUserRole(chosenRole);
      } else if (roles.length > 0) {
        const priorityOrder: UserRole[] = [
          'Super Admin',
          'Admin',
          'Principal',
          'Sports HOD',
          'Sports Coach',
          'Canteen Staff',
          'Hostel Warden',
          'Transport Manager',
          'Driver',
          'Librarian',
          'Accountant',
          'HR',
          'Receptionist',
          'Teacher',
          'Staff',
          'Parent',
          'Student',
        ];
        const matched = priorityOrder.find(pRole => normalizedRoles.includes(pRole));
        if (matched) {
          mappedRole = matched;
        }
      } else if ((emailOrPhone && emailOrPhone.toLowerCase().includes('parent')) || (response?.email && response.email.toLowerCase().includes('parent'))) {
        mappedRole = 'Parent';
      }

      const loginEmail = (response?.email || (emailOrPhone.includes('@') ? emailOrPhone : '')).trim();
      const userKey = getActiveUserKey(loginEmail || response?.userId || emailOrPhone);
      const savedProfile = getLocalUserProfile(userKey);

      let userName = (response?.fullName || response?.name || '').trim();
      if (isPlaceholderProfileName(userName)) {
        const jwtName = getNameFromJwt(realToken);
        userName = !isPlaceholderProfileName(jwtName) ? jwtName : '';
      }
      if (!userName && savedProfile?.name && !isPlaceholderProfileName(savedProfile.name)) {
        userName = savedProfile.name.trim();
      }

      const userIdStr = response?.userId ? String(response.userId) : (response?.id ? String(response.id) : `USR-${Math.floor(Math.random() * 1000)}`);
      const rawAvatar = response?.avatar || savedProfile?.avatar || '';
      const userAvatar = rawAvatar.includes(STATIC_UNSPLASH_AVATAR) ? '' : rawAvatar;

      const userPhone = response?.mobileNumber || response?.phone || (!emailOrPhone.includes('@') ? emailOrPhone : '') || savedProfile?.phone || '';

      const empIdStr = response?.employeeId || response?.empId || undefined;
      const staffIdVal = response?.staffId ? Number(response.staffId) : undefined;
      const staffDesignation = response?.designation || undefined;
      const staffDepartment = response?.department || undefined;
      const staffCategory = response?.employeeCategory || undefined;
      if (staffDesignation || staffDepartment) {
        const staffMetaRole = normalizeUserRole(`${staffDesignation || ''} ${staffDepartment || ''}`);
        if (staffMetaRole === 'Canteen Staff') {
          mappedRole = 'Canteen Staff';
        }
      }
      const studentIdVal = response?.studentId ? Number(response.studentId) : undefined;
      const studentAdmNo = response?.admissionNo || (response as any)?.admissionNumber || undefined;
      const studentRollNo = response?.rollNo || response?.employeeId || (response as any)?.rollNumber || undefined;
      const studentClassName = response?.className || (response as any)?.class || undefined;
      const studentSection = response?.section || (response as any)?.sectionName || undefined;
      const userBranch = response?.branch || savedProfile?.branch || selectedBranch || '';

      const loggedUser: User = {
        id: (mappedRole === 'Student' && studentIdVal) ? String(studentIdVal) : userIdStr,
        empId: empIdStr,
        staffId: staffIdVal,
        studentId: studentIdVal,
        admissionNo: studentAdmNo,
        rollNo: studentRollNo,
        className: studentClassName,
        section: studentSection,
        name: userName,
        email: loginEmail || (emailOrPhone.includes('@') ? emailOrPhone : ''),
        phone: userPhone,
        branch: userBranch || response?.branch || savedProfile?.branch || (selectedBranch && selectedBranch !== 'All' && selectedBranch !== 'All Branches' ? selectedBranch : '') || '',
        role: mappedRole,
        designation: staffDesignation,
        department: staffDepartment,
        employeeCategory: staffCategory,
        avatar: userAvatar,
        lastLogin: new Date().toLocaleString(),
        status: 'Active',
        isFirstLogin: false
      };

      if (userBranch) {
        setSelectedBranchState(userBranch);
        setActiveBranchHeader(userBranch);
      }

      cancelPendingRequests();

      const jwtTenant = getTenantSlugFromJwt(realToken);
      if (jwtTenant) {
        setActiveTenantIdentifier(jwtTenant);
      } else {
        clearActiveTenantIdentifier();
      }
      localStorage.setItem('auth_user', JSON.stringify(loggedUser));
      localStorage.setItem('auth_token', realToken);
      localStorage.setItem('auth_token_timestamp', Date.now().toString());
      localStorage.removeItem('roles');
      await refreshPermissions();
      if (!localStorage.getItem('auth_token')) {
        localStorage.removeItem('auth_user');
        localStorage.removeItem('auth_token_timestamp');
        throw new Error('Your session could not be verified after login. Please sign in again.');
      }
      setUser(loggedUser);
      setRoleState(mappedRole);
      setToken(realToken);
      const isTimeout = localStorage.getItem('session_timeout_occurred') === 'true';
      const resumeMod = isTimeout ? localStorage.getItem('session_resume_module') : null;
      if (resumeMod && resumeMod !== 'dashboard') {
        localStorage.setItem('active_module', resumeMod);
      } else {
        localStorage.setItem('active_module', 'dashboard');
        localStorage.removeItem('settings_active_tab');
        try { sessionStorage.removeItem('settings_active_tab'); } catch {}
      }
      localStorage.removeItem('session_resume_module');
      localStorage.removeItem('session_timeout_occurred');

      try {
        window.dispatchEvent(new CustomEvent('auth_login', { detail: loggedUser }));
        window.dispatchEvent(new CustomEvent('auth_user_changed', { detail: loggedUser }));
      } catch {}

      return true;
    } catch (err: any) {
      console.error('Login failed:', err);
      throw err;
    }
  };

  const changePassword = async (oldPass: string, newPass: string, confirmPass?: string): Promise<boolean> => {
    const candidateIdentifier = user?.email || user?.phone || user?.name || '';
    await changePasswordApi({
      oldPassword: oldPass,
      newPassword: newPass,
      confirmPassword: confirmPass || newPass,
      emailOrPhone: candidateIdentifier,
    });

    try {
      if (localStorage.getItem('remember_me') === 'true') {
        const savedId = (localStorage.getItem('remember_me_identifier') || '').trim().toLowerCase();
        const currentEmail = (user?.email || '').trim().toLowerCase();
        const currentPhone = (user?.phone || '').trim().toLowerCase();
        const currentUsername = ((user as any)?.username || '').trim().toLowerCase();
        const currentName = (user?.name || '').trim().toLowerCase();

        // If remember_me is active and matches current user (or no identifier stored yet), sync new password
        if (!savedId || savedId === currentEmail || savedId === currentPhone || savedId === currentUsername || savedId === currentName) {
          localStorage.setItem('remember_me_password', newPass);
          if (user?.email) {
            localStorage.setItem('remember_me_identifier', user.email);
          }
        }
      } else {
        localStorage.removeItem('remember_me_password');
      }
    } catch {}

    return true;
  };

  const sendOtp = async (emailOrPhone: string): Promise<boolean> => {
    await sendOtpApi(emailOrPhone);
    return true;
  };

  const verifyOtp = async (emailOrPhone: string, otpCode: string): Promise<boolean> => {
    await verifyOtpApi(emailOrPhone, otpCode);
    return true;
  };

  const resetPasswordWithOtp = async (emailOrPhone: string, otpCode: string, newPassword: string): Promise<boolean> => {
    await resetPasswordWithOtpApi(emailOrPhone, otpCode, newPassword);

    try {
      if (localStorage.getItem('remember_me') === 'true') {
        const savedId = (localStorage.getItem('remember_me_identifier') || '').trim().toLowerCase();
        const targetId = (emailOrPhone || '').trim().toLowerCase();
        if (!savedId || savedId === targetId) {
          localStorage.setItem('remember_me_identifier', emailOrPhone.trim());
          localStorage.setItem('remember_me_password', newPassword);
        }
      } else {
        localStorage.removeItem('remember_me_password');
      }
    } catch {}

    return true;
  };

  const handleSetUser = (newUser: User | null) => {
    setUser(newUser);
    if (newUser) {
      try {
        const safeUser = newUser.avatar && newUser.avatar.startsWith('data:')
          ? { ...newUser, avatar: '' }
          : newUser;
        localStorage.setItem('auth_user', JSON.stringify(safeUser));
        localStorage.setItem('user', JSON.stringify(safeUser));
      } catch (e) {
        console.warn('Could not cache user in localStorage', e);
      }
    } else {
      try {
        localStorage.removeItem('auth_user');
        localStorage.removeItem('user');
      } catch (e) {}
    }
    try {
      window.dispatchEvent(new CustomEvent('auth_user_changed', { detail: newUser }));
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, role, token, isAuthenticated: !!user && !!token && token !== 'offline-bypass-dev-token', selectedBranch, setSelectedBranch: handleSetBranch, selectedAcademicYear, setSelectedAcademicYear: handleSetAcademicYear, login, logout, setRole, changePassword, sendOtp, verifyOtp, resetPasswordWithOtp, setUser: handleSetUser, dynamicPermissions, dataScope: rbacPayload?.dataScope ?? null, permissionsLoaded, permissionsFallback, isSuperAdmin: Boolean(rbacPayload?.isSuperAdmin), selectedBranchId, hasPermission, hasAnyPermission, refreshPermissions }}>{children}</AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  return context || defaultAuthContextValue;
};
