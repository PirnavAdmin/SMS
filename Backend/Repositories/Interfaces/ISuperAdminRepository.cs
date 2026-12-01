using System.Collections.Generic;
using System.Threading.Tasks;
using SMS.Api.Models;

namespace SMS.Api.Repositories.Interfaces;

public interface ISuperAdminRepository
{
    // School Management
    Task<List<School>> GetSchoolsAsync(string? search);
    Task<School?> GetSchoolByIdAsync(int schoolId);
    Task<School?> GetSchoolByCodeAsync(string schoolCode);
    Task AddSchoolAsync(School school);
    void DeleteSchool(School school);
    Task DeleteSchoolCascadeAsync(int schoolId, string? tenantId = null);

    // User/Admin Management
    Task<List<Admin>> GetAdminsAsync(string? search);
    Task<Admin?> GetAdminByIdAsync(int adminId);
    Task<Role?> GetRoleByNameAsync(string roleName);
    Task AddAdminAsync(Admin admin);
    Task<bool> AdminEmailExistsAsync(string email, int? excludeAdminId = null);

    // Super Admin Account Management
    Task<int> GetSuperAdminCountAsync();
    Task<bool> UserExistsAsync(string email, string mobileNumber);
    Task AddUserAsync(User user);

    // Stats & Aggregations
    Task<int> GetCountByRoleAsync(string roleName, int? schoolId = null);
    Task<int> GetTotalUsersCountAsync(int? schoolId = null);
    Task<List<KeyValuePair<string, int>>> GetSchoolGrowthMonthlyAsync();

    // Audit Logging
    Task<List<AuditLog>> GetAuditLogsAsync(int? schoolId = null, int limit = 100);
    Task AddAuditLogAsync(AuditLog log);

    // Notifications
    Task<List<SystemNotification>> GetNotificationsAsync(int? schoolId = null);
    Task<SystemNotification?> GetNotificationByIdAsync(int notificationId);
    Task AddNotificationAsync(SystemNotification notification);

    // Platform Company Profile & Branding
    Task<PlatformCompanyProfile> GetCompanyProfileAsync();
    Task<PlatformCompanyProfile> UpdateCompanyProfileAsync(PlatformCompanyProfile profile);

    // Subscription Packages & SaaS Tiers
    Task<List<SubscriptionPackage>> GetSubscriptionPackagesAsync();
    Task<List<SubscriptionPackage>> SaveSubscriptionPackagesAsync(List<SubscriptionPackage> packages);

    // Save Changes
    Task SaveChangesAsync();
}
