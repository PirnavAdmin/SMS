using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using SMS.Api.Controllers.Health;
using SMS.Api.Data;
using SMS.Api.Dtos.Health;
using SMS.Api.Helpers;
using SMS.Api.Models;
using SMS.Api.Models.Health;
using SMS.Api.Services.Health;
using Xunit;

namespace Backend.Tests.Controllers
{
    public class HealthPhase4SafetyTests : IDisposable
    {
        private readonly string _tempRoot;

        public HealthPhase4SafetyTests()
        {
            _tempRoot = Path.Combine(Path.GetTempPath(), "sms_health_p4_" + Guid.NewGuid().ToString("N"));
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

        private static HealthController BuildController(
            AppDbContext db,
            string tempRoot,
            string role = "Doctor",
            string tenantId = "tenant-a",
            int branchId = 1,
            Dictionary<string, string?>? extraConfig = null)
        {
            var cfgDict = new Dictionary<string, string?>
            {
                ["HealthSettings:TimeZoneId"] = "Asia/Kolkata"
            };
            if (extraConfig != null)
            {
                foreach (var kv in extraConfig) cfgDict[kv.Key] = kv.Value;
            }
            var config = new ConfigurationBuilder().AddInMemoryCollection(cfgDict).Build();

            var controller = new HealthController(db, new LocalWebHostEnv(tempRoot), null, config);
            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, "77"),
                new(ClaimTypes.Name, role == "Teacher" ? "Ms. Priya" : "Dr. Mehta"),
                new(ClaimTypes.Role, role),
                new("TenantId", tenantId),
                new("BranchId", branchId.ToString())
            };
            controller.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestJwt")) }
            };
            return controller;
        }

        [Fact]
        public async Task AllergyCheck_WhenEnabled_BlocksUnoverriddenConflict_AndAllowsOverrideWithAuditReason()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(AllergyCheck_WhenEnabled_BlocksUnoverriddenConflict_AndAllowsOverrideWithAuditReason), tenant);
            db.Students.Add(new Student
            {
                StudentId = 11,
                BranchId = 1,
                StudentName = "Rohan Das",
                AdmissionNumber = "ADM-11",
                Status = "Active"
            });
            db.StudentHealthProfiles.Add(new StudentHealthProfile
            {
                StudentId = 11,
                BranchId = 1,
                KnownAllergies = "Penicillin, Peanuts"
            });
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot, "Doctor", extraConfig: new Dictionary<string, string?>
            {
                ["HealthSettings:Features:AllergyCheckEnabled"] = "true"
            });

            // 1. Blocked without override
            var blocked = await controller.CreatePrescription(new PrescriptionCreateDto
            {
                PersonType = "Student",
                StudentId = 11,
                DoctorName = "Dr. Mehta",
                Items = new List<PrescriptionItemDto> { new() { MedicineName = "Amoxicillin 250mg" } }
            });
            var conflict = Assert.IsType<ConflictObjectResult>(blocked);
            Assert.Equal(StatusCodes.Status409Conflict, conflict.StatusCode);

            // 2. Allowed with explicit override reason and audited
            var allowed = await controller.CreatePrescription(new PrescriptionCreateDto
            {
                PersonType = "Student",
                StudentId = 11,
                DoctorName = "Dr. Mehta",
                OverrideAllergyWarning = true,
                AllergyOverrideReason = "Parent & pediatric allergist cleared amoxicillin challenge",
                Items = new List<PrescriptionItemDto> { new() { MedicineName = "Amoxicillin 250mg" } }
            });
            var ok = Assert.IsType<OkObjectResult>(allowed);
            var rx = Assert.IsType<MedicalPrescription>(ok.Value);
            Assert.True(rx.AllergyWarningShown);
            Assert.Equal("Parent & pediatric allergist cleared amoxicillin challenge", rx.AllergyOverrideReason);
        }

        [Fact]
        public async Task AbnormalVitalsCheck_WhenEnabled_PromptsDoctorReferralForFeverAndLowSpo2()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(AbnormalVitalsCheck_WhenEnabled_PromptsDoctorReferralForFeverAndLowSpo2), tenant);
            db.Students.Add(new Student
            {
                StudentId = 22,
                BranchId = 1,
                StudentName = "Ananya Roy",
                AdmissionNumber = "ADM-22",
                DateOfBirth = DateTime.UtcNow.AddYears(-10),
                Status = "Active"
            });
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot, "Nurse", extraConfig: new Dictionary<string, string?>
            {
                ["HealthSettings:Features:AbnormalVitalsCheckEnabled"] = "true"
            });

            var res = await controller.CreateInfirmaryVisit(new InfirmaryVisitCreateDto
            {
                PersonType = "Student",
                StudentId = 22,
                ComplaintCategory = "Fever / Cold",
                TemperatureC = 39.2m,
                Spo2 = 91
            });

            var ok = Assert.IsType<OkObjectResult>(res);
            var visit = Assert.IsType<InfirmaryVisitResponseDto>(ok.Value);
            Assert.True(visit.PromptReferToDoctor);
            Assert.Contains(visit.AbnormalVitalsAlerts, a => a.Contains("Fever alert"));
            Assert.Contains(visit.AbnormalVitalsAlerts, a => a.Contains("Low SpO2"));
        }

        [Fact]
        public void OfficialGrowthTables_WhenFlagEnabled_ComputesCdcLmsZScoreClassification()
        {
            var dob = DateTime.UtcNow.AddYears(-10);
            var legacy = PediatricGrowthHelper.ClassifyGrowthReference(16.6m, dob, "Male", DateTime.UtcNow, false, useOfficialLmsTables: false);
            var official = PediatricGrowthHelper.ClassifyGrowthReference(16.6m, dob, "Male", DateTime.UtcNow, false, useOfficialLmsTables: true);

            Assert.DoesNotContain("CDC LMS", legacy);
            Assert.Contains("CDC LMS Healthy", official);
        }

        [Fact]
        public async Task NotificationDispatcher_InAppSucceeds_AndUnconfiguredSmsSkipsGracefully()
        {
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
            var dispatcher = HealthNotificationDispatcher.CreateDefault(config);

            var inApp = await dispatcher.DispatchAsync("InApp", new NotificationDispatchRequest
            {
                StudentId = 1,
                Title = "Infirmary Alert",
                Message = "Visited infirmary"
            });
            Assert.Equal("Sent", inApp.Status);

            var sms = await dispatcher.DispatchAsync("SMS", new NotificationDispatchRequest
            {
                StudentId = 1,
                RecipientPhone = "9999999999",
                Title = "Infirmary Alert",
                Message = "Visited infirmary"
            });
            Assert.Equal("Skipped", sms.Status);
        }

        [Fact]
        public async Task TeacherInfirmaryRequestWorkflow_CreateAcceptReturn_TracksTimestamps()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(TeacherInfirmaryRequestWorkflow_CreateAcceptReturn_TracksTimestamps), tenant);
            db.Students.Add(new Student
            {
                StudentId = 33,
                BranchId = 1,
                StudentName = "Vivaan Kulkarni",
                AdmissionNumber = "ADM-33",
                Status = "Active"
            });
            await db.SaveChangesAsync();

            var teacherCtrl = BuildController(db, _tempRoot, role: "Teacher");
            var createRes = await teacherCtrl.CreateTeacherInfirmaryRequest(new TeacherInfirmaryRequestCreateDto
            {
                StudentId = 33,
                Reason = "Dizzy during PE",
                Urgency = "Urgent"
            });
            var createdOk = Assert.IsType<OkObjectResult>(createRes);
            var req = Assert.IsType<HealthInfirmaryRequest>(createdOk.Value);
            Assert.Equal("Requested", req.Status);

            var nurseCtrl = BuildController(db, _tempRoot, role: "Nurse");
            var acceptRes = await nurseCtrl.AcceptTeacherInfirmaryRequest(req.Id);
            Assert.IsType<OkObjectResult>(acceptRes);

            var retRes = await nurseCtrl.MarkReturnedToClass(req.Id);
            var retOk = Assert.IsType<OkObjectResult>(retRes);
            var updated = Assert.IsType<HealthInfirmaryRequest>(retOk.Value);
            Assert.Equal("ReturnedToClass", updated.Status);
            Assert.NotNull(updated.ReturnedToClassAt);
            Assert.NotNull(updated.VisitId);
        }

        private sealed class LocalWebHostEnv : IWebHostEnvironment
        {
            public LocalWebHostEnv(string root) { ContentRootPath = root; WebRootPath = root; }
            public string ApplicationName { get; set; } = "SMS.Tests";
            public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
            public string WebRootPath { get; set; }
            public string EnvironmentName { get; set; } = "Testing";
            public string ContentRootPath { get; set; }
            public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
        }
    }
}
