import React, { useState, useEffect, useRef, useCallback } from "react";
import { installGlobalInputValidation } from "./utils/validation";
import { hasModuleAccess } from "./utils/rbac";
import { TenantProvider, useTenant } from "./context/TenantContext";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { HostelProvider } from "./context/HostelContext";
import { ExaminationProvider } from "./context/ExaminationContext";
import { HRProvider } from "./context/HRContext";
import { DataProvider, useData } from "./context/DataContext";

import { Sidebar } from "./components/layout/Sidebar";
import { Header } from "./components/layout/Header";
import { GlobalSearchModal } from "./components/common/GlobalSearchModal";
import { FloatingQuickActionDock } from "./components/common/FloatingQuickActionDock";
import { ThemeCustomizer } from "./components/ThemeCustomizer";
import { createPortal } from "react-dom";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { LandingView } from "./components/modules/Auth/LandingView";
import { LandingExperience } from "./components/modules/Auth/LandingExperience";
import { LoginView } from "./components/modules/Auth/LoginView";
import { ProfileCompletionView } from "./components/modules/Auth/ProfileCompletionView";
import { ChangePasswordModal } from "./components/modules/Auth/ChangePasswordModal";

import { DashboardView } from "./components/modules/Dashboard/DashboardView";
import { StudentList } from "./components/modules/Students/StudentList";
import { StudentPromotionView } from "./components/modules/Students/Student Promotion/StudentPromotionView";
import { CertificatesView } from "./components/modules/Certificates/CertificatesView";
import { AlumniView } from "./components/modules/Students/AlumniView";
import { StaffList } from "./components/modules/Staff/StaffList";
import { StaffRequestsView } from "./components/modules/Staff/StaffRequestsView";
import { TeacherProfileView } from "./components/modules/Staff/TeacherProfileView";
import { StaffRegistrationPage } from "./components/modules/Staff/StaffRegistrationPage";
import { LeaveManagementView } from "./components/modules/Staff/LeaveManagementView";
import { StaffAttendanceView } from "./components/modules/Staff/StaffAttendanceView";
import { PayrollModuleView } from "./components/modules/Staff/PayrollModuleViewSimple";
import { TeacherPayslipsView } from "./components/modules/Staff/TeacherPayslipsView";
import { DriverProfileView } from "./components/modules/Staff/DriverProfileView";
import { DriverAttendanceView } from "./components/modules/Staff/DriverAttendanceView";
import { DriverLeaveView } from "./components/modules/Staff/DriverLeaveView";
import { DriverPayslipsView } from "./components/modules/Staff/DriverPayslipsView";
import { AdmissionsView } from "./components/modules/Admissions/AdmissionsView";
import { AcademicDashboardView } from "./components/modules/Academics/AcademicDashboardView";
import { ClassManagementWorkspace } from "./components/modules/Academics/ClassManagementWorkspace";
import { SubjectsView } from "./components/modules/Academics/SubjectsView";
import { AttendanceView } from "./components/modules/Attendance/AttendanceView";
import { TimetableView } from "./components/modules/Timetable/TimetableView";
import { ExaminationView } from "./components/modules/Examination/ExaminationView";
import { MarksEntryView } from "./components/modules/Examination/MarksEntryView";
import { ClassTeacherMarksEntryView } from "./components/modules/Examination/ClassTeacherMarksEntryView";
import { GlobalReportCardsView } from "./components/modules/Examination/GlobalReportCardsView";
import { HomeworkView } from "./components/modules/Homework/HomeworkView";
import { ParentHomeworkView } from "./components/modules/Academics/ParentHomeworkView";
import { ParentTimetableView } from "./components/modules/Academics/ParentTimetableView";
import { ParentExaminationView } from "./components/modules/Academics/ParentExaminationView";
import { ParentTeacherInfoView } from "./components/modules/Academics/ParentTeacherInfoView";
import { ParentBusInfoView } from "./components/modules/Transport/ParentBusInfoView";
import { ParentAttendanceView } from "./components/modules/Attendance/ParentAttendanceView";
import { ParentFinanceView } from "./components/modules/Dashboard/ParentFinanceView";
import { ParentHostelView } from "./components/modules/Dashboard/ParentHostelView";
import { FinanceContainerView } from "./components/modules/Finance/FinanceContainerView";
import { UniformContainerView } from "./components/modules/Uniform/UniformContainerView";
import { LibraryView } from "./components/modules/Library/LibraryView";
import { LibrarianAttendanceView } from "./components/modules/Library/LibrarianAttendanceView";
import { LibraryTimetableView } from "./components/modules/Library/LibraryTimetableView";
import { TransportView } from "./components/modules/Transport/TransportView";
import { TransportContainerView } from "./components/modules/Transport/TransportContainerView";
import { DriverTransportPortalView } from "./components/modules/Transport/DriverTransportPortalView";
import { HostelView } from "./components/modules/Hostel/HostelView";
import { HostelContainerView } from "./components/modules/Hostel/HostelContainerView";
import { InventoryView } from "./components/modules/Inventory/InventoryView";
import { CommunicationView } from "./components/modules/School Administration/Communication Hub/CommunicationView";
import { EventsView } from "./components/modules/School Administration/Events & Holidays/EventsView";
import { ReportsView } from "./components/modules/School Administration/School Reports/ReportsView";
import { UserManagementView } from "./components/modules/UserManagement/UserManagementView";
import { SettingsView } from "./components/modules/Settings/SettingsView";
import { TrainingContainerView } from "./components/modules/School Administration/Faculty Development & Training/TrainingContainerView";
import { StaffLettersManagementView } from "./components/modules/Staff/Letters/StaffLettersManagementView";
import { SuperAdminDashboardView } from "./components/modules/SuperAdmin/SuperAdminDashboardView";
import { SuperAdminSchoolsView } from "./components/modules/SuperAdmin/SuperAdminSchoolsView";
import { SuperAdminPackagesView } from "./components/modules/SuperAdmin/SuperAdminPackagesView";
import { SuperAdminDomainsView } from "./components/modules/SuperAdmin/SuperAdminDomainsView";
import { SuperAdminTransactionsView } from "./components/modules/SuperAdmin/SuperAdminTransactionsView";
import { SuperAdminMetricsView } from "./components/modules/SuperAdmin/SuperAdminMetricsView";
import { SuperAdminTicketsView } from "./components/modules/SuperAdmin/SuperAdminTicketsView";
import { SuperAdminAuditView } from "./components/modules/SuperAdmin/SuperAdminAuditView";
import { SuperAdminProfileView } from "./components/modules/SuperAdmin/SuperAdminProfileView";
// import { AiAssistantView } from "./components/modules/AiAssistant/AiAssistantView"; /* Temporarily commented out */

const formatEmailToName = (email?: string): string => {
  if (!email || !email.includes('@')) return '';
  const username = email.split('@')[0];
  const parts = username.split(/[._-]/);
  return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
};

const preloadLoginAssets = () => {
  void import("./components/modules/Auth/landing/three/LoginEduScene").catch(() => {});
};

const MainLayout: React.FC = () => {
  const { isAuthenticated, user, setUser, role, setRole } = useAuth();
  const { staff, driverMasters, students, admissions } = useData();
  const { setIsSuperAdminScreen, setIsLandingPage } = useTheme();
  const [activeModule, setActiveModuleState] = useState<string>(() => {
    try {
      const isTimeout = localStorage.getItem("session_timeout_occurred") === "true";
      const resume = isTimeout ? localStorage.getItem("session_resume_module") : null;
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

  const setActiveModule = useCallback((mod: string | ((prev: string) => string)) => {
    setActiveModuleState((prev) => {
      const next = typeof mod === "function" ? mod(prev) : mod;
      const target = next === "academic-history" ? "students" : next;
      try {
        localStorage.setItem("active_module", target);
      } catch {}
      return target;
    });
  }, []);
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
  const [selectedPortalRole, setSelectedPortalRole] = useState<string | undefined>(undefined);
  const [isAuthTransitioning, setIsAuthTransitioning] = useState<boolean>(false);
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

    window.addEventListener('navigate_module', handleModuleNav as EventListener);
    window.addEventListener('session_expired', handleSessionExpired);
    window.addEventListener('auth_unauthorized', handleSessionExpired);
    window.addEventListener('hashchange', syncAuthViewFromUrl);
    window.addEventListener('popstate', syncAuthViewFromUrl);

    return () => {
      window.removeEventListener('navigate_module', handleModuleNav as EventListener);
      window.removeEventListener('session_expired', handleSessionExpired);
      window.removeEventListener('auth_unauthorized', handleSessionExpired);
      window.removeEventListener('hashchange', syncAuthViewFromUrl);
      window.removeEventListener('popstate', syncAuthViewFromUrl);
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
        const isTimeout = localStorage.getItem("session_timeout_occurred") === "true";
        setActiveModuleState("dashboard");
        try {
          if (isTimeout) {
            const resumeMod = localStorage.getItem("session_resume_module") || localStorage.getItem("active_module");
            if (resumeMod && resumeMod !== "dashboard") {
              localStorage.setItem("session_resume_module", resumeMod);
            }
          } else {
            localStorage.removeItem("session_resume_module");
            localStorage.removeItem("settings_active_tab");
            try { sessionStorage.removeItem("settings_active_tab"); } catch {}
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
        const isTimeout = localStorage.getItem("session_timeout_occurred") === "true";
        const resumeMod = isTimeout ? localStorage.getItem("session_resume_module") : null;
        const targetMod = (resumeMod && resumeMod !== "dashboard") ? resumeMod : "dashboard";
        setActiveModuleState(targetMod);
        try {
          localStorage.setItem("active_module", targetMod);
          localStorage.removeItem("session_resume_module");
          localStorage.removeItem("session_timeout_occurred");
          if (!isTimeout) {
            localStorage.removeItem("settings_active_tab");
            try { sessionStorage.removeItem("settings_active_tab"); } catch {}
          }
          if (window.location.hash === "#login") {
            window.history.replaceState(null, "", window.location.pathname + window.location.search);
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

  const isSuperAdmin = userRole.includes("super admin") || userRole.includes("superadmin") || (role || "").toLowerCase().includes("super");

  useEffect(() => {
    if (!isAuthenticated) {
      setIsSuperAdminScreen(false);
      setIsLandingPage(true);
      return;
    }
    setIsLandingPage(false);
    const isSuperAdminView =
      activeModule.startsWith("superadmin-") ||
      (isSuperAdmin && (activeModule === "dashboard" || activeModule === "profile" || activeModule === "my-profile"));
    setIsSuperAdminScreen(isSuperAdminView);
  }, [isAuthenticated, activeModule, isSuperAdmin, setIsSuperAdminScreen, setIsLandingPage]);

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

    window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      setShowLogin(true);
      setAuthFadeOut(false);
      setIsAuthTransitioning(false);
      window.setTimeout(() => {
        authTransitionLockRef.current = false;
      }, prefersReduced ? 20 : 280);
    }, prefersReduced ? 0 : 220);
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
        currentUrl.searchParams.has("portal") || currentUrl.searchParams.has("tenant");
      currentUrl.searchParams.delete("portal");
      currentUrl.searchParams.delete("tenant");
      currentUrl.hash = "";

      if (!hadPortalParam && window.history.state?.view === "login") {
        window.setTimeout(() => {
          window.history.back();
          setAuthFadeOut(false);
          window.setTimeout(() => {
            authTransitionLockRef.current = false;
          }, 260);
        }, prefersReduced ? 0 : 180);
        return;
      }

      window.history.pushState(
        { view: "landing" },
        "",
        currentUrl.pathname + currentUrl.search,
      );
    } catch {}

    window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      setShowLogin(false);
      setAuthFadeOut(false);
      setRouteSyncTick((n) => n + 1);
      window.setTimeout(() => {
        authTransitionLockRef.current = false;
      }, 260);
    }, prefersReduced ? 0 : 180);
  }, []);

  const isCustomerPortalRequested = typeof window !== 'undefined' && Boolean(
    new URLSearchParams(window.location.search).get('portal') === 'customer' ||
    (new URLSearchParams(window.location.search).get('tenant') && window.location.hash === '#login')
  );

  if (!isAuthenticated || isCustomerPortalRequested) {
    const activeAuthView = showLogin || isCustomerPortalRequested;

    return (
      <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-[#eef7fe] via-[#e2f2fd] to-[#f5f9fc]">
        <div
          key={activeAuthView ? "login-view" : "landing-view"}
          className={`min-h-screen w-full transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            authFadeOut ? "opacity-0 scale-[0.988]" : "opacity-100 scale-100"
          }`}
          style={{ willChange: "opacity, transform" }}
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
      if (!hasModuleAccess(role || userRole, "fees")) {
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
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
      if (!hasModuleAccess(role || userRole, "transport")) {
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      }
      return (
        <TransportContainerView
          initialTab={activeModule}
          onTabChange={setActiveModule}
        />
      );
    }

    if (activeModule.startsWith("hostel-")) {
      if (userRole === "parent" || userRole === "student") {
        return <ParentHostelView />;
      }
      if (!hasModuleAccess(role || userRole, "hostel")) {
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
      if (userRole === "parent" || userRole === "student" || !hasModuleAccess(role || userRole, "uniforms")) {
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
      if (["teacher", "hostel warden", "warden", "librarian", "driver", "staff"].includes(userRole))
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
        if (userRole === "super admin" || userRole === "superadmin" || (role || "").toLowerCase() === "super admin") {
          return <SuperAdminDashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      case "superadmin-dashboard":
        return <SuperAdminDashboardView onNavigate={(mod) => setActiveModule(mod)} />;
      case "superadmin-schools":
      case "companies":
        return <SuperAdminSchoolsView onNavigate={(mod) => setActiveModule(mod)} />;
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
        return <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />;
      case "profile":
      case "my-profile":
        if (isSuperAdmin) {
          return <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return !hasModuleAccess(role || userRole, "settings") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <SettingsView />
        );
      case "students":
      case "student-directory":
        return !hasModuleAccess(role || userRole, "students") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <StudentList onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "academic-history":
        return <StudentList onNavigate={(mod) => setActiveModule(mod)} />;
      case "student-promotion":
        return !hasModuleAccess(role || userRole, "student-promotion") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <StudentPromotionView />
        );
      case "certificates":
      case "transfer-certificates":
        return !hasModuleAccess(role || userRole, "certificates") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <CertificatesView
            onNavigateToSettings={() => setActiveModule("settings")}
          />
        );
      case "alumni":
        return !hasModuleAccess(role || userRole, "alumni") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <AlumniView />
        );
      case "driver-profile":
        return <DriverProfileView />;
      case "warden-profile":
      case "teacher-profile":
      case "teacher-my-profile":
        if (userRole === "driver" || userRole.includes("driver") || userRole.includes("attendant")) {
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
        if (userRole === "teacher" || userRole === "hostel warden" || userRole === "warden" || userRole === "accountant" || userRole === "finance" || userRole === "librarian" || userRole === "driver" || userRole === "staff") return <TeacherProfileView />;
        return <StaffList onNavigate={setActiveModule} />;
      case "staff-letters":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        if (userRole === "teacher" || userRole === "hostel warden" || userRole === "warden" || userRole === "accountant" || userRole === "finance" || userRole === "librarian" || userRole === "driver" || userRole === "staff") return <TeacherProfileView />;
        return <StaffLettersManagementView onNavigate={setActiveModule} />;
      case "staff-non-teaching":
        if (["teacher", "librarian", "hostel warden", "warden", "accountant", "finance", "driver", "staff"].includes(userRole)) return <TeacherProfileView />;
        return userRole === "parent" || userRole === "student" ? (
          <ParentTeacherInfoView />
        ) : (
          <StaffList initialCategory="Staff" onNavigate={setActiveModule} />
        );
      case "staff-add":
        if (["teacher", "librarian", "hostel warden", "warden", "accountant", "finance", "driver", "staff"].includes(userRole)) return <TeacherProfileView />;
        return userRole === "parent" || userRole === "student" ? (
          <ParentTeacherInfoView />
        ) : (
          <StaffRegistrationPage onNavigate={setActiveModule} />
        );
      case "driver-attendance":
      case "staff-attendance":
        if (userRole === "parent" || userRole === "student")
          return <ParentTeacherInfoView />;
        return <StaffAttendanceView onNavigate={(mod) => setActiveModule(mod)} />;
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
        return !hasModuleAccess(role || userRole, "admissions") ? (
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
        ) : !hasModuleAccess(role || userRole, "academics") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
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
        if (!hasModuleAccess(role || userRole, "academics")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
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
        ) : !hasModuleAccess(role || userRole, "subjects") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <SubjectsView />
        );
      case "attendance":
        return userRole === "parent" || userRole === "student" ? (
          <ParentAttendanceView />
        ) : (
          <AttendanceView />
        );
      case "timetable":
        return userRole === "parent" || userRole === "student" ? (
          <ParentTimetableView />
        ) : !hasModuleAccess(role || userRole, "timetable") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <TimetableView onNavigate={(mod) => setActiveModule(mod)} />
        );
      case "examination":
        return userRole === "parent" || userRole === "student" ? (
          <ParentExaminationView />
        ) : (
          <ExaminationView />
        );
      case "marks-entry":
      case "teacher-marks-entry":
      case "examination-marks":
      case "examination-marks-entry":
        if (userRole === "parent" || userRole === "student") return <ParentExaminationView />;
        if (!hasModuleAccess(role || userRole, "marks-entry")) return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        return <ClassTeacherMarksEntryView onNavigate={setActiveModule} />;
      case "report-cards":
      case "examination-report-cards":
        return userRole === "parent" || userRole === "student" ? (
          <ParentExaminationView />
        ) : (
          <GlobalReportCardsView onNavigate={setActiveModule} />
        );
      case "homework":
        return userRole === "parent" || userRole === "student" ? (
          <ParentHomeworkView />
        ) : (
          <HomeworkView />
        );
      case "fees":
        if (userRole === "parent" || userRole === "student") {
          return (
            <ParentFinanceView
              activeTab="parent-fee-dues"
              onTabChange={setActiveModule}
            />
          );
        }
        if (!hasModuleAccess(role || userRole, "fees")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return (
          <FinanceContainerView
            initialTab="fee-collection"
            onTabChange={setActiveModule}
          />
        );
      case "uniforms":
        return !hasModuleAccess(role || userRole, "uniforms") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <UniformContainerView
            initialTab="uniform-dashboard"
            onTabChange={setActiveModule}
          />
        );
      case "library":
        return !hasModuleAccess(role || userRole, "library") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <LibraryView initialPhase="phase1" initialTab="dashboard" />
        );
      case "library-books":
        return !hasModuleAccess(role || userRole, "library") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <LibraryView initialPhase="phase1" initialTab="books" />
        );
      case "library-issue":
      case "library-return":
      case "library-fines":
        if (userRole === "parent" || userRole === "student" || !hasModuleAccess(role || userRole, "library")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return activeModule === "library-issue"
          ? <LibraryView initialPhase="phase2" initialTab="issue" />
          : activeModule === "library-return"
          ? <LibraryView initialPhase="phase2" initialTab="return" />
          : <LibraryView initialPhase="phase3" initialTab="fines" />;
      case "librarian-attendance":
      case "library-attendance":
        if (userRole !== "librarian") {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return <LibrarianAttendanceView />;
      case "library-timetable":
        if (userRole === "parent" || !hasModuleAccess(role || userRole, "library")) {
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
        if (!hasModuleAccess(role || userRole, "transport")) {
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
        if (!hasModuleAccess(role || userRole, "hostel")) {
          return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return (
          <HostelContainerView
            initialTab={activeModule}
            onTabChange={setActiveModule}
          />
        );
      case "inventory":
        return !hasModuleAccess(role || userRole, "inventory") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <InventoryView />
        );
      case "chat":
        return <CommunicationView initialTab="chat" />;
      case "meetings":
        return <CommunicationView initialTab="meetings" />;
      case "communication":
        return <CommunicationView />;
      case "events":
        return <EventsView />;
      case "training":
        return !hasModuleAccess(role || userRole, "training") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <TrainingContainerView />
        );
      case "reports":
        return !hasModuleAccess(role || userRole, "reports") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <ReportsView />
        );
      case "users":
      case "roles":
        return !hasModuleAccess(role || userRole, "users") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <UserManagementView />
        );
      case "settings":
        if (isSuperAdmin) {
          return <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return !hasModuleAccess(role || userRole, "settings") ? (
          <DashboardView onNavigate={(mod) => setActiveModule(mod)} />
        ) : (
          <SettingsView />
        );
      case "profile-completion":
      case "edit-profile":
        if (isSuperAdmin) {
          return <SuperAdminProfileView onNavigate={(mod) => setActiveModule(mod)} />;
        }
        return (
          <ProfileCompletionView
            onComplete={() => setActiveModule("dashboard")}
          />
        );
      default:
        return <DashboardView onNavigate={(mod) => setActiveModule(mod)} />;
    }
  };

  return (
    <div className="min-h-screen bg-brand-50 dark:bg-brand-950 text-slate-900 dark:text-slate-100 font-sans overflow-x-hidden">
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
        className={`pt-[106px] sm:pt-20 pb-4 sm:pb-6 px-3 sm:px-6 transition-all duration-300 print:ml-0 print:m-0 print:p-0 print:w-full ml-0 ${
          collapsed ? "lg:ml-20" : "lg:ml-56"
        }`}
      >
        <ErrorBoundary key={activeModule}>
          {renderModuleContent()}
        </ErrorBoundary>
      </main>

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

      {themeStudioOpen && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-md animate-in fade-in"
          onClick={() => setThemeStudioOpen(false)}
        >
          <div
            className="glass-surface rounded-2xl sm:rounded-3xl max-w-xl w-full shadow-2xl border border-white/60 dark:border-white/10 relative my-auto overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <ThemeCustomizer onClose={() => setThemeStudioOpen(false)} />
          </div>
        </div>,
        document.body
      )}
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
                      <MainLayout />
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
