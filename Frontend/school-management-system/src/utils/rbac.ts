import { Role } from "../types";

export const SUPERADMIN_MODULES = [
  "superadmin-dashboard",
  "superadmin-schools",
  "superadmin-subscriptions",
  "superadmin-domains",
  "superadmin-transactions",
  "superadmin-metrics",
  "superadmin-tickets",
  "superadmin-audit",
  "superadmin-profile",
] as const;

export const SCHOOL_MODULES = [
  "dashboard",
  "virtual-id",
  "ai-assistant",
  "students",
  "staff",
  "admissions",
  "student-promotion",
  "certificates",
  "transfer-certificates",
  "alumni",
  "student-management",
  "academics",
  "subjects",
  "curriculum",
  "attendance",
  "timetable",
  "examination",
  "marks-entry",
  "report-cards",
  "homework",
  "fees",
  "uniforms",
  "library",
  "transport",
  "hostel",
  "health",
  "health-dashboard",
  "health-profiles",
  "health-clinical",
  "health-admin",
  "inventory",
  "communication",
  "events",
  "sports",
  "sports-dashboard",
  "sports-master",
  "sports-coaches",
  "sports-registration",
  "sports-teams",
  "sports-events",
  "sports-timetable",
  "sports-attendance",
  "sports-results",
  "sports-equipment",
  "sports-incidents",
  "sports-reports",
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
  "reports",
  "users",
  "settings",
  "training",
] as const;

export const MODULES = [
  ...SUPERADMIN_MODULES,
  ...SCHOOL_MODULES,
] as const;

export type ModuleId = (typeof MODULES)[number];

// Central Role-Based Access Control matrix
export const ROLE_PERMISSIONS: Record<Role, ModuleId[]> = {
  "Super Admin": [...SUPERADMIN_MODULES],
  Admin: [...SCHOOL_MODULES.filter(m => m !== "ai-assistant")],
  Principal: [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "students",
    "staff",
    "fees",
    "admissions",
    "academics",
    "subjects",
    "curriculum",
    "timetable",
    "examination",
    "marks-entry",
    "report-cards",
    "certificates",
    "communication",
    "events",
    "sports",
    "health",
    "reports",
    "settings",
    "training",
  ],
  Teacher: [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "students",
    "attendance",
    "curriculum",
    "timetable",
    "examination",
    "marks-entry",
    "report-cards",
    "homework",
    "communication",
    "events",
    "sports",
    "health",
    "staff",
    "training",
  ],
  HR: ["dashboard", /* "ai-assistant", */ "staff", "communication", "events", "training"],
  Accountant: [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "staff",
    "fees",
    "inventory",
    "communication",
    "events",
    "training",
  ],
  Librarian: ["dashboard", /* "ai-assistant", */ "library", "communication", "events", "staff", "training"],
  "Transport Manager": [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "transport",
    "communication",
    "events",
    "training",
  ],
  Driver: ["dashboard", /* "ai-assistant", */ "transport", "communication", "events", "staff", "training"],
  "Hostel Warden": [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "hostel",
    "students",
    "communication",
    "events",
    "health",
    "staff",
    "training",
  ],
  Receptionist: [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "admissions",
    "students",
    "certificates",
    "communication",
    "events",
    "training",
  ],
  Student: [
    "dashboard",
    "virtual-id",
    // "ai-assistant", /* Temporarily disabled */
    "attendance",
    "curriculum",
    "timetable",
    "report-cards",
    "homework",
    "library",
    "communication",
    "events",
    "sports",
    "fees",
    "hostel",
    "staff",
    "transport",
    "health",
  ],
  Parent: [
    "dashboard",
    "virtual-id",
    // "ai-assistant", /* Temporarily disabled */
    "attendance",
    "curriculum",
    "timetable",
    "report-cards",
    "homework",
    "fees",
    "communication",
    "events",
    "sports",
    "hostel",
    "staff",
    "transport",
    "health",
  ],
  Staff: ["dashboard", /* "ai-assistant", */ "staff", "communication", "events", "sports", "training", "health"],
  Doctor: [
    "dashboard",
    "communication",
    "events",
    "health",
    "health-dashboard",
    "health-profiles",
    "health-clinical",
    "health-admin",
    "training",
  ],
  "Sports HOD": [
    "dashboard",
    "students",
    "staff",
    "communication",
    "events",
    "sports",
    "sports-dashboard",
    "sports-master",
    "sports-coaches",
    "sports-registration",
    "sports-teams",
    "sports-events",
    "sports-timetable",
    "sports-attendance",
    "sports-results",
    "sports-equipment",
    "sports-incidents",
    "sports-reports",
    "reports",
    "training",
  ],
  "Sports Coach": [
    "dashboard",
    "students",
    "staff",
    "communication",
    "events",
    "sports",
    "sports-dashboard",
    "sports-master",
    "sports-coaches",
    "sports-registration",
    "sports-teams",
    "sports-events",
    "sports-timetable",
    "sports-attendance",
    "sports-results",
    "sports-equipment",
    "sports-incidents",
    "training",
  ],
  "Canteen Staff": [
    "dashboard",
    "staff",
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
    "communication",
    "events",
    "training",
  ],
};

export const normalizeRoleForRbac = (roleStr: string): Role => {
  const clean = (roleStr || "")
    .toLowerCase()
    .replace(/[_\s-]+/g, " ")
    .trim();
  if (clean === "superadmin" || clean === "super admin")
    return "Super Admin";
  if (clean === "admin" || clean === "school admin")
    return "Admin";
  if (clean === "principal") return "Principal";
  if (clean === "teacher" || clean === "faculty" || clean === "class teacher")
    return "Teacher";
  if (
    clean === "warden" ||
    clean === "hostel warden" ||
    clean === "hostelwarden"
  )
    return "Hostel Warden";
  if (clean === "librarian") return "Librarian";
  if (
    clean === "driver" ||
    clean === "bus attendant" ||
    clean === "bus driver" ||
    clean === "chauffeur"
  )
    return "Driver";
  if (
    clean === "transport manager" ||
    clean === "transportmanager" ||
    clean === "transport"
  )
    return "Transport Manager";
  if (clean === "accountant" || clean === "finance") return "Accountant";
  if (clean === "hr") return "HR";
  if (clean === "receptionist") return "Receptionist";
  if (clean === "sports hod" || clean === "head of physical education")
    return "Sports HOD";
  if (clean === "sports coach" || clean === "assistant sports coach" || clean === "athletics coach")
    return "Sports Coach";
  if (
    clean.includes("canteen") ||
    clean.includes("cafeteria") ||
    clean.includes("mess supervisor") ||
    clean.includes("mess manager") ||
    clean.includes("kitchen") ||
    clean === "chef" ||
    clean === "cook"
  )
    return "Canteen Staff";
  if (clean === "parent") return "Parent";
  if (clean === "student") return "Student";
  if (clean === "doctor" || clean === "school doctor") return "Doctor";
  return "Staff";
};

export const hasModuleAccess = (
  role: any,
  moduleId: ModuleId | string,
): boolean => {
  const lookupRole = normalizeRoleForRbac(role);

  // Strictly role-specific screens
  if (moduleId === "warden-profile") {
    return lookupRole === "Hostel Warden";
  }
  if (moduleId === "librarian-attendance" || moduleId === "library-attendance") {
    return lookupRole === "Librarian";
  }
  if (moduleId === "driver-attendance" || moduleId === "driver-leave" || moduleId === "driver-payslips" || moduleId === "driver-profile") {
    return lookupRole === "Driver";
  }

  if (moduleId === "transfer-certificates") moduleId = "certificates";
  if (moduleId === "library-timetable") moduleId = "library";
  if (moduleId === "academic-curriculum") moduleId = "curriculum";
  if (moduleId.startsWith("sports-")) {
    if (lookupRole === "Student" || lookupRole === "Parent") {
      return [
        "sports-dashboard",
        "sports-registration",
        "sports-teams",
        "sports-events",
        "sports-timetable",
        "sports-results",
        "sports-incidents",
      ].includes(moduleId);
    }
    if (lookupRole === "Teacher") {
      return [
        "sports-dashboard",
        "sports-master",
        "sports-coaches",
        "sports-registration",
        "sports-teams",
        "sports-events",
        "sports-timetable",
        "sports-attendance",
        "sports-results",
        "sports-incidents",
      ].includes(moduleId);
    }
    if (lookupRole === "Sports Coach") {
      return moduleId !== "sports-reports";
    }
    moduleId = "sports";
  }
  if (moduleId.startsWith("canteen-")) {
    const allowedModules =
      ROLE_PERMISSIONS[lookupRole] || ROLE_PERMISSIONS["Staff"] || [];
    return allowedModules.includes("canteen") || allowedModules.includes(moduleId as ModuleId);
  }
  if (moduleId === "teacher-profile" || moduleId === "teacher-my-profile" || moduleId === "staff-my-payslips" || moduleId === "teacher-payslips") moduleId = "staff";
  if (moduleId === "roles") moduleId = "users";
  if (moduleId === "chat" || moduleId === "meetings") moduleId = "communication";
  const preserveFullId = moduleId === "student-promotion" || moduleId === "marks-entry" || moduleId === "report-cards" || moduleId === "virtual-id";
  const baseModule = (preserveFullId ? moduleId : moduleId.split("-")[0]) as ModuleId;
  const allowedModules =
    ROLE_PERMISSIONS[lookupRole] || ROLE_PERMISSIONS["Staff"] || [];
  return (
    allowedModules.includes(baseModule) ||
    allowedModules.includes(moduleId as ModuleId)
  );
};

/**
 * Checks whether an announcement/circular is visible to a user based on their role,
 * the announcement's target audience, and the category.
 * Used identically across Header (notification bell & dropdown) and CommunicationView (circulars list)
 * to prevent any count or visibility mismatch.
 */
export const isAnnouncementAudienceMatch = (
  targetAudience: string | undefined,
  category: string | undefined,
  userRole: string | undefined
): boolean => {
  if (!userRole) return true;
  const role = userRole.toLowerCase().trim();
  const aud = (targetAudience || 'ALL').toUpperCase().trim();
  const cat = (category || 'GENERAL').toUpperCase().trim();

  // 1. Super Admin, Admin, and Principal can see all circulars
  if (role.includes('admin') || role.includes('principal') || role.includes('super')) {
    return true;
  }

  // 1b. New Faculty / Staff addition notifications are visible to Admin, Principal, Super Admin, and HR
  if (cat === 'FACULTY') {
    return role === 'hr' || role.includes('hr ');
  }

  // 2. Universal circulars, Urgent emergency advisories, and Holiday announcements are visible to everyone
  if (
    aud === 'ALL' ||
    aud === 'ALL AUDIENCES' ||
    aud === '' ||
    aud === 'GENERAL' ||
    aud === 'EVERYONE' ||
    cat === 'URGENT' ||
    cat === 'HOLIDAY'
  ) {
    return true;
  }

  // 2b. Doctor / Nurse specific notices
  if (role.includes('doctor') && aud.includes('DOCTOR')) {
    return true;
  }

  // 3. Staff members (Teachers, Support Staff, Doctor, Nurse, Driver, Warden, Librarian, Accountant, Receptionist, HR, Transport, Sports, Canteen, etc.)
  const isStaff =
    role.includes('teacher') ||
    role.includes('faculty') ||
    role.includes('staff') ||
    role.includes('doctor') ||
    role.includes('nurse') ||
    role.includes('warden') ||
    role.includes('librarian') ||
    role.includes('accountant') ||
    role.includes('driver') ||
    role.includes('receptionist') ||
    role.includes('employee') ||
    role.includes('hr') ||
    role.includes('transport') ||
    role.includes('bus') ||
    role.includes('sports') ||
    role.includes('coach') ||
    role.includes('hod') ||
    role.includes('canteen') ||
    role.includes('kitchen') ||
    role.includes('chef') ||
    role.includes('cook') ||
    role.includes('mess');

  if (cat === 'WORKSHOP' || cat === 'ASSESSMENT') {
    return isStaff;
  }

  if (isStaff) {
    // Staff notices are visible to all staff
    if (aud.includes('STAFF') || aud === 'STAFF ONLY') {
      return true;
    }
    // School-wide broadcast circulars directed to students (academics, assemblies, sports, exams) are visible to staff
    if (aud.includes('STUDENT') || aud === 'STUDENTS ONLY') {
      return true;
    }
    // Only exclude strictly private parent-only circulars
    if (aud === 'PARENTS ONLY' || aud === 'PARENTS') {
      return false;
    }
    return true;
  }

  // 4. Student logins
  if (role.includes('student')) {
    // Students see circulars targeted to students or all
    return aud.includes('STUDENT') || aud === 'STUDENTS ONLY' || aud.includes('ALL');
  }

  // 5. Parent logins
  if (role.includes('parent')) {
    // Parents see parent circulars, student circulars, or all
    return (
      aud.includes('PARENT') ||
      aud.includes('STUDENT') ||
      aud === 'PARENTS ONLY' ||
      aud === 'STUDENTS ONLY' ||
      aud.includes('ALL')
    );
  }

  return true;
};

const HEADER_CONTEXT_ROLES = new Set([
  'Admin',
  'Principal',
  'Accountant',
  'Teacher',
  'Receptionist',
  'HR',
  'Transport Manager',
]);

/**
 * Resolves header campus/academic-year selector visibility so Header and MainLayout
 * agree on whether the mobile sub-row is rendered.
 */
export const getHeaderContextPermissions = (
  role?: string | null,
  userRole?: string | null
) => {
  const isHostelWarden =
    (role || '').toLowerCase().includes('warden') ||
    (userRole || '').toLowerCase().includes('warden');

  const isSuperAdmin =
    (role || '').toLowerCase().includes('super') ||
    (userRole || '').toLowerCase().includes('super');

  const hasContextRole = Boolean(role && HEADER_CONTEXT_ROLES.has(role));
  const isAccountant = (role || '').trim().toLowerCase() === 'accountant';
  const canViewBranch =
    !isSuperAdmin && !isHostelWarden && hasContextRole && role !== 'Teacher' && !isAccountant;
  const canCreateBranch = !isSuperAdmin && !isHostelWarden && role === 'Admin';
  const canManageBranch = !isSuperAdmin && !isHostelWarden && role === 'Admin';
  const canViewAcademicYear = !isSuperAdmin && !isHostelWarden && hasContextRole;

  return {
    isHostelWarden,
    isSuperAdmin,
    canViewBranch,
    canCreateBranch,
    canManageBranch,
    canViewAcademicYear,
    hasMobileSubRow: canViewBranch || canViewAcademicYear,
  };
};
