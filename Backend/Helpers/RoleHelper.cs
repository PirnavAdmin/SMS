namespace SMS.Api.Helpers;

public static class RoleHelper
{
    public const string SuperAdmin = "SuperAdmin";
    public const string CompanyAdmin = "CompanyAdmin";
    public const string Admin = "Admin";
    public const string Principal = "Principal";
    public const string Teacher = "Teacher";
    public const string HostelWarden = "Hostel Warden";
    public const string TransportManager = "Transport Manager";
    public const string Driver = "Driver";
    public const string Librarian = "Librarian";
    public const string Accountant = "Accountant";
    public const string HR = "HR";
    public const string Receptionist = "Receptionist";
    public const string SportsHOD = "Sports HOD";
    public const string SportsCoach = "Sports Coach";
    public const string CanteenStaff = "Canteen Staff";
    public const string Doctor = "Doctor";
    public const string Nurse = "Nurse";
    public const string MedicalStaff = "Medical Staff";
    public const string Staff = "Staff";
    public const string Student = "Student";
    public const string Parent = "Parent";

    public static string NormalizeRoleName(string? roleOrDesignation, string? employeeCategory = null, string? department = null)
    {
        var raw = $"{roleOrDesignation} {employeeCategory} {department}".Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(raw)) return Staff;

        if (raw.Contains("superadmin") || raw.Contains("super admin") || raw.Contains("system owner"))
            return SuperAdmin;

        if (raw.Contains("companyadmin") || raw.Contains("company admin") || raw.Contains("client admin") || raw.Contains("tenant admin"))
            return CompanyAdmin;

        if (raw.Contains("admin") || raw.Contains("administrator"))
            return Admin;

        if (raw.Contains("principal") || raw.Contains("headmaster") || raw.Contains("headmistress") || raw.Contains("director"))
            return Principal;

        if (raw.Contains("warden") || raw.Contains("hostel"))
            return HostelWarden;

        if (raw.Contains("driver") || raw.Contains("bus driver") || raw.Contains("bus attendant") || raw.Contains("conductor") || raw.Contains("chauffeur"))
            return Driver;

        if (raw.Contains("transport manager") || raw.Contains("transport incharge") || raw.Contains("transport head") || raw.Contains("transport admin") || raw.Contains("transport"))
            return TransportManager;

        if (raw.Contains("librar"))
            return Librarian;

        if (raw.Contains("account") || raw.Contains("finance") || raw.Contains("cashier") || raw.Contains("bursar"))
            return Accountant;

        if (raw.Contains("hr") || raw.Contains("human resource") || raw.Contains("recruiter"))
            return HR;

        if (raw.Contains("reception") || raw.Contains("front desk") || raw.Contains("clerk") || raw.Contains("operator"))
            return Receptionist;

        if (raw.Contains("sports hod") || raw.Contains("head of physical education"))
            return SportsHOD;

        if (raw.Contains("sports coach") || raw.Contains("assistant sports coach") || raw.Contains("athletics coach") || raw.Contains("yoga instructor") || raw.Contains("physical education instructor") || raw.Contains("sports coordinator") || raw.Contains("physical education teacher"))
            return SportsCoach;

        if (raw.Contains("canteen") || raw.Contains("cafeteria") || raw.Contains("mess supervisor") || raw.Contains("mess manager") || raw.Contains("kitchen") || raw.Contains("chef") || raw.Contains("cook"))
            return CanteenStaff;

        if (raw.Contains("doctor") || raw.Contains("physician") || raw.Contains("medical officer") || raw.Contains("pediatric"))
            return Doctor;

        if (raw.Contains("nurse") || raw.Contains("infirmary") || raw.Contains("health officer") || raw.Contains("medical staff") || raw.Contains("paramedic"))
            return Nurse;

        var catLower = (employeeCategory ?? "").ToLowerInvariant();
        var isExplicitNonTeaching =
            catLower.Contains("non-teach") ||
            catLower.Contains("non teach") ||
            catLower.Contains("non_teach");

        var desigAndDeptLower = $"{roleOrDesignation} {department}".Trim().ToLowerInvariant();
        var hasTeachingKeyword =
            desigAndDeptLower.Contains("teach") ||
            desigAndDeptLower.Contains("faculty") ||
            desigAndDeptLower.Contains("professor") ||
            desigAndDeptLower.Contains("lecturer");

        if ((!isExplicitNonTeaching && catLower.Contains("teach")) ||
            (!isExplicitNonTeaching && hasTeachingKeyword) ||
            (isExplicitNonTeaching && (roleOrDesignation ?? "").ToLowerInvariant().Contains("teach")))
            return Teacher;

        if (raw.Contains("student") || raw.Contains("pupil") || raw.Contains("scholar"))
            return Student;

        if (raw.Contains("parent") || raw.Contains("guardian") || raw.Contains("father") || raw.Contains("mother"))
            return Parent;

        return Staff;
    }
}
