using System.Collections.Generic;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using SMS.Api.Data;
using SMS.Api.Dtos.Rbac;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Services.Rbac;

public interface IRbacCatalogSyncService
{
    Task SyncCatalogAndSeedTemplatesAsync(AppDbContext db, string tenantId, CancellationToken ct = default);
}

public interface IPermissionResolutionService
{
    Task<string?> ResolvePrincipalIdAsync(ClaimsPrincipal user, string tenantId, CancellationToken ct = default);
    Task<bool> HasPermissionAsync(string tenantId, string principalId, string permissionCode, int? branchId, bool isPlatformSuperAdmin, CancellationToken ct = default);
    Task<HashSet<string>> GetEffectivePermissionsAsync(string tenantId, string principalId, int? branchId, CancellationToken ct = default);
    Task<MyPermissionsResponseDto> GetMyPermissionsAsync(ClaimsPrincipal user, string tenantId, CancellationToken ct = default);
    Task<EffectiveAccessReportDto> GetEffectiveAccessReportAsync(string tenantId, string principalId, int? branchId, CancellationToken ct = default);
    Task<AccessSimulatorResponseDto> SimulateAccessAsync(string tenantId, AccessSimulatorRequest request, CancellationToken ct = default);
}

public interface IDataScopeService
{
    Task<EffectiveDataScopeDto> GetEffectiveDataScopeAsync(string tenantId, string principalId, string? moduleCode = null, CancellationToken ct = default);
    Task<bool> IsBranchAuthorizedAsync(string tenantId, string principalId, int branchId, string? moduleCode = null, CancellationToken ct = default);
}

public interface IRbacService
{
    Task<RbacPrincipal> EnsurePrincipalForAccountAsync(AppDbContext db, string tenantId, string accountSource, int sourceAccountId, string displayName, string primaryUserType, CancellationToken ct = default);
    Task EnsureDomainLinkAsync(AppDbContext db, string tenantId, string principalId, string domainType, long domainEntityId, bool isPrimary = true, CancellationToken ct = default);
    Task<List<PermissionCatalogNodeDto>> GetCatalogAsync(bool includePlatformOnly = false, CancellationToken ct = default);
    Task<List<RbacRoleDto>> GetRolesAsync(string tenantId, CancellationToken ct = default);
    Task<RbacRoleDto> CreateRoleAsync(string tenantId, string actorPrincipalId, CreateOrUpdateRoleRequest request, string? ipAddress, CancellationToken ct = default);
    Task<RbacRoleDto> UpdateRoleAsync(string tenantId, int roleId, string actorPrincipalId, CreateOrUpdateRoleRequest request, string? ipAddress, CancellationToken ct = default);
    Task<RbacRoleDto> CloneRoleAsync(string tenantId, int sourceRoleId, string actorPrincipalId, CloneRoleRequest request, string? ipAddress, CancellationToken ct = default);
    Task<RbacRoleDto> SetRoleStatusAsync(string tenantId, int roleId, string actorPrincipalId, bool isActive, string? ipAddress, CancellationToken ct = default);
    Task DeleteRoleAsync(string tenantId, int roleId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default);
    Task<List<RoleAssignedUserDto>> GetRoleAssignedUsersAsync(string tenantId, int roleId, CancellationToken ct = default);
    Task<List<RbacAuditLogDto>> GetRoleAuditLogsAsync(string tenantId, int roleId, int limit = 100, CancellationToken ct = default);
    Task<RoleComparisonDto> CompareRolesAsync(string tenantId, int roleAId, int roleBId, CancellationToken ct = default);
    Task<RoleSummaryAnalysisDto> GetRoleSummaryAsync(string tenantId, int roleId, CancellationToken ct = default);
    Task<List<PrincipalSummaryDto>> GetPrincipalsAsync(string tenantId, string? search = null, CancellationToken ct = default);
    Task AssignRoleToPrincipalAsync(string tenantId, string targetPrincipalId, string actorPrincipalId, AssignUserRoleRequest request, string? ipAddress, CancellationToken ct = default);
    Task<BulkRoleOperationResultDto> BulkAssignRoleAsync(string tenantId, string actorPrincipalId, BulkRoleAssignmentRequest request, string? ipAddress, CancellationToken ct = default);
    Task RevokeRoleFromPrincipalAsync(string tenantId, long userRoleId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default);
    Task<BulkRoleOperationResultDto> BulkRevokeRoleAsync(string tenantId, string actorPrincipalId, BulkRoleRevocationRequest request, string? ipAddress, CancellationToken ct = default);
    Task UpsertOverrideAsync(string tenantId, string targetPrincipalId, string actorPrincipalId, UpsertPermissionOverrideRequest request, string? ipAddress, CancellationToken ct = default);
    Task RemoveOverrideAsync(string tenantId, long overrideId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default);
    Task AddDataScopeAsync(string tenantId, string targetPrincipalId, string actorPrincipalId, UpsertDataScopeRequest request, string? ipAddress, CancellationToken ct = default);
    Task RemoveDataScopeAsync(string tenantId, long scopeId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default);
    Task<List<MergeCandidateDto>> GetMergeCandidatesAsync(string tenantId, CancellationToken ct = default);
    Task ExecuteMergeAsync(string tenantId, long candidateId, string actorPrincipalId, ExecuteMergeRequest request, string? ipAddress, CancellationToken ct = default);
    Task DismissMergeCandidateAsync(string tenantId, long candidateId, string actorPrincipalId, string? ipAddress, CancellationToken ct = default);
    Task<List<RbacAuditLogDto>> GetAuditLogsAsync(string tenantId, int limit = 100, CancellationToken ct = default);
    Task ValidateDelegationAsync(string tenantId, string actorPrincipalId, IEnumerable<string>? permissionCodes, int? branchId, string? targetPrincipalId = null, string? selfActionName = null, CancellationToken ct = default);
}
