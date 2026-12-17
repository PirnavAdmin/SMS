using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Moq.Protected;
using SMS.Api.Controllers;
using SMS.Api.Controllers.Sports;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Dtos.Sports;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Models.Sports;
using SMS.Api.Services.Implementations.Sports;
using SMS.Api.Services.Interfaces;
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

            // Must serialize cleanly without ReferenceHandler.IgnoreCycles (regression guard for EF navigation cycles)
            var serialized = JsonSerializer.Serialize(ok.Value, CamelJson);
            using var teamDoc = JsonDocument.Parse(serialized);
            var teamData = teamDoc.RootElement.GetProperty("data");
            Assert.Equal("Kanyarasi", teamData.GetProperty("teamName").GetString());
            Assert.Equal("Cricket", teamData.GetProperty("sportName").GetString());
            Assert.Equal(2, teamData.GetProperty("members").GetArrayLength());

            var team = await db.SportsTeams.Include(t => t.Members).SingleAsync(t => t.TeamName == "Kanyarasi");
            Assert.Equal("2026-27", team.AcademicYear);
            Assert.Equal(2, team.Members.Count);
            Assert.Contains(team.Members, m => m.StudentId == 1001 && m.MemberRole == "Captain");
            Assert.Contains(team.Members, m => m.StudentId == 1002 && m.MemberRole == "Vice Captain");
        }

        [Fact]
        public async Task SportsWriteEndpoints_SerializeResponsesWithoutObjectCycles()
        {
            using var db = CreateDbContext();
            var (sportsStaff, _, _, _, cricket, _, cls1, _) = await SeedAsync(db);
            var controller = CreateAdminController(db);

            db.Students.Add(new Student
            {
                StudentId = 2001,
                AdmissionNumber = "ADM-2001",
                RollNumber = "11",
                StudentName = "Rohan Das",
                ClassId = cls1.ClassId,
                IsDeleted = false
            });
            await db.SaveChangesAsync();

            static JsonElement AssertSerializesCleanly(IActionResult actionResult)
            {
                var ok = Assert.IsType<OkObjectResult>(actionResult);
                var json = JsonSerializer.Serialize(ok.Value, CamelJson);
                return JsonDocument.Parse(json).RootElement.GetProperty("data").Clone();
            }

            // Discipline create & update
            var sportData = AssertSerializesCleanly(await controller.CreateDiscipline(new UpsertSportDto
            {
                SportCode = "SPT-BDM",
                SportName = "Badminton",
                SportCategory = "Individual",
                SportType = "Indoor",
                MinPlayers = 1,
                MaxPlayers = 4
            }));
            var newSportId = sportData.GetProperty("sportId").GetInt32();
            AssertSerializesCleanly(await controller.UpdateDiscipline(newSportId, new UpsertSportDto
            {
                SportCode = "SPT-BDM",
                SportName = "Badminton Updated",
                SportCategory = "Individual",
                SportType = "Indoor",
                MinPlayers = 1,
                MaxPlayers = 4
            }));

            // Coach create & update
            var coachData = AssertSerializesCleanly(await controller.CreateCoach(new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId },
                AssignedClassIds = new List<int> { cls1.ClassId }
            }));
            var coachId = coachData.GetProperty("coachId").GetInt32();
            AssertSerializesCleanly(await controller.UpdateCoach(coachId, new UpsertCoachDto
            {
                StaffId = sportsStaff.StaffId,
                AssignedSportIds = new List<int> { cricket.SportId },
                AssignedClassIds = new List<int> { cls1.ClassId },
                Experience = "5 Years"
            }));

            // Registration create & update (previously tracked Student + Sport entities)
            var regData = AssertSerializesCleanly(await controller.CreateRegistration(new UpsertRegistrationDto
            {
                AcademicYear = "2026-27",
                StudentId = 2001,
                SportId = cricket.SportId,
                ParentConsent = true
            }));
            var regId = regData.GetProperty("registrationId").GetInt32();
            AssertSerializesCleanly(await controller.UpdateRegistration(regId, new UpsertRegistrationDto
            {
                AcademicYear = "2026-27",
                StudentId = 2001,
                SportId = cricket.SportId,
                ParentConsent = true,
                SkillLevel = "Intermediate"
            }));

            // Event create, participant add, competition match create, result create
            var eventData = AssertSerializesCleanly(await controller.CreateEvent(new UpsertSportsEventDto
            {
                EventName = "Inter-House Cricket Cup",
                AcademicYear = "2026-27",
                SportId = cricket.SportId,
                EventDate = DateTime.UtcNow.AddDays(10),
                StartTime = "09:00 AM",
                EndTime = "03:00 PM",
                Venue = "Main Ground"
            }));
            var eventId = eventData.GetProperty("eventId").GetInt32();

            AssertSerializesCleanly(await controller.AddEventParticipant(eventId, new AddEventParticipantDto
            {
                ParticipantType = "Individual",
                StudentId = 2001
            }));

            AssertSerializesCleanly(await controller.CreateCompetitionMatch(eventId, new UpsertCompetitionMatchDto
            {
                MatchTitle = "Semi Final 1",
                OpponentSchool = "St. Xavier High"
            }));

            AssertSerializesCleanly(await controller.CreateResult(new UpsertSportsResultDto
            {
                AcademicYear = "2026-27",
                EventId = eventId,
                SportId = cricket.SportId,
                ParticipantType = "Individual",
                StudentId = 2001,
                Position = "1st",
                MedalType = "Gold"
            }));

            // Timetable create
            AssertSerializesCleanly(await controller.CreateTimetable(new UpsertTimetableDto
            {
                AcademicYear = "2026-27",
                SportId = cricket.SportId,
                CoachId = coachId,
                DayOfWeek = "Monday",
                StartTime = "07:00 AM",
                EndTime = "08:30 AM",
                GroundVenue = "Cricket Nets"
            }));

            // Equipment create & issue (previously tracked Equipment -> Transactions cycle)
            var eqData = AssertSerializesCleanly(await controller.CreateEquipment(new UpsertEquipmentDto
            {
                EquipmentCode = "EQ-CRK-01",
                EquipmentName = "Cricket Kit",
                SportId = cricket.SportId,
                TotalQuantity = 10
            }));
            var equipmentId = eqData.GetProperty("equipmentId").GetInt32();

            AssertSerializesCleanly(await controller.IssueEquipment(new IssueEquipmentDto
            {
                EquipmentId = equipmentId,
                Quantity = 2,
                CoachId = coachId
            }));

            // Incident create
            AssertSerializesCleanly(await controller.CreateIncident(new UpsertSportsIncidentDto
            {
                AcademicYear = "2026-27",
                StudentId = 2001,
                SportId = cricket.SportId,
                InjuryDescription = "Minor ankle sprain",
                InjuryType = "Sprain",
                Severity = "Minor"
            }));
        }

        [Fact]
        public async Task CreateIncident_NotifiesOnlyInjuredStudentsParent_ViaEmailSmsAndPortal()
        {
            using var db = CreateDbContext();
            var (_, _, _, _, cricket, _, cls1, _) = await SeedAsync(db);

            var injuredStudent = new Student
            {
                StudentId = 3001,
                AdmissionNumber = "ADM-3001",
                RollNumber = "11",
                StudentName = "Rohan Verma",
                FatherName = "Suresh Verma",
                FatherMobile = "9876501111",
                ClassId = cls1.ClassId,
                IsDeleted = false
            };
            var otherStudent = new Student
            {
                StudentId = 3002,
                AdmissionNumber = "ADM-3002",
                RollNumber = "12",
                StudentName = "Ananya Gupta",
                FatherName = "Rajesh Gupta",
                FatherMobile = "9876502222",
                ClassId = cls1.ClassId,
                IsDeleted = false
            };

            var injuredParentUser = new User
            {
                UserId = 501,
                FullName = "Suresh Verma",
                Email = "suresh.parent@example.com",
                MobileNumber = "9876501111",
                Role = "Parent"
            };
            var otherParentUser = new User
            {
                UserId = 502,
                FullName = "Rajesh Gupta",
                Email = "rajesh.other@example.com",
                MobileNumber = "9876502222",
                Role = "Parent"
            };

            db.Students.AddRange(injuredStudent, otherStudent);
            db.Users.AddRange(injuredParentUser, otherParentUser);
            db.ParentStudentMappings.AddRange(
                new ParentStudentMapping
                {
                    ParentUserId = injuredParentUser.UserId,
                    StudentId = injuredStudent.StudentId,
                    RelationshipType = "Father",
                    IsPrimaryContact = true,
                    Status = "Active"
                },
                new ParentStudentMapping
                {
                    ParentUserId = otherParentUser.UserId,
                    StudentId = otherStudent.StudentId,
                    RelationshipType = "Father",
                    IsPrimaryContact = true,
                    Status = "Active"
                }
            );
            await db.SaveChangesAsync();

            var emailRequests = new List<SportsIncidentEmailRequest>();
            var emailMock = new Mock<IEmailNotificationService>();
            emailMock
                .Setup(e => e.SendSportsIncidentAlertEmailAsync(It.IsAny<SportsIncidentEmailRequest>()))
                .Callback<SportsIncidentEmailRequest>(req => emailRequests.Add(req))
                .ReturnsAsync(new EmailDeliveryResultDto { Success = true, ProviderUsed = "smtp.test" });

            var smsRequests = new List<Uri>();
            var httpHandlerMock = new Mock<HttpMessageHandler>();
            httpHandlerMock
                .Protected()
                .Setup<Task<HttpResponseMessage>>(
                    "SendAsync",
                    ItExpr.IsAny<HttpRequestMessage>(),
                    ItExpr.IsAny<CancellationToken>())
                .Callback<HttpRequestMessage, CancellationToken>((req, _) =>
                {
                    if (req.RequestUri != null) smsRequests.Add(req.RequestUri);
                })
                .ReturnsAsync(new HttpResponseMessage
                {
                    StatusCode = HttpStatusCode.OK,
                    Content = new StringContent("{\"return\":true,\"request_id\":\"test-sms-1\"}", Encoding.UTF8, "application/json")
                });

            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Sms:Fast2SmsApiKey"] = "test-fast2sms-key"
                })
                .Build();

            var notificationService = new SportsIncidentNotificationService(
                db,
                emailMock.Object,
                config,
                NullLogger<SportsIncidentNotificationService>.Instance,
                new HttpClient(httpHandlerMock.Object));

            var parentServiceMock = new Mock<IParentService>();
            var controller = new SportsController(db, parentServiceMock.Object, notificationService);
            controller.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                    {
                        new Claim("id", "1"),
                        new Claim(ClaimTypes.Name, "Coach Vikram"),
                        new Claim(ClaimTypes.Role, "Admin")
                    }, "TestAuth"))
                }
            };

            var res = await controller.CreateIncident(new UpsertSportsIncidentDto
            {
                AcademicYear = "2026-27",
                StudentId = injuredStudent.StudentId,
                SportId = cricket.SportId,
                InjuryDescription = "Twisted wrist during fielding",
                InjuryType = "Sprain",
                Severity = "Moderate",
                FirstAidProvided = true,
                FirstAidDetails = "Ice pack applied",
                HospitalReferral = true,
                HospitalDetails = "City Sports Clinic",
                ParentNotified = false,
                RecoveryStatus = "Under Observation"
            });

            var ok = Assert.IsType<OkObjectResult>(res);
            using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value, CamelJson));
            var notification = doc.RootElement.GetProperty("notification");
            var rawNotification = notification.GetRawText();
            Assert.True(notification.GetProperty("emailSent").GetBoolean(), rawNotification);
            Assert.True(notification.GetProperty("smsSent").GetBoolean(), rawNotification);
            Assert.True(notification.GetProperty("portalSent").GetBoolean(), rawNotification);
            Assert.Equal("PAR-3001", notification.GetProperty("portalReceiverId").GetString());

            // 1. Verify Email went ONLY to injured student's parent
            var sentEmail = Assert.Single(emailRequests);
            Assert.Equal("suresh.parent@example.com", sentEmail.RecipientEmail);
            Assert.Equal("Rohan Verma", sentEmail.StudentName);
            Assert.DoesNotContain(emailRequests, e => e.RecipientEmail == "rajesh.other@example.com");

            // 2. Verify SMS went ONLY to injured student's parent mobile
            var sentSmsUri = Assert.Single(smsRequests);
            Assert.Contains("numbers=9876501111", sentSmsUri.Query);
            Assert.DoesNotContain("9876502222", sentSmsUri.Query);

            // 3. Verify SMS Portal message stored ONLY for PAR-3001 (injured student's parent)
            var portalMsgs = await db.DirectChatMessages.ToListAsync();
            var portalMsg = Assert.Single(portalMsgs);
            Assert.Equal("PAR-3001", portalMsg.ReceiverId);
            Assert.Contains("Rohan Verma", portalMsg.MessageText);
            Assert.Contains("City Sports Clinic", portalMsg.MessageText);
            Assert.False(portalMsg.IsRead);

            // 4. Verify ParentNotified auto-marked true on saved incident
            var savedIncident = await db.SportsIncidents.SingleAsync(i => i.StudentId == injuredStudent.StudentId);
            Assert.True(savedIncident.ParentNotified);
            Assert.NotNull(savedIncident.ParentNotifiedAt);
        }

        [Fact]
        public async Task EventRegistration_EnforcesEligibleClasses_RoutesToStudentRegistration_AndCapsApprovedAtMaxParticipants()
        {
            using var db = CreateDbContext();
            var (_, _, _, _, cricket, _, cls1, cls2) = await SeedAsync(db);
            var controller = CreateAdminController(db);

            // Seed 3 eligible Class 8 students + 1 ineligible Class 9 student
            var s1 = new Student { StudentId = 4001, AdmissionNumber = "ADM-4001", RollNumber = "1", StudentName = "Aarav Class8", ClassId = cls1.ClassId, IsDeleted = false };
            var s2 = new Student { StudentId = 4002, AdmissionNumber = "ADM-4002", RollNumber = "2", StudentName = "Vivaan Class8", ClassId = cls1.ClassId, IsDeleted = false };
            var s3 = new Student { StudentId = 4003, AdmissionNumber = "ADM-4003", RollNumber = "3", StudentName = "Aditya Class8", ClassId = cls1.ClassId, IsDeleted = false };
            var sIneligible = new Student { StudentId = 4004, AdmissionNumber = "ADM-4004", RollNumber = "4", StudentName = "Meera Class9", ClassId = cls2.ClassId, IsDeleted = false };
            db.Students.AddRange(s1, s2, s3, sIneligible);
            await db.SaveChangesAsync();

            // Create event allowing only Class 8 with maxParticipants = 2
            var createEventRes = await controller.CreateEvent(new UpsertSportsEventDto
            {
                EventName = "Inter-Class Cricket Trials",
                AcademicYear = "2026-27",
                SportId = cricket.SportId,
                EventDate = DateTime.UtcNow.Date.AddDays(5),
                StartTime = "09:00 AM",
                EndTime = "12:00 PM",
                Venue = "Cricket Ground",
                EligibleClasses = new List<string> { "Class 8" },
                MaxParticipants = 2,
                RegistrationStartDate = DateTime.UtcNow.Date.AddDays(-1),
                RegistrationDeadline = DateTime.UtcNow.Date.AddDays(3),
                EventStatus = "Upcoming"
            });
            var eventOk = Assert.IsType<OkObjectResult>(createEventRes);
            using var eventDoc = JsonDocument.Parse(JsonSerializer.Serialize(eventOk.Value, CamelJson));
            var eventId = eventDoc.RootElement.GetProperty("data").GetProperty("eventId").GetInt32();

            // 1. Ineligible class student must be rejected
            var ineligibleRes = await controller.AddEventParticipant(eventId, new AddEventParticipantDto
            {
                ParticipantType = "Individual",
                StudentId = sIneligible.StudentId
            });
            Assert.IsType<BadRequestObjectResult>(ineligibleRes);

            // 2. Eligible students register -> fetched into Student Registration tab as Pending
            async Task<int> SubmitStudentAsync(int studentId)
            {
                var res = await controller.AddEventParticipant(eventId, new AddEventParticipantDto
                {
                    ParticipantType = "Individual",
                    StudentId = studentId
                });
                var ok = Assert.IsType<OkObjectResult>(res);
                using var doc = JsonDocument.Parse(JsonSerializer.Serialize(ok.Value, CamelJson));
                Assert.Equal("Pending", doc.RootElement.GetProperty("data").GetProperty("approvalStatus").GetString());
                return doc.RootElement.GetProperty("registrationId").GetInt32();
            }

            var regId1 = await SubmitStudentAsync(s1.StudentId);
            var regId2 = await SubmitStudentAsync(s2.StudentId);
            var regId3 = await SubmitStudentAsync(s3.StudentId);

            // Verify Student Registration tab query returns all 3 pending event registrations
            var regsOk = Assert.IsType<OkObjectResult>(await controller.GetRegistrations(academicYear: "2026-27"));
            using var regsDoc = JsonDocument.Parse(JsonSerializer.Serialize(regsOk.Value, CamelJson));
            var regItems = regsDoc.RootElement.GetProperty("data");
            Assert.Equal(3, regItems.GetArrayLength());
            foreach (var item in regItems.EnumerateArray())
            {
                Assert.Equal(eventId, item.GetProperty("eventId").GetInt32());
                Assert.Equal("Pending", item.GetProperty("registrationStatus").GetString());
                Assert.Equal(2, item.GetProperty("eventMaxParticipants").GetInt32());
                Assert.Equal(0, item.GetProperty("eventApprovedCount").GetInt32());
            }

            // 3. Approve up to MaxParticipants (2 students) -> succeeds
            Assert.IsType<OkObjectResult>(await controller.UpdateRegistrationStatus(regId1, new UpdateRegistrationStatusDto { Status = "Approved" }));
            Assert.IsType<OkObjectResult>(await controller.UpdateRegistrationStatus(regId2, new UpdateRegistrationStatusDto { Status = "Approved" }));

            // 4. Attempting to approve a 3rd student beyond MaxParticipants = 2 must fail
            var capExceededRes = await controller.UpdateRegistrationStatus(regId3, new UpdateRegistrationStatusDto { Status = "Approved" });
            Assert.IsType<BadRequestObjectResult>(capExceededRes);

            Assert.Equal(2, await db.SportsEventParticipants.CountAsync(p => !p.IsDeleted && p.EventId == eventId));

            // 5. Rejecting one approved student frees a slot so the 3rd student can then be approved
            Assert.IsType<OkObjectResult>(await controller.UpdateRegistrationStatus(regId2, new UpdateRegistrationStatusDto { Status = "Rejected" }));
            Assert.Equal(1, await db.SportsEventParticipants.CountAsync(p => !p.IsDeleted && p.EventId == eventId));

            Assert.IsType<OkObjectResult>(await controller.UpdateRegistrationStatus(regId3, new UpdateRegistrationStatusDto { Status = "Approved" }));
            Assert.Equal(2, await db.SportsEventParticipants.CountAsync(p => !p.IsDeleted && p.EventId == eventId));

            // 6. Unregister / Cancel removes both the participant slot and linked registration
            var approvedParticipant = await db.SportsEventParticipants.FirstAsync(p => !p.IsDeleted && p.EventId == eventId && p.StudentId == s1.StudentId);
            Assert.IsType<OkObjectResult>(await controller.RemoveEventParticipant(eventId, approvedParticipant.ParticipantId));
            Assert.Equal(1, await db.SportsEventParticipants.CountAsync(p => !p.IsDeleted && p.EventId == eventId));
            Assert.True((await db.SportsRegistrations.FirstAsync(r => r.RegistrationId == regId1)).IsDeleted);
        }

        [Fact]
        public async Task StudentRole_CanCancelOwnPendingAndApprovedEventRegistration_AndCannotCancelOtherStudent()
        {
            using var db = CreateDbContext();
            var (_, _, _, _, cricket, _, cls1, _) = await SeedAsync(db);

            var studentSelf = new Student { StudentId = 5001, AdmissionNumber = "ADM-5001", RollNumber = "10", StudentName = "Abhinav Bandi", ClassId = cls1.ClassId, IsDeleted = false };
            var studentOther = new Student { StudentId = 5002, AdmissionNumber = "ADM-5002", RollNumber = "11", StudentName = "Other Student", ClassId = cls1.ClassId, IsDeleted = false };
            db.Students.AddRange(studentSelf, studentOther);
            await db.SaveChangesAsync();

            var adminController = CreateAdminController(db);
            var createEventRes = await adminController.CreateEvent(new UpsertSportsEventDto
            {
                EventName = "Mid-Year Badminton 2026",
                AcademicYear = "2026-27",
                EventType = "Tournament",
                SportId = cricket.SportId,
                CompetitionLevel = "Intra-School",
                EventDate = DateTime.UtcNow.AddDays(10),
                Venue = "Main Ground",
                EligibleClasses = new List<string> { "Class 8" },
                MaxParticipants = 12
            });
            var eventOk = Assert.IsType<OkObjectResult>(createEventRes);
            using var eventDoc = JsonDocument.Parse(JsonSerializer.Serialize(eventOk.Value, CamelJson));
            var eventId = eventDoc.RootElement.GetProperty("data").GetProperty("eventId").GetInt32();

            var parentMock = new Mock<IParentService>();
            parentMock.Setup(p => p.GetStudentIdForUserAsync(5001)).ReturnsAsync(studentSelf.StudentId);
            var studentController = new SportsController(db, parentMock.Object)
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                        {
                            new Claim("id", "5001"),
                            new Claim(ClaimTypes.Name, "Abhinav Bandi"),
                            new Claim(ClaimTypes.Role, "Student")
                        }, "TestAuth"))
                    }
                }
            };

            // 1. Student self-registers -> creates Pending registration, then cancels while Pending (participantId = 0, registrationId = regId)
            Assert.IsType<OkObjectResult>(await studentController.AddEventParticipant(eventId, new AddEventParticipantDto
            {
                ParticipantType = "Individual",
                StudentId = studentSelf.StudentId
            }));
            var pendingReg = await db.SportsRegistrations.FirstAsync(r => !r.IsDeleted && r.EventId == eventId && r.StudentId == studentSelf.StudentId);
            Assert.Equal("Pending", pendingReg.RegistrationStatus);

            Assert.IsType<OkObjectResult>(await studentController.RemoveEventParticipant(eventId, 0, pendingReg.RegistrationId));
            Assert.True((await db.SportsRegistrations.FirstAsync(r => r.RegistrationId == pendingReg.RegistrationId)).IsDeleted);

            // 2. Student re-registers, gets Approved into participants, and cancels approved participant slot
            Assert.IsType<OkObjectResult>(await studentController.AddEventParticipant(eventId, new AddEventParticipantDto
            {
                ParticipantType = "Individual",
                StudentId = studentSelf.StudentId
            }));
            var reReg = await db.SportsRegistrations.FirstAsync(r => !r.IsDeleted && r.EventId == eventId && r.StudentId == studentSelf.StudentId);
            Assert.IsType<OkObjectResult>(await adminController.UpdateRegistrationStatus(reReg.RegistrationId, new UpdateRegistrationStatusDto { Status = "Approved" }));
            var approvedParticipant = await db.SportsEventParticipants.FirstAsync(p => !p.IsDeleted && p.EventId == eventId && p.StudentId == studentSelf.StudentId);

            Assert.IsType<OkObjectResult>(await studentController.RemoveEventParticipant(eventId, approvedParticipant.ParticipantId));
            Assert.True((await db.SportsEventParticipants.FirstAsync(p => p.ParticipantId == approvedParticipant.ParticipantId)).IsDeleted);
            Assert.True((await db.SportsRegistrations.FirstAsync(r => r.RegistrationId == reReg.RegistrationId)).IsDeleted);

            // 3. Student CANNOT cancel another student's registration or approved slot
            var otherReg = new SportsRegistration
            {
                RegistrationCode = "SREG-5002",
                AcademicYear = "2026-27",
                StudentId = studentOther.StudentId,
                SportId = cricket.SportId,
                EventId = eventId,
                RegistrationStatus = "Approved",
                CreatedBy = "Admin"
            };
            db.SportsRegistrations.Add(otherReg);
            var otherParticipant = new SportsEventParticipant
            {
                EventId = eventId,
                ParticipantType = "Individual",
                StudentId = studentOther.StudentId,
                AttendanceStatus = "Registered"
            };
            db.SportsEventParticipants.Add(otherParticipant);
            await db.SaveChangesAsync();

            Assert.IsType<ForbidResult>(await studentController.RemoveEventParticipant(eventId, otherParticipant.ParticipantId));
            Assert.IsType<ForbidResult>(await studentController.RemoveEventParticipant(eventId, 0, otherReg.RegistrationId));

            // 4. Student's GetRegistrations (Student Registration tab) returns status including synced approved event participants
            var legacyParticipant = new SportsEventParticipant
            {
                EventId = eventId,
                ParticipantType = "Individual",
                StudentId = studentSelf.StudentId,
                AttendanceStatus = "Registered",
                RegistrationDate = DateTime.UtcNow
            };
            db.SportsEventParticipants.Add(legacyParticipant);
            await db.SaveChangesAsync();

            var studentRegsOk = Assert.IsType<OkObjectResult>(await studentController.GetRegistrations(academicYear: "2026-27"));
            using var studentRegsDoc = JsonDocument.Parse(JsonSerializer.Serialize(studentRegsOk.Value, CamelJson));
            var studentRegsData = studentRegsDoc.RootElement.GetProperty("data");
            Assert.Equal(1, studentRegsData.GetArrayLength());
            Assert.Equal("Approved", studentRegsData[0].GetProperty("registrationStatus").GetString());
            Assert.Equal(eventId, studentRegsData[0].GetProperty("eventId").GetInt32());
        }

        [Fact]
        public async Task GetRegistrations_FiltersByEventIdAndSportId()
        {
            using var db = CreateDbContext();
            var (_, _, _, _, cricket, football, cls1, _) = await SeedAsync(db);
            var adminController = CreateAdminController(db);

            db.Students.AddRange(
                new Student { StudentId = 6001, AdmissionNumber = "ADM-6001", RollNumber = "01", StudentName = "Cricket Event Student", ClassId = cls1.ClassId, IsDeleted = false },
                new Student { StudentId = 6002, AdmissionNumber = "ADM-6002", RollNumber = "02", StudentName = "Cricket Sport Student", ClassId = cls1.ClassId, IsDeleted = false },
                new Student { StudentId = 6003, AdmissionNumber = "ADM-6003", RollNumber = "03", StudentName = "Football Student", ClassId = cls1.ClassId, IsDeleted = false }
            );
            var cricketEvent = new SportsEvent
            {
                EventCode = "EVT-6001",
                EventName = "Cricket Trials",
                AcademicYear = "2026-27",
                EventType = "Competition",
                SportId = cricket.SportId,
                CompetitionLevel = "Intra-School",
                ParticipantType = "Individual",
                EventDate = DateTime.UtcNow.AddDays(5),
                Venue = "Ground",
                MaxParticipants = 20,
                EventStatus = "Upcoming"
            };
            db.SportsEvents.Add(cricketEvent);
            await db.SaveChangesAsync();

            db.SportsRegistrations.AddRange(
                new SportsRegistration { RegistrationCode = "SREG-6001", AcademicYear = "2026-27", StudentId = 6001, SportId = cricket.SportId, EventId = cricketEvent.EventId, RegistrationStatus = "Approved", CreatedBy = "Admin" },
                new SportsRegistration { RegistrationCode = "SREG-6002", AcademicYear = "2026-27", StudentId = 6002, SportId = cricket.SportId, EventId = null, RegistrationStatus = "Approved", CreatedBy = "Admin" },
                new SportsRegistration { RegistrationCode = "SREG-6003", AcademicYear = "2026-27", StudentId = 6003, SportId = football.SportId, EventId = null, RegistrationStatus = "Approved", CreatedBy = "Admin" }
            );
            await db.SaveChangesAsync();

            var bySportOk = Assert.IsType<OkObjectResult>(await adminController.GetRegistrations(academicYear: "2026-27", sportId: cricket.SportId));
            using var bySportDoc = JsonDocument.Parse(JsonSerializer.Serialize(bySportOk.Value, CamelJson));
            Assert.Equal(2, bySportDoc.RootElement.GetProperty("data").GetArrayLength());

            var byEventOk = Assert.IsType<OkObjectResult>(await adminController.GetRegistrations(academicYear: "2026-27", sportId: cricket.SportId, eventId: cricketEvent.EventId));
            using var byEventDoc = JsonDocument.Parse(JsonSerializer.Serialize(byEventOk.Value, CamelJson));
            var eventData = byEventDoc.RootElement.GetProperty("data");
            Assert.Equal(1, eventData.GetArrayLength());
            Assert.Equal(6001, eventData[0].GetProperty("studentId").GetInt32());
        }

        [Fact]
        public async Task GetTimetable_FetchesAcademicSportsSlotsAndSupportsTemporarySchedules()
        {
            using var db = CreateDbContext();
            var (sportsStaff, _, _, mathStaff, cricket, _, cls1, cls2) = await SeedAsync(db);
            var adminController = CreateAdminController(db);

            var secA = new ClassSection { SectionId = 101, ClassId = cls1.ClassId, SectionName = "A", RoomNo = "Room 101" };
            var secB = new ClassSection { SectionId = 102, ClassId = cls2.ClassId, SectionName = "B", RoomNo = "Room 102" };
            db.ClassSections.AddRange(secA, secB);

            var peSubject = new Subject { SubjectId = 301, SubjectCode = "PE-101", SubjectName = "Physical Education", DepartmentId = 1 };
            var mathSubject = new Subject { SubjectId = 302, SubjectCode = "MAT-101", SubjectName = "Mathematics", DepartmentId = 3 };
            db.Subjects.AddRange(peSubject, mathSubject);

            var p1 = new PeriodSetting { PeriodId = 401, PeriodName = "Period 1", StartTime = new TimeSpan(9, 0, 0), EndTime = new TimeSpan(9, 45, 0), PeriodType = "Teaching", DisplayOrder = 1, IsActive = true };
            var p2 = new PeriodSetting { PeriodId = 402, PeriodName = "Period 2", StartTime = new TimeSpan(10, 0, 0), EndTime = new TimeSpan(10, 45, 0), PeriodType = "Teaching", DisplayOrder = 2, IsActive = true };
            db.PeriodSettings.AddRange(p1, p2);

            var h1 = new TimetableHeader { HeaderId = 501, AcademicYear = "2026-27", BranchName = "", ClassId = cls1.ClassId, SectionId = secA.SectionId, Status = "Published" };
            var h2 = new TimetableHeader { HeaderId = 502, AcademicYear = "2026-27", BranchName = "", ClassId = cls2.ClassId, SectionId = secB.SectionId, Status = "Published" };
            db.TimetableHeaders.AddRange(h1, h2);

            db.TimetableSlots.AddRange(
                new TimetableSlot { SlotId = 601, HeaderId = h1.HeaderId, PeriodId = p1.PeriodId, DayOfWeek = "Monday", StartTime = p1.StartTime, EndTime = p1.EndTime, SubjectId = peSubject.SubjectId, TeacherId = sportsStaff.StaffId, RoomNo = "Main Ground" },
                new TimetableSlot { SlotId = 602, HeaderId = h2.HeaderId, PeriodId = p2.PeriodId, DayOfWeek = "Tuesday", StartTime = p2.StartTime, EndTime = p2.EndTime, SubjectId = mathSubject.SubjectId, TeacherId = mathStaff.StaffId, RoomNo = "Room 102" }
            );
            await db.SaveChangesAsync();

            // Create two temporary schedules on different Mondays (Sports Day & Tournament) -> should NOT conflict
            Assert.IsType<OkObjectResult>(await adminController.CreateTimetable(new UpsertTimetableDto
            {
                AcademicYear = "2026-27",
                SportId = cricket.SportId,
                ClassId = cls1.ClassId,
                ClassName = cls1.ClassName,
                DayOfWeek = "Monday",
                StartTime = "09:00 AM",
                EndTime = "11:00 AM",
                GroundVenue = "Cricket Oval",
                SessionType = "Sports Day",
                SessionTitle = "Annual Sports Day",
                IsTemporary = true,
                EffectiveFrom = new DateTime(2026, 12, 14),
                EffectiveTo = new DateTime(2026, 12, 14),
                Status = "Active"
            }));

            Assert.IsType<OkObjectResult>(await adminController.CreateTimetable(new UpsertTimetableDto
            {
                AcademicYear = "2026-27",
                SportId = cricket.SportId,
                ClassId = cls1.ClassId,
                ClassName = cls1.ClassName,
                DayOfWeek = "Monday",
                StartTime = "09:00 AM",
                EndTime = "11:00 AM",
                GroundVenue = "Cricket Oval",
                SessionType = "Tournament",
                SessionTitle = "Inter-School Cricket",
                IsTemporary = true,
                EffectiveFrom = new DateTime(2026, 12, 21),
                EffectiveTo = new DateTime(2026, 12, 22),
                Status = "Active"
            }));

            // Fetch combined (Academic PE slot + 2 Temporary slots; Math slot must be excluded)
            var allOk = Assert.IsType<OkObjectResult>(await adminController.GetTimetable(academicYear: "2026-27", includeAcademic: true));
            using var allDoc = JsonDocument.Parse(JsonSerializer.Serialize(allOk.Value, CamelJson));
            var allData = allDoc.RootElement.GetProperty("data");
            Assert.Equal(3, allData.GetArrayLength());

            // Source = Academic -> only the Physical Education slot
            var acadOk = Assert.IsType<OkObjectResult>(await adminController.GetTimetable(academicYear: "2026-27", source: "Academic", includeAcademic: true));
            using var acadDoc = JsonDocument.Parse(JsonSerializer.Serialize(acadOk.Value, CamelJson));
            var acadData = acadDoc.RootElement.GetProperty("data");
            Assert.Equal(1, acadData.GetArrayLength());
            Assert.Equal("Physical Education", acadData[0].GetProperty("sportName").GetString());
            Assert.True(acadData[0].GetProperty("isReadOnly").GetBoolean());

            // Source = Temporary & SessionType = Sports Day
            var tempOk = Assert.IsType<OkObjectResult>(await adminController.GetTimetable(academicYear: "2026-27", source: "Temporary", sessionType: "Sports Day"));
            using var tempDoc = JsonDocument.Parse(JsonSerializer.Serialize(tempOk.Value, CamelJson));
            var tempData = tempDoc.RootElement.GetProperty("data");
            Assert.Equal(1, tempData.GetArrayLength());
            Assert.Equal("Annual Sports Day", tempData[0].GetProperty("sessionTitle").GetString());
        }

        [Fact]
        public async Task TeamEvent_AllowsEligibleStudentsToRegisterAndBeApproved()
        {
            using var db = CreateDbContext();
            var (_, _, _, _, _, football, cls1, _) = await SeedAsync(db);
            var adminController = CreateAdminController(db);

            db.Students.AddRange(
                new Student { StudentId = 7001, AdmissionNumber = "ADM-7001", RollNumber = "01", StudentName = "Player One", ClassId = cls1.ClassId, Email = "p1@school.edu", IsDeleted = false },
                new Student { StudentId = 7002, AdmissionNumber = "ADM-7002", RollNumber = "02", StudentName = "Player Two", ClassId = cls1.ClassId, Email = "p2@school.edu", IsDeleted = false }
            );
            var teamEvent = new SportsEvent
            {
                EventCode = "SEVT-7001",
                EventName = "MPL",
                AcademicYear = "2026-27",
                EventType = "Sports Day",
                SportId = football.SportId,
                CompetitionLevel = "Intra-School",
                ParticipantType = "Team",
                EventDate = DateTime.UtcNow.AddDays(10),
                RegistrationDeadline = DateTime.UtcNow.AddDays(5),
                Venue = "Cricket Ground",
                MaxParticipants = 1, // Max 1 team — must NOT cap individual student registrations
                EligibleClassesJson = "[\"Class 8\"]",
                EventStatus = "Upcoming"
            };
            db.SportsEvents.Add(teamEvent);
            await db.SaveChangesAsync();

            SportsController BuildStudentController(int userId, int studentId, string name)
            {
                var pMock = new Mock<IParentService>();
                pMock.Setup(p => p.GetStudentIdForUserAsync(userId)).ReturnsAsync(studentId);
                return new SportsController(db, pMock.Object)
                {
                    ControllerContext = new ControllerContext
                    {
                        HttpContext = new DefaultHttpContext
                        {
                            User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                            {
                                new Claim("id", userId.ToString()),
                                new Claim(ClaimTypes.Name, name),
                                new Claim(ClaimTypes.Role, "Student")
                            }, "TestAuth"))
                        }
                    }
                };
            }

            var s1Controller = BuildStudentController(7001, 7001, "Player One");
            var s2Controller = BuildStudentController(7002, 7002, "Player Two");

            Assert.IsType<OkObjectResult>(await s1Controller.CreateRegistration(new UpsertRegistrationDto
            {
                AcademicYear = "2026-27",
                StudentId = 7001,
                SportId = football.SportId,
                EventId = teamEvent.EventId,
                SkillLevel = "Intermediate"
            }));
            Assert.IsType<OkObjectResult>(await s2Controller.CreateRegistration(new UpsertRegistrationDto
            {
                AcademicYear = "2026-27",
                StudentId = 7002,
                SportId = football.SportId,
                EventId = teamEvent.EventId,
                SkillLevel = "Advanced"
            }));

            var regs = await db.SportsRegistrations.Where(r => r.EventId == teamEvent.EventId).ToListAsync();
            Assert.Equal(2, regs.Count);

            foreach (var r in regs)
            {
                Assert.IsType<OkObjectResult>(await adminController.UpdateRegistrationStatus(r.RegistrationId, new UpdateRegistrationStatusDto { Status = "Approved" }));
            }

            var eventRegsOk = Assert.IsType<OkObjectResult>(await adminController.GetRegistrations(academicYear: "2026-27", eventId: teamEvent.EventId, status: "Approved"));
            using var eventRegsDoc = JsonDocument.Parse(JsonSerializer.Serialize(eventRegsOk.Value, CamelJson));
            Assert.Equal(2, eventRegsDoc.RootElement.GetProperty("data").GetArrayLength());
            Assert.Equal(0, await db.SportsEventParticipants.CountAsync(p => p.EventId == teamEvent.EventId && !p.IsDeleted));
        }

        [Fact]
        public async Task CreateEvent_NotifiesEligibleClassStudentsOnly()
        {
            using var db = CreateDbContext();
            var (_, _, _, _, _, football, cls1, cls2) = await SeedAsync(db);
            var adminController = CreateAdminController(db);

            db.Students.AddRange(
                new Student { StudentId = 8001, AdmissionNumber = "ADM-8001", RollNumber = "01", StudentName = "Eligible Stu", ClassId = cls1.ClassId, Email = "stu8001@school.edu", IsDeleted = false },
                new Student { StudentId = 8002, AdmissionNumber = "ADM-8002", RollNumber = "02", StudentName = "Ineligible Stu", ClassId = cls2.ClassId, Email = "stu8002@school.edu", IsDeleted = false }
            );
            await db.SaveChangesAsync();

            var createOk = Assert.IsType<OkObjectResult>(await adminController.CreateEvent(new UpsertSportsEventDto
            {
                EventName = "MPL Cup",
                AcademicYear = "2026-27",
                EventType = "Tournament",
                SportId = football.SportId,
                CompetitionLevel = "Intra-School",
                ParticipantType = "Team",
                EventDate = DateTime.UtcNow.AddDays(7),
                StartTime = "09:00",
                EndTime = "13:00",
                Venue = "Main Ground",
                EligibleClasses = new List<string> { cls1.ClassName },
                GenderCategory = "Both",
                MaxParticipants = 4,
                RegistrationDeadline = DateTime.UtcNow.AddDays(4),
                EventStatus = "Upcoming"
            }));
            Assert.NotNull(createOk.Value);

            var openOk = Assert.IsType<OkObjectResult>(await adminController.CreateEvent(new UpsertSportsEventDto
            {
                EventName = "Annual Fun Run",
                AcademicYear = "2026-27",
                EventType = "Sports Day",
                SportId = football.SportId,
                CompetitionLevel = "Intra-School",
                ParticipantType = "Individual",
                EventDate = DateTime.UtcNow.AddDays(12),
                Venue = "Track",
                EligibleClasses = new List<string>(),
                GenderCategory = "Both",
                MaxParticipants = 100,
                EventStatus = "Upcoming"
            }));
            Assert.NotNull(openOk.Value);

            var circulars = await db.Circulars.OrderBy(c => c.CircularId).ToListAsync();
            Assert.Equal(2, circulars.Count);
            Assert.Equal("Sports Event: MPL Cup", circulars[0].Title);
            Assert.Equal("SPORTS", circulars[0].Category);
            Assert.Equal("Student", circulars[0].TargetAudience);
            Assert.Equal(cls1.ClassName, circulars[0].TargetClass);
            Assert.Equal(1, circulars[0].DeliveredCount);

            CommunicationController BuildStudentCommController(int userId, int studentId, string email)
            {
                var pMock = new Mock<IParentService>();
                pMock.Setup(p => p.GetStudentIdForUserAsync(userId)).ReturnsAsync(studentId);
                return new CommunicationController(db, pMock.Object)
                {
                    ControllerContext = new ControllerContext
                    {
                        HttpContext = new DefaultHttpContext
                        {
                            User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                            {
                                new Claim("id", userId.ToString()),
                                new Claim(ClaimTypes.Email, email),
                                new Claim(ClaimTypes.Role, "Student")
                            }, "TestAuth"))
                        }
                    }
                };
            }

            var eligibleStudentComm = BuildStudentCommController(8001, 8001, "stu8001@school.edu");
            var eligibleNotifOk = Assert.IsType<OkObjectResult>(await eligibleStudentComm.GetBroadcastNotifications(null, null));
            using var eligibleDoc = JsonDocument.Parse(JsonSerializer.Serialize(eligibleNotifOk.Value, CamelJson));
            Assert.Equal(2, eligibleDoc.RootElement.GetProperty("data").GetArrayLength());

            var ineligibleStudentComm = BuildStudentCommController(8002, 8002, "stu8002@school.edu");
            var ineligibleNotifOk = Assert.IsType<OkObjectResult>(await ineligibleStudentComm.GetBroadcastNotifications(null, null));
            using var ineligibleDoc = JsonDocument.Parse(JsonSerializer.Serialize(ineligibleNotifOk.Value, CamelJson));
            var ineligibleData = ineligibleDoc.RootElement.GetProperty("data");
            Assert.Equal(1, ineligibleData.GetArrayLength());
            Assert.Equal("Sports Event: Annual Fun Run", ineligibleData[0].GetProperty("title").GetString());
        }
    }
}
