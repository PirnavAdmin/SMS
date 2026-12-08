using Finbuckle.MultiTenant.EntityFrameworkCore.Stores.EFCoreStore;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Models;

namespace SMS.Api.Data
{
    public class TenantStoreDbContext : EFCoreStoreDbContext<AppTenantInfo>
    {
        public TenantStoreDbContext(DbContextOptions<TenantStoreDbContext> options)
            : base(options)
        {
        }

        public DbSet<AppTenantInfo> AppTenants { get; set; } = null!;
        public DbSet<TenantProvisioningLog> TenantProvisioningLogs { get; set; } = null!;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.Entity<AppTenantInfo>(entity =>
            {
                entity.ToTable("app_tenants");
                entity.HasKey(t => t.Id);
                entity.HasIndex(t => t.Identifier).IsUnique();
                entity.Property(t => t.Identifier).IsRequired().HasMaxLength(64);
                entity.Property(t => t.CompanyName).IsRequired().HasMaxLength(200);
                entity.Property(t => t.PrimaryColor).HasMaxLength(30).HasDefaultValue("#0284c7");
                entity.Property(t => t.LogoUrl).HasMaxLength(500).HasDefaultValue("");
                entity.Property(t => t.IsActive).HasDefaultValue(true);
                entity.Property(t => t.ApplicationType).HasMaxLength(30).HasDefaultValue("SMS");
                entity.Property(t => t.DatabaseName).HasMaxLength(64);
                entity.Property(t => t.ConnectionConfigRef).HasMaxLength(64).HasDefaultValue("DefaultTenantServer");
                entity.Property(t => t.ProvisioningStatus).HasMaxLength(30).HasDefaultValue("Completed");
                entity.Property(t => t.SchemaVersion).HasMaxLength(120);
                entity.Property(t => t.FailureStage).HasMaxLength(64);
                entity.Property(t => t.FailureMessage).HasMaxLength(500);
                entity.Property(t => t.RetryCount).HasDefaultValue(0);
            });

            modelBuilder.Entity<TenantProvisioningLog>(entity =>
            {
                entity.ToTable("tenant_provisioning_logs");
                entity.HasKey(l => l.Id);
                entity.HasIndex(l => new { l.TenantId, l.CreatedAt });
                entity.HasIndex(l => new { l.SchoolId, l.CreatedAt });
            });
        }
    }
}
