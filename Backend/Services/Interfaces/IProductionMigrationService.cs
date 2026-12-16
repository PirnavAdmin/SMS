using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace SMS.Api.Services.Interfaces
{
    public enum MigrationExecutionMode
    {
        Validate = 0,
        Plan = 1,
        Apply = 2
    }

    public sealed class PlannedSchemaOperation
    {
        public string TargetDatabase { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty; // Migration | CreateTable | AddColumn | AddIndex | AddForeignKey | RbacSync | DestructiveOrManual
        public string ObjectName { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string? Sql { get; set; }
        public bool IsDestructive { get; set; }
        public bool RequiresApproval { get; set; }
        public bool PrerequisitePassed { get; set; } = true;
        public string? PrerequisiteFailure { get; set; }
    }

    public sealed class SchemaComparisonReport
    {
        public string DatabaseName { get; set; } = string.Empty;
        public TenantSchemaReadinessResult Readiness { get; set; } = new();
        public List<string> AppliedMigrations { get; set; } = new();
        public List<string> PendingMigrations { get; set; } = new();
        public List<string> HistoryInconsistencies { get; set; } = new();
        public List<string> ExtraTablesInDatabase { get; set; } = new();
        public List<string> ExtraColumnsInDatabase { get; set; } = new();
        public List<string> DuplicateViolations { get; set; } = new();
        public List<string> OrphanViolations { get; set; } = new();
        public List<PlannedSchemaOperation> PlannedOperations { get; set; } = new();
        public bool HasApprovalRequiredOperations =>
            PlannedOperations.Exists(o => o.RequiresApproval || o.IsDestructive);
    }

    public sealed class DatabaseMigrationTargetResult
    {
        public string TargetType { get; set; } = "Tenant"; // Master | Tenant
        public string DatabaseName { get; set; } = string.Empty;
        public List<string> TenantIds { get; set; } = new();
        public bool Reachable { get; set; }
        public bool Succeeded { get; set; }
        public bool IsSchemaReady { get; set; }
        public int AppliedOperationsCount { get; set; }
        public int SkippedApprovalRequiredCount { get; set; }
        public string? ErrorMessage { get; set; }
        public SchemaComparisonReport? Comparison { get; set; }
    }

    public sealed class ProductionMigrationRunResult
    {
        public MigrationExecutionMode Mode { get; set; }
        public DateTime ExecutedAtUtc { get; set; } = DateTime.UtcNow;
        public bool OverallSuccess { get; set; }
        public string Summary { get; set; } = string.Empty;
        public DatabaseMigrationTargetResult MasterResult { get; set; } = new();
        public List<DatabaseMigrationTargetResult> TenantResults { get; set; } = new();
    }

    public interface IProductionMigrationService
    {
        Task<ProductionMigrationRunResult> ExecuteAsync(
            MigrationExecutionMode mode,
            string? targetDatabaseFilter = null,
            CancellationToken ct = default);
    }
}
