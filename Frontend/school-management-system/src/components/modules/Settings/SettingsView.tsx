import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Settings as SettingsIcon,
  Save,
  Database,
  Activity,
  RefreshCw,
  Building2,
  Plus,
  Edit,
  Trash2,
  CheckCircle,
  XCircle,
  Search,
  MapPin,
  Phone,
  Mail,
  X,
  Calendar,
  CheckCircle2,
  Award,
  FileCheck,
  Layers,
  ShieldCheck,
  FileText,
  Check,
  Layout,
  User as UserIcon,
  Camera,
  Key,
  Lock,
  Eye,
  EyeOff,
  Upload,
  Sparkles,
  UserCheck,
  Clock,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  Download,
  UploadCloud,
  AlertTriangle,
  History,
  ArrowUpRight,
  CreditCard,
} from "lucide-react";
import { useData, formatAcademicYear, matchesAcademicYear } from "../../../context/DataContext";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useTenant } from "../../../context/TenantContext";
import { applySchoolBranding } from "../../../utils/brandingUtils";
import { ConfirmModal } from "../../common/ConfirmModal";
import { LoadingSpinner } from "../../common/LoadingSpinner";
import { Pagination } from "../../common/Pagination";
import { ValidatedSearchInput } from "../../common/ValidatedSearchInput";
import {
  AcademicYearMaster,
  CertificateTemplateConfig,
  Role,
  SchoolProfile,
  User,
} from "../../../types";
import { PrintableCertificateContainer } from "../Certificates/PrintableCertificateContainer";
import { formatDateDDMMYYYY } from "../../../utils/dateValidation";
import { resolveMediaUrl, DEFAULT_USER_AVATAR, createOptimizedAvatarDataUrl } from "../../../utils/mediaUtils";
import { validateFullName, validateEmail, validateWebsiteUrl, validate10DigitPhone, validatePhoneNumber, sanitizePhoneInput, sanitizeEmailInput, validateCampusName, validateCampusCode, validateCampusAddress, validateAcademicSessionName, formatTitleCase, validateSearchQuery } from "../../../utils/validation";
import { SchoolLogoUploader } from "./SchoolLogoUploader";
import { CertificateSettingsTab } from "./CertificateSettingsTab";
import { IdCardSettingsTab } from "./IdCardSettingsTab";
import {
  updateSchoolSettingsApi,
  updateCampusesApi,
  updateCertificateTemplatesApi,
  fetchBranchesApi,
  createBranchApi,
  updateBranchApi,
  deleteBranchApi,
  fetchAcademicYearsApi,
  fetchIdSequenceSettingsApi,
  updateIdSequenceSettingsApi,
  fetchUserProfileApi,
  updateUserProfileApi,
  uploadUserProfileImageApi,
  saveLocalUserProfile,
  fetchAuditLogsApi,
} from "../../../api/settings";
import {
  fetchBackupStatusApi,
  createServerSnapshotApi,
  fetchSnapshotsApi,
  downloadBackupExportApi,
  downloadSnapshotFileApi,
  restoreSnapshotApi,
  restoreUploadedBackupApi,
  BackupStatus,
  BackupSnapshotItem,
  RestoreResult,
} from "../../../api/backup";
import {
  CustomIdSequence,
  IdSequenceSettings,
  getIdSequenceSettings,
  saveIdSequenceSettings,
  buildPreviewId,
} from "../../../utils/idGenerator";

export interface CampusItem {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  status: "Active" | "Inactive" | "Closed";
}

const defaultCampuses: CampusItem[] = [];

const defaultCertificateTemplates: CertificateTemplateConfig[] = [];

const TIME_DROPDOWN_OPTIONS = [
  "06:00 AM", "06:15 AM", "06:30 AM", "06:45 AM",
  "07:00 AM", "07:15 AM", "07:30 AM", "07:45 AM",
  "08:00 AM", "08:15 AM", "08:30 AM", "08:45 AM",
  "09:00 AM", "09:15 AM", "09:30 AM", "09:45 AM",
  "10:00 AM", "10:15 AM", "10:30 AM", "10:45 AM",
  "11:00 AM", "11:15 AM", "11:30 AM", "11:45 AM",
  "12:00 PM", "12:15 PM", "12:30 PM", "12:45 PM",
  "01:00 PM", "01:15 PM", "01:30 PM", "01:45 PM",
  "02:00 PM", "02:15 PM", "02:30 PM", "02:45 PM",
  "03:00 PM", "03:15 PM", "03:30 PM", "03:45 PM",
  "04:00 PM", "04:15 PM", "04:30 PM", "04:45 PM",
  "05:00 PM", "05:15 PM", "05:30 PM", "05:45 PM",
  "06:00 PM", "06:15 PM", "06:30 PM", "06:45 PM",
  "07:00 PM", "07:15 PM", "07:30 PM", "07:45 PM",
  "08:00 PM", "08:15 PM", "08:30 PM", "08:45 PM",
  "09:00 PM", "09:15 PM", "09:30 PM", "09:45 PM",
  "10:00 PM"
];

const time12To24 = (timeStr: string): string => {
  if (!timeStr) return '';
  if (!timeStr.includes('AM') && !timeStr.includes('PM')) return timeStr;
  const parts = timeStr.trim().split(' ');
  const [hStr, mStr] = parts[0].split(':');
  let hours = parseInt(hStr, 10);
  const minutes = parseInt(mStr || '0', 10);
  if (parts.length > 1) {
    const ampm = parts[1].toUpperCase();
    if (ampm === 'PM' && hours < 12) hours += 12;
    if (ampm === 'AM' && hours === 12) hours = 0;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

const time24To12 = (time24: string): string => {
  if (!time24) return '';
  if (time24.includes('AM') || time24.includes('PM')) return time24;
  const [hStr, mStr] = time24.split(':');
  let hours = parseInt(hStr, 10);
  const minutes = parseInt(mStr || '0', 10);
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  return `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${ampm}`;
};

const formatToIndianDateTime = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return "-";
  try {
    let d: Date;
    if (dateInput instanceof Date) {
      d = dateInput;
    } else if (typeof dateInput === "number") {
      d = new Date(dateInput);
    } else {
      const cleanStr = String(dateInput).trim();
      if (!cleanStr) return "-";
      const normalized = cleanStr.includes("T") ? cleanStr : cleanStr.replace(" ", "T");
      d = new Date(normalized);
      if (isNaN(d.getTime())) {
        const parts = cleanStr.split(/[\sT]+/);
        const datePart = parts[0];
        const timePart = parts[1] || "";
        const [y, m, day] = datePart.split("-");
        if (y && m && day) {
          const [hh = "00", mm = "00", ss = "00"] = timePart.split(":");
          let hourNum = parseInt(hh, 10) || 0;
          const ampm = hourNum >= 12 ? "PM" : "AM";
          hourNum = hourNum % 12 || 12;
          const hourStr = String(hourNum).padStart(2, "0");
          return `${day.padStart(2, "0")}/${m.padStart(2, "0")}/${y}, ${hourStr}:${mm.padStart(2, "0")}:${ss.slice(0, 2).padStart(2, "0")} ${ampm}`;
        }
        return cleanStr;
      }
    }

    if (isNaN(d.getTime())) return String(dateInput);

    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();

    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, "0");
    const seconds = String(d.getSeconds()).padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;
    const hourStr = String(hours).padStart(2, "0");

    return `${day}/${month}/${year}, ${hourStr}:${minutes}:${seconds} ${ampm}`;
  } catch {
    return String(dateInput);
  }
};

export const SettingsView: React.FC = () => {
  const {
    schoolProfile,
    updateSchoolProfile,
    auditLogs,
    fetchAuditLogs,
    academicYears,
    addAcademicYear,
    updateAcademicYear,
    deleteAcademicYear,
    setCurrentAcademicYear,
    certificateTemplates: contextTemplates,
    updateCertificateTemplate: contextUpdateTemplate,
    branches = [],
    fetchBranches,
  } = useData();
  const { user, setUser, role, changePassword } = useAuth();
  const { addToast } = useToast();
  const { refreshTenant } = useTenant();

  const isAdminOrSuperAdmin = role === "Admin" || role === "Super Admin";

  const [isEditingSchoolProfile, setIsEditingSchoolProfile] = useState(false);
  const [isSavingSchoolProfile, setIsSavingSchoolProfile] = useState(false);
  const [profileForm, setProfileForm] = useState(schoolProfile);
  useEffect(() => {
    if (!isEditingSchoolProfile) {
      setProfileForm(schoolProfile);
    }
  }, [schoolProfile, isEditingSchoolProfile]);
  const [activeTab, setActiveTabState] = useState<
    | "my-profile"
    | "profile"
    | "campus"
    | "academic-year"
    | "certificates"
    | "id-cards"
    | "automated-ids"
    | "backup"
    | "audit"
  >(() => {
    try {
      const saved = sessionStorage.getItem("settings_active_tab") || localStorage.getItem("settings_active_tab");
      const validTabs = [
        "my-profile",
        "profile",
        "campus",
        "academic-year",
        "certificates",
        "id-cards",
        "automated-ids",
        "backup",
        "audit"
      ];
      if (saved && validTabs.includes(saved)) {
        return saved as any;
      }
    } catch { }
    return "my-profile";
  });

  const setActiveTab = (tab: any) => {
    setActiveTabState(tab);
    try {
      localStorage.setItem("settings_active_tab", tab);
      sessionStorage.setItem("settings_active_tab", tab);
    } catch { }
  };

  useEffect(() => {
    const handleTabChange = (e: any) => {
      const targetTab = e?.detail?.tab;
      if (targetTab) {
        setActiveTab(targetTab as any);
      }
    };
    window.addEventListener("settings_tab_change", handleTabChange);
    return () => {
      window.removeEventListener("settings_tab_change", handleTabChange);
    };
  }, []);

  // Tab bar scrolling & drag handling
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDraggingTabs, setIsDraggingTabs] = useState(false);
  const dragStartXRef = useRef(0);
  const dragStartScrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);

  const checkTabsScroll = () => {
    const el = tabsContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  };

  useEffect(() => {
    checkTabsScroll();
    const el = tabsContainerRef.current;
    if (!el) return;
    el.addEventListener("scroll", checkTabsScroll, { passive: true });
    window.addEventListener("resize", checkTabsScroll);
    return () => {
      el.removeEventListener("scroll", checkTabsScroll);
      window.removeEventListener("resize", checkTabsScroll);
    };
  }, []);

  // Audit Logs State & Actions
  const [auditLogsList, setAuditLogsList] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditSearchTerm, setAuditSearchTerm] = useState("");
  const [auditSearchError, setAuditSearchError] = useState<string | undefined>(undefined);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(50);

  const loadAuditLogs = async () => {
    setAuditLoading(true);
    try {
      if (fetchAuditLogs) {
        await fetchAuditLogs();
      }
      const res: any = await fetchAuditLogsApi(500);
      const list = res?.data || (Array.isArray(res) ? res : []);
      if (Array.isArray(list) && list.length > 0) {
        setAuditLogsList(list);
      } else if (auditLogs && auditLogs.length > 0) {
        setAuditLogsList(auditLogs);
      }
    } catch (err) {
      console.warn("Error fetching audit logs:", err);
      if (auditLogs && auditLogs.length > 0) {
        setAuditLogsList(auditLogs);
      }
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "audit") {
      loadAuditLogs();
    }
  }, [activeTab]);

  useEffect(() => {
    if (auditLogs && auditLogs.length > 0 && auditLogsList.length === 0) {
      setAuditLogsList(auditLogs);
    }
  }, [auditLogs]);

  useEffect(() => {
    setAuditPage(1);
  }, [auditSearchTerm]);

  const displayedAuditLogs = useMemo(() => {
    const source = auditLogsList.length > 0 ? auditLogsList : (auditLogs || []);
    if (!auditSearchTerm.trim()) return source;
    const validation = validateSearchQuery(auditSearchTerm, 50);
    if (!validation.isValid) return [];
    const term = auditSearchTerm.toLowerCase();
    return source.filter((l: any) =>
      (l.action || "").toLowerCase().includes(term) ||
      (l.details || "").toLowerCase().includes(term) ||
      (l.userName || "").toLowerCase().includes(term) ||
      (l.userRole || "").toLowerCase().includes(term) ||
      (l.ipAddress || "").toLowerCase().includes(term)
    );
  }, [auditLogsList, auditLogs, auditSearchTerm]);

  const paginatedAuditLogs = useMemo(() => {
    const start = (auditPage - 1) * auditPageSize;
    return displayedAuditLogs.slice(start, start + auditPageSize);
  }, [displayedAuditLogs, auditPage, auditPageSize]);

  // Backup & Restore State & Actions
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState(false);
  const [snapshots, setSnapshots] = useState<BackupSnapshotItem[]>([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const [selectedRestoreFile, setSelectedRestoreFile] = useState<File | null>(null);
  const [restoreTargetSnapshot, setRestoreTargetSnapshot] = useState<string | null>(null);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [lastRestoreResult, setLastRestoreResult] = useState<RestoreResult | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  const loadBackupData = async () => {
    setBackupLoading(true);
    setSnapshotsLoading(true);
    try {
      const [statusRes, snapshotsRes] = await Promise.allSettled([
        fetchBackupStatusApi(),
        fetchSnapshotsApi(),
      ]);
      if (statusRes.status === "fulfilled" && statusRes.value?.data) {
        setBackupStatus(statusRes.value.data);
      }
      if (snapshotsRes.status === "fulfilled" && snapshotsRes.value?.data) {
        setSnapshots(snapshotsRes.value.data);
      }
    } catch (err) {
      console.warn("Error loading backup status or snapshots:", err);
    } finally {
      setBackupLoading(false);
      setSnapshotsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "backup") {
      loadBackupData();
    }
  }, [activeTab]);

  const handleDirectExport = async () => {
    setIsExporting(true);
    try {
      const result = await downloadBackupExportApi();
      addToast(
        "success",
        "Database Backup Downloaded",
        `Snapshot saved as ${result.filename} (${(result.size / 1024).toFixed(1)} KB)`
      );
      loadBackupData();
    } catch (err: any) {
      addToast("error", "Export Failed", err?.message || "Failed to generate backup export");
    } finally {
      setIsExporting(false);
    }
  };

  const handleCreateServerSnapshot = async () => {
    setIsCreatingSnapshot(true);
    try {
      const res = await createServerSnapshotApi();
      addToast("success", "Snapshot Created", res?.message || "Server backup snapshot created successfully.");
      loadBackupData();
    } catch (err: any) {
      addToast("error", "Snapshot Failed", err?.message || "Failed to create server snapshot");
    } finally {
      setIsCreatingSnapshot(false);
    }
  };

  const handleDownloadSnapshot = async (fileName: string) => {
    try {
      await downloadSnapshotFileApi(fileName);
      addToast("info", "Download Started", `Downloading ${fileName}`);
    } catch (err: any) {
      addToast("error", "Download Error", err?.message || "Failed to download snapshot");
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) {
      addToast("error", "Invalid File Type", "Please upload a valid JSON (.json) backup file.");
      return;
    }
    setSelectedRestoreFile(file);
    setRestoreTargetSnapshot(null);
  };

  const handleInitiateFileRestore = () => {
    if (!selectedRestoreFile) return;
    setIsRestoreModalOpen(true);
  };

  const handleInitiateSnapshotRestore = (fileName: string) => {
    setRestoreTargetSnapshot(fileName);
    setSelectedRestoreFile(null);
    setIsRestoreModalOpen(true);
  };

  const handleExecuteRestore = async () => {
    setIsRestoring(true);
    try {
      let res: { success: boolean; message: string; data: RestoreResult };
      if (selectedRestoreFile) {
        res = await restoreUploadedBackupApi(selectedRestoreFile);
      } else if (restoreTargetSnapshot) {
        res = await restoreSnapshotApi(restoreTargetSnapshot);
      } else {
        throw new Error("No restore source selected.");
      }

      setLastRestoreResult(res.data);
      setIsRestoreModalOpen(false);
      setSelectedRestoreFile(null);
      if (backupFileInputRef.current) {
        backupFileInputRef.current.value = "";
      }

      addToast(
        "success",
        "Restore Completed Successfully",
        res.message || "All database records have been synchronized."
      );

      // Refresh system data in context & snapshots
      loadBackupData();
      if (fetchAuditLogs) fetchAuditLogs();
      if (fetchBranches) fetchBranches();
    } catch (err: any) {
      addToast("error", "Restore Failed", err?.message || "Failed to execute restore.");
    } finally {
      setIsRestoring(false);
    }
  };

  // Auto-center active tab into view smoothly whenever activeTab changes
  useEffect(() => {
    if (!tabsContainerRef.current) return;
    const activeEl = tabsContainerRef.current.querySelector<HTMLElement>(
      `[data-tab-id="${activeTab}"]`
    );
    if (activeEl) {
      activeEl.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
    checkTabsScroll();
  }, [activeTab]);

  const handleScrollTabs = (direction: "left" | "right") => {
    if (!tabsContainerRef.current) return;
    const offset = direction === "left" ? -240 : 240;
    tabsContainerRef.current.scrollBy({ left: offset, behavior: "smooth" });
  };

  const handleTabsWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY !== 0 && tabsContainerRef.current) {
      tabsContainerRef.current.scrollBy({
        left: e.deltaY * 1.2,
        behavior: "smooth",
      });
    }
  };

  const handleTabsMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tabsContainerRef.current) return;
    setIsDraggingTabs(true);
    hasDraggedRef.current = false;
    dragStartXRef.current = e.pageX - tabsContainerRef.current.offsetLeft;
    dragStartScrollLeftRef.current = tabsContainerRef.current.scrollLeft;
  };

  const handleTabsMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingTabs || !tabsContainerRef.current) return;
    const x = e.pageX - tabsContainerRef.current.offsetLeft;
    const walk = (x - dragStartXRef.current) * 1.5;
    if (Math.abs(walk) > 5) {
      hasDraggedRef.current = true;
    }
    tabsContainerRef.current.scrollLeft = dragStartScrollLeftRef.current - walk;
  };

  const handleTabsMouseUpOrLeave = () => {
    setIsDraggingTabs(false);
  };

  // Personal Profile Details State for Logged-In User (Warden / Admin)
  const getCleanUserEmail = (raw?: string): string => {
    return (raw || user?.email || "").trim();
  };

  const [myProfileForm, setMyProfileForm] = useState({
    name: user?.name || "",
    email: getCleanUserEmail(user?.email),
    phone: user?.phone || "",
    avatar: user?.avatar || DEFAULT_USER_AVATAR,
    branch: user?.branch || "",
    role: user?.role || role || "",
  });

  const configuredBranches = useMemo(() => {
    const list = (branches || [])
      .map((b: any) => (typeof b === "string" ? b : (b.name || b.branchName || b.branch || b.code)))
      .filter(Boolean);
    if (myProfileForm.branch && !list.includes(myProfileForm.branch)) {
      list.push(myProfileForm.branch);
    }
    if (user?.branch && !list.includes(user.branch)) {
      list.push(user.branch);
    }
    return Array.from(new Set(list));
  }, [branches, myProfileForm.branch, user?.branch]);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [profileErrors, setProfileErrors] = useState<{
    name?: string;
    email?: string;
    phone?: string;
  }>({});

  const validateProfileForm = (form: { name: string; email: string; phone: string }) => {
    const nameRes = validateFullName(form.name, true);
    const emailRes = validateEmail(form.email, true);
    const phoneRes = validatePhoneNumber(form.phone, false);

    const errors: { name?: string; email?: string; phone?: string } = {};
    if (!nameRes.isValid) errors.name = nameRes.error;
    if (!emailRes.isValid) errors.email = emailRes.error;
    if (form.phone.trim() && !phoneRes.isValid) errors.phone = phoneRes.error;

    return {
      isValid: nameRes.isValid && emailRes.isValid && (!form.phone.trim() || phoneRes.isValid),
      errors,
      firstError: nameRes.error || emailRes.error || (form.phone.trim() ? phoneRes.error : undefined),
    };
  };

  const isProfileFormInvalid = useMemo(() => {
    const nameRes = validateFullName(myProfileForm.name, true);
    const emailRes = validateEmail(myProfileForm.email, true);
    const phoneRes = validatePhoneNumber(myProfileForm.phone, false);
    const phoneInvalid = myProfileForm.phone.trim() ? !phoneRes.isValid : false;

    return !nameRes.isValid || !emailRes.isValid || phoneInvalid;
  }, [myProfileForm.name, myProfileForm.email, myProfileForm.phone]);

  useEffect(() => {
    let isMounted = true;
    const loadProfile = async () => {
      try {
        const cleanEmail = getCleanUserEmail(user?.email);
        const res = await fetchUserProfileApi(cleanEmail);
        const data = res?.data;
        if (data && isMounted && (data.name || data.avatar)) {
          setMyProfileForm((prev) => {
            const resolvedAvatar = data.avatar || (prev.avatar && prev.avatar !== DEFAULT_USER_AVATAR ? prev.avatar : DEFAULT_USER_AVATAR);
            return {
              ...prev,
              name: data.name || prev.name,
              phone: data.phone || prev.phone,
              avatar: resolvedAvatar,
              branch: data.branch || prev.branch,
              role: data.role || prev.role,
            };
          });

          if (user && setUser) {
            const currentAvatar = data.avatar || (user.avatar && !user.avatar.includes('photo-1573496359142-b8d87734a5a2') ? user.avatar : '') || DEFAULT_USER_AVATAR;
            const updatedUser = {
              ...user,
              name: data.name || user.name,
              phone: data.phone || user.phone,
              avatar: currentAvatar,
              branch: data.branch || user.branch,
            };
            setUser(updatedUser);
          }
        }
      } catch (err) {
        console.warn("Could not fetch remote profile:", err);
      }
    };
    if (user?.email) {
      loadProfile();
    }
    return () => {
      isMounted = false;
    };
  }, [user?.email]);

  useEffect(() => {
    if (user && !isEditingProfile) {
      const cleanEmail = getCleanUserEmail(user.email);
      setMyProfileForm((prev) => {
        const hasUploaded = prev.avatar && prev.avatar.startsWith("data:image/");
        return {
          ...prev,
          name: user.name || prev.name,
          email: cleanEmail || prev.email,
          phone: user.phone || prev.phone,
          avatar: hasUploaded ? prev.avatar : (user.avatar || prev.avatar || DEFAULT_USER_AVATAR),
          branch: user.branch || prev.branch,
          role: user.role || role || prev.role,
        };
      });
    }
  }, [user, role, isEditingProfile]);

  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const pendingAvatarFileRef = useRef<File | null>(null);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      addToast(
        "error",
        "File Too Large",
        "Please select an image smaller than 3MB.",
      );
      return;
    }

    try {
      // 1. Optimize & resize avatar to standard 256x256 square (~20KB) for form preview only
      const optimizedDataUrl = await createOptimizedAvatarDataUrl(file, 256);
      pendingAvatarFileRef.current = file;

      // Only update local form state so the image preview reflects inside the form card.
      // Do not update the global user, navbar, or storage until the user clicks "Save".
      setMyProfileForm((prev) => ({ ...prev, avatar: optimizedDataUrl }));
    } catch (err: any) {
      console.error("Failed to process profile image:", err);
      addToast("error", "Upload Failed", "Could not process selected image.");
    }
  };

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    const { isValid, errors, firstError } = validateProfileForm(myProfileForm);
    setProfileErrors(errors);

    if (!isValid) {
      addToast(
        "error",
        "Validation Error",
        firstError || "Please correct the invalid profile fields before saving.",
      );
      return;
    }

    const cleanEmail = getCleanUserEmail(myProfileForm.email);

    setIsSavingProfile(true);
    try {
      const payload = {
        name: myProfileForm.name.trim(),
        email: cleanEmail,
        phone: myProfileForm.phone.trim(),
        avatar: myProfileForm.avatar,
        branch: myProfileForm.branch,
        role: myProfileForm.role || (user?.role || role || "Admin"),
        status: "Active Account",
      };

      const res = await updateUserProfileApi(payload);
      const savedData = res?.data || payload;
      const finalAvatar = (myProfileForm.avatar && myProfileForm.avatar !== DEFAULT_USER_AVATAR)
        ? myProfileForm.avatar
        : DEFAULT_USER_AVATAR;

      const updatedUser: User = {
        ...user!,
        id: user?.id || "USR-001",
        name: myProfileForm.name.trim(),
        email: cleanEmail,
        phone: myProfileForm.phone.trim(),
        avatar: finalAvatar,
        branch: myProfileForm.branch,
        role: (user?.role || role) as Role,
        status: user?.status || "Active",
      };

      if (setUser) {
        setUser(updatedUser);
      }

      saveLocalUserProfile(
        {
          name: updatedUser.name,
          email: updatedUser.email,
          phone: updatedUser.phone,
          avatar: finalAvatar,
          branch: updatedUser.branch,
          role: updatedUser.role,
        },
        cleanEmail
      );

      if (pendingAvatarFileRef.current) {
        uploadUserProfileImageApi(pendingAvatarFileRef.current).catch((err) => {
          console.warn("Background upload note:", err);
        });
        pendingAvatarFileRef.current = null;
      }

      setMyProfileForm((prev) => ({
        ...prev,
        email: cleanEmail,
        avatar: finalAvatar,
      }));

      addToast(
        "success",
        "Profile saved successfully",
      );
      setIsEditingProfile(false);
    } catch (err: any) {
      console.error("Failed to save profile:", err);
      addToast("error", "Save Failed", err?.message || "Failed to save profile details.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleToggleEditProfile = () => {
    if (isEditingProfile) {
      pendingAvatarFileRef.current = null;
      if (avatarFileInputRef.current) {
        avatarFileInputRef.current.value = "";
      }
      setProfileErrors({});
      setMyProfileForm({
        name: user?.name || "",
        email: user?.email || "",
        phone: user?.phone || "",
        avatar: user?.avatar || DEFAULT_USER_AVATAR,
        branch: user?.branch || "",
        role: user?.role || role || "Admin",
      });
      setIsEditingProfile(false);
    } else {
      setIsEditingProfile(true);
    }
  };

  // Password Security Form State
  const [passForm, setPassForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [idForm, setIdForm] = useState<IdSequenceSettings>(() => getIdSequenceSettings());
  const [editingIdCards, setEditingIdCards] = useState<Record<string, boolean>>({
    student: false,
    teaching: false,
    nonTeaching: false,
    admission: false,
  });
  const [idFormBackup, setIdFormBackup] = useState<IdSequenceSettings | null>(null);

  const handleStartEditIdCard = (cardKey: string) => {
    setIdFormBackup({ ...idForm });
    setEditingIdCards(prev => ({ ...prev, [cardKey]: true }));
  };

  const handleCancelEditIdCard = (cardKey: string) => {
    if (idFormBackup) {
      setIdForm({ ...idFormBackup });
      saveIdSequenceSettings(idFormBackup);
    }
    setEditingIdCards(prev => ({ ...prev, [cardKey]: false }));
  };

  const handleSaveIdCard = async (cardKey: string, cardTitle: string) => {
    const toSafeInt = (val: any, fallback = 0): number => {
      if (val === "" || val === null || val === undefined) return fallback;
      const n = Number(val);
      return Number.isFinite(n) ? Math.trunc(n) : fallback;
    };

    try {
      setEditingIdCards({ student: false, teaching: false, nonTeaching: false, admission: false });
      saveIdSequenceSettings(idForm);
      const apiPayload = {
        ...idForm,
        studentIdPrefix: idForm.studentIdPrefix || "",
        studentIdStartNo: toSafeInt(idForm.studentIdStartNo, 0),
        studentIdPadding: toSafeInt(idForm.studentIdPadding, 0),
        studentIdIncludeYear: Boolean(idForm.studentIdIncludeYear),
        studentIdSeparator: idForm.studentIdSeparator ?? "",
        studentIdPosition: idForm.studentIdPosition || "",

        teachingIdPrefix: idForm.teachingIdPrefix || "",
        teachingIdStartNo: toSafeInt(idForm.teachingIdStartNo, 0),
        teachingIdPadding: toSafeInt(idForm.teachingIdPadding, 0),
        teachingIdIncludeYear: Boolean(idForm.teachingIdIncludeYear),
        teachingIdSeparator: idForm.teachingIdSeparator ?? "",
        teachingIdPosition: idForm.teachingIdPosition || "",

        nonTeachingIdPrefix: idForm.nonTeachingIdPrefix || "",
        nonTeachingIdStartNo: toSafeInt(idForm.nonTeachingIdStartNo, 0),
        nonTeachingIdPadding: toSafeInt(idForm.nonTeachingIdPadding, 0),
        nonTeachingIdIncludeYear: Boolean(idForm.nonTeachingIdIncludeYear),
        nonTeachingIdSeparator: idForm.nonTeachingIdSeparator ?? "",
        nonTeachingIdPosition: idForm.nonTeachingIdPosition || "",

        admissionNoPrefix: idForm.admissionNoPrefix || "",
        admissionNoStartNo: toSafeInt(idForm.admissionNoStartNo, 0),
        admissionNoPadding: toSafeInt(idForm.admissionNoPadding, 0),
        admissionNoIncludeYear: Boolean(idForm.admissionNoIncludeYear),
        admissionNoSeparator: idForm.admissionNoSeparator ?? "",
        admissionNoPosition: idForm.admissionNoPosition || "",

        customSequences: Array.isArray((idForm as any).customSequences)
          ? (idForm as any).customSequences.map((c: any) => ({
            ...c,
            startNo: toSafeInt(c?.startNo, 101),
            padding: toSafeInt(c?.padding, 4),
            includeYear: Boolean(c?.includeYear),
            separator: c?.separator ?? "-",
            position: c?.position || "start",
          }))
          : [],
      };
      const res = await updateIdSequenceSettingsApi(apiPayload);
      if (res && (res.success || res.data)) {
        addToast("success", `${cardTitle} Saved`, "Format sequence updated successfully.");
      } else {
        addToast("success", `${cardTitle} Saved`, "Format sequence updated.");
      }
    } catch (err: any) {
      console.warn("Error saving ID sequence settings to backend API:", err);
      addToast("error", "Sync Warning", err?.message || "Could not sync ID sequence settings to backend API.");
    }
    setEditingIdCards(prev => ({ ...prev, [cardKey]: false }));
  };

  useEffect(() => {
    let isMounted = true;
    const loadIdSequenceSettings = async () => {
      try {
        const res = await fetchIdSequenceSettingsApi();
        if (res && res.success && res.data && isMounted) {
          const apiData = res.data;
          const normalized = {
            ...apiData,
            studentIdPrefix: apiData.studentIdPrefix || "",
            studentIdStartNo: apiData.studentIdStartNo ? apiData.studentIdStartNo : "",
            studentIdPadding: apiData.studentIdPadding ? apiData.studentIdPadding : "",
            studentIdPosition: apiData.studentIdPosition || "",
            studentIdSeparator: apiData.studentIdSeparator || "",

            teachingIdPrefix: apiData.teachingIdPrefix || "",
            teachingIdStartNo: apiData.teachingIdStartNo ? apiData.teachingIdStartNo : "",
            teachingIdPadding: apiData.teachingIdPadding ? apiData.teachingIdPadding : "",
            teachingIdPosition: apiData.teachingIdPosition || "",
            teachingIdSeparator: apiData.teachingIdSeparator || "",

            nonTeachingIdPrefix: apiData.nonTeachingIdPrefix || "",
            nonTeachingIdStartNo: apiData.nonTeachingIdStartNo ? apiData.nonTeachingIdStartNo : "",
            nonTeachingIdPadding: apiData.nonTeachingIdPadding ? apiData.nonTeachingIdPadding : "",
            nonTeachingIdPosition: apiData.nonTeachingIdPosition || "",
            nonTeachingIdSeparator: apiData.nonTeachingIdSeparator || "",

            admissionNoPrefix: apiData.admissionNoPrefix || "",
            admissionNoStartNo: apiData.admissionNoStartNo ? apiData.admissionNoStartNo : "",
            admissionNoPadding: apiData.admissionNoPadding ? apiData.admissionNoPadding : "",
            admissionNoPosition: apiData.admissionNoPosition || "",
            admissionNoSeparator: apiData.admissionNoSeparator || "",
          };
          setIdForm(prev => {
            const merged = { ...prev, ...normalized };
            saveIdSequenceSettings(merged);
            return merged;
          });
        }
      } catch (err) {
        console.warn("Could not fetch remote ID sequence settings from API:", err);
      }
    };
    loadIdSequenceSettings();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passForm.newPassword || passForm.newPassword.length < 6) {
      addToast("warning", "Password Weak", "Password must be at least 6 characters.");
      return;
    }
    if (passForm.newPassword !== passForm.confirmPassword) {
      addToast("error", "Mismatch", "New password and confirmation do not match.");
      return;
    }
    if (changePassword) {
      try {
        const isSuccess = await changePassword(passForm.currentPassword, passForm.newPassword, passForm.confirmPassword);
        if (isSuccess) {
          try {
            if (localStorage.getItem('remember_me') === 'true') {
              localStorage.setItem('remember_me_password', passForm.newPassword);
            } else {
              localStorage.removeItem('remember_me_password');
            }
          } catch {}
          addToast("success", "Password Changed", "Your password has been updated successfully.");
          setPassForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        } else {
          addToast("error", "Error", "Failed to update password. Check current password.");
        }
      } catch (err: any) {
        addToast("error", "Update Failed", err?.message || "Failed to update password. Please check your current password.");
      }
    } else {
      addToast("success", "Password Updated", "Password updated successfully.");
      setPassForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    }
  };



  // Academic Year Configuration States
  const [aySearch, setAySearch] = useState("");
  const [isAYModalOpen, setIsAYModalOpen] = useState(false);
  const [isSavingAY, setIsSavingAY] = useState(false);
  const [editingAY, setEditingAY] = useState<AcademicYearMaster | null>(null);
  const [deletingAY, setDeletingAY] = useState<AcademicYearMaster | null>(null);
  const [ayErrors, setAyErrors] = useState<{
    academicYear?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    dateRange?: string;
  }>({});
  const [ayForm, setAyForm] = useState<{
    academicYear: string;
    startDate: string;
    endDate: string;
    status: "Active" | "Closed" | "Upcoming" | "";
    description: string;
    isCurrentAcademicYear: boolean;
  }>({
    academicYear: "",
    startDate: "",
    endDate: "",
    status: "",
    description: "",
    isCurrentAcademicYear: false,
  });

  // Campus Configuration States
  const [campuses, setCampuses] = useState<CampusItem[]>([]);

  useEffect(() => {
    if (Array.isArray(branches)) {
      setCampuses(branches.map((b: any) => ({
        id: typeof b === 'object' && (b.id || b.Id) ? (b.id || b.Id) : `CMP-${(typeof b === 'object' && (b.branchId || b.BranchId)) || 1}`,
        name: typeof b === 'string' ? b : (b.name || b.Name || b.branchName || b.BranchName || ''),
        code: typeof b === 'string' ? b.replace(/\s+/g, '').slice(0, 6).toUpperCase() : (b.code || b.Code || b.branchCode || b.BranchCode || ''),
        address: typeof b === 'string' ? '' : (b.address || b.Address || ''),
        phone: typeof b === 'string' ? '' : (b.phone || b.Phone || ''),
        email: typeof b === 'string' ? '' : (b.email || b.Email || ''),
        status: typeof b === 'string' ? 'Active' : (b.status || b.Status || 'Active')
      })));
    }
  }, [branches]);

  const [campusSearch, setCampusSearch] = useState("");
  const [isCampusModalOpen, setIsCampusModalOpen] = useState(false);
  const [editingCampus, setEditingCampus] = useState<CampusItem | null>(null);
  const [deletingCampus, setDeletingCampus] = useState<CampusItem | null>(null);
  const [campusErrors, setCampusErrors] = useState<{ name?: string; code?: string; address?: string; phone?: string; email?: string; status?: string }>({});
  const [schoolProfileErrors, setSchoolProfileErrors] = useState<{ name?: string; email?: string; website?: string; principalName?: string; boardType?: string }>({});
  const handleToggleEditSchoolProfile = () => {
    if (isEditingSchoolProfile) {
      setProfileForm(schoolProfile);
      setSchoolProfileErrors({});
      setIsEditingSchoolProfile(false);
    } else {
      setProfileForm({ ...schoolProfile });
      setSchoolProfileErrors({});
      setIsEditingSchoolProfile(true);
    }
  };
  const [isCodeManuallyEdited, setIsCodeManuallyEdited] = useState(false);

  const generateCampusCode = (name: string): string => {
    const clean = name.trim().replace(/[^a-zA-Z0-9\s]/g, "");
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length === 0) return "";
    if (words.length === 1) return words[0].slice(0, 8).toUpperCase();
    const first = words[0].toUpperCase();
    if (["BRANCH", "CAMPUS"].includes(words[1]?.toUpperCase())) {
      return first.slice(0, 8);
    }
    return words.map(w => w[0]).join("").slice(0, 8).toUpperCase();
  };

  const [campusForm, setCampusForm] = useState<{
    name: string;
    code: string;
    address: string;
    phone: string;
    email: string;
    status: "Active" | "Inactive" | "Closed" | "";
  }>({
    name: "",
    code: "",
    address: "",
    phone: "",
    email: "",
    status: "",
  });

  // Certificate Template Configuration States
  const certificateTemplates = useMemo(() => {
    if (
      Array.isArray(contextTemplates) &&
      contextTemplates.length > 0 &&
      contextTemplates[0]?.certificateType &&
      contextTemplates[0]?.title
    ) {
      return contextTemplates;
    }
    try {
      const saved = localStorage.getItem("edu_db_certificate_templates");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          Array.isArray(parsed) &&
          parsed.length > 0 &&
          parsed[0]?.certificateType &&
          parsed[0]?.title
        ) {
          return parsed;
        }
      }
    } catch (e) { }
    return defaultCertificateTemplates;
  }, [contextTemplates]);

  const [selectedTemplateId, setSelectedTemplateId] =
    useState<string>("TPL-TC");

  // Currently Selected Certificate Template
  const currentTemplate = useMemo(() => {
    const found = certificateTemplates.find((t) => t.id === selectedTemplateId);
    return found || certificateTemplates[0] || defaultCertificateTemplates[0];
  }, [certificateTemplates, selectedTemplateId]);

  // Sync campuses to backend and trigger Header sync event
  const syncCampuses = async (updated: CampusItem[]) => {
    setCampuses(updated);
    if (fetchBranches) await fetchBranches();
    window.dispatchEvent(new Event("branches_updated"));

    try {
      await updateCampusesApi(updated);
    } catch (err) {
      console.warn("Failed to sync campuses to backend database:", err);
    }
  };

  const handleSaveProfile = async (e: React.SyntheticEvent) => {
    e.preventDefault();

    if (!profileForm.name || !profileForm.name.trim()) {
      setSchoolProfileErrors((prev) => ({ ...prev, name: "School name is required." }));
      addToast("error", "School Name Required", "Please enter the school name.");
      return;
    }
    const nameRes = validateFullName(profileForm.name, true);
    if (!nameRes.isValid) {
      setSchoolProfileErrors((prev) => ({ ...prev, name: nameRes.error }));
      addToast("error", "Invalid School Name", nameRes.error || "Enter a valid school name.");
      return;
    }

    if (!profileForm.address || !profileForm.address.trim()) {
      addToast("error", "Address Required", "Please enter the full address.");
      return;
    }

    if (!profileForm.phone || !profileForm.phone.trim()) {
      addToast("error", "Contact Phone Required", "Please enter a 10-digit contact phone number.");
      return;
    }
    const phoneRes = validatePhoneNumber(profileForm.phone, true);
    if (!phoneRes.isValid) {
      addToast("error", "Invalid Phone Number", phoneRes.error || "Phone number must be exactly 10 digits.");
      return;
    }

    if (!profileForm.email || !profileForm.email.trim()) {
      setSchoolProfileErrors((prev) => ({ ...prev, email: "Please enter a valid email address." }));
      addToast("error", "Invalid Email", "Please enter a valid email address.");
      return;
    }
    const emailRes = validateEmail(profileForm.email, true);
    if (!emailRes.isValid) {
      setSchoolProfileErrors((prev) => ({ ...prev, email: emailRes.error || "Please enter a valid email address." }));
      addToast("error", "Invalid Email", emailRes.error || "Please enter a valid email address.");
      return;
    }

    if (!profileForm.principalName || !profileForm.principalName.trim()) {
      setSchoolProfileErrors((prev) => ({ ...prev, principalName: "Principal name is required." }));
      addToast("error", "Principal Name Required", "Please enter the principal name.");
      return;
    }
    const pNameRes = validateFullName(profileForm.principalName, true);
    if (!pNameRes.isValid) {
      setSchoolProfileErrors((prev) => ({ ...prev, principalName: pNameRes.error }));
      addToast("error", "Invalid Principal Name", pNameRes.error || "Enter a valid principal name.");
      return;
    }

    if (!profileForm.boardType || !profileForm.boardType.trim()) {
      setSchoolProfileErrors((prev) => ({ ...prev, boardType: "Educational board is required." }));
      addToast("error", "Educational Board Required", "Please select an educational board.");
      return;
    }

    if (profileForm.website && profileForm.website.trim()) {
      const websiteRes = validateWebsiteUrl(profileForm.website, false);
      if (!websiteRes.isValid) {
        setSchoolProfileErrors((prev) => ({ ...prev, website: websiteRes.error }));
        addToast("error", "Invalid Website URL", websiteRes.error || "Please enter a valid website URL.");
        return;
      }
    }

    const trimmedProfile: SchoolProfile = {
      ...profileForm,
      name: profileForm.name.trim(),
      tagline: profileForm.tagline?.trim() ?? "",
      address: profileForm.address?.trim() ?? "",
      phone: profileForm.phone?.trim() ?? "",
      email: profileForm.email?.trim() ?? "",
      website: profileForm.website?.trim() ?? "",
      principalName: profileForm.principalName?.trim() ?? "",
      boardType: profileForm.boardType?.trim() ?? "",
      logoUrl: profileForm.logoUrl || "",
    };

    setIsSavingSchoolProfile(true);
    try {
      // 1. Persist directly to backend database
      await updateSchoolSettingsApi({
        schoolName: trimmedProfile.name,
        tagline: trimmedProfile.tagline,
        address: trimmedProfile.address,
        phone: trimmedProfile.phone,
        email: trimmedProfile.email,
        website: trimmedProfile.website,
        principalName: trimmedProfile.principalName,
        boardType: trimmedProfile.boardType,
        logoUrl: trimmedProfile.logoUrl,
      });

      // 2. Update React application context state & local form
      setProfileForm(trimmedProfile);
      updateSchoolProfile(trimmedProfile, { skipApi: true });

      // 3. Dynamically update browser tab title, favicon, and global branding
      applySchoolBranding(trimmedProfile.name, trimmedProfile.logoUrl);

      if (refreshTenant) {
        await refreshTenant();
      }

      window.dispatchEvent(new Event("school_profile_updated"));
      window.dispatchEvent(new Event("school_branding_updated"));
      addToast(
        "success",
        "Settings Saved",
        "School branding profile updated successfully.",
      );
      setIsEditingSchoolProfile(false);
    } catch (err: any) {
      console.error("Failed to save school profile to database:", err);
      addToast("error", "Save Failed", err?.message || "Failed to save school profile to database.");
    } finally {
      setIsSavingSchoolProfile(false);
    }
  };

  const handleUpdateTemplate = (
    updatedFields: Partial<CertificateTemplateConfig>,
  ) => {
    if (!currentTemplate) return;
    if (contextUpdateTemplate) {
      contextUpdateTemplate(currentTemplate.id, updatedFields);
    }
  };

  const handleSaveCertificateTemplates = async () => {
    try {
      await updateCertificateTemplatesApi(certificateTemplates);
      localStorage.setItem(
        "edu_db_certificate_templates",
        JSON.stringify(certificateTemplates),
      );
      addToast(
        "success",
        "Certificate Template Configured",
        `Saved layout and branding configurations for ${currentTemplate?.certificateType || "all certificates"}.`,
      );
    } catch (err: any) {
      addToast(
        "error",
        "Save Failed",
        err?.message || "Failed to sync certificate templates to backend database.",
      );
    }
  };

  const handleOpenAddCampus = () => {
    setEditingCampus(null);
    setIsCodeManuallyEdited(false);
    setCampusErrors({});
    setCampusForm({
      name: "",
      code: "",
      address: "",
      phone: "",
      email: "",
      status: "",
    });
    setIsCampusModalOpen(true);
  };

  const handleOpenEditCampus = (campus: CampusItem) => {
    setEditingCampus(campus);
    setIsCodeManuallyEdited(true);
    setCampusErrors({});
    setCampusForm({
      name: campus.name,
      code: campus.code,
      address: campus.address,
      phone: campus.phone,
      email: campus.email,
      status: campus.status,
    });
    setIsCampusModalOpen(true);
  };

  useEffect(() => {
    const loadBackendData = async () => {
      try {
        const res: any = await fetchBranchesApi();
        const resList = (res?.success && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : res?.data || []);
        if (Array.isArray(resList) && resList.length > 0) {
          setCampuses(resList.map((b: any) => ({
            id: typeof b === 'object' && (b.id || b.Id) ? (b.id || b.Id) : `CMP-${(typeof b === 'object' && (b.branchId || b.BranchId)) || 1}`,
            name: typeof b === 'string' ? b : (b.name || b.Name || b.branchName || b.BranchName || ''),
            code: typeof b === 'string' ? b.replace(/\s+/g, '').slice(0, 6).toUpperCase() : (b.code || b.Code || b.branchCode || b.BranchCode || ''),
            address: typeof b === 'string' ? '' : (b.address || b.Address || ''),
            phone: typeof b === 'string' ? '' : (b.phone || b.Phone || ''),
            email: typeof b === 'string' ? '' : (b.email || b.Email || ''),
            status: typeof b === 'string' ? 'Active' : (b.status || b.Status || 'Active')
          })));
          window.dispatchEvent(new Event("branches_updated"));
        }
      } catch (err) {
        console.warn("Backend branches load notice:", err);
      }

      try {
        const ayRes: any = await fetchAcademicYearsApi();
        if (
          ayRes?.success &&
          Array.isArray(ayRes.data)
        ) {
          window.dispatchEvent(new Event("academic_years_updated"));
        }
      } catch (err) {
        console.warn("Backend academic years load notice:", err);
      }
    };
    loadBackendData();
  }, []);

  const handleSaveCampus = async (e: React.FormEvent) => {
    e.preventDefault();

    const formattedName = formatTitleCase(campusForm.name.trim());
    const formattedCode = campusForm.code.trim().toUpperCase();
    const formattedAddress = campusForm.address.trim();

    const campusNameRes = validateCampusName(formattedName, true);
    if (!campusNameRes.isValid) {
      setCampusErrors((prev) => ({ ...prev, name: campusNameRes.error }));
      addToast("error", "Invalid Campus Name", campusNameRes.error || "Enter a valid campus name.");
      return;
    }

    // Case-insensitive duplicate check for campus name
    const isDuplicateName = campuses.some(
      (c) => c.name.trim().toLowerCase() === formattedName.toLowerCase() && c.id !== editingCampus?.id
    );
    if (isDuplicateName) {
      setCampusErrors((prev) => ({ ...prev, name: "Campus name already exists." }));
      addToast("error", "Duplicate Name", "Campus name already exists.");
      return;
    }

    const campusCodeRes = validateCampusCode(formattedCode, true);
    if (!campusCodeRes.isValid) {
      setCampusErrors((prev) => ({ ...prev, code: campusCodeRes.error }));
      addToast("error", "Invalid Code", campusCodeRes.error || "Enter a valid campus code.");
      return;
    }

    // Case-insensitive duplicate check for campus code
    const isDuplicateCode = campuses.some(
      (c) => c.code.trim().toUpperCase() === formattedCode && c.id !== editingCampus?.id
    );
    if (isDuplicateCode) {
      setCampusErrors((prev) => ({ ...prev, code: "Campus code already exists." }));
      addToast("error", "Duplicate Code", "Campus code already exists.");
      return;
    }

    const campusAddressRes = validateCampusAddress(formattedAddress, true);
    if (!campusAddressRes.isValid) {
      setCampusErrors((prev) => ({ ...prev, address: campusAddressRes.error }));
      addToast("error", "Invalid Address", campusAddressRes.error || "Address is required.");
      return;
    }

    if (!campusForm.status) {
      setCampusErrors((prev) => ({ ...prev, status: "Status is required." }));
      addToast("error", "Status Required", "Select a status.");
      return;
    }

    if (campusForm.phone) {
      const phoneRes = validatePhoneNumber(campusForm.phone, false);
      if (!phoneRes.isValid) {
        setCampusErrors((prev) => ({ ...prev, phone: phoneRes.error }));
        addToast("error", "Invalid Phone Number", phoneRes.error || "Phone number must be exactly 10 digits.");
        return;
      }
    }

    if (campusForm.email) {
      const emailRes = validateEmail(campusForm.email, false);
      if (!emailRes.isValid) {
        setCampusErrors((prev) => ({ ...prev, email: emailRes.error }));
        addToast("error", "Invalid Email", emailRes.error || "Enter a valid email address.");
        return;
      }
    }

    const validStatus = campusForm.status as "Active" | "Inactive" | "Closed";
    const campusData = {
      ...campusForm,
      name: formattedName,
      code: formattedCode,
      address: formattedAddress,
      status: validStatus,
    };

    let updated: CampusItem[];
    if (editingCampus) {
      updated = campuses.map((c) =>
        c.id === editingCampus.id ? { ...editingCampus, ...campusData } : c,
      );
      addToast(
        "success",
        "Campus updated successfully",
      );
      try {
        await updateBranchApi(editingCampus.id, campusData);
      } catch (err) {
        console.warn("Failed to update branch on backend:", err);
      }
    } else {
      const tempId = `CMP-${Date.now().toString().slice(-4)}`;
      const newCampus: CampusItem = {
        id: tempId,
        ...campusData,
      };
      updated = [...campuses, newCampus];
      addToast(
        "success",
        "Campus added successfully",
      );
      try {
        const res: any = await createBranchApi(campusData);
        if (res?.success && res?.data) {
          const serverId = res.data.id || `CMP-${res.data.branchId}`;
          updated = updated.map((c) =>
            c.id === tempId ? { ...c, id: serverId } : c,
          );
        }
      } catch (err) {
        console.warn("Failed to create branch on backend:", err);
      }
    }

    syncCampuses(updated);
    setIsCampusModalOpen(false);
  };

  const confirmDeleteCampus = async () => {
    if (!deletingCampus) return;
    const targetId = deletingCampus.id;
    const updated = campuses.filter((c) => c.id !== targetId);
    syncCampuses(updated);
    addToast(
      "success",
      "Campus Removed",
      `Removed ${deletingCampus.name} campus.`,
    );
    setDeletingCampus(null);

    try {
      await deleteBranchApi(targetId);
    } catch (err) {
      console.warn("Failed to delete branch on backend:", err);
    }
  };

  const handleOpenAddAY = () => {
    setEditingAY(null);
    setAyForm({
      academicYear: "",
      startDate: "",
      endDate: "",
      status: "",
      description: "",
      isCurrentAcademicYear: false,
    });
    setAyErrors({});
    setIsAYModalOpen(true);
  };

  const handleOpenEditAY = (ay: AcademicYearMaster) => {
    setEditingAY(ay);
    setAyForm({
      academicYear: ay.academicYear,
      startDate: ay.startDate || "",
      endDate: ay.endDate || "",
      status: ay.status,
      description: ay.description || "",
      isCurrentAcademicYear: ay.status === "Active" || (Boolean(ay.isCurrentAcademicYear) && ay.status !== "Upcoming" && ay.status !== "Closed"),
    });
    setAyErrors({});
    setIsAYModalOpen(true);
  };

  const validateAYDateRange = (startDateStr: string, endDateStr: string): string | undefined => {
    if (!startDateStr || !endDateStr) return undefined;
    if (startDateStr >= endDateStr) {
      return "Start Date must be earlier than End Date.";
    }
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 180) {
      return "Academic Year must span at least 6 months (minimum 180 days) to represent a complete academic session.";
    }
    if (diffDays > 550) {
      return "Academic Year duration cannot exceed 18 months.";
    }
    return undefined;
  };

  const handleSaveAY = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAY) return;

    const trimmedAY = ayForm.academicYear.trim();
    if (!trimmedAY) {
      setAyErrors((prev) => ({ ...prev, academicYear: "Academic Session Name is required." }));
      addToast("error", "Academic Session Required", "Please enter academic session name.");
      return;
    }

    const valResult = validateAcademicSessionName(trimmedAY, true);
    if (!valResult.isValid && valResult.error) {
      setAyErrors((prev) => ({ ...prev, academicYear: valResult.error }));
      addToast("error", "Invalid Session Name", valResult.error);
      return;
    }

    // Case-insensitive duplicate session check
    const isDuplicate = academicYears.some(
      (ay) => ay.academicYear.trim().toLowerCase() === trimmedAY.toLowerCase() && ay.id !== editingAY?.id
    );
    if (isDuplicate) {
      const msg = `Academic session "${trimmedAY}" already exists.`;
      setAyErrors((prev) => ({ ...prev, academicYear: msg }));
      addToast("error", "Duplicate Academic Session", msg);
      return;
    }

    if (!ayForm.startDate) {
      setAyErrors((prev) => ({ ...prev, startDate: "Start Date is required." }));
      addToast("error", "Start Date Required", "Please select a start date.");
      return;
    }

    if (!ayForm.endDate) {
      setAyErrors((prev) => ({ ...prev, endDate: "End Date is required." }));
      addToast("error", "End Date Required", "Please select an end date.");
      return;
    }

    const dateRangeError = validateAYDateRange(ayForm.startDate, ayForm.endDate);
    if (dateRangeError) {
      setAyErrors((prev) => ({ ...prev, dateRange: dateRangeError }));
      addToast("error", "Invalid Academic Year Duration", dateRangeError);
      return;
    }

    if (!ayForm.status) {
      setAyErrors((prev) => ({ ...prev, status: "Please select a session status." }));
      addToast("error", "Status Required", "Please select a session status (Active, Upcoming, or Closed).");
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(ayForm.endDate);
    const isPastEnd = !isNaN(end.getTime()) && end < today;

    if (ayForm.status === "Active") {
      if (editingAY?.status === "Closed") {
        const msg = "Completed academic year cannot be set as active session.";
        setAyErrors((prev) => ({ ...prev, status: msg }));
        addToast("error", "Action Not Allowed", msg);
        return;
      }
      if (isPastEnd) {
        const msg = "Completed academic year cannot be set as active session because its end date has already passed.";
        setAyErrors((prev) => ({ ...prev, status: msg }));
        addToast("error", "Action Not Allowed", msg);
        return;
      }
    }

    const formattedAY = formatAcademicYear(trimmedAY);
    const isCurrent = ayForm.status === "Active";
    const payload = {
      ...ayForm,
      academicYear: formattedAY || trimmedAY,
      status: ayForm.status as "Active" | "Closed" | "Upcoming",
      isCurrentAcademicYear: isCurrent,
    };

    setIsSavingAY(true);
    try {
      if (editingAY) {
        await updateAcademicYear(editingAY.id, payload);
        addToast(
          "success",
          "Academic Year Updated",
          `Academic year ${ayForm.academicYear} configuration updated.`,
        );
      } else {
        await addAcademicYear(payload);
        addToast(
          "success",
          "Academic Year Added",
          `Academic year ${ayForm.academicYear} created successfully.`,
        );
      }
      setIsAYModalOpen(false);
    } catch (err: any) {
      let rawMsg = err?.message || err?.error || "Failed to save academic year.";
      if (rawMsg.includes("Duplicate entry") || rawMsg.includes("already exists")) {
        rawMsg = `Academic session "${trimmedAY}" already exists in system records.`;
      }
      setAyErrors((prev) => ({ ...prev, academicYear: rawMsg }));
      addToast("error", "Error Saving Session", rawMsg);
    } finally {
      setIsSavingAY(false);
    }
  };

  const confirmDeleteAY = async () => {
    if (!deletingAY) return;
    try {
      await deleteAcademicYear(deletingAY.id);
      addToast(
        "success",
        "Academic Year Removed",
        `Academic year ${deletingAY.academicYear} deleted.`,
      );
    } catch (err: any) {
      addToast("error", "Failed to Delete", err?.message || "Failed to delete academic year.");
    } finally {
      setDeletingAY(null);
    }
  };

  const handleSetActiveSession = (ay: AcademicYearMaster) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = ay.endDate ? new Date(ay.endDate) : null;
    const isCompleted = ay.status === "Closed" || (end && !isNaN(end.getTime()) && end < today);

    if (isCompleted) {
      addToast(
        "error",
        "Action Not Allowed",
        "Completed academic year cannot be set as active session."
      );
      return;
    }

    setCurrentAcademicYear(ay.id);
    addToast(
      "success",
      "Current Session Updated",
      `Set ${ay.academicYear} as active academic session.`,
    );
  };

  const filteredAcademicYears = useMemo(() => {
    return (academicYears || []).filter(
      (ay) =>
        (ay.academicYear || "")
          .toLowerCase()
          .includes(aySearch.toLowerCase()) ||
        (ay.description || "").toLowerCase().includes(aySearch.toLowerCase()) ||
        (ay.status || "").toLowerCase().includes(aySearch.toLowerCase()),
    );
  }, [academicYears, aySearch]);

  const handleBackup = () => {
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(localStorage));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute(
      "download",
      `school_backup_${new Date().toISOString().split("T")[0]}.json`,
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    addToast("success", "Backup Exported", "Downloaded database JSON backup");
  };

  return (
    <div className="space-y-3 animate-in fade-in">
      {/* Settings Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-brand-50 dark:bg-brand-950/50 rounded-xl text-brand-600 dark:text-brand-400 border border-brand-200/60 dark:border-brand-800/60 shadow-xs">
            <SettingsIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Settings
            </h2>
          </div>
        </div>

        {/* Tab Quick Scroll Controls (placed safely in header row so they never overlap tab pills) */}
        {(canScrollLeft || canScrollRight) && (
          <div className="flex items-center gap-1 bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 rounded-xl p-1 shadow-xs">
            <button
              type="button"
              onClick={() => handleScrollTabs("left")}
              disabled={!canScrollLeft}
              aria-label="Scroll tabs left"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-brand-50 dark:hover:bg-slate-800 hover:text-brand-600 dark:hover:text-brand-400 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
              title="Scroll tabs left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleScrollTabs("right")}
              disabled={!canScrollRight}
              aria-label="Scroll tabs right"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-brand-50 dark:hover:bg-slate-800 hover:text-brand-600 dark:hover:text-brand-400 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
              title="Scroll tabs right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Settings Navigation Tabs with Visible Polished Scrollbar */}
      <div className="w-full">
        {/* Scrollable Tabs List */}
        <div
          ref={tabsContainerRef}
          onWheel={handleTabsWheel}
          onMouseDown={handleTabsMouseDown}
          onMouseMove={handleTabsMouseMove}
          onMouseUp={handleTabsMouseUpOrLeave}
          onMouseLeave={handleTabsMouseUpOrLeave}
          className={`p-1.5 pb-2.5 bg-white/95 dark:bg-slate-900/95 rounded-2xl flex items-center gap-1.5 overflow-x-auto border border-slate-200/90 dark:border-slate-800 shadow-xs select-none tab-scrollbar ${isDraggingTabs ? "cursor-grabbing" : "cursor-grab"
            }`}
        >
          {[
            {
              id: "my-profile",
              label: "My Profile",
              icon: UserCheck,
              visible: true,
            },
            {
              id: "profile",
              label: "School Branding Profile",
              icon: Building2,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "campus",
              label: "Campus Configuration",
              icon: MapPin,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "academic-year",
              label: "Academic Year Configuration",
              icon: Calendar,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "certificates",
              label: "Certificate Templates",
              icon: Award,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "id-cards",
              label: "ID Card Configuration",
              icon: CreditCard,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "automated-ids",
              label: "Automated ID Settings",
              icon: Layers,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "backup",
              label: "Backup & Restore",
              icon: Database,
              visible: isAdminOrSuperAdmin,
            },
            {
              id: "audit",
              label: "System Audit Logs",
              icon: Activity,
              visible: isAdminOrSuperAdmin,
            },
          ]
            .filter((t) => t.visible)
            .map((tab) => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  data-tab-id={tab.id}
                  type="button"
                  onClick={() => {
                    if (hasDraggedRef.current) return;
                    setActiveTab(tab.id as any);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 text-center select-none ${isActive
                    ? "bg-brand-600 text-white shadow-xs font-extrabold border border-brand-600"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 font-semibold border border-transparent"
                    }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 transition-transform ${isActive ? "scale-105 text-white" : "text-slate-500 dark:text-slate-400"}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* TAB 0: PERSONAL BASIC DETAILS & PHOTO (FOR ALL ROLES INCLUDING WARDEN & ADMIN) */}
      {activeTab === "my-profile" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* Main Basic Details Form Card */}
          <div className="lg:col-span-2 glass-card p-6 sm:p-7 rounded-2xl flex flex-col justify-between shadow-xs">
            <div>
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-150 dark:border-slate-800/80 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center border border-brand-200/60 dark:border-brand-800/60 shadow-xs">
                    <UserCheck className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white leading-tight">
                      Basic Details & Profile Setup
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      Manage your personal identity, contact details, and avatar
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleEditProfile}
                  className={`px-3.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-extrabold transition cursor-pointer active:scale-95 shadow-xs ${isEditingProfile
                    ? "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                    }`}
                  title={isEditingProfile ? "Cancel Editing" : "Edit Profile"}
                >
                  {isEditingProfile ? (
                    <>
                      <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                      <span>Cancel</span>
                    </>
                  ) : (
                    <>
                      <Edit className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                      <span>Edit Profile</span>
                    </>
                  )}
                </button>
              </div>

              {/* Top Identity Hero: Avatar + User Info & Badges + Photo Controls */}
              <div className="py-5 flex flex-col sm:flex-row items-center sm:items-start gap-5">
                {/* Avatar with Badges/Actions */}
                <div className="relative shrink-0">
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/png, image/jpeg, image/jpg, image/webp"
                    onChange={handleAvatarFileChange}
                    className="hidden"
                  />

                  <div
                    onClick={isEditingProfile ? () => avatarFileInputRef.current?.click() : undefined}
                    className={`relative rounded-2xl overflow-hidden ring-4 ring-white dark:ring-slate-800 shadow-md ${isEditingProfile ? "cursor-pointer group" : ""
                      }`}
                    title={isEditingProfile ? "Click to change photo" : undefined}
                  >
                    {Boolean(myProfileForm.avatar && myProfileForm.avatar !== DEFAULT_USER_AVATAR) ? (
                      <img
                        src={resolveMediaUrl(myProfileForm.avatar) || DEFAULT_USER_AVATAR}
                        alt="Profile Avatar"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          if (target.src !== DEFAULT_USER_AVATAR) {
                            target.src = DEFAULT_USER_AVATAR;
                          }
                        }}
                        className="w-22 h-22 sm:w-24 sm:h-24 object-cover bg-white dark:bg-slate-800"
                      />
                    ) : (
                      <div className="w-22 h-22 sm:w-24 sm:h-24 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 flex items-center justify-center text-slate-400 dark:text-slate-500">
                        <UserIcon className="w-11 h-11" />
                      </div>
                    )}

                    {/* Subtle Hover Overlay on Avatar when in edit mode */}
                    {isEditingProfile && (
                      <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white gap-1 backdrop-blur-[1px]">
                        <Camera className="w-5 h-5" />
                        <span className="text-[10px] font-bold">Change</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Identity Info beside Avatar */}
                <div className="flex-1 text-center sm:text-left space-y-2">
                  <div>
                    <h4 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                      {myProfileForm.name || user?.name || "User Profile"}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                      {myProfileForm.email || user?.email || "No email registered"}
                    </p>
                  </div>

                  {/* Badges for Role & Campus */}
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200/80 dark:border-brand-800/80 shadow-2xs">
                      <ShieldCheck className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                      {user?.role || role || "Admin"}
                    </span>

                    {(myProfileForm.branch || user?.branch) && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-2xs">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {myProfileForm.branch || user?.branch}
                      </span>
                    )}
                  </div>

                  {/* Photo Action Row when editing */}
                  {isEditingProfile ? (
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-50 dark:bg-brand-950/50 hover:bg-brand-100 dark:hover:bg-brand-900/50 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer active:scale-95 shadow-2xs"
                      >
                        <Camera className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                        {Boolean(myProfileForm.avatar && myProfileForm.avatar !== DEFAULT_USER_AVATAR) ? "Change Photo" : "Upload Photo"}
                      </button>

                      {Boolean(myProfileForm.avatar && myProfileForm.avatar !== DEFAULT_USER_AVATAR) && (
                        <button
                          type="button"
                          onClick={() => {
                            pendingAvatarFileRef.current = null;
                            if (avatarFileInputRef.current) {
                              avatarFileInputRef.current.value = "";
                            }
                            setMyProfileForm((prev) => ({
                              ...prev,
                              avatar: "",
                            }));
                          }}
                          className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer active:scale-95 shadow-2xs"
                          title="Remove Photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}

                      <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        PNG, JPG or WebP · Max 3MB
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium pt-0.5">
                      Personal identity profile and contact configuration
                    </p>
                  )}
                </div>
              </div>

              {/* Form Fields: Clean 2-Column Grid */}
              <form id="profile-details-form" onSubmit={handleSaveMyProfile} className="border-t border-slate-150 dark:border-slate-800/80 pt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Full Name */}
                  <div>
                    <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                      Full Name <span className="text-rose-500 font-bold">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <UserIcon className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        required
                        disabled={!isEditingProfile}
                        placeholder="Enter your full name"
                        value={myProfileForm.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMyProfileForm((prev) => ({ ...prev, name: val }));
                          const res = validateFullName(val, true);
                          setProfileErrors((prev) => ({ ...prev, name: res.error }));
                        }}
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingProfile
                          ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                          : profileErrors.name
                            ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                          }`}
                      />
                    </div>
                    {profileErrors.name && (
                      <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                        <span>⚠️</span> {profileErrors.name}
                      </p>
                    )}
                  </div>

                  {/* Email Address */}
                  <div>
                    <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                      Email Address <span className="text-rose-500 font-bold">*</span>
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        type="email"
                        required
                        disabled={!isEditingProfile}
                        placeholder="e.g. admin@school.edu"
                        value={myProfileForm.email}
                        onChange={(e) => {
                          const sanitized = sanitizeEmailInput(e.target.value);
                          setMyProfileForm((prev) => ({ ...prev, email: sanitized }));
                          const res = validateEmail(sanitized, true);
                          setProfileErrors((prev) => ({ ...prev, email: res.error }));
                        }}
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingProfile
                          ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                          : profileErrors.email
                            ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                          }`}
                      />
                    </div>
                    {profileErrors.email && (
                      <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                        <span>⚠️</span> {profileErrors.email}
                      </p>
                    )}
                  </div>

                  {/* Contact Number */}
                  <div>
                    <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                      Contact Number
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Phone className="w-4 h-4" />
                      </div>
                      <input
                        type="tel"
                        disabled={!isEditingProfile}
                        maxLength={10}
                        placeholder="10-digit mobile number"
                        value={myProfileForm.phone}
                        onChange={(e) => {
                          const cleaned = sanitizePhoneInput(e.target.value);
                          setMyProfileForm((prev) => ({ ...prev, phone: cleaned }));
                          const res = validatePhoneNumber(cleaned, false);
                          setProfileErrors((prev) => ({ ...prev, phone: cleaned ? res.error : undefined }));
                        }}
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingProfile
                          ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                          : profileErrors.phone
                            ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                          }`}
                      />
                    </div>
                    {profileErrors.phone && (
                      <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                        <span>⚠️</span> {profileErrors.phone}
                      </p>
                    )}
                  </div>

                  {/* Assigned Campus */}
                  <div>
                    <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                      Assigned Campus
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <select
                        disabled={!isEditingProfile}
                        value={myProfileForm.branch}
                        onChange={(e) =>
                          setMyProfileForm({
                            ...myProfileForm,
                            branch: e.target.value,
                          })
                        }
                        className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingProfile
                          ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 cursor-pointer"
                          }`}
                      >
                        <option value="" disabled>Select Campus</option>
                        {configuredBranches.map((bName: string) => (
                          <option key={bName} value={bName}>
                            {bName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </form>
            </div>

            {/* Submit / Cancel Actions Footer (when editing) */}
            {isEditingProfile && (
              <div className="pt-4 mt-3 border-t border-slate-150 dark:border-slate-800/80 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleToggleEditProfile}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer active:scale-95"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="profile-details-form"
                  disabled={isSavingProfile || isProfileFormInvalid}
                  className="px-5 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-extrabold text-xs sm:text-sm shadow-sm flex items-center gap-2 transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none"
                >
                  <Save className="w-4 h-4" />
                  {isSavingProfile ? "Saving Details..." : "Save Changes"}
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Password & Account Security Card */}
          <div className="glass-card p-6 sm:p-7 rounded-2xl flex flex-col justify-between shadow-xs">
            <div>
              {/* Header */}
              <div className="flex items-center gap-3 border-b border-slate-150 dark:border-slate-800/80 pb-4">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200/60 dark:border-amber-800/60 shadow-xs">
                  <Key className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white leading-tight">
                    Account Security
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    Update your login password & secure account
                  </p>
                </div>
              </div>

              {/* Password Form */}
              <form onSubmit={handleUpdatePassword} className="space-y-4 pt-5 text-sm">
                <div>
                  <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                    Current Password <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showCurrentPassword ? "text" : "password"}
                      name="current-password"
                      autoComplete="current-password"
                      required
                      placeholder="••••••••"
                      value={passForm.currentPassword}
                      onChange={(e) =>
                        setPassForm({
                          ...passForm,
                          currentPassword: e.target.value,
                        })
                      }
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer transition"
                      title={showCurrentPassword ? "Hide password" : "Show password"}
                    >
                      {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                    New Password <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showNewPassword ? "text" : "password"}
                      name="new-password"
                      autoComplete="new-password"
                      required
                      placeholder="At least 6 characters"
                      value={passForm.newPassword}
                      onChange={(e) =>
                        setPassForm({ ...passForm, newPassword: e.target.value })
                      }
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer transition"
                      title={showNewPassword ? "Hide password" : "Show password"}
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm New Password <span className="text-rose-500 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      name="confirm-password"
                      autoComplete="new-password"
                      required
                      placeholder="Re-enter new password"
                      value={passForm.confirmPassword}
                      onChange={(e) =>
                        setPassForm({
                          ...passForm,
                          confirmPassword: e.target.value,
                        })
                      }
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer transition"
                      title={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {passForm.confirmPassword && passForm.newPassword !== passForm.confirmPassword && (
                    <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                      <span>⚠️</span> Passwords do not match
                    </p>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-2 transition cursor-pointer active:scale-95"
                  >
                    <ShieldCheck className="w-4 h-4 text-brand-400" />
                    Update Password
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: SCHOOL BRANDING PROFILE */}
      {activeTab === "profile" && (
        <div className="w-full max-w-5xl glass-card p-6 sm:p-7 rounded-2xl shadow-xs space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-150 dark:border-slate-800/80 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center border border-brand-200/60 dark:border-brand-800/60 shadow-xs">
                <Building2 className="w-5 h-5 text-brand-600 dark:text-brand-400" />
              </div>
              <div>
                <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white leading-tight">
                  School Branding Profile
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Institutional identity, contact details, operational timings, and official branding
                </p>
              </div>
            </div>

            {/* Top Action Buttons: Edit / Cancel / Save with loading */}
            <div className="flex items-center gap-2">
              {isEditingSchoolProfile ? (
                <>
                  <button
                    type="button"
                    onClick={handleToggleEditSchoolProfile}
                    disabled={isSavingSchoolProfile}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="school-profile-form"
                    disabled={isSavingSchoolProfile}
                    className="px-4.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-extrabold text-xs sm:text-sm shadow-sm flex items-center gap-2 transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingSchoolProfile ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Save</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleToggleEditSchoolProfile}
                  className="px-4 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-extrabold text-xs sm:text-sm shadow-sm flex items-center gap-1.5 transition cursor-pointer active:scale-95"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              )}
            </div>
          </div>

          <form id="school-profile-form" onSubmit={handleSaveProfile} className="space-y-5 text-sm">
            {/* General Institution Information Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* School Name */}
              <div>
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  School Name <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    disabled={!isEditingSchoolProfile}
                    maxLength={80}
                    placeholder="e.g. First School or City Public School"
                    value={profileForm.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfileForm((prev) => ({ ...prev, name: val }));
                      const res = validateFullName(val, true);
                      setSchoolProfileErrors((prev) => ({ ...prev, name: val ? res.error : undefined }));
                    }}
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : schoolProfileErrors.name
                        ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
                {schoolProfileErrors.name && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {schoolProfileErrors.name}
                  </p>
                )}
              </div>

              {/* Tagline / Motto */}
              <div>
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  Tagline / Motto
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    disabled={!isEditingSchoolProfile}
                    maxLength={100}
                    placeholder="e.g. Empowering Minds, Shaping Tomorrow"
                    value={profileForm.tagline}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, tagline: e.target.value }))
                    }
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
              </div>

              {/* Full Address */}
              <div className="sm:col-span-2">
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Address <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <div className="absolute top-3 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <textarea
                    required
                    disabled={!isEditingSchoolProfile}
                    rows={2}
                    maxLength={250}
                    placeholder="Full street address..."
                    value={profileForm.address}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, address: e.target.value }))
                    }
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
              </div>

              {/* Contact Phone */}
              <div>
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  Contact Phone <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    type="tel"
                    required
                    disabled={!isEditingSchoolProfile}
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={profileForm.phone}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, phone: sanitizePhoneInput(e.target.value) }))
                    }
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
              </div>

              {/* Contact Email */}
              <div>
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  Contact Email <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    required
                    disabled={!isEditingSchoolProfile}
                    maxLength={60}
                    placeholder="e.g. contact@school.edu"
                    value={profileForm.email}
                    onChange={(e) => {
                      const sanitized = sanitizeEmailInput(e.target.value);
                      setProfileForm((prev) => ({ ...prev, email: sanitized }));
                      const res = validateEmail(sanitized, true);
                      setSchoolProfileErrors((prev) => ({ ...prev, email: sanitized ? res.error : undefined }));
                    }}
                    onBlur={() => {
                      const res = validateEmail(profileForm.email, true);
                      setSchoolProfileErrors((prev) => ({ ...prev, email: res.error }));
                    }}
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : schoolProfileErrors.email
                        ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
                {schoolProfileErrors.email && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {schoolProfileErrors.email}
                  </p>
                )}
              </div>

              {/* Website URL */}
              <div>
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  Website URL
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Layout className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    inputMode="url"
                    disabled={!isEditingSchoolProfile}
                    maxLength={100}
                    placeholder="e.g. www.school.edu or https://school.edu"
                    value={profileForm.website}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfileForm((prev) => ({ ...prev, website: val }));
                      const res = validateWebsiteUrl(val, false);
                      setSchoolProfileErrors((prev) => ({ ...prev, website: val.trim() ? res.error : undefined }));
                    }}
                    onBlur={() => {
                      const res = validateWebsiteUrl(profileForm.website || "", false);
                      setSchoolProfileErrors((prev) => ({ ...prev, website: res.error }));
                    }}
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : schoolProfileErrors.website
                        ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
                {schoolProfileErrors.website && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {schoolProfileErrors.website}
                  </p>
                )}
              </div>

              {/* Principal Name */}
              <div>
                <label className="block font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-300 mb-1.5">
                  Principal Name <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    disabled={!isEditingSchoolProfile}
                    maxLength={60}
                    placeholder="e.g. Shankar Rathod"
                    value={profileForm.principalName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfileForm((prev) => ({
                        ...prev,
                        principalName: val,
                      }));
                      const res = validateFullName(val, true);
                      setSchoolProfileErrors((prev) => ({ ...prev, principalName: val ? res.error : undefined }));
                    }}
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm font-semibold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : schoolProfileErrors.principalName
                        ? "bg-rose-50/30 border-rose-400 text-slate-900 dark:text-white focus:ring-2 focus:ring-rose-500/20"
                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      }`}
                  />
                </div>
                {schoolProfileErrors.principalName && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {schoolProfileErrors.principalName}
                  </p>
                )}
              </div>
            </div>

            {/* Timings & Educational Board Settings */}
            <div className="p-5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/90 dark:border-slate-800 space-y-4">
              <h4 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-brand-600 dark:text-brand-400" /> Operational Timings & Educational Board
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-bold mb-1.5 text-slate-700 dark:text-slate-300">
                    Educational Board <span className="text-rose-500">*</span>
                  </label>
                  <select
                    disabled={!isEditingSchoolProfile}
                    value={profileForm.boardType || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfileForm((prev) => ({ ...prev, boardType: val }));
                      if (val) {
                        setSchoolProfileErrors((prev) => ({ ...prev, boardType: undefined }));
                      }
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl font-bold transition border ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : schoolProfileErrors.boardType
                        ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/20 text-slate-900 dark:text-white"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
                      } ${!profileForm.boardType ? "text-slate-700 dark:text-slate-200" : ""}`}
                  >
                    <option value="" disabled className="text-slate-700 dark:text-slate-200 font-semibold">Select Educational Board</option>
                    <option value="CBSE" className="text-slate-900 dark:text-white">CBSE (Central Board of Secondary Education)</option>
                    <option value="ICSE" className="text-slate-900 dark:text-white">ICSE / CISCE Board</option>
                    <option value="State Board (SSC)" className="text-slate-900 dark:text-white">State Board (SSC / Matriculation)</option>
                    <option value="IB" className="text-slate-900 dark:text-white">IB (International Baccalaureate)</option>
                    <option value="IGCSE" className="text-slate-900 dark:text-white">IGCSE / Cambridge International</option>
                    <option value="Other Board" className="text-slate-900 dark:text-white">Other / Recognized Board</option>
                  </select>
                  {schoolProfileErrors.boardType && (
                    <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                      <span>⚠️</span> {schoolProfileErrors.boardType}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>Staff Check-In Time <span className="text-rose-500">*</span></span>
                    <span className="text-brand-600 dark:text-brand-400 font-bold font-mono">{time24To12(profileForm.staffCheckInTime || "08:30 AM")}</span>
                  </label>
                  <input
                    type="time"
                    disabled={!isEditingSchoolProfile}
                    value={time12To24(profileForm.staffCheckInTime || "08:30 AM")}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        staffCheckInTime: e.target.value ? time24To12(e.target.value) : "08:30 AM",
                      }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-slate-900 dark:text-white outline-none transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus:border-brand-500 cursor-pointer"
                      }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>Staff Check-Out Time <span className="text-rose-500">*</span></span>
                    <span className="text-brand-600 dark:text-brand-400 font-bold font-mono">{time24To12(profileForm.staffCheckOutTime || "05:00 PM")}</span>
                  </label>
                  <input
                    type="time"
                    disabled={!isEditingSchoolProfile}
                    value={time12To24(profileForm.staffCheckOutTime || "05:00 PM")}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        staffCheckOutTime: e.target.value ? time24To12(e.target.value) : "05:00 PM",
                      }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-slate-900 dark:text-white outline-none transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus:border-brand-500 cursor-pointer"
                      }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>School Start Time <span className="text-rose-500">*</span></span>
                    <span className="text-brand-600 dark:text-brand-400 font-bold font-mono">{time24To12(profileForm.schoolStartTime || "08:30 AM")}</span>
                  </label>
                  <input
                    type="time"
                    disabled={!isEditingSchoolProfile}
                    value={time12To24(profileForm.schoolStartTime || "08:30 AM")}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        schoolStartTime: e.target.value ? time24To12(e.target.value) : "08:30 AM",
                      }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-slate-900 dark:text-white outline-none transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus:border-brand-500 cursor-pointer"
                      }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                    <span>School End Time <span className="text-rose-500">*</span></span>
                    <span className="text-brand-600 dark:text-brand-400 font-bold font-mono">{time24To12(profileForm.schoolEndTime || "03:30 PM")}</span>
                  </label>
                  <input
                    type="time"
                    disabled={!isEditingSchoolProfile}
                    value={time12To24(profileForm.schoolEndTime || "03:30 PM")}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        schoolEndTime: e.target.value ? time24To12(e.target.value) : "03:30 PM",
                      }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-slate-900 dark:text-white outline-none transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 focus:border-brand-500 cursor-pointer"
                      }`}
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1.5 text-slate-700 dark:text-slate-300">
                    Late Grace Buffer <span className="text-rose-500">*</span>
                  </label>
                  <select
                    disabled={!isEditingSchoolProfile}
                    value={profileForm.staffGracePeriodMinutes ?? ""}
                    onChange={(e) =>
                      setProfileForm((prev) => ({
                        ...prev,
                        staffGracePeriodMinutes: e.target.value ? parseInt(e.target.value, 10) : ("" as any),
                      }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border font-bold transition ${!isEditingSchoolProfile
                      ? "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200 cursor-not-allowed"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-300 cursor-pointer"
                      }`}
                  >
                    <option value="" disabled>Select Grace Buffer</option>
                    <option value={5}>5 Mins (Strict)</option>
                    <option value={10}>10 Mins Grace</option>
                    <option value={15}>15 Mins Grace (Default)</option>
                    <option value={20}>20 Mins Grace</option>
                    <option value={30}>30 Mins Grace</option>
                  </select>
                </div>
              </div>
            </div>

            {/* School Logo Uploader */}
            <div className={`pt-2 ${!isEditingSchoolProfile ? "opacity-85 pointer-events-none" : ""}`}>
              <SchoolLogoUploader
                value={profileForm.logoUrl || ""}
                onChange={(newLogoUrl) => {
                  setProfileForm((prev) => ({ ...prev, logoUrl: newLogoUrl }));
                }}
              />
            </div>

            {/* Submit / Cancel Actions Footer (when editing) */}
            {isEditingSchoolProfile && (
              <div className="pt-4 border-t border-slate-150 dark:border-slate-800/80 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleToggleEditSchoolProfile}
                  disabled={isSavingSchoolProfile}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer active:scale-95 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSchoolProfile}
                  className="px-6 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-extrabold text-xs sm:text-sm shadow-sm flex items-center gap-2 transition cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSavingSchoolProfile ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Saving Profile...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Save Profile Settings</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB 2: CAMPUS CONFIGURATION */}
      {activeTab === "campus" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" /> Campus &
                Branch Master
              </h3>
            </div>
            <button
              onClick={handleOpenAddCampus}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-sky-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Campus Branch
            </button>
          </div>

          {campuses.length === 0 ? (
            <div className="p-8 text-center glass-card rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
              <Building2 className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No campus branches configured</p>
              <p className="text-xs text-slate-500 mb-3">Add your campus branch to manage branch-specific operations.</p>
              <button
                onClick={handleOpenAddCampus}
                className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Campus Branch
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {campuses.map((campus) => (
                <div
                  key={campus.id}
                  className="glass-card p-5 rounded-3xl space-y-3 border border-slate-200 dark:border-slate-800 relative group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[10px] text-sky-700 bg-sky-50 dark:text-sky-300 dark:bg-sky-950/80 border border-sky-200/80 dark:border-sky-800/60 px-2.5 py-0.5 rounded-md">
                      {campus.code}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${campus.status === "Active"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : campus.status === "Inactive"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          : campus.status === "Closed"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                            : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                    >
                      {campus.status}
                    </span>
                  </div>

                  <h4 className="font-extrabold text-base text-slate-900 dark:text-white">
                    {campus.name}
                  </h4>

                  <div className="space-y-1.5 text-xs text-slate-500">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className={campus.address?.trim() ? "" : "italic text-slate-400"}>
                        {campus.address?.trim() || "Address not specified"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className={campus.phone?.trim() ? "" : "italic text-slate-400"}>
                        {campus.phone?.trim() || "Not provided"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className={campus.email?.trim() ? "" : "italic text-slate-400"}>
                        {campus.email?.trim() || "Not provided"}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                    <button
                      onClick={() => handleOpenEditCampus(campus)}
                      className="p-1.5 text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeletingCampus(campus)}
                      className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ACADEMIC YEAR CONFIGURATION */}
      {activeTab === "academic-year" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-sky-600" /> Academic Year
                Master & Sessions
              </h3>
            </div>
            <button
              onClick={handleOpenAddAY}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Academic Year
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredAcademicYears.map((ay) => {
              const isPastEnd = Boolean(
                ay.endDate && new Date(ay.endDate) < new Date(new Date().setHours(0, 0, 0, 0))
              );
              const displayStatus =
                ay.status === "Active"
                  ? "Active"
                  : ay.status === "Closed" || isPastEnd
                    ? "Closed"
                    : "Upcoming";

              return (
                <div
                  key={ay.id}
                  className="glass-card p-5 rounded-3xl space-y-3 border border-slate-200 dark:border-slate-800 relative"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[10px] text-sky-600 bg-sky-50 dark:bg-sky-950 px-2 py-0.5 rounded-md">
                      {formatAcademicYear(ay.academicYear) || ay.academicYear || (ay as any).academicYearName || '—'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${displayStatus === "Active"
                        ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800"
                        : displayStatus === "Closed"
                          ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-800"
                          : "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/80 dark:text-indigo-300 dark:border-indigo-800"
                        }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${displayStatus === "Active"
                          ? "bg-emerald-600 dark:bg-emerald-400"
                          : displayStatus === "Closed"
                            ? "bg-rose-600 dark:bg-rose-400"
                            : "bg-indigo-600 dark:bg-indigo-400"
                          }`}
                      />
                      {displayStatus}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <p>
                      Start Date:{" "}
                      <strong>{formatDateDDMMYYYY(ay.startDate)}</strong>
                    </p>
                    <p>
                      End Date: <strong>{formatDateDDMMYYYY(ay.endDate)}</strong>
                    </p>
                    {ay.description && (
                      <p className="text-slate-400 text-[11px]">
                        {ay.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    {ay.status === "Active" ? (
                      <span className="text-[11px] font-black text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Current Active
                        Session
                      </span>
                    ) : ay.status === "Closed" || (ay.endDate && new Date(ay.endDate) < new Date(new Date().setHours(0, 0, 0, 0))) ? (
                      <span
                        className="text-xs font-bold text-slate-400 dark:text-slate-500 flex items-center gap-1"
                        title="Completed academic year cannot be set as active session"
                      >
                        <Lock className="w-3.5 h-3.5 text-slate-400" /> Completed Session
                      </span>
                    ) : (
                      <button
                        onClick={() => handleSetActiveSession(ay)}
                        className="text-xs font-bold text-emerald-600 hover:text-emerald-500 cursor-pointer"
                      >
                        Set as Active Session
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEditAY(ay)}
                        className="p-1.5 text-slate-500 hover:text-sky-600 rounded-lg"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingAY(ay)}
                        className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: CERTIFICATES SETTINGS (NEW CERTIFICATE MODULE CONFIGURATION) */}
      {activeTab === "certificates" && <CertificateSettingsTab />}

      {/* TAB 4.2: GLOBAL ID CARD DESIGNER (STUDENTS & STAFF) */}
      {activeTab === "id-cards" && <IdCardSettingsTab />}

      {/* TAB 4.5: AUTOMATED ID & SERIAL NUMBER SEQUENCE SETTINGS (EXACT DESIGN MATCH) */}
      {activeTab === "automated-ids" && (
        <div className="space-y-5 animate-in fade-in">
          {/* Top Banner Header Card */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-100 dark:border-sky-900/50 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Automated ID & Serial Number Sequence Settings
                </h3>
              </div>
            </div>
          </div>

          {/* 2 Cards Per Row Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Card 1: Student ID */}
            <div className={`group relative p-6 rounded-2xl bg-white dark:bg-slate-900 border transition-all duration-300 ease-out space-y-4 ${editingIdCards.student
              ? "ring-2 ring-sky-500/30 border-sky-400 dark:border-sky-500 shadow-md shadow-sky-500/10"
              : "border-slate-200 dark:border-slate-800 shadow-xs"
              }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-100 dark:border-sky-900/40 group-hover:scale-110 transition-transform duration-200">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 dark:text-white text-base">Student ID</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Automatic serial format for student enrollment</p>
                  </div>
                </div>
                <div>
                  {!editingIdCards.student ? (
                    <button
                      type="button"
                      onClick={() => handleStartEditIdCard('student')}
                      className="p-2 rounded-xl text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-transparent hover:border-sky-200 dark:hover:border-sky-800 transition cursor-pointer"
                      title="Edit Student ID format"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCancelEditIdCard('student')}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveIdCard('student', 'Student ID')}
                        className="p-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white shadow-xs transition cursor-pointer"
                        title="Save changes"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Black Live Preview Box */}
              <div className="py-4 px-4 rounded-xl bg-slate-950 text-center shadow-inner space-y-1 border border-slate-800/80 group-hover:border-sky-500/40 transition-colors duration-200">
                <p className="text-[10px] uppercase tracking-widest font-extrabold text-slate-400">LIVE PREVIEW</p>
                <p className="font-mono text-lg font-black text-sky-400 tracking-wider">
                  {buildPreviewId(idForm.studentIdPrefix, idForm.studentIdStartNo, idForm.studentIdPadding, idForm.studentIdIncludeYear, idForm.studentIdSeparator, idForm.studentIdPosition, 'STU')}
                </p>
              </div>

              {/* Form Controls */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">ID Prefix</label>
                    <input
                      type="text"
                      disabled={!editingIdCards.student}
                      placeholder="e.g. STU"
                      value={idForm.studentIdPrefix || ""}
                      onChange={e => {
                        const next = { ...idForm, studentIdPrefix: e.target.value.toUpperCase() };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.student
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Tag Placement</label>
                    <select
                      disabled={!editingIdCards.student}
                      value={idForm.studentIdPosition || ""}
                      onChange={e => {
                        const next = { ...idForm, studentIdPosition: e.target.value as any };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.student
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Tag Placement</option>
                      <option value="start">Start (Prefix - Year - Number)</option>
                      <option value="middle">Middle (Year - Prefix - Number)</option>
                      <option value="end">End (Year - Number - Prefix)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Starting Number</label>
                    <input
                      type="number"
                      disabled={!editingIdCards.student}
                      placeholder="e.g. 1"
                      value={idForm.studentIdStartNo || ""}
                      onChange={e => {
                        const val = e.target.value ? Number(e.target.value) : ("" as any);
                        const next = { ...idForm, studentIdStartNo: val };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.student
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Digit Padding</label>
                    <select
                      disabled={!editingIdCards.student}
                      value={idForm.studentIdPadding || ""}
                      onChange={e => {
                        const next = { ...idForm, studentIdPadding: e.target.value ? Number(e.target.value) : ("" as any) };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.student
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Digit Padding</option>
                      <option value={3}>3 Digits (001)</option>
                      <option value={4}>4 Digits (0001)</option>
                      <option value={5}>5 Digits (00001)</option>
                      <option value={6}>6 Digits (000001)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Separator Symbol</label>
                    <select
                      disabled={!editingIdCards.student}
                      value={idForm.studentIdSeparator ?? ""}
                      onChange={e => {
                        const next = { ...idForm, studentIdSeparator: e.target.value };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.student
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Separator Symbol</option>
                      <option value="-">Hyphen (-)</option>
                      <option value="/">Forward Slash (/)</option>
                      <option value=".">Dot (.)</option>
                      <option value="_">Underscore (_)</option>
                      <option value="none">None (No Separator)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Include Year</label>
                    <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.student
                      ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                      }`}>
                      <input
                        type="checkbox"
                        disabled={!editingIdCards.student}
                        checked={idForm.studentIdIncludeYear}
                        onChange={e => {
                          const next = { ...idForm, studentIdIncludeYear: e.target.checked };
                          setIdForm(next);
                          saveIdSequenceSettings(next);
                        }}
                        className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500/20 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span>Include Current Year</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Teaching Staff ID */}
            <div className={`group relative p-6 rounded-2xl bg-white dark:bg-slate-900 border transition-all duration-300 ease-out space-y-4 ${editingIdCards.teaching
              ? "ring-2 ring-indigo-500/30 border-indigo-400 dark:border-indigo-500 shadow-md shadow-indigo-500/10"
              : "border-slate-200 dark:border-slate-800 shadow-xs"
              }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100 dark:border-indigo-900/40 group-hover:scale-110 transition-transform duration-200">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 dark:text-white text-base">Teaching Staff ID</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Automatic serial format for faculty & teachers</p>
                  </div>
                </div>
                <div>
                  {!editingIdCards.teaching ? (
                    <button
                      type="button"
                      onClick={() => handleStartEditIdCard('teaching')}
                      className="p-2 rounded-xl text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800 transition cursor-pointer"
                      title="Edit Teaching Staff ID format"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCancelEditIdCard('teaching')}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveIdCard('teaching', 'Teaching Staff ID')}
                        className="p-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition cursor-pointer"
                        title="Save changes"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Black Live Preview Box */}
              <div className="py-4 px-4 rounded-xl bg-slate-950 text-center shadow-inner space-y-1 border border-slate-800/80 group-hover:border-indigo-500/40 transition-colors duration-200">
                <p className="text-[10px] uppercase tracking-widest font-extrabold text-slate-400">LIVE PREVIEW</p>
                <p className="font-mono text-lg font-black text-indigo-400 tracking-wider">
                  {buildPreviewId(idForm.teachingIdPrefix, idForm.teachingIdStartNo, idForm.teachingIdPadding, idForm.teachingIdIncludeYear, idForm.teachingIdSeparator, idForm.teachingIdPosition, 'TCH')}
                </p>
              </div>

              {/* Form Controls */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">ID Prefix</label>
                    <input
                      type="text"
                      disabled={!editingIdCards.teaching}
                      placeholder="e.g. TCH"
                      value={idForm.teachingIdPrefix || ""}
                      onChange={e => {
                        const next = { ...idForm, teachingIdPrefix: e.target.value.toUpperCase() };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.teaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Tag Placement</label>
                    <select
                      disabled={!editingIdCards.teaching}
                      value={idForm.teachingIdPosition || ""}
                      onChange={e => {
                        const next = { ...idForm, teachingIdPosition: e.target.value as any };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.teaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Tag Placement</option>
                      <option value="start">Start (Prefix - Year - Number)</option>
                      <option value="middle">Middle (Year - Prefix - Number)</option>
                      <option value="end">End (Year - Number - Prefix)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Starting Number</label>
                    <input
                      type="number"
                      disabled={!editingIdCards.teaching}
                      placeholder="e.g. 1"
                      value={idForm.teachingIdStartNo || ""}
                      onChange={e => {
                        const val = e.target.value ? Number(e.target.value) : ("" as any);
                        const next = { ...idForm, teachingIdStartNo: val };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.teaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Digit Padding</label>
                    <select
                      disabled={!editingIdCards.teaching}
                      value={idForm.teachingIdPadding || ""}
                      onChange={e => {
                        const next = { ...idForm, teachingIdPadding: e.target.value ? Number(e.target.value) : ("" as any) };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.teaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Digit Padding</option>
                      <option value={3}>3 Digits (001)</option>
                      <option value={4}>4 Digits (0001)</option>
                      <option value={5}>5 Digits (00001)</option>
                      <option value={6}>6 Digits (000001)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Separator Symbol</label>
                    <select
                      disabled={!editingIdCards.teaching}
                      value={idForm.teachingIdSeparator ?? ""}
                      onChange={e => {
                        const next = { ...idForm, teachingIdSeparator: e.target.value };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.teaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Separator Symbol</option>
                      <option value="-">Hyphen (-)</option>
                      <option value="/">Forward Slash (/)</option>
                      <option value=".">Dot (.)</option>
                      <option value="_">Underscore (_)</option>
                      <option value="none">None (No Separator)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Include Year</label>
                    <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.teaching
                      ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                      }`}>
                      <input
                        type="checkbox"
                        disabled={!editingIdCards.teaching}
                        checked={idForm.teachingIdIncludeYear}
                        onChange={e => {
                          const next = { ...idForm, teachingIdIncludeYear: e.target.checked };
                          setIdForm(next);
                          saveIdSequenceSettings(next);
                        }}
                        className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500/20 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span>Include Current Year</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 3: Non-Teaching Staff ID */}
            <div className={`group relative p-6 rounded-2xl bg-white dark:bg-slate-900 border transition-all duration-300 ease-out space-y-4 ${editingIdCards.nonTeaching
              ? "ring-2 ring-fuchsia-500/30 border-fuchsia-400 dark:border-fuchsia-500 shadow-md shadow-fuchsia-500/10"
              : "border-slate-200 dark:border-slate-800 shadow-xs"
              }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-600 dark:text-fuchsia-400 flex items-center justify-center border border-fuchsia-100 dark:border-fuchsia-900/40 group-hover:scale-110 transition-transform duration-200">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 dark:text-white text-base">Non-Teaching Staff ID</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Automatic serial format for administrative & support staff</p>
                  </div>
                </div>
                <div>
                  {!editingIdCards.nonTeaching ? (
                    <button
                      type="button"
                      onClick={() => handleStartEditIdCard('nonTeaching')}
                      className="p-2 rounded-xl text-slate-500 hover:text-fuchsia-600 hover:bg-fuchsia-50 dark:hover:bg-fuchsia-950/50 border border-transparent hover:border-fuchsia-200 dark:hover:border-fuchsia-800 transition cursor-pointer"
                      title="Edit Non-Teaching Staff ID format"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCancelEditIdCard('nonTeaching')}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveIdCard('nonTeaching', 'Non-Teaching Staff ID')}
                        className="p-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white shadow-xs transition cursor-pointer"
                        title="Save changes"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Black Live Preview Box */}
              <div className="py-4 px-4 rounded-xl bg-slate-950 text-center shadow-inner space-y-1 border border-slate-800/80 group-hover:border-fuchsia-500/40 transition-colors duration-200">
                <p className="text-[10px] uppercase tracking-widest font-extrabold text-slate-400">LIVE PREVIEW</p>
                <p className="font-mono text-lg font-black text-fuchsia-400 tracking-wider">
                  {buildPreviewId(idForm.nonTeachingIdPrefix, idForm.nonTeachingIdStartNo, idForm.nonTeachingIdPadding, idForm.nonTeachingIdIncludeYear, idForm.nonTeachingIdSeparator, idForm.nonTeachingIdPosition, 'NTS')}
                </p>
              </div>

              {/* Form Controls */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">ID Prefix</label>
                    <input
                      type="text"
                      disabled={!editingIdCards.nonTeaching}
                      placeholder="e.g. NTS"
                      value={idForm.nonTeachingIdPrefix || ""}
                      onChange={e => {
                        const next = { ...idForm, nonTeachingIdPrefix: e.target.value.toUpperCase() };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.nonTeaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Tag Placement</label>
                    <select
                      disabled={!editingIdCards.nonTeaching}
                      value={idForm.nonTeachingIdPosition || ""}
                      onChange={e => {
                        const next = { ...idForm, nonTeachingIdPosition: e.target.value as any };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.nonTeaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Tag Placement</option>
                      <option value="start">Start (Prefix - Year - Number)</option>
                      <option value="middle">Middle (Year - Prefix - Number)</option>
                      <option value="end">End (Year - Number - Prefix)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Starting Number</label>
                    <input
                      type="number"
                      disabled={!editingIdCards.nonTeaching}
                      placeholder="e.g. 1"
                      value={idForm.nonTeachingIdStartNo || ""}
                      onChange={e => {
                        const val = e.target.value ? Number(e.target.value) : ("" as any);
                        const next = { ...idForm, nonTeachingIdStartNo: val };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.nonTeaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Digit Padding</label>
                    <select
                      disabled={!editingIdCards.nonTeaching}
                      value={idForm.nonTeachingIdPadding || ""}
                      onChange={e => {
                        const next = { ...idForm, nonTeachingIdPadding: e.target.value ? Number(e.target.value) : ("" as any) };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.nonTeaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Digit Padding</option>
                      <option value={3}>3 Digits (001)</option>
                      <option value={4}>4 Digits (0001)</option>
                      <option value={5}>5 Digits (00001)</option>
                      <option value={6}>6 Digits (000001)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Separator Symbol</label>
                    <select
                      disabled={!editingIdCards.nonTeaching}
                      value={idForm.nonTeachingIdSeparator ?? ""}
                      onChange={e => {
                        const next = { ...idForm, nonTeachingIdSeparator: e.target.value };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.nonTeaching
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Separator Symbol</option>
                      <option value="-">Hyphen (-)</option>
                      <option value="/">Forward Slash (/)</option>
                      <option value=".">Dot (.)</option>
                      <option value="_">Underscore (_)</option>
                      <option value="none">None (No Separator)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Include Year</label>
                    <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.nonTeaching
                      ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                      }`}>
                      <input
                        type="checkbox"
                        disabled={!editingIdCards.nonTeaching}
                        checked={idForm.nonTeachingIdIncludeYear}
                        onChange={e => {
                          const next = { ...idForm, nonTeachingIdIncludeYear: e.target.checked };
                          setIdForm(next);
                          saveIdSequenceSettings(next);
                        }}
                        className="w-4 h-4 rounded text-fuchsia-600 focus:ring-fuchsia-500/20 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span>Include Current Year</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 4: Admission No */}
            <div className={`group relative p-6 rounded-2xl bg-white dark:bg-slate-900 border transition-all duration-300 ease-out space-y-4 ${editingIdCards.admission
              ? "ring-2 ring-emerald-500/30 border-emerald-400 dark:border-emerald-500 shadow-md shadow-emerald-500/10"
              : "border-slate-200 dark:border-slate-800 shadow-xs"
              }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-100 dark:border-emerald-900/40 group-hover:scale-110 transition-transform duration-200">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 dark:text-white text-base">Admission Number</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Automatic serial format for new student admissions</p>
                  </div>
                </div>
                <div>
                  {!editingIdCards.admission ? (
                    <button
                      type="button"
                      onClick={() => handleStartEditIdCard('admission')}
                      className="p-2 rounded-xl text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-transparent hover:border-emerald-200 dark:hover:border-emerald-800 transition cursor-pointer"
                      title="Edit Admission Number format"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCancelEditIdCard('admission')}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveIdCard('admission', 'Admission Number')}
                        className="p-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs transition cursor-pointer"
                        title="Save changes"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Black Live Preview Box */}
              <div className="py-4 px-4 rounded-xl bg-slate-950 text-center shadow-inner space-y-1 border border-slate-800/80 group-hover:border-emerald-500/40 transition-colors duration-200">
                <p className="text-[10px] uppercase tracking-widest font-extrabold text-slate-400">LIVE PREVIEW</p>
                <p className="font-mono text-lg font-black text-emerald-400 tracking-wider">
                  {buildPreviewId(idForm.admissionNoPrefix, idForm.admissionNoStartNo, idForm.admissionNoPadding, idForm.admissionNoIncludeYear, idForm.admissionNoSeparator, idForm.admissionNoPosition, 'ADM')}
                </p>
              </div>

              {/* Form Controls */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Admission Prefix</label>
                    <input
                      type="text"
                      disabled={!editingIdCards.admission}
                      placeholder="e.g. ADM"
                      value={idForm.admissionNoPrefix || ""}
                      onChange={e => {
                        const next = { ...idForm, admissionNoPrefix: e.target.value.toUpperCase() };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.admission
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Tag Placement</label>
                    <select
                      disabled={!editingIdCards.admission}
                      value={idForm.admissionNoPosition || ""}
                      onChange={e => {
                        const next = { ...idForm, admissionNoPosition: e.target.value as any };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.admission
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Tag Placement</option>
                      <option value="start">Start (Prefix - Year - Number)</option>
                      <option value="middle">Middle (Year - Prefix - Number)</option>
                      <option value="end">End (Year - Number - Prefix)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Starting Number</label>
                    <input
                      type="number"
                      disabled={!editingIdCards.admission}
                      placeholder="e.g. 1"
                      value={idForm.admissionNoStartNo || ""}
                      onChange={e => {
                        const val = e.target.value ? Number(e.target.value) : ("" as any);
                        const next = { ...idForm, admissionNoStartNo: val };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs transition ${!editingIdCards.admission
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 hover:border-slate-300 dark:hover:border-slate-600"
                        }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Digit Padding</label>
                    <select
                      disabled={!editingIdCards.admission}
                      value={idForm.admissionNoPadding || ""}
                      onChange={e => {
                        const next = { ...idForm, admissionNoPadding: e.target.value ? Number(e.target.value) : ("" as any) };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.admission
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Digit Padding</option>
                      <option value={3}>3 Digits (001)</option>
                      <option value={4}>4 Digits (0001)</option>
                      <option value={5}>5 Digits (00001)</option>
                      <option value={6}>6 Digits (000001)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Separator Symbol</label>
                    <select
                      disabled={!editingIdCards.admission}
                      value={idForm.admissionNoSeparator ?? ""}
                      onChange={e => {
                        const next = { ...idForm, admissionNoSeparator: e.target.value };
                        setIdForm(next);
                        saveIdSequenceSettings(next);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.admission
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                        : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                        }`}
                    >
                      <option value="" disabled>Select Separator Symbol</option>
                      <option value="-">Hyphen (-)</option>
                      <option value="/">Forward Slash (/)</option>
                      <option value=".">Dot (.)</option>
                      <option value="_">Underscore (_)</option>
                      <option value="none">None (No Separator)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">Include Year</label>
                    <label className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-semibold text-xs transition ${!editingIdCards.admission
                      ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed select-none"
                      : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                      }`}>
                      <input
                        type="checkbox"
                        disabled={!editingIdCards.admission}
                        checked={idForm.admissionNoIncludeYear}
                        onChange={e => {
                          const next = { ...idForm, admissionNoIncludeYear: e.target.checked };
                          setIdForm(next);
                          saveIdSequenceSettings(next);
                        }}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500/20 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span>Include Current Year</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>


        </div>
      )}

      {/* TAB 5: BACKUP & RESTORE */}
      {activeTab === "backup" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Header Status Card */}
          <div className="bg-white/80 dark:bg-slate-900/80 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm backdrop-blur-md">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="p-3 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-2xl border border-emerald-500/20 shadow-xs">
                  <Database className="w-6 h-6 stroke-[2]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Institutional Database Backup & Disaster Recovery
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300/40 dark:border-emerald-800/40">
                      Live MySQL
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed font-medium">
                    Create point-in-time database snapshots, download complete institutional offline JSON archives, and restore historical recovery points with atomic transactional safety.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start md:self-auto">
                <button
                  onClick={loadBackupData}
                  disabled={backupLoading}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-2 transition-all shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${backupLoading ? "animate-spin text-brand-500" : ""}`} />
                  <span>Refresh Status</span>
                </button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-xs">
              <div className="bg-slate-50/80 dark:bg-slate-800/50 p-3 rounded-2xl border border-slate-200/50 dark:border-slate-700/50">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Total Database Entities</span>
                <span className="text-lg font-black text-slate-900 dark:text-white mt-0.5 block">
                  {backupStatus?.totalRecords ?? 0}
                </span>
              </div>
              <div className="bg-slate-50/80 dark:bg-slate-800/50 p-3 rounded-2xl border border-slate-200/50 dark:border-slate-700/50">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Database Engine</span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 block">
                  {backupStatus?.databaseEngine ?? "MySQL 8.0"}
                </span>
              </div>
              <div className="bg-slate-50/80 dark:bg-slate-800/50 p-3 rounded-2xl border border-slate-200/50 dark:border-slate-700/50">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Server Snapshots</span>
                <span className="text-lg font-black text-slate-900 dark:text-white mt-0.5 block">
                  {snapshots.length}
                </span>
              </div>
              <div className="bg-slate-50/80 dark:bg-slate-800/50 p-3 rounded-2xl border border-slate-200/50 dark:border-slate-700/50">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Last Backup Taken</span>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 mt-1 block truncate">
                  {backupStatus?.lastBackupDate ? formatToIndianDateTime(backupStatus.lastBackupDate) : "Never"}
                </span>
              </div>
            </div>
          </div>

          {/* Backup Action Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Direct JSON Export */}
            <div className="glass-card p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between shadow-xs">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl">
                    <Download className="w-5 h-5 stroke-[2]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      Download Offline JSON Backup
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      Direct client-side download to your local machine
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pt-1">
                  Exports a complete structured JSON archive including active students, staff profiles, classes, curriculum subjects, fee structures, campus records, and institutional configurations.
                </p>
              </div>

              <div className="pt-4 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 mt-4">
                <span className="text-[11px] text-slate-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  Format: .json archive
                </span>
                <button
                  onClick={handleDirectExport}
                  disabled={isExporting}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Download className={`w-4 h-4 ${isExporting ? "animate-bounce" : ""}`} />
                  <span>{isExporting ? "Generating Backup..." : "Download JSON Backup"}</span>
                </button>
              </div>
            </div>

            {/* Card 2: Server Snapshot */}
            <div className="glass-card p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between shadow-xs">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 bg-brand-500/10 text-brand-600 dark:text-brand-400 rounded-xl">
                    <HardDrive className="w-5 h-5 stroke-[2]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      Create Server Storage Snapshot
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      Store instant recovery image in server vault
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pt-1">
                  Generates an immutable, timestamped recovery snapshot and safely deposits it in the server backup vault. Enables immediate 1-click restore without requiring file re-uploads.
                </p>
              </div>

              <div className="pt-4 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 mt-4">
                <span className="text-[11px] text-slate-400 font-semibold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-brand-500" />
                  Audit log recorded
                </span>
                <button
                  onClick={handleCreateServerSnapshot}
                  disabled={isCreatingSnapshot}
                  className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-md shadow-brand-600/20 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                >
                  <HardDrive className={`w-4 h-4 ${isCreatingSnapshot ? "animate-spin" : ""}`} />
                  <span>{isCreatingSnapshot ? "Creating Snapshot..." : "Create Server Snapshot"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Database Module Coverage Grid */}
          {backupStatus && backupStatus.modules && (
            <div className="glass-card p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-brand-500" />
                    Database Entities Included in Backup
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-medium">
                    Real-time entity coverage synchronized across institutional modules
                  </p>
                </div>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200/50">
                  {backupStatus.modules.length} Modules Covered
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                {backupStatus.modules.map((m, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/60 space-y-1 hover:border-brand-500/30 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                        {m.module}
                      </span>
                      <span className="text-xs font-black px-2 py-0.5 rounded-full bg-slate-200/60 dark:bg-slate-700/60 text-slate-900 dark:text-white">
                        {m.count}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                      {m.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Restore & Disaster Recovery Card */}
          <div className="glass-card p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl border border-amber-500/20">
                <UploadCloud className="w-6 h-6 stroke-[2]" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Restore & Recover System Data
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Upload a previously exported .json backup archive to synchronize database state
                </p>
              </div>
            </div>

            {/* File Upload Box */}
            <div className="p-4 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 hover:border-brand-500/50 transition-colors">
              <input
                ref={backupFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelected}
                className="hidden"
                id="backup-file-upload-input"
              />

              {!selectedRestoreFile ? (
                <label
                  htmlFor="backup-file-upload-input"
                  className="flex flex-col items-center justify-center py-6 cursor-pointer space-y-2 text-center"
                >
                  <div className="p-3 rounded-2xl bg-white dark:bg-slate-800 shadow-sm text-slate-500">
                    <FileText className="w-6 h-6 text-brand-500" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-brand-600 dark:text-brand-400 hover:underline">
                      Click to choose a JSON backup file
                    </span>
                    <span className="text-xs text-slate-500"> or drag and drop</span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Supports valid SMS export JSON archives up to 50MB
                  </p>
                </label>
              ) : (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600">
                      <FileCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">
                        {selectedRestoreFile.name}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono font-medium">
                        {(selectedRestoreFile.size / 1024).toFixed(1)} KB • Ready for validation & restore
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      onClick={() => {
                        setSelectedRestoreFile(null);
                        if (backupFileInputRef.current) backupFileInputRef.current.value = "";
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleInitiateFileRestore}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-md shadow-amber-600/20 flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      <span>Proceed to Restore</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Last Restore Result Banner */}
            {lastRestoreResult && (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    {lastRestoreResult.message}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    {lastRestoreResult.restoredAt}
                  </span>
                </div>
                {lastRestoreResult.moduleCounts && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {Object.entries(lastRestoreResult.moduleCounts).map(([mod, cnt]) => (
                      <span
                        key={mod}
                        className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-900/60 font-semibold text-[10px] text-emerald-700 dark:text-emerald-300 border border-emerald-300/40"
                      >
                        {mod}: {cnt}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Server Snapshots History Table */}
          <div className="glass-card rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-0">
            <div className="p-4 border-b border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Server Backup Snapshots History
                </h3>
              </div>
              <span className="text-xs text-slate-500 font-semibold">
                {snapshots.length} Available Snapshots
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200/60 dark:border-slate-800/60">
                    <th className="py-3 px-4 text-left">Snapshot File</th>
                    <th className="py-3 px-4 text-center align-middle whitespace-nowrap">Created At</th>
                    <th className="py-3 px-4 text-center align-middle whitespace-nowrap">Size</th>
                    <th className="py-3 px-4 text-center align-middle whitespace-nowrap">Created By</th>
                    <th className="py-3 px-4 text-center align-middle whitespace-nowrap">Total Entities</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                  {snapshotsLoading && snapshots.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <LoadingSpinner size="sm" text="Loading..." />
                        </div>
                      </td>
                    </tr>
                  ) : snapshots.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-1.5">
                          <HardDrive className="w-6 h-6 text-slate-300 dark:text-slate-600" />
                          <span className="font-semibold text-slate-600 dark:text-slate-300">No snapshots saved on server yet</span>
                          <span className="text-[11px] text-slate-400">Click "Create Server Snapshot" above to deposit your first recovery point.</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    snapshots.map((s) => (
                      <tr key={s.fileName} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Database className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate max-w-xs">{s.fileName}</span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap text-center align-middle">
                          {formatToIndianDateTime(s.createdAt || s.createdAtFormatted)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 text-center align-middle">
                          {s.fileSizeFormatted}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-800 dark:text-slate-200 text-center align-middle">
                          {s.createdBy}
                        </td>
                        <td className="py-3 px-4 text-center align-middle">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 inline-block">
                            {s.totalRecords}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => handleDownloadSnapshot(s.fileName)}
                              title="Download to PC"
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-[11px] flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </button>
                            <button
                              onClick={() => handleInitiateSnapshotRestore(s.fileName)}
                              title="Restore Database from this Snapshot"
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] flex items-center gap-1 shadow-xs"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Restore</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Restore Confirmation Modal */}
          <ConfirmModal
            isOpen={isRestoreModalOpen}
            onClose={() => setIsRestoreModalOpen(false)}
            onCancel={() => setIsRestoreModalOpen(false)}
            onConfirm={handleExecuteRestore}
            isLoading={isRestoring}
            variant="warning"
            title="Confirm Database Restoration"
            subtitle="Atomic Synchronization & Recovery Process"
            confirmLabel="Confirm & Restore Database"
            message={
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 leading-relaxed">
                  <strong>Notice:</strong> This action will synchronize and update the live institutional database records (Settings, Classes, Students, Staff, and Fees) with the data stored in this backup archive.
                </div>
                <div className="bg-slate-100 dark:bg-slate-800/80 p-3 rounded-xl font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  <div className="font-bold text-slate-500 mb-1">Target Backup Source:</div>
                  <div>{selectedRestoreFile ? selectedRestoreFile.name : restoreTargetSnapshot}</div>
                </div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">
                  The operation is executed inside an atomic database transaction. If any error occurs, all changes will be safely rolled back automatically.
                </p>
              </div>
            }
          />
        </div>
      )}

      {/* TAB 6: SYSTEM AUDIT LOGS */}
      {activeTab === "audit" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Top Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white/70 dark:bg-slate-900/70 p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 backdrop-blur-md shadow-sm">
            <div className="flex items-start sm:items-center gap-3 flex-1">
              <div className="flex-1 sm:max-w-md">
                <ValidatedSearchInput
                  value={auditSearchTerm}
                  onChange={setAuditSearchTerm}
                  onErrorChange={setAuditSearchError}
                  placeholder="Search audit actions, users, or details..."
                  maxLength={50}
                  className="w-full"
                />
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60 whitespace-nowrap mt-1 sm:mt-0">
                {displayedAuditLogs.length} Events
              </span>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                onClick={loadAuditLogs}
                disabled={auditLoading}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-2 transition-all shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? "animate-spin text-brand-500" : ""}`} />
                <span>Refresh Logs</span>
              </button>
            </div>
          </div>

          {/* Table Container */}
          <div className="glass-card rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200/60 dark:border-slate-800/60">
                    <th className="py-3.5 px-4 text-center align-middle whitespace-nowrap">Timestamp</th>
                    <th className="py-3.5 px-4 text-center align-middle whitespace-nowrap">User</th>
                    <th className="py-3.5 px-4 text-center align-middle whitespace-nowrap">Action</th>
                    <th className="py-3.5 px-4 text-center align-middle whitespace-nowrap">Details</th>
                    <th className="py-3.5 px-4 text-center align-middle whitespace-nowrap">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                  {auditLoading && displayedAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <LoadingSpinner size="md" text="Loading..." />
                        </div>
                      </td>
                    </tr>
                  ) : displayedAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600 stroke-[1.5]" />
                          <span className="text-sm font-bold text-slate-600 dark:text-slate-300">
                            {auditSearchTerm ? "No audit records matching search filter" : "No audit activity recorded yet"}
                          </span>
                          <p className="text-xs text-slate-400 max-w-sm">
                            {auditSearchTerm
                              ? "Try clearing your search query to see all logged system events."
                              : "Administrative actions, security checkpoints, and system updates will be logged here automatically."}
                          </p>
                          {auditSearchTerm && (
                            <button
                              onClick={() => setAuditSearchTerm("")}
                              className="mt-2 px-3 py-1.5 rounded-lg text-xs font-bold text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/30 transition-colors"
                            >
                              Clear Search Filter
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedAuditLogs.map((log: any, idx: number) => (
                      <tr
                        key={log.id || log.auditLogId || `audit-${idx}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap text-center align-middle">
                          {formatToIndianDateTime(log.timestamp)}
                        </td>
                        <td className="py-3 px-4 text-center align-middle">
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {log.userName || "Administrator"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${(log.userRole || "").toLowerCase().includes("super")
                                ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                                : (log.userRole || "").toLowerCase().includes("admin")
                                  ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                                  : (log.userRole || "").toLowerCase().includes("teacher")
                                    ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                            >
                              {log.userRole || "Admin"}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-brand-600 dark:text-brand-400 font-semibold text-center align-middle whitespace-nowrap">
                          <span className="inline-block px-2.5 py-1 rounded-lg bg-brand-50/70 dark:bg-brand-950/30 border border-brand-500/20 text-brand-700 dark:text-brand-300">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-md text-center align-middle">
                          <div className="max-w-md mx-auto text-center">
                            {log.details}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center align-middle whitespace-nowrap">
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded bg-slate-100/70 dark:bg-slate-800/70 border border-slate-200/50 dark:border-slate-700/50 inline-block">
                            {log.ipAddress || "127.0.0.1"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {displayedAuditLogs.length > 0 && (
              <div className="p-4 bg-white/50 dark:bg-slate-900/50 border-t border-slate-200/80 dark:border-slate-800">
                <Pagination
                  currentPage={auditPage}
                  totalItems={displayedAuditLogs.length}
                  pageSize={auditPageSize}
                  onPageChange={setAuditPage}
                  onItemsPerPageChange={(newSize) => {
                    setAuditPageSize(newSize);
                    setAuditPage(1);
                  }}
                  itemsPerPageOptions={[25, 50, 100]}
                  label="events"
                  className="border-t-0 pt-0"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Campus Modal */}
      {isCampusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {editingCampus ? "Edit Campus Branch" : "Add Campus Branch"}
              </h3>
              <button
                onClick={() => setIsCampusModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCampus} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Campus Name{" "}
                  <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  placeholder="e.g. North Branch"
                  value={campusForm.name}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const autoCode = !isCodeManuallyEdited && !editingCampus ? generateCampusCode(raw) : campusForm.code;
                    setCampusForm((prev) => ({ ...prev, name: raw, code: autoCode }));
                    if (raw.trim()) {
                      const res = validateCampusName(raw, true);
                      const isDup = campuses.some(
                        (c) => c.name.trim().toLowerCase() === raw.trim().toLowerCase() && c.id !== editingCampus?.id
                      );
                      setCampusErrors((prev) => ({
                        ...prev,
                        name: isDup ? "Campus name already exists." : res.error,
                      }));
                    } else if (campusErrors.name) {
                      setCampusErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  onBlur={() => {
                    const trimmed = campusForm.name.trim();
                    const val = formatTitleCase(trimmed);
                    if (val) {
                      const autoCode = !isCodeManuallyEdited && !editingCampus ? generateCampusCode(val) : campusForm.code;
                      setCampusForm((prev) => ({ ...prev, name: val, code: autoCode }));
                      const res = validateCampusName(val, true);
                      const isDup = campuses.some(
                        (c) => c.name.trim().toLowerCase() === val.toLowerCase() && c.id !== editingCampus?.id
                      );
                      setCampusErrors((prev) => ({
                        ...prev,
                        name: isDup ? "Campus name already exists." : res.error,
                      }));
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-xl border transition ${campusErrors.name
                    ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/20"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    }`}
                />
                {campusErrors.name && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {campusErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Campus Code{" "}
                  <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  placeholder="e.g. NORTH"
                  value={campusForm.code}
                  onChange={(e) => {
                    setIsCodeManuallyEdited(true);
                    const val = e.target.value.toUpperCase();
                    setCampusForm((prev) => ({
                      ...prev,
                      code: val,
                    }));
                    const res = validateCampusCode(val, true);
                    const isDup = campuses.some(
                      (c) => c.code.trim().toUpperCase() === val.trim().toUpperCase() && c.id !== editingCampus?.id
                    );
                    setCampusErrors((prev) => ({
                      ...prev,
                      code: isDup ? "Campus code already exists." : (val ? res.error : undefined),
                    }));
                  }}
                  className={`w-full px-3 py-2 rounded-xl border font-mono font-bold transition ${campusErrors.code
                    ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/20"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    }`}
                />
                {campusErrors.code && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {campusErrors.code}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Address{" "}
                  <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  placeholder="Full street address..."
                  value={campusForm.address}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCampusForm((prev) => ({ ...prev, address: val }));
                    if (val.trim()) {
                      const res = validateCampusAddress(val, true);
                      setCampusErrors((prev) => ({ ...prev, address: res.error }));
                    } else {
                      setCampusErrors((prev) => ({ ...prev, address: "Address is required." }));
                    }
                  }}
                  onBlur={() => {
                    const trimmed = campusForm.address.trim();
                    setCampusForm((prev) => ({ ...prev, address: trimmed }));
                    const res = validateCampusAddress(trimmed, true);
                    setCampusErrors((prev) => ({ ...prev, address: res.error }));
                  }}
                  className={`w-full px-3 py-2 rounded-xl border transition ${campusErrors.address
                    ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/20"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    }`}
                />
                {campusErrors.address && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {campusErrors.address}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="9876543210"
                    value={campusForm.phone}
                    onChange={(e) => {
                      const val = sanitizePhoneInput(e.target.value);
                      setCampusForm({ ...campusForm, phone: val });
                      if (campusErrors.phone) setCampusErrors((prev) => ({ ...prev, phone: undefined }));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border ${campusErrors.phone ? "border-rose-500 focus:ring-rose-500" : ""
                      }`}
                  />
                  {campusErrors.phone && (
                    <p className="text-xs text-rose-500 mt-1 font-semibold flex items-center gap-1">
                      <span>⚠️</span> {campusErrors.phone}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    placeholder="campus@domain.com"
                    value={campusForm.email}
                    onChange={(e) => {
                      const sanitized = sanitizeEmailInput(e.target.value);
                      setCampusForm({ ...campusForm, email: sanitized });
                      const res = validateEmail(sanitized, false);
                      setCampusErrors((prev) => ({ ...prev, email: res.error }));
                    }}
                    onBlur={() => {
                      if (campusForm.email) {
                        const res = validateEmail(campusForm.email, false);
                        setCampusErrors((prev) => ({ ...prev, email: res.error }));
                      }
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border ${campusErrors.email ? "border-rose-500 focus:ring-rose-500" : ""
                      }`}
                  />
                  {campusErrors.email && (
                    <p className="text-xs text-rose-500 mt-1 font-semibold flex items-center gap-1">
                      <span>⚠️</span> {campusErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Initial Status <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <select
                  required
                  value={campusForm.status}
                  onChange={(e) => {
                    const val = e.target.value as "Active" | "Inactive" | "Closed" | "";
                    setCampusForm({
                      ...campusForm,
                      status: val,
                    });
                    if (val) {
                      setCampusErrors((prev) => ({ ...prev, status: undefined }));
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-xl border font-bold transition ${campusErrors.status
                    ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/20 bg-rose-50/20 text-rose-600"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    }`}
                >
                  <option value="" disabled>Select Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Closed">Closed</option>
                </select>
                {campusErrors.status && (
                  <p className="mt-1 text-xs font-bold text-rose-500 flex items-center gap-1">
                    <span>⚠️</span> {campusErrors.status}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCampusModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold shadow-md shadow-sky-500/20 transition-all cursor-pointer"
                >
                  Save Campus
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Academic Year Modal */}
      {isAYModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                {editingAY ? "Edit Academic Year" : "Add Academic Year"}
              </h3>
              <button
                onClick={() => setIsAYModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAY} className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Academic Session Name{" "}
                    <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <span className={`text-[10px] font-mono ${ayForm.academicYear.length >= 20 ? "text-amber-500 font-semibold" : "text-slate-400"}`}>
                    {ayForm.academicYear.length}/20
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={20}
                  placeholder="e.g. 2026-27"
                  value={ayForm.academicYear}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 20);
                    setAyForm((prev) => ({ ...prev, academicYear: val }));
                    if (val.trim()) {
                      const res = validateAcademicSessionName(val, true);
                      const isDuplicate = academicYears.some(
                        (ay) => ay.academicYear.trim().toLowerCase() === val.trim().toLowerCase() && ay.id !== editingAY?.id
                      );
                      setAyErrors((prev) => ({
                        ...prev,
                        academicYear: isDuplicate ? `Academic session "${val.trim()}" already exists.` : res.error,
                      }));
                    } else if (ayErrors.academicYear) {
                      setAyErrors((prev) => ({ ...prev, academicYear: undefined }));
                    }
                  }}
                  onBlur={() => {
                    const trimmed = ayForm.academicYear.trim();
                    if (!trimmed) {
                      setAyErrors((prev) => ({ ...prev, academicYear: "Academic Session Name is required." }));
                    } else {
                      const res = validateAcademicSessionName(trimmed, true);
                      const isDuplicate = academicYears.some(
                        (ay) => ay.academicYear.trim().toLowerCase() === trimmed.toLowerCase() && ay.id !== editingAY?.id
                      );
                      setAyErrors((prev) => ({
                        ...prev,
                        academicYear: isDuplicate ? `Academic session "${trimmed}" already exists.` : res.error,
                      }));
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border font-mono font-bold ${ayErrors.academicYear ? "border-rose-500 focus:ring-rose-500" : ""
                    }`}
                />
                {ayErrors.academicYear && (
                  <p className="text-xs text-rose-500 mt-1 font-semibold flex items-center gap-1">
                    <span>⚠️</span> {ayErrors.academicYear}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Start Date{" "}
                    <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={ayForm.startDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAyForm({ ...ayForm, startDate: val });
                      setAyErrors((prev) => ({
                        ...prev,
                        startDate: undefined,
                        dateRange: validateAYDateRange(val, ayForm.endDate)
                      }));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border cursor-pointer ${ayErrors.dateRange || ayErrors.startDate ? "border-rose-500 focus:ring-rose-500" : ""
                      }`}
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    End Date{" "}
                    <span className="text-rose-500 font-bold ml-0.5">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={ayForm.endDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAyForm({ ...ayForm, endDate: val });
                      setAyErrors((prev) => ({
                        ...prev,
                        endDate: undefined,
                        dateRange: validateAYDateRange(ayForm.startDate, val)
                      }));
                    }}
                    className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border cursor-pointer ${ayErrors.dateRange || ayErrors.endDate ? "border-rose-500 focus:ring-rose-500" : ""
                      }`}
                  />
                </div>
                {ayErrors.dateRange && (
                  <p className="text-xs text-rose-500 font-semibold flex items-center gap-1 col-span-2">
                    <span>⚠️</span> {ayErrors.dateRange}
                  </p>
                )}
                {!ayErrors.dateRange && (ayErrors.startDate || ayErrors.endDate) && (
                  <p className="text-xs text-rose-500 font-semibold flex items-center gap-1 col-span-2">
                    <span>⚠️</span> {ayErrors.startDate || ayErrors.endDate}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Session Status <span className="text-rose-500 font-bold ml-0.5">*</span>
                </label>
                <select
                  required
                  value={ayForm.status}
                  onChange={(e) => {
                    const val = e.target.value as "Active" | "Closed" | "Upcoming" | "";
                    setAyForm({
                      ...ayForm,
                      status: val,
                      isCurrentAcademicYear: val === "Active"
                    });
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const isPast = ayForm.endDate && new Date(ayForm.endDate) < today;
                    if (val === "Active" && (editingAY?.status === "Closed" || isPast)) {
                      setAyErrors((prev) => ({ ...prev, status: "Completed academic year cannot be set as active session." }));
                    } else if (ayErrors.status) {
                      setAyErrors((prev) => ({ ...prev, status: undefined }));
                    }
                  }}
                  className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-slate-900 dark:text-white font-bold cursor-pointer ${ayErrors.status ? "border-rose-500 focus:ring-rose-500" : ""
                    }`}
                >
                  <option value="" disabled hidden className="text-slate-700 dark:text-slate-200 font-semibold">
                    Select Session Status
                  </option>
                  <option
                    value="Active"
                    disabled={Boolean(editingAY?.status === "Closed" || (ayForm.endDate && new Date(ayForm.endDate) < new Date(new Date().setHours(0, 0, 0, 0))))}
                  >
                    Active Session {Boolean(editingAY?.status === "Closed" || (ayForm.endDate && new Date(ayForm.endDate) < new Date(new Date().setHours(0, 0, 0, 0)))) ? "(Cannot set completed session as active)" : ""}
                  </option>
                  <option value="Upcoming">Upcoming Session</option>
                  <option value="Closed">Closed Session</option>
                </select>
                {ayErrors.status && (
                  <p className="text-xs text-rose-500 mt-1 font-semibold flex items-center gap-1">
                    <span>⚠️</span> {ayErrors.status}
                  </p>
                )}
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Description / Remarks
                  </label>
                  <span className={`text-[10px] font-mono ${ayForm.description.length >= 150 ? "text-amber-500 font-semibold" : "text-slate-400"}`}>
                    {ayForm.description.length}/150
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={150}
                  placeholder="e.g. Regular Academic Year"
                  value={ayForm.description}
                  onChange={(e) =>
                    setAyForm({ ...ayForm, description: e.target.value.slice(0, 150) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAYModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingAY}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSavingAY && <span className="animate-spin mr-1">⏳</span>}
                  {isSavingAY ? "Saving..." : "Save Academic Year"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Campus Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deletingCampus}
        title="Remove Campus Configuration"
        message={`Are you sure you want to remove ${deletingCampus?.name}? This campus will be removed from system configurations.`}
        onConfirm={confirmDeleteCampus}
        onCancel={() => setDeletingCampus(null)}
      />

      {/* Delete Academic Year Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deletingAY}
        title="Remove Academic Year"
        message={`Are you sure you want to remove ${deletingAY?.academicYear}? This session will be removed from system configurations.`}
        onConfirm={confirmDeleteAY}
        onCancel={() => setDeletingAY(null)}
      />
    </div>
  );
};

export default SettingsView;
