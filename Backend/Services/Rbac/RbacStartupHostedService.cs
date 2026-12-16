using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SMS.Api.Data;
using SMS.Api.Models;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Services.Rbac;

/// <summary>
/// Background startup initializer that ensures every active tenant database has the latest RBAC schema,
/// permission catalog, system role templates, and principal backfill without blocking app startup.
/// </summary>
public class RbacStartupHostedService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<RbacStartupHostedService> _logger;

    public RbacStartupHostedService(IServiceScopeFactory scopeFactory, ILogger<RbacStartupHostedService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);

        try
        {
            using var scope = _scopeFactory.CreateScope();
            var tenantStore = scope.ServiceProvider.GetRequiredService<TenantStoreDbContext>();
            var connResolver = scope.ServiceProvider.GetRequiredService<ITenantConnectionResolver>();
            var backfill = scope.ServiceProvider.GetRequiredService<IRbacTenantBackfillService>();

            var tenants = await tenantStore.AppTenants
                .AsNoTracking()
                .Where(t => t.IsActive && (t.ProvisioningStatus == "Completed" || t.Id == "tenant-default"))
                .ToListAsync(stoppingToken);

            foreach (var tenant in tenants)
            {
                if (stoppingToken.IsCancellationRequested) break;
                try
                {
                    var connStr = connResolver.ResolveRuntimeConnectionString(tenant);
                    var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
                    optionsBuilder.UseMySql(connStr, new MySqlServerVersion(new Version(8, 0, 30)));

                    var accessor = new StaticMultiTenantContextAccessor(tenant);
                    await using var tenantDb = new AppDbContext(accessor, optionsBuilder.Options);

                    var pending = (await tenantDb.Database.GetPendingMigrationsAsync(stoppingToken)).ToList();
                    if (pending.Count > 0 && !pending.Contains("20260804061018_AddTeacherUpdates", StringComparer.OrdinalIgnoreCase))
                    {
                        await tenantDb.Database.MigrateAsync(stoppingToken);
                    }

                    var syncState = await tenantDb.RbacCatalogSyncStates
                        .IgnoreQueryFilters()
                        .AsNoTracking()
                        .FirstOrDefaultAsync(s => s.TenantId == tenant.Id, stoppingToken);

                    if (syncState == null || syncState.CatalogVersion != PermissionCatalogDefinition.CurrentCatalogVersion)
                    {
                        await backfill.BackfillTenantAsync(tenantDb, tenant.Id!, stoppingToken);
                        _logger.LogInformation("RBAC catalog & backfill completed for tenant {TenantId}", tenant.Id);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "RBAC startup sync skipped/failed for tenant {TenantId}", tenant.Id);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "RBAC startup sync failed.");
        }
    }

    private sealed class StaticMultiTenantContextAccessor : Finbuckle.MultiTenant.Abstractions.IMultiTenantContextAccessor<AppTenantInfo>, Finbuckle.MultiTenant.Abstractions.IMultiTenantContextAccessor
    {
        private readonly Finbuckle.MultiTenant.Abstractions.IMultiTenantContext<AppTenantInfo> _context;
        public StaticMultiTenantContextAccessor(AppTenantInfo tenant)
        {
            _context = new MultiTenantContext<AppTenantInfo> { TenantInfo = tenant };
        }
        public Finbuckle.MultiTenant.Abstractions.IMultiTenantContext<AppTenantInfo> MultiTenantContext => _context;
        Finbuckle.MultiTenant.Abstractions.IMultiTenantContext Finbuckle.MultiTenant.Abstractions.IMultiTenantContextAccessor.MultiTenantContext => _context;
    }
}
