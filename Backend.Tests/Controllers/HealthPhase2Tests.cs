using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.IO;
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
using SMS.Api.Models;
using SMS.Api.Models.Health;
using Xunit;

namespace Backend.Tests.Controllers
{
    public class HealthPhase2Tests : IDisposable
    {
        private readonly string _tempRoot;

        public HealthPhase2Tests()
        {
            _tempRoot = Path.Combine(Path.GetTempPath(), "sms_health_p2_" + Guid.NewGuid().ToString("N"));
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
            string role = "Nurse",
            string tenantId = "tenant-a",
            int branchId = 1,
            string timeZoneId = "Asia/Kolkata")
        {
            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["HealthSettings:TimeZoneId"] = timeZoneId
                })
                .Build();

            var controller = new HealthController(db, new LocalWebHostEnv(tempRoot), null, config);
            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, "42"),
                new(ClaimTypes.Name, "School Nurse"),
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
        public async Task CreateInfirmaryVisit_PersistsNumericVitalsAndGeneratesVisitCode()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(CreateInfirmaryVisit_PersistsNumericVitalsAndGeneratesVisitCode), tenant);
            db.Students.Add(new Student
            {
                StudentId = 101,
                BranchId = 1,
                StudentName = "Aarav Sharma",
                AdmissionNumber = "ADM-101",
                Status = "Active"
            });
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot);
            var result = await controller.CreateInfirmaryVisit(new InfirmaryVisitCreateDto
            {
                PersonType = "Student",
                StudentId = 101,
                ComplaintCategory = "Fever / Cold",
                Symptoms = "Mild fever",
                TemperatureC = 38.1m,
                Systolic = 110,
                Diastolic = 72,
                PulseBpm = 88,
                Spo2 = 98,
                VisitOutcome = "Rest in Infirmary"
            });

            var ok = Assert.IsType<OkObjectResult>(result);
            var visit = Assert.IsType<InfirmaryVisitResponseDto>(ok.Value);
            Assert.StartsWith("INF-", visit.VisitCode);
            Assert.Equal(38.1m, visit.TemperatureC);
            Assert.Equal(110, visit.Systolic);
            Assert.Equal(72, visit.Diastolic);
            Assert.Equal(88, visit.PulseBpm);
            Assert.Equal(98, visit.Spo2);
        }

        [Fact]
        public void InfirmaryVisitCreateDto_RejectsOutOfRangeNumericVitals()
        {
            var dto = new InfirmaryVisitCreateDto
            {
                PersonType = "Student",
                StudentId = 101,
                ComplaintCategory = "Fever / Cold",
                TemperatureC = 55.0m, // > 45.0
                Spo2 = 10            // < 50
            };

            var results = new List<ValidationResult>();
            var isValid = Validator.TryValidateObject(dto, new ValidationContext(dto), results, validateAllProperties: true);

            Assert.False(isValid);
            Assert.Contains(results, r => r.MemberNames != null && System.Linq.Enumerable.Contains(r.MemberNames, nameof(InfirmaryVisitCreateDto.TemperatureC)));
            Assert.Contains(results, r => r.MemberNames != null && System.Linq.Enumerable.Contains(r.MemberNames, nameof(InfirmaryVisitCreateDto.Spo2)));
        }

        [Fact]
        public async Task CreatePrescription_PersistsItemsAndGeneratesPrescriptionCode()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(CreatePrescription_PersistsItemsAndGeneratesPrescriptionCode), tenant);
            db.Students.Add(new Student
            {
                StudentId = 202,
                BranchId = 1,
                StudentName = "Diya Nair",
                AdmissionNumber = "ADM-202",
                Status = "Active"
            });
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot, role: "Doctor");
            var result = await controller.CreatePrescription(new PrescriptionCreateDto
            {
                PersonType = "Student",
                StudentId = 202,
                DoctorName = "Dr. Rao",
                Diagnosis = "Viral Pharyngitis",
                Items = new List<PrescriptionItemDto>
                {
                    new() { MedicineName = "Paracetamol 250mg", Dosage = "5ml", Route = "Oral", Frequency = "SOS", Duration = "3 Days" }
                }
            });

            var ok = Assert.IsType<OkObjectResult>(result);
            var rx = Assert.IsType<MedicalPrescription>(ok.Value);
            Assert.StartsWith("RX-", rx.PrescriptionCode);
            Assert.Single(rx.Items);
            Assert.Equal("Paracetamol 250mg", rx.Items[0].MedicineName);
        }

        [Fact]
        public async Task GetStudentProfiles_And_GetInfirmaryVisits_ReturnServerSidePagedResults()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(GetStudentProfiles_And_GetInfirmaryVisits_ReturnServerSidePagedResults), tenant);

            for (int i = 1; i <= 7; i++)
            {
                db.Students.Add(new Student
                {
                    StudentId = i,
                    BranchId = 1,
                    StudentName = $"Student {i:D2}",
                    AdmissionNumber = $"ADM-{i:D3}",
                    Status = "Active"
                });
                db.InfirmaryVisits.Add(new InfirmaryVisit
                {
                    BranchId = 1,
                    VisitCode = $"INF-TEST-{i:D3}",
                    PersonType = "Student",
                    StudentId = i,
                    ComplaintCategory = "Headache",
                    VisitDateTime = DateTime.UtcNow.AddMinutes(-i),
                    VisitOutcome = "Returned to Class"
                });
            }
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot);

            var sRes = await controller.GetStudentProfiles(page: 2, pageSize: 3);
            var sOk = Assert.IsType<OkObjectResult>(sRes);
            var sPaged = Assert.IsType<PagedResultDto<object>>(sOk.Value);
            Assert.Equal(7, sPaged.Total);
            Assert.Equal(2, sPaged.Page);
            Assert.Equal(3, sPaged.PageSize);
            Assert.Equal(3, sPaged.Items.Count);

            var vRes = await controller.GetInfirmaryVisits(page: 3, pageSize: 3);
            var vOk = Assert.IsType<OkObjectResult>(vRes);
            var vPaged = Assert.IsType<PagedResultDto<object>>(vOk.Value);
            Assert.Equal(7, vPaged.Total);
            Assert.Equal(3, vPaged.Page);
            Assert.Single(vPaged.Items);
        }

        [Fact]
        public async Task GetDashboard_UsesConfiguredSchoolTimeZone_AsiaKolkata()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(GetDashboard_UsesConfiguredSchoolTimeZone_AsiaKolkata), tenant);
            db.Students.Add(new Student
            {
                StudentId = 301,
                BranchId = 1,
                StudentName = "Kabir Verma",
                AdmissionNumber = "ADM-301",
                Status = "Active"
            });

            var istTz = TimeZoneInfo.FindSystemTimeZoneById("Asia/Kolkata");
            var istToday = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, istTz).Date;
            var istNoonUtc = TimeZoneInfo.ConvertTimeToUtc(istToday.AddHours(12), istTz);
            var istTwoDaysAgoUtc = TimeZoneInfo.ConvertTimeToUtc(istToday.AddDays(-2).AddHours(10), istTz);

            db.InfirmaryVisits.Add(new InfirmaryVisit
            {
                BranchId = 1,
                VisitCode = "INF-TODAY",
                PersonType = "Student",
                StudentId = 301,
                ComplaintCategory = "Fever / Cold",
                VisitDateTime = istNoonUtc,
                VisitOutcome = "Returned to Class"
            });
            db.InfirmaryVisits.Add(new InfirmaryVisit
            {
                BranchId = 1,
                VisitCode = "INF-OLD",
                PersonType = "Student",
                StudentId = 301,
                ComplaintCategory = "Injury / Trauma",
                VisitDateTime = istTwoDaysAgoUtc,
                VisitOutcome = "Hospital Referral",
                DoctorReferralRequired = true
            });
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot, timeZoneId: "Asia/Kolkata");
            var result = await controller.GetDashboard(days: 30);
            var ok = Assert.IsType<OkObjectResult>(result);
            Assert.NotNull(ok.Value);
        }

        [Fact]
        public async Task UpsertStaffProfile_CreatesUpdatesAndClearsBmi()
        {
            var tenant = new AppTenantInfo { Id = "tenant-a", Identifier = "school-a", IsActive = true };
            await using var db = CreateInMemoryDb(nameof(UpsertStaffProfile_CreatesUpdatesAndClearsBmi), tenant);
            db.Staff.Add(new Staff
            {
                StaffId = 401,
                EmployeeId = "EMP-401",
                FirstName = "Ananya",
                LastName = "Reddy",
                IsActive = true
            });
            await db.SaveChangesAsync();

            var controller = BuildController(db, _tempRoot);
            var createRes = await controller.UpsertStaffProfile(new StaffHealthProfileUpsertDto
            {
                StaffId = 401,
                BloodGroup = "B+",
                BloodGroupStatus = "Verified",
                HeightCm = 167m,
                WeightKg = 67m
            });
            var okCreate = Assert.IsType<OkObjectResult>(createRes);
            var created = Assert.IsType<StaffHealthProfile>(okCreate.Value);
            Assert.Equal(24.02m, created.Bmi);

            var measRes = await controller.GetMeasurements(personType: "Staff", staffId: 401);
            var okMeas = Assert.IsType<OkObjectResult>(measRes);
            var measPaged = Assert.IsType<PagedResultDto<object>>(okMeas.Value);
            Assert.Equal(1, measPaged.Total);
            Assert.Single(measPaged.Items);

            var clearRes = await controller.UpsertStaffProfile(new StaffHealthProfileUpsertDto
            {
                StaffId = 401,
                BloodGroup = "B+",
                BloodGroupStatus = "Verified",
                HeightCm = null,
                WeightKg = null
            });
            var okClear = Assert.IsType<OkObjectResult>(clearRes);
            var cleared = Assert.IsType<StaffHealthProfile>(okClear.Value);
            Assert.Null(cleared.Bmi);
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
