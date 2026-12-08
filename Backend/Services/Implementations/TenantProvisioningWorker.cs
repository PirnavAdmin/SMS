using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SMS.Api.Data;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Services.Implementations
{
    public class TenantProvisioningQueue : ITenantProvisioningQueue
    {
        private readonly Channel<(string TenantId, int? TriggeredByUserId, string? TriggeredByName)> _channel =
            Channel.CreateUnbounded<(string, int?, string?)>();

        public ValueTask EnqueueAsync(
            string tenantId,
            int? triggeredByUserId = null,
            string? triggeredByName = null,
            CancellationToken ct = default)
        {
            return _channel.Writer.WriteAsync((tenantId, triggeredByUserId, triggeredByName), ct);
        }

        public IAsyncEnumerable<(string TenantId, int? TriggeredByUserId, string? TriggeredByName)> DequeueAllAsync(CancellationToken ct)
        {
            return _channel.Reader.ReadAllAsync(ct);
        }
    }

    public class TenantProvisioningWorker : BackgroundService
    {
        private readonly ITenantProvisioningQueue _queue;
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<TenantProvisioningWorker> _logger;

        public TenantProvisioningWorker(
            ITenantProvisioningQueue queue,
            IServiceScopeFactory scopeFactory,
            ILogger<TenantProvisioningWorker> logger)
        {
            _queue = queue;
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            // Small delay on startup so Program.cs schema bootstrap finishes first
            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);

            // Recover any provisioning jobs interrupted by a backend restart
            await RecoverIncompleteProvisioningAsync(stoppingToken);

            await foreach (var item in _queue.DequeueAllAsync(stoppingToken))
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var provisioner = scope.ServiceProvider.GetRequiredService<ITenantDatabaseProvisioner>();
                    await provisioner.ProvisionTenantAsync(item.TenantId, item.TriggeredByUserId, item.TriggeredByName, stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "[TenantProvisioningWorker] Unhandled exception provisioning tenant {TenantId}.", item.TenantId);
                }
            }
        }

        private async Task RecoverIncompleteProvisioningAsync(CancellationToken ct)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var tenantStore = scope.ServiceProvider.GetRequiredService<TenantStoreDbContext>();

                var incompleteStatuses = new[] { "Pending", "Provisioning", "DatabaseCreated", "Migrating" };
                var pendingTenants = await tenantStore.AppTenants
                    .AsNoTracking()
                    .Where(t => t.Id != null && incompleteStatuses.Contains(t.ProvisioningStatus))
                    .Select(t => t.Id!)
                    .ToListAsync(ct);

                if (pendingTenants.Count > 0)
                {
                    _logger.LogInformation("[TenantProvisioningWorker] Recovering {Count} incomplete tenant provisioning job(s) after restart.", pendingTenants.Count);
                    foreach (var tenantId in pendingTenants)
                    {
                        await _queue.EnqueueAsync(tenantId, null, "SystemStartupRecovery", ct);
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "[TenantProvisioningWorker] Startup recovery scan skipped or failed.");
            }
        }
    }
}
