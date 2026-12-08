using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text;
using System.Threading.Tasks;
using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.Abstractions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using SMS.Api.Controllers.Health;
using SMS.Api.Data;
using SMS.Api.Dtos.Health;
using SMS.Api.Models;
using SMS.Api.Models.Health;
using SMS.Api.Services.Health;
using Xunit;

namespace Backend.Tests.Controllers
{
    public class HealthSecurityTests : IDisposable
    {
        private readonly string _tempRoot;

        public HealthSecurityTests()
        {
            _tempRoot = Path.Combine(Path.GetTempPath(), "sms_health_tests_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(_tempRoot);
        }

        public void Dispose()
        {
            if (Directory.Exists(_tempRoot))
            {
                try { Directory.Delete(_tempRoot, recursive: true); } catch { }
            }
        }

        private static AppDbContext CreateInMemoryDb(string dbName, AppTenantInfo tenant)
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(dbName)
                .Options;
            return new AppDbContext(tenant, options);
        }

        private static ClaimsPrincipal BuildPrincipal(string role, string? tenantId, int userId = 10, int? staffId = null)
        {
            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, userId.ToString()),
                new(ClaimTypes.Name, "Test User"),
                new(ClaimTypes.Role, role)
            };
            if (!string.IsNullOrEmpty(tenantId))
                claims.Add(new Claim("TenantId", tenantId));
            if (staffId.HasValue)
                claims.Add(new Claim("StaffId", staffId.Value.ToString()));

            return new ClaimsPrincipal(new ClaimsIdentity(claims, "TestJwt"));
        }

        [Fact]
        public async Task CreatePrescription_WhenParentSendsDoctorHeader_IsDeniedWith403()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(CreatePrescription_WhenParentSendsDoctorHeader_IsDeniedWith403), tenant);
            var env = new FakeWebHostEnvironment(_tempRoot);

            var controller = new HealthController(db, env);
            var http = new DefaultHttpContext { User = BuildPrincipal("Parent", "tenant-a") };
            http.Request.Headers["X-User-Role"] = "Doctor";
            controller.ControllerContext = new ControllerContext { HttpContext = http };

            var result = await controller.CreatePrescription(new PrescriptionCreateDto
            {
                PersonType = "Student",
                StudentId = 1,
                DoctorName = "Spoofed",
                Items = new List<PrescriptionItemDto> { new() { MedicineName = "Paracetamol" } }
            });

            var obj = Assert.IsType<ObjectResult>(result);
            Assert.Equal(StatusCodes.Status403Forbidden, obj.StatusCode);
        }

        [Fact]
        public async Task HealthSecurityFilter_DeniesMissingOrInvalidTenant_NeverDefaultsToTenantDefault()
        {
            var defaultTenant = new AppTenantInfo { Id = "tenant-default", Identifier = "default", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(HealthSecurityFilter_DeniesMissingOrInvalidTenant_NeverDefaultsToTenantDefault), defaultTenant);
            var filter = new HealthSecurityFilter(db, new FakeTenantAccessor(defaultTenant));

            // 1. Missing TenantId claim in JWT -> 403
            var httpMissing = new DefaultHttpContext { User = BuildPrincipal("Admin", null) };
            var ctxMissing = new ActionExecutingContext(
                new ActionContext(httpMissing, new RouteData(), new ActionDescriptor()),
                new List<IFilterMetadata>(),
                new Dictionary<string, object?>(),
                new object());

            await filter.OnActionExecutionAsync(ctxMissing, () => Task.FromResult<ActionExecutedContext>(null!));
            Assert.IsType<ForbidResult>(ctxMissing.Result);

            // 2. Mismatched TenantId claim in JWT -> 403
            var httpMismatch = new DefaultHttpContext { User = BuildPrincipal("Admin", "tenant-other") };
            var ctxMismatch = new ActionExecutingContext(
                new ActionContext(httpMismatch, new RouteData(), new ActionDescriptor()),
                new List<IFilterMetadata>(),
                new Dictionary<string, object?>(),
                new object());

            await filter.OnActionExecutionAsync(ctxMismatch, () => Task.FromResult<ActionExecutedContext>(null!));
            Assert.IsType<ForbidResult>(ctxMismatch.Result);
        }

        [Fact]
        public async Task HealthSecurityFilter_DeniesCrossBranchAccess_WhileAllowingSuperAdminAllBranches()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            var dbName = nameof(HealthSecurityFilter_DeniesCrossBranchAccess_WhileAllowingSuperAdminAllBranches);
            await using var db = CreateInMemoryDb(dbName, tenant);

            db.Branches.AddRange(
                new Branch { BranchId = 1, BranchName = "Main Branch", BranchCode = "MAIN" },
                new Branch { BranchId = 2, BranchName = "East Branch", BranchCode = "EAST" }
            );
            db.Staff.Add(new Staff
            {
                StaffId = 55,
                EmployeeId = "N-055",
                FirstName = "Nurse",
                LastName = "One",
                BranchName = "Main Branch",
                IsActive = true,
                SystemRole = "Nurse"
            });
            await db.SaveChangesAsync();

            var filter = new HealthSecurityFilter(db, new FakeTenantAccessor(tenant));

            // Nurse assigned to Branch 1 requests Branch 2 -> 403
            var httpCross = new DefaultHttpContext { User = BuildPrincipal("Nurse", "tenant-a", userId: 55, staffId: 55) };
            httpCross.Request.QueryString = new QueryString("?branchId=2");
            var ctxCross = new ActionExecutingContext(
                new ActionContext(httpCross, new RouteData(), new ActionDescriptor()),
                new List<IFilterMetadata>(),
                new Dictionary<string, object?>(),
                new object());

            await filter.OnActionExecutionAsync(ctxCross, () => Task.FromResult<ActionExecutedContext>(null!));
            Assert.IsType<ForbidResult>(ctxCross.Result);

            // SuperAdmin requests Branch 2 -> Allowed
            var httpSa = new DefaultHttpContext { User = BuildPrincipal("SuperAdmin", "tenant-a", userId: 1) };
            httpSa.Request.QueryString = new QueryString("?branchId=2");
            var ctxSa = new ActionExecutingContext(
                new ActionContext(httpSa, new RouteData(), new ActionDescriptor()),
                new List<IFilterMetadata>(),
                new Dictionary<string, object?>(),
                new object());
            var nextCalled = false;
            await filter.OnActionExecutionAsync(ctxSa, () =>
            {
                nextCalled = true;
                return Task.FromResult(new ActionExecutedContext(ctxSa, new List<IFilterMetadata>(), new object()));
            });
            Assert.True(nextCalled);
            Assert.Equal(2, httpSa.Items[HealthSecurityFilter.AuthorizedBranchItemKey]);
        }

        [Fact]
        public async Task AppDbContext_IsolatesHealthDataAcrossTwoTenants()
        {
            var dbName = nameof(AppDbContext_IsolatesHealthDataAcrossTwoTenants);
            var tenantA = new AppTenantInfo { Id = "tenant-a", Identifier = "a", IsActive = true };
            var tenantB = new AppTenantInfo { Id = "tenant-b", Identifier = "b", IsActive = true };

            await using (var dbA = CreateInMemoryDb(dbName, tenantA))
            {
                dbA.StudentHealthProfiles.Add(new StudentHealthProfile { StudentId = 101, BloodGroup = "A+" });
                await dbA.SaveChangesAsync();
            }

            await using (var dbB = CreateInMemoryDb(dbName, tenantB))
            {
                dbB.StudentHealthProfiles.Add(new StudentHealthProfile { StudentId = 202, BloodGroup = "O-" });
                await dbB.SaveChangesAsync();

                var visibleToB = await dbB.StudentHealthProfiles.ToListAsync();
                Assert.Single(visibleToB);
                Assert.Equal(202, visibleToB[0].StudentId);
            }
        }

        [Fact]
        public async Task DownloadMedicalDocument_ReturnsExactBytesPerDocument_And404WhenMissing()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(DownloadMedicalDocument_ReturnsExactBytesPerDocument_And404WhenMissing), tenant);
            var env = new FakeWebHostEnvironment(_tempRoot);
            var storage = new LocalMedicalFileStorage(env);

            var bytesA = Encoding.ASCII.GetBytes("%PDF-1.4\nStudent-A-Secret");
            var bytesB = Encoding.ASCII.GetBytes("%PDF-1.4\nStudent-B-Secret");

            var storedA = await storage.SaveAsync(new MemoryStream(bytesA), ".pdf", "application/pdf");
            var storedB = await storage.SaveAsync(new MemoryStream(bytesB), ".pdf", "application/pdf");

            db.MedicalDocuments.AddRange(
                new MedicalDocument
                {
                    Id = 1,
                    PersonType = "Student",
                    StudentId = 10,
                    Title = "Doc A",
                    FileName = "a.pdf",
                    StoredFileName = storedA,
                    FileUrl = "/api/health/documents/1/download",
                    ContentType = "application/pdf"
                },
                new MedicalDocument
                {
                    Id = 2,
                    PersonType = "Student",
                    StudentId = 20,
                    Title = "Doc B",
                    FileName = "b.pdf",
                    StoredFileName = storedB,
                    FileUrl = "/api/health/documents/2/download",
                    ContentType = "application/pdf"
                },
                new MedicalDocument
                {
                    Id = 3,
                    PersonType = "Student",
                    StudentId = 30,
                    Title = "Missing Doc",
                    FileName = "missing.pdf",
                    StoredFileName = null,
                    FileUrl = "/api/health/documents/3/download",
                    ContentType = "application/pdf"
                });
            await db.SaveChangesAsync();

            var controller = new HealthController(db, env, storage);
            controller.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = BuildPrincipal("Doctor", "tenant-a") }
            };

            // 1. Doc 1 and Doc 2 with same .pdf extension return their own exact bytes
            var resA = Assert.IsType<FileStreamResult>(await controller.DownloadMedicalDocument(1));
            using var msA = new MemoryStream();
            await resA.FileStream.CopyToAsync(msA);
            await resA.FileStream.DisposeAsync();
            Assert.Equal(bytesA, msA.ToArray());

            var resB = Assert.IsType<FileStreamResult>(await controller.DownloadMedicalDocument(2));
            using var msB = new MemoryStream();
            await resB.FileStream.CopyToAsync(msB);
            await resB.FileStream.DisposeAsync();
            Assert.Equal(bytesB, msB.ToArray());

            // 2. Doc 3 has no exact stored file match -> 404 (never falls back to first .pdf on disk)
            var resMissing = await controller.DownloadMedicalDocument(3);
            Assert.IsType<NotFoundObjectResult>(resMissing);
        }

        [Fact]
        public void MedicalFileValidator_RejectsSpoofedSignature()
        {
            var fakePdf = Encoding.ASCII.GetBytes("NOT_A_REAL_PDF_FILE");
            var (valid, _, err) = MedicalFileValidator.ValidateSignature(fakePdf, fakePdf.Length, ".pdf", fakePdf.Length, 10 * 1024 * 1024);
            Assert.False(valid);
            Assert.Contains("signature", err, StringComparison.OrdinalIgnoreCase);

            var realPdf = Encoding.ASCII.GetBytes("%PDF-1.7\n...");
            var (ok, mime, _) = MedicalFileValidator.ValidateSignature(realPdf, realPdf.Length, ".pdf", realPdf.Length, 10 * 1024 * 1024);
            Assert.True(ok);
            Assert.Equal("application/pdf", mime);
        }

        private sealed class FakeTenantAccessor : IMultiTenantContextAccessor<AppTenantInfo>
        {
            public FakeTenantAccessor(AppTenantInfo tenant)
            {
                MultiTenantContext = new MultiTenantContext<AppTenantInfo> { TenantInfo = tenant };
            }

            public IMultiTenantContext<AppTenantInfo> MultiTenantContext { get; }
            IMultiTenantContext Finbuckle.MultiTenant.Abstractions.IMultiTenantContextAccessor.MultiTenantContext => MultiTenantContext;
        }

        private sealed class FakeWebHostEnvironment : IWebHostEnvironment
        {
            public FakeWebHostEnvironment(string rootPath) => ContentRootPath = rootPath;
            public string ApplicationName { get; set; } = "SMS.Api";
            public IFileProvider WebRootFileProvider { get; set; } = null!;
            public string WebRootPath { get; set; } = "";
            public string EnvironmentName { get; set; } = "Test";
            public string ContentRootPath { get; set; }
            public IFileProvider ContentRootFileProvider { get; set; } = null!;
        }
    }
}
