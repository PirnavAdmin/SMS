using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SMS.Api.Models;
using SMS.Api.Services.Rbac;

namespace SMS.Api.Authorization;

/// <summary>
/// Marks an endpoint as requiring a specific 4-level permission code (Module.Submodule.Screen.Action).
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequirePermissionAttribute : AuthorizeAttribute
{
    public const string PolicyPrefix = "RBAC_PERM:";
    public string PermissionCode { get; }

    public RequirePermissionAttribute(string permissionCode)
    {
        PermissionCode = permissionCode;
        Policy = $"{PolicyPrefix}{permissionCode}";
    }
}

/// <summary>
/// Marks an endpoint as branch-independent (evaluates global BranchId == null role assignments and skips X-Branch-Id scope gate).
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class BranchIndependentAttribute : Attribute
{
}

public sealed class PermissionRequirement : IAuthorizationRequirement
{
    public string PermissionCode { get; }
    public PermissionRequirement(string permissionCode) => PermissionCode = permissionCode;
}

public sealed class RbacPolicyProvider : DefaultAuthorizationPolicyProvider
{
    public RbacPolicyProvider(IOptions<AuthorizationOptions> options) : base(options) { }

    public override Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (policyName.StartsWith(RequirePermissionAttribute.PolicyPrefix, StringComparison.OrdinalIgnoreCase))
        {
            var permissionCode = policyName[RequirePermissionAttribute.PolicyPrefix.Length..];
            var policy = new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new PermissionRequirement(permissionCode))
                .Build();
            return Task.FromResult<AuthorizationPolicy?>(policy);
        }

        return base.GetPolicyAsync(policyName);
    }
}

public sealed class PermissionAuthorizationHandler : AuthorizationHandler<PermissionRequirement>
{
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly IMultiTenantContextAccessor<AppTenantInfo> _tenantAccessor;
    private readonly IPermissionResolutionService _permissionService;
    private readonly IDataScopeService _dataScopeService;
    private readonly IConfiguration _config;
    private readonly ILogger<PermissionAuthorizationHandler> _logger;

    public PermissionAuthorizationHandler(
        IHttpContextAccessor httpContextAccessor,
        IMultiTenantContextAccessor<AppTenantInfo> tenantAccessor,
        IPermissionResolutionService permissionService,
        IDataScopeService dataScopeService,
        IConfiguration config,
        ILogger<PermissionAuthorizationHandler> logger)
    {
        _httpContextAccessor = httpContextAccessor;
        _tenantAccessor = tenantAccessor;
        _permissionService = permissionService;
        _dataScopeService = dataScopeService;
        _config = config;
        _logger = logger;
    }

    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        PermissionRequirement requirement)
    {
        var http = _httpContextAccessor.HttpContext;
        if (http == null || context.User.Identity?.IsAuthenticated != true)
        {
            return;
        }

        var mode = _config["Rbac:EnforcementMode"] ?? "Hybrid";
        var isSuperAdmin = context.User.IsInRole("SuperAdmin") || context.User.IsInRole("Super Admin");
        var isPlatformPerm = requirement.PermissionCode.StartsWith("superadmin.", StringComparison.OrdinalIgnoreCase);

        if (isPlatformPerm)
        {
            if (isSuperAdmin)
            {
                context.Succeed(requirement);
            }
            return;
        }

        var tenantId = _tenantAccessor.MultiTenantContext?.TenantInfo?.Id
                       ?? context.User.FindFirstValue("TenantId")
                       ?? "tenant-default";

        var principalId = await _permissionService.ResolvePrincipalIdAsync(context.User, tenantId, http.RequestAborted);
        if (string.IsNullOrEmpty(principalId))
        {
            if (string.Equals(mode, "Shadow", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogWarning("RBAC Shadow Deny (missing principal) for {Permission}", requirement.PermissionCode);
                context.Succeed(requirement);
            }
            return;
        }

        var endpoint = http.GetEndpoint();
        var isBranchIndependent = endpoint?.Metadata.GetMetadata<BranchIndependentAttribute>() != null;

        int? branchId = null;
        if (!isBranchIndependent)
        {
            var branchRaw = http.Request.Query["branchId"].FirstOrDefault()
                            ?? http.Request.Headers["X-Branch-Id"].FirstOrDefault();
            if (int.TryParse(branchRaw, out var parsedBranch) && parsedBranch > 0)
            {
                branchId = parsedBranch;
            }
        }

        var hasPerm = await _permissionService.HasPermissionAsync(
            tenantId,
            principalId,
            requirement.PermissionCode,
            branchId,
            isSuperAdmin,
            http.RequestAborted);

        if (!hasPerm)
        {
            if (string.Equals(mode, "Shadow", StringComparison.OrdinalIgnoreCase))
            {
                _logger.LogWarning("RBAC Shadow Deny for Principal {PrincipalId} on {Permission} (Branch={BranchId})",
                    principalId, requirement.PermissionCode, branchId);
                context.Succeed(requirement);
            }
            return;
        }

        // Branch-level data-scope check when branchId is explicitly requested
        if (branchId.HasValue && !isBranchIndependent && !isSuperAdmin)
        {
            var moduleCode = requirement.PermissionCode.Split('.').FirstOrDefault();
            var branchOk = await _dataScopeService.IsBranchAuthorizedAsync(
                tenantId, principalId, branchId.Value, moduleCode, http.RequestAborted);

            if (!branchOk)
            {
                if (string.Equals(mode, "Shadow", StringComparison.OrdinalIgnoreCase))
                {
                    _logger.LogWarning("RBAC Shadow Branch Scope Deny for Principal {PrincipalId} on Branch {BranchId}",
                        principalId, branchId.Value);
                    context.Succeed(requirement);
                }
                return;
            }
        }

        context.Succeed(requirement);
    }
}
