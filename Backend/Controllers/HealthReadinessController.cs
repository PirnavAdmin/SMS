using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers
{
    [ApiController]
    [Route("api/health")]
    [AllowAnonymous]
    public sealed class HealthReadinessController : ControllerBase
    {
        private readonly IProductionMigrationService _migrationService;

        public HealthReadinessController(IProductionMigrationService migrationService)
        {
            _migrationService = migrationService;
        }

        [HttpGet("readiness")]
        public async Task<IActionResult> GetReadiness(CancellationToken ct)
        {
            var report = await _migrationService.ExecuteAsync(MigrationExecutionMode.Validate, null, ct);

            var payload = new
            {
                status = report.OverallSuccess && report.MasterResult.IsSchemaReady && report.TenantResults.All(t => t.IsSchemaReady)
                    ? "Ready"
                    : "Degraded",
                checkedAtUtc = report.ExecutedAtUtc,
                master = new
                {
                    reachable = report.MasterResult.Reachable,
                    schemaReady = report.MasterResult.IsSchemaReady,
                    issue = report.MasterResult.ErrorMessage
                },
                tenants = report.TenantResults.Select(t => new
                {
                    tenantIds = t.TenantIds,
                    reachable = t.Reachable,
                    schemaReady = t.IsSchemaReady,
                    pendingMigrations = t.Comparison?.PendingMigrations.Count ?? 0,
                    missingTables = t.Comparison?.Readiness.MissingTables.Count ?? 0,
                    missingColumns = t.Comparison?.Readiness.MissingColumns.Count ?? 0,
                    incompatibleColumns = t.Comparison?.Readiness.IncompatibleColumns.Count ?? 0,
                    missingIndexes = t.Comparison?.Readiness.MissingIndexes.Count ?? 0,
                    missingForeignKeys = t.Comparison?.Readiness.MissingForeignKeys.Count ?? 0,
                    issue = t.ErrorMessage
                })
            };

            if (!report.MasterResult.Reachable || !report.MasterResult.IsSchemaReady ||
                report.TenantResults.Any(t => !t.Reachable || !t.IsSchemaReady))
            {
                return StatusCode(StatusCodes.Status503ServiceUnavailable, payload);
            }

            return Ok(payload);
        }
    }
}
