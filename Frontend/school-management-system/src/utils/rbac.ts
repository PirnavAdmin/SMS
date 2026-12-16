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
  ],
  Librarian: ["dashboard", /* "ai-assistant", */ "library", "communication", "events", "staff"],
  "Transport Manager": [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "transport",
    "communication",
    "events",
    "training",
  ],
  Driver: ["dashboard", /* "ai-assistant", */ "transport", "communication", "events", "staff"],
  "Hostel Warden": [
    "dashboard",
    // "ai-assistant", /* Temporarily disabled */
    "hostel",
    "students",
    "communication",
    "events",
    "health",
    "staff",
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

export const MODULE_PERMISSION_PREFIXES: Record<string, string[]> = {
  dashboard: ["dashboard."],
  "virtual-id": ["students.directory.virtual_id."],
  students: ["students.directory.student_list."],
  "student-directory": ["students.directory.student_list."],
  "academic-history": ["students.directory.student_list."],
  staff: ["staff."],
  "staff-registration": ["staff.directory.staff_list."],
  "staff-requests": ["staff.letters.staff_letters."],
  "leave-management": ["staff.leave.leave_management."],
  "teacher-attendance": ["attendance.staff.staff_attendance."],
  "teacher-profile": ["staff.directory.self_profile.", "staff.directory.staff_list."],
  "teacher-payslips": ["staff.payroll.my_payslips.", "staff.payroll.payroll_engine."],
  payroll: ["staff.payroll."],
  "driver-profile": ["staff.directory.self_profile.", "transport."],
  "driver-attendance": ["attendance.staff.staff_attendance."],
  "driver-leave": ["staff.leave.leave_management."],
  "driver-payslips": ["staff.payroll.my_payslips."],
  admissions: ["admissions."],
  "student-promotion": ["students.lifecycle.promotion."],
  certificates: ["students.certificates."],
  "transfer-certificates": ["students.certificates.transfer_certificates."],
  alumni: ["students.alumni."],
  academics: ["academics."],
  subjects: ["academics.subjects."],
  curriculum: ["academics.curriculum."],
  attendance: ["attendance."],
  timetable: ["academics.timetable."],
  examination: ["examination."],
  "marks-entry": ["examination.evaluation."],
  "report-cards": ["examination.results.report_cards."],
  homework: ["homework."],
  fees: ["finance."],
  finance: ["finance."],
  uniforms: ["uniform."],
  uniform: ["uniform."],
  library: ["library."],
  "librarian-attendance": ["library.operations.timetable_attendance."],
  transport: ["transport."],
  hostel: ["hostel."],
  health: ["health."],
  inventory: ["inventory."],
  communication: ["communication."],
  events: ["events."],
  sports: ["sports."],
  canteen: ["canteen."],
  reports: ["reports."],
  users: ["users."],
  roles: ["users.rbac."],
  settings: ["settings."],
  training: ["staff.training."],
  "parent-hostel-details": ["hostel."],
  "parent-teacher-info": ["staff.directory.", "academics."],
  "parent-bus-info": ["transport."],
  "superadmin-dashboard": ["superadmin.platform.dashboard."],
  "superadmin-schools": ["superadmin.platform.schools_tenants."],
  "superadmin-subscriptions": ["superadmin.platform.packages_domains."],
  "superadmin-domains": ["superadmin.platform.packages_domains."],
  "superadmin-transactions": ["superadmin.platform.packages_domains."],
  "superadmin-metrics": ["superadmin.platform.dashboard."],
  "superadmin-tickets": ["superadmin.platform.tickets_audit_profile."],
  "superadmin-audit": ["superadmin.platform.tickets_audit_profile."],
  "superadmin-profile": ["superadmin.platform.tickets_audit_profile."],
};

export const hasModuleAccess = (
  _role: any,
  moduleId: ModuleId | string,
  dynamicPermissions?: string[],
  permissionsLoaded?: boolean,
  _allowRoleFallback?: boolean,
): boolean => {
  // Never fall back to client-side ROLE_PERMISSIONS; require backend-hydrated permissions
  if (!permissionsLoaded || !Array.isArray(dynamicPermissions)) {
    return false;
  }

  const normalizedId =
    moduleId === "roles" ? "users"
    : moduleId === "chat" || moduleId === "meetings" ? "communication"
    : moduleId === "academic-curriculum" ? "curriculum"
    : moduleId === "library-timetable" ? "library"
    : moduleId.startsWith("parent-fee-") ? "finance"
    : moduleId.startsWith("sports-") ? "sports"
    : moduleId.startsWith("canteen-") ? "canteen"
    : moduleId.startsWith("finance-") ? "finance"
    : moduleId.startsWith("hostel-") ? "hostel"
    : moduleId.startsWith("transport-") ? "transport"
    : moduleId.startsWith("uniform-") ? "uniforms"
    : moduleId.startsWith("health-") ? "health"
    : moduleId;

  const prefixes = MODULE_PERMISSION_PREFIXES[normalizedId] || [`${normalizedId.split("-")[0]}.`];
  return prefixes.some((prefix) => dynamicPermissions.some((p) => p.startsWith(prefix)));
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

  // 3. Staff members (Teachers, Support Staff, Doctor, Nurse, Driver, Warden, Librarian, Accountant, Receptionist, HR, Transport, etc.)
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
    role.includes('bus');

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
  const canViewBranch = !isSuperAdmin && !isHostelWarden && hasContextRole && role !== 'Teacher';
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
