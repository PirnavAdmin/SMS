using System.Threading;
using System.Threading.Tasks;
using SMS.Api.Dtos;
using SMS.Api.Models;

namespace SMS.Api.Services.Interfaces
{
    public interface ITenantConnectionResolver
    {
        string NormalizeApplicationType(string? applicationType);
        string BuildSafeDatabaseName(string applicationType, string schoolCode, string? schoolName = null);
        string ResolveRuntimeConnectionString(AppTenantInfo? tenant);
        string BuildTenantDatabaseConnectionString(string databaseName, string? configRef = null);
        string BuildProvisioningAdminConnectionString(string? configRef = null);
    }

    public interface ITenantDatabaseProvisioner
    {
        Task ProvisionTenantAsync(string tenantId, int? triggeredByUserId = null, string? triggeredByName = null, CancellationToken ct = default);
        Task<TenantDatabaseHealthDto> CheckTenantHealthAsync(AppTenantInfo tenant, CancellationToken ct = default);
    }

    public interface ITenantProvisioningQueue
    {
        ValueTask EnqueueAsync(string tenantId, int? triggeredByUserId = null, string? triggeredByName = null, CancellationToken ct = default);
        IAsyncEnumerable<(string TenantId, int? TriggeredByUserId, string? TriggeredByName)> DequeueAllAsync(CancellationToken ct);
    }
}
