import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  Suspense,
  lazy,
} from "react";
import { installGlobalInputValidation } from "./utils/validation";
import { hasModuleAccess, getHeaderContextPermissions } from "./utils/rbac";
import { TenantProvider } from "./context/TenantContext";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { HostelProvider } from "./context/HostelContext";
import { ExaminationProvider } from "./context/ExaminationContext";
import { HRProvider } from "./context/HRContext";
import { DataProvider, useData } from "./context/DataContext";
import { DirectCallProvider } from "./components/modules/School Administration/Communication Hub/DirectCallProvider";

import { createPortal } from "react-dom";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { AccessDeniedView } from "./components/common/AccessDeniedView";
import { LoadingSpinner } from "./components/common/LoadingSpinner";
import { DashboardShimmer } from "./components/common/DashboardShimmer";
import { LandingExperience } from "./components/modules/Auth/LandingExperience";
import { LoginView } from "./components/modules/Auth/LoginView";
import { fetchCompanyProfileApi } from "./api/superadmin";
import { applyPlatformBranding } from "./utils/brandingUtils";

const lazyNamed = <T extends Record<string, any>, K extends keyof T>(
  loader: () => Promise<T>,
  exportName: K,
) =>
  lazy(() =>
    loader().then((mod) => ({
      default: mod[exportName] as T[K] extends React.ComponentType<any>
        ? T[K]
        : React.ComponentType<any>,
    })),
  );

const Sidebar = lazyNamed(
  () => import("./components/layout/Sidebar"),
  "Sidebar",
);
const Header = lazyNamed(() => import("./components/layout/Header"), "Header");
const GlobalSearchModal = lazyNamed(
  () => import("./components/common/GlobalSearchModal"),
  "GlobalSearchModal",
);
const FloatingQuickActionDock = lazyNamed(
  () => import("./components/common/FloatingQuickActionDock"),
  "FloatingQuickActionDock",
);
const ThemeCustomizer = lazyNamed(
  () => import("./components/ThemeCustomizer"),
  "ThemeCustomizer",
);
const ProfileCompletionView = lazyNamed(
  () => import("./components/modules/Auth/ProfileCompletionView"),
  "ProfileCompletionView",
);
const ChangePasswordModal = lazyNamed(
  () => import("./components/modules/Auth/ChangePasswordModal"),
  "ChangePasswordModal",
);

const DashboardView = lazyNamed(
  () => import("./components/modules/Dashboard/DashboardView"),
  "DashboardView",
);
const StudentList = lazyNamed(
  () => import("./components/modules/Students/StudentList"),
  "StudentList",
);
const StudentVirtualIdView = lazyNamed(
  () => import("./components/modules/Students/StudentVirtualIdView"),
  "StudentVirtualIdView",
);
const StudentPromotionView = lazyNamed(
  () =>
    import("./components/modules/Students/Student Promotion/StudentPromotionView"),
  "StudentPromotionView",
);
const CertificatesView = lazyNamed(
  () => import("./components/modules/Certificates/CertificatesView"),
  "CertificatesView",
);
const AlumniView = lazyNamed(
  () => import("./components/modules/Students/AlumniView"),
  "AlumniView",
);
const StaffList = lazyNamed(
  () => import("./components/modules/Staff/StaffList"),
  "StaffList",
);
const StaffRequestsView = lazyNamed(
  () => import("./components/modules/Staff/StaffRequestsView"),
  "StaffRequestsView",
);
const TeacherProfileView = lazyNamed(
  () => import("./components/modules/Staff/TeacherProfileView"),
  "TeacherProfileView",
);
const StaffRegistrationPage = lazyNamed(
  () => import("./components/modules/Staff/StaffRegistrationPage"),
  "StaffRegistrationPage",
);
const LeaveManagementView = lazyNamed(
  () => import("./components/modules/Staff/LeaveManagementView"),
  "LeaveManagementView",
);
const StaffAttendanceView = lazyNamed(
  () => import("./components/modules/Staff/StaffAttendanceView"),
  "StaffAttendanceView",
);
const PayrollModuleView = lazyNamed(
  () => import("./components/modules/Staff/PayrollModuleViewSimple"),
  "PayrollModuleView",
);
const TeacherPayslipsView = lazyNamed(
  () => import("./components/modules/Staff/TeacherPayslipsView"),
  "TeacherPayslipsView",
);
const DriverProfileView = lazyNamed(
  () => import("./components/modules/Staff/DriverProfileView"),
  "DriverProfileView",
);
const DriverAttendanceView = lazyNamed(
  () => import("./components/modules/Staff/DriverAttendanceView"),
  "DriverAttendanceView",
);
const DriverLeaveView = lazyNamed(
  () => import("./components/modules/Staff/DriverLeaveView"),
  "DriverLeaveView",
);
const DriverPayslipsView = lazyNamed(
  () => import("./components/modules/Staff/DriverPayslipsView"),
  "DriverPayslipsView",
);
const AdmissionsView = lazyNamed(
  () => import("./components/modules/Admissions/AdmissionsView"),
  "AdmissionsView",
);
const AcademicDashboardView = lazyNamed(
  () => import("./components/modules/Academics/AcademicDashboardView"),
  "AcademicDashboardView",
);
const ClassManagementWorkspace = lazyNamed(
  () => import("./components/modules/Academics/ClassManagementWorkspace"),
  "ClassManagementWorkspace",
);
const SubjectsView = lazyNamed(
  () => import("./components/modules/Academics/SubjectsView"),
  "SubjectsView",
);
const CurriculumSyllabusView = lazyNamed(
  () => import("./components/modules/Academics/CurriculumSyllabusView"),
  "CurriculumSyllabusView",
);
const AttendanceView = lazyNamed(
  () => import("./components/modules/Attendance/AttendanceView"),
  "AttendanceView",
);
const TimetableView = lazyNamed(
  () => import("./components/modules/Timetable/TimetableView"),
  "TimetableView",
);
const ExaminationView = lazyNamed(
  () => import("./components/modules/Examination/ExaminationView"),
  "ExaminationView",
);
const MarksEntryView = lazyNamed(
  () => import("./components/modules/Examination/MarksEntryView"),
  "MarksEntryView",
);
const ClassTeacherMarksEntryView = lazyNamed(
  () => import("./components/modules/Examination/ClassTeacherMarksEntryView"),
  "ClassTeacherMarksEntryView",
);
const GlobalReportCardsView = lazyNamed(
  () => import("./components/modules/Examination/GlobalReportCardsView"),
  "GlobalReportCardsView",
);
const HomeworkView = lazyNamed(
  () => import("./components/modules/Homework/HomeworkView"),
  "HomeworkView",
);
const ParentHomeworkView = lazyNamed(
  () => import("./components/modules/Academics/ParentHomeworkView"),
  "ParentHomeworkView",
);
const ParentTimetableView = lazyNamed(
  () => import("./components/modules/Academics/ParentTimetableView"),
  "ParentTimetableView",
);
const ParentExaminationView = lazyNamed(
  () => import("./components/modules/Academics/ParentExaminationView"),
  "ParentExaminationView",
);
const ParentTeacherInfoView = lazyNamed(
  () => import("./components/modules/Academics/ParentTeacherInfoView"),
  "ParentTeacherInfoView",
);
const ParentBusInfoView = lazyNamed(
  () => import("./components/modules/Transport/ParentBusInfoView"),
  "ParentBusInfoView",
);
const ParentAttendanceView = lazyNamed(
  () => import("./components/modules/Attendance/ParentAttendanceView"),
  "ParentAttendanceView",
);
const ParentFinanceView = lazyNamed(
  () => import("./components/modules/Dashboard/ParentFinanceView"),
  "ParentFinanceView",
);
const ParentHostelView = lazyNamed(
  () => import("./components/modules/Dashboard/ParentHostelView"),
  "ParentHostelView",
);
const FinanceContainerView = lazyNamed(
  () => import("./components/modules/Finance/FinanceContainerView"),
  "FinanceContainerView",
);
const UniformContainerView = lazyNamed(
  () => import("./components/modules/Uniform/UniformContainerView"),
  "UniformContainerView",
);
const LibraryView = lazyNamed(
  () => import("./components/modules/Library/LibraryView"),
  "LibraryView",
);
const LibrarianAttendanceView = lazyNamed(
  () => import("./components/modules/Library/LibrarianAttendanceView"),
  "LibrarianAttendanceView",
);
const LibraryTimetableView = lazyNamed(
  () => import("./components/modules/Library/LibraryTimetableView"),
  "LibraryTimetableView",
);
const TransportView = lazyNamed(
  () => import("./components/modules/Transport/TransportView"),
  "TransportView",
);
const TransportContainerView = lazyNamed(
  () => import("./components/modules/Transport/TransportContainerView"),
  "TransportContainerView",
);
const DriverTransportPortalView = lazyNamed(
  () => import("./components/modules/Transport/DriverTransportPortalView"),
  "DriverTransportPortalView",
);
const HostelView = lazyNamed(
  () => import("./components/modules/Hostel/HostelView"),
  "HostelView",
);
const HostelContainerView = lazyNamed(
  () => import("./components/modules/Hostel/HostelContainerView"),
  "HostelContainerView",
);
const InventoryView = lazyNamed(
  () => import("./components/modules/Inventory/InventoryView"),
  "InventoryView",
);
const CommunicationView = lazyNamed(
  () =>
    import("./components/modules/School Administration/Communication Hub/CommunicationView"),
  "CommunicationView",
);
const EventsView = lazyNamed(
  () =>
    import("./components/modules/School Administration/Events & Holidays/EventsView"),
  "EventsView",
);
const SportsView = lazyNamed(
  () => import("./components/modules/Sports/SportsView"),
  "SportsView",
);
const CanteenView = lazyNamed(
  () => import("./components/modules/Canteen/CanteenView"),
  "CanteenView",
);
const HealthContainerView = lazyNamed(
  () => import("./components/modules/Health/HealthContainerView"),
  "HealthContainerView",
);
const StudentHealthPortalView = lazyNamed(
  () => import("./components/modules/Health/HealthPortalViews"),
  "StudentHealthPortalView",
);
const ParentHealthPortalView = lazyNamed(
  () => import("./components/modules/Health/HealthPortalViews"),
  "ParentHealthPortalView",
);
const StaffHealthPortalView = lazyNamed(
  () => import("./components/modules/Health/HealthPortalViews"),
  "StaffHealthPortalView",
);
const ReportsView = lazyNamed(
  () =>
    import("./components/modules/School Administration/School Reports/ReportsView"),
  "ReportsView",
);
const UserManagementView = lazyNamed(
  () => import("./components/modules/UserManagement/UserManagementView"),
  "UserManagementView",
);
const SettingsView = lazyNamed(
  () => import("./components/modules/Settings/SettingsView"),
  "SettingsView",
);
const TrainingContainerView = lazyNamed(
  () =>
    import("./components/modules/School Administration/Faculty Development & Training/TrainingContainerView"),
  "TrainingContainerView",
);
const StaffLettersManagementView = lazyNamed(
  () => import("./components/modules/Staff/Letters/StaffLettersManagementView"),
  "StaffLettersManagementView",
);
const SuperAdminDashboardView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminDashboardView"),
  "SuperAdminDashboardView",
);
const SuperAdminSchoolsView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminSchoolsView"),
  "SuperAdminSchoolsView",
);
const SuperAdminPackagesView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminPackagesView"),
  "SuperAdminPackagesView",
);
const SuperAdminDomainsView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminDomainsView"),
  "SuperAdminDomainsView",
);
const SuperAdminTransactionsView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminTransactionsView"),
  "SuperAdminTransactionsView",
);
const SuperAdminMetricsView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminMetricsView"),
  "SuperAdminMetricsView",
);
const SuperAdminTicketsView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminTicketsView"),
  "SuperAdminTicketsView",
);
const SuperAdminAuditView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminAuditView"),
  "SuperAdminAuditView",
);
const SuperAdminProfileView = lazyNamed(
  () => import("./components/modules/SuperAdmin/SuperAdminProfileView"),
  "SuperAdminProfileView",
);
// import { AiAssistantView } from "./components/modules/AiAssistant/AiAssistantView"; /* Temporarily commented out */

const formatEmailToName = (email?: string): string => {
  if (!email || !email.includes("@")) return "";
  const username = email.split("@")[0];
  const parts = username.split(/[._-]/);
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
};

const preloadLoginAssets = () => {
  void import("./components/modules/Auth/landing/three/LoginEduScene").catch(
    () => {},
  );
};

const MainLayout: React.FC = () => {
  const { isAuthenticated, user, setUser, role, setRole, dynamicPermissions, permissionsLoaded, permissionsFallback } = useAuth();
  const canAccessModule = (targetRole: string, modId: string) =>
    hasModuleAccess(targetRole, modId, dynamicPermissions, permissionsLoaded, permissionsFallback);
  const { staff, driverMasters, students, admissions } = useData();
  const { setIsSuperAdminScreen, setIsLandingPage } = useTheme();
  const [pendingSportsEventRegId, setPendingSportsEventRegId] = useState<number | null>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const raw = urlParams.get("registerEventId");
      const parsed = raw ? Number(raw) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  });
  const [activeModule, setActiveModuleState] = useState<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlModule = urlParams.get("module");
      const urlRegEventId = urlParams.get("registerEventId");
      if (urlModule === "sports-events" || urlModule === "sports-registration" || urlRegEventId) {
        const targetUrlMod = urlRegEventId ? "sports-registration" : (urlModule || "sports-registration");
        localStorage.setItem("active_module", targetUrlMod);
        urlParams.delete("module");
        urlParams.delete("registerEventId");
        const remaining = urlParams.toString();
        const cleanedUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ""}${window.location.hash}`;
        window.history.replaceState(window.history.state, "", cleanedUrl);
        return targetUrlMod;
      }
      const isTimeout =
        localStorage.getItem("session_timeout_occurred") === "true";
      const resume = isTimeout
        ? localStorage.getItem("session_resume_module")
        : null;
      if (resume && resume !== "dashboard") {
        localStorage.setItem("active_module", resume);
        localStorage.removeItem("session_resume_module");
        localStorage.removeItem("session_timeout_occurred");
        return resume;
      }
      const saved = localStorage.getItem("active_module");
      if (saved && saved !== "academic-history") return saved;
      return "dashboard";
    } catch {
      return "dashboard";
    }
  });
  const [pendingChatContactId, setPendingChatContactId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const handleOpenChatContact = (e: Event) => {
      const targetId = (e as CustomEvent<string>)?.detail;
      if (targetId) {
        setPendingChatContactId(targetId);
      }
    };
    const handleOpenSportsReg = (e: Event) => {
      const eventId = (e as CustomEvent<{ eventId?: number }>)?.detail?.eventId;
      if (eventId && Number(eventId) > 0) {
        setPendingSportsEventRegId(Number(eventId));
      }
    };
    window.addEventListener('open_chat_contact', handleOpenChatContact);
    window.addEventListener('open_sports_event_registration', handleOpenSportsReg);
    return () => {
      window.removeEventListener('open_chat_contact', handleOpenChatContact);
      window.removeEventListener('open_sports_event_registration', handleOpenSportsReg);
    };
  }, []);

  const setActiveModule = useCallback(
    (mod: string | ((prev: string) => string)) => {
      setActiveModuleState((prev) => {
        const next = typeof mod === "function" ? mod(prev) : mod;
        const target = next === "academic-history" ? "students" : next;
        try {
          localStorage.setItem("active_module", target);
        } catch {}
        return target;
      });
    },
    [],
  );
  const [showLogin, setShowLogin] = useState<boolean>(() => {
    try {
      if (typeof window !== "undefined") {
        return window.location.hash === "#login";
      }
      return false;
    } catch {
      return false;
    }
  });
  const [selectedPortalRole, setSelectedPortalRole] = useState<
    string | undefined
  >(undefined);
  const [isAuthTransitioning, setIsAuthTransitioning] =
    useState<boolean>(false);
  const [authFadeOut, setAuthFadeOut] = useState<boolean>(false);
  const [, setRouteSyncTick] = useState<number>(0);
  const authTransitionLockRef = useRef<boolean>(false);

  useEffect(() => {
    const handleModuleNav = (e: any) => {
      if (e?.detail) {
        setActiveModule(e.detail);
      }
    };
    const handleSessionExpired = () => {
      try {
        sessionStorage.setItem("show_login_view", "true");
        if (window.location.hash !== "#login") {
          window.history.replaceState(
            window.history.state,
            "",
            `${window.location.pathname}${window.location.search}#login`,
          );
        }
      } catch {}
      setShowLogin(true);
      setActiveModuleState("dashboard");
    };

    const syncAuthViewFromUrl = () => {
      const isLoginHash = window.location.hash === "#login";
      const params = new URLSearchParams(window.location.search);
      const portalRequested =
        params.get("portal") === "customer" ||
        (Boolean(params.get("tenant")) && isLoginHash);
      authTransitionLockRef.current = false;
      setIsAuthTransitioning(false);
      setShowLogin(isLoginHash || portalRequested);
      setRouteSyncTick((n) => n + 1);
      if (!isLoginHash && !portalRequested) {
        try {
          sessionStorage.removeItem("show_login_view");
          localStorage.removeItem("session_timeout_occurred");
          localStorage.removeItem("show_login_view");
        } catch {}
      }
    };

    window.addEventListener(
      "navigate_module",
      handleModuleNav as EventListener,
    );
    window.addEventListener("session_expired", handleSessionExpired);
    window.addEventListener("auth_unauthorized", handleSessionExpired);
    window.addEventListener("hashchange", syncAuthViewFromUrl);
    window.addEventListener("popstate", syncAuthViewFromUrl);

    return () => {
      window.removeEventListener(
        "navigate_module",
        handleModuleNav as EventListener,
      );
      window.removeEventListener("session_expired", handleSessionExpired);
      window.removeEventListener("auth_unauthorized", handleSessionExpired);
      window.removeEventListener("hashchange", syncAuthViewFromUrl);
      window.removeEventListener("popstate", syncAuthViewFromUrl);
    };
  }, []);

  const [collapsed, setCollapsedState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("sidebar_collapsed");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  const setCollapsed = (val: boolean | ((prev: boolean) => boolean)) => {
    setCollapsedState((prev) => {
      const next = typeof val === "function" ? val(prev) : val;
      try {
        localStorage.setItem("sidebar_collapsed", JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [themeStudioOpen, setThemeStudioOpen] = useState(false);
  const [selectedClassId, setSelectedClassIdState] = useState<string>(() => {
    try {
      return localStorage.getItem("active_selected_class_id") || "";
    } catch {
      return "";
    }
  });
  const setSelectedClassId = (val: string | ((prev: string) => string)) => {
    setSelectedClassIdState((prev) => {
      const next = typeof val === "function" ? val(prev) : val;
      try {
        localStorage.setItem("active_selected_class_id", next);
      } catch {}
      return next;
    });
  };

  const [classWorkspaceTab, setClassWorkspaceTabState] = useState<
    | "overview"
    | "sections"
    | "subjects"
    | "teachers"
    | "students"
    | "timetable"
    | "settings"
    | "future"
  >(() => {
    try {
      const saved = localStorage.getItem("active_class_tab");
      return (saved as any) || "overview";
    } catch {
      return "overview";
    }
  });
  const setClassWorkspaceTab = (tab: any) => {
    setClassWorkspaceTabState((prev: any) => {
      const next = typeof tab === "function" ? tab(prev) : tab;
      try {
        localStorage.setItem("active_class_tab", next);
      } catch {}
      return next;
    });
  };
  const [autoOpenClassModal, setAutoOpenClassModal] = useState(false);

  const userRole = user?.role?.toLowerCase() || "";

  const prevAuthenticated = useRef(isAuthenticated);

  useEffect(() => {
    if (!isAuthenticated) {
      if (prevAuthenticated.current) {
        // User transitioned from authenticated -> logged out or session expired
        const isTimeout =
          localStorage.getItem("session_timeout_occurred") === "true";
        setActiveModuleState("dashboard");
        try {
          if (isTimeout) {
            const resumeMod =
              localStorage.getItem("session_resume_module") ||
              localStorage.getItem("active_module");
            if (resumeMod && resumeMod !== "dashboard") {
              localStorage.setItem("session_resume_module", resumeMod);
            }
          } else {
            localStorage.removeItem("session_resume_module");
            localStorage.removeItem("settings_active_tab");
            try {
              sessionStorage.removeItem("settings_active_tab");
            } catch {}
          }
          localStorage.setItem("active_module", "dashboard");
          if (window.location.hash !== "#login") {
            window.location.hash = "#login";
          }
        } catch {}
        setShowLogin(true);
      }
    } else {
      if (!prevAuthenticated.current) {
        const isTimeout =
          localStorage.getItem("session_timeout_occurred") === "true";
        const resumeMod = isTimeout
          ? localStorage.getItem("session_resume_module")
          : null;
        const targetMod =
          pendingSportsEventRegId
            ? "sports-events"
            : resumeMod && resumeMod !== "dashboard"
            ? resumeMod
            : "dashboard";
        setActiveModuleState(targetMod);
        try {
          if (targetMod !== "dashboard") {
            localStorage.setItem("active_module", targetMod);
          } else {
            localStorage.removeItem("active_module");
          }
          localStorage.removeItem("session_resume_module");
          localStorage.removeItem("session_timeout_occurred");
          if (!isTimeout) {
            localStorage.removeItem("settings_active_tab");
            try {
              sessionStorage.removeItem("settings_active_tab");
            } catch {}
          }
          if (window.location.hash === "#login") {
            window.history.replaceState(
              null,
              "",
              window.location.pathname + window.location.search,
            );
          }
        } catch {}
      } else {
        try {
          const saved = localStorage.getItem("active_module");
          if (saved && saved !== activeModule) {
            setActiveModuleState(saved);
          }
        } catch {}
      }
    }
    prevAuthenticated.current = isAuthenticated;
  }, [isAuthenticated]);

  const isSuperAdmin =
    userRole.includes("super admin") ||
    userRole.includes("superadmin") ||
    (role || "").toLowerCase().includes("super");

  const isCanteenStaff =
    !isSuperAdmin &&
    !userRole.includes("admin") &&
    !userRole.includes("principal") &&
    /canteen|cafeteria|kitchen|mess supervisor|mess manager|chef/.test(
      `${userRole} ${role || ""} ${user?.designation || ""} ${user?.department || ""}`.toLowerCase(),
    );

  const getFirstAuthorizedModule = useCallback((): string | null => {
    if (isSuperAdmin) return "superadmin-dashboard";
    const targetRole = role || userRole;
    if (canAccessModule(targetRole, "dashboard")) return "dashboard";
    const priorityOrder = [
      "academic-dashboard",
      "finance-dashboard",
      "hostel-dashboard",
      "transport-dashboard",
      "uniform-dashboard",
      "sports-dashboard",
      "canteen-dashboard",
      "health-dashboard",
      "academic-class",
      "subjects",
      "curriculum",
      "timetable",
      "examination",
      "marks-entry",
      "report-cards",
      "homework",
      "fees",
      "admissions",
      "students",
      "attendance",
      "staff-directory",
      "payroll",
      "library",
      "inventory",
      "communication",
      "events",
      "reports",
      "users",
      "settings",
    ];
    return priorityOrder.find((m) => canAccessModule(targetRole, m)) || null;
  }, [isSuperAdmin, role, userRole, canAccessModule]);

  useEffect(() => {
    if (!isAuthenticated || !permissionsLoaded || isSuperAdmin) return;
    const targetRole = role || userRole;
    if (!canAccessModule(targetRole, activeModule)) {
      const firstAllowed = getFirstAuthorizedModule();
      if (firstAllowed && firstAllowed !== activeModule) {
        setActiveModule(firstAllowed);
      }
    }
  }, [
    isAuthenticated,
    permissionsLoaded,
    isSuperAdmin,
    role,
    userRole,
    activeModule,
    canAccessModule,
    getFirstAuthorizedModule,
    setActiveModule,
  ]);

  useEffect(() => {
    if (isCanteenStaff && isAuthenticated && permissionsLoaded) {
      const allowedCanteenRoutes = [
        "dashboard",
        "canteen",
        "canteen-dashboard",
        "canteen-orders",
        "canteen-kitchen",
        "canteen-verify",
        "canteen-menu",
        "canteen-categories",
        "canteen-inventory",
        "canteen-expiry",
        "canteen-stock-requests",
        "canteen-outlets",
        "canteen-reports",
        "canteen-feedback",
        "canteen-settings",
        "staff",
        "teacher-profile",
        "teacher-my-profile",
        "staff-attendance",
        "staff-leave",
        "staff-my-payslips",
        "teacher-payslips",
        "communication",
        "chat",
        "meetings",
        "events",
        "profile-completion",
        "edit-profile",
      ];
      if (
        !activeModule.startsWith("canteen-") &&
        !allowedCanteenRoutes.includes(activeModule)
      ) {
        setActiveModule("dashboard");
      }
    }
  }, [isCanteenStaff, isAuthenticated, activeModule, setActiveModule]);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsSuperAdminScreen(false);
      setIsLandingPage(true);
      return;
    }
    setIsLandingPage(false);
    const isSuperAdminView =
      activeModule.startsWith("superadmin-") ||
      (isSuperAdmin &&
        (activeModule === "dashboard" ||
          activeModule === "profile" ||
          activeModule === "my-profile"));
    setIsSuperAdminScreen(isSuperAdminView);
  }, [
    isAuthenticated,
    activeModule,
    isSuperAdmin,
    setIsSuperAdminScreen,
    setIsLandingPage,
  ]);

  useEffect(() => {
    if (isSuperAdmin && isAuthenticated) {
      if (activeModule === "dashboard") {
        setActiveModule("superadmin-dashboard");
      } else if (
        !activeModule.startsWith("superadmin-") &&
        activeModule !== "profile" &&
        activeModule !== "my-profile"
      ) {
        setActiveModule("superadmin-dashboard");
      }
    }
  }, [isSuperAdmin, isAuthenticated, activeModule, setActiveModule]);

  useEffect(() => {
    if (!isAuthenticated || !isSuperAdmin) return;
    let mounted = true;

    const syncSuperAdminBranding = () => {
      fetchCompanyProfileApi()
        .then((p) => {
          if (mounted && p) {
            applyPlatformBranding(p.companyName, p.logoUrl);
          }
        })
        .catch(() => {});
    };

    syncSuperAdminBranding();
    window.addEventListener("superadmin_profile_updated", syncSuperAdminBranding);
    window.addEventListener("company_profile_updated", syncSuperAdminBranding);
    window.addEventListener("platform_branding_updated", syncSuperAdminBranding);

    return () => {
      mounted = false;
      window.removeEventListener("superadmin_profile_updated", syncSuperAdminBranding);
      window.removeEventListener("company_profile_updated", syncSuperAdminBranding);
      window.removeEventListener("platform_branding_updated", syncSuperAdminBranding);
    };
  }, [isAuthenticated, isSuperAdmin]);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (activeModule === "dashboard") {
      setClassWorkspaceTab("overview");
      setSelectedClassId("");
    }
  }, [activeModule]);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [selectedClassId]);

  const navigateToLogin = useCallback((role?: string) => {
    if (authTransitionLockRef.current) return;
    authTransitionLockRef.current = true;
    setIsAuthTransitioning(true);
    setSelectedPortalRole(role);
    preloadLoginAssets();

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReduced) {
      setAuthFadeOut(true);
    }

    try {
      sessionStorage.setItem("show_login_view", "true");
      if (window.location.hash !== "#login") {
        window.history.pushState(
          { view: "login", role },
          "",
          `${window.location.pathname}${window.location.search}#login`,
        );
      }
    } catch {}

    window.setTimeout(
      () => {
        window.scrollTo({ top: 0, behavior: "instant" });
        setShowLogin(true);
        setAuthFadeOut(false);
        setIsAuthTransitioning(false);
        window.setTimeout(
          () => {
            authTransitionLockRef.current = false;
          },
          prefersReduced ? 20 : 280,
        );
      },
      prefersReduced ? 0 : 220,
    );
  }, []);

  const navigateBackToLanding = useCallback(() => {
    if (authTransitionLockRef.current) return;
    authTransitionLockRef.current = true;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReduced) {
      setAuthFadeOut(true);
    }

    try {
      sessionStorage.removeItem("show_login_view");
      localStorage.removeItem("session_timeout_occurred");
      localStorage.removeItem("show_login_view");
      const currentUrl = new URL(window.location.href);
      const hadPortalParam =
        currentUrl.searchParams.has("portal") ||
        currentUrl.searchParams.has("tenant");
      currentUrl.searchParams.delete("portal");
      currentUrl.searchParams.delete("tenant");
      currentUrl.hash = "";

      if (!hadPortalParam && window.history.state?.view === "login") {
        window.setTimeout(
          () => {
            window.history.back();
            setAuthFadeOut(false);
            window.setTimeout(() => {
              authTransitionLockRef.current = false;
            }, 260);
          },
          prefersReduced ? 0 : 180,
        );
        return;
      }

      window.history.pushState(
        { view: "landing" },
        "",
        currentUrl.pathname + currentUrl.search,
      );
    } catch {}

    window.setTimeout(
      () => {
        window.scrollTo({ top: 0, behavior: "instant" });
        setShowLogin(false);
        setAuthFadeOut(false);
        setRouteSyncTick((n) => n + 1);
        window.setTimeout(() => {
          authTransitionLockRef.current = false;
        }, 260);
      },
      prefersReduced ? 0 : 180,
    );
  }, []);

  const isCustomerPortalRequested =
    typeof window !== "undefined" &&
    Boolean(
      new URLSearchParams(window.location.search).get("portal") ===
        "customer" ||
      (new URLSearchParams(window.location.search).get("tenant") &&
        window.location.hash === "#login"),
    );

  if (!isAuthenticated || isCustomerPortalRequested) {
    const activeAuthView = showLogin || isCustomerPortalRequested;

    return (
      <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-[#eef7fe] via-[#e2f2fd] to-[#f5f9fc]">
        <div
          key={activeAuthView ? "login-view" : "landing-view"}
          className={`min-h-screen w-full transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            authFadeOut ? "opacity-0 scale-[0.988]" : "opacity-100"
          }`}
          style={authFadeOut ? { willChange: "opacity, transform" } : undefined}
        >
          {activeAuthView ? (
            <LoginView
              onBack={navigateBackToLanding}
              initialRole={selectedPortalRole}
            />
          ) : (
            <LandingExperience
              onLoginClick={navigateToLogin}
              onPreloadLogin={preloadLoginAssets}
              isNavigatingToLogin={isAuthTransitioning}
            />
          )}
        </div>
      </div>
    );
  }

  // Straight to Dashboard on login (Profile completion accessible anytime via Edit Profile option)

  const renderModuleContent = () => {
    if (activeModule.startsWith("parent-fee-")) {
      return (
        <ParentFinanceView
          activeTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    switch (activeModule) {
      case "parent-hostel-details":
        return <ParentHostelView />;
      case "parent-teacher-info":
        return <ParentTeacherInfoView onNavigate={setActiveModule} />;
      case "parent-bus-info":
        return <ParentBusInfoView />;
      default:
        break;
    }

    if (activeModule.startsWith("finance-")) {
      if (userRole === "parent" || userRole === "student") {
        return (
          <ParentFinanceView
            activeTab="parent-fee-dues"
            onTabChange={setActiveModule}
          />
        );
      }
      if (!canAccessModule(role || userRole, "fees")) {
        return <AccessDeniedView moduleName="Finance & Fees" onBack={() => setActiveModule("dashboard")} />;
      }
      return (
        <FinanceContainerView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    if (activeModule.startsWith("transport-")) {
      if (userRole === "parent" || userRole === "student") {
        return <ParentBusInfoView />;
      }
      if (userRole === "driver") {
        return <DriverTransportPortalView onNavigate={setActiveModule} />;
      }
      if (!canAccessModule(role || userRole, "transport")) {
        return <AccessDeniedView moduleName="Transport Management" onBack={() => setActiveModule("dashboard")} />;
      }
      return (
        <TransportContainerView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    if (activeModule === "health" || activeModule.startsWith("health-")) {
      if (userRole === "student") return <StudentHealthPortalView />;
      if (userRole === "parent") {
        return <ParentHealthPortalView onNavigateModule={(mod) => setActiveModule(mod)} />;
      }
      if (["teacher", "staff", "librarian", "driver", "hostel warden", "warden", "accountant", "hr", "receptionist"].includes(userRole)) {
        return <StaffHealthPortalView />;
      }
      return (
        <HealthContainerView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    if (activeModule.startsWith("hostel-")) {
      if (userRole === "parent" || userRole === "student") {
        return <ParentHostelView />;
      }
      if (!canAccessModule(role || userRole, "hostel")) {
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      }
      return (
        <HostelContainerView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    if (activeModule.startsWith("uniform-")) {
      if (
        userRole === "parent" ||
        userRole === "student" ||
        !canAccessModule(role || userRole, "uniforms")
      ) {
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      }
      return (
        <UniformContainerView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    if (activeModule.startsWith("staff-payroll")) {
      if (userRole === "parent" || userRole === "student")
        return <ParentTeacherInfoView />;
      if (
        [
          "teacher",
          "hostel warden",
          "warden",
          "librarian",
          "driver",
          "canteen staff",
          "staff",
        ].includes(userRole)
      )
        return <TeacherPayslipsView />;
      return (
        <PayrollModuleView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    switch (activeModule) {
      // case "ai-assistant":
      //   return <AiAssistantView />; /* Temporarily commented out */
      case "dashboard":
        if (
          userRole === "super admin" ||
          userRole === "superadmin" ||
          (role || "").toLowerCase() === "super admin"
        ) {
          return (
            <SuperAdminDashboardView
              onNavigate={(mod) => setActiveModule(mod)}
            />
          );
        }
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      case "superadmin-dashboard":
        return (
          <SuperAdminDashboardView onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "superadmin-schools":
      case "companies":
        return (
          <SuperAdminSchoolsView onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "superadmin-packages":
      case "superadmin-subscriptions":
      case "subscriptions":
      case "packages":
        return <SuperAdminPackagesView />;
      case "superadmin-domains":
      case "domain":
        return <SuperAdminDomainsView />;
      case "superadmin-transactions":
      case "purchase-transaction":
        return <SuperAdminTransactionsView />;
      case "superadmin-metrics":
      case "tenant-metrics":
        return <SuperAdminMetricsView />;
      case "superadmin-tickets":
      case "tenant-tickets":
        return <SuperAdminTicketsView />;
      case "superadmin-audit":
        return <SuperAdminAuditView />;
      case "superadmin-profile":
        return (
          <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "profile":
      case "my-profile":
        if (isSuperAdmin) {
          return (
            <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />
          );
        }
        return !canAccessModule(role || userRole, "settings") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <SettingsView />
        );
      case "virtual-id":
        return !canAccessModule(role || userRole, "virtual-id") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <StudentVirtualIdView />
        );
      case "students":
      case "student-directory":
        return !canAccessModule(role || userRole, "students") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <StudentList onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "academic-history":
        return <StudentList onNavigate={(mod) => setActiveModule(mod)} />;
      case "student-promotion":
        return !canAccessModule(role || userRole, "student-promotion") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <StudentPromotionView />
        );
      case "certificates":
      case "transfer-certificates":
        return !canAccessModule(role || userRole, "certificates") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <CertificatesView
            onNavigateToSettings={() => setActiveModule("settings")}
          />
        );
      case "alumni":
        return !canAccessModule(role || userRole, "alumni") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <AlumniView />
        );
      case "driver-profile":
        return <DriverProfileView />;
      case "warden-profile":
      case "teacher-profile":
      case "teacher-my-profile":
        if (
          userRole === "driver" ||
          userRole.includes("driver") ||
          userRole.includes("attendant")
        ) {
          return <DriverProfileView />;
        }
        return <TeacherProfileView />;
      case "staff-requests":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        return <StaffRequestsView onNavigate={setActiveModule} />;
      case "staff":
      case "staff-teachers":
      case "staff-directory":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        if (
          userRole === "teacher" ||
          userRole === "hostel warden" ||
          userRole === "warden" ||
          userRole === "accountant" ||
          userRole === "finance" ||
          userRole === "librarian" ||
          userRole === "driver" ||
          userRole === "canteen staff" ||
          userRole === "staff"
        )
          return <TeacherProfileView />;
        return <StaffList onNavigate={setActiveModule} />;
      case "staff-letters":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        if (
          userRole === "teacher" ||
          userRole === "hostel warden" ||
          userRole === "warden" ||
          userRole === "accountant" ||
          userRole === "finance" ||
          userRole === "librarian" ||
          userRole === "driver" ||
          userRole === "canteen staff" ||
          userRole === "staff"
        )
          return <TeacherProfileView />;
        return <StaffLettersManagementView onNavigate={setActiveModule} />;
      case "staff-non-teaching":
        if (
          [
            "teacher",
            "librarian",
            "hostel warden",
            "warden",
            "accountant",
            "finance",
            "driver",
            "canteen staff",
            "staff",
          ].includes(userRole)
        )
          return <TeacherProfileView />;
        return userRole === "parent" || userRole === "student" ? (
          <ParentTeacherInfoView />
        ) : (
          <StaffList initialCategory="Staff" onNavigate={setActiveModule} />
        );
      case "staff-add":
        if (
          [
            "teacher",
            "librarian",
            "hostel warden",
            "warden",
            "accountant",
            "finance",
            "driver",
            "canteen staff",
            "staff",
          ].includes(userRole)
        )
          return <TeacherProfileView />;
        return userRole === "parent" || userRole === "student" ? (
          <ParentTeacherInfoView />
        ) : (
          <StaffRegistrationPage onNavigate={setActiveModule} />
        );
      case "driver-attendance":
      case "staff-attendance":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        return (
          <StaffAttendanceView onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "driver-leave":
      case "staff-leave":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        return <LeaveManagementView />;
      case "driver-payslips":
      case "staff-my-payslips":
      case "teacher-payslips":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        return <TeacherPayslipsView />;
      case "admissions":
      case "admissions-add":
        return !canAccessModule(role || userRole, "admissions") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <AdmissionsView
            onNavigate={(mod) => setActiveModule(mod)}
            initialFormOpen={activeModule === "admissions-add"}
          />
        );
      case "academics":
      case "academic-dashboard":
        return userRole === "parent" || userRole === "student" ? (
          <ParentTimetableView />
        ) : !canAccessModule(role || userRole, activeModule === "academics" ? "academics" : "academic-dashboard") ? (
          <AccessDeniedView moduleName="Academic Dashboard" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <AcademicDashboardView
            onNavigate={setActiveModule}
            setSelectedClassId={setSelectedClassId}
            setClassWorkspaceTab={setClassWorkspaceTab}
            setAutoOpenClassModal={setAutoOpenClassModal}
          />
        );
      case "academic-class":
      case "academic-subjects":
      case "academic-timetable":
      case "academic-settings":
      case "academic-year":
      case "academic-sections":
      case "academic-mapping":
      case "academic-class-teacher":
      case "academic-subject-teacher":
      case "academic-student-assignment":
      case "academic-publish": {
        if (userRole === "parent" || userRole === "student") {
          return <ParentTimetableView />;
        }
        if (!canAccessModule(role || userRole, "academic-class")) {
          return <AccessDeniedView moduleName="Class Management" onBack={() => setActiveModule("dashboard")} />;
        }
        let targetTab = classWorkspaceTab;
        if (activeModule === "academic-subjects") targetTab = "subjects";
        else if (activeModule === "academic-timetable") targetTab = "future";
        else if (
          activeModule === "academic-settings" ||
          activeModule === "academic-year"
        )
          targetTab = "settings";

        return (
          <ClassManagementWorkspace
            selectedClassId={selectedClassId}
            setSelectedClassId={setSelectedClassId}
            classWorkspaceTab={targetTab}
            setClassWorkspaceTab={setClassWorkspaceTab}
            onTabChange={setActiveModule}
            autoOpenClassModal={autoOpenClassModal}
            setAutoOpenClassModal={setAutoOpenClassModal}
          />
        );
      }
      case "subjects":
        return userRole === "parent" || userRole === "student" ? (
          <ParentTimetableView />
        ) : !canAccessModule(role || userRole, "subjects") ? (
          <AccessDeniedView moduleName="Subject Management" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <SubjectsView />
        );
      case "curriculum":
      case "academic-curriculum":
        return !canAccessModule(role || userRole, "curriculum") ? (
          <AccessDeniedView moduleName="Curriculum & Syllabus" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <CurriculumSyllabusView />
        );
      case "attendance":
        return userRole === "parent" || userRole === "student" ? (
          <ParentAttendanceView />
        ) : !canAccessModule(role || userRole, "attendance") ? (
          <AccessDeniedView moduleName="Attendance" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <AttendanceView />
        );
      case "timetable":
        return userRole === "parent" || userRole === "student" ? (
          <ParentTimetableView />
        ) : !canAccessModule(role || userRole, "timetable") ? (
          <AccessDeniedView moduleName="Time Table" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <TimetableView onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "examination":
        if (userRole === "parent" || userRole === "student") return <ParentExaminationView />;
        if (!canAccessModule(role || userRole, "examination")) {
          return <AccessDeniedView moduleName="Examination" onBack={() => setActiveModule("dashboard")} />;
        }
        return <ExaminationView />;
      case "marks-entry":
      case "teacher-marks-entry":
      case "examination-marks":
      case "examination-marks-entry":
        if (userRole === "parent" || userRole === "student")
          return <ParentExaminationView />;
        if (!canAccessModule(role || userRole, "marks-entry"))
          return <AccessDeniedView moduleName="Marks Entry" onBack={() => setActiveModule("dashboard")} />;
        return <ClassTeacherMarksEntryView onNavigate={setActiveModule} />;
      case "report-cards":
      case "examination-report-cards":
        if (userRole === "parent" || userRole === "student") return <ParentExaminationView />;
        if (!canAccessModule(role || userRole, "report-cards")) {
          return <AccessDeniedView moduleName="Report Cards" onBack={() => setActiveModule("dashboard")} />;
        }
        return <GlobalReportCardsView onNavigate={setActiveModule} />;
      case "homework":
        if (userRole === "parent" || userRole === "student") return <ParentHomeworkView />;
        if (!canAccessModule(role || userRole, "homework")) {
          return <AccessDeniedView moduleName="Homework" onBack={() => setActiveModule("dashboard")} />;
        }
        return <HomeworkView />;
      case "fees":
        if (userRole === "parent" || userRole === "student") {
          return (
            <ParentFinanceView
              activeTab="parent-fee-dues"
              onTabChange={setActiveModule}
            />
          );
        }
        if (!canAccessModule(role || userRole, "fees")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return (
          <FinanceContainerView
            initialTab="fee-collection"
            onTabChange={setActiveModule}
          />
        );
      case "uniforms":
        return !canAccessModule(role || userRole, "uniforms") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <UniformContainerView
            initialTab="uniform-dashboard"
            onTabChange={setActiveModule}
          />
        );
      case "library":
        return !canAccessModule(role || userRole, "library") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <LibraryView initialPhase="phase1" initialTab="dashboard" />
        );
      case "library-books":
        return !canAccessModule(role || userRole, "library") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <LibraryView initialPhase="phase1" initialTab="books" />
        );
      case "library-issue":
      case "library-return":
      case "library-fines":
        if (
          userRole === "parent" ||
          userRole === "student" ||
          !canAccessModule(role || userRole, "library")
        ) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return activeModule === "library-issue" ? (
          <LibraryView initialPhase="phase2" initialTab="issue" />
        ) : activeModule === "library-return" ? (
          <LibraryView initialPhase="phase2" initialTab="return" />
        ) : (
          <LibraryView initialPhase="phase3" initialTab="fines" />
        );
      case "librarian-attendance":
      case "library-attendance":
        if (userRole !== "librarian") {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return <LibrarianAttendanceView />;
      case "library-timetable":
        if (
          userRole === "parent" ||
          !canAccessModule(role || userRole, "library")
        ) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return <LibraryTimetableView />;
      case "transport":
        if (userRole === "parent" || userRole === "student") {
          return <ParentBusInfoView />;
        }
        if (userRole === "driver") {
          return <DriverTransportPortalView onNavigate={setActiveModule} />;
        }
        if (!canAccessModule(role || userRole, "transport")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return (
          <TransportContainerView
            initialTab="transport-dashboard"
            onTabChange={setActiveModule}
          />
        );
      case "hostel":
      case "hostel-dashboard":
      case "hostel-masters":
      case "hostel-student-hostel":
      case "hostel-reports":
      case "hostel-room-allocation":
      case "hostel-attendance":
      case "hostel-attendance-register":
      case "hostel-outpass":
      case "hostel-outpass-leave":
      case "hostel-blocks":
      case "hostel-rooms":
      case "hostel-wardens":
      case "outpass":
      case "room-allocation":
      case "student-hostel":
        if (userRole === "parent" || userRole === "student") {
          return <ParentHostelView />;
        }
        if (!canAccessModule(role || userRole, "hostel")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return (
          <HostelContainerView
            initialTab={activeModule}
            onTabChange={setActiveModule}
          />
        );
      case "inventory":
        return !canAccessModule(role || userRole, "inventory") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <InventoryView />
        );
      case "chat":
        return <CommunicationView initialTab="chat" preselectedContactId={pendingChatContactId} />;
      case "meetings":
        return <CommunicationView initialTab="meetings" />;
      case "communication":
        return <CommunicationView />;
      case "events":
        return <EventsView />;
      case "sports":
      case "sports-dashboard":
      case "sports-master":
      case "sports-coaches":
      case "sports-registration":
      case "sports-teams":
      case "sports-events":
      case "sports-timetable":
      case "sports-attendance":
      case "sports-results":
      case "sports-equipment":
      case "sports-incidents":
      case "sports-reports":
        return !canAccessModule(role || userRole, activeModule) ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <SportsView
            initialTab={activeModule}
            onTabChange={setActiveModule}
            pendingRegisterEventId={pendingSportsEventRegId}
            onClearPendingRegisterEventId={() => setPendingSportsEventRegId(null)}
          />
        );
      case "canteen":
      case "canteen-dashboard":
      case "canteen-orders":
      case "canteen-kitchen":
      case "canteen-verify":
      case "canteen-menu":
      case "canteen-categories":
      case "canteen-inventory":
      case "canteen-expiry":
      case "canteen-stock-requests":
      case "canteen-outlets":
      case "canteen-reports":
      case "canteen-feedback":
      case "canteen-settings":
        return !canAccessModule(isCanteenStaff ? "Canteen Staff" : (role || userRole), activeModule) ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <CanteenView initialTab={activeModule} onTabChange={setActiveModule} />
        );
      case "training":
        return !canAccessModule(role || userRole, "training") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <TrainingContainerView />
        );
      case "reports":
        return !canAccessModule(role || userRole, "reports") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <ReportsView />
        );
      case "users":
      case "roles":
        return !canAccessModule(role || userRole, "users") ? (
          <AccessDeniedView moduleName="Roles & Access" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <UserManagementView />
        );
      case "settings":
        if (isSuperAdmin) {
          return (
            <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />
          );
        }
        return !canAccessModule(role || userRole, "settings") ? (
          <AccessDeniedView moduleName="Settings" onBack={() => setActiveModule("dashboard")} />
        ) : (
          <SettingsView />
        );
      case "profile-completion":
      case "edit-profile":
        if (isSuperAdmin) {
          return (
            <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />
          );
        }
        return (
          <ProfileCompletionView
            onComplete={() => setActiveModule("dashboard")}
          />
        );
      default: {
        if (permissionsLoaded && !isSuperAdmin && !canAccessModule(role || userRole, "dashboard")) {
          const firstAllowed = getFirstAuthorizedModule();
          if (firstAllowed) {
            return <LoadingSpinner fullPage text="Loading authorized workspace..." />;
          }
          return <AccessDeniedView moduleName="No Access Assigned" />;
        }
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      }
    }
  };

  const { hasMobileSubRow } = getHeaderContextPermissions(role, user?.role);

  return (
    <div className="min-h-screen bg-brand-50 dark:bg-brand-950 text-slate-900 dark:text-slate-100 font-sans overflow-x-clip">
      <Suspense fallback={<LoadingSpinner fullScreen text="Loading..." />}>
        <Sidebar
          activeModule={activeModule}
          setActiveModule={setActiveModule}
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
        />

        <Header
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenChangePass={() => setChangePassOpen(true)}
          onNavigate={(mod) => {
            setActiveModule(mod);
            setMobileOpen(false);
          }}
        />

        <main
          className={`${hasMobileSubRow ? "pt-[124px]" : "pt-[72px]"} sm:pt-20 pb-4 sm:pb-6 px-3 sm:px-6 transition-all duration-300 print:ml-0 print:m-0 print:p-0 print:w-full ml-0 ${
            collapsed ? "lg:ml-20" : "lg:ml-56"
          }`}
        >
          <ErrorBoundary
            key={
              activeModule === "sports" || activeModule.startsWith("sports-")
                ? "sports"
                : activeModule === "canteen" || activeModule.startsWith("canteen-")
                ? "canteen"
                : activeModule
            }
          >
            <Suspense
              fallback={
                activeModule === "dashboard" ||
                activeModule === "superadmin-dashboard" ? (
                  <DashboardShimmer />
                ) : (
                  <LoadingSpinner fullPage text="Loading..." />
                )
              }
            >
              {isAuthenticated && !permissionsLoaded && !isSuperAdmin ? (
                <LoadingSpinner fullPage text="Loading authorized workspace..." />
              ) : (
                renderModuleContent()
              )}
            </Suspense>
          </ErrorBoundary>
        </main>

        <Suspense fallback={null}>
          <GlobalSearchModal
            isOpen={searchOpen}
            onClose={() => setSearchOpen(false)}
            onNavigate={(mod) => setActiveModule(mod)}
          />

          <ChangePasswordModal
            isOpen={changePassOpen}
            onClose={() => setChangePassOpen(false)}
          />

          <FloatingQuickActionDock
            onOpenSearch={() => setSearchOpen(true)}
            onOpenTheme={() => setThemeStudioOpen(true)}
          />
        </Suspense>

        {themeStudioOpen &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-md animate-in fade-in"
              onClick={() => setThemeStudioOpen(false)}
            >
              <div
                className="glass-surface rounded-2xl sm:rounded-3xl max-w-xl w-full shadow-2xl border border-white/60 dark:border-white/10 relative my-auto overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <Suspense
                  fallback={
                    <div className="p-12 flex items-center justify-center">
                      <LoadingSpinner text="Loading..." />
                    </div>
                  }
                >
                  <ThemeCustomizer onClose={() => setThemeStudioOpen(false)} />
                </Suspense>
              </div>
            </div>,
            document.body,
          )}
      </Suspense>
    </div>
  );
};

export function App() {
  useEffect(() => {
    return installGlobalInputValidation();
  }, []);

  return (
    <ErrorBoundary>
      <TenantProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <HostelProvider>
                <ExaminationProvider>
                  <HRProvider>
                    <DataProvider>
                      <DirectCallProvider>
                        <MainLayout />
                      </DirectCallProvider>
                    </DataProvider>
                  </HRProvider>
                </ExaminationProvider>
              </HostelProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </TenantProvider>
    </ErrorBoundary>
  );
}

export default App;
