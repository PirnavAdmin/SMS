import React, { useState } from "react";
import {
  LayoutDashboard,
  HeartPulse,
  Users,
  User,
  UserCheck,
  GraduationCap,
  IndianRupee,
  CalendarCheck,
  BookOpen,
  Clock,
  Award,
  FileText,
  FileCheck,
  Library,
  Bus,
  Home,
  Package,
  Megaphone,
  MessagesSquare,
  Calendar,
  BarChart3,
  Settings,
  ChevronRight,
  School,
  Shirt,
  Layers,
  Tag,
  UserPlus,
  Gift,
  Percent,
  AlertTriangle,
  Route,
  Bed,
  Receipt,
  ReceiptIndianRupee,
  RotateCcw,
  FileSpreadsheet,
  SlidersHorizontal,
  ChevronDown,
  Building2,
  Presentation,
  Link2,
  TrendingUp,
  ClipboardList,
  X,
  Globe,
  CreditCard,
  Activity,
  LifeBuoy,
  ShieldAlert,
  Sparkles,
  Bot,
  Trophy,
  UtensilsCrossed,
  Flame,
  QrCode,
  Boxes,
  Store,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { hasModuleAccess } from "../../utils/rbac";
import { resolveMediaUrl } from "../../utils/mediaUtils";
import { normalizeStudentType } from "../../utils/studentTypeUtils";
import { fetchCompanyProfileApi } from "../../api/superadmin";
import { fetchPendingStaffRequestsCountApi } from "../../api/staffLetters";

interface SidebarProps {
  activeModule: string;
  setActiveModule: (mod: string) => void;
  collapsed: boolean;
  setCollapsed: (col: boolean) => void;
  mobileOpen?: boolean;
  setMobileOpen?: (open: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  setActiveModule,
  collapsed,
  setCollapsed,
  mobileOpen = false,
  setMobileOpen,
}) => {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 1024;
    }
    return true;
  });

  React.useEffect(() => {
    const handleResize = () => {
      const desktop = window.innerWidth >= 1024;
      setIsDesktop(desktop);
      if (desktop && mobileOpen && setMobileOpen) {
        setMobileOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [mobileOpen, setMobileOpen]);

  React.useEffect(() => {
    if (!isDesktop && mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isDesktop, mobileOpen]);

  const effectiveCollapsed = isDesktop ? collapsed : false;

  const handleNav = (mod: string) => {
    setActiveModule(mod);
    if (!isDesktop && setMobileOpen) {
      setMobileOpen(false);
    }
  };
  const authCtx = useAuth() || {};
  const role = authCtx.role || 'admin';
  const user = authCtx.user;
  const selectedBranch = authCtx.selectedBranch;
  const selectedAcademicYear = authCtx.selectedAcademicYear;
  const safeRole = (role || user?.role || '').toLowerCase();
  const isSuperAdmin = safeRole.includes("super admin") || safeRole.includes("superadmin");
  const isAdmin = safeRole.includes("admin") || safeRole.includes("principal");
  const staffIdentityText = `${safeRole} ${user?.role || ''} ${user?.designation || ''} ${user?.department || ''}`.toLowerCase();
  const isCanteenUser = !isSuperAdmin && !isAdmin && (
    staffIdentityText.includes("canteen") ||
    staffIdentityText.includes("cafeteria") ||
    staffIdentityText.includes("kitchen") ||
    staffIdentityText.includes("mess supervisor") ||
    staffIdentityText.includes("mess manager") ||
    staffIdentityText.includes("chef")
  );
  const effectiveRbacRole = isCanteenUser ? "Canteen Staff" : (role || '');
  const dataCtx = useData() || {};
  const schoolProfile = dataCtx.schoolProfile;
  const admissions = Array.isArray(dataCtx.admissions) ? dataCtx.admissions : [];
  const students = Array.isArray(dataCtx.students) ? dataCtx.students : [];
  const studentHostels = Array.isArray(dataCtx.studentHostels) ? dataCtx.studentHostels : [];
  const studentTransports = Array.isArray(dataCtx.studentTransports) ? dataCtx.studentTransports : [];

  const [superAdminLogo, setSuperAdminLogo] = useState<string>("");

  React.useEffect(() => {
    if (isSuperAdmin) {
      fetchCompanyProfileApi()
        .then((res) => {
          setSuperAdminLogo(res?.logoUrl || "");
        })
        .catch(() => setSuperAdminLogo(""));
    }
  }, [isSuperAdmin]);

  React.useEffect(() => {
    const handleSuperAdminUpdate = () => {
      if (isSuperAdmin) {
        fetchCompanyProfileApi()
          .then((res) => {
            setSuperAdminLogo(res?.logoUrl || "");
          })
          .catch(() => setSuperAdminLogo(""));
      }
    };
    window.addEventListener("superadmin_profile_updated", handleSuperAdminUpdate);
    return () => {
      window.removeEventListener("superadmin_profile_updated", handleSuperAdminUpdate);
    };
  }, [isSuperAdmin]);

  const resolveActiveLogo = () => {
    if (isSuperAdmin) {
      return superAdminLogo || "";
    }
    // For School Admin, Teacher, Student, Parent, Staff:
    // Strictly return the school/tenant logo from DB state, NEVER localStorage or superadmin logo!
    return schoolProfile?.logoUrl || "";
  };

  const [currentLogoUrl, setCurrentLogoUrl] = useState<string>(() => resolveActiveLogo());
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [logoMeta, setLogoMeta] = useState<{ width: number; height: number; ratio: number } | null>(null);

  React.useEffect(() => {
    const updateLogo = () => {
      setCurrentLogoUrl(resolveActiveLogo());
      setLogoLoadError(false);
    };

    updateLogo();

    window.addEventListener("school_profile_updated", updateLogo);
    window.addEventListener("storage", updateLogo);
    return () => {
      window.removeEventListener("school_profile_updated", updateLogo);
      window.removeEventListener("storage", updateLogo);
    };
  }, [isSuperAdmin, superAdminLogo, schoolProfile?.logoUrl]);

  const handleSidebarLogoLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth && img.naturalHeight) {
      setLogoMeta({
        width: img.naturalWidth,
        height: img.naturalHeight,
        ratio: img.naturalWidth / img.naturalHeight,
      });
    }
  };

  const handleSidebarLogoError = () => {
    setLogoLoadError(true);
  };

  let isHosteller = true;
  let usesTransport = true;
  let resolvedStudent: any = null;
  let isResidential = false;

  if (safeRole === "student" || safeRole === "parent") {
    const userEmail = (user?.email || '').toLowerCase().trim();
    const rawUserPhone = String(user?.phone || (user as any)?.mobileNumber || '').trim();
    const userPhone = rawUserPhone.replace(/\D/g, '');
    const userId = String(user?.id || '').trim().toLowerCase();
    const userAdm = String((user as any)?.admissionNo || (user as any)?.admissionNumber || (user as any)?.admNo || '').trim().toLowerCase();
    const userRoll = String((user as any)?.rollNo || (user as any)?.rollNumber || (user as any)?.empId || '').trim().toLowerCase();
    const userStudentId = String((user as any)?.studentId || '').trim().toLowerCase();
    const rawUserName = (user?.name || (user as any)?.fullName || (user as any)?.studentName || '').trim().toLowerCase();
    const isNameReal = rawUserName && !['student', 'user', 'demo', 'test', 'admin'].includes(rawUserName);

    const identifierFromPhone = /^(stu|adm|reg)-/i.test(rawUserPhone) ? rawUserPhone.toLowerCase() : '';
    const identifierFromEmail = /^([a-z0-9_-]+)@/i.exec(userEmail)?.[1]?.toLowerCase() || '';
    const regFromEmail = /^(stu|adm|reg)-/i.test(identifierFromEmail) ? identifierFromEmail : '';

    // 1. Match from students array
    const matchedStudents = (students || []).filter((s: any) => {
      if (!s) return false;
      const stStatus = String(s.status || '').toLowerCase().trim();
      if (stStatus && ['inactive', 'rejected', 'deleted', 'left', 'discontinued'].includes(stStatus)) return false;

      const sId = String(s.id || '').trim().toLowerCase();
      const sAdm = String(s.admissionNo || s.admissionNumber || s.admNo || '').trim().toLowerCase();
      const sRoll = String(s.rollNo || s.rollNumber || s.registrationNo || '').trim().toLowerCase();
      const sStudentId = String(s.studentId || '').trim().toLowerCase();
      const sEmail = String(s.email || s.studentEmail || s.contactEmail || '').trim().toLowerCase();
      const sPhone = String(s.phone || s.mobileNumber || s.contactNumber || '').replace(/\D/g, '');
      const sFullName = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
      const sName = String(s.name || s.studentName || '').trim().toLowerCase();

      if (safeRole === "student") {
        const nameMatches = isNameReal && (
          sFullName === rawUserName ||
          sName === rawUserName ||
          (s.firstName && s.lastName && rawUserName.includes(s.firstName.toLowerCase()) && rawUserName.includes(s.lastName.toLowerCase())) ||
          (sName && (rawUserName.includes(sName) || sName.includes(rawUserName)))
        );

        if (userAdm && (sAdm === userAdm || sRoll === userAdm)) return true;
        if (userRoll && (sRoll === userRoll || sAdm === userRoll || sStudentId === userRoll)) return true;
        if (userStudentId && (sId === userStudentId || sStudentId === userStudentId)) return true;
        if (identifierFromPhone && (sRoll === identifierFromPhone || sAdm === identifierFromPhone || sStudentId === identifierFromPhone)) return true;
        if (regFromEmail && (sRoll === regFromEmail || sAdm === regFromEmail || sStudentId === regFromEmail)) return true;
        if (nameMatches) return true;
        if (userId && (sId === userId || sAdm === userId || sRoll === userId || sStudentId === userId)) {
          if (!isNameReal || nameMatches || !sName) return true;
        }
        if (userEmail && !userEmail.endsWith('@school.internal') && sEmail === userEmail) return true;
        if (userPhone && userPhone.length >= 7 && sPhone && (sPhone.endsWith(userPhone) || userPhone.endsWith(sPhone))) return true;
        return false;
      } else {
        // Parent
        const fPhone = String(s.fatherPhone || s.fatherMobile || '').replace(/\D/g, '');
        const mPhone = String(s.motherPhone || s.motherMobile || '').replace(/\D/g, '');
        const pPhone = String(s.parentPhone || s.guardianPhone || '').replace(/\D/g, '');

        const fEmail = String(s.fatherEmail || '').trim().toLowerCase();
        const mEmail = String(s.motherEmail || '').trim().toLowerCase();
        const pEmail = String(s.parentEmail || s.guardianEmail || s.contactEmail || '').trim().toLowerCase();

        if (userPhone && userPhone.length >= 7 && (
          (fPhone && (fPhone.endsWith(userPhone) || userPhone.endsWith(fPhone))) ||
          (mPhone && (mPhone.endsWith(userPhone) || userPhone.endsWith(mPhone))) ||
          (pPhone && (pPhone.endsWith(userPhone) || userPhone.endsWith(pPhone))) ||
          (sPhone && (sPhone.endsWith(userPhone) || userPhone.endsWith(sPhone)))
        )) return true;

        if (userEmail && !userEmail.endsWith('@school.internal') && (
          fEmail === userEmail ||
          mEmail === userEmail ||
          pEmail === userEmail ||
          sEmail === userEmail
        )) return true;

        return false;
      }
    });

    // 2. Match from admissions array
    const matchedAdmissions = (admissions || []).filter((a: any) => {
      if (!a) return false;
      const aStatus = String(a.status || '').toLowerCase().trim();
      if (aStatus && ['rejected', 'cancelled', 'deleted'].includes(aStatus)) return false;

      const aId = String(a.id || '').trim().toLowerCase();
      const aAdm = String(a.admissionNo || a.admissionNumber || '').trim().toLowerCase();
      const aReg = String(a.registrationNo || a.applicationNo || '').trim().toLowerCase();
      const aName = String(a.applicantName || `${a.firstName || ''} ${a.lastName || ''}`).trim().toLowerCase();
      const aEmail = String(a.email || a.studentEmail || '').trim().toLowerCase();
      const aPhone = String(a.phone || a.mobileNumber || '').replace(/\D/g, '');

      if (safeRole === "student") {
        const nameMatches = isNameReal && (
          aName === rawUserName ||
          (a.firstName && a.lastName && rawUserName.includes(a.firstName.toLowerCase()) && rawUserName.includes(a.lastName.toLowerCase()))
        );

        if (userAdm && (aAdm === userAdm || aReg === userAdm)) return true;
        if (userRoll && (aReg === userRoll || aAdm === userRoll)) return true;
        if (userStudentId && (aId === userStudentId || aAdm === userStudentId)) return true;
        if (identifierFromPhone && (aReg === identifierFromPhone || aAdm === identifierFromPhone)) return true;
        if (regFromEmail && (aReg === regFromEmail || aAdm === regFromEmail)) return true;
        if (nameMatches) return true;
        if (userId && (aId === userId || aAdm === userId || aReg === userId)) {
          if (!isNameReal || nameMatches || !aName) return true;
        }
        if (userEmail && !userEmail.endsWith('@school.internal') && aEmail === userEmail) return true;
        if (userPhone && userPhone.length >= 7 && aPhone && (aPhone.endsWith(userPhone) || userPhone.endsWith(aPhone))) return true;
        return false;
      } else {
        // Parent
        const fContact = String(a.fatherContact || a.fatherMobileNo || a.fatherPhone || '').replace(/\D/g, '');
        const mContact = String(a.motherContact || a.motherMobileNo || a.motherPhone || '').replace(/\D/g, '');
        const pEmail = String(a.parentEmail || a.fatherEmail || a.motherEmail || '').trim().toLowerCase();

        if (userPhone && userPhone.length >= 7 && (
          (fContact && (fContact.endsWith(userPhone) || userPhone.endsWith(fContact))) ||
          (mContact && (mContact.endsWith(userPhone) || userPhone.endsWith(mContact))) ||
          (aPhone && (aPhone.endsWith(userPhone) || userPhone.endsWith(aPhone)))
        )) return true;

        if (userEmail && !userEmail.endsWith('@school.internal') && (
          pEmail === userEmail ||
          aEmail === userEmail
        )) return true;

        return false;
      }
    });

    // 3. Resolve active student record
    resolvedStudent = (() => {
      if (matchedStudents.length > 0) {
        const s: any = matchedStudents[0];
        return {
          ...s,
          studentName: isNameReal ? user?.name || '' : (`${s.firstName || ''} ${s.lastName || ''}`.trim() || s.name || s.studentName || 'Student'),
          className: s.className || s.class || s.grade || (user as any)?.className || '',
          section: s.section || s.sectionName || (user as any)?.section || '',
          admissionNo: s.admissionNo || s.admNo || s.admissionNumber || (user as any)?.admissionNo || String(s.id || ''),
          studentType: s.studentType || s.residentialStatus || s.residenceType || s.facilityOpted,
        };
      }
      if (matchedAdmissions.length > 0) {
        const a: any = matchedAdmissions[0];
        const appName = isNameReal ? user?.name || '' : (a.applicantName || `${a.firstName || ''} ${a.lastName || ''}`.trim() || 'Student');
        return {
          ...a,
          id: String(a.id),
          studentName: appName,
          className: a.appliedClass?.className || a.className || a.appliedClass || (user as any)?.className || '',
          section: a.section || (user as any)?.section || 'A',
          admissionNo: a.admissionNo || a.admissionNumber || a.registrationNo || (user as any)?.admissionNo || '',
          studentType: a.studentType || a.residentialStatus || a.residenceType || a.facilityOpted,
        };
      }
      const nameToUse = (user?.name && !['student', 'user'].includes(user.name.toLowerCase()))
        ? user.name
        : ((user?.email || '').split('@')[0].split(/[._-]/).map((p: string) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ') || 'Student');
      return {
        id: userId || '1',
        studentName: nameToUse,
        className: (user as any)?.className || (user as any)?.class || '',
        section: (user as any)?.section || '',
        admissionNo: (user as any)?.admissionNo || (user as any)?.admNo || (user as any)?.rollNo || '',
        studentType: (user as any)?.studentType || (user as any)?.residentialStatus || (user as any)?.residenceType || (user as any)?.facilityOpted,
      };
    })();

    const studentIds = new Set<string>([
      ...matchedStudents.map((s: any) => String(s.id || s.studentId || '').trim().toLowerCase()),
      ...matchedAdmissions.map((a: any) => String(a.id || '').trim().toLowerCase()),
      ...(userAdm ? [userAdm] : []),
      ...(userStudentId ? [userStudentId] : []),
      ...(userId ? [userId] : []),
      ...(resolvedStudent?.id ? [String(resolvedStudent.id).toLowerCase()] : [])
    ].filter(Boolean));

    const studentAdmissions = new Set<string>([
      ...matchedStudents.map((s: any) => String(s.admissionNo || s.admissionNumber || '').trim().toLowerCase()),
      ...matchedAdmissions.map((a: any) => String(a.admissionNo || a.admissionNumber || a.registrationNo || '').trim().toLowerCase()),
      ...(userAdm ? [userAdm] : []),
      ...(resolvedStudent?.admissionNo ? [String(resolvedStudent.admissionNo).toLowerCase()] : [])
    ].filter(Boolean));

    // Check Hostel Enrollment
    const hasHostelRecord = (studentHostels || []).some((sh: any) => {
      const shStatus = String(sh.status || '').toLowerCase().trim();
      const isActive = !shStatus || shStatus === 'active' || shStatus === 'occupied';
      if (!isActive) return false;
      const shStudentId = String(sh.studentId || '').trim().toLowerCase();
      const shAdmNo = String(sh.admissionNo || '').trim().toLowerCase();
      return (
        (shStudentId && (studentIds.has(shStudentId) || (userAdm && shStudentId === userAdm))) ||
        (shAdmNo && (studentAdmissions.has(shAdmNo) || (userAdm && shAdmNo === userAdm)))
      );
    });

    const isHostelTypeString = (val?: string) => {
      if (!val) return false;
      return normalizeStudentType(val) === 'Residential';
    };

    const hasHostelStudentType = matchedStudents.some((s: any) => {
      return (
        isHostelTypeString(s.studentType) ||
        isHostelTypeString(s.residentialStatus) ||
        isHostelTypeString(s.residenceType) ||
        isHostelTypeString(s.facilityOpted) ||
        Boolean(s.isHosteller || s.hostelBlock || s.hostelRoom || s.hostelBed)
      );
    });

    const hasHostelAdmission = matchedAdmissions.some((a: any) => {
      return (
        isHostelTypeString(a.studentType) ||
        isHostelTypeString(a.residentialStatus) ||
        isHostelTypeString(a.residenceType) ||
        isHostelTypeString(a.facilityOpted) ||
        Boolean(a.isHosteller || a.hostelBlock || a.hostelRoom || a.hostelBed || a.allocatedBedId)
      );
    });

    const userType = String((user as any)?.studentType || '').toLowerCase().trim();
    const hasHostelUser =
      isHostelTypeString(userType) ||
      isHostelTypeString((user as any)?.residentialStatus) ||
      isHostelTypeString((user as any)?.residenceType) ||
      Boolean((user as any)?.isHosteller || (user as any)?.hostelBlock);

    // Precise isResidential determination
    isResidential = (() => {
      if (hasHostelRecord) return true;
      const rawType = resolvedStudent?.studentType ||
        (resolvedStudent as any)?.residentialStatus ||
        (resolvedStudent as any)?.residenceType ||
        (resolvedStudent as any)?.facilityOpted ||
        (user as any)?.studentType ||
        (user as any)?.residentialStatus;
      if (rawType) {
        return normalizeStudentType(rawType) === "Residential";
      }
      if (
        resolvedStudent?.hostelBlock ||
        resolvedStudent?.hostelRoom ||
        resolvedStudent?.hostelBed ||
        (resolvedStudent as any)?.isHosteller
      ) {
        return true;
      }
      if (hasHostelStudentType || hasHostelAdmission || hasHostelUser) {
        return true;
      }
      return false;
    })();

    isHosteller = isResidential || hasHostelRecord || hasHostelStudentType || hasHostelAdmission || hasHostelUser;

    // Check Transport Enrollment
    const hasTransportRecord = (studentTransports || []).some((ta: any) => {
      const taStatus = String(ta.status || '').toLowerCase().trim();
      const isActive = !taStatus || taStatus === 'active' || taStatus === 'assigned';
      if (!isActive) return false;
      const taStudentId = String(ta.studentId || '').trim().toLowerCase();
      const taAdmNo = String(ta.admissionNo || '').trim().toLowerCase();
      return (
        (taStudentId && (studentIds.has(taStudentId) || (userAdm && taStudentId === userAdm))) ||
        (taAdmNo && (studentAdmissions.has(taAdmNo) || (userAdm && taAdmNo === userAdm)))
      );
    });

    const hasTransportField = matchedStudents.some((s: any) => {
      const isReq = s.transportRequired === true || String(s.transportRequired).toLowerCase() === 'true' || String(s.transportRequired).toLowerCase() === 'yes';
      const sType = String(s.studentType || '').toLowerCase();
      const typeHasTransport = sType.includes('transport') || sType.includes('bus');
      return (
        isReq ||
        typeHasTransport ||
        Boolean(s.busRoute && s.busRoute.trim()) ||
        Boolean(s.pickupPoint && s.pickupPoint.trim()) ||
        Boolean(s.dropPoint && s.dropPoint.trim()) ||
        Boolean(s.transportRoute || s.route || s.transport || s.busNumber || s.transportOpted || s.transportType || s.routeId)
      );
    });

    const hasTransportAdmission = matchedAdmissions.some((a: any) => {
      const isReq = a.transportRequired === true || String(a.transportRequired).toLowerCase() === 'true' || String(a.transportRequired).toLowerCase() === 'yes';
      return (
        isReq ||
        Boolean(a.busRoute && a.busRoute.trim()) ||
        Boolean(a.pickupPoint && a.pickupPoint.trim()) ||
        Boolean(a.dropPoint && a.dropPoint.trim()) ||
        Boolean(a.transportType && a.transportType.trim())
      );
    });

    const userReq = (user as any)?.transportRequired === true || String((user as any)?.transportRequired).toLowerCase() === 'true';
    const hasTransportUser =
      userReq ||
      Boolean((user as any)?.busRoute) ||
      Boolean((user as any)?.pickupPoint) ||
      Boolean((user as any)?.transport);

    usesTransport = !isResidential || hasTransportRecord || hasTransportField || hasTransportAdmission || hasTransportUser;
  }

  const isFinanceActive =
    activeModule.startsWith("finance-") ||
    activeModule === "fees" ||
    activeModule.startsWith("parent-fee-");
  const isHostelActive =
    activeModule.startsWith("hostel-") ||
    activeModule === "hostel" ||
    activeModule.startsWith("parent-hostel-") ||
    activeModule === "room-allocation" ||
    activeModule === "outpass" ||
    activeModule === "student-hostel";
  const isTransportActive =
    activeModule.startsWith("transport-") ||
    activeModule === "transport" ||
    activeModule.startsWith("parent-bus-") ||
    activeModule.startsWith("parent-transport-");
  const isUniformActive =
    activeModule.startsWith("uniform-") ||
    activeModule === "uniforms" ||
    activeModule === "uniform";
  const isLibraryActive =
    activeModule.startsWith("library") ||
    activeModule === "librarian-attendance";
  const isStaffActive =
    activeModule.startsWith("staff-") ||
    activeModule === "staff" ||
    activeModule === "teacher-profile" ||
    activeModule === "warden-profile" ||
    activeModule.startsWith("driver-") ||
    activeModule.startsWith("teacher-") ||
    activeModule.startsWith("warden-") ||
    activeModule.startsWith("parent-teacher-");
  const isAcademicsActive =
    activeModule.startsWith("academic-") ||
    activeModule === "academics" ||
    activeModule === "subjects" ||
    activeModule === "curriculum" ||
    activeModule === "timetable";
  const isSportsActive =
    activeModule === "sports" || activeModule.startsWith("sports-");
  const isCanteenActive =
    activeModule === "canteen" || activeModule.startsWith("canteen-");
  const isHealthActive =
    activeModule === "health" || activeModule.startsWith("health-");

  const [financeExpanded, setFinanceExpanded] = useState(isFinanceActive);
  const [hostelExpanded, setHostelExpanded] = useState(isHostelActive);
  const [transportExpanded, setTransportExpanded] = useState(isTransportActive);
  const [uniformExpanded, setUniformExpanded] = useState(isUniformActive);
  const [libraryExpanded, setLibraryExpanded] = useState(isLibraryActive);
  const [staffExpanded, setStaffExpanded] = useState(isStaffActive);
  const [academicsExpanded, setAcademicsExpanded] = useState(isAcademicsActive);
  const [sportsExpanded, setSportsExpanded] = useState(isSportsActive);
  const [canteenExpanded, setCanteenExpanded] = useState(isCanteenActive);
  const [healthExpanded, setHealthExpanded] = useState(isHealthActive);

  const [hoverFlyout, setHoverFlyout] = useState<{
    key: string;
    title: string;
    top: number;
    left: number;
    items: { id: string; label: string; icon: any }[];
  } | null>(null);
  const flyoutTimerRef = React.useRef<number | null>(null);
  const flyoutRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!hoverFlyout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHoverFlyout(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (flyoutRef.current && !flyoutRef.current.contains(e.target as Node)) {
        setHoverFlyout(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [hoverFlyout]);

  const openFlyout = (
    key: string,
    title: string,
    el: HTMLElement,
    items: { id: string; label: string; icon: any }[],
  ) => {
    if (flyoutTimerRef.current) window.clearTimeout(flyoutTimerRef.current);
    if (!items || items.length === 0) return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(items.length * 38 + 48, 420);
    const maxTop = Math.max(12, Math.min(rect.top, window.innerHeight - estHeight - 12));
    setHoverFlyout({ key, title, top: maxTop, left: rect.right + 8, items });
  };

  const scheduleCloseFlyout = () => {
    if (flyoutTimerRef.current) window.clearTimeout(flyoutTimerRef.current);
    flyoutTimerRef.current = window.setTimeout(() => setHoverFlyout(null), 150);
  };

  const cancelCloseFlyout = () => {
    if (flyoutTimerRef.current) window.clearTimeout(flyoutTimerRef.current);
  };

  const navRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (isFinanceActive) {
      setFinanceExpanded(true);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else if (isHostelActive) {
      setHostelExpanded(true);
      setFinanceExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else if (isTransportActive) {
      setTransportExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else if (isUniformActive) {
      setUniformExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else if (isLibraryActive) {
      setLibraryExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else if (isStaffActive) {
      setStaffExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else if (isAcademicsActive) {
      setAcademicsExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setSportsExpanded(false);
    } else if (isSportsActive) {
      setSportsExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setCanteenExpanded(false);
    } else if (isCanteenActive) {
      setCanteenExpanded(true);
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
    } else {
      setFinanceExpanded(false);
      setHostelExpanded(false);
      setTransportExpanded(false);
      setUniformExpanded(false);
      setLibraryExpanded(false);
      setStaffExpanded(false);
      setAcademicsExpanded(false);
      setSportsExpanded(false);
      setCanteenExpanded(false);
    }

    const timer = setTimeout(() => {
      if (navRef.current) {
        const activeElem = navRef.current.querySelector<HTMLElement>('[data-active="true"]');
        if (activeElem) {
          activeElem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [
    activeModule,
    isFinanceActive,
    isHostelActive,
    isTransportActive,
    isUniformActive,
    isLibraryActive,
    isStaffActive,
    isAcademicsActive,
    isSportsActive,
    isCanteenActive,
  ]);

  const pendingAdmissions = (admissions || []).filter(
    (a) => a?.status === "Pending",
  ).length;

  const [pendingStaffRequestsCount, setPendingStaffRequestsCount] = useState<number>(0);

  React.useEffect(() => {
    if (!isAdmin) {
      setPendingStaffRequestsCount(0);
      return;
    }
    let active = true;
    const fetchPendingCount = async () => {
      try {
        const res = await fetchPendingStaffRequestsCountApi();
        if (active && typeof res?.count === "number") {
          setPendingStaffRequestsCount(res.count);
        }
      } catch (err) {
        // silent
      }
    };
    fetchPendingCount();
    window.addEventListener("staff_requests_updated", fetchPendingCount);
    return () => {
      active = false;
      window.removeEventListener("staff_requests_updated", fetchPendingCount);
    };
  }, [isAdmin]);

  const financeSubItems =
    safeRole === "parent" || safeRole === "student"
      ? []
      : [
          {
            id: "finance-dashboard",
            label: "Finance Dashboard",
            icon: LayoutDashboard,
          },
          {
            id: "finance-fee-setup",
            label: "Fee Setup",
            icon: SlidersHorizontal,
          },
          {
            id: "finance-student-fees",
            label: "Student Fees",
            icon: Users,
          },
          {
            id: "finance-fee-collection",
            label: "Fee Collection",
            icon: IndianRupee,
          },
          {
            id: "finance-concessions",
            label: "Concessions",
            icon: Percent,
          },
          {
            id: "finance-ledger",
            label: "Finance Ledger",
            icon: FileSpreadsheet,
          },
          {
            id: "finance-reports",
            label: "Finance Reports",
            icon: FileText,
          },
        ];

  const healthSubItems =
    ["student", "parent", "teacher", "staff", "librarian", "driver", "hostel warden", "warden", "accountant", "hr", "receptionist"].includes(safeRole)
      ? []
      : [
          { id: "health-dashboard", label: "Health Dashboard", icon: LayoutDashboard },
          { id: "health-profiles", label: "Health Profiles & Growth", icon: Users },
          { id: "health-clinical", label: "Infirmary & Clinical Care", icon: Activity },
          { id: "health-admin", label: "Reports & Settings", icon: FileSpreadsheet },
        ];

  const hostelSubItems =
    safeRole === "parent" || safeRole === "student"
      ? []
      : safeRole.includes("warden")
      ? [
          { id: "hostel-dashboard", label: "Dashboard", icon: LayoutDashboard },
          {
            id: "hostel-masters",
            label: "Hostel Blocks & Rooms",
            icon: Building2,
          },
          {
            id: "hostel-student-hostel",
            label: "Student Management",
            icon: UserPlus,
          },
          {
            id: "hostel-reports",
            label: "Hostel Reports",
            icon: FileSpreadsheet,
          },
        ]
      : [
          { id: "hostel-dashboard", label: "Dashboard", icon: LayoutDashboard },
          {
            id: "hostel-masters",
            label: "Hostel Master Setup",
            icon: Building2,
          },
          {
            id: "hostel-student-hostel",
            label: "Student Management",
            icon: UserPlus,
          },
          {
            id: "hostel-reports",
            label: "Hostel Reports",
            icon: FileSpreadsheet,
          },
        ];

  const transportSubItems =
    safeRole === "parent" || safeRole === "student" || safeRole === "driver"
      ? []
      : [
          {
            id: "transport-dashboard",
            label: "Dashboard",
            icon: LayoutDashboard,
          },
          {
            id: "transport-setup",
            label: "Route & Vehicle Setup",
            icon: Route,
          },
          {
            id: "transport-operations",
            label: "Transport Operations",
            icon: Layers,
          },
          { id: "transport-reports", label: "Reports", icon: FileSpreadsheet },
        ];

  const uniformSubItems = [
    { id: "uniform-dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "uniform-masters", label: "Uniform Configuration", icon: Shirt },
    {
      id: "uniform-student-uniform",
      label: "Uniform Distribution",
      icon: UserPlus,
    },
    { id: "uniform-reports", label: "Uniform Reports", icon: FileSpreadsheet },
  ];

  const librarySubItems =
    safeRole === "parent" || safeRole === "student"
      ? [
          { id: "library", label: "Digital Library", icon: Library },
        ]
      : safeRole.includes("librarian")
      ? [
          { id: "library", label: "Digital Library", icon: Library },
          { id: "librarian-attendance", label: "Librarian Attendance", icon: CalendarCheck },
          { id: "library-timetable", label: "Library Timetable", icon: Clock },
        ]
      : [
          { id: "library", label: "Digital Library", icon: Library },
          { id: "library-timetable", label: "Library Timetable", icon: Clock },
        ];

  const staffSubItems =
    safeRole === "parent" || safeRole === "student"
      ? []
      : safeRole === "driver" || safeRole.includes("driver") || safeRole.includes("attendant")
      ? [
          { id: "driver-profile", label: "My Profile", icon: User },
          {
            id: "staff-attendance",
            label: "My Attendance",
            icon: CalendarCheck,
          },
          { id: "staff-leave", label: "Leave Management", icon: FileText },
          { id: "staff-my-payslips", label: "My Payslips", icon: IndianRupee },
        ]
      : safeRole === "teacher" || safeRole.includes("warden") || safeRole.includes("accountant") || safeRole === "finance" || safeRole.includes("librarian") || safeRole.includes("canteen")
      ? [
          { id: "teacher-profile", label: "My Profile", icon: User },
          {
            id: "staff-attendance",
            label: "My Attendance",
            icon: CalendarCheck,
          },
          { id: "staff-leave", label: "Leave Management", icon: FileText },
          { id: "staff-my-payslips", label: "My Payslips", icon: IndianRupee },
        ]
      : [
          { id: "staff-directory", label: "Staff Directory", icon: Users },
          {
            id: "staff-requests",
            label: "Staff Requests",
            icon: FileCheck,
            badge: isAdmin && pendingStaffRequestsCount > 0 ? `${pendingStaffRequestsCount}` : undefined,
          },
          { id: "staff-letters", label: "Offer & Relieving", icon: FileText },
          {
            id: "staff-attendance",
            label: "Staff Attendance",
            icon: CalendarCheck,
          },
          { id: "staff-leave", label: "Leave Management", icon: FileText },
          { id: "staff-payroll", label: "Payroll", icon: IndianRupee },
        ];

  const academicSubItems =
    safeRole === "parent" || safeRole === "student"
      ? []
      : [
          { id: "academic-dashboard", label: "Dashboard", icon: School },
          {
            id: "academic-class",
            label: "Class Management",
            icon: Presentation,
          },
          { id: "subjects", label: "Subject Management", icon: BookOpen },
          { id: "curriculum", label: "Curriculum & Syllabus", icon: ClipboardList },
          { id: "timetable", label: "Time Table", icon: Clock },
        ];

  const sportsSubItems = [
    { id: "sports-dashboard", label: "Sports Dashboard", icon: LayoutDashboard },
    { id: "sports-master", label: "Sports Master", icon: Trophy },
    { id: "sports-coaches", label: "Coach Management", icon: UserCheck },
    { id: "sports-registration", label: "Student Registration", icon: UserPlus },
    { id: "sports-teams", label: "Team Management", icon: Users },
    { id: "sports-events", label: "Sports Events", icon: Calendar },
    { id: "sports-timetable", label: "Sports Timetable", icon: Clock },
    { id: "sports-attendance", label: "Sports Attendance", icon: CalendarCheck },
    { id: "sports-results", label: "Results & Achievements", icon: Award },
    { id: "sports-equipment", label: "Equipment Management", icon: Package },
    { id: "sports-incidents", label: "Injury & Safety", icon: ShieldAlert },
    { id: "sports-reports", label: "Sports Reports", icon: FileSpreadsheet },
  ].filter((sub) => hasModuleAccess(role || "", sub.id));

  const canteenSubItems = [
    { id: "canteen-dashboard", label: "Canteen Dashboard", icon: LayoutDashboard },
    { id: "canteen-orders", label: "Order Management", icon: ClipboardList },
    { id: "canteen-kitchen", label: "Kitchen Display (KDS)", icon: Flame },
    { id: "canteen-verify", label: "Verify Pickup", icon: QrCode },
    { id: "canteen-menu", label: "Menu & Categories", icon: UtensilsCrossed },
    { id: "canteen-inventory", label: "Inventory & Expiry", icon: Boxes },
    { id: "canteen-stock-requests", label: "Stock Requisitions", icon: AlertTriangle },
    { id: "canteen-outlets", label: "Outlets & Settings", icon: Store },
    { id: "canteen-reports", label: "Reports & Feedback", icon: BarChart3 },
  ].filter((sub) => hasModuleAccess(role || "", sub.id));

  const transportSetupModules = [
    "transport-setup",
    "transport-masters",
    "transport-route-management",
    "transport-pickup-points",
    "transport-vehicle-management",
    "transport-driver-management",
    "transport-bus-attendants",
    "transport-routes",
    "transport-pickups",
    "transport-vehicles",
    "transport-drivers",
    "transport-attendants",
  ];
  const transportOperationsModules = [
    "transport-operations",
    "transport-vehicle-assignment",
    "transport-trip-scheduling",
    "transport-student-transport-assignment",
    "transport-gps-tracking",
    "transport-maintenance",
    "transport-trips",
    "transport-student-assignment",
    "transport-assignment",
    "transport-vehicle-trips",
    "transport-gps",
    "transport-vehicle-maintenance",
  ];
  const transportReportModules = [
    "transport-reports",
    "transport-dashboard-report",
    "transport-trip-reports",
    "transport-vehicle-reports",
    "transport-driver-reports",
    "transport-route-reports",
    "transport-student-transport-reports",
    "transport-maintenance-reports",
  ];

  const menuGroups: { title: string; isFinanceSection?: boolean; items: { id: string; label: string; icon: any; badge?: string }[] }[] = (isSuperAdmin
    ? [
        {
          title: "Super Admin",
          items: [
            { id: "superadmin-dashboard", label: "Dashboard", icon: LayoutDashboard },
            { id: "superadmin-schools", label: "Schools", icon: Building2 },
            { id: "superadmin-subscriptions", label: "Subscriptions", icon: CreditCard },
            { id: "superadmin-domains", label: "Domain", icon: Globe },
            { id: "superadmin-transactions", label: "Purchase Transaction", icon: ReceiptIndianRupee },
            { id: "superadmin-metrics", label: "Tenant Usage Metrics", icon: Activity },
            { id: "superadmin-tickets", label: "Tenant Support Tickets", icon: LifeBuoy },
            { id: "superadmin-audit", label: "Audit Logs", icon: ShieldAlert },
            { id: "superadmin-profile", label: "Company Profile", icon: Settings },
          ],
        },
      ]
    : isCanteenUser
    ? [
        {
          title: "Core Operations",
          items: [
            { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            { id: "staff", label: "My Details", icon: Users },
          ],
        },
        {
          title: "Canteen Management",
          items: [
            { id: "canteen-dashboard", label: "Canteen Dashboard", icon: LayoutDashboard },
            { id: "canteen-orders", label: "Order Management", icon: ClipboardList },
            { id: "canteen-kitchen", label: "Kitchen Display (KDS)", icon: Flame },
            { id: "canteen-verify", label: "Verify Pickup", icon: QrCode },
            { id: "canteen-menu", label: "Menu & Categories", icon: UtensilsCrossed },
            { id: "canteen-inventory", label: "Inventory & Expiry", icon: Boxes },
            { id: "canteen-stock-requests", label: "Stock Requisitions", icon: AlertTriangle },
            { id: "canteen-outlets", label: "Outlets & Settings", icon: Store },
            { id: "canteen-reports", label: "Reports & Feedback", icon: BarChart3 },
          ],
        },
        {
          title: "Notices & Calendar",
          items: [
            { id: "communication", label: "Communication Hub", icon: Megaphone },
            { id: "events", label: "Events & Holidays", icon: Calendar },
          ],
        },
      ]
    : [
        {
          title: "Core Operations",
          items: [
            { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            // { id: "ai-assistant", label: "AI ERP Assistant", icon: Sparkles }, /* Temporarily commented out */
            {
              id: "staff",
              label:
                safeRole === "parent" || safeRole === "student"
                  ? "Teachers"
                  : ["teacher", "driver", "warden", "librarian", "accountant", "staff", "canteen"].some((r) =>
                      safeRole.includes(r)
                    ) &&
                    !safeRole.includes("admin") &&
                    !safeRole.includes("principal")
                  ? "My Details"
                  : "Staff Management",
              icon: Users,
            },
          ],
        },
        {
          title: "Student Management",
          items: [
            { id: "admissions", label: "Admissions", icon: GraduationCap },
            { id: "students", label: safeRole.includes('warden') ? "Students" : "Student Directory", icon: UserCheck },
            { id: "attendance", label: "Student Attendance", icon: CalendarCheck },
            {
              id: "student-promotion",
              label: "Student Promotion",
              icon: TrendingUp,
            },
            {
              id: "certificates",
              label: "Certificates",
              icon: FileCheck,
            },
            { id: "alumni", label: "Alumni", icon: Award },
          ],
        },
        {
          title: "Academics",
          items: [
            { id: "academics", label: "Class Management", icon: Presentation },
            { id: "subjects", label: "Subject Management", icon: BookOpen },
            { id: "curriculum", label: "Curriculum & Syllabus", icon: ClipboardList },
            {
              id: "timetable",
              label:
                safeRole === "parent" || safeRole === "student"
                  ? "Timetable"
                  : "Time Table",
              icon: Clock,
            },
            {
              id: "examination",
              label: "Examinations",
              icon: Award,
            },
            {
              id: "marks-entry",
              label: "Marks Entry",
              icon: Award,
            },
            {
              id: "report-cards",
              label: "Report Cards",
              icon: ClipboardList,
            },
            { id: "homework", label: "Homework", icon: FileText },
          ],
        },
        {
          title: "Finance & Logistics",
          isFinanceSection: true,
          items: [
            { id: "library", label: "Library", icon: Library },
            { id: "library-timetable", label: "Library Timetable", icon: Clock },
            { id: "inventory", label: "Inventory", icon: Package },
          ],
        },
        {
          title: "School Administration",
          items: [
            ...(safeRole.includes('librarian') ? [] : [
              { id: "training", label: "Faculty Training", icon: GraduationCap }
            ]),
            { id: "communication", label: "Communication Hub", icon: Megaphone },
            { id: "health", label: "Health & Wellness", icon: HeartPulse },
            { id: "events", label: "Events & Holidays", icon: Calendar },
            { id: "sports", label: "Sports Management", icon: Trophy },
            { id: "reports", label: "School Reports", icon: BarChart3 },
            { id: "settings", label: "Settings", icon: Settings },
          ],
        },
      ])
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => hasModuleAccess(effectiveRbacRole, item.id)),
    }))
    .filter((group: any) => group.items.length > 0 || group.isFinanceSection);

  // Handled above

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs transition-opacity lg:hidden"
          onClick={() => setMobileOpen?.(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 lg:z-40 bg-brand-50/95 dark:bg-brand-950/95 backdrop-blur-2xl border-r border-brand-200/60 dark:border-brand-800/40 flex flex-col transition-transform duration-300 ease-in-out lg:transition-all shadow-2xl lg:shadow-xs ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } lg:translate-x-0 ${
          effectiveCollapsed ? "w-20" : "w-72 lg:w-56"
        } max-w-[85vw]`}
      >
        {/* Brand Header */}
        <div
          className="h-16 flex items-center justify-center border-b border-brand-200/60 dark:border-brand-800/40 px-3 relative"
        >
          {effectiveCollapsed ? (
            <div
              className="flex items-center justify-center w-10 h-10 rounded-xl cursor-pointer hover:bg-slate-100/60 dark:hover:bg-slate-800/60 overflow-hidden p-1 active:scale-95 transition-all mx-auto"
              onClick={() => setCollapsed(false)}
              title={isSuperAdmin ? "Super Admin Portal" : (schoolProfile?.name || "School Dashboard")}
            >
              {currentLogoUrl && !logoLoadError ? (
                <img
                  src={resolveMediaUrl(currentLogoUrl)}
                  alt=""
                  onError={handleSidebarLogoError}
                  onLoad={handleSidebarLogoLoad}
                  className="max-h-8 max-w-8 object-contain mx-auto"
                />
              ) : isSuperAdmin ? (
                <Building2 className="w-5 h-5 text-sky-600 dark:text-sky-400 stroke-[2.2]" />
              ) : (
                <School className="w-5 h-5 text-sky-600 dark:text-sky-400 stroke-[2.2]" />
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center w-full min-w-0 relative">
              <div
                className={`flex items-center justify-center select-none cursor-pointer transition-all overflow-hidden active:scale-98 mx-auto ${
                  isSuperAdmin
                    ? "w-full max-w-[210px] py-1.5 px-2 rounded-xl hover:bg-slate-100/60 dark:hover:bg-slate-800/60"
                    : logoMeta && Math.abs(logoMeta.ratio - 1) < 0.3
                    ? "w-12 h-12 rounded-2xl p-1.5 shrink-0 btn-glass-secondary"
                    : "h-12 w-auto max-w-[190px] px-3 py-1 rounded-2xl shrink-0 btn-glass-secondary"
                }`}
                onClick={() => handleNav(isSuperAdmin ? "superadmin-dashboard" : "dashboard")}
                title={isSuperAdmin ? "Super Admin Portal" : (schoolProfile?.name || "School Dashboard")}
              >
                {currentLogoUrl && !logoLoadError ? (
                  <img
                    src={resolveMediaUrl(currentLogoUrl)}
                    alt=""
                    onError={handleSidebarLogoError}
                    onLoad={handleSidebarLogoLoad}
                    className={`object-contain mx-auto ${
                      isSuperAdmin
                        ? "max-h-10 max-w-[170px]"
                        : logoMeta && Math.abs(logoMeta.ratio - 1) < 0.3
                        ? "max-h-9 max-w-9"
                        : "max-h-10 max-w-full w-auto"
                    }`}
                  />
                ) : isSuperAdmin ? (
                  <div className="flex items-center justify-center gap-2.5 px-2 mx-auto">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/10 dark:bg-sky-500/20 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400 stroke-[2.2]" />
                    </div>
                    <span className="font-extrabold text-xs text-slate-800 dark:text-white truncate max-w-[140px] tracking-wide">
                      Super Admin
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 px-2 mx-auto">
                    <School className="w-6 h-6 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span className="font-extrabold text-xs text-slate-800 dark:text-white truncate max-w-[145px]">
                      {schoolProfile?.name || "School Portal"}
                    </span>
                  </div>
                )}
              </div>

              {/* Mobile Drawer Close Button */}
              <button
                type="button"
                onClick={() => setMobileOpen?.(false)}
                className="lg:hidden absolute right-0 p-2 rounded-2xl btn-glass-secondary text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors shrink-0 active:scale-95 cursor-pointer"
                title="Close menu"
              >
                <X className="w-5 h-5 stroke-[2.2]" />
              </button>
            </div>
          )}
        </div>

        {/* Mobile Campus & Academic Year Context Chip */}
        {!isDesktop && !isSuperAdmin && (selectedBranch || selectedAcademicYear) && (
          <div className="px-3 pt-2 pb-0.5 lg:hidden">
            <div className="flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-2xl bg-brand-500/10 border border-brand-500/20 text-[11px] font-bold text-slate-700 dark:text-slate-200 shadow-2xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="truncate">{selectedBranch || "Campus"}</span>
              </div>
              {selectedAcademicYear && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">•</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span>{selectedAcademicYear}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

      {/* Nav Menu */}
      <div
        ref={navRef}
        className={`flex-1 overflow-y-auto py-4 space-y-6 sidebar-scrollbar ${
          effectiveCollapsed ? "px-0 w-full flex flex-col items-center" : "pl-3 pr-1.5"
        }`}
      >
        {menuGroups.map((group, idx) => {
          const visibleItems = group.items.filter(
            (item: any) => {
              if (item.roles && !item.roles.includes(role || "")) return false;
              if (item.id === "marks-entry" && safeRole !== "teacher") {
                return false;
              }
              if (safeRole === "teacher") {
                if (item.id === "examination") {
                  return false;
                }
              }
              if (safeRole === "parent") {
                if (item.id === "library" || item.id === "librarian-attendance" || item.id === "library-timetable") {
                  return false;
                }
              }
              if (safeRole === "student") {
                if (item.id === "librarian-attendance" || item.id === "library-timetable") {
                  return false;
                }
              }
              if (safeRole.includes("librarian")) {
                if (item.id === "librarian-attendance") {
                  return false;
                }
              }
              return true;
            }
          );

          const hasCustomModules =
            Boolean((group as any).isFinanceSection) &&
            (hasModuleAccess(role || '', "fees") ||
              (hasModuleAccess(role || '', "hostel") && isHosteller) ||
              (hasModuleAccess(role || '', "transport") && usesTransport) ||
              hasModuleAccess(role || '', "uniforms") ||
              hasModuleAccess(role || '', "canteen"));

          if (visibleItems.length === 0 && !hasCustomModules) return null;

          return (
            <div
              key={idx}
              className={`space-y-1.5 ${
                effectiveCollapsed ? "w-full flex flex-col items-center" : ""
              }`}
            >
              {!effectiveCollapsed && (
                <h3 className="px-3 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {group.title}
                </h3>
              )}

              {Boolean((group as any).isFinanceSection) && (
                <>
                  {hasModuleAccess(role, "fees") && (
                    <div
                      className={`space-y-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("finance", "Finance & Fees", e.currentTarget, financeSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          if (!isDesktop) {
                            const newExpanded = !financeExpanded;
                            setFinanceExpanded(newExpanded);
                          }
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                          }
                          if (!isFinanceActive) {
                            setActiveModule(
                              role.toLowerCase() === "parent" ||
                                role.toLowerCase() === "student"
                                ? "parent-fee-dues"
                                : "finance-dashboard",
                            );
                          }
                        }}
                        title={
                          effectiveCollapsed
                            ? role.toLowerCase() === "parent" ||
                              role.toLowerCase() === "student"
                              ? "Fee Details"
                              : "Finance & Fees"
                            : undefined
                        }
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isFinanceActive
                            ? financeExpanded &&
                              financeSubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <IndianRupee
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isFinanceActive
                                ? financeExpanded &&
                                  financeSubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-sky-500"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              {role.toLowerCase() === "parent" ||
                              role.toLowerCase() === "student"
                                ? "Fee Details"
                                : "Finance & Fees"}
                            </span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && financeSubItems.length > 0 && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${financeExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && financeExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {financeSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "finance-student-fees" &&
                                [
                                  "finance-student-fees",
                                  "finance-student-assignment",
                                  "finance-student-fee-assignment",
                                  "finance-due-fees",
                                  "finance-due",
                                  "finance-dues",
                                  "finance-student-ledger",
                                ].includes(activeModule)) ||
                              (sub.id === "finance-fee-collection" &&
                                [
                                  "finance-fee-collection",
                                  "finance-fee-receipts",
                                  "finance-promoted-dues",
                                  "fees",
                                ].includes(activeModule)) ||
                              (sub.id === "finance-masters" &&
                                [
                                  "finance-masters",
                                  "finance-fee-heads",
                                  "finance-fee-structure",
                                  "finance-student-fee-assignment",
                                  "finance-scholarships",
                                  "finance-discounts",
                                  "finance-fine-rules",
                                  "finance-transport-config",
                                  "finance-student-transport",
                                  "finance-hostel-config",
                                  "finance-student-hostel",
                                  "finance-refund-management",
                                  "finance-settings",
                                ].includes(activeModule)) ||
                              ((sub.id === "finance-ledger" || sub.id === "finance-transactions") &&
                                [
                                  "finance-transactions",
                                  "finance-ledger",
                                  "finance-master-ledger",
                                ].includes(activeModule)) ||
                              (sub.id === "finance-reports" &&
                                [
                                  "finance-reports",
                                ].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {hasModuleAccess(role, "hostel") && isHosteller && (
                    <div
                      className={`space-y-1 pt-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("hostel", "Hostel Management", e.currentTarget, hostelSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !hostelExpanded : false;
                          setHostelExpanded(newExpanded);
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                          }
                          if (
                            role.toLowerCase() === "parent" ||
                            role.toLowerCase() === "student"
                          ) {
                            setActiveModule("parent-hostel-details");
                          } else if (!isHostelActive) {
                            setActiveModule("hostel-dashboard");
                          }
                        }}
                        title={
                          effectiveCollapsed
                            ? role.toLowerCase() === "parent" ||
                              role.toLowerCase() === "student"
                              ? "Hostel"
                              : "Hostel Management"
                            : undefined
                        }
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isHostelActive
                            ? hostelExpanded &&
                              hostelSubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <Home
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isHostelActive
                                ? hostelExpanded &&
                                  hostelSubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-indigo-500"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              {role.toLowerCase() === "parent" ||
                              role.toLowerCase() === "student"
                                ? "Hostel"
                                : "Hostel Management"}
                            </span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && hostelSubItems.length > 0 && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${hostelExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && hostelExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {hostelSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "hostel-dashboard" &&
                                ["hostel-dashboard", "hostel"].includes(activeModule)) ||
                              (sub.id === "hostel-masters" &&
                                [
                                  "hostel-masters",
                                  "hostel-master",
                                  "hostel-blocks",
                                  "hostel-room-type",
                                  "hostel-room-master",
                                  "hostel-rooms",
                                  "hostel-wardens",
                                ].includes(activeModule)) ||
                              (sub.id === "hostel-student-hostel" &&
                                [
                                  "hostel-student-hostel",
                                  "hostel-student-assignment",
                                  "hostel-attendance",
                                  "hostel-outpass",
                                  "hostel-outpass-leave",
                                  "hostel-leave",
                                  "hostel-room-allocation",
                                  "hostel-room-allocations",
                                  "hostel-allocation",
                                  "hostel-allocations",
                                  "hostel-student-room-allocation",
                                  "room-allocation",
                                  "outpass",
                                  "student-hostel",
                                ].includes(activeModule)) ||
                              (sub.id === "hostel-reports" &&
                                ["hostel-reports"].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {hasModuleAccess(role, "transport") && usesTransport && (
                    <div
                      className={`space-y-1 pt-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("transport", "Transport Management", e.currentTarget, transportSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !transportExpanded : false;
                          setTransportExpanded(newExpanded);
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setUniformExpanded(false);
                          }
                          if (
                            role.toLowerCase() === "parent" ||
                            role.toLowerCase() === "student"
                          ) {
                            setActiveModule("parent-bus-info");
                          } else if (!isTransportActive) {
                            if (role.toLowerCase() === "driver") {
                              setActiveModule("transport");
                            } else {
                              setActiveModule("transport-dashboard");
                            }
                          }
                        }}
                        title={
                          effectiveCollapsed
                            ? role.toLowerCase() === "parent" ||
                              role.toLowerCase() === "student"
                              ? "Transport"
                              : role.toLowerCase() === "driver"
                              ? "My Bus & Route"
                              : "Transport Management"
                            : undefined
                        }
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isTransportActive
                            ? transportExpanded &&
                              transportSubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <Bus
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isTransportActive
                                ? transportExpanded &&
                                  transportSubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-slate-400"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              {role.toLowerCase() === "parent" ||
                              role.toLowerCase() === "student"
                                ? "Transport"
                                : role.toLowerCase() === "driver"
                                ? "My Bus & Route"
                                : "Transport Management"}
                            </span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && transportSubItems.length > 0 && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${transportExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && transportExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {transportSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              (sub.id === "transport-dashboard" &&
                                ["transport-dashboard", "transport"].includes(
                                  activeModule,
                                )) ||
                              (sub.id === "transport-setup" &&
                                (activeModule === "transport-setup" ||
                                  transportSetupModules.includes(
                                    activeModule,
                                  ))) ||
                              (sub.id === "transport-operations" &&
                                (activeModule === "transport-operations" ||
                                  transportOperationsModules.includes(
                                    activeModule,
                                  ))) ||
                              (sub.id === "transport-reports" &&
                                (activeModule === "transport-reports" ||
                                  transportReportModules.includes(
                                    activeModule,
                                  )));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {hasModuleAccess(role, "uniforms") && (
                    <div
                      className={`space-y-1 pt-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("uniform", "Uniform Management", e.currentTarget, uniformSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !uniformExpanded : false;
                          setUniformExpanded(newExpanded);
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                          }
                          if (!isUniformActive) {
                            setActiveModule("uniform-dashboard");
                          }
                        }}
                        title={effectiveCollapsed ? "Uniform Management" : undefined}
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isUniformActive
                            ? uniformExpanded &&
                              uniformSubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <Shirt
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isUniformActive
                                ? uniformExpanded &&
                                  uniformSubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-slate-400"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              Uniform Management
                            </span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${uniformExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && uniformExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {uniformSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "uniform-dashboard" &&
                                ["uniform-dashboard", "uniforms", "uniform"].includes(activeModule)) ||
                              (sub.id === "uniform-masters" &&
                                [
                                  "uniform-masters",
                                  "uniform-master",
                                  "uniform-categories",
                                  "uniform-sizes",
                                  "uniform-suppliers",
                                  "uniform-inventory",
                                ].includes(activeModule)) ||
                              (sub.id === "uniform-student-uniform" &&
                                [
                                  "uniform-student-uniform",
                                  "uniform-issues",
                                  "uniform-distribution",
                                ].includes(activeModule)) ||
                              (sub.id === "uniform-reports" &&
                                ["uniform-reports"].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {(role.toLowerCase() === "admin" ||
                    role.toLowerCase() === "super admin" ||
                    role.toLowerCase() === "principal") &&
                    hasModuleAccess(role, "library") && (
                    <div
                      className={`space-y-1 pt-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("library", "Library Management", e.currentTarget, librarySubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !libraryExpanded : false;
                          setLibraryExpanded(newExpanded);
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                            setAcademicsExpanded(false);
                          }
                          if (!isLibraryActive) {
                            setActiveModule("library");
                          }
                        }}
                        title={effectiveCollapsed ? "Library Management" : undefined}
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isLibraryActive
                            ? libraryExpanded &&
                              librarySubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <Library
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isLibraryActive
                                ? libraryExpanded &&
                                  librarySubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-slate-400"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              Library Management
                            </span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${libraryExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && libraryExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {librarySubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "library" &&
                                [
                                  "library",
                                  "library-books",
                                  "library-issue",
                                  "library-return",
                                  "library-fines",
                                  "digital-library",
                                ].includes(activeModule)) ||
                              (sub.id === "librarian-attendance" &&
                                ["librarian-attendance", "library-attendance"].includes(activeModule)) ||
                              (sub.id === "library-timetable" &&
                                ["library-timetable"].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {hasModuleAccess(role, "canteen") && (
                    <div
                      className={`space-y-1 pt-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("canteen", "Canteen Management", e.currentTarget, canteenSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !canteenExpanded : false;
                          setCanteenExpanded(newExpanded);
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                            setLibraryExpanded(false);
                            setAcademicsExpanded(false);
                            setSportsExpanded(false);
                          }
                          if (!isCanteenActive) {
                            setActiveModule("canteen-dashboard");
                          }
                        }}
                        title={effectiveCollapsed ? "Canteen Management" : undefined}
                        className={`flex items-center transition-all cursor-pointer ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isCanteenActive
                            ? !isDesktop && canteenExpanded && canteenSubItems.length > 0 && !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed ? "justify-center w-full h-full" : "gap-3 truncate"
                          }`}
                        >
                          <UtensilsCrossed
                            className={`${effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"} shrink-0 ${
                              isCanteenActive
                                ? !isDesktop && canteenExpanded && canteenSubItems.length > 0 && !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-sky-500"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">Canteen Management</span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && canteenSubItems.length > 0 && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${canteenExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && canteenExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {canteenSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "canteen-dashboard" && activeModule === "canteen") ||
                              (sub.id === "canteen-menu" && ["canteen-menu", "canteen-categories"].includes(activeModule)) ||
                              (sub.id === "canteen-inventory" && ["canteen-inventory", "canteen-expiry"].includes(activeModule)) ||
                              (sub.id === "canteen-outlets" && ["canteen-outlets", "canteen-settings"].includes(activeModule)) ||
                              (sub.id === "canteen-reports" && ["canteen-reports", "canteen-feedback"].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {visibleItems.map((item) => {
                if (
                  (item.id === "subjects" || item.id === "timetable" || item.id === "curriculum") &&
                  (safeRole === "admin" ||
                    safeRole === "super admin" ||
                    safeRole === "principal")
                ) {
                  return null;
                }

                if (
                  (item.id === "library" || item.id === "librarian-attendance" || item.id === "library-timetable") &&
                  (safeRole === "admin" ||
                    safeRole === "super admin" ||
                    safeRole === "principal")
                ) {
                  return null;
                }

                if (
                  item.id === "academics" &&
                  (safeRole === "admin" ||
                    safeRole === "super admin" ||
                    safeRole === "principal")
                ) {
                  return (
                    <div
                      key={item.id}
                      className={`space-y-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("academics", "Academic Management", e.currentTarget, academicSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !academicsExpanded : false;
                          setAcademicsExpanded(newExpanded);
                          if (newExpanded) {
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                            setStaffExpanded(false);
                          }
                          if (!isAcademicsActive) {
                            setActiveModule("academic-dashboard");
                          }
                        }}
                        title={effectiveCollapsed ? "Academic Management" : undefined}
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isAcademicsActive
                            ? academicsExpanded &&
                              academicSubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <Presentation
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isAcademicsActive
                                ? academicsExpanded &&
                                  academicSubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-sky-500"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              Academic Management
                            </span>
                          )}
                        </div>
                        {!isDesktop && !effectiveCollapsed && academicSubItems.length > 0 && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${academicsExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && academicsExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {academicSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "academic-dashboard" &&
                                ["academic-dashboard", "academics"].includes(activeModule)) ||
                              (sub.id === "academic-class" &&
                                [
                                  "academic-class",
                                  "academic-sections",
                                  "academic-settings",
                                  "academic-year",
                                  "academic-mapping",
                                  "academic-class-teacher",
                                  "academic-subject-teacher",
                                  "academic-student-assignment",
                                  "academic-publish",
                                ].includes(activeModule)) ||
                              (sub.id === "subjects" &&
                                ["subjects", "academic-subjects"].includes(activeModule)) ||
                              (sub.id === "curriculum" &&
                                ["curriculum", "academic-curriculum"].includes(activeModule)) ||
                              (sub.id === "timetable" &&
                                ["timetable", "academic-timetable"].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                if (item.id === "staff" && hasModuleAccess(role || '', "staff")) {
                  return (
                    <div
                      key={item.id}
                      className={`space-y-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onMouseEnter={(e) => isDesktop && openFlyout("staff", "Faculty & Staff", e.currentTarget, staffSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const newExpanded = !isDesktop ? !staffExpanded : false;
                          setStaffExpanded(newExpanded);
                          if (newExpanded) {
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                          }
                          if (!isStaffActive) {
                            if (
                              safeRole === "parent" ||
                              safeRole === "student"
                            ) {
                              setActiveModule("parent-teacher-info");
                            } else if (
                              safeRole === "teacher" ||
                              safeRole.includes("warden") ||
                              safeRole.includes("librarian") ||
                              safeRole.includes("accountant") ||
                              safeRole === "finance" ||
                              safeRole === "driver" ||
                              safeRole.includes("canteen")
                            ) {
                              setActiveModule("teacher-profile");
                            } else {
                              setActiveModule("staff-directory");
                            }
                          }
                        }}
                        title={
                          effectiveCollapsed
                            ? safeRole === "parent" ||
                              safeRole === "student"
                              ? "Teachers"
                              : ["teacher", "driver", "warden", "librarian", "accountant", "staff", "canteen"].some((r) =>
                                  safeRole.includes(r)
                                ) &&
                                !safeRole.includes("admin") &&
                                !safeRole.includes("principal")
                              ? "My Details"
                              : "Staff Management"
                            : undefined
                        }
                        className={`flex items-center relative transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isStaffActive
                            ? staffExpanded &&
                              staffSubItems.length > 0 &&
                              !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed
                              ? "justify-center w-full h-full"
                              : "gap-3 truncate"
                          }`}
                        >
                          <Users
                            className={`${
                              effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                            } shrink-0 ${
                              isStaffActive
                                ? staffExpanded &&
                                  staffSubItems.length > 0 &&
                                  !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-sky-500"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">
                              {safeRole === "parent" ||
                              safeRole === "student"
                                ? "Teachers"
                                : ["teacher", "driver", "warden", "librarian", "accountant", "staff", "canteen"].some((r) =>
                                    safeRole.includes(r)
                                  ) &&
                                  !safeRole.includes("admin") &&
                                  !safeRole.includes("principal")
                                ? "My Details"
                                : "Staff Management"}
                            </span>
                          )}
                        </div>
                        {!effectiveCollapsed && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isAdmin && pendingStaffRequestsCount > 0 && !staffExpanded && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white shadow-xs animate-pulse">
                                {pendingStaffRequestsCount}
                              </span>
                            )}
                            {!isDesktop && staffSubItems.length > 0 && (
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${staffExpanded ? "rotate-180" : ""}`}
                              />
                            )}
                          </div>
                        )}
                        {effectiveCollapsed && isAdmin && pendingStaffRequestsCount > 0 && (
                          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900 animate-pulse" />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && staffExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {staffSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isPayroll = sub.id === "staff-payroll";
                            const isSubActive =
                              activeModule === sub.id ||
                              ((sub.id === "teacher-profile" || sub.id === "warden-profile" || sub.id === "driver-profile") &&
                                [
                                  "teacher-profile",
                                  "warden-profile",
                                  "driver-profile",
                                  "teacher-my-profile",
                                  "staff-teachers",
                                  "staff",
                                ].includes(activeModule)) ||
                              (sub.id === "staff-directory" &&
                                [
                                  "staff-add",
                                  "staff-teachers",
                                  "staff",
                                  "staff-directory",
                                  "staff-non-teaching",
                                ].includes(activeModule)) ||
                              ((sub.id === "staff-attendance" || sub.id === "librarian-attendance" || sub.id === "driver-attendance") &&
                                ["staff-attendance", "attendance-staff", "librarian-attendance", "library-attendance", "driver-attendance"].includes(activeModule)) ||
                              ((sub.id === "staff-leave" || sub.id === "driver-leave") &&
                                ["staff-leave", "leave-management", "driver-leave"].includes(activeModule)) ||
                              ((sub.id === "staff-my-payslips" || sub.id === "driver-payslips") &&
                                ["staff-my-payslips", "teacher-payslips", "driver-payslips"].includes(activeModule)) ||
                              (isPayroll &&
                                (activeModule === "staff-payroll" ||
                                  activeModule.startsWith("staff-payroll-") ||
                                  activeModule === "payroll"));
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 truncate">
                                  <SubIcon
                                    className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                  />
                                  <span className="truncate text-left">{sub.label}</span>
                                </div>
                                {(sub as any).badge && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black shadow-xs ${
                                      isSubActive
                                        ? "bg-white text-sky-600"
                                        : "bg-rose-500 text-white animate-pulse"
                                    }`}
                                  >
                                    {(sub as any).badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                if (item.id === "sports" && hasModuleAccess(role || "", "sports")) {
                  return (
                    <div
                      key={item.id}
                      className={`space-y-1 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        onClick={() => {
                          const newExpanded = !sportsExpanded;
                          setSportsExpanded(newExpanded);
                          if (newExpanded) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                            setLibraryExpanded(false);
                            setAcademicsExpanded(false);
                          }
                          if (!isSportsActive) {
                            setActiveModule("sports-dashboard");
                          }
                        }}
                        title={effectiveCollapsed ? "Sports Management" : undefined}
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-xl text-xs"
                        } ${
                          isSportsActive
                            ? sportsExpanded && sportsSubItems.length > 0 && !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed ? "justify-center w-full h-full" : "gap-3 truncate"
                          }`}
                        >
                          <Trophy
                            className={`${effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"} shrink-0 ${
                              isSportsActive
                                ? sportsExpanded && sportsSubItems.length > 0 && !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-amber-500"
                            }`}
                          />
                          {!effectiveCollapsed && (
                            <span className="font-bold">Sports Management</span>
                          )}
                        </div>
                        {!effectiveCollapsed && sportsSubItems.length > 0 && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${sportsExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!effectiveCollapsed && sportsExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 dark:border-[var(--primary-color)]/40 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {sportsSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "sports-dashboard" && activeModule === "sports");
                            return (
                              <button
                                key={sub.id}
                                data-active={isSubActive ? "true" : undefined}
                                onClick={() => handleNav(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold shadow-xs"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400 dark:text-slate-400"}`}
                                />
                                <span className="truncate text-left">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                const Icon = item.icon;
                const isActive =
                  activeModule === item.id ||
                  (item.id === "dashboard" && activeModule === "dashboard") ||
                  (item.id === "canteen-dashboard" && ["canteen", "canteen-dashboard"].includes(activeModule)) ||
                  (item.id === "canteen-menu" && ["canteen-menu", "canteen-categories"].includes(activeModule)) ||
                  (item.id === "canteen-inventory" && ["canteen-inventory", "canteen-expiry"].includes(activeModule)) ||
                  (item.id === "canteen-outlets" && ["canteen-outlets", "canteen-settings"].includes(activeModule)) ||
                  (item.id === "canteen-reports" && ["canteen-reports", "canteen-feedback"].includes(activeModule)) ||
                  (item.id === "admissions" && ["admissions", "admissions-add"].includes(activeModule)) ||
                  (item.id === "students" && ["students", "student-directory"].includes(activeModule)) ||
                  (item.id === "certificates" && ["certificates", "transfer-certificates"].includes(activeModule)) ||
                  (item.id === "student-promotion" && activeModule === "student-promotion") ||
                  (item.id === "alumni" && activeModule === "alumni") ||
                  (item.id === "attendance" && activeModule === "attendance") ||
                  (item.id === "examination" && ["examination", "exam-results", "marks-entry"].includes(activeModule)) ||
                  (item.id === "report-cards" && ["report-cards", "examination-report-cards"].includes(activeModule)) ||
                  (item.id === "homework" && activeModule === "homework") ||
                  (item.id === "curriculum" && ["curriculum", "academic-curriculum"].includes(activeModule)) ||
                  (item.id === "inventory" && activeModule === "inventory") ||
                  (item.id === "communication" && ["communication", "chat", "meetings"].includes(activeModule)) ||
                  (item.id === "events" && activeModule === "events") ||
                  (item.id === "sports" && activeModule === "sports") ||
                  (item.id === "training" && activeModule === "training") ||
                  (item.id === "reports" && activeModule === "reports") ||
                  (item.id === "users" && ["users", "roles"].includes(activeModule)) ||
                  (item.id === "roles" && ["users", "roles"].includes(activeModule)) ||
                  (item.id === "settings" && activeModule === "settings") ||
                  (item.id === "superadmin-dashboard" && (activeModule === "superadmin-dashboard" || activeModule === "dashboard")) ||
                  (item.id === "superadmin-schools" && (activeModule === "superadmin-schools" || activeModule === "companies")) ||
                  (item.id === "superadmin-subscriptions" && (activeModule === "superadmin-subscriptions" || activeModule === "subscriptions" || activeModule === "superadmin-packages" || activeModule === "packages")) ||
                  (item.id === "superadmin-domains" && (activeModule === "superadmin-domains" || activeModule === "domain")) ||
                  (item.id === "superadmin-transactions" && (activeModule === "superadmin-transactions" || activeModule === "purchase-transaction")) ||
                  (item.id === "superadmin-metrics" && (activeModule === "superadmin-metrics" || activeModule === "tenant-metrics")) ||
                  (item.id === "superadmin-tickets" && (activeModule === "superadmin-tickets" || activeModule === "tenant-tickets")) ||
                  (item.id === "superadmin-audit" && activeModule === "superadmin-audit") ||
                  (item.id === "superadmin-profile" && (activeModule === "superadmin-profile" || activeModule === "profile" || activeModule === "my-profile" || activeModule === "settings"));

                if (item.id === "health" && healthSubItems.length > 0) {
                  return (
                    <div
                      key={item.id}
                      className={`space-y-1 pt-0.5 ${
                        effectiveCollapsed ? "w-full flex flex-col items-center" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onMouseEnter={(e) => isDesktop && openFlyout("health", "Health & Wellness", e.currentTarget, healthSubItems)}
                        onMouseLeave={() => isDesktop && scheduleCloseFlyout()}
                        onClick={() => {
                          const next = !isDesktop ? !healthExpanded : false;
                          setHealthExpanded(next);
                          if (next) {
                            setStaffExpanded(false);
                            setFinanceExpanded(false);
                            setHostelExpanded(false);
                            setTransportExpanded(false);
                            setUniformExpanded(false);
                            setAcademicsExpanded(false);
                          }
                          if (!isHealthActive) {
                            handleNav("health-dashboard");
                          }
                        }}
                        title={effectiveCollapsed ? "Health & Wellness" : undefined}
                        className={`flex items-center transition-all ${
                          effectiveCollapsed
                            ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                            : "w-full justify-between px-3 py-2 rounded-2xl text-xs"
                        } ${
                          isHealthActive
                            ? healthExpanded && !effectiveCollapsed
                              ? "text-sky-700 dark:text-sky-400 font-bold"
                              : "btn-glass-primary font-bold"
                            : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                        }`}
                      >
                        <div
                          className={`flex items-center ${
                            effectiveCollapsed ? "justify-center w-full h-full" : "gap-3 truncate"
                          }`}
                        >
                          <HeartPulse
                            className={`${effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"} shrink-0 ${
                              isHealthActive
                                ? healthExpanded && !effectiveCollapsed
                                  ? "text-sky-600 dark:text-sky-400"
                                  : "text-white"
                                : "text-slate-400"
                            }`}
                          />
                          {!effectiveCollapsed && <span className="truncate">Health &amp; Wellness</span>}
                        </div>
                        {!isDesktop && !effectiveCollapsed && (
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${healthExpanded ? "rotate-180" : ""}`}
                          />
                        )}
                      </button>

                      {!isDesktop && !effectiveCollapsed && healthExpanded && (
                        <div className="pl-3 border-l-2 border-[var(--primary-color)]/35 ml-3 space-y-0.5 my-1 animate-rollout origin-top">
                          {healthSubItems.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeModule === sub.id ||
                              (sub.id === "health-dashboard" && activeModule === "health") ||
                              (sub.id === "health-profiles" && ["health-students", "health-staff", "health-blood-groups", "health-growth"].includes(activeModule)) ||
                              (sub.id === "health-clinical" && ["health-visits", "health-checkups", "health-assessments", "health-prescriptions", "health-medications", "health-first-aid", "health-referrals"].includes(activeModule)) ||
                              (sub.id === "health-admin" && ["health-notifications", "health-documents", "health-reports", "health-settings"].includes(activeModule));
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => handleNav(sub.id)}
                                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition-all cursor-pointer ${
                                  isSubActive
                                    ? "btn-glass-primary font-bold"
                                    : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 font-medium"
                                }`}
                              >
                                <SubIcon className={`h-3.5 w-3.5 shrink-0 ${isSubActive ? "text-white" : "text-slate-400"}`} />
                                <span className="truncate">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    key={item.id}
                    data-active={isActive ? "true" : undefined}
                    onClick={() => {
                      handleNav(item.id);
                      setStaffExpanded(false);
                      setFinanceExpanded(false);
                      setHostelExpanded(false);
                      setTransportExpanded(false);
                      setUniformExpanded(false);
                      setAcademicsExpanded(false);
                      setSportsExpanded(false);
                    }}
                    title={effectiveCollapsed ? item.label : undefined}
                    className={`flex items-center transition-all active:scale-98 ${
                      effectiveCollapsed
                        ? "w-11 h-11 p-0 rounded-2xl justify-center mx-auto"
                        : "w-full justify-between px-3 py-2 rounded-2xl text-xs"
                    } ${
                      isActive
                        ? "btn-glass-primary font-bold"
                        : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white font-semibold"
                    }`}
                  >
                    <div
                      className={`flex items-center ${
                        effectiveCollapsed
                          ? "justify-center w-full h-full"
                          : "gap-3 truncate"
                      }`}
                    >
                      {(() => {
                        const isComm = item.id === "communication";
                        const isParentOrStudent = safeRole === "student" || safeRole === "parent";
                        const EffectiveIcon = isComm && isParentOrStudent ? MessagesSquare : Icon;
                        const effectiveLabel = isComm && isParentOrStudent ? "Chat & Meetings" : item.label;

                        return (
                          <>
                            <EffectiveIcon
                              className={`${
                                effectiveCollapsed ? "w-5 h-5" : "w-4 h-4"
                              } shrink-0 stroke-[2] ${
                                isActive
                                  ? "text-white"
                                  : "text-slate-400 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200"
                              }`}
                            />
                            {!effectiveCollapsed && (
                              <span className="truncate">{effectiveLabel}</span>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    {!effectiveCollapsed && (item as any).badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          (item as any).badge === "New"
                            ? "bg-red-600 text-white font-black shadow-xs"
                            : isActive
                            ? "bg-white/20 text-white"
                            : "bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300"
                        }`}
                      >
                        {(item as any).badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>

    {isDesktop && hoverFlyout && (() => {
      const flyoutMeta: Record<string, { subtitle: string; Icon: any }> = {
        staff: { subtitle: "Staff Administration", Icon: Users },
        academics: { subtitle: "Classes & Curriculum", Icon: Presentation },
        finance: { subtitle: "Fees & Accounting", Icon: IndianRupee },
        hostel: { subtitle: "Blocks & Allocations", Icon: Home },
        transport: { subtitle: "Fleet & Routes", Icon: Bus },
        uniform: { subtitle: "Inventory & Issue", Icon: Shirt },
        library: { subtitle: "Catalog & Circulation", Icon: Library },
        canteen: { subtitle: "Orders, Menu & Stock", Icon: UtensilsCrossed },
        health: { subtitle: "Infirmary & Wellness", Icon: HeartPulse },
      };
      const meta = flyoutMeta[hoverFlyout.key] || { subtitle: "Module Navigation", Icon: LayoutDashboard };
      const HeaderIcon = meta.Icon;

      return (
        <div
          ref={flyoutRef}
          onMouseEnter={cancelCloseFlyout}
          onMouseLeave={scheduleCloseFlyout}
          style={{ top: hoverFlyout.top, left: hoverFlyout.left }}
          className="fixed z-[60] w-[228px] overflow-hidden rounded-[14px] border border-sky-100 bg-white shadow-[0_16px_38px_-10px_color-mix(in_srgb,var(--primary-color)_20%,transparent),0_4px_12px_rgba(15,23,42,0.06)] animate-in fade-in slide-in-from-left-1 duration-150 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2.5 border-b border-sky-100/80 bg-gradient-to-r from-sky-50/70 to-white px-3 py-2 dark:border-slate-800 dark:from-slate-800 dark:to-slate-900">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 border border-sky-100 dark:bg-slate-800 dark:text-sky-400 dark:border-slate-700">
              <HeaderIcon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[12px] leading-tight font-bold text-slate-900 dark:text-white">
                {hoverFlyout.title}
              </div>
              <div className="truncate text-[10px] leading-tight font-medium text-slate-500 dark:text-slate-400">
                {meta.subtitle}
              </div>
            </div>
          </div>
          <div className="max-h-[340px] overflow-y-auto p-1.5 space-y-0.5">
            {hoverFlyout.items.map((sub) => {
              const SubIcon = sub.icon;
              const isSubActive =
                activeModule === sub.id ||
                (sub.id === "canteen-dashboard" && activeModule === "canteen");
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    handleNav(sub.id);
                    setHoverFlyout(null);
                  }}
                  className={`group relative flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12px] transition-all duration-150 cursor-pointer ${
                    isSubActive
                      ? "bg-gradient-to-r from-sky-50 to-sky-100/80 dark:from-sky-950/60 dark:to-sky-900/40 text-sky-700 dark:text-sky-300 font-bold"
                      : "text-slate-700 dark:text-slate-300 hover:bg-sky-50/50 dark:hover:bg-slate-800 hover:text-sky-700 dark:hover:text-sky-300 font-medium"
                  }`}
                >
                  {isSubActive && (
                    <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[var(--primary-color)]" />
                  )}
                  <div className="flex items-center gap-2 min-w-0 pl-0.5">
                    {SubIcon && (
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 ${
                          isSubActive
                            ? "bg-[var(--primary-color)] text-white shadow-xs"
                            : "bg-sky-50 text-sky-600 group-hover:bg-sky-100 dark:bg-slate-800 dark:text-sky-400"
                        }`}
                      >
                        <SubIcon className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="truncate">{sub.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {sub.id === "staff-requests" && isAdmin && pendingStaffRequestsCount > 0 && (
                      <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {pendingStaffRequestsCount}
                      </span>
                    )}
                    <ChevronRight
                      className={`h-3.5 w-3.5 transition-opacity duration-150 ${
                        isSubActive
                          ? "text-sky-600 dark:text-sky-400 opacity-100"
                          : "text-slate-300 opacity-0 group-hover:opacity-100 group-hover:text-sky-600 dark:group-hover:text-sky-400"
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    })()}
    </>
  );
};
