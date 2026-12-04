using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.Sports;
using SMS.Api.Models.Sports;

namespace SMS.Api.Controllers.Sports
{
    [ApiController]
    [Route("api/sports")]
    [Route("api/v1/sports")]
    [Authorize]
    [Tags("Sports Management")]
    public class SportsController : ControllerBase
    {
        private readonly AppDbContext _context;

        public SportsController(AppDbContext context)
        {
            _context = context;
        }

        private string GetUserRole() =>
            User.FindFirst(ClaimTypes.Role)?.Value
            ?? User.FindFirst("role")?.Value
            ?? Request.Headers["X-User-Role"].FirstOrDefault()
            ?? "Staff";

        private string GetUserName() =>
            User.FindFirst(ClaimTypes.Name)?.Value
            ?? User.FindFirst("name")?.Value
            ?? User.FindFirst(ClaimTypes.Email)?.Value
            ?? "System";

        private bool IsFullSportsAdmin()
        {
            var r = GetUserRole().ToLowerInvariant();
            return r.Contains("superadmin") || r.Contains("super admin") || r == "admin" || r == "principal" || r.Contains("sports hod");
        }

        private bool IsCoachOrFaculty()
        {
            var r = GetUserRole().ToLowerInvariant();
            return IsFullSportsAdmin() || r.Contains("coach") || r == "teacher" || r == "staff";
        }

        private string? ResolveBranch(string? branch)
        {
            var b = !string.IsNullOrWhiteSpace(branch)
                ? branch.Trim()
                : Request.Headers["X-Branch-Id"].FirstOrDefault()?.Trim();
            if (string.IsNullOrWhiteSpace(b) || b.Equals("All", StringComparison.OrdinalIgnoreCase) || b.Equals("All Branches", StringComparison.OrdinalIgnoreCase))
                return null;
            return b;
        }

        private string? ResolveAcademicYear(string? ay)
        {
            var val = !string.IsNullOrWhiteSpace(ay)
                ? ay.Trim()
                : Request.Headers["X-Academic-Year-Id"].FirstOrDefault()?.Trim();
            if (string.IsNullOrWhiteSpace(val) || val.Equals("All", StringComparison.OrdinalIgnoreCase))
                return null;
            return val;
        }

        private static List<string> DeserializeList(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<string>();
            try
            {
                return JsonSerializer.Deserialize<List<string>>(json) ?? new List<string>();
            }
            catch
            {
                return json.Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => s.Trim()).ToList();
            }
        }

        private static string SerializeList(IEnumerable<string>? list) =>
            JsonSerializer.Serialize((list ?? Array.Empty<string>()).Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToList());

        private static int ParseTimeToMinutes(string? timeStr)
        {
            if (string.IsNullOrWhiteSpace(timeStr)) return -1;
            var clean = timeStr.Trim();
            if (DateTime.TryParseExact(clean, new[] { "hh:mm tt", "h:mm tt", "HH:mm", "H:mm" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt))
            {
                return dt.Hour * 60 + dt.Minute;
            }
            return -1;
        }

        private static bool TimesOverlap(string s1, string e1, string s2, string e2)
        {
            var aStart = ParseTimeToMinutes(s1);
            var aEnd = ParseTimeToMinutes(e1);
            var bStart = ParseTimeToMinutes(s2);
            var bEnd = ParseTimeToMinutes(e2);
            if (aStart < 0 || aEnd < 0 || bStart < 0 || bEnd < 0) return false;
            return aStart < bEnd && aEnd > bStart;
        }

        private static string ComputeEquipmentStatus(int total, int available)
        {
            if (available <= 0) return "Out of Stock";
            if (total > 0 && available <= Math.Max(2, (int)Math.Ceiling(total * 0.2))) return "Low Stock";
            return "Active";
        }

        // =========================================================
        // 1. LOOKUPS & IMAGE/CERTIFICATE UPLOAD
        // =========================================================

        [HttpGet("lookups")]
        public async Task<IActionResult> GetLookups([FromQuery] string? branch = null, [FromQuery] string? academicYear = null)
        {
            var bFilter = ResolveBranch(branch);

            var studentsQuery = _context.Students
                .AsNoTracking()
                .Include(s => s.ClassGrade)
                .Include(s => s.ClassSection)
                .Include(s => s.Branch)
                .Where(s => !s.IsDeleted && s.Status == "Active");

            if (!string.IsNullOrWhiteSpace(bFilter))
            {
                studentsQuery = studentsQuery.Where(s => s.Branch != null && s.Branch.BranchName == bFilter);
            }

            var students = await studentsQuery
                .OrderBy(s => s.StudentName)
                .Select(s => new
                {
                    studentId = s.StudentId,
                    admissionNumber = s.AdmissionNumber,
                    rollNumber = s.RollNumber,
                    studentName = s.StudentName,
                    gender = s.Gender,
                    dateOfBirth = s.DateOfBirth,
                    className = s.ClassGrade != null ? s.ClassGrade.ClassName : "",
                    sectionName = s.ClassSection != null ? s.ClassSection.SectionName : "",
                    branchName = s.Branch != null ? s.Branch.BranchName : "",
                    email = s.Email
                })
                .ToListAsync();

            var staff = await _context.Staff
                .AsNoTracking()
                .Where(s => s.IsActive != false)
                .OrderBy(s => s.FirstName)
                .Select(s => new
                {
                    staffId = s.StaffId,
                    employeeId = s.EmployeeId,
                    fullName = ((s.FirstName ?? "") + " " + (s.LastName ?? "")).Trim(),
                    department = s.Department,
                    designation = s.Designation,
                    qualification = s.Qualification,
                    phone = s.Phone,
                    email = s.Email,
                    employmentType = s.EmploymentType,
                    joiningDate = s.JoiningDate
                })
                .ToListAsync();

            var academicYears = await _context.AcademicYears
                .AsNoTracking()
                .Where(y => !y.IsDeleted && y.IsActive && !string.IsNullOrWhiteSpace(y.AcademicYearName))
                .OrderByDescending(y => y.IsCurrent)
                .ThenByDescending(y => y.AcademicYearName)
                .Select(y => y.AcademicYearName.Trim())
                .Distinct()
                .ToListAsync();

            var classes = await _context.Classes
                .AsNoTracking()
                .Where(c => c.Status == "Active" && !string.IsNullOrWhiteSpace(c.ClassName))
                .OrderBy(c => c.DisplayOrder ?? int.MaxValue)
                .ThenBy(c => c.ClassName)
                .Select(c => new { classId = c.ClassId, className = c.ClassName!.Trim() })
                .ToListAsync();

            var sections = await _context.ClassSections
                .AsNoTracking()
                .Where(s => s.Status == "Active" && !string.IsNullOrWhiteSpace(s.SectionName))
                .OrderBy(s => s.SectionName)
                .Select(s => new { sectionId = s.SectionId, sectionName = s.SectionName.Trim(), classId = s.ClassId })
                .ToListAsync();

            var branches = await _context.Branches
                .AsNoTracking()
                .Where(b => b.Status == "Active" && !string.IsNullOrWhiteSpace(b.BranchName))
                .OrderBy(b => b.BranchName)
                .Select(b => b.BranchName.Trim())
                .Distinct()
                .ToListAsync();

            return Ok(new
            {
                success = true,
                data = new
                {
                    students,
                    staff,
                    academicYears,
                    classes,
                    sections,
                    branches
                }
            });
        }

        [HttpPost("upload")]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> UploadSportsFile([FromForm] IFormFile file, [FromForm] string folder = "general")
        {
            if (!IsCoachOrFaculty()) return Forbid();
            if (file == null || file.Length == 0) return BadRequest(new { success = false, message = "No file uploaded." });
            if (file.Length > 10 * 1024 * 1024) return BadRequest(new { success = false, message = "File size must not exceed 10 MB." });

            var cleanFolder = new string((folder ?? "general").Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
            if (string.IsNullOrWhiteSpace(cleanFolder)) cleanFolder = "general";

            var ext = Path.GetExtension(file.FileName);
            var safeName = $"{Guid.NewGuid():N}{ext}";
            var relDir = Path.Combine("uploads", "sports", cleanFolder);
            var fullDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", relDir);
            Directory.CreateDirectory(fullDir);

            var fullPath = Path.Combine(fullDir, safeName);
            await using (var stream = new FileStream(fullPath, FileMode.Create))
            {
                await file.CopyToAsync(stream);
            }

            return Ok(new { success = true, url = $"/uploads/sports/{cleanFolder}/{safeName}" });
        }

        // =========================================================
        // 2. SPORTS DASHBOARD
        // =========================================================

        [HttpGet("dashboard")]
        public async Task<IActionResult> GetDashboard([FromQuery] string? academicYear = null, [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var sports = await _context.Sports.AsNoTracking().Where(s => !s.IsDeleted && (br == null || s.BranchName == null || s.BranchName == br)).ToListAsync();
            var registrations = await _context.SportsRegistrations.AsNoTracking()
                .Include(r => r.Student).ThenInclude(st => st.ClassGrade)
                .Include(r => r.Sport)
                .Where(r => !r.IsDeleted && (ay == null || r.AcademicYear == ay) && (br == null || r.BranchName == null || r.BranchName == br))
                .ToListAsync();
            var teams = await _context.SportsTeams.AsNoTracking()
                .Include(t => t.Sport)
                .Include(t => t.Members.Where(m => !m.IsDeleted))
                .Where(t => !t.IsDeleted && (ay == null || t.AcademicYear == ay) && (br == null || t.BranchName == null || t.BranchName == br))
                .ToListAsync();
            var coaches = await _context.CoachAssignments.AsNoTracking()
                .Where(c => !c.IsDeleted && c.Status == "Active" && (br == null || c.BranchName == null || c.BranchName == br))
                .ToListAsync();
            var events = await _context.SportsEvents.AsNoTracking()
                .Include(e => e.Sport)
                .Include(e => e.Participants.Where(p => !p.IsDeleted))
                .Where(e => !e.IsDeleted && (ay == null || e.AcademicYear == ay) && (br == null || e.BranchName == null || e.BranchName == br))
                .ToListAsync();
            var attendances = await _context.SportsAttendances.AsNoTracking()
                .Where(a => !a.IsDeleted && (ay == null || a.AcademicYear == ay) && (br == null || a.BranchName == null || a.BranchName == br))
                .ToListAsync();
            var achievements = await _context.SportsAchievements.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Student).ThenInclude(st => st.ClassGrade)
                .Include(a => a.Team)
                .Where(a => !a.IsDeleted && (ay == null || a.AcademicYear == ay) && (br == null || a.BranchName == null || a.BranchName == br))
                .ToListAsync();
            var equipment = await _context.SportsEquipments.AsNoTracking()
                .Where(e => !e.IsDeleted && (br == null || e.BranchName == null || e.BranchName == br))
                .ToListAsync();

            var approvedRegs = registrations.Where(r => r.RegistrationStatus == "Approved" || r.RegistrationStatus == "Pending").ToList();
            var presentCount = attendances.Count(a => a.AttendanceStatus == "Present" || a.AttendanceStatus == "Late");
            var attendancePct = attendances.Count > 0 ? Math.Round((double)presentCount * 100 / attendances.Count, 1) : 0;

            // Analytics
            var sportWiseParticipation = sports.Select(sp => new
            {
                sportId = sp.SportId,
                sportName = sp.SportName,
                count = registrations.Count(r => r.SportId == sp.SportId && r.RegistrationStatus != "Rejected")
            }).OrderByDescending(x => x.count).ToList();

            var classWiseParticipation = registrations
                .Where(r => r.RegistrationStatus != "Rejected")
                .GroupBy(r => r.Student?.ClassGrade?.ClassName ?? "Unassigned")
                .Select(g => new { className = g.Key, count = g.Select(x => x.StudentId).Distinct().Count() })
                .OrderBy(x => x.className)
                .ToList();

            var uniqueRegStudents = registrations
                .Where(r => r.RegistrationStatus != "Rejected" && r.Student != null)
                .GroupBy(r => r.StudentId)
                .Select(g => g.First().Student)
                .ToList();
            var boysCount = uniqueRegStudents.Count(s => (s.Gender ?? "").Equals("Male", StringComparison.OrdinalIgnoreCase) || (s.Gender ?? "").Equals("Boys", StringComparison.OrdinalIgnoreCase));
            var girlsCount = uniqueRegStudents.Count(s => (s.Gender ?? "").Equals("Female", StringComparison.OrdinalIgnoreCase) || (s.Gender ?? "").Equals("Girls", StringComparison.OrdinalIgnoreCase));

            var monthlyAttendance = attendances
                .GroupBy(a => new { a.AttendanceDate.Year, a.AttendanceDate.Month })
                .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
                .Select(g =>
                {
                    var tot = g.Count();
                    var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                    return new
                    {
                        month = new DateTime(g.Key.Year, g.Key.Month, 1).ToString("MMM yyyy", CultureInfo.InvariantCulture),
                        present = pres,
                        total = tot,
                        percentage = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                    };
                }).TakeLast(6).ToList();

            var eventParticipation = events
                .OrderByDescending(e => e.EventDate)
                .Take(8)
                .Select(e => new
                {
                    eventId = e.EventId,
                    eventName = e.EventName,
                    participants = e.Participants.Count,
                    maxParticipants = e.MaxParticipants
                }).ToList();

            var medalDistribution = new
            {
                gold = achievements.Count(a => a.MedalType == "Gold"),
                silver = achievements.Count(a => a.MedalType == "Silver"),
                bronze = achievements.Count(a => a.MedalType == "Bronze"),
                participation = achievements.Count(a => a.MedalType == "None")
            };

            var topStudents = achievements
                .GroupBy(a => a.StudentId)
                .Select(g => new
                {
                    studentId = g.Key,
                    studentName = g.First().Student?.StudentName ?? "Student",
                    className = g.First().Student?.ClassGrade?.ClassName ?? "",
                    totalAwards = g.Count(),
                    goldCount = g.Count(x => x.MedalType == "Gold"),
                    silverCount = g.Count(x => x.MedalType == "Silver"),
                    bronzeCount = g.Count(x => x.MedalType == "Bronze")
                })
                .OrderByDescending(x => x.goldCount * 3 + x.silverCount * 2 + x.bronzeCount + x.totalAwards)
                .Take(5)
                .ToList();

            var upcomingEvents = events
                .Where(e => e.EventStatus == "Upcoming" || e.EventStatus == "Ongoing")
                .OrderBy(e => e.EventDate)
                .Take(5)
                .Select(e => new
                {
                    e.EventId,
                    e.EventName,
                    sportName = e.Sport?.SportName ?? "",
                    e.EventDate,
                    e.StartTime,
                    e.Venue,
                    e.CompetitionLevel,
                    e.EventStatus,
                    participantsCount = e.Participants.Count
                }).ToList();

            var recentAchievements = achievements
                .OrderByDescending(a => a.AchievementDate)
                .Take(5)
                .Select(a => new
                {
                    a.AchievementId,
                    a.AchievementTitle,
                    studentName = a.Student?.StudentName ?? "",
                    sportName = a.Sport?.SportName ?? "",
                    a.MedalType,
                    a.Position,
                    a.CompetitionLevel,
                    a.AchievementDate
                }).ToList();

            var topTeams = teams
                .Select(t => new
                {
                    t.TeamId,
                    t.TeamName,
                    sportName = t.Sport?.SportName ?? "",
                    membersCount = t.Members.Count,
                    achievementsCount = achievements.Count(a => a.TeamId == t.TeamId)
                })
                .OrderByDescending(x => x.achievementsCount).ThenByDescending(x => x.membersCount)
                .Take(5)
                .ToList();

            var equipmentSummary = new
            {
                totalItems = equipment.Count,
                totalUnits = equipment.Sum(e => e.TotalQuantity),
                availableUnits = equipment.Sum(e => e.AvailableQuantity),
                damagedUnits = equipment.Sum(e => e.DamagedQuantity),
                lowStockItems = equipment.Where(e => e.Status == "Low Stock" || e.Status == "Out of Stock")
                    .Select(e => new { e.EquipmentId, e.EquipmentName, e.AvailableQuantity, e.TotalQuantity, e.Status })
                    .Take(5).ToList()
            };

            var recentActivities = registrations
                .OrderByDescending(r => r.CreatedAt)
                .Take(6)
                .Select(r => new
                {
                    type = "Registration",
                    title = $"{r.Student?.StudentName ?? "Student"} registered for {r.Sport?.SportName ?? "Sport"}",
                    status = r.RegistrationStatus,
                    date = r.CreatedAt
                }).ToList();

            return Ok(new
            {
                success = true,
                data = new
                {
                    summary = new
                    {
                        totalSports = sports.Count(s => s.Status == "Active"),
                        registeredStudents = approvedRegs.Select(r => r.StudentId).Distinct().Count(),
                        activeTeams = teams.Count(t => t.TeamStatus == "Active"),
                        totalCoaches = coaches.Count,
                        upcomingEvents = events.Count(e => e.EventStatus == "Upcoming" || e.EventStatus == "Ongoing"),
                        completedEvents = events.Count(e => e.EventStatus == "Completed"),
                        attendancePercentage = attendancePct,
                        totalAchievements = achievements.Count
                    },
                    analytics = new
                    {
                        sportWiseParticipation,
                        classWiseParticipation,
                        genderSplit = new { boys = boysCount, girls = girlsCount, other = Math.Max(0, uniqueRegStudents.Count - boysCount - girlsCount) },
                        monthlyAttendance,
                        eventParticipation,
                        medalDistribution,
                        topStudents
                    },
                    sections = new
                    {
                        upcomingEvents,
                        recentActivities,
                        recentAchievements,
                        topTeams,
                        equipmentSummary
                    }
                }
            });
        }

        // =========================================================
        // 3. SPORTS MASTER CRUD
        // =========================================================

        [HttpGet("disciplines")]
        public async Task<IActionResult> GetDisciplines(
            [FromQuery] string? search = null,
            [FromQuery] string? category = null,
            [FromQuery] string? type = null,
            [FromQuery] string? status = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var br = ResolveBranch(branch);
            var query = _context.Sports.AsNoTracking().Where(s => !s.IsDeleted);
            if (br != null) query = query.Where(s => s.BranchName == null || s.BranchName == br);
            if (!string.IsNullOrWhiteSpace(category) && category != "All") query = query.Where(s => s.SportCategory == category);
            if (!string.IsNullOrWhiteSpace(type) && type != "All") query = query.Where(s => s.SportType == type);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(s => s.Status == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(s => s.SportName.ToLower().Contains(q) || s.SportCode.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderBy(s => s.SportName)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();

            var sportIds = list.Select(s => s.SportId).ToList();
            var regCounts = await _context.SportsRegistrations.AsNoTracking()
                .Where(r => !r.IsDeleted && sportIds.Contains(r.SportId) && r.RegistrationStatus != "Rejected")
                .GroupBy(r => r.SportId)
                .Select(g => new { SportId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.SportId, x => x.Count);
            var teamCounts = await _context.SportsTeams.AsNoTracking()
                .Where(t => !t.IsDeleted && sportIds.Contains(t.SportId))
                .GroupBy(t => t.SportId)
                .Select(g => new { SportId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.SportId, x => x.Count);

            var data = list.Select(s => new SportDto
            {
                SportId = s.SportId,
                SportCode = s.SportCode,
                SportName = s.SportName,
                SportCategory = s.SportCategory,
                SportType = s.SportType,
                Description = s.Description,
                MinPlayers = s.MinPlayers,
                MaxPlayers = s.MaxPlayers,
                GenderEligibility = s.GenderEligibility,
                AgeGroup = s.AgeGroup,
                RequiredEquipment = DeserializeList(s.RequiredEquipmentJson),
                ImageUrl = s.ImageUrl,
                Status = s.Status,
                BranchName = s.BranchName,
                RegisteredCount = regCounts.GetValueOrDefault(s.SportId, 0),
                TeamCount = teamCounts.GetValueOrDefault(s.SportId, 0),
                CreatedAt = s.CreatedAt
            }).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpPost("disciplines/seed-defaults")]
        public async Task<IActionResult> SeedDefaultSports([FromQuery] string? branch = null)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var br = ResolveBranch(branch);
            var samples = new[]
            {
                new { Code = "SPT-CRK", Name = "Cricket", Cat = "Team", Type = "Outdoor", Min = 11, Max = 16, Eq = new[] { "Cricket Bat", "Leather Ball", "Stumps", "Pads & Gloves" } },
                new { Code = "SPT-FTB", Name = "Football", Cat = "Team", Type = "Outdoor", Min = 11, Max = 18, Eq = new[] { "Football (Size 5)", "Cones", "Goal Nets", "Shin Guards" } },
                new { Code = "SPT-BKB", Name = "Basketball", Cat = "Team", Type = "Outdoor", Min = 5, Max = 12, Eq = new[] { "Basketball (Size 7)", "Whistle", "Scoreboard" } },
                new { Code = "SPT-VLB", Name = "Volleyball", Cat = "Team", Type = "Outdoor", Min = 6, Max = 12, Eq = new[] { "Volleyball", "Volleyball Net", "Knee Pads" } },
                new { Code = "SPT-KBD", Name = "Kabaddi", Cat = "Team", Type = "Outdoor", Min = 7, Max = 12, Eq = new[] { "Kabaddi Mats", "Stopwatch" } },
                new { Code = "SPT-KHK", Name = "Kho-Kho", Cat = "Team", Type = "Outdoor", Min = 9, Max = 12, Eq = new[] { "Kho-Kho Poles", "Stopwatch" } },
                new { Code = "SPT-BDM", Name = "Badminton", Cat = "Individual", Type = "Indoor", Min = 1, Max = 4, Eq = new[] { "Badminton Racquets", "Shuttlecocks", "Badminton Net" } },
                new { Code = "SPT-ATH", Name = "Athletics", Cat = "Individual", Type = "Outdoor", Min = 1, Max = 30, Eq = new[] { "Stopwatch", "Relay Batons", "Starting Blocks", "Measuring Tape" } },
                new { Code = "SPT-CHS", Name = "Chess", Cat = "Individual", Type = "Indoor", Min = 1, Max = 4, Eq = new[] { "Chess Board", "Chess Clock" } },
                new { Code = "SPT-SWM", Name = "Swimming", Cat = "Individual", Type = "Outdoor", Min = 1, Max = 10, Eq = new[] { "Kickboards", "Swimming Goggles", "Stopwatch" } },
                new { Code = "SPT-TT", Name = "Table Tennis", Cat = "Individual", Type = "Indoor", Min = 1, Max = 4, Eq = new[] { "TT Paddles", "TT Balls", "TT Table & Net" } },
            };

            var existingCodes = await _context.Sports.Where(s => !s.IsDeleted).Select(s => s.SportCode.ToUpper()).ToListAsync();
            int added = 0;
            foreach (var sp in samples)
            {
                if (existingCodes.Contains(sp.Code)) continue;
                _context.Sports.Add(new Sport
                {
                    SportCode = sp.Code,
                    SportName = sp.Name,
                    SportCategory = sp.Cat,
                    SportType = sp.Type,
                    MinPlayers = sp.Min,
                    MaxPlayers = sp.Max,
                    GenderEligibility = "Both",
                    AgeGroup = "Under-14 / Under-17",
                    RequiredEquipmentJson = SerializeList(sp.Eq),
                    Status = "Active",
                    BranchName = br,
                    CreatedBy = GetUserName(),
                    CreatedAt = DateTime.UtcNow
                });
                added++;
            }
            if (added > 0) await _context.SaveChangesAsync();
            return Ok(new { success = true, added, message = added > 0 ? $"Added {added} standard sports." : "Standard sports already exist." });
        }

        [HttpPost("disciplines")]
        public async Task<IActionResult> CreateDiscipline([FromBody] UpsertSportDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var code = dto.SportCode.Trim().ToUpperInvariant();
            var exists = await _context.Sports.AnyAsync(s => !s.IsDeleted && s.SportCode.ToUpper() == code);
            if (exists) return Conflict(new { success = false, message = $"Sport Code '{code}' already exists." });

            var entity = new Sport
            {
                SportCode = code,
                SportName = dto.SportName.Trim(),
                SportCategory = dto.SportCategory,
                SportType = dto.SportType,
                Description = dto.Description?.Trim(),
                MinPlayers = Math.Max(1, dto.MinPlayers),
                MaxPlayers = Math.Max(Math.Max(1, dto.MinPlayers), dto.MaxPlayers),
                GenderEligibility = dto.GenderEligibility,
                AgeGroup = dto.AgeGroup?.Trim(),
                RequiredEquipmentJson = SerializeList(dto.RequiredEquipment),
                ImageUrl = dto.ImageUrl,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.Sports.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Sport created successfully." });
        }

        [HttpPut("disciplines/{id:int}")]
        public async Task<IActionResult> UpdateDiscipline(int id, [FromBody] UpsertSportDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == id && !s.IsDeleted);
            if (entity == null) return NotFound(new { success = false, message = "Sport not found." });

            var code = dto.SportCode.Trim().ToUpperInvariant();
            var duplicate = await _context.Sports.AnyAsync(s => !s.IsDeleted && s.SportId != id && s.SportCode.ToUpper() == code);
            if (duplicate) return Conflict(new { success = false, message = $"Sport Code '{code}' already exists." });

            entity.SportCode = code;
            entity.SportName = dto.SportName.Trim();
            entity.SportCategory = dto.SportCategory;
            entity.SportType = dto.SportType;
            entity.Description = dto.Description?.Trim();
            entity.MinPlayers = Math.Max(1, dto.MinPlayers);
            entity.MaxPlayers = Math.Max(entity.MinPlayers, dto.MaxPlayers);
            entity.GenderEligibility = dto.GenderEligibility;
            entity.AgeGroup = dto.AgeGroup?.Trim();
            entity.RequiredEquipmentJson = SerializeList(dto.RequiredEquipment);
            entity.ImageUrl = dto.ImageUrl;
            entity.Status = dto.Status;
            entity.BranchName = ResolveBranch(dto.BranchName) ?? entity.BranchName;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Sport updated successfully." });
        }

        [HttpDelete("disciplines/{id:int}")]
        public async Task<IActionResult> DeleteDiscipline(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == id && !s.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Sport deleted successfully." });
        }

        // =========================================================
        // 4. COACH & FACULTY MANAGEMENT
        // =========================================================

        [HttpGet("coaches")]
        public async Task<IActionResult> GetCoaches([FromQuery] string? search = null, [FromQuery] string? status = null, [FromQuery] string? branch = null)
        {
            var br = ResolveBranch(branch);
            var query = _context.CoachAssignments.AsNoTracking().Where(c => !c.IsDeleted);
            if (br != null) query = query.Where(c => c.BranchName == null || c.BranchName == br);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(c => c.Status == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(c => c.CoachName.ToLower().Contains(q) || c.Designation.ToLower().Contains(q) || (c.EmployeeId != null && c.EmployeeId.ToLower().Contains(q)));
            }

            var list = await query.OrderBy(c => c.CoachName).ToListAsync();
            var coachIds = list.Select(c => c.CoachId).ToList();

            var teams = await _context.SportsTeams.AsNoTracking()
                .Where(t => !t.IsDeleted && t.AssignedCoachId.HasValue && coachIds.Contains(t.AssignedCoachId.Value))
                .ToListAsync();
            var timetableCounts = await _context.SportsTimetables.AsNoTracking()
                .Where(tt => !tt.IsDeleted && tt.Status == "Active" && tt.CoachId.HasValue && coachIds.Contains(tt.CoachId.Value))
                .GroupBy(tt => tt.CoachId!.Value)
                .Select(g => new { CoachId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.CoachId, x => x.Count);

            var data = list.Select(c =>
            {
                var assignedTeams = teams.Where(t => t.AssignedCoachId == c.CoachId).ToList();
                return new CoachDto
                {
                    CoachId = c.CoachId,
                    CoachCode = c.CoachCode,
                    StaffId = c.StaffId,
                    EmployeeId = c.EmployeeId,
                    CoachName = c.CoachName,
                    Department = c.Department,
                    Designation = c.Designation,
                    SportSpecialization = DeserializeList(c.SportSpecializationJson),
                    Qualification = c.Qualification,
                    Experience = c.Experience,
                    ContactNumber = c.ContactNumber,
                    Email = c.Email,
                    AssignedClasses = DeserializeList(c.AssignedClassesJson),
                    AssignedTeams = assignedTeams.Select(t => t.TeamName).ToList(),
                    EmploymentType = c.EmploymentType,
                    JoiningDate = c.JoiningDate,
                    Status = c.Status,
                    BranchName = c.BranchName,
                    WeeklySessionsCount = timetableCounts.GetValueOrDefault(c.CoachId, 0),
                    ActiveTeamsCount = assignedTeams.Count(t => t.TeamStatus == "Active")
                };
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("coaches")]
        public async Task<IActionResult> CreateCoach([FromBody] UpsertCoachDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            if (dto.StaffId.HasValue)
            {
                var alreadyCoach = await _context.CoachAssignments.AnyAsync(c => !c.IsDeleted && c.StaffId == dto.StaffId.Value);
                if (alreadyCoach) return Conflict(new { success = false, message = "This staff member is already assigned in Coach & Faculty." });
            }

            var code = $"COACH-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}";
            var entity = new CoachAssignment
            {
                CoachCode = code,
                StaffId = dto.StaffId,
                EmployeeId = dto.EmployeeId?.Trim(),
                CoachName = dto.CoachName.Trim(),
                Department = string.IsNullOrWhiteSpace(dto.Department) ? "Physical Education & Sports Department" : dto.Department.Trim(),
                Designation = string.IsNullOrWhiteSpace(dto.Designation) ? "Sports Coach" : dto.Designation.Trim(),
                SportSpecializationJson = SerializeList(dto.SportSpecialization),
                Qualification = dto.Qualification?.Trim(),
                Experience = dto.Experience?.Trim(),
                ContactNumber = dto.ContactNumber?.Trim(),
                Email = dto.Email?.Trim(),
                AssignedClassesJson = SerializeList(dto.AssignedClasses),
                EmploymentType = string.IsNullOrWhiteSpace(dto.EmploymentType) ? "Permanent" : dto.EmploymentType,
                JoiningDate = dto.JoiningDate,
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.CoachAssignments.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Coach assigned successfully." });
        }

        [HttpPut("coaches/{id:int}")]
        public async Task<IActionResult> UpdateCoach(int id, [FromBody] UpsertCoachDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.CoachAssignments.FirstOrDefaultAsync(c => c.CoachId == id && !c.IsDeleted);
            if (entity == null) return NotFound();

            if (dto.StaffId.HasValue)
            {
                var conflict = await _context.CoachAssignments.AnyAsync(c => !c.IsDeleted && c.CoachId != id && c.StaffId == dto.StaffId.Value);
                if (conflict) return Conflict(new { success = false, message = "Another coach profile already references this staff record." });
            }

            entity.StaffId = dto.StaffId;
            entity.EmployeeId = dto.EmployeeId?.Trim();
            entity.CoachName = dto.CoachName.Trim();
            entity.Department = dto.Department;
            entity.Designation = dto.Designation;
            entity.SportSpecializationJson = SerializeList(dto.SportSpecialization);
            entity.Qualification = dto.Qualification?.Trim();
            entity.Experience = dto.Experience?.Trim();
            entity.ContactNumber = dto.ContactNumber?.Trim();
            entity.Email = dto.Email?.Trim();
            entity.AssignedClassesJson = SerializeList(dto.AssignedClasses);
            entity.EmploymentType = dto.EmploymentType;
            entity.JoiningDate = dto.JoiningDate;
            entity.Status = dto.Status;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Coach updated successfully." });
        }

        [HttpDelete("coaches/{id:int}")]
        public async Task<IActionResult> DeleteCoach(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.CoachAssignments.FirstOrDefaultAsync(c => c.CoachId == id && !c.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Coach assignment removed." });
        }

        [HttpGet("coaches/{id:int}/workload")]
        public async Task<IActionResult> GetCoachWorkload(int id)
        {
            var coach = await _context.CoachAssignments.AsNoTracking().FirstOrDefaultAsync(c => c.CoachId == id && !c.IsDeleted);
            if (coach == null) return NotFound();
            var teams = await _context.SportsTeams.AsNoTracking().Include(t => t.Sport).Where(t => !t.IsDeleted && t.AssignedCoachId == id).Select(t => new { t.TeamId, t.TeamName, sportName = t.Sport.SportName, t.TeamStatus }).ToListAsync();
            var sessions = await _context.SportsTimetables.AsNoTracking().Include(tt => tt.Sport).Where(tt => !tt.IsDeleted && tt.CoachId == id).Select(tt => new { tt.TimetableId, sportName = tt.Sport.SportName, tt.DayOfWeek, tt.StartTime, tt.EndTime, tt.GroundVenue, tt.ClassName, tt.SectionName }).ToListAsync();
            var events = await _context.SportsEvents.AsNoTracking().Include(e => e.Sport).Where(e => !e.IsDeleted && e.AssignedCoachId == id).Select(e => new { e.EventId, e.EventName, e.EventDate, e.EventStatus }).ToListAsync();
            return Ok(new { success = true, data = new { coachName = coach.CoachName, teams, sessions, events } });
        }

        // =========================================================
        // 5. STUDENT SPORTS REGISTRATION
        // =========================================================

        [HttpGet("registrations")]
        public async Task<IActionResult> GetRegistrations(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? section = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsRegistrations
                .AsNoTracking()
                .Include(r => r.Student).ThenInclude(st => st.ClassGrade)
                .Include(r => r.Student).ThenInclude(st => st.ClassSection)
                .Include(r => r.Sport)
                .Include(r => r.AssignedCoach)
                .Where(r => !r.IsDeleted);

            if (ay != null) query = query.Where(r => r.AcademicYear == ay);
            if (br != null) query = query.Where(r => r.BranchName == null || r.BranchName == br);
            if (sportId.HasValue) query = query.Where(r => r.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(r => r.RegistrationStatus == status);
            if (!string.IsNullOrWhiteSpace(className) && className != "All")
                query = query.Where(r => r.Student.ClassGrade != null && r.Student.ClassGrade.ClassName == className);
            if (!string.IsNullOrWhiteSpace(section) && section != "All")
                query = query.Where(r => r.Student.ClassSection != null && r.Student.ClassSection.SectionName == section);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(r =>
                    r.RegistrationCode.ToLower().Contains(q) ||
                    r.Student.StudentName.ToLower().Contains(q) ||
                    r.Student.AdmissionNumber.ToLower().Contains(q) ||
                    r.Sport.SportName.ToLower().Contains(q));
            }

            var total = await query.CountAsync();
            var list = await query.OrderByDescending(r => r.CreatedAt)
                .Skip(Math.Max(0, (page - 1) * pageSize))
                .Take(Math.Clamp(pageSize, 1, 200))
                .ToListAsync();

            var data = list.Select(r => new RegistrationDto
            {
                RegistrationId = r.RegistrationId,
                RegistrationCode = r.RegistrationCode,
                AcademicYear = r.AcademicYear,
                StudentId = r.StudentId,
                AdmissionNumber = r.Student?.AdmissionNumber ?? "",
                StudentName = r.Student?.StudentName ?? "",
                ClassName = r.Student?.ClassGrade?.ClassName ?? "",
                SectionName = r.Student?.ClassSection?.SectionName ?? "",
                Gender = r.Student?.Gender,
                DateOfBirth = r.Student?.DateOfBirth,
                SportId = r.SportId,
                SportName = r.Sport?.SportName ?? "",
                RegistrationDate = r.RegistrationDate,
                ParticipationCategory = r.ParticipationCategory,
                SkillLevel = r.SkillLevel,
                PreviousExperience = r.PreviousExperience,
                PreviousAchievements = r.PreviousAchievements,
                MedicalFitnessStatus = r.MedicalFitnessStatus,
                ParentConsent = r.ParentConsent,
                AssignedCoachId = r.AssignedCoachId,
                AssignedCoachName = r.AssignedCoach?.CoachName,
                RegistrationStatus = r.RegistrationStatus,
                Remarks = r.Remarks,
                BranchName = r.BranchName
            }).ToList();

            return Ok(new { success = true, data, total });
        }

        [HttpGet("registrations/student/{studentId:int}")]
        public async Task<IActionResult> GetStudentSportsHistory(int studentId)
        {
            var regs = await _context.SportsRegistrations.AsNoTracking()
                .Include(r => r.Sport)
                .Include(r => r.AssignedCoach)
                .Where(r => !r.IsDeleted && r.StudentId == studentId)
                .OrderByDescending(r => r.RegistrationDate)
                .Select(r => new
                {
                    r.RegistrationId,
                    r.RegistrationCode,
                    r.AcademicYear,
                    sportName = r.Sport.SportName,
                    r.SkillLevel,
                    r.RegistrationStatus,
                    coachName = r.AssignedCoach != null ? r.AssignedCoach.CoachName : null,
                    r.RegistrationDate
                }).ToListAsync();

            var achievements = await _context.SportsAchievements.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Event)
                .Where(a => !a.IsDeleted && a.StudentId == studentId)
                .OrderByDescending(a => a.AchievementDate)
                .Select(a => new
                {
                    a.AchievementId,
                    a.AchievementTitle,
                    sportName = a.Sport.SportName,
                    eventName = a.Event != null ? a.Event.EventName : "",
                    a.MedalType,
                    a.Position,
                    a.CompetitionLevel,
                    a.AchievementDate
                }).ToListAsync();

            return Ok(new { success = true, data = new { registrations = regs, achievements } });
        }

        [HttpPost("registrations")]
        public async Task<IActionResult> CreateRegistration([FromBody] UpsertRegistrationDto dto)
        {
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var roleLower = GetUserRole().ToLowerInvariant();
            var isStudentOrParent = roleLower == "student" || roleLower == "parent";
            if (!IsCoachOrFaculty() && !isStudentOrParent) return Forbid();

            var student = await _context.Students.FirstOrDefaultAsync(s => s.StudentId == dto.StudentId && !s.IsDeleted);
            if (student == null) return BadRequest(new { success = false, message = "Selected student does not exist." });
            var sport = await _context.Sports.FirstOrDefaultAsync(sp => sp.SportId == dto.SportId && !sp.IsDeleted);
            if (sport == null) return BadRequest(new { success = false, message = "Selected sport does not exist." });

            var duplicate = await _context.SportsRegistrations.AnyAsync(r =>
                !r.IsDeleted && r.StudentId == dto.StudentId && r.SportId == dto.SportId && r.AcademicYear == dto.AcademicYear.Trim());
            if (duplicate) return Conflict(new { success = false, message = $"{student.StudentName} is already registered for {sport.SportName} in {dto.AcademicYear}." });

            var status = isStudentOrParent ? "Pending" : (string.IsNullOrWhiteSpace(dto.RegistrationStatus) ? "Pending" : dto.RegistrationStatus);
            var code = $"SREG-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(1000, 9999)}";
            var entity = new SportsRegistration
            {
                RegistrationCode = code,
                AcademicYear = dto.AcademicYear.Trim(),
                StudentId = dto.StudentId,
                SportId = dto.SportId,
                RegistrationDate = dto.RegistrationDate ?? DateTime.UtcNow,
                ParticipationCategory = dto.ParticipationCategory?.Trim(),
                SkillLevel = dto.SkillLevel,
                PreviousExperience = dto.PreviousExperience?.Trim(),
                PreviousAchievements = dto.PreviousAchievements?.Trim(),
                MedicalFitnessStatus = dto.MedicalFitnessStatus,
                ParentConsent = dto.ParentConsent,
                AssignedCoachId = dto.AssignedCoachId,
                RegistrationStatus = status,
                Remarks = dto.Remarks?.Trim(),
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsRegistrations.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Student sports registration submitted." });
        }

        [HttpPut("registrations/{id:int}")]
        public async Task<IActionResult> UpdateRegistration(int id, [FromBody] UpsertRegistrationDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();

            var duplicate = await _context.SportsRegistrations.AnyAsync(r =>
                !r.IsDeleted && r.RegistrationId != id && r.StudentId == dto.StudentId && r.SportId == dto.SportId && r.AcademicYear == dto.AcademicYear.Trim());
            if (duplicate) return Conflict(new { success = false, message = "Duplicate registration exists for this student, sport, and academic year." });

            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.StudentId = dto.StudentId;
            entity.SportId = dto.SportId;
            entity.ParticipationCategory = dto.ParticipationCategory?.Trim();
            entity.SkillLevel = dto.SkillLevel;
            entity.PreviousExperience = dto.PreviousExperience?.Trim();
            entity.PreviousAchievements = dto.PreviousAchievements?.Trim();
            entity.MedicalFitnessStatus = dto.MedicalFitnessStatus;
            entity.ParentConsent = dto.ParentConsent;
            entity.AssignedCoachId = dto.AssignedCoachId;
            entity.RegistrationStatus = dto.RegistrationStatus;
            entity.Remarks = dto.Remarks?.Trim();
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Registration updated." });
        }

        [HttpPatch("registrations/{id:int}/status")]
        public async Task<IActionResult> UpdateRegistrationStatus(int id, [FromBody] UpdateRegistrationStatusDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();

            entity.RegistrationStatus = dto.Status;
            if (dto.AssignedCoachId.HasValue) entity.AssignedCoachId = dto.AssignedCoachId;
            if (dto.Remarks != null) entity.Remarks = dto.Remarks;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = $"Registration marked as {dto.Status}." });
        }

        [HttpDelete("registrations/{id:int}")]
        public async Task<IActionResult> DeleteRegistration(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsRegistrations.FirstOrDefaultAsync(r => r.RegistrationId == id && !r.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Registration deleted." });
        }

        // =========================================================
        // 6. TEAM MANAGEMENT
        // =========================================================

        [HttpGet("teams")]
        public async Task<IActionResult> GetTeams(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsTeams
                .AsNoTracking()
                .Include(t => t.Sport)
                .Include(t => t.AssignedCoach)
                .Include(t => t.CaptainStudent)
                .Include(t => t.ViceCaptainStudent)
                .Include(t => t.Members.Where(m => !m.IsDeleted))
                    .ThenInclude(m => m.Student).ThenInclude(st => st.ClassGrade)
                .Include(t => t.Members.Where(m => !m.IsDeleted))
                    .ThenInclude(m => m.Student).ThenInclude(st => st.ClassSection)
                .Where(t => !t.IsDeleted);

            if (ay != null) query = query.Where(t => t.AcademicYear == ay);
            if (br != null) query = query.Where(t => t.BranchName == null || t.BranchName == br);
            if (sportId.HasValue) query = query.Where(t => t.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(t => t.TeamStatus == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(t => t.TeamName.ToLower().Contains(q) || t.Sport.SportName.ToLower().Contains(q));
            }

            var list = await query.OrderByDescending(t => t.CreatedAt).ToListAsync();
            var teamIds = list.Select(t => t.TeamId).ToList();
            var achCounts = await _context.SportsAchievements.AsNoTracking()
                .Where(a => !a.IsDeleted && a.TeamId.HasValue && teamIds.Contains(a.TeamId.Value))
                .GroupBy(a => a.TeamId!.Value)
                .Select(g => new { TeamId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.TeamId, x => x.Count);

            var data = list.Select(t => new TeamDto
            {
                TeamId = t.TeamId,
                TeamCode = t.TeamCode,
                TeamName = t.TeamName,
                AcademicYear = t.AcademicYear,
                SportId = t.SportId,
                SportName = t.Sport?.SportName ?? "",
                TeamCategory = t.TeamCategory,
                ClassGroup = t.ClassGroup,
                Section = t.Section,
                AgeCategory = t.AgeCategory,
                CaptainStudentId = t.CaptainStudentId,
                CaptainName = t.CaptainStudent?.StudentName,
                ViceCaptainStudentId = t.ViceCaptainStudentId,
                ViceCaptainName = t.ViceCaptainStudent?.StudentName,
                AssignedCoachId = t.AssignedCoachId,
                AssignedCoachName = t.AssignedCoach?.CoachName,
                MaxTeamSize = t.MaxTeamSize,
                FormationDate = t.FormationDate,
                TeamStatus = t.TeamStatus,
                BranchName = t.BranchName,
                MembersCount = t.Members.Count,
                AchievementsCount = achCounts.GetValueOrDefault(t.TeamId, 0),
                Members = t.Members.Select(m => new TeamMemberDto
                {
                    TeamMemberId = m.TeamMemberId,
                    StudentId = m.StudentId,
                    AdmissionNumber = m.Student?.AdmissionNumber ?? "",
                    StudentName = m.Student?.StudentName ?? "",
                    ClassName = m.Student?.ClassGrade?.ClassName ?? "",
                    SectionName = m.Student?.ClassSection?.SectionName ?? "",
                    Gender = m.Student?.Gender,
                    Position = m.Position,
                    JerseyNumber = m.JerseyNumber,
                    MemberRole = t.CaptainStudentId == m.StudentId ? "Captain" : t.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : m.MemberRole,
                    FitnessStatus = m.FitnessStatus,
                    JoinedDate = m.JoinedDate
                }).ToList()
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("teams")]
        public async Task<IActionResult> CreateTeam([FromBody] UpsertTeamDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var sport = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == dto.SportId && !s.IsDeleted);
            if (sport == null) return BadRequest(new { success = false, message = "Selected sport does not exist." });

            var maxLimit = dto.MaxTeamSize > 0 ? Math.Min(dto.MaxTeamSize, Math.Max(sport.MaxPlayers, dto.MaxTeamSize)) : sport.MaxPlayers;
            if (sport.MaxPlayers > 0 && dto.MaxTeamSize > sport.MaxPlayers)
            {
                return BadRequest(new { success = false, message = $"Maximum team size ({dto.MaxTeamSize}) exceeds Sports Master limit ({sport.MaxPlayers}) for {sport.SportName}." });
            }

            if (dto.Members != null && dto.Members.Count > maxLimit)
            {
                return BadRequest(new { success = false, message = $"Selected members ({dto.Members.Count}) exceed max team size ({maxLimit})." });
            }

            await using var tx = await _context.Database.BeginTransactionAsync();
            var team = new SportsTeam
            {
                TeamCode = $"TEAM-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                TeamName = dto.TeamName.Trim(),
                AcademicYear = dto.AcademicYear.Trim(),
                SportId = dto.SportId,
                TeamCategory = dto.TeamCategory,
                ClassGroup = dto.ClassGroup?.Trim(),
                Section = dto.Section?.Trim(),
                AgeCategory = dto.AgeCategory?.Trim(),
                CaptainStudentId = dto.CaptainStudentId,
                ViceCaptainStudentId = dto.ViceCaptainStudentId,
                AssignedCoachId = dto.AssignedCoachId,
                MaxTeamSize = maxLimit,
                FormationDate = dto.FormationDate ?? DateTime.UtcNow,
                TeamStatus = dto.TeamStatus,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsTeams.Add(team);
            await _context.SaveChangesAsync();

            if (dto.Members != null && dto.Members.Count > 0)
            {
                foreach (var m in dto.Members.GroupBy(x => x.StudentId).Select(g => g.First()))
                {
                    _context.SportsTeamMembers.Add(new SportsTeamMember
                    {
                        TeamId = team.TeamId,
                        StudentId = m.StudentId,
                        Position = m.Position?.Trim() ?? "Player",
                        JerseyNumber = m.JerseyNumber?.Trim(),
                        MemberRole = team.CaptainStudentId == m.StudentId ? "Captain" : team.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : m.MemberRole,
                        FitnessStatus = m.FitnessStatus,
                        JoinedDate = DateTime.UtcNow,
                        Status = "Active"
                    });
                }
                await _context.SaveChangesAsync();
            }

            await tx.CommitAsync();
            return Ok(new { success = true, data = team, message = "Team created successfully." });
        }

        [HttpPut("teams/{id:int}")]
        public async Task<IActionResult> UpdateTeam(int id, [FromBody] UpsertTeamDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            var team = await _context.SportsTeams.Include(t => t.Members.Where(m => !m.IsDeleted)).FirstOrDefaultAsync(t => t.TeamId == id && !t.IsDeleted);
            if (team == null) return NotFound();

            var sport = await _context.Sports.FirstOrDefaultAsync(s => s.SportId == dto.SportId && !s.IsDeleted);
            if (sport != null && sport.MaxPlayers > 0 && dto.MaxTeamSize > sport.MaxPlayers)
            {
                return BadRequest(new { success = false, message = $"Max team size ({dto.MaxTeamSize}) cannot exceed Sports Master limit ({sport.MaxPlayers}) for {sport.SportName}." });
            }

            team.TeamName = dto.TeamName.Trim();
            team.AcademicYear = dto.AcademicYear.Trim();
            team.SportId = dto.SportId;
            team.TeamCategory = dto.TeamCategory;
            team.ClassGroup = dto.ClassGroup?.Trim();
            team.Section = dto.Section?.Trim();
            team.AgeCategory = dto.AgeCategory?.Trim();
            team.CaptainStudentId = dto.CaptainStudentId;
            team.ViceCaptainStudentId = dto.ViceCaptainStudentId;
            team.AssignedCoachId = dto.AssignedCoachId;
            team.MaxTeamSize = dto.MaxTeamSize > 0 ? dto.MaxTeamSize : team.MaxTeamSize;
            if (dto.FormationDate.HasValue) team.FormationDate = dto.FormationDate.Value;
            team.TeamStatus = dto.TeamStatus;
            team.UpdatedBy = GetUserName();
            team.UpdatedAt = DateTime.UtcNow;

            if (dto.Members != null)
            {
                if (dto.Members.Count > team.MaxTeamSize)
                    return BadRequest(new { success = false, message = $"Members count ({dto.Members.Count}) exceeds max team size ({team.MaxTeamSize})." });

                foreach (var old in team.Members) old.IsDeleted = true;
                foreach (var m in dto.Members.GroupBy(x => x.StudentId).Select(g => g.First()))
                {
                    _context.SportsTeamMembers.Add(new SportsTeamMember
                    {
                        TeamId = team.TeamId,
                        StudentId = m.StudentId,
                        Position = m.Position?.Trim() ?? "Player",
                        JerseyNumber = m.JerseyNumber?.Trim(),
                        MemberRole = team.CaptainStudentId == m.StudentId ? "Captain" : team.ViceCaptainStudentId == m.StudentId ? "Vice Captain" : m.MemberRole,
                        FitnessStatus = m.FitnessStatus,
                        JoinedDate = DateTime.UtcNow,
                        Status = "Active"
                    });
                }
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Team updated successfully." });
        }

        [HttpDelete("teams/{id:int}")]
        public async Task<IActionResult> DeleteTeam(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var team = await _context.SportsTeams.FirstOrDefaultAsync(t => t.TeamId == id && !t.IsDeleted);
            if (team == null) return NotFound();
            team.IsDeleted = true;
            team.TeamStatus = "Archived";
            team.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Team removed." });
        }

        // =========================================================
        // 7. SPORTS EVENTS & COMPETITIONS
        // =========================================================

        [HttpGet("events")]
        public async Task<IActionResult> GetEvents(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? level = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsEvents.AsNoTracking()
                .Include(e => e.Sport)
                .Include(e => e.AssignedCoach)
                .Include(e => e.Participants.Where(p => !p.IsDeleted))
                .Where(e => !e.IsDeleted);

            if (ay != null) query = query.Where(e => e.AcademicYear == ay);
            if (br != null) query = query.Where(e => e.BranchName == null || e.BranchName == br);
            if (sportId.HasValue) query = query.Where(e => e.SportId == sportId.Value);
            if (!string.IsNullOrWhiteSpace(level) && level != "All") query = query.Where(e => e.CompetitionLevel == level);
            if (!string.IsNullOrWhiteSpace(status) && status != "All") query = query.Where(e => e.EventStatus == status);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(e => e.EventName.ToLower().Contains(q) || e.Venue.ToLower().Contains(q) || e.Sport.SportName.ToLower().Contains(q));
            }

            var list = await query.OrderByDescending(e => e.EventDate).ToListAsync();
            var data = list.Select(e => new SportsEventDto
            {
                EventId = e.EventId,
                EventCode = e.EventCode,
                EventName = e.EventName,
                AcademicYear = e.AcademicYear,
                EventType = e.EventType,
                SportId = e.SportId,
                SportName = e.Sport?.SportName ?? "",
                CompetitionLevel = e.CompetitionLevel,
                EventDate = e.EventDate,
                StartTime = e.StartTime,
                EndTime = e.EndTime,
                Venue = e.Venue,
                EligibleClasses = DeserializeList(e.EligibleClassesJson),
                GenderCategory = e.GenderCategory,
                AgeCategory = e.AgeCategory,
                MaxParticipants = e.MaxParticipants,
                RegistrationStartDate = e.RegistrationStartDate,
                RegistrationDeadline = e.RegistrationDeadline,
                EventCoordinator = e.EventCoordinator,
                AssignedCoachId = e.AssignedCoachId,
                AssignedCoachName = e.AssignedCoach?.CoachName,
                EventDescription = e.EventDescription,
                EventStatus = e.EventStatus,
                BranchName = e.BranchName,
                ParticipantsCount = e.Participants.Count
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("events")]
        public async Task<IActionResult> CreateEvent([FromBody] UpsertSportsEventDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var entity = new SportsEvent
            {
                EventCode = $"SEVT-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                EventName = dto.EventName.Trim(),
                AcademicYear = dto.AcademicYear.Trim(),
                EventType = dto.EventType,
                SportId = dto.SportId,
                CompetitionLevel = dto.CompetitionLevel,
                EventDate = dto.EventDate,
                StartTime = dto.StartTime,
                EndTime = dto.EndTime,
                Venue = dto.Venue.Trim(),
                EligibleClassesJson = SerializeList(dto.EligibleClasses),
                GenderCategory = dto.GenderCategory,
                AgeCategory = dto.AgeCategory?.Trim(),
                MaxParticipants = Math.Max(1, dto.MaxParticipants),
                RegistrationStartDate = dto.RegistrationStartDate,
                RegistrationDeadline = dto.RegistrationDeadline,
                EventCoordinator = dto.EventCoordinator?.Trim(),
                AssignedCoachId = dto.AssignedCoachId,
                EventDescription = dto.EventDescription?.Trim(),
                EventStatus = dto.EventStatus,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsEvents.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Sports event scheduled." });
        }

        [HttpPut("events/{id:int}")]
        public async Task<IActionResult> UpdateEvent(int id, [FromBody] UpsertSportsEventDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == id && !e.IsDeleted);
            if (entity == null) return NotFound();

            entity.EventName = dto.EventName.Trim();
            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.EventType = dto.EventType;
            entity.SportId = dto.SportId;
            entity.CompetitionLevel = dto.CompetitionLevel;
            entity.EventDate = dto.EventDate;
            entity.StartTime = dto.StartTime;
            entity.EndTime = dto.EndTime;
            entity.Venue = dto.Venue.Trim();
            entity.EligibleClassesJson = SerializeList(dto.EligibleClasses);
            entity.GenderCategory = dto.GenderCategory;
            entity.AgeCategory = dto.AgeCategory?.Trim();
            entity.MaxParticipants = Math.Max(1, dto.MaxParticipants);
            entity.RegistrationStartDate = dto.RegistrationStartDate;
            entity.RegistrationDeadline = dto.RegistrationDeadline;
            entity.EventCoordinator = dto.EventCoordinator?.Trim();
            entity.AssignedCoachId = dto.AssignedCoachId;
            entity.EventDescription = dto.EventDescription?.Trim();
            entity.EventStatus = dto.EventStatus;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Event updated." });
        }

        [HttpDelete("events/{id:int}")]
        public async Task<IActionResult> DeleteEvent(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == id && !e.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.EventStatus = "Cancelled";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Event deleted." });
        }

        [HttpGet("events/{eventId:int}/participants")]
        public async Task<IActionResult> GetEventParticipants(int eventId)
        {
            var list = await _context.SportsEventParticipants.AsNoTracking()
                .Include(p => p.Student).ThenInclude(st => st!.ClassGrade)
                .Include(p => p.Team)
                .Where(p => !p.IsDeleted && p.EventId == eventId)
                .Select(p => new EventParticipantDto
                {
                    ParticipantId = p.ParticipantId,
                    EventId = p.EventId,
                    ParticipantType = p.ParticipantType,
                    StudentId = p.StudentId,
                    StudentName = p.Student != null ? p.Student.StudentName : null,
                    AdmissionNumber = p.Student != null ? p.Student.AdmissionNumber : null,
                    ClassName = p.Student != null && p.Student.ClassGrade != null ? p.Student.ClassGrade.ClassName : null,
                    TeamId = p.TeamId,
                    TeamName = p.Team != null ? p.Team.TeamName : null,
                    MatchRound = p.MatchRound,
                    RegistrationDate = p.RegistrationDate,
                    AttendanceStatus = p.AttendanceStatus,
                    Remarks = p.Remarks
                }).ToListAsync();
            return Ok(new { success = true, data = list });
        }

        [HttpPost("events/{eventId:int}/participants")]
        public async Task<IActionResult> AddEventParticipant(int eventId, [FromBody] AddEventParticipantDto dto)
        {
            if (!IsCoachOrFaculty() && GetUserRole().ToLowerInvariant() != "student") return Forbid();
            var evt = await _context.SportsEvents.Include(e => e.Participants.Where(p => !p.IsDeleted)).FirstOrDefaultAsync(e => e.EventId == eventId && !e.IsDeleted);
            if (evt == null) return NotFound();

            if (evt.RegistrationDeadline.HasValue && DateTime.UtcNow.Date > evt.RegistrationDeadline.Value.Date)
                return BadRequest(new { success = false, message = $"Registration closed on {evt.RegistrationDeadline.Value:dd-MMM-yyyy}." });
            if (evt.Participants.Count >= evt.MaxParticipants)
                return BadRequest(new { success = false, message = "Event has reached maximum participant capacity." });
            if (dto.ParticipantType == "Individual" && dto.StudentId.HasValue && evt.Participants.Any(p => p.StudentId == dto.StudentId))
                return Conflict(new { success = false, message = "Student is already registered for this event." });
            if (dto.ParticipantType == "Team" && dto.TeamId.HasValue && evt.Participants.Any(p => p.TeamId == dto.TeamId))
                return Conflict(new { success = false, message = "Team is already registered for this event." });

            var pEntity = new SportsEventParticipant
            {
                EventId = eventId,
                ParticipantType = dto.ParticipantType,
                StudentId = dto.ParticipantType == "Individual" ? dto.StudentId : null,
                TeamId = dto.ParticipantType == "Team" ? dto.TeamId : null,
                MatchRound = dto.MatchRound?.Trim(),
                Remarks = dto.Remarks?.Trim(),
                RegistrationDate = DateTime.UtcNow,
                AttendanceStatus = "Registered"
            };
            _context.SportsEventParticipants.Add(pEntity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = pEntity, message = "Participant registered." });
        }

        [HttpPatch("events/{eventId:int}/participants/{participantId:int}/attendance")]
        public async Task<IActionResult> UpdateParticipantAttendance(int eventId, int participantId, [FromBody] Dictionary<string, string> body)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            var p = await _context.SportsEventParticipants.FirstOrDefaultAsync(x => x.ParticipantId == participantId && x.EventId == eventId && !x.IsDeleted);
            if (p == null) return NotFound();
            p.AttendanceStatus = body.TryGetValue("attendanceStatus", out var st) ? st : "Present";
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        [HttpDelete("events/{eventId:int}/participants/{participantId:int}")]
        public async Task<IActionResult> RemoveEventParticipant(int eventId, int participantId)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            var p = await _context.SportsEventParticipants.FirstOrDefaultAsync(x => x.ParticipantId == participantId && x.EventId == eventId && !x.IsDeleted);
            if (p == null) return NotFound();
            p.IsDeleted = true;
            await _context.SaveChangesAsync();
            return Ok(new { success = true });
        }

        // =========================================================
        // 8. SPORTS TIMETABLE (WITH OVERLAP DETECTION)
        // =========================================================

        [HttpGet("timetable")]
        public async Task<IActionResult> GetTimetable(
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? coachId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? dayOfWeek = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsTimetables.AsNoTracking()
                .Include(t => t.Sport)
                .Include(t => t.Coach)
                .Where(t => !t.IsDeleted);

            if (ay != null) query = query.Where(t => t.AcademicYear == ay);
            if (br != null) query = query.Where(t => t.BranchName == null || t.BranchName == br);
            if (sportId.HasValue) query = query.Where(t => t.SportId == sportId.Value);
            if (coachId.HasValue) query = query.Where(t => t.CoachId == coachId.Value);
            if (!string.IsNullOrWhiteSpace(className) && className != "All") query = query.Where(t => t.ClassName == className);
            if (!string.IsNullOrWhiteSpace(dayOfWeek) && dayOfWeek != "All") query = query.Where(t => t.DayOfWeek == dayOfWeek);

            var list = await query.OrderBy(t => t.DayOfWeek).ThenBy(t => t.StartTime).ToListAsync();
            var data = list.Select(t => new SportsTimetableDto
            {
                TimetableId = t.TimetableId,
                TimetableCode = t.TimetableCode,
                AcademicYear = t.AcademicYear,
                SportId = t.SportId,
                SportName = t.Sport?.SportName ?? "",
                ClassId = t.ClassId,
                ClassName = t.ClassName,
                SectionId = t.SectionId,
                SectionName = t.SectionName,
                CoachId = t.CoachId,
                CoachName = t.Coach?.CoachName,
                DayOfWeek = t.DayOfWeek,
                StartTime = t.StartTime,
                EndTime = t.EndTime,
                GroundVenue = t.GroundVenue,
                SessionType = t.SessionType,
                MaxStudents = t.MaxStudents,
                Remarks = t.Remarks,
                Status = t.Status,
                BranchName = t.BranchName
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("timetable")]
        public async Task<IActionResult> CreateTimetable([FromBody] UpsertTimetableDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var sMin = ParseTimeToMinutes(dto.StartTime);
            var eMin = ParseTimeToMinutes(dto.EndTime);
            if (sMin < 0 || eMin <= sMin)
                return BadRequest(new { success = false, message = "End Time must be strictly after Start Time." });

            var existingSameDay = await _context.SportsTimetables.AsNoTracking()
                .Where(t => !t.IsDeleted && t.Status == "Active" && t.AcademicYear == dto.AcademicYear.Trim() && t.DayOfWeek == dto.DayOfWeek)
                .ToListAsync();

            foreach (var slot in existingSameDay)
            {
                if (!TimesOverlap(dto.StartTime, dto.EndTime, slot.StartTime, slot.EndTime)) continue;
                if (dto.CoachId.HasValue && slot.CoachId == dto.CoachId)
                    return Conflict(new { success = false, message = $"Schedule conflict: Coach already assigned on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime})." });
                if (!string.IsNullOrWhiteSpace(dto.GroundVenue) && slot.GroundVenue.Equals(dto.GroundVenue.Trim(), StringComparison.OrdinalIgnoreCase))
                    return Conflict(new { success = false, message = $"Venue conflict: {dto.GroundVenue} is already booked on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime})." });
            }

            var entity = new SportsTimetable
            {
                TimetableCode = $"STT-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                AcademicYear = dto.AcademicYear.Trim(),
                SportId = dto.SportId,
                ClassId = dto.ClassId,
                ClassName = dto.ClassName?.Trim(),
                SectionId = dto.SectionId,
                SectionName = dto.SectionName?.Trim(),
                CoachId = dto.CoachId,
                DayOfWeek = dto.DayOfWeek,
                StartTime = dto.StartTime.Trim(),
                EndTime = dto.EndTime.Trim(),
                GroundVenue = dto.GroundVenue.Trim(),
                SessionType = dto.SessionType,
                MaxStudents = Math.Max(1, dto.MaxStudents),
                Remarks = dto.Remarks?.Trim(),
                Status = dto.Status,
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsTimetables.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Timetable slot created." });
        }

        [HttpPut("timetable/{id:int}")]
        public async Task<IActionResult> UpdateTimetable(int id, [FromBody] UpsertTimetableDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsTimetables.FirstOrDefaultAsync(t => t.TimetableId == id && !t.IsDeleted);
            if (entity == null) return NotFound();

            var sMin = ParseTimeToMinutes(dto.StartTime);
            var eMin = ParseTimeToMinutes(dto.EndTime);
            if (sMin < 0 || eMin <= sMin)
                return BadRequest(new { success = false, message = "End Time must be strictly after Start Time." });

            var existingSameDay = await _context.SportsTimetables.AsNoTracking()
                .Where(t => !t.IsDeleted && t.TimetableId != id && t.Status == "Active" && t.AcademicYear == dto.AcademicYear.Trim() && t.DayOfWeek == dto.DayOfWeek)
                .ToListAsync();

            foreach (var slot in existingSameDay)
            {
                if (!TimesOverlap(dto.StartTime, dto.EndTime, slot.StartTime, slot.EndTime)) continue;
                if (dto.CoachId.HasValue && slot.CoachId == dto.CoachId)
                    return Conflict(new { success = false, message = $"Coach conflict on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime})." });
                if (!string.IsNullOrWhiteSpace(dto.GroundVenue) && slot.GroundVenue.Equals(dto.GroundVenue.Trim(), StringComparison.OrdinalIgnoreCase))
                    return Conflict(new { success = false, message = $"Venue conflict at {dto.GroundVenue} on {dto.DayOfWeek} ({slot.StartTime} - {slot.EndTime})." });
            }

            entity.AcademicYear = dto.AcademicYear.Trim();
            entity.SportId = dto.SportId;
            entity.ClassName = dto.ClassName?.Trim();
            entity.SectionName = dto.SectionName?.Trim();
            entity.CoachId = dto.CoachId;
            entity.DayOfWeek = dto.DayOfWeek;
            entity.StartTime = dto.StartTime.Trim();
            entity.EndTime = dto.EndTime.Trim();
            entity.GroundVenue = dto.GroundVenue.Trim();
            entity.SessionType = dto.SessionType;
            entity.MaxStudents = Math.Max(1, dto.MaxStudents);
            entity.Remarks = dto.Remarks?.Trim();
            entity.Status = dto.Status;
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Timetable updated." });
        }

        [HttpDelete("timetable/{id:int}")]
        public async Task<IActionResult> DeleteTimetable(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsTimetables.FirstOrDefaultAsync(t => t.TimetableId == id && !t.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            entity.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Timetable slot deleted." });
        }

        // =========================================================
        // 9. SPORTS ATTENDANCE (SEPARATE FROM ACADEMIC ATTENDANCE)
        // =========================================================

        [HttpGet("attendance")]
        public async Task<IActionResult> GetSportsAttendance(
            [FromQuery] DateTime? date = null,
            [FromQuery] int? sportId = null,
            [FromQuery] int? coachId = null,
            [FromQuery] int? studentId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);

            var query = _context.SportsAttendances.AsNoTracking()
                .Include(a => a.Sport)
                .Include(a => a.Student)
                .Include(a => a.Coach)
                .Include(a => a.Event)
                .Where(a => !a.IsDeleted);

            if (ay != null) query = query.Where(a => a.AcademicYear == ay);
            if (br != null) query = query.Where(a => a.BranchName == null || a.BranchName == br);
            if (date.HasValue) query = query.Where(a => a.AttendanceDate.Date == date.Value.Date);
            if (sportId.HasValue) query = query.Where(a => a.SportId == sportId.Value);
            if (coachId.HasValue) query = query.Where(a => a.CoachId == coachId.Value);
            if (studentId.HasValue) query = query.Where(a => a.StudentId == studentId.Value);
            if (!string.IsNullOrWhiteSpace(className) && className != "All") query = query.Where(a => a.ClassName == className);

            var list = await query.OrderByDescending(a => a.AttendanceDate).ThenBy(a => a.Student.StudentName).ToListAsync();
            var data = list.Select(a => new SportsAttendanceDto
            {
                AttendanceId = a.AttendanceId,
                AttendanceCode = a.AttendanceCode,
                AcademicYear = a.AcademicYear,
                AttendanceDate = a.AttendanceDate,
                SportId = a.SportId,
                SportName = a.Sport?.SportName ?? "",
                SessionType = a.SessionType,
                TimetableId = a.TimetableId,
                EventId = a.EventId,
                EventName = a.Event?.EventName,
                CoachId = a.CoachId,
                CoachName = a.Coach?.CoachName,
                ClassName = a.ClassName,
                SectionName = a.SectionName,
                StudentId = a.StudentId,
                AdmissionNumber = a.Student?.AdmissionNumber ?? "",
                StudentName = a.Student?.StudentName ?? "",
                AttendanceStatus = a.AttendanceStatus,
                Remarks = a.Remarks,
                MarkedBy = a.MarkedBy,
                MarkedByRole = a.MarkedByRole
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("attendance/bulk")]
        public async Task<IActionResult> SaveBulkAttendance([FromBody] BulkSportsAttendanceDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            if (!ModelState.IsValid || dto.Entries.Count == 0)
                return BadRequest(new { success = false, message = "At least one student attendance entry is required." });

            await using var tx = await _context.Database.BeginTransactionAsync();
            var targetDate = dto.AttendanceDate.Date;
            var studentIds = dto.Entries.Select(e => e.StudentId).Distinct().ToList();

            var existing = await _context.SportsAttendances
                .Where(a => !a.IsDeleted && a.AttendanceDate.Date == targetDate && a.SportId == dto.SportId && studentIds.Contains(a.StudentId))
                .ToListAsync();

            foreach (var entry in dto.Entries)
            {
                var found = existing.FirstOrDefault(x => x.StudentId == entry.StudentId);
                if (found != null)
                {
                    found.AttendanceStatus = entry.AttendanceStatus;
                    found.Remarks = entry.Remarks;
                    found.CoachId = dto.CoachId ?? found.CoachId;
                    found.SessionType = dto.SessionType;
                    found.MarkedBy = GetUserName();
                    found.MarkedByRole = GetUserRole();
                    found.UpdatedAt = DateTime.UtcNow;
                }
                else
                {
                    _context.SportsAttendances.Add(new SportsAttendance
                    {
                        AttendanceCode = $"SATT-{targetDate:yyyyMMdd}-{entry.StudentId}",
                        AcademicYear = dto.AcademicYear.Trim(),
                        AttendanceDate = targetDate,
                        SportId = dto.SportId,
                        SessionType = dto.SessionType,
                        TimetableId = dto.TimetableId,
                        EventId = dto.EventId,
                        CoachId = dto.CoachId,
                        ClassName = dto.ClassName,
                        SectionName = dto.SectionName,
                        StudentId = entry.StudentId,
                        AttendanceStatus = entry.AttendanceStatus,
                        Remarks = entry.Remarks,
                        MarkedBy = GetUserName(),
                        MarkedByRole = GetUserRole(),
                        BranchName = ResolveBranch(dto.BranchName),
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }

            await _context.SaveChangesAsync();
            await tx.CommitAsync();
            return Ok(new { success = true, message = $"Saved attendance for {dto.Entries.Count} student(s)." });
        }

        [HttpGet("attendance/summary")]
        public async Task<IActionResult> GetAttendanceSummary([FromQuery] string? academicYear = null, [FromQuery] int? sportId = null, [FromQuery] int? month = null, [FromQuery] int? year = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var query = _context.SportsAttendances.AsNoTracking().Include(a => a.Sport).Include(a => a.Coach).Where(a => !a.IsDeleted);
            if (ay != null) query = query.Where(a => a.AcademicYear == ay);
            if (sportId.HasValue) query = query.Where(a => a.SportId == sportId.Value);
            if (month.HasValue) query = query.Where(a => a.AttendanceDate.Month == month.Value);
            if (year.HasValue) query = query.Where(a => a.AttendanceDate.Year == year.Value);

            var all = await query.ToListAsync();
            var coachSummary = all
                .GroupBy(a => a.Coach?.CoachName ?? "Unassigned")
                .Select(g => new
                {
                    coachName = g.Key,
                    sessionsMarked = g.Select(x => new { x.AttendanceDate.Date, x.SportId }).Distinct().Count(),
                    totalRecords = g.Count(),
                    presentCount = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late")
                }).ToList();

            var dailySummary = all
                .GroupBy(a => new { a.AttendanceDate.Date, SportName = a.Sport?.SportName ?? "" })
                .OrderByDescending(g => g.Key.Date)
                .Take(20)
                .Select(g => new
                {
                    date = g.Key.Date.ToString("yyyy-MM-dd"),
                    sportName = g.Key.SportName,
                    present = g.Count(x => x.AttendanceStatus == "Present"),
                    absent = g.Count(x => x.AttendanceStatus == "Absent"),
                    late = g.Count(x => x.AttendanceStatus == "Late"),
                    excused = g.Count(x => x.AttendanceStatus == "Excused"),
                    total = g.Count()
                }).ToList();

            return Ok(new { success = true, data = new { coachSummary, dailySummary } });
        }

        // =========================================================
        // 10. RESULTS & ACHIEVEMENTS
        // =========================================================

        [HttpGet("results")]
        public async Task<IActionResult> GetResults([FromQuery] string? academicYear = null, [FromQuery] int? sportId = null, [FromQuery] int? eventId = null, [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var query = _context.SportsResults.AsNoTracking()
                .Include(r => r.Event)
                .Include(r => r.Sport)
                .Include(r => r.Student)
                .Include(r => r.Team)
                .Where(r => !r.IsDeleted);
            if (ay != null) query = query.Where(r => r.AcademicYear == ay);
            if (br != null) query = query.Where(r => r.BranchName == null || r.BranchName == br);
            if (sportId.HasValue) query = query.Where(r => r.SportId == sportId.Value);
            if (eventId.HasValue) query = query.Where(r => r.EventId == eventId.Value);

            var list = await query.OrderByDescending(r => r.AchievementDate).ToListAsync();
            var data = list.Select(r => new SportsResultDto
            {
                ResultId = r.ResultId,
                ResultCode = r.ResultCode,
                AcademicYear = r.AcademicYear,
                EventId = r.EventId,
                EventName = r.Event?.EventName ?? "",
                EventStatus = r.Event?.EventStatus ?? "",
                SportId = r.SportId,
                SportName = r.Sport?.SportName ?? "",
                CompetitionLevel = r.CompetitionLevel,
                CompetitionCategory = r.CompetitionCategory,
                ParticipantType = r.ParticipantType,
                StudentId = r.StudentId,
                StudentName = r.Student?.StudentName,
                AdmissionNumber = r.Student?.AdmissionNumber,
                TeamId = r.TeamId,
                TeamName = r.Team?.TeamName,
                MatchRound = r.MatchRound,
                Score = r.Score,
                Position = r.Position,
                MedalType = r.MedalType,
                AchievementTitle = r.AchievementTitle,
                AchievementDescription = r.AchievementDescription,
                AchievementDate = r.AchievementDate,
                CertificateNumber = r.CertificateNumber,
                CertificateFileUrl = r.CertificateFileUrl,
                Remarks = r.Remarks
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpGet("achievements")]
        public async Task<IActionResult> GetAchievements([FromQuery] string? academicYear = null, [FromQuery] int? sportId = null, [FromQuery] int? studentId = null, [FromQuery] string? level = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var query = _context.SportsAchievements.AsNoTracking()
                .Include(a => a.Event)
                .Include(a => a.Sport)
                .Include(a => a.Student).ThenInclude(st => st.ClassGrade)
                .Include(a => a.Team)
                .Where(a => !a.IsDeleted);

            if (ay != null) query = query.Where(a => a.AcademicYear == ay);
            if (sportId.HasValue) query = query.Where(a => a.SportId == sportId.Value);
            if (studentId.HasValue) query = query.Where(a => a.StudentId == studentId.Value);
            if (!string.IsNullOrWhiteSpace(level) && level != "All") query = query.Where(a => a.CompetitionLevel == level);

            var list = await query.OrderByDescending(a => a.AchievementDate).ToListAsync();
            var data = list.Select(a => new SportsAchievementDto
            {
                AchievementId = a.AchievementId,
                ResultId = a.ResultId,
                AcademicYear = a.AcademicYear,
                EventId = a.EventId,
                EventName = a.Event?.EventName,
                SportId = a.SportId,
                SportName = a.Sport?.SportName ?? "",
                StudentId = a.StudentId,
                StudentName = a.Student?.StudentName ?? "",
                AdmissionNumber = a.Student?.AdmissionNumber ?? "",
                ClassName = a.Student?.ClassGrade?.ClassName ?? "",
                TeamId = a.TeamId,
                TeamName = a.Team?.TeamName,
                CompetitionLevel = a.CompetitionLevel,
                Position = a.Position,
                MedalType = a.MedalType,
                AchievementTitle = a.AchievementTitle,
                AchievementDescription = a.AchievementDescription,
                AchievementDate = a.AchievementDate,
                CertificateNumber = a.CertificateNumber,
                CertificateFileUrl = a.CertificateFileUrl,
                Remarks = a.Remarks
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("results")]
        public async Task<IActionResult> CreateResult([FromBody] UpsertSportsResultDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);

            var evt = await _context.SportsEvents.FirstOrDefaultAsync(e => e.EventId == dto.EventId && !e.IsDeleted);
            if (evt == null) return BadRequest(new { success = false, message = "Event not found." });
            if (evt.EventStatus == "Completed" && !IsFullSportsAdmin())
                return StatusCode(403, new { success = false, message = "Results cannot be modified after event completion without Admin / Sports HOD authorization." });

            await using var tx = await _context.Database.BeginTransactionAsync();
            var result = new SportsResult
            {
                ResultCode = $"SRES-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                AcademicYear = dto.AcademicYear.Trim(),
                EventId = dto.EventId,
                SportId = dto.SportId,
                CompetitionLevel = dto.CompetitionLevel,
                CompetitionCategory = dto.CompetitionCategory?.Trim(),
                ParticipantType = dto.ParticipantType,
                StudentId = dto.ParticipantType == "Individual" ? dto.StudentId : null,
                TeamId = dto.ParticipantType == "Team" ? dto.TeamId : null,
                MatchRound = dto.MatchRound?.Trim(),
                Score = dto.Score?.Trim(),
                Position = dto.Position,
                MedalType = dto.MedalType,
                AchievementTitle = string.IsNullOrWhiteSpace(dto.AchievementTitle) ? $"{evt.EventName} - {dto.Position}" : dto.AchievementTitle.Trim(),
                AchievementDescription = dto.AchievementDescription?.Trim(),
                AchievementDate = dto.AchievementDate ?? evt.EventDate,
                CertificateNumber = dto.CertificateNumber?.Trim(),
                CertificateFileUrl = dto.CertificateFileUrl,
                Remarks = dto.Remarks?.Trim(),
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsResults.Add(result);
            await _context.SaveChangesAsync();

            // Propagate achievements to individual student OR all active team members
            if (dto.ParticipantType == "Individual" && dto.StudentId.HasValue)
            {
                _context.SportsAchievements.Add(new SportsAchievement
                {
                    ResultId = result.ResultId,
                    AcademicYear = result.AcademicYear,
                    EventId = result.EventId,
                    SportId = result.SportId,
                    StudentId = dto.StudentId.Value,
                    CompetitionLevel = result.CompetitionLevel,
                    Position = result.Position,
                    MedalType = result.MedalType,
                    AchievementTitle = result.AchievementTitle ?? evt.EventName,
                    AchievementDescription = result.AchievementDescription,
                    AchievementDate = result.AchievementDate,
                    CertificateNumber = result.CertificateNumber,
                    CertificateFileUrl = result.CertificateFileUrl,
                    Remarks = result.Remarks,
                    BranchName = result.BranchName
                });
            }
            else if (dto.ParticipantType == "Team" && dto.TeamId.HasValue)
            {
                var teamMembers = await _context.SportsTeamMembers.AsNoTracking()
                    .Where(m => !m.IsDeleted && m.TeamId == dto.TeamId.Value && m.Status == "Active")
                    .Select(m => m.StudentId)
                    .Distinct()
                    .ToListAsync();
                foreach (var sid in teamMembers)
                {
                    _context.SportsAchievements.Add(new SportsAchievement
                    {
                        ResultId = result.ResultId,
                        AcademicYear = result.AcademicYear,
                        EventId = result.EventId,
                        SportId = result.SportId,
                        StudentId = sid,
                        TeamId = dto.TeamId.Value,
                        CompetitionLevel = result.CompetitionLevel,
                        Position = result.Position,
                        MedalType = result.MedalType,
                        AchievementTitle = result.AchievementTitle ?? evt.EventName,
                        AchievementDescription = result.AchievementDescription,
                        AchievementDate = result.AchievementDate,
                        CertificateNumber = result.CertificateNumber,
                        CertificateFileUrl = result.CertificateFileUrl,
                        Remarks = result.Remarks,
                        BranchName = result.BranchName
                    });
                }
            }

            await _context.SaveChangesAsync();
            await tx.CommitAsync();
            return Ok(new { success = true, data = result, message = "Result & achievements recorded successfully." });
        }

        [HttpPut("results/{id:int}")]
        public async Task<IActionResult> UpdateResult(int id, [FromBody] UpsertSportsResultDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            var result = await _context.SportsResults.Include(r => r.Event).FirstOrDefaultAsync(r => r.ResultId == id && !r.IsDeleted);
            if (result == null) return NotFound();
            if (result.Event?.EventStatus == "Completed" && !IsFullSportsAdmin())
                return StatusCode(403, new { success = false, message = "Only Super Admin, School Admin, Principal, or Sports HOD can modify results after event completion." });

            result.MatchRound = dto.MatchRound?.Trim();
            result.Score = dto.Score?.Trim();
            result.Position = dto.Position;
            result.MedalType = dto.MedalType;
            result.AchievementTitle = dto.AchievementTitle?.Trim() ?? result.AchievementTitle;
            result.AchievementDescription = dto.AchievementDescription?.Trim();
            if (dto.AchievementDate.HasValue) result.AchievementDate = dto.AchievementDate.Value;
            if (!string.IsNullOrWhiteSpace(dto.CertificateNumber)) result.CertificateNumber = dto.CertificateNumber.Trim();
            if (!string.IsNullOrWhiteSpace(dto.CertificateFileUrl)) result.CertificateFileUrl = dto.CertificateFileUrl;
            result.Remarks = dto.Remarks?.Trim();
            result.UpdatedBy = GetUserName();
            result.UpdatedAt = DateTime.UtcNow;

            var linkedAch = await _context.SportsAchievements.Where(a => !a.IsDeleted && a.ResultId == id).ToListAsync();
            foreach (var a in linkedAch)
            {
                a.Position = result.Position;
                a.MedalType = result.MedalType;
                a.AchievementTitle = result.AchievementTitle ?? a.AchievementTitle;
                a.CertificateNumber = result.CertificateNumber ?? a.CertificateNumber;
                a.CertificateFileUrl = result.CertificateFileUrl ?? a.CertificateFileUrl;
            }

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Result updated." });
        }

        [HttpDelete("results/{id:int}")]
        public async Task<IActionResult> DeleteResult(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var result = await _context.SportsResults.FirstOrDefaultAsync(r => r.ResultId == id && !r.IsDeleted);
            if (result == null) return NotFound();
            result.IsDeleted = true;
            var linkedAch = await _context.SportsAchievements.Where(a => !a.IsDeleted && a.ResultId == id).ToListAsync();
            foreach (var a in linkedAch) a.IsDeleted = true;
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Result removed." });
        }

        // =========================================================
        // 11. EQUIPMENT MANAGEMENT
        // =========================================================

        [HttpGet("equipment")]
        public async Task<IActionResult> GetEquipment([FromQuery] string? search = null, [FromQuery] string? condition = null, [FromQuery] string? branch = null)
        {
            var br = ResolveBranch(branch);
            var query = _context.SportsEquipments.AsNoTracking()
                .Include(e => e.Sport)
                .Include(e => e.AssignedCoach)
                .Where(e => !e.IsDeleted);
            if (br != null) query = query.Where(e => e.BranchName == null || e.BranchName == br);
            if (!string.IsNullOrWhiteSpace(condition) && condition != "All") query = query.Where(e => e.EquipmentCondition == condition);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(e => e.EquipmentName.ToLower().Contains(q) || e.EquipmentCode.ToLower().Contains(q) || (e.StorageLocation != null && e.StorageLocation.ToLower().Contains(q)));
            }

            var list = await query.OrderBy(e => e.EquipmentName).ToListAsync();
            var data = list.Select(e => new SportsEquipmentDto
            {
                EquipmentId = e.EquipmentId,
                EquipmentCode = e.EquipmentCode,
                EquipmentName = e.EquipmentName,
                SportId = e.SportId,
                SportName = e.Sport?.SportName,
                SportCategory = e.SportCategory,
                EquipmentType = e.EquipmentType,
                TotalQuantity = e.TotalQuantity,
                AvailableQuantity = e.AvailableQuantity,
                DamagedQuantity = e.DamagedQuantity,
                PurchaseDate = e.PurchaseDate,
                PurchaseCost = e.PurchaseCost,
                SupplierName = e.SupplierName,
                StorageLocation = e.StorageLocation,
                EquipmentCondition = e.EquipmentCondition,
                AssignedCoachId = e.AssignedCoachId,
                AssignedCoachName = e.AssignedCoach?.CoachName,
                Status = e.Status,
                BranchName = e.BranchName
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("equipment")]
        public async Task<IActionResult> CreateEquipment([FromBody] UpsertEquipmentDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            if (!ModelState.IsValid) return BadRequest(ModelState);
            var code = dto.EquipmentCode.Trim().ToUpperInvariant();
            if (await _context.SportsEquipments.AnyAsync(e => !e.IsDeleted && e.EquipmentCode.ToUpper() == code))
                return Conflict(new { success = false, message = $"Equipment Code '{code}' already exists." });

            var total = Math.Max(0, dto.TotalQuantity);
            var damaged = Math.Clamp(dto.DamagedQuantity, 0, total);
            var available = total - damaged;
            var entity = new SportsEquipment
            {
                EquipmentCode = code,
                EquipmentName = dto.EquipmentName.Trim(),
                SportId = dto.SportId,
                SportCategory = dto.SportCategory?.Trim(),
                EquipmentType = dto.EquipmentType?.Trim(),
                TotalQuantity = total,
                AvailableQuantity = available,
                DamagedQuantity = damaged,
                PurchaseDate = dto.PurchaseDate,
                PurchaseCost = dto.PurchaseCost,
                SupplierName = dto.SupplierName?.Trim(),
                StorageLocation = dto.StorageLocation?.Trim(),
                EquipmentCondition = dto.EquipmentCondition,
                AssignedCoachId = dto.AssignedCoachId,
                Status = ComputeEquipmentStatus(total, available),
                BranchName = ResolveBranch(dto.BranchName),
                CreatedBy = GetUserName(),
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsEquipments.Add(entity);
            await _context.SaveChangesAsync();
            return Ok(new { success = true, data = entity, message = "Equipment added." });
        }

        [HttpPut("equipment/{id:int}")]
        public async Task<IActionResult> UpdateEquipment(int id, [FromBody] UpsertEquipmentDto dto)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsEquipments.FirstOrDefaultAsync(e => e.EquipmentId == id && !e.IsDeleted);
            if (entity == null) return NotFound();

            var issuedOut = Math.Max(0, entity.TotalQuantity - entity.AvailableQuantity - entity.DamagedQuantity);
            var newTotal = Math.Max(0, dto.TotalQuantity);
            var newDamaged = Math.Clamp(dto.DamagedQuantity, 0, newTotal);
            if (newTotal - newDamaged < issuedOut)
                return BadRequest(new { success = false, message = $"Cannot set usable quantity below currently issued units ({issuedOut})." });

            entity.EquipmentName = dto.EquipmentName.Trim();
            entity.SportId = dto.SportId;
            entity.SportCategory = dto.SportCategory?.Trim();
            entity.EquipmentType = dto.EquipmentType?.Trim();
            entity.TotalQuantity = newTotal;
            entity.DamagedQuantity = newDamaged;
            entity.AvailableQuantity = newTotal - newDamaged - issuedOut;
            entity.PurchaseDate = dto.PurchaseDate;
            entity.PurchaseCost = dto.PurchaseCost;
            entity.SupplierName = dto.SupplierName?.Trim();
            entity.StorageLocation = dto.StorageLocation?.Trim();
            entity.EquipmentCondition = dto.EquipmentCondition;
            entity.AssignedCoachId = dto.AssignedCoachId;
            entity.Status = ComputeEquipmentStatus(entity.TotalQuantity, entity.AvailableQuantity);
            entity.UpdatedBy = GetUserName();
            entity.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Equipment updated." });
        }

        [HttpDelete("equipment/{id:int}")]
        public async Task<IActionResult> DeleteEquipment(int id)
        {
            if (!IsFullSportsAdmin()) return Forbid();
            var entity = await _context.SportsEquipments.FirstOrDefaultAsync(e => e.EquipmentId == id && !e.IsDeleted);
            if (entity == null) return NotFound();
            entity.IsDeleted = true;
            entity.Status = "Inactive";
            await _context.SaveChangesAsync();
            return Ok(new { success = true, message = "Equipment removed." });
        }

        [HttpGet("equipment/transactions")]
        public async Task<IActionResult> GetEquipmentTransactions([FromQuery] int? equipmentId = null)
        {
            var query = _context.SportsEquipmentTransactions.AsNoTracking()
                .Include(t => t.Equipment)
                .Include(t => t.Coach)
                .Where(t => !t.IsDeleted);
            if (equipmentId.HasValue) query = query.Where(t => t.EquipmentId == equipmentId.Value);

            var list = await query.OrderByDescending(t => t.CreatedAt).Take(200).ToListAsync();
            var data = list.Select(t => new EquipmentTransactionDto
            {
                TransactionId = t.TransactionId,
                TransactionCode = t.TransactionCode,
                EquipmentId = t.EquipmentId,
                EquipmentName = t.Equipment?.EquipmentName ?? "",
                EquipmentCode = t.Equipment?.EquipmentCode ?? "",
                TransactionType = t.TransactionType,
                Quantity = t.Quantity,
                CoachId = t.CoachId,
                CoachName = t.Coach?.CoachName,
                IssuedToName = t.IssuedToName,
                IssuedDate = t.IssuedDate,
                ExpectedReturnDate = t.ExpectedReturnDate,
                ReturnedDate = t.ReturnedDate,
                ConditionOnReturn = t.ConditionOnReturn,
                ReturnedQuantity = t.ReturnedQuantity,
                DamagedQuantity = t.DamagedQuantity,
                Remarks = t.Remarks,
                HandledBy = t.HandledBy,
                Status = t.Status
            }).ToList();

            return Ok(new { success = true, data });
        }

        [HttpPost("equipment/issue")]
        public async Task<IActionResult> IssueEquipment([FromBody] IssueEquipmentDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            if (dto.Quantity <= 0) return BadRequest(new { success = false, message = "Quantity must be positive." });

            await using var tx = await _context.Database.BeginTransactionAsync();
            var eq = await _context.SportsEquipments.FirstOrDefaultAsync(e => e.EquipmentId == dto.EquipmentId && !e.IsDeleted);
            if (eq == null) return NotFound();
            if (eq.AvailableQuantity < dto.Quantity)
                return BadRequest(new { success = false, message = $"Only {eq.AvailableQuantity} units available." });

            string? coachName = dto.IssuedToName;
            if (dto.CoachId.HasValue && string.IsNullOrWhiteSpace(coachName))
            {
                var c = await _context.CoachAssignments.AsNoTracking().FirstOrDefaultAsync(x => x.CoachId == dto.CoachId.Value);
                coachName = c?.CoachName;
            }

            eq.AvailableQuantity -= dto.Quantity;
            eq.Status = ComputeEquipmentStatus(eq.TotalQuantity, eq.AvailableQuantity);
            eq.UpdatedAt = DateTime.UtcNow;

            var txRec = new SportsEquipmentTransaction
            {
                TransactionCode = $"SEQP-TX-{DateTime.UtcNow:yyyyMMdd}-{new Random().Next(100, 999)}",
                EquipmentId = eq.EquipmentId,
                TransactionType = "Issue",
                Quantity = dto.Quantity,
                CoachId = dto.CoachId,
                IssuedToName = coachName?.Trim() ?? "Coach",
                IssuedDate = dto.IssuedDate ?? DateTime.UtcNow,
                ExpectedReturnDate = dto.ExpectedReturnDate,
                Remarks = dto.Remarks?.Trim(),
                HandledBy = GetUserName(),
                Status = "Issued",
                CreatedAt = DateTime.UtcNow
            };
            _context.SportsEquipmentTransactions.Add(txRec);
            await _context.SaveChangesAsync();
            await tx.CommitAsync();
            return Ok(new { success = true, data = txRec, message = "Equipment issued." });
        }

        [HttpPost("equipment/return")]
        public async Task<IActionResult> ReturnEquipment([FromBody] ReturnEquipmentDto dto)
        {
            if (!IsCoachOrFaculty()) return Forbid();
            await using var tx = await _context.Database.BeginTransactionAsync();
            var txRec = await _context.SportsEquipmentTransactions.Include(t => t.Equipment).FirstOrDefaultAsync(t => t.TransactionId == dto.TransactionId && !t.IsDeleted);
            if (txRec == null) return NotFound();
            if (txRec.Status == "Returned") return BadRequest(new { success = false, message = "Already fully returned." });

            var pendingQty = txRec.Quantity - txRec.ReturnedQuantity - txRec.DamagedQuantity;
            var totalHandled = dto.ReturnedQuantity + dto.DamagedQuantity;
            if (totalHandled <= 0 || totalHandled > pendingQty)
                return BadRequest(new { success = false, message = $"Returned + damaged quantity must be between 1 and {pendingQty}." });

            txRec.ReturnedQuantity += dto.ReturnedQuantity;
            txRec.DamagedQuantity += dto.DamagedQuantity;
            txRec.ConditionOnReturn = dto.ConditionOnReturn;
            txRec.ReturnedDate = DateTime.UtcNow;
            if (!string.IsNullOrWhiteSpace(dto.Remarks)) txRec.Remarks = dto.Remarks;
            txRec.Status = (txRec.ReturnedQuantity + txRec.DamagedQuantity >= txRec.Quantity) ? "Returned" : "Partially Returned";

            if (txRec.Equipment != null)
            {
                txRec.Equipment.AvailableQuantity += dto.ReturnedQuantity;
                txRec.Equipment.DamagedQuantity += dto.DamagedQuantity;
                if (dto.DamagedQuantity > 0 && txRec.Equipment.EquipmentCondition == "Good")
                    txRec.Equipment.EquipmentCondition = dto.ConditionOnReturn;
                txRec.Equipment.Status = ComputeEquipmentStatus(txRec.Equipment.TotalQuantity, txRec.Equipment.AvailableQuantity);
                txRec.Equipment.UpdatedAt = DateTime.UtcNow;
            }

            await _context.SaveChangesAsync();
            await tx.CommitAsync();
            return Ok(new { success = true, message = "Equipment return recorded." });
        }

        // =========================================================
        // 12. SPORTS REPORTS (10 REPORTS + COMPREHENSIVE FILTERS)
        // =========================================================

        [HttpGet("reports/{reportType}")]
        public async Task<IActionResult> GetReport(
            string reportType,
            [FromQuery] string? academicYear = null,
            [FromQuery] int? sportId = null,
            [FromQuery] string? className = null,
            [FromQuery] string? section = null,
            [FromQuery] string? gender = null,
            [FromQuery] int? coachId = null,
            [FromQuery] int? eventId = null,
            [FromQuery] string? competitionLevel = null,
            [FromQuery] string? branch = null)
        {
            var ay = ResolveAcademicYear(academicYear);
            var br = ResolveBranch(branch);
            var key = reportType.ToLowerInvariant().Trim();

            switch (key)
            {
                case "registrations":
                {
                    var q = _context.SportsRegistrations.AsNoTracking()
                        .Include(r => r.Student).ThenInclude(s => s.ClassGrade)
                        .Include(r => r.Student).ThenInclude(s => s.ClassSection)
                        .Include(r => r.Sport)
                        .Include(r => r.AssignedCoach)
                        .Where(r => !r.IsDeleted);
                    if (ay != null) q = q.Where(r => r.AcademicYear == ay);
                    if (br != null) q = q.Where(r => r.BranchName == null || r.BranchName == br);
                    if (sportId.HasValue) q = q.Where(r => r.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(r => r.AssignedCoachId == coachId.Value);
                    if (!string.IsNullOrWhiteSpace(className) && className != "All") q = q.Where(r => r.Student.ClassGrade.ClassName == className);
                    if (!string.IsNullOrWhiteSpace(section) && section != "All") q = q.Where(r => r.Student.ClassSection.SectionName == section);
                    if (!string.IsNullOrWhiteSpace(gender) && gender != "All") q = q.Where(r => r.Student.Gender == gender);

                    var rows = await q.OrderBy(r => r.Student.StudentName).Select(r => new
                    {
                        registrationCode = r.RegistrationCode,
                        academicYear = r.AcademicYear,
                        admissionNo = r.Student.AdmissionNumber,
                        studentName = r.Student.StudentName,
                        className = r.Student.ClassGrade.ClassName,
                        section = r.Student.ClassSection.SectionName,
                        gender = r.Student.Gender,
                        sport = r.Sport.SportName,
                        skillLevel = r.SkillLevel,
                        coach = r.AssignedCoach != null ? r.AssignedCoach.CoachName : "Unassigned",
                        status = r.RegistrationStatus
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "sport-participation":
                {
                    var regs = await _context.SportsRegistrations.AsNoTracking()
                        .Include(r => r.Student)
                        .Include(r => r.Sport)
                        .Where(r => !r.IsDeleted && r.RegistrationStatus != "Rejected" && (ay == null || r.AcademicYear == ay) && (!sportId.HasValue || r.SportId == sportId.Value))
                        .ToListAsync();
                    var rows = regs.GroupBy(r => new { r.SportId, r.Sport.SportName, r.Sport.SportCategory, r.Sport.SportType })
                        .Select(g => new
                        {
                            sportName = g.Key.SportName,
                            category = g.Key.SportCategory,
                            type = g.Key.SportType,
                            totalStudents = g.Select(x => x.StudentId).Distinct().Count(),
                            boys = g.Count(x => (x.Student?.Gender ?? "").StartsWith("M", StringComparison.OrdinalIgnoreCase)),
                            girls = g.Count(x => (x.Student?.Gender ?? "").StartsWith("F", StringComparison.OrdinalIgnoreCase)),
                            approved = g.Count(x => x.RegistrationStatus == "Approved"),
                            pending = g.Count(x => x.RegistrationStatus == "Pending")
                        }).OrderByDescending(x => x.totalStudents).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "class-participation":
                {
                    var regs = await _context.SportsRegistrations.AsNoTracking()
                        .Include(r => r.Student).ThenInclude(s => s.ClassGrade)
                        .Include(r => r.Student).ThenInclude(s => s.ClassSection)
                        .Where(r => !r.IsDeleted && r.RegistrationStatus != "Rejected" && (ay == null || r.AcademicYear == ay) && (!sportId.HasValue || r.SportId == sportId.Value))
                        .ToListAsync();
                    if (!string.IsNullOrWhiteSpace(className) && className != "All")
                        regs = regs.Where(r => r.Student?.ClassGrade?.ClassName == className).ToList();
                    var rows = regs.GroupBy(r => new { Class = r.Student?.ClassGrade?.ClassName ?? "N/A", Sec = r.Student?.ClassSection?.SectionName ?? "" })
                        .Select(g => new
                        {
                            className = g.Key.Class,
                            section = g.Key.Sec,
                            uniqueStudents = g.Select(x => x.StudentId).Distinct().Count(),
                            totalRegistrations = g.Count(),
                            boys = g.Count(x => (x.Student?.Gender ?? "").StartsWith("M", StringComparison.OrdinalIgnoreCase)),
                            girls = g.Count(x => (x.Student?.Gender ?? "").StartsWith("F", StringComparison.OrdinalIgnoreCase))
                        }).OrderBy(x => x.className).ThenBy(x => x.section).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "attendance":
                {
                    var q = _context.SportsAttendances.AsNoTracking()
                        .Include(a => a.Student)
                        .Include(a => a.Sport)
                        .Include(a => a.Coach)
                        .Where(a => !a.IsDeleted);
                    if (ay != null) q = q.Where(a => a.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(a => a.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(a => a.CoachId == coachId.Value);
                    if (!string.IsNullOrWhiteSpace(className) && className != "All") q = q.Where(a => a.ClassName == className);
                    if (!string.IsNullOrWhiteSpace(section) && section != "All") q = q.Where(a => a.SectionName == section);

                    var list = await q.ToListAsync();
                    var rows = list.GroupBy(a => new { a.StudentId, a.Student.AdmissionNumber, a.Student.StudentName, a.ClassName, a.SectionName, SportName = a.Sport.SportName })
                        .Select(g =>
                        {
                            var tot = g.Count();
                            var pres = g.Count(x => x.AttendanceStatus == "Present" || x.AttendanceStatus == "Late");
                            return new
                            {
                                admissionNo = g.Key.AdmissionNumber,
                                studentName = g.Key.StudentName,
                                className = g.Key.ClassName ?? "",
                                section = g.Key.SectionName ?? "",
                                sport = g.Key.SportName,
                                totalSessions = tot,
                                present = g.Count(x => x.AttendanceStatus == "Present"),
                                absent = g.Count(x => x.AttendanceStatus == "Absent"),
                                late = g.Count(x => x.AttendanceStatus == "Late"),
                                excused = g.Count(x => x.AttendanceStatus == "Excused"),
                                attendancePct = tot > 0 ? Math.Round((double)pres * 100 / tot, 1) : 0
                            };
                        }).OrderBy(x => x.studentName).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "coaches":
                {
                    var coaches = await _context.CoachAssignments.AsNoTracking().Where(c => !c.IsDeleted && (!coachId.HasValue || c.CoachId == coachId.Value)).ToListAsync();
                    var teams = await _context.SportsTeams.AsNoTracking().Where(t => !t.IsDeleted).ToListAsync();
                    var tts = await _context.SportsTimetables.AsNoTracking().Where(t => !t.IsDeleted && t.Status == "Active").ToListAsync();
                    var rows = coaches.Select(c => new
                    {
                        coachCode = c.CoachCode,
                        employeeId = c.EmployeeId ?? "External",
                        coachName = c.CoachName,
                        designation = c.Designation,
                        specializations = string.Join(", ", DeserializeList(c.SportSpecializationJson)),
                        assignedClasses = string.Join(", ", DeserializeList(c.AssignedClassesJson)),
                        teamsCount = teams.Count(t => t.AssignedCoachId == c.CoachId),
                        weeklySessions = tts.Count(t => t.CoachId == c.CoachId),
                        employmentType = c.EmploymentType,
                        status = c.Status
                    }).ToList();
                    return Ok(new { success = true, data = rows });
                }

                case "teams":
                {
                    var q = _context.SportsTeamMembers.AsNoTracking()
                        .Include(m => m.Team).ThenInclude(t => t.Sport)
                        .Include(m => m.Student).ThenInclude(s => s.ClassGrade)
                        .Include(m => m.Student).ThenInclude(s => s.ClassSection)
                        .Where(m => !m.IsDeleted && !m.Team.IsDeleted);
                    if (ay != null) q = q.Where(m => m.Team.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(m => m.Team.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(m => m.Team.AssignedCoachId == coachId.Value);

                    var rows = await q.Select(m => new
                    {
                        teamCode = m.Team.TeamCode,
                        teamName = m.Team.TeamName,
                        sport = m.Team.Sport.SportName,
                        category = m.Team.TeamCategory,
                        admissionNo = m.Student.AdmissionNumber,
                        studentName = m.Student.StudentName,
                        className = m.Student.ClassGrade.ClassName,
                        section = m.Student.ClassSection.SectionName,
                        role = m.MemberRole,
                        position = m.Position,
                        jerseyNo = m.JerseyNumber,
                        fitness = m.FitnessStatus
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "events":
                {
                    var q = _context.SportsEventParticipants.AsNoTracking()
                        .Include(p => p.Event).ThenInclude(e => e.Sport)
                        .Include(p => p.Student).ThenInclude(s => s!.ClassGrade)
                        .Include(p => p.Team)
                        .Where(p => !p.IsDeleted && !p.Event.IsDeleted);
                    if (ay != null) q = q.Where(p => p.Event.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(p => p.Event.SportId == sportId.Value);
                    if (eventId.HasValue) q = q.Where(p => p.EventId == eventId.Value);
                    if (!string.IsNullOrWhiteSpace(competitionLevel) && competitionLevel != "All") q = q.Where(p => p.Event.CompetitionLevel == competitionLevel);

                    var rows = await q.Select(p => new
                    {
                        eventCode = p.Event.EventCode,
                        eventName = p.Event.EventName,
                        eventDate = p.Event.EventDate.ToString("yyyy-MM-dd"),
                        sport = p.Event.Sport.SportName,
                        level = p.Event.CompetitionLevel,
                        participantType = p.ParticipantType,
                        participantName = p.ParticipantType == "Student" || p.ParticipantType == "Individual"
                            ? (p.Student != null ? p.Student.StudentName : "")
                            : (p.Team != null ? p.Team.TeamName : ""),
                        attendance = p.AttendanceStatus,
                        round = p.MatchRound
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "results":
                {
                    var q = _context.SportsResults.AsNoTracking()
                        .Include(r => r.Event)
                        .Include(r => r.Sport)
                        .Include(r => r.Student)
                        .Include(r => r.Team)
                        .Where(r => !r.IsDeleted);
                    if (ay != null) q = q.Where(r => r.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(r => r.SportId == sportId.Value);
                    if (eventId.HasValue) q = q.Where(r => r.EventId == eventId.Value);
                    if (!string.IsNullOrWhiteSpace(competitionLevel) && competitionLevel != "All") q = q.Where(r => r.CompetitionLevel == competitionLevel);

                    var rows = await q.OrderByDescending(r => r.AchievementDate).Select(r => new
                    {
                        resultCode = r.ResultCode,
                        eventName = r.Event.EventName,
                        sport = r.Sport.SportName,
                        level = r.CompetitionLevel,
                        winner = r.ParticipantType == "Individual" ? (r.Student != null ? r.Student.StudentName : "") : (r.Team != null ? r.Team.TeamName : ""),
                        participantType = r.ParticipantType,
                        round = r.MatchRound,
                        score = r.Score,
                        position = r.Position,
                        medal = r.MedalType,
                        certificateNo = r.CertificateNumber
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "achievements":
                {
                    var q = _context.SportsAchievements.AsNoTracking()
                        .Include(a => a.Sport)
                        .Include(a => a.Event)
                        .Include(a => a.Student).ThenInclude(s => s.ClassGrade)
                        .Where(a => !a.IsDeleted);
                    if (ay != null) q = q.Where(a => a.AcademicYear == ay);
                    if (sportId.HasValue) q = q.Where(a => a.SportId == sportId.Value);
                    if (!string.IsNullOrWhiteSpace(className) && className != "All") q = q.Where(a => a.Student.ClassGrade.ClassName == className);
                    if (!string.IsNullOrWhiteSpace(gender) && gender != "All") q = q.Where(a => a.Student.Gender == gender);
                    if (!string.IsNullOrWhiteSpace(competitionLevel) && competitionLevel != "All") q = q.Where(a => a.CompetitionLevel == competitionLevel);

                    var rows = await q.OrderByDescending(a => a.AchievementDate).Select(a => new
                    {
                        admissionNo = a.Student.AdmissionNumber,
                        studentName = a.Student.StudentName,
                        className = a.Student.ClassGrade.ClassName,
                        sport = a.Sport.SportName,
                        achievementTitle = a.AchievementTitle,
                        eventName = a.Event != null ? a.Event.EventName : "",
                        level = a.CompetitionLevel,
                        position = a.Position,
                        medal = a.MedalType,
                        date = a.AchievementDate.ToString("yyyy-MM-dd"),
                        certificateNo = a.CertificateNumber
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                case "equipment":
                {
                    var q = _context.SportsEquipments.AsNoTracking()
                        .Include(e => e.Sport)
                        .Include(e => e.AssignedCoach)
                        .Where(e => !e.IsDeleted);
                    if (sportId.HasValue) q = q.Where(e => e.SportId == sportId.Value);
                    if (coachId.HasValue) q = q.Where(e => e.AssignedCoachId == coachId.Value);

                    var rows = await q.OrderBy(e => e.EquipmentName).Select(e => new
                    {
                        equipmentCode = e.EquipmentCode,
                        equipmentName = e.EquipmentName,
                        sport = e.Sport != null ? e.Sport.SportName : e.SportCategory,
                        type = e.EquipmentType,
                        totalQuantity = e.TotalQuantity,
                        availableQuantity = e.AvailableQuantity,
                        damagedQuantity = e.DamagedQuantity,
                        condition = e.EquipmentCondition,
                        location = e.StorageLocation,
                        assignedCoach = e.AssignedCoach != null ? e.AssignedCoach.CoachName : "Store",
                        status = e.Status
                    }).ToListAsync();
                    return Ok(new { success = true, data = rows });
                }

                default:
                    return BadRequest(new { success = false, message = $"Unknown report type '{reportType}'." });
            }
        }
    }
}
