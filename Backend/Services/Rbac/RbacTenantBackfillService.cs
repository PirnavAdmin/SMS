using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Helpers;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Services.Rbac;

public interface IRbacTenantBackfillService
{
    Task BackfillTenantAsync(AppDbContext db, string tenantId, CancellationToken ct = default);
}

/// <summary>
/// Idempotently backfills rbac_principals, rbac_principal_accounts, rbac_principal_links, merge candidates,
/// default role assignments, and fail-closed data scopes for a tenant database.
/// </summary>
public class RbacTenantBackfillService : IRbacTenantBackfillService
{
    private readonly IRbacCatalogSyncService _catalogSync;

    public RbacTenantBackfillService(IRbacCatalogSyncService catalogSync)
    {
        _catalogSync = catalogSync;
    }

    public async Task BackfillTenantAsync(AppDbContext db, string tenantId, CancellationToken ct = default)
    {
        await _catalogSync.SyncCatalogAndSeedTemplatesAsync(db, tenantId, ct);

        var rolesByCode = await db.RbacRoles
            .IgnoreQueryFilters()
            .Where(r => r.TenantId == tenantId && !r.IsDeleted)
            .ToDictionaryAsync(r => r.RoleCode, StringComparer.OrdinalIgnoreCase, ct);

        var existingAccounts = await db.RbacPrincipalAccounts
            .IgnoreQueryFilters()
            .Where(a => a.TenantId == tenantId)
            .ToDictionaryAsync(a => (a.AccountSource, a.SourceAccountId), ct);

        var emailToPrincipals = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        var mobileToPrincipals = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);

        void TrackSignals(string? email, string? mobile, string principalId)
        {
            var e = (email ?? string.Empty).Trim().ToLowerInvariant();
            if (!string.IsNullOrEmpty(e))
            {
                if (!emailToPrincipals.TryGetValue(e, out var list)) emailToPrincipals[e] = list = new List<string>();
                if (!list.Contains(principalId)) list.Add(principalId);
            }
            var m = NormalizePhone(mobile);
            if (!string.IsNullOrEmpty(m))
            {
                if (!mobileToPrincipals.TryGetValue(m, out var list)) mobileToPrincipals[m] = list = new List<string>();
                if (!list.Contains(principalId)) list.Add(principalId);
            }
        }

        // 1. Backfill Admins (always Institution Admin + AllBranches; skip SuperAdmin accounts)
        var admins = await db.Admins.IgnoreQueryFilters().Include(a => a.Roles).AsNoTracking().ToListAsync(ct);
        foreach (var admin in admins)
        {
            bool isSuperAdmin =
                string.Equals(admin.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(admin.Role, "Super Admin", StringComparison.OrdinalIgnoreCase) ||
                (admin.Roles != null && admin.Roles.Any(r =>
                    string.Equals(r.RoleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(r.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)));
            if (isSuperAdmin)
            {
                continue;
            }
            if (!existingAccounts.TryGetValue(("Admin", admin.AdminId), out var acc))
            {
                var p = new RbacPrincipal
                {
                    PrincipalId = Guid.NewGuid().ToString("D"),
                    TenantId = tenantId,
                    DisplayName = string.IsNullOrWhiteSpace(admin.FullName) ? $"Admin #{admin.AdminId}" : admin.FullName.Trim(),
                    PrimaryUserType = "Admin",
                    PermissionVersion = 1,
                    RowVersion = 1,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                db.RbacPrincipals.Add(p);
                acc = new RbacPrincipalAccount
                {
                    TenantId = tenantId,
                    PrincipalId = p.PrincipalId,
                    AccountSource = "Admin",
                    SourceAccountId = admin.AdminId,
                    IsPrimaryLogin = true,
                    VerificationStatus = "Verified",
                    VerifiedAt = DateTime.UtcNow,
                    CreatedAt = DateTime.UtcNow
                };
                db.RbacPrincipalAccounts.Add(acc);
                existingAccounts[("Admin", admin.AdminId)] = acc;
            }

            TrackSignals(admin.Email, admin.MobileNumber, acc.PrincipalId);

            if (rolesByCode.TryGetValue("institution_admin", out var adminRole))
            {
                await EnsureUserRoleAsync(db, tenantId, acc.PrincipalId, adminRole.RoleId, null, ct);
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllBranches", null, ct);
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllClasses", null, ct);
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllSubjects", null, ct);
            }
        }

        // 2. Backfill Users
        var users = await db.Users.IgnoreQueryFilters().Include(u => u.Roles).AsNoTracking().ToListAsync(ct);
        foreach (var user in users)
        {
            var normRole = RoleHelper.NormalizeRoleName(user.Role);
            bool isSuperAdminUser =
                string.Equals(normRole, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(normRole, "Super Admin", StringComparison.OrdinalIgnoreCase) ||
                (user.Roles != null && user.Roles.Any(r =>
                    string.Equals(r.RoleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(r.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)));
            if (isSuperAdminUser)
            {
                continue;
            }
            if (!existingAccounts.TryGetValue(("User", user.UserId), out var acc))
            {
                var p = new RbacPrincipal
                {
                    PrincipalId = Guid.NewGuid().ToString("D"),
                    TenantId = tenantId,
                    DisplayName = string.IsNullOrWhiteSpace(user.FullName) ? $"User #{user.UserId}" : user.FullName.Trim(),
                    PrimaryUserType = normRole,
                    PermissionVersion = 1,
                    RowVersion = 1,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                db.RbacPrincipals.Add(p);
                acc = new RbacPrincipalAccount
                {
                    TenantId = tenantId,
                    PrincipalId = p.PrincipalId,
                    AccountSource = "User",
                    SourceAccountId = user.UserId,
                    IsPrimaryLogin = true,
                    VerificationStatus = "Verified",
                    VerifiedAt = DateTime.UtcNow,
                    CreatedAt = DateTime.UtcNow
                };
                db.RbacPrincipalAccounts.Add(acc);
                existingAccounts[("User", user.UserId)] = acc;
            }

            TrackSignals(user.Email, user.MobileNumber, acc.PrincipalId);

            var roleCode = MapRoleNameToTemplateCode(normRole);
            if (rolesByCode.TryGetValue(roleCode, out var mappedRole))
            {
                await EnsureUserRoleAsync(db, tenantId, acc.PrincipalId, mappedRole.RoleId, null, ct);
            }

            // Fail-closed default scopes per operational role
            if (roleCode == "institution_admin")
            {
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllBranches", null, ct);
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllClasses", null, ct);
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllSubjects", null, ct);
            }
            else if (roleCode == "student")
            {
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "SelfOnly", null, ct);
            }
            else if (roleCode == "parent")
            {
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "ChildrenOnly", null, ct);
            }
            else if (roleCode is "principal" or "accountant" or "hr" or "receptionist" or "doctor" or "sports_hod")
            {
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllBranches", null, ct);
                if (roleCode == "principal")
                {
                    await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllClasses", null, ct);
                    await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "AllSubjects", null, ct);
                }
            }
            else
            {
                // Teacher, Driver, Warden, Librarian, Canteen Staff, Staff -> SelfOnly + operational links
                await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "SelfOnly", null, ct);
                var firstBranchId = await db.Branches.IgnoreQueryFilters().Select(b => (int?)b.BranchId).FirstOrDefaultAsync(ct);
                if (firstBranchId.HasValue && firstBranchId.Value > 0)
                {
                    await EnsureDataScopeAsync(db, tenantId, acc.PrincipalId, "Branch", firstBranchId.Value, ct);
                }
            }
        }

        await db.SaveChangesAsync(ct);

        // 3. Backfill Domain Identity Links (rbac_principal_links) idempotently
        await BackfillDomainLinksAsync(db, tenantId, users, existingAccounts, ct);

        // 4. Record Potential Duplicate Merge Candidates (never auto-merge)
        await RecordCandidatesAsync(db, tenantId, emailToPrincipals, "MatchingEmail", ct);
        await RecordCandidatesAsync(db, tenantId, mobileToPrincipals, "MatchingMobile", ct);
        await db.SaveChangesAsync(ct);
    }

    private static async Task BackfillDomainLinksAsync(
        AppDbContext db,
        string tenantId,
        List<SMS.Api.Models.User> users,
        Dictionary<(string AccountSource, int SourceAccountId), RbacPrincipalAccount> existingAccounts,
        CancellationToken ct)
    {
        var existingLinks = (await db.RbacPrincipalLinks
            .IgnoreQueryFilters()
            .Where(l => l.TenantId == tenantId)
            .Select(l => new { l.DomainType, l.DomainEntityId })
            .ToListAsync(ct))
            .Select(l => (l.DomainType, l.DomainEntityId))
            .ToHashSet();

        void AddLinkIfMissing(string principalId, string domainType, long entityId, bool isPrimary = true)
        {
            if (entityId <= 0 || existingLinks.Contains((domainType, entityId))) return;
            db.RbacPrincipalLinks.Add(new RbacPrincipalLink
            {
                TenantId = tenantId,
                PrincipalId = principalId,
                DomainType = domainType,
                DomainEntityId = entityId,
                IsPrimary = isPrimary,
                CreatedAt = DateTime.UtcNow
            });
            existingLinks.Add((domainType, entityId));
        }

        // Lookup maps for User -> PrincipalId by Email and normalized Mobile
        var principalByEmail = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var principalByMobile = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var principalByUserId = new Dictionary<int, string>();

        foreach (var u in users)
        {
            if (!existingAccounts.TryGetValue(("User", u.UserId), out var acc)) continue;
            principalByUserId[u.UserId] = acc.PrincipalId;
            var e = (u.Email ?? string.Empty).Trim().ToLowerInvariant();
            if (!string.IsNullOrEmpty(e) && !principalByEmail.ContainsKey(e)) principalByEmail[e] = acc.PrincipalId;
            var m = NormalizePhone(u.MobileNumber);
            if (!string.IsNullOrEmpty(m) && !principalByMobile.ContainsKey(m)) principalByMobile[m] = acc.PrincipalId;
        }

        // Staff links
        var staffList = await db.Staff.IgnoreQueryFilters().AsNoTracking()
            .Where(s => EF.Property<string>(s, "TenantId") == tenantId)
            .ToListAsync(ct);
        var principalByStaffId = new Dictionary<int, string>();
        foreach (var st in staffList)
        {
            string? pid = null;
            var e = (st.Email ?? string.Empty).Trim().ToLowerInvariant();
            var m = NormalizePhone(st.Phone);
            if (!string.IsNullOrEmpty(e) && principalByEmail.TryGetValue(e, out var pe)) pid = pe;
            else if (!string.IsNullOrEmpty(m) && principalByMobile.TryGetValue(m, out var pm)) pid = pm;
            if (!string.IsNullOrEmpty(pid))
            {
                AddLinkIfMissing(pid, "Staff", st.StaffId);
                principalByStaffId[st.StaffId] = pid;
            }
        }

        // Student links
        var studentList = await db.Students.IgnoreQueryFilters().AsNoTracking()
            .Where(s => EF.Property<string>(s, "TenantId") == tenantId && !s.IsDeleted)
            .ToListAsync(ct);
        foreach (var stu in studentList)
        {
            string? pid = null;
            var e = (stu.Email ?? string.Empty).Trim().ToLowerInvariant();
            var m = NormalizePhone(stu.MobileNumber);
            if (!string.IsNullOrEmpty(e) && principalByEmail.TryGetValue(e, out var pe)) pid = pe;
            else if (!string.IsNullOrEmpty(m) && principalByMobile.TryGetValue(m, out var pm)) pid = pm;
            if (!string.IsNullOrEmpty(pid))
            {
                AddLinkIfMissing(pid, "Student", stu.StudentId);
            }
        }

        // TransportDriver links
        var drivers = await db.TransportDrivers.AsNoTracking().ToListAsync(ct);
        foreach (var drv in drivers)
        {
            string? pid = null;
            var e = (drv.Email ?? string.Empty).Trim().ToLowerInvariant();
            var m = NormalizePhone(drv.MobileNumber);
            if (!string.IsNullOrEmpty(e) && principalByEmail.TryGetValue(e, out var pe)) pid = pe;
            else if (!string.IsNullOrEmpty(m) && principalByMobile.TryGetValue(m, out var pm)) pid = pm;
            if (!string.IsNullOrEmpty(pid))
            {
                AddLinkIfMissing(pid, "TransportDriver", drv.DriverId);
            }
        }

        // HostelWarden links (via StaffId or Email/Mobile)
        var wardens = await db.HostelWardens.AsNoTracking().ToListAsync(ct);
        foreach (var w in wardens)
        {
            string? pid = null;
            if (w.StaffId.HasValue && principalByStaffId.TryGetValue(w.StaffId.Value, out var ps)) pid = ps;
            else
            {
                var e = (w.EmailAddress ?? string.Empty).Trim().ToLowerInvariant();
                var m = NormalizePhone(w.MobileNumber);
                if (!string.IsNullOrEmpty(e) && principalByEmail.TryGetValue(e, out var pe)) pid = pe;
                else if (!string.IsNullOrEmpty(m) && principalByMobile.TryGetValue(m, out var pm)) pid = pm;
            }
            if (!string.IsNullOrEmpty(pid))
            {
                AddLinkIfMissing(pid, "HostelWarden", w.WardenId, isPrimary: false);
            }
        }

        // TransportAttendant links
        var attendants = await db.TransportAttendants.AsNoTracking().ToListAsync(ct);
        foreach (var att in attendants)
        {
            var m = NormalizePhone(att.MobileNumber);
            if (!string.IsNullOrEmpty(m) && principalByMobile.TryGetValue(m, out var pm))
            {
                AddLinkIfMissing(pm, "TransportAttendant", att.AttendantId, isPrimary: false);
            }
        }

        // Parent links (from ParentStudentMappings)
        var parentUserIds = await db.ParentStudentMappings.IgnoreQueryFilters().AsNoTracking()
            .Select(m => m.ParentUserId)
            .Distinct()
            .ToListAsync(ct);
        foreach (var pUid in parentUserIds)
        {
            if (principalByUserId.TryGetValue(pUid, out var pid))
            {
                AddLinkIfMissing(pid, "Parent", pUid, isPrimary: false);
            }
        }

        await db.SaveChangesAsync(ct);
    }

    private static async Task EnsureUserRoleAsync(AppDbContext db, string tenantId, string principalId, int roleId, int? branchId, CancellationToken ct)
    {
        var branchKey = branchId ?? 0;
        var exists = await db.RbacUserRoles.IgnoreQueryFilters()
            .AnyAsync(ur => ur.TenantId == tenantId && ur.PrincipalId == principalId && ur.RoleId == roleId && ur.BranchKey == branchKey, ct);

        if (!exists)
        {
            db.RbacUserRoles.Add(new RbacUserRole
            {
                TenantId = tenantId,
                PrincipalId = principalId,
                RoleId = roleId,
                BranchId = branchId,
                IsActive = true,
                AssignedAt = DateTime.UtcNow
            });
        }
    }

    private static async Task EnsureDataScopeAsync(AppDbContext db, string tenantId, string principalId, string scopeType, int? branchId, CancellationToken ct)
    {
        var exists = await db.RbacUserDataScopes.IgnoreQueryFilters()
            .AnyAsync(s => s.TenantId == tenantId && s.PrincipalId == principalId && s.ScopeType == scopeType && s.BranchId == branchId && s.IsActive, ct);

        if (!exists)
        {
            db.RbacUserDataScopes.Add(new RbacUserDataScope
            {
                TenantId = tenantId,
                PrincipalId = principalId,
                ScopeType = scopeType,
                ScopeEffect = "Allow",
                BranchId = branchId,
                IsActive = true,
                CreatedAt = DateTime.UtcNow
            });
        }
    }

    private static async Task RecordCandidatesAsync(
        AppDbContext db,
        string tenantId,
        Dictionary<string, List<string>> groups,
        string reason,
        CancellationToken ct)
    {
        foreach (var (_, list) in groups)
        {
            if (list.Count < 2) continue;
            var primary = list[0];
            for (var i = 1; i < list.Count; i++)
            {
                var secondary = list[i];
                var existsLocal = db.RbacPrincipalMergeCandidates.Local
                    .Any(c => c.TenantId == tenantId
                              && ((c.PrimaryPrincipalId == primary && c.SecondaryPrincipalId == secondary)
                                  || (c.PrimaryPrincipalId == secondary && c.SecondaryPrincipalId == primary)));
                if (existsLocal) continue;

                var exists = await db.RbacPrincipalMergeCandidates.IgnoreQueryFilters()
                    .AnyAsync(c => c.TenantId == tenantId
                                   && ((c.PrimaryPrincipalId == primary && c.SecondaryPrincipalId == secondary)
                                       || (c.PrimaryPrincipalId == secondary && c.SecondaryPrincipalId == primary)), ct);
                if (!exists)
                {
                    db.RbacPrincipalMergeCandidates.Add(new RbacPrincipalMergeCandidate
                    {
                        TenantId = tenantId,
                        PrimaryPrincipalId = primary,
                        SecondaryPrincipalId = secondary,
                        MatchReason = reason,
                        Status = "Pending",
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }
        }
    }

    private static string MapRoleNameToTemplateCode(string normRole) => normRole switch
    {
        "Admin" or "CompanyAdmin" => "institution_admin",
        "SuperAdmin" or "Super Admin" => "super_admin",
        "Principal" => "principal",
        "Teacher" => "teacher",
        "Accountant" => "accountant",
        "HR" => "hr",
        "Librarian" => "librarian",
        "Transport Manager" => "transport_manager",
        "Driver" => "driver",
        "Hostel Warden" => "hostel_warden",
        "Receptionist" => "receptionist",
        "Doctor" or "Nurse" or "Medical Staff" => "doctor",
        "Sports HOD" => "sports_hod",
        "Sports Coach" => "sports_coach",
        "Canteen Staff" => "canteen_staff",
        "Student" => "student",
        "Parent" => "parent",
        _ => "staff"
    };

    private static string NormalizePhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return string.Empty;
        var digits = new string(phone.Where(char.IsDigit).ToArray());
        return digits.Length >= 10 ? digits[^10..] : digits;
    }
}
