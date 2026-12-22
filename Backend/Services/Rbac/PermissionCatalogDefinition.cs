using System.Collections.Generic;

namespace SMS.Api.Services.Rbac;

public record PermissionSeedItem(
    string Code,
    string Module,
    string Submodule,
    string Screen,
    string Action,
    string DisplayName,
    string Description,
    bool IsPlatformOnly = false
);

/// <summary>
/// Canonical 4-level (Module -> Submodule -> Screen -> Action) Permission Catalog for the entire School Management System.
/// </summary>
public static class PermissionCatalogDefinition
{
    public const string CurrentCatalogVersion = "2026.12.04";

    public static IReadOnlyList<PermissionSeedItem> All { get; } = BuildCatalog();

    private static List<PermissionSeedItem> BuildCatalog()
    {
        var list = new List<PermissionSeedItem>();

        void Add(string module, string submodule, string screen, string displayPrefix, params string[] actions)
        {
            foreach (var action in actions)
            {
                list.Add(new PermissionSeedItem(
                    Code: $"{module}.{submodule}.{screen}.{action}",
                    Module: module,
                    Submodule: submodule,
                    Screen: screen,
                    Action: action,
                    DisplayName: $"{displayPrefix} - {ToTitle(action)}",
                    Description: $"{ToTitle(action)} access on {displayPrefix}",
                    IsPlatformOnly: module == "superadmin"
                ));
            }
        }

        // 1. Dashboard
        Add("dashboard", "overview", "main_dashboard", "Dashboard Overview", "view");
        Add("dashboard", "overview", "pending_approvals", "Pending Approvals Widget", "view", "approve", "reject");

        // 2. Organization & Settings
        Add("settings", "profile", "my_profile", "My Profile", "view", "edit");
        Add("settings", "school", "school_profile", "School Profile & Branding", "view", "edit");
        Add("settings", "organization", "branches", "Campus Branches", "view", "create", "edit", "delete");
        Add("settings", "organization", "academic_years", "Academic Years", "view", "create", "edit", "delete", "activate");
        Add("settings", "templates", "certificates", "Certificate Templates", "view", "create", "edit", "delete");
        Add("settings", "templates", "id_cards", "ID Card Templates", "view", "edit");
        Add("settings", "templates", "automated_ids", "Automated ID Sequences", "view", "create", "edit", "delete");
        Add("settings", "system", "backup_restore", "Database Backup & Restore", "view", "create", "export", "restore");
        Add("settings", "system", "audit_logs", "System Audit Logs", "view");
        Add("settings", "system", "theme", "Theme & Appearance", "view", "edit");

        // 3. User & Role Management (RBAC)
        Add("users", "rbac", "roles", "Custom Roles & Permissions", "view", "create", "edit", "delete", "clone", "activate");
        Add("users", "rbac", "user_assignments", "User Role & Scope Assignments", "view", "assign", "revoke", "override");
        Add("users", "rbac", "principal_merges", "Principal Account Merge Review", "view", "approve", "reject");
        Add("users", "rbac", "simulator", "Access Simulator & Effective Access", "view", "execute");
        Add("users", "rbac", "audit", "RBAC Audit Logs", "view");

        // 4. Academics & Timetable
        Add("academics", "overview", "academic_dashboard", "Academic Dashboard", "view");
        Add("academics", "classes", "class_management", "Classes & Sections", "view", "create", "edit", "delete", "assign", "archive");
        Add("academics", "subjects", "subject_master", "Subjects, Departments & Designations", "view", "create", "edit", "delete");
        Add("academics", "curriculum", "syllabus", "Curriculum & Syllabus", "view", "create", "edit", "delete");
        Add("academics", "timetable", "period_settings", "Timetable Period Settings", "view", "create", "edit", "delete");
        Add("academics", "timetable", "class_timetable", "Class & Teacher Timetable", "view", "create", "edit", "delete", "publish", "print");
        Add("academics", "timetable", "substitutions", "Teacher Substitutions", "view", "assign", "delete");

        // 5. Admissions
        Add("admissions", "applications", "application_list", "Admission Applications", "view", "create", "edit", "delete", "approve", "reject", "enroll", "export");
        Add("admissions", "applications", "drafts", "Application Drafts", "view", "create", "delete");

        // 6. Students, Promotion, Certificates & Alumni
        Add("students", "directory", "student_list", "Student Directory", "view", "create", "edit", "delete", "export", "import");
        Add("students", "directory", "virtual_id", "Student Virtual ID Card", "view", "print");
        Add("students", "lifecycle", "promotion", "Student Promotion", "view", "execute", "delete");
        Add("students", "lifecycle", "branch_transfer", "Branch Transfer & Discontinuation", "view", "execute");
        Add("students", "certificates", "general_certificates", "General Certificates", "view", "create", "print", "export");
        Add("students", "certificates", "transfer_certificates", "Transfer Certificates (TC)", "view", "create", "print", "export");
        Add("students", "alumni", "alumni_directory", "Alumni Directory", "view", "edit", "print");

        // 7. Attendance & Homework
        Add("attendance", "student", "daily_register", "Student Attendance Register", "view", "create", "edit", "lock", "unlock", "export");
        Add("attendance", "staff", "staff_attendance", "Staff & Teacher Attendance", "view", "create", "edit", "export");
        Add("homework", "assignments", "homework_list", "Homework & Assignments", "view", "create", "edit", "delete", "publish");

        // 8. Examination
        Add("examination", "setup", "exam_config", "Exam Setup & Subjects", "view", "create", "edit", "delete");
        Add("examination", "schedule", "exam_timetable", "Exam Schedule", "view", "create", "edit", "delete", "print");
        Add("examination", "evaluation", "marks_entry", "Marks Entry", "view", "create", "edit", "delete", "lock", "unlock", "publish");
        Add("examination", "results", "results_verification", "Results & Ranking", "view", "calculate", "approve", "publish", "unlock", "delete");
        Add("examination", "results", "report_cards", "Report Cards", "view", "print", "export");
        Add("examination", "grading", "grading_scale", "Grading Scale Rules", "view", "create", "edit", "delete");

        // 9. Finance & Fee Management
        Add("finance", "dashboard", "finance_dashboard", "Finance Dashboard", "view");
        Add("finance", "masters", "fee_heads", "Fee Heads", "view", "create", "edit", "delete");
        Add("finance", "masters", "fee_structures", "Fee Structures", "view", "create", "edit", "delete");
        Add("finance", "masters", "fee_schedules", "Fee Schedules", "view", "create", "edit");
        Add("finance", "masters", "concessions_scholarships", "Discounts, Scholarships & Fines", "view", "create", "edit", "delete", "assign");
        Add("finance", "fee_collection", "collection_list", "Fee Collection Desk", "view", "create", "edit", "delete", "approve", "export", "print");
        Add("finance", "fee_collection", "due_fees", "Due Fees & Reminders", "view", "export", "print", "notify");
        Add("finance", "fee_collection", "receipts", "Receipts Register", "view", "print", "cancel");
        Add("finance", "ledger", "transactions", "General Ledger & Accounts", "view", "create", "edit", "delete", "reverse", "export");
        Add("finance", "ledger", "budgets", "Budgets", "view", "create", "edit", "delete");
        Add("finance", "refunds", "refund_requests", "Fee Refunds", "view", "create", "approve", "reject");
        Add("finance", "reports", "finance_reports", "Finance Reports & Settings", "view", "edit", "export", "print");

        // 10. Faculty & Staff (HR & Payroll)
        Add("staff", "directory", "staff_list", "Staff Directory", "view", "create", "edit", "delete", "export", "import");
        Add("staff", "directory", "self_profile", "Staff Self Profile", "view", "edit");
        Add("staff", "leave", "leave_management", "Leave Applications & Holidays", "view", "create", "approve", "reject", "delete", "configure");
        Add("staff", "letters", "staff_letters", "Staff Letters & Requests", "view", "create", "edit", "delete", "approve", "reject", "print");
        Add("staff", "payroll", "payroll_engine", "Payroll Processing & Structures", "view", "create", "edit", "delete", "approve", "publish", "pay", "export");
        Add("staff", "payroll", "my_payslips", "My Payslips", "view", "print");
        Add("staff", "training", "faculty_training", "Faculty Development & Training", "view", "create", "edit", "delete", "publish", "export", "print");

        // 11. Transport
        Add("transport", "dashboard", "transport_dashboard", "Transport Dashboard", "view");
        Add("transport", "masters", "routes_pickups", "Routes & Pickup Points", "view", "create", "edit", "delete");
        Add("transport", "masters", "vehicles_staff", "Vehicles, Drivers & Attendants", "view", "create", "edit", "delete");
        Add("transport", "operations", "assignments", "Vehicle & Student Assignments", "view", "create", "edit", "delete");
        Add("transport", "operations", "trips_gps", "Trips, GPS & Maintenance", "view", "create", "edit", "delete");
        Add("transport", "reports", "transport_reports", "Transport Reports", "view", "export", "print");

        // 12. Hostel
        Add("hostel", "dashboard", "hostel_dashboard", "Hostel Dashboard", "view");
        Add("hostel", "masters", "blocks_rooms_wardens", "Blocks, Room Types, Rooms & Wardens", "view", "create", "edit", "delete");
        Add("hostel", "operations", "allocations", "Bed Allocations", "view", "create", "edit", "delete");
        Add("hostel", "operations", "roll_call", "Hostel Roll Call Attendance", "view", "create", "edit");
        Add("hostel", "outpass", "outpass_register", "Outpasses & Transfers", "view", "create", "approve", "reject", "delete");
        Add("hostel", "warden", "attendance", "Hostel Warden Self Attendance", "view", "create", "edit", "delete");
        Add("hostel", "reports", "hostel_reports", "Hostel Reports", "view", "export", "print");

        // 13. Uniform
        Add("uniform", "dashboard", "uniform_dashboard", "Uniform Dashboard", "view");
        Add("uniform", "masters", "uniform_masters", "Uniform Categories, Sizes, Types & Suppliers", "view", "create", "edit", "delete");
        Add("uniform", "fees", "uniform_fee_configs", "Uniform Fee Configurations", "view", "create", "edit", "delete");
        Add("uniform", "operations", "inventory_distribution", "Uniform Stock & Student Issue", "view", "create", "edit", "delete", "print");
        Add("uniform", "reports", "uniform_reports", "Uniform Reports", "view", "export", "print");

        // 14. Health & Wellness
        Add("health", "dashboard", "health_dashboard", "Health Dashboard", "view");
        Add("health", "profiles", "medical_profiles", "Student & Staff Health Profiles", "view", "create", "edit");
        Add("health", "clinical", "visits_rx", "Infirmary Visits, Growth, Prescriptions & Referrals", "view", "create", "edit", "approve");
        Add("health", "clinical", "checkups_docs", "Checkup Schedules & Medical Documents", "view", "create", "edit", "delete", "export");
        Add("health", "portal", "health_portal", "My Health Portal & Consent", "view", "approve");
        Add("health", "admin", "health_reports_settings", "Health Reports & Settings", "view", "edit", "export", "print");

        // 15. Library
        Add("library", "dashboard", "library_dashboard", "Library Dashboard", "view");
        Add("library", "catalog", "books_masters", "Books, Categories, Authors & Racks", "view", "create", "edit", "delete");
        Add("library", "circulation", "issue_return_fines", "Issue, Return, Renew, Reservations & Fines", "view", "create", "edit", "delete", "approve");
        Add("library", "operations", "timetable_attendance", "Library Timetable & Librarian Attendance", "view", "create", "edit", "delete", "print");
        Add("library", "reports", "library_reports", "Library Reports & Rules", "view", "edit", "export", "print");

        // 16. Sports
        Add("sports", "dashboard", "sports_dashboard", "Sports Dashboard", "view");
        Add("sports", "masters", "disciplines_coaches", "Disciplines, Coaches & Equipment", "view", "create", "edit", "delete");
        Add("sports", "operations", "registrations_teams_events", "Registrations, Teams, Events & Fixtures", "view", "create", "edit", "delete", "approve", "reject");
        Add("sports", "operations", "timetable_attendance_results", "Sports Timetable, Attendance, Results & Incidents", "view", "create", "edit", "delete");
        Add("sports", "reports", "sports_reports", "Sports Reports", "view", "export");

        // 17. Canteen
        Add("canteen", "dashboard", "canteen_dashboard", "Canteen Dashboard", "view");
        Add("canteen", "orders", "pos_kds_pickup", "Orders, Kitchen KDS & Pickup Verification", "view", "create", "edit", "approve", "refund");
        Add("canteen", "menu", "menu_categories", "Menu Items & Categories", "view", "create", "edit", "delete", "publish");
        Add("canteen", "inventory", "stock_requests", "Canteen Inventory & Stock Requests", "view", "create", "edit", "delete", "approve", "reject");
        Add("canteen", "admin", "outlets_reports_settings", "Outlets, Reports, Feedback & Settings", "view", "create", "edit", "delete", "export");

        // 18. Inventory
        Add("inventory", "registry", "inventory_items", "General Inventory Registry", "view", "create", "edit", "delete");

        // 19. School Administration (Communication, Events, Reports)
        Add("communication", "hub", "circulars_emergency", "Circulars & Emergency Broadcasts", "view", "create", "edit", "delete");
        Add("communication", "hub", "direct_chat", "Direct Chat & Calls", "view", "create", "delete");
        Add("communication", "hub", "meetings", "Meetings", "view", "create", "edit", "delete");
        Add("events", "calendar", "events_holidays", "Events & Holidays Calendar", "view", "create", "edit", "delete");
        Add("events", "calendar", "academic_calendar", "Academic Calendar", "view", "create", "edit", "delete");
        Add("reports", "school", "school_reports", "School Administration Reports", "view", "export", "print");

        // 19b. Role-Specific Portals (Excluded from Institution Admin default template)
        Add("teacher", "dashboard", "teacher_dashboard", "Teacher Dashboard", "view");
        Add("teacher", "attendance", "self_attendance", "Teacher Self Attendance", "view", "create", "edit");
        Add("student", "portal", "student_portal", "Student Self-Service Portal", "view");
        Add("parent", "portal", "parent_portal", "Parent Portal", "view");

        // 20. Platform SuperAdmin (IsPlatformOnly = true)
        Add("superadmin", "platform", "dashboard", "SuperAdmin Dashboard", "view");
        Add("superadmin", "platform", "schools_tenants", "Schools & Tenant Provisioning", "view", "create", "edit", "delete", "activate");
        Add("superadmin", "platform", "admins", "Institution Admins Management", "view", "create", "edit", "reset_password");
        Add("superadmin", "platform", "packages_domains", "Subscription Packages & Domains", "view", "create", "edit");
        Add("superadmin", "platform", "tickets_audit_profile", "Demo Requests, Audit Logs & Company Profile", "view", "edit", "approve");

        return list;
    }

    private static string ToTitle(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        var parts = value.Split('_');
        for (var i = 0; i < parts.Length; i++)
        {
            if (parts[i].Length > 0)
                parts[i] = char.ToUpperInvariant(parts[i][0]) + parts[i][1..];
        }
        return string.Join(" ", parts);
    }
}
