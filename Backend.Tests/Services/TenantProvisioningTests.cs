using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SMS.Api.Middleware;
using SMS.Api.Models;
using SMS.Api.Services.Implementations;
using Xunit;

namespace Backend.Tests.Services
{
    public class TenantProvisioningTests
    {
        private static IConfiguration BuildTestConfig()
        {
            return new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = "Server=localhost;Database=sms_master;User Id=root;Password=secret;",
                    ["ConnectionStrings:DefaultTenantServer"] = "Server=localhost;Database=sms_master;User Id=tenant_user;Password=tenant_secret;",
                    ["ConnectionStrings:ProvisioningConnection"] = "Server=localhost;User Id=prov_admin;Password=prov_secret;"
                })
                .Build();
        }

        [Theory]
        [InlineData("SMS", "abc-school", "sms_abc_school")]
        [InlineData("BTech", "pqr-college", "btech_pqr_college")]
        [InlineData("Intermediate", "lmn-junior", "inter_lmn_junior")]
        [InlineData("SMS", "abc`; DROP TABLE Users;--", "sms_abc_drop_table_users")]
        public void BuildSafeDatabaseName_NormalizesAndSanitizesIdentifiers(string appType, string code, string expected)
        {
            var resolver = new TenantConnectionResolver(BuildTestConfig());
            var result = resolver.BuildSafeDatabaseName(appType, code);
            Assert.Equal(expected, result);
        }

        [Fact]
        public void ResolveRuntimeConnectionString_UsesIsolatedDbOnlyWhenCompletedAndActive()
        {
            var resolver = new TenantConnectionResolver(BuildTestConfig());

            var activeTenant = new AppTenantInfo
            {
                Id = "t1",
                Identifier = "abc-school",
                DatabaseName = "sms_abc_school",
                ConnectionConfigRef = "DefaultTenantServer",
                ProvisioningStatus = "Completed",
                IsActive = true
            };
            Assert.Contains("Database=sms_abc_school", resolver.ResolveRuntimeConnectionString(activeTenant), StringComparison.OrdinalIgnoreCase);

            var failedTenant = new AppTenantInfo
            {
                Id = "t2",
                Identifier = "bad-school",
                DatabaseName = "sms_bad_school",
                ProvisioningStatus = "Failed",
                IsActive = false
            };
            Assert.Contains("Database=sms_master", resolver.ResolveRuntimeConnectionString(failedTenant), StringComparison.OrdinalIgnoreCase);
        }

        [Fact]
        public async Task TenantActiveValidationMiddleware_BlocksUnprovisionedTenantApis()
        {
            var middleware = new TenantActiveValidationMiddleware(_ => Task.CompletedTask);
            var services = new ServiceCollection();
            services.AddSingleton<IMultiTenantContextAccessor<AppTenantInfo>>(new FakeTenantAccessor(new AppTenantInfo
            {
                Id = "t-pending",
                Identifier = "pending-school",
                CompanyName = "Pending School",
                ProvisioningStatus = "Migrating",
                IsActive = false
            }));

            var ctx = new DefaultHttpContext { RequestServices = services.BuildServiceProvider() };
            ctx.Request.Path = "/api/students";
            ctx.Response.Body = new MemoryStream();

            await middleware.InvokeAsync(ctx);
            Assert.Equal(StatusCodes.Status403Forbidden, ctx.Response.StatusCode);

            // SuperAdmin routes remain accessible
            var saCtx = new DefaultHttpContext { RequestServices = services.BuildServiceProvider() };
            saCtx.Request.Path = "/api/superadmin/schools";
            await middleware.InvokeAsync(saCtx);
            Assert.Equal(StatusCodes.Status200OK, saCtx.Response.StatusCode);
        }

        private sealed class FakeTenantAccessor : IMultiTenantContextAccessor<AppTenantInfo>
        {
            public FakeTenantAccessor(AppTenantInfo tenant)
            {
                MultiTenantContext = new MultiTenantContext<AppTenantInfo>
                {
                    TenantInfo = tenant
                };
            }

            public IMultiTenantContext<AppTenantInfo> MultiTenantContext { get; }
            IMultiTenantContext Finbuckle.MultiTenant.Abstractions.IMultiTenantContextAccessor.MultiTenantContext => MultiTenantContext;
        }
    }
}
