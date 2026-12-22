using System;
using System.Security.Claims;

namespace SMS.Api.Authorization;

/// <summary>
/// Validates JWT TenantId claims against the Finbuckle-resolved tenant context.
/// Prevents cross-tenant token replay and unintended SuperAdmin bypass on institution Settings/Theme endpoints.
/// </summary>
public static class TenantTokenValidator
{
    public static (bool IsValid, string? FailureReason) Validate(
        ClaimsPrincipal? user,
        string? resolvedTenantId,
        string? requestPath)
    {
        if (user == null || user.Identity?.IsAuthenticated != true)
        {
            return (false, "Unauthenticated principal.");
        }

        var isSuperAdmin = user.IsInRole("SuperAdmin") || user.IsInRole("Super Admin");
        var path = requestPath ?? string.Empty;
        var isPlatformPlaneRoute =
            path.StartsWith("/api/superadmin", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/rbac/my-permissions", StringComparison.OrdinalIgnoreCase) ||
            path.StartsWith("/api/rbac/catalog", StringComparison.OrdinalIgnoreCase);

        var isDefaultOrNoTenant =
            string.IsNullOrWhiteSpace(resolvedTenantId) ||
            string.Equals(resolvedTenantId, "tenant-default", StringComparison.OrdinalIgnoreCase);

        // SuperAdmin is permitted without a school TenantId ONLY on explicit platform-plane routes when not targeting a specific school tenant
        if (isSuperAdmin && isPlatformPlaneRoute && isDefaultOrNoTenant)
        {
            return (true, null);
        }

        // SuperAdmin accessing /api/superadmin platform management is allowed even if host/header carries a tenant slug,
        // because SuperAdminController enforces [Authorize(Roles = "SuperAdmin,Super Admin")] against the Master DB.
        if (isSuperAdmin && path.StartsWith("/api/superadmin", StringComparison.OrdinalIgnoreCase))
        {
            return (true, null);
        }

        var tokenTenantId = user.FindFirst("TenantId")?.Value ?? user.FindFirst("tenant")?.Value;

        if (string.IsNullOrWhiteSpace(tokenTenantId))
        {
            return (false, "Missing TenantId claim.");
        }

        if (!string.IsNullOrWhiteSpace(resolvedTenantId) &&
            !string.Equals(resolvedTenantId, tokenTenantId, StringComparison.OrdinalIgnoreCase))
        {
            return (false, "Cross-tenant token mismatch.");
        }

        return (true, null);
    }
}
