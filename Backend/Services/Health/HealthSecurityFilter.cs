using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SMS.Api.Data;
using SMS.Api.Helpers;
using SMS.Api.Models;

namespace SMS.Api.Services.Health
{
    /// <summary>
    /// Enforces strict JWT-only role resolution, mandatory JWT TenantId validation (never defaulting to 'tenant-default'),
    /// and authoritative database-backed branch authorization for all HealthController endpoints.
    /// </summary>
    public class HealthSecurityFilter : IAsyncActionFilter
    {
        public const string AuthorizedBranchItemKey = "Health:AuthorizedBranchId";
        public const string AllowedBranchesItemKey = "Health:AllowedBranchIds";
        public const string ValidatedTenantItemKey = "Health:ValidatedTenantId";

        private static readonly string[] AllBranchRoles =
        {
            RoleHelper.SuperAdmin,
            RoleHelper.CompanyAdmin
        };

        private readonly AppDbContext _db;
        private readonly IMultiTenantContextAccessor<AppTenantInfo> _tenantAccessor;
        private readonly TenantStoreDbContext? _tenantStore;
        private readonly IMemoryCache? _cache;

        public HealthSecurityFilter(
            AppDbContext db,
            IMultiTenantContextAccessor<AppTenantInfo> tenantAccessor,
            TenantStoreDbContext? tenantStore = null,
            IMemoryCache? cache = null)
        {
            _db = db;
            _tenantAccessor = tenantAccessor;
            _tenantStore = tenantStore;
            _cache = cache;
        }

        public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
        {
            var http = context.HttpContext;
            var user = http.User;

            if (user?.Identity?.IsAuthenticated != true)
            {
                context.Result = new UnauthorizedResult();
                return;
            }

            // 1. Strict JWT Tenant validation (missing or invalid tenant claim must be denied, never default to 'tenant-default')
            var jwtTenantId = user.FindFirst("TenantId")?.Value
                              ?? user.FindFirst("tenant")?.Value;

            if (string.IsNullOrWhiteSpace(jwtTenantId))
            {
                context.Result = new ForbidResult();
                return;
            }

            var resolvedTenant = _tenantAccessor?.MultiTenantContext?.TenantInfo;
            if (resolvedTenant == null ||
                string.IsNullOrWhiteSpace(resolvedTenant.Id) ||
                !string.Equals(resolvedTenant.Id, jwtTenantId, StringComparison.OrdinalIgnoreCase) ||
                !resolvedTenant.IsActive)
            {
                context.Result = new ForbidResult();
                return;
            }

            if (_tenantStore != null)
            {
                var tenantActiveInStore = await _tenantStore.AppTenants
                    .AsNoTracking()
                    .AnyAsync(t => t.Id == jwtTenantId && t.IsActive);
                if (!tenantActiveInStore)
                {
                    context.Result = new ForbidResult();
                    return;
                }
            }

            http.Items[ValidatedTenantItemKey] = jwtTenantId;

            // 2. Role exclusively from signed JWT claims (never X-User-Role header)
            var rawRole = user.FindFirst(ClaimTypes.Role)?.Value
                          ?? user.FindFirst("role")?.Value
                          ?? string.Empty;
            var normalizedRole = RoleHelper.NormalizeRoleName(rawRole);

            // 3. Authoritative Branch authorization
            int? requestedBranchId = null;
            var qBranch = http.Request.Query["branchId"].FirstOrDefault();
            if (int.TryParse(qBranch, out var qId) && qId > 0)
                requestedBranchId = qId;
            else if (int.TryParse(http.Request.Headers["X-Branch-Id"].FirstOrDefault(), out var hId) && hId > 0)
                requestedBranchId = hId;

            if (AllBranchRoles.Contains(normalizedRole, StringComparer.OrdinalIgnoreCase))
            {
                http.Items[AllowedBranchesItemKey] = new HashSet<int>();
                http.Items[AuthorizedBranchItemKey] = requestedBranchId;
                await next();
                return;
            }

            var allowedBranches = await GetAllowedBranchIdsAsync(http, user, jwtTenantId, normalizedRole);
            http.Items[AllowedBranchesItemKey] = allowedBranches;

            if (requestedBranchId.HasValue)
            {
                if (allowedBranches.Count == 0 || !allowedBranches.Contains(requestedBranchId.Value))
                {
                    context.Result = new ForbidResult();
                    return;
                }
                http.Items[AuthorizedBranchItemKey] = requestedBranchId.Value;
            }
            else if (allowedBranches.Count == 1)
            {
                http.Items[AuthorizedBranchItemKey] = allowedBranches.First();
            }
            else
            {
                http.Items[AuthorizedBranchItemKey] = (int?)null;
            }

            await next();
        }

        private async Task<HashSet<int>> GetAllowedBranchIdsAsync(
            HttpContext http,
            ClaimsPrincipal user,
            string tenantId,
            string normalizedRole)
        {
            var userIdRaw = user.FindFirst(ClaimTypes.NameIdentifier)?.Value
                            ?? user.FindFirst("UserId")?.Value
                            ?? user.FindFirst("id")?.Value;
            int.TryParse(userIdRaw, out var userId);
            var email = user.FindFirst(ClaimTypes.Email)?.Value;
            var phone = user.FindFirst(ClaimTypes.MobilePhone)?.Value;
            var staffIdClaim = user.GetStaffId();

            var cacheKey = $"health:branches:{tenantId}:{userId}:{staffIdClaim}:{normalizedRole}";
            if (_cache != null && _cache.TryGetValue(cacheKey, out HashSet<int>? cached) && cached != null)
                return cached;

            var allowed = new HashSet<int>();

            if (staffIdClaim.HasValue)
            {
                var staffBranchName = await _db.Staff.AsNoTracking()
                    .Where(s => s.StaffId == staffIdClaim.Value)
                    .Select(s => s.BranchName)
                    .FirstOrDefaultAsync();
                if (!string.IsNullOrWhiteSpace(staffBranchName))
                {
                    var matchedBranchIds = await _db.Branches.AsNoTracking()
                        .Where(b => b.BranchName.ToLower() == staffBranchName.Trim().ToLower())
                        .Select(b => b.BranchId)
                        .ToListAsync();
                    foreach (var bId in matchedBranchIds) allowed.Add(bId);
                }
            }

            if (userId > 0)
            {
                var userRow = await _db.Users.AsNoTracking()
                    .Where(u => u.UserId == userId)
                    .Select(u => new { u.SchoolId, u.Email })
                    .FirstOrDefaultAsync();

                if (userRow?.SchoolId.HasValue == true &&
                    (normalizedRole == RoleHelper.Admin || normalizedRole == RoleHelper.Principal))
                {
                    var tenantBranches = await _db.Branches.AsNoTracking()
                        .Select(b => b.BranchId)
                        .ToListAsync();
                    foreach (var bId in tenantBranches) allowed.Add(bId);
                }

                var parentBranches = await _db.ParentStudentMappings.AsNoTracking()
                    .Where(m => m.ParentUserId == userId && m.Status == "Active" && m.BranchId.HasValue)
                    .Select(m => m.BranchId!.Value)
                    .ToListAsync();
                foreach (var bId in parentBranches) allowed.Add(bId);
            }

            if (!string.IsNullOrWhiteSpace(email))
            {
                var staffBranchNames = await _db.Staff.AsNoTracking()
                    .Where(s => s.Email == email && !string.IsNullOrEmpty(s.BranchName))
                    .Select(s => s.BranchName!.Trim().ToLower())
                    .ToListAsync();
                if (staffBranchNames.Count > 0)
                {
                    var matched = await _db.Branches.AsNoTracking()
                        .Where(b => staffBranchNames.Contains(b.BranchName.ToLower()))
                        .Select(b => b.BranchId)
                        .ToListAsync();
                    foreach (var bId in matched) allowed.Add(bId);
                }

                var studentByEmail = await _db.Students.AsNoTracking()
                    .Where(s => !s.IsDeleted && s.Email == email)
                    .Select(s => s.BranchId)
                    .ToListAsync();
                foreach (var bId in studentByEmail) allowed.Add(bId);
            }

            if (!string.IsNullOrWhiteSpace(phone))
            {
                var studentByPhone = await _db.Students.AsNoTracking()
                    .Where(s => !s.IsDeleted && (s.MobileNumber == phone || s.FatherMobile == phone || s.MotherMobile == phone))
                    .Select(s => s.BranchId)
                    .ToListAsync();
                foreach (var bId in studentByPhone) allowed.Add(bId);
            }

            _cache?.Set(cacheKey, allowed, TimeSpan.FromMinutes(2));
            return allowed;
        }
    }
}
