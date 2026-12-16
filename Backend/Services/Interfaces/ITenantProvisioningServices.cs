using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;

namespace SMS.Api.Services.Interfaces
{
    public sealed class TenantSchemaReadinessResult
    {
        public List<string> MissingTables { get; } = new();
        public List<string> MissingColumns { get; } = new();
        public List<string> IncompatibleColumns { get; } = new();
        public List<string> MissingIndexes { get; } = new();
        public List<string> MissingForeignKeys { get; } = new();
        public List<string> MissingConstraints { get; } = new();

        public int TotalIssuesCount =>
            MissingTables.Count +
            MissingColumns.Count +
            IncompatibleColumns.Count +
            MissingIndexes.Count +
            MissingForeignKeys.Count +
            MissingConstraints.Count;

        public bool IsReady => TotalIssuesCount == 0;

        public string BuildDiagnosticSummary(int maxItemsPerCategory = 5)
        {
            if (IsReady) return "Schema is ready.";
            var parts = new List<string>();
            if (MissingTables.Count > 0) parts.Add($"MissingTables({MissingTables.Count}): {string.Join(", ", MissingTables.Take(maxItemsPerCategory))}");
            if (MissingColumns.Count > 0) parts.Add($"MissingColumns({MissingColumns.Count}): {string.Join(", ", MissingColumns.Take(maxItemsPerCategory))}");
            if (IncompatibleColumns.Count > 0) parts.Add($"IncompatibleColumns({IncompatibleColumns.Count}): {string.Join(", ", IncompatibleColumns.Take(maxItemsPerCategory))}");
            if (MissingIndexes.Count > 0) parts.Add($"MissingIndexes({MissingIndexes.Count}): {string.Join(", ", MissingIndexes.Take(maxItemsPerCategory))}");
            if (MissingForeignKeys.Count > 0) parts.Add($"MissingForeignKeys({MissingForeignKeys.Count}): {string.Join(", ", MissingForeignKeys.Take(maxItemsPerCategory))}");
            if (MissingConstraints.Count > 0) parts.Add($"MissingConstraints({MissingConstraints.Count}): {string.Join(", ", MissingConstraints.Take(maxItemsPerCategory))}");
            return string.Join(" | ", parts);
        }
    }

    public interface ITenantSchemaReadinessValidator
    {
        Task<TenantSchemaReadinessResult> ValidateAsync(AppDbContext tenantDb, string databaseName, CancellationToken ct = default);
        Task<TenantSchemaReadinessResult> ValidateMasterAsync(TenantStoreDbContext masterDb, string databaseName, CancellationToken ct = default);
        Task<SchemaComparisonReport> CompareDetailedAsync(AppDbContext tenantDb, string databaseName, CancellationToken ct = default);
    }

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
