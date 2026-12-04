using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Moq;
using SMS.Api.Controllers.Sports;
using SMS.Api.Data;
using SMS.Api.Dtos.Sports;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Models.Sports;
using SMS.Api.Services.Interfaces.Parent;
using Xunit;

namespace Backend.Tests.Controllers
{
    public class SportsCoachIntegrationTests
    {
        private static readonly JsonSerializerOptions CamelJson = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        };

        private static AppDbContext CreateDbContext()
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
                .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
                .Options;
            return new AppDbContext(options);
        }

        private static SportsController CreateAdminController(AppDbContext db)
        {
            var parentServiceMock = new Mock<IParentService>();
            var controller = new SportsController(db, parentServiceMock.Object);

            var httpContext = new DefaultHttpContext();
            var claims = new List<Claim>
            {
                new Claim("id", "1"),
                new Claim(ClaimTypes.Name, "Principal Admin"),
                new Claim(ClaimTypes.Role, "Admin")
            };
            httpContext.User = new ClaimsPrincipal(new ClaimsIdentity(claims, "TestAuth"));
            controller.ControllerContext = new ControllerContext { HttpContext = httpContext };
            return controller;
        }

        private static async Task<(Staff sportsStaff, Staff inactiveSportsStaff, Staff transportStaff, Staff mathStaff, Sport cricket, Sport football, ClassGrade cls1, ClassGrade cls2)> SeedAsync(AppDbContext db)
        {
            db.Departments.AddRange(
                new Department
                {
                    DepartmentId = 1,
                    DepartmentName = "Physical Education & Sports Department",
                    DepartmentCode = "PE",
                    Status = "Active"
                },
                new Department
                {
                    DepartmentId = 2,
                    DepartmentName = "Transport",
                    DepartmentCode = "TRN",
                    Status = "Active"
                },
                new Department
                {
                    DepartmentId = 3,
                    DepartmentName = "Mathematics",
                    DepartmentCode = "MAT",
                    Status = "Active"
                }
            );

            var sportsStaff = new Staff
            {
                StaffId = 10,
                EmployeeId = "EMP-PE-01",
                FirstName = "Vikram",
                LastName = "Rao",
                Department = "Physical Education & Sports Department",
                Designation = "Sports Coach",
                Phone = "9876543210",
                Email = "vikram.pe@school.edu",
                EmploymentType = "Full Time",
                Qualification = "M.P.Ed",
                IsActive = true
            };

            var inactiveSportsStaff = new Staff
            {
                StaffId = 11,
                EmployeeId = "EMP-PE-02",
                FirstName = "Asha",
                LastName = "Verma",
                Department = "Physical Education & Sports Department",
                Designation = "Athletics Coach",
                Phone = "9876500000",
                Email = "asha.pe@school.edu",
                EmploymentType = "Contract",
                IsActive = false
            };

            var transportStaff = new Staff
            {
                StaffId = 12,
                EmployeeId = "EMP-TRN-01",
                FirstName = "Suresh",
                LastName = "Driver",
                Department = "Transport",
                Designation = "Driver",
                Phone = "9876511111",
                Email = "suresh.trn@school.edu",
                EmploymentType = "Full Time",
                IsActive = true
            };

            var mathStaff = new Staff
            {
                StaffId = 13,
                EmployeeId = "EMP-MAT-01",
                FirstName = "Ramesh",
                LastName = "Sharma",
                Department = "Mathematics",
                Designation = "PGT Teacher",
                Phone = "9998887776",
                Email = "ramesh.math@school.edu",
                EmploymentType = "Full Time",
                IsActive = true
            };

            db.Staff.AddRange(sportsStaff, inactiveSportsStaff, transportStaff, mathStaff);

            var cricket = new Sport
            {
                SportId = 100,
                SportCode = "SPT-CRK",
                SportName = "Cricket",
                SportCategory = "Team",
                SportType = "Outdoor",
                Status = "Active"
            };
            var football = new Sport
            {
                SportId = 101,
                SportCode = "SPT-FTB",
                SportName = "Football",
                SportCategory = "Team",
                SportType = "Outdoor",
                Status = "Active"
            };
            db.Sports.AddRange(cricket, football);

            // Include a ClassGrade with Status == "" to verify empty status is treated as Active (matching ClassesController)
            var cls1 = new ClassGrade { ClassId = 200, ClassName = "Class 8", Status = "Active", AcademicYear = "2026-27" };
            var cls2 = new ClassGrade { ClassId = 201, ClassName = "Class 9", Status = "", AcademicYear = "2026-27" };
            db.Classes.AddRange(cls1, cls2);

            await db.SaveChangesAsync();
            return (sportsStaff, inactiveSportsStaff, transportStaff, mathStaff, cricket, football, cls1, cls2);
        }

        [Fact]
        public async Task GetEligibleCoachStaff_And_Lookups_ExcludeTransportAndOtherDepartmentsAndInactive()
        {
            using var db = CreateDbContext();
            await SeedAsync(db);
            var controller = CreateAdminController(db);

            // 1. Eligible staff endpoint
            var eligibleResult = await controller.GetEligibleCoachStaff();
            var eligibleOk = Assert.IsType<OkObjectResult>(eligibleResult);
            using var doc = JsonDocument.Parse(JsonSerializer.Serialize(eligibleOk.Value, CamelJson));
            var staffArr = doc.RootElement.GetProperty("data");

            Assert.Equal(1, staffArr.GetArrayLength());
            Assert.Equal(10, staffArr[0].GetProperty("staffId").GetInt32());
            Assert.Equal("EMP-PE-01", staffArr[0].GetProperty("employeeId").GetString());

            // 2. Search by employee name and Employee ID
            var byNameOk = Assert.IsType<OkObjectResult>(await controller.GetEligibleCoachStaff(search: "Vikram"));
            using var nameDoc = JsonDocument.Parse(JsonSerializer.Serialize(byNameOk.Value, CamelJson));
            Assert.Equal(1, nameDoc.RootElement.GetProperty("data").GetArrayLength());

            var byEmpIdOk = Assert.IsType<OkObjectResult>(await controller.GetEligibleCoachStaff(search: "EMP-PE-01"));
            using var empDoc = JsonDocument.Parse(JsonSerializer.Serialize(byEmpIdOk.Value, CamelJson));
            Assert.Equal(1, empDoc.RootElement.GetProperty("data").GetArrayLength());

            // 3. Transport department search yields zero records
            var trnOk = Assert.IsType<OkObjectResult>(await controller.GetEligibleCoachStaff(search: "Suresh"));
            using var trnDoc = JsonDocument.Parse(JsonSerializer.Serialize(trnOk.Value, CamelJson));
            Assert.Equal(0, trnDoc.RootElement.GetProperty("data").GetArrayLength());

            // 4. Lookups staff list also excludes Transport, Math, and Inactive
            var lookupOk = Assert.IsType<OkObjectResult>(await controller.GetLookups());
            using var lookupDoc = JsonDocument.Parse(JsonSerializer.Serialize(lookupOk.Value, CamelJson));
            var lookupStaff = lookupDoc.RootElement.GetProperty("data").GetProperty("staff");
            Assert.Equal(1, lookupStaff.GetArrayLength());
            Assert.Equal(10, lookupStaff[0].GetProperty("staffId").GetInt32());
        }

        [Fact]
        public async Task GetEligibleCoachStaff_ReturnsErrorWhenSportsDepartmentNotConfigured()
        {
            using var db = CreateDbContext();
            db.Departments.Add(new Department { DepartmentId = 2, DepartmentName = "Transport", DepartmentCode = "TRN", Status = "Active" });
            db.Staff.Add(new Staff { StaffId = 20, FirstName = "Suresh", LastName = "Driver", Department = "Transport", IsActive = true });
            await db.SaveChangesAsync();

            var controller = CreateAdminController(db);
            var res = await controller.GetEligibleCoachStaff();
            Assert.IsType<BadRequestObjectResult>(res);
        }

        [Fact]
        public async Task CreateCoach_RejectsTransportAndMathAndInactiveAndDuplicate_AndPersistsValidMultiSportsAndClasses()
        {
            using var db = CreateDbContext();
            var (sportsStaff, inactiveSportsStaff, transportStaff, mathStaff, cricket, football, cls1, cls2) = await SeedAsync(db);
            var controller = CreateAdminController(db);

            // 1. Transport department rejected
            var transportRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = transportStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId }
            });
            Assert.IsType<BadRequestObjectResult>(transportRes);

            // 2. Mathematics department rejected
            var mathRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = mathStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId }
            });
            Assert.IsType<BadRequestObjectResult>(mathRes);

            // 3. Inactive Sports staff rejected
            var inactiveRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = inactiveSportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId }
            });
            Assert.IsType<BadRequestObjectResult>(inactiveRes);

            // 4. Missing sports rejected
            var noSportsRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int>()
            });
            Assert.IsType<BadRequestObjectResult>(noSportsRes);

            // 5. Nonexistent sport ID rejected
            var badSportRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { 99999 }
            });
            Assert.IsType<BadRequestObjectResult>(badSportRes);

            // 6. Nonexistent class ID rejected
            var badClassRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId },
                AssignedClassIds = new List<int> { 88888 }
            });
            Assert.IsType<BadRequestObjectResult>(badClassRes);

            // 7. Valid assignment with multiple sports and multiple classes succeeds & rejects spoofed profile
            var createRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                CoachName = "Spoofed Name",
                Department = "Transport",
                AssignedSportIds = new List<int> { cricket.SportId, football.SportId },
                AssignedClassIds = new List<int> { cls1.ClassId, cls2.ClassId }
            });
            var ok = Assert.IsType<OkObjectResult>(createRes);
            Assert.NotNull(ok.Value);

            var saved = await db.CoachAssignments.SingleAsync(c => c.StaffId == sportsStaff.StaffId);
            Assert.Equal("Vikram Rao", saved.CoachName);
            Assert.Equal("Physical Education & Sports Department", saved.Department);

            // 8. Persisted listing returns linked details, sports, and classes
            var getRes = Assert.IsType<OkObjectResult>(await controller.GetCoaches());
            using var getDoc = JsonDocument.Parse(JsonSerializer.Serialize(getRes.Value, CamelJson));
            var coachEl = getDoc.RootElement.GetProperty("data")[0];
            Assert.Equal("EMP-PE-01", coachEl.GetProperty("employeeId").GetString());
            Assert.Equal("Vikram Rao", coachEl.GetProperty("coachName").GetString());
            Assert.Equal(2, coachEl.GetProperty("assignedSportIds").GetArrayLength());
            Assert.Equal(2, coachEl.GetProperty("assignedClassIds").GetArrayLength());
            Assert.Equal(2, coachEl.GetProperty("assignedClasses").GetArrayLength());

            // 9. Duplicate staff assignment rejected with Conflict
            var dupRes = await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId }
            });
            Assert.IsType<ConflictObjectResult>(dupRes);
        }

        [Fact]
        public async Task GetCoaches_ReflectsLiveStaffInactivation()
        {
            using var db = CreateDbContext();
            var (sportsStaff, _, _, _, cricket, football, cls1, cls2) = await SeedAsync(db);
            var controller = CreateAdminController(db);

            await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId, football.SportId },
                AssignedClassIds = new List<int> { cls1.ClassId, cls2.ClassId }
            });

            // Deactivate staff in Staff Management
            var trackedStaff = await db.Staff.FirstAsync(s => s.StaffId == sportsStaff.StaffId);
            trackedStaff.IsActive = false;
            await db.SaveChangesAsync();

            var getRes = await controller.GetCoaches();
            var ok = Assert.IsType<OkObjectResult>(getRes);
            using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value, CamelJson));
            var coachEl = doc.RootElement.GetProperty("data")[0];

            Assert.Equal("Inactive", coachEl.GetProperty("status").GetString());
            Assert.Equal("Inactive", coachEl.GetProperty("employmentStatus").GetString());
            Assert.False(coachEl.GetProperty("isStaffActive").GetBoolean());
        }

        [Fact]
        public async Task CreateTeam_ExecutesInsideStrategyAndPersistsTeamAndMembers()
        {
            using var db = CreateDbContext();
            var (sportsStaff, _, _, _, cricket, _, cls1, _) = await SeedAsync(db);
            var controller = CreateAdminController(db);

            await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId },
                AssignedClassIds = new List<int> { cls1.ClassId }
            });
            var coach = await db.CoachAssignments.SingleAsync();

            db.Students.AddRange(
                new Student
                {
                    StudentId = 1001,
                    AdmissionNumber = "ADM-1001",
                    RollNumber = "01",
                    StudentName = "Aarav Sharma",
                    ClassId = cls1.ClassId,
                    IsDeleted = false
                },
                new Student
                {
                    StudentId = 1002,
                    AdmissionNumber = "ADM-1002",
                    RollNumber = "02",
                    StudentName = "Diya Patel",
                    ClassId = cls1.ClassId,
                    IsDeleted = false
                }
            );
            await db.SaveChangesAsync();

            var createRes = await controller.CreateTeam(new UpsertTeamDto
            {
                TeamName = "Kanyarasi",
                AcademicYear = "2026-27",
                SportId = cricket.SportId,
                TeamCategory = "Mixed",
                ClassGroup = "All Classes",
                Section = "Unassigned",
                AgeCategory = "Under-14 / Under-17",
                AssignedCoachId = coach.CoachId,
                MaxTeamSize = 4,
                TeamStatus = "Active",
                CaptainStudentId = 1001,
                ViceCaptainStudentId = 1002,
                Members = new List<TeamMemberInputDto>
                {
                    new() { StudentId = 1001, MemberRole = "Captain", FitnessStatus = "Fit" },
                    new() { StudentId = 1002, MemberRole = "Vice Captain", FitnessStatus = "Fit" }
                }
            });

            var ok = Assert.IsType<OkObjectResult>(createRes);
            Assert.NotNull(ok.Value);

            var team = await db.SportsTeams.Include(t => t.Members).SingleAsync(t => t.TeamName == "Kanyarasi");
            Assert.Equal("2026-27", team.AcademicYear);
            Assert.Equal(2, team.Members.Count);
            Assert.Contains(team.Members, m => m.StudentId == 1001 && m.MemberRole == "Captain");
            Assert.Contains(team.Members, m => m.StudentId == 1002 && m.MemberRole == "Vice Captain");
        }
    }
}
