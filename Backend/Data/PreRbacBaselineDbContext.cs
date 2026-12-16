using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using SMS.Api.Models;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Data
{
    /// <summary>
    /// Pre-RBAC baseline DbContext that builds the exact current AppDbContext relational model
    /// excluding Dynamic RBAC tables and UX_branches_tenant_id, so brand-new empty tenant
    /// databases receive a verified MySQL 8.0-compatible pre-RBAC schema and then execute
    /// 20261210034521_AddDynamicRbacSchema (and all subsequent migrations) via EF Core MigrateAsync().
    /// </summary>
    internal sealed class PreRbacBaselineDbContext : AppDbContext
    {
        public PreRbacBaselineDbContext(AppTenantInfo tenantInfo, DbContextOptions<PreRbacBaselineDbContext> options)
            : base(tenantInfo, options)
        {
        }

        protected override bool IncludeRbacInModel => false;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.Entity<Branch>(entity =>
            {
                entity.Property(b => b.TenantId)
                    .HasMaxLength(64)
                    .HasDefaultValue(string.Empty)
                    .IsRequired();
            });

            modelBuilder.Ignore<RbacPrincipal>();
            modelBuilder.Ignore<RbacPrincipalAccount>();
            modelBuilder.Ignore<RbacPrincipalLink>();
            modelBuilder.Ignore<RbacPrincipalMergeCandidate>();
            modelBuilder.Ignore<RbacPermission>();
            modelBuilder.Ignore<RbacCatalogSyncState>();
            modelBuilder.Ignore<RbacRole>();
            modelBuilder.Ignore<RbacRolePermission>();
            modelBuilder.Ignore<RbacUserRole>();
            modelBuilder.Ignore<RbacUserPermissionOverride>();
            modelBuilder.Ignore<RbacUserDataScope>();
            modelBuilder.Ignore<RbacAuditLog>();
        }

        public static IReadOnlyList<string> GenerateBaselineCommands(AppTenantInfo tenant, string connectionString)
        {
            var optionsBuilder = new DbContextOptionsBuilder<PreRbacBaselineDbContext>();
            optionsBuilder.UseMySql(
                connectionString,
                new MySqlServerVersion(new Version(8, 0, 30)));

            using var ctx = new PreRbacBaselineDbContext(tenant, optionsBuilder.Options);
            var differ = ctx.GetService<IMigrationsModelDiffer>();
            var sqlGenerator = ctx.GetService<IMigrationsSqlGenerator>();
            var designTimeModel = ctx.GetService<IDesignTimeModel>().Model;

            var operations = differ.GetDifferences(null, designTimeModel.GetRelationalModel());
            var commands = sqlGenerator.Generate(operations, designTimeModel);

            return commands
                .Select(c => c.CommandText)
                .Where(sql => !string.IsNullOrWhiteSpace(sql))
                .ToList();
        }
    }
}
