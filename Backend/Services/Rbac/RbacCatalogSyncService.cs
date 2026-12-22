using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Services.Rbac;

/// <summary>
/// Idempotently synchronizes PermissionCatalogDefinition into rbac_permissions and seeds system role templates per tenant.
/// </summary>
public class RbacCatalogSyncService : IRbacCatalogSyncService
{
    public async Task SyncCatalogAndSeedTemplatesAsync(AppDbContext db, string tenantId, CancellationToken ct = default)
    {
        var existingPerms = await db.RbacPermissions
            .ToDictionaryAsync(p => p.PermissionCode, StringComparer.OrdinalIgnoreCase, ct);

        var catalogCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var newlyAddedCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var item in PermissionCatalogDefinition.All)
        {
            catalogCodes.Add(item.Code);
            if (existingPerms.TryGetValue(item.Code, out var existing))
            {
                existing.ModuleCode = item.Module;
                existing.SubmoduleCode = item.Submodule;
                existing.ScreenCode = item.Screen;
                existing.ActionCode = item.Action;
                existing.DisplayName = item.DisplayName;
                existing.Description = item.Description;
                existing.IsPlatformOnly = item.IsPlatformOnly;
                existing.CatalogVersion = PermissionCatalogDefinition.CurrentCatalogVersion;
                existing.IsActive = true;
            }
            else
            {
                var created = new RbacPermission
                {
                    PermissionCode = item.Code,
                    ModuleCode = item.Module,
                    SubmoduleCode = item.Submodule,
                    ScreenCode = item.Screen,
                    ActionCode = item.Action,
                    DisplayName = item.DisplayName,
                    Description = item.Description,
                    IsPlatformOnly = item.IsPlatformOnly,
                    CatalogVersion = PermissionCatalogDefinition.CurrentCatalogVersion,
                    IsActive = true
                };
                db.RbacPermissions.Add(created);
                existingPerms[item.Code] = created;
                newlyAddedCodes.Add(item.Code);
            }
        }

        // Soft-deactivate any legacy codes removed from catalog
        foreach (var perm in existingPerms.Values)
        {
            if (!catalogCodes.Contains(perm.PermissionCode) && perm.IsActive)
            {
                perm.IsActive = false;
            }
        }

        await db.SaveChangesAsync(ct);

        // Reload permissions with IDs
        var allSchoolPerms = await db.RbacPermissions
            .Where(p => p.IsActive && !p.IsPlatformOnly)
            .ToListAsync(ct);

        await SeedDefaultRoleTemplatesAsync(db, tenantId, allSchoolPerms, newlyAddedCodes, ct);

        var syncState = await db.RbacCatalogSyncStates
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(s => s.TenantId == tenantId, ct);

        if (syncState == null)
        {
            db.RbacCatalogSyncStates.Add(new RbacCatalogSyncState
            {
                TenantId = tenantId,
                TenantPermissionVersion = 1,
                CatalogVersion = PermissionCatalogDefinition.CurrentCatalogVersion,
                LastSyncedAt = DateTime.UtcNow
            });
        }
        else
        {
            syncState.CatalogVersion = PermissionCatalogDefinition.CurrentCatalogVersion;
            syncState.LastSyncedAt = DateTime.UtcNow;
            syncState.TenantPermissionVersion += 1;
        }

        await db.SaveChangesAsync(ct);
    }

    private static async Task SeedDefaultRoleTemplatesAsync(
        AppDbContext db,
        string tenantId,
        List<RbacPermission> allSchoolPerms,
        HashSet<string> newlyAddedCodes,
        CancellationToken ct)
    {
        var existingRoles = await db.RbacRoles
            .IgnoreQueryFilters()
            .Where(r => r.TenantId == tenantId)
            .ToDictionaryAsync(r => r.RoleCode, StringComparer.OrdinalIgnoreCase, ct);

        // 1. Institution Admin gets non-platform permissions EXCLUDING Warden-only and Portal-only permissions.
        //    syncPermissionsOnExisting is false so explicit admin exclusions/revocations are never silently restored.
        var excludedAdminCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "hostel.warden.attendance.view",
            "hostel.warden.attendance.create",
            "hostel.warden.attendance.edit",
            "hostel.warden.attendance.delete",
            "hostel.operations.roll_call.create",
            "hostel.operations.roll_call.edit",
            "hostel.outpass.outpass_register.approve",
            "hostel.outpass.outpass_register.reject",
            "health.portal.health_portal.view",
            "health.portal.health_portal.approve",
            "student.portal.student_portal.view",
            "parent.portal.parent_portal.view",
            "teacher.dashboard.teacher_dashboard.view",
            "teacher.attendance.self_attendance.view",
            "teacher.attendance.self_attendance.create",
            "teacher.attendance.self_attendance.edit"
        };
        var institutionAdminPerms = allSchoolPerms
            .Where(p => !excludedAdminCodes.Contains(p.PermissionCode))
            .ToList();

        await EnsureTemplateRoleAsync(
            db, tenantId, existingRoles,
            roleCode: "institution_admin",
            roleName: "Institution Admin",
            description: "Full institution administrative access across all school modules (excludes Hostel Warden operational duties).",
            permissions: institutionAdminPerms,
            syncPermissionsOnExisting: false,
            ct: ct);

        // Ensure existing Institution Admin receives newly introduced RBAC management permissions (users.rbac.*)
        if (existingRoles.TryGetValue("institution_admin", out var instAdminRole))
        {
            var rbacAdminPerms = allSchoolPerms
                .Where(p => p.PermissionCode.StartsWith("users.rbac.", StringComparison.OrdinalIgnoreCase)
                            && (newlyAddedCodes.Contains(p.PermissionCode) || p.ScreenCode is "roles" or "simulator"))
                .ToList();
            var currentInstPermIds = (await db.RbacRolePermissions
                .IgnoreQueryFilters()
                .Where(rp => rp.TenantId == tenantId && rp.RoleId == instAdminRole.RoleId)
                .Select(rp => rp.PermissionId)
                .ToListAsync(ct)).ToHashSet();

            var addedAny = false;
            foreach (var p in rbacAdminPerms)
            {
                if (!currentInstPermIds.Contains(p.PermissionId))
                {
                    db.RbacRolePermissions.Add(new RbacRolePermission
                    {
                        TenantId = tenantId,
                        RoleId = instAdminRole.RoleId,
                        PermissionId = p.PermissionId,
                        GrantedAt = DateTime.UtcNow
                    });
                    addedAny = true;
                }
            }
            if (addedAny) await db.SaveChangesAsync(ct);
        }

        // 2. Operational system role templates (only seeded if missing so admin customizations are preserved)
        var templateDefinitions = new Dictionary<string, (string Name, string Desc, Func<RbacPermission, bool> Filter)>
        {
            ["principal"] = ("Principal", "Academic and administrative leadership", p =>
                p.ModuleCode is "dashboard" or "students" or "staff" or "finance" or "admissions" or "academics" or "examination" or "health" or "sports" or "communication" or "events" or "reports" or "settings"),
            ["teacher"] = ("Teacher", "Classroom teaching, attendance, marks, homework and self-service", p =>
                p.ModuleCode is "dashboard" or "homework" or "communication" or "events" or "teacher" ||
                (p.ModuleCode == "academics" && p.ActionCode == "view") ||
                (p.ModuleCode == "academics" && p.SubmoduleCode == "curriculum") ||
                (p.ModuleCode == "attendance" && p.SubmoduleCode == "student") ||
                (p.ModuleCode == "examination" && p.SubmoduleCode is "evaluation" or "results") ||
                (p.ModuleCode == "students" && p.ActionCode == "view") ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management") ||
                (p.ModuleCode == "health" && p.SubmoduleCode == "clinical")),
            ["accountant"] = ("Accountant", "Finance, fee collection, payroll and inventory", p =>
                p.ModuleCode is "dashboard" or "finance" or "inventory" or "communication" or "events" ||
                (p.ModuleCode == "staff" && p.SubmoduleCode is "payroll" or "directory" && (p.ScreenCode != "staff_list" || p.ActionCode == "view"))),
            ["hr"] = ("HR", "Staff management, leave, letters, training and payroll", p =>
                p.ModuleCode is "dashboard" or "staff" or "communication" or "events" ||
                (p.ModuleCode == "attendance" && p.SubmoduleCode == "staff")),
            ["librarian"] = ("Librarian", "Library catalog, circulation, timetable and self-service", p =>
                p.ModuleCode is "dashboard" or "library" or "communication" or "events" ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management")),
            ["transport_manager"] = ("Transport Manager", "Fleet, routes, drivers, maintenance and transport reports", p =>
                p.ModuleCode is "dashboard" or "transport" or "communication" or "events" ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management")),
            ["driver"] = ("Driver", "Assigned bus operations and driver self-service", p =>
                p.ModuleCode is "dashboard" or "communication" or "events" ||
                (p.ModuleCode == "transport" && p.ActionCode == "view") ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management")),
            ["hostel_warden"] = ("Hostel Warden", "Hostel blocks, allocations, roll call and outpasses", p =>
                p.ModuleCode is "dashboard" or "hostel" or "communication" or "events" ||
                (p.ModuleCode == "students" && p.ActionCode == "view") ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management")),
            ["receptionist"] = ("Receptionist", "Admissions, student inquiry and certificates", p =>
                p.ModuleCode is "dashboard" or "admissions" or "communication" or "events" ||
                (p.ModuleCode == "students" && p.SubmoduleCode is "directory" or "certificates")),
            ["doctor"] = ("Doctor", "Infirmary clinical care, health profiles and checkups", p =>
                p.ModuleCode is "dashboard" or "health" or "communication" or "events"),
            ["sports_hod"] = ("Sports HOD", "Full sports administration and reporting", p =>
                p.ModuleCode is "dashboard" or "sports" or "communication" or "events" or "reports" ||
                (p.ModuleCode == "students" && p.ActionCode == "view")),
            ["sports_coach"] = ("Sports Coach", "Coaching, team attendance, events and results", p =>
                p.ModuleCode is "dashboard" or "sports" or "communication" or "events"),
            ["canteen_staff"] = ("Canteen Staff", "Canteen POS, KDS, menu and stock requests", p =>
                p.ModuleCode is "dashboard" or "canteen" or "communication" or "events" ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management")),
            ["staff"] = ("Staff", "General non-teaching staff self-service", p =>
                p.ModuleCode is "dashboard" or "communication" or "events" ||
                (p.ModuleCode == "staff" && p.ScreenCode is "self_profile" or "my_payslips" or "leave_management")),
            ["student"] = ("Student", "Student self-service portal", p =>
                p.ModuleCode is "dashboard" or "communication" or "events" or "student" ||
                (p.ActionCode == "view" && p.ModuleCode is "academics" or "attendance" or "homework" or "library" or "transport" or "hostel") ||
                (p.ModuleCode == "students" && p.ScreenCode == "virtual_id") ||
                (p.ModuleCode == "examination" && p.ScreenCode == "report_cards" && p.ActionCode == "view") ||
                (p.ModuleCode == "finance" && p.SubmoduleCode == "fee_collection" && p.ActionCode == "view") ||
                (p.ModuleCode == "health" && p.SubmoduleCode == "portal")),
            ["parent"] = ("Parent", "Parent portal for linked children", p =>
                p.ModuleCode is "dashboard" or "communication" or "events" or "parent" ||
                (p.ActionCode == "view" && p.ModuleCode is "academics" or "attendance" or "homework" or "transport" or "hostel") ||
                (p.ModuleCode == "students" && p.ScreenCode == "virtual_id") ||
                (p.ModuleCode == "examination" && p.ScreenCode == "report_cards" && p.ActionCode == "view") ||
                (p.ModuleCode == "finance" && p.SubmoduleCode == "fee_collection" && p.ActionCode is "view" or "create" or "print") ||
                (p.ModuleCode == "health" && p.SubmoduleCode == "portal"))
        };

        foreach (var (code, def) in templateDefinitions)
        {
            var matched = allSchoolPerms.Where(def.Filter).ToList();
            await EnsureTemplateRoleAsync(
                db, tenantId, existingRoles,
                roleCode: code,
                roleName: def.Name,
                description: def.Desc,
                permissions: matched,
                syncPermissionsOnExisting: false,
                ct: ct);
        }
    }

    private static async Task EnsureTemplateRoleAsync(
        AppDbContext db,
        string tenantId,
        Dictionary<string, RbacRole> existingRoles,
        string roleCode,
        string roleName,
        string description,
        List<RbacPermission> permissions,
        bool syncPermissionsOnExisting,
        CancellationToken ct)
    {
        if (!existingRoles.TryGetValue(roleCode, out var role))
        {
            role = new RbacRole
            {
                TenantId = tenantId,
                RoleCode = roleCode,
                RoleName = roleName,
                Description = description,
                IsSystemTemplate = true,
                IsActive = true,
                IsDeleted = false,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            db.RbacRoles.Add(role);
            await db.SaveChangesAsync(ct);
            existingRoles[roleCode] = role;
            syncPermissionsOnExisting = true;
        }

        if (!syncPermissionsOnExisting) return;

        var existingPermIds = (await db.RbacRolePermissions
            .IgnoreQueryFilters()
            .Where(rp => rp.TenantId == tenantId && rp.RoleId == role.RoleId)
            .Select(rp => rp.PermissionId)
            .ToListAsync(ct)).ToHashSet();

        foreach (var perm in permissions)
        {
            if (!existingPermIds.Contains(perm.PermissionId))
            {
                db.RbacRolePermissions.Add(new RbacRolePermission
                {
                    TenantId = tenantId,
                    RoleId = role.RoleId,
                    PermissionId = perm.PermissionId,
                    GrantedAt = DateTime.UtcNow
                });
            }
        }

        await db.SaveChangesAsync(ct);
    }
}
