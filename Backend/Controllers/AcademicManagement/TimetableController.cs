namespace SMS.Api.Controllers.AcademicManagement
{
    using System;
    using System.Linq;
    using System.Threading.Tasks;
    using Microsoft.AspNetCore.Authorization;
    using Microsoft.AspNetCore.Mvc;
    using Microsoft.EntityFrameworkCore;
    using SMS.Api.Authorization;
    using SMS.Api.Data;
    using SMS.Api.Dtos;
    using SMS.Api.Exceptions;
    using SMS.Api.Models;
    using SMS.Api.Services.Interfaces;

    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    [Tags("Timetable & Class Schedule")]
    public class TimetableController : ControllerBase
    {
        private readonly ITimetableService _timetableService;
        private readonly IAcademicYearService _academicYearService;
        private readonly ITeacherSubstitutionService _substitutionService;
        private readonly AppDbContext _context;

        public TimetableController(
            ITimetableService timetableService, 
            IAcademicYearService academicYearService, 
            ITeacherSubstitutionService substitutionService,
            AppDbContext context)
        {
            _timetableService = timetableService;
            _academicYearService = academicYearService;
            _substitutionService = substitutionService;
            _context = context;
        }

        /// <summary>
        /// Get dropdown options for Academic Years and Days of the Week
        /// </summary>
        [HttpGet("options")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetTimetableDropdownOptions()
        {
            var academicYears = await _context.AcademicYears
                .AsNoTracking()
                .Where(ay => !ay.IsDeleted && ay.IsActive)
                .OrderByDescending(ay => ay.StartDate)
                .Select(ay => ay.AcademicYearName)
                .ToListAsync();

            if (!academicYears.Any())
            {
                var current = await _academicYearService.GetCurrentAcademicYearAsync();
                academicYears.Add(current);
            }

            var days = await _context.TimetableSlots
                .AsNoTracking()
                .Where(s => !string.IsNullOrWhiteSpace(s.DayOfWeek))
                .Select(s => s.DayOfWeek)
                .Distinct()
                .ToListAsync();

            if (!days.Any())
            {
                days = Enum.GetValues<DayOfWeek>()
                    .Where(d => d != DayOfWeek.Sunday)
                    .Select(d => d.ToString())
                    .ToList();
            }

            var periodTypes = await _context.PeriodSettings
                .AsNoTracking()
                .Where(p => !string.IsNullOrWhiteSpace(p.PeriodType) && !p.IsDeleted)
                .Select(p => p.PeriodType)
                .Distinct()
                .ToListAsync();

            return Ok(new
            {
                success = true,
                data = new
                {
                    academicYears,
                    days,
                    periodTypes
                }
            });
        }

        /// <summary>
        /// Get Student Class Schedule Timetable (supports Academic Year & Day Filter: Monday, Tuesday, etc.)
        /// </summary>
        [HttpGet("student")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetStudentTimetable(
            [FromQuery] int classId = 0,
            [FromQuery] int sectionId = 0,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? dayOfWeek = null)
        {
            try
            {
                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var result = await _timetableService.GetStudentTimetableAsync(classId, sectionId, resolvedAcademicYear);

                if (!string.IsNullOrWhiteSpace(dayOfWeek) && !dayOfWeek.Equals("All", StringComparison.OrdinalIgnoreCase))
                {
                    var filteredDays = result.Days
                        .Where(d => d.DayOfWeek.Equals(dayOfWeek, StringComparison.OrdinalIgnoreCase))
                        .ToList();

                    return Ok(new
                    {
                        success = true,
                        data = new
                        {
                            result.ClassId,
                            result.ClassName,
                            result.SectionId,
                            result.SectionName,
                            result.AcademicYear,
                            dayFilter = dayOfWeek,
                            days = filteredDays
                        }
                    });
                }

                return Ok(new { success = true, data = result });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        [HttpGet("class-grid")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetClassTimetableGrid(
            [FromQuery] int classId = 0, 
            [FromQuery] int sectionId = 0, 
            [FromQuery] string? sectionName = null,
            [FromQuery] string? section = null,
            [FromQuery] string? academicYear = null)
        {
            try
            {
                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var secQuery = !string.IsNullOrWhiteSpace(sectionName) ? sectionName : section;
                if (!string.IsNullOrWhiteSpace(secQuery) && classId > 0)
                {
                    var cleanSec = secQuery.Trim().ToLower().Replace("section", "").Replace("-", "").Trim();
                    var sections = await _context.ClassSections
                        .Where(s => s.ClassId == classId)
                        .ToListAsync();

                    var matchedSection = sections.FirstOrDefault(s => s.SectionName != null &&
                        (s.SectionName.Equals(secQuery, StringComparison.OrdinalIgnoreCase) ||
                         s.SectionName.ToLower().Replace("section", "").Replace("-", "").Trim() == cleanSec ||
                         s.SectionId.ToString() == secQuery));
                    if (matchedSection != null)
                    {
                        sectionId = matchedSection.SectionId;
                    }
                }

                var result = await _timetableService.GetClassTimetableGridAsync(classId, sectionId, resolvedAcademicYear);
                return Ok(new { success = true, data = result });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        [HttpGet("periods")]
        [HttpGet("/api/academics/periods")]
        [RequirePermission("academics.timetable.period_settings.view")]
        public async Task<IActionResult> GetPeriodSettings()
        {
            try
            {
                var periods = await _timetableService.GetPeriodSettingsAsync();
                return Ok(new { success = true, data = periods });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        [HttpGet("all")]
        [HttpGet("/api/academics/timetable/all")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetAllTimetableSlots([FromQuery] string? academicYear = null)
        {
            try
            {
                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var query = _context.TimetableSlots
                    .Include(s => s.Header)
                        .ThenInclude(h => h!.ClassGrade)
                    .Include(s => s.Header)
                        .ThenInclude(h => h!.ClassSection)
                    .Include(s => s.Subject)
                    .Include(s => s.Teacher)
                    .Include(s => s.Period)
                    .AsNoTracking();

                if (!string.IsNullOrWhiteSpace(resolvedAcademicYear) && resolvedAcademicYear != "All")
                {
                    query = query.Where(s => s.Header != null && s.Header.AcademicYear == resolvedAcademicYear);
                }

                var allPeriods = await _context.PeriodSettings.AsNoTracking().ToListAsync();
                var rawSlots = await query.ToListAsync();

                var slots = rawSlots.Select(s => {
                    var dtStart = DateTime.Today.Add(s.StartTime);
                    var dtEnd = DateTime.Today.Add(s.EndTime);
                    var startFormatted = dtStart.ToString("hh:mm tt");
                    var endFormatted = dtEnd.ToString("hh:mm tt");

                    var matchedPeriod = s.Period ?? allPeriods.FirstOrDefault(p => (s.PeriodId.HasValue && p.PeriodId == s.PeriodId.Value) || (p.StartTime == s.StartTime && p.EndTime == s.EndTime));
                    var pNum = matchedPeriod?.DisplayOrder ?? matchedPeriod?.PeriodId ?? s.PeriodId ?? 1;

                    return new
                    {
                        id = s.SlotId.ToString(),
                        className = s.Header?.ClassGrade?.ClassName ?? $"Class {s.Header?.ClassId}",
                        section = s.Header?.ClassSection?.SectionName ?? "A",
                        day = s.DayOfWeek,
                        timeSlot = $"{startFormatted} - {endFormatted}",
                        startTime = startFormatted,
                        endTime = endFormatted,
                        periodNumber = pNum,
                        subject = s.Subject?.SubjectName ?? "",
                        subjectId = s.SubjectId.ToString(),
                        teacherName = s.Teacher != null
                            ? (s.Teacher.DisplayName ?? $"{s.Teacher.FirstName ?? ""} {s.Teacher.LastName ?? ""}".Trim())
                            : "",
                        teacherId = s.TeacherId.ToString(),
                        roomNo = s.RoomNo ?? s.Header?.ClassSection?.RoomNo ?? "",
                        academicYear = s.Header?.AcademicYear ?? resolvedAcademicYear,
                        status = s.Header?.Status ?? "Draft",
                        branch = s.Header?.BranchName ?? ""
                    };
                }).ToList();

                return Ok(new { success = true, data = slots });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        [HttpGet("/api/academics/timetable")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetAcademicsTimetable(
            [FromQuery] string classId,
            [FromQuery] string section,
            [FromQuery] string? academicYear = null)
        {
            try
            {
                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                int numericClassId = 0;
                if (string.IsNullOrEmpty(classId))
                {
                    return BadRequest(new { success = false, message = "classId is required." });
                }

                if (classId.StartsWith("CL-", StringComparison.OrdinalIgnoreCase))
                {
                    int.TryParse(classId.Substring(3), out numericClassId);
                }
                else
                {
                    int.TryParse(classId, out numericClassId);
                }

                var cleanClassName = classId.ToLower().Trim();
                var classItem = await _context.Classes
                    .Include(c => c.Sections)
                    .FirstOrDefaultAsync(c => (numericClassId > 0 && c.ClassId == numericClassId) ||
                                              (c.ClassName != null && (c.ClassName.ToLower() == cleanClassName ||
                                                                       c.ClassName.ToLower().Contains(cleanClassName) ||
                                                                       cleanClassName.Contains(c.ClassName.ToLower()))));
                
                if (classItem != null)
                {
                    numericClassId = (int)classItem.ClassId;
                }

                int sectionId = 0;
                var cleanSec = (section ?? "A").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
                if (classItem != null && classItem.Sections != null && classItem.Sections.Any())
                {
                    var sec = classItem.Sections.FirstOrDefault(s => 
                        s.SectionName != null && (s.SectionName.Equals(section, StringComparison.OrdinalIgnoreCase) ||
                                                  s.SectionName.Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim().Equals(cleanSec, StringComparison.OrdinalIgnoreCase)));
                    if (sec != null)
                    {
                        sectionId = (int)sec.SectionId;
                    }
                    else
                    {
                        sectionId = (int)classItem.Sections.First().SectionId;
                    }
                }

                if (numericClassId == 0 || sectionId == 0)
                {
                    return Ok(new { success = true, data = new object[0] });
                }

                var grid = await _timetableService.GetClassTimetableGridAsync(numericClassId, sectionId, resolvedAcademicYear);
                
                var slots = grid.Slots.Select(s => new
                {
                    id = s.SlotId.ToString(),
                    day = s.DayOfWeek,
                    timeSlot = $"{s.StartTime} - {s.EndTime}",
                    startTime = s.StartTime,
                    endTime = s.EndTime,
                    className = grid.ClassName,
                    section = grid.SectionName,
                    subject = s.SubjectName,
                    subjectId = s.SubjectId.ToString(),
                    teacherName = s.TeacherName,
                    teacherId = s.TeacherId.ToString(),
                    roomNo = s.RoomNo ?? "",
                    academicYear = grid.AcademicYear,
                    status = grid.Status
                }).ToList();

                return Ok(new { success = true, data = slots });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        [HttpGet("teacher/{teacherId:int}")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetTeacherTimetable(int teacherId, [FromQuery] string? academicYear = null)
        {
            try
            {
                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var result = await _timetableService.GetTeacherTimetableAsync(teacherId, resolvedAcademicYear);
                return Ok(new { success = true, data = result });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        [HttpGet("subjects-for-class")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetSubjectsForClass([FromQuery] int classId, [FromQuery] int sectionId)
        {
            try
            {
                var candidates = await _timetableService.GetClassSubjectsCandidatesAsync(classId, sectionId);
                return Ok(new { success = true, data = candidates });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Get class details including enrolled student count, class teacher, subject and room
        /// </summary>
        [HttpGet("class-details")]
        [HttpGet("/api/academics/class-details")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetClassDetails([FromQuery] string className, [FromQuery] string? section = "A")
        {
            try
            {
                var cleanClass = (className ?? "").Replace("Class", "", StringComparison.OrdinalIgnoreCase).Trim();
                var cleanSection = (section ?? "").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();

                var classNameLower = (className ?? "").Trim().ToLower();
                var sectionLower = (section ?? "").Trim().ToLower();
                var cleanSectionLower = cleanSection.ToLower();

                var classGrade = await _context.Classes
                    .FirstOrDefaultAsync(c => c.ClassName != null && (c.ClassName.ToLower() == classNameLower || c.ClassName.Contains(cleanClass)));

                int classId = classGrade?.ClassId ?? 0;

                var classSection = await _context.ClassSections
                    .FirstOrDefaultAsync(s => s.ClassId == classId && (string.IsNullOrEmpty(cleanSection) || s.SectionName.ToLower() == sectionLower || s.SectionName.ToLower() == cleanSectionLower));

                int sectionId = classSection?.SectionId ?? 0;

                var count = await _context.Students
                    .CountAsync(s => (classId > 0 && s.ClassId == classId) && (sectionId <= 0 || s.SectionId == sectionId));

                var secName = classSection?.SectionName ?? cleanSection;
                var assignments = classId > 0
                    ? await _context.TeacherAssignments
                        .Include(a => a.Teacher)
                        .Where(a => a.ClassId == classId)
                        .ToListAsync()
                    : new List<Models.AcademicManagement.TeacherAssignment>();

                var classTeacherAssignment = assignments.FirstOrDefault(a =>
                    (string.IsNullOrEmpty(secName) ||
                     string.Equals(a.SectionLetter?.Trim(), secName.Trim(), StringComparison.OrdinalIgnoreCase) ||
                     string.Equals(a.SectionLetter?.Trim(), cleanSection, StringComparison.OrdinalIgnoreCase)) &&
                    (a.Role?.Trim().Equals("Class Teacher", StringComparison.OrdinalIgnoreCase) == true ||
                     a.Role?.ToLowerInvariant().Contains("class") == true) &&
                    (string.IsNullOrEmpty(a.Status) || a.Status.Equals("Active", StringComparison.OrdinalIgnoreCase)));

                var classTeacherStaff = classTeacherAssignment?.Teacher;

                string classTeacher = classTeacherStaff != null
                    ? (classTeacherStaff.DisplayName ?? $"{classTeacherStaff.FirstName} {classTeacherStaff.LastName}".Trim())
                    : "Not Assigned";

                var primarySubject = classTeacherStaff?.Department ?? "General";
                var room = classSection?.RoomNo ?? (!string.IsNullOrEmpty(cleanClass) ? $"Room {cleanClass}01" : "Room 101");

                return Ok(new
                {
                    success = true,
                    data = new
                    {
                        className = classGrade != null ? $"{classGrade.ClassName} - {classSection?.SectionName ?? cleanSection}" : $"Class {cleanClass}-{cleanSection}",
                        subject = primarySubject,
                        room = room,
                        classTeacher = classTeacher,
                        studentStrength = count
                    }
                });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Save (Create or Update) a period master setting slot
        /// </summary>
        [HttpPost("period")]
        [RequirePermission("academics.timetable.period_settings.edit")]
        public async Task<IActionResult> SavePeriodSetting([FromBody] SavePeriodSettingDto dto)
        {
            try
            {
                var result = await _timetableService.SavePeriodSettingAsync(dto);
                return Ok(new { success = true, message = "Period setting saved successfully.", data = result });
            }
            catch (PeriodOverlapException ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Delete a period master setting slot
        /// </summary>
        [HttpDelete("period/{id:int}")]
        [RequirePermission("academics.timetable.period_settings.delete")]
        public async Task<IActionResult> DeletePeriodSetting(int id)
        {
            try
            {
                var success = await _timetableService.DeletePeriodSettingAsync(id);
                if (success)
                {
                    return Ok(new { success = true, message = "Period setting deleted successfully." });
                }
                return BadRequest(new { success = false, message = "Failed to delete period setting. It may be linked to timetable slot mappings." });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Synchronize/replace master period settings from timetable generator or setup
        /// </summary>
        [HttpPost("periods/sync")]
        [HttpPost("/api/academics/periods/sync")]
        [RequirePermission("academics.timetable.period_settings.edit")]
        public async Task<IActionResult> SyncPeriodSettings([FromBody] List<SavePeriodSettingDto> dtos)
        {
            try
            {
                var result = await _timetableService.SyncPeriodSettingsAsync(dtos);
                return Ok(new { success = true, message = "Period settings synchronized successfully.", data = result });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Save (Create or Update) a weekly class timetable slot allocation mapping
        /// </summary>
        [HttpPost("slot")]
        [HttpPost("/api/academics/timetable/slot")]
        [RequirePermission("academics.timetable.class_timetable.edit")]
        public async Task<IActionResult> SaveTimetableSlot([FromBody] SaveTimetableSlotDto dto)
        {
            try
            {
                var result = await _timetableService.SaveTimetableSlotAsync(dto);
                return Ok(new { success = true, message = "Timetable slot saved successfully.", data = result });
            }
            catch (TimetableConflictException ex)
            {
                return Conflict(new { success = false, message = ex.Message });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Delete an allocated weekly class timetable slot mapping
        /// </summary>
        [HttpDelete("slot/{id:int}")]
        [HttpDelete("/api/academics/timetable/slot/{id:int}")]
        [RequirePermission("academics.timetable.class_timetable.delete")]
        public async Task<IActionResult> DeleteTimetableSlot(int id)
        {
            try
            {
                var success = await _timetableService.DeleteTimetableSlotAsync(id);
                return Ok(new { success = true, message = "Timetable slot deleted successfully." });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Clear all timetable slots for a class and section
        /// </summary>
        [HttpDelete("class")]
        [HttpDelete("/api/academics/timetable/class")]
        [RequirePermission("academics.timetable.class_timetable.delete")]
        public async Task<IActionResult> ClearClassTimetable( 
            [FromQuery] string className,
            [FromQuery] string section,
            [FromQuery] string? academicYear = null)
        {
            try
            {
                var cleanClass = (className ?? "").ToLower().Trim().Replace("class", "").Trim();
                var cleanSec = (section ?? "").ToLower().Trim().Replace("section", "").Trim();

                var headers = await _context.TimetableHeaders
                    .Include(h => h.ClassGrade)
                    .Include(h => h.ClassSection)
                    .Include(h => h.Slots)
                    .Where(h => (h.ClassGrade != null && ((h.ClassGrade.ClassName != null && h.ClassGrade.ClassName.ToLower().Trim().Replace("class", "").Trim() == cleanClass) || h.ClassGrade.ClassId.ToString() == cleanClass)) &&
                                (h.ClassSection != null && (h.ClassSection.SectionName.ToLower().Trim().Replace("section", "").Trim() == cleanSec || h.ClassSection.SectionId.ToString() == cleanSec)))
                    .ToListAsync();

                if (!string.IsNullOrWhiteSpace(academicYear) && academicYear != "All")
                {
                    headers = headers.Where(h => h.AcademicYear == academicYear).ToList();
                }

                foreach (var h in headers)
                {
                    if (h.Slots != null && h.Slots.Any())
                    {
                        _context.TimetableSlots.RemoveRange(h.Slots);
                    }
                }

                await _context.SaveChangesAsync();
                return Ok(new { success = true, message = "Timetable cleared for class section successfully." });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Publish or draft a class section weekly timetable grid status
        /// </summary>
        [HttpPost("publish")]
        [RequirePermission("academics.timetable.class_timetable.publish")]
        public async Task<IActionResult> PublishTimetable([FromBody] PublishTimetableDto dto)
        {
            try
            {
                var result = await _timetableService.PublishTimetableAsync(dto);
                return Ok(new { success = true, message = $"Timetable status set to '{dto.Status}' successfully.", data = result });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Copy all timetable slot mappings from source class-section to target class-section
        /// </summary>
        [HttpPost("copy")]
        [RequirePermission("academics.timetable.class_timetable.create")]
        public async Task<IActionResult> CopyTimetable([FromBody] CopyTimetableDto dto)
        {
            try
            {
                var result = await _timetableService.CopyTimetableAsync(dto);
                return Ok(new { success = true, message = "Timetable copied successfully.", data = result });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Auto-generate timetable slots based on school timings, breaks, and working days
        /// </summary>
        [HttpPost("/api/academics/timetable/generate")]
        [RequirePermission("academics.timetable.class_timetable.create")]
        public async Task<IActionResult> GenerateTimetable([FromBody] GenerateTimetableRequestDto dto, System.Threading.CancellationToken cancellationToken = default)
        {
            try
            {
                var result = await _timetableService.GenerateTimetableAsync(dto, cancellationToken);
                return Ok(new { success = result.Success, message = result.Message, data = result });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Validate the weekly timetable grid for a class section to check clashes
        /// </summary>
        [HttpPost("/api/academics/timetable/validate")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> ValidateTimetable([FromQuery] int classId, [FromQuery] int sectionId, [FromQuery] string? academicYear = null)
        {
            try
            {
                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var result = await _timetableService.ValidateTimetableAsync(classId, sectionId, resolvedAcademicYear);
                return Ok(new { success = true, message = "Timetable validated successfully.", data = result });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Get dynamic substitution duties (for a teacher or date)
        /// </summary>
        [HttpGet("substitutions")]
        [HttpGet("/api/academics/timetable/substitutions")]
        [RequirePermission("academics.timetable.substitutions.view")]
        public async Task<IActionResult> GetTeacherSubstitutions(
            [FromQuery] string? date = null,
            [FromQuery] string? teacherName = null, 
            [FromQuery] int? teacherId = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? branch = null)
        {
            try
            {
                DateTime? targetDate = null;
                if (!string.IsNullOrWhiteSpace(date) && DateTime.TryParse(date, out var parsed))
                {
                    targetDate = parsed;
                }

                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var substitutions = await _substitutionService.GetSubstitutionsAsync(
                    targetDate, 
                    teacherId, 
                    teacherName, 
                    resolvedAcademicYear, 
                    branch);

                return Ok(new { success = true, data = substitutions });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Get absent teachers on leave and their scheduled timetable periods for a specific date
        /// </summary>
        [HttpGet("substitutions/absent-teachers")]
        [HttpGet("/api/academics/timetable/substitutions/absent-teachers")]
        [RequirePermission("academics.timetable.substitutions.view")]
        public async Task<IActionResult> GetAbsentTeachersSchedule(
            [FromQuery] string? date = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? branch = null)
        {
            try
            {
                var targetDate = !string.IsNullOrWhiteSpace(date) && DateTime.TryParse(date, out var parsed)
                    ? parsed
                    : DateTime.Today;

                var resolvedAcademicYear = !string.IsNullOrWhiteSpace(academicYear)
                    ? academicYear
                    : await _academicYearService.GetCurrentAcademicYearAsync();

                var schedules = await _substitutionService.GetAbsentTeachersScheduleAsync(
                    targetDate, 
                    resolvedAcademicYear, 
                    branch);

                return Ok(new { success = true, data = schedules });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Get available leisure teachers (free period) for a specific time slot on a date
        /// </summary>
        [HttpGet("substitutions/leisure-teachers")]
        [HttpGet("/api/academics/timetable/substitutions/leisure-teachers")]
        [RequirePermission("academics.timetable.substitutions.view")]
        public async Task<IActionResult> GetAvailableLeisureTeachers(
            [FromQuery] string date,
            [FromQuery] string? dayOfWeek,
            [FromQuery] string startTime,
            [FromQuery] string endTime,
            [FromQuery] int? subjectId = null,
            [FromQuery] int? excludeTeacherId = null)
        {
            try
            {
                var targetDate = !string.IsNullOrWhiteSpace(date) && DateTime.TryParse(date, out var parsed)
                    ? parsed
                    : DateTime.Today;

                var resolvedDay = !string.IsNullOrWhiteSpace(dayOfWeek)
                    ? dayOfWeek
                    : targetDate.DayOfWeek.ToString();

                var leisureTeachers = await _substitutionService.GetAvailableLeisureTeachersAsync(
                    targetDate, 
                    resolvedDay, 
                    startTime, 
                    endTime, 
                    subjectId, 
                    excludeTeacherId);

                return Ok(new { success = true, data = leisureTeachers });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Assign a leisure teacher as substitute replacement for an absent teacher's class
        /// </summary>
        [HttpPost("substitutions/assign")]
        [HttpPost("/api/academics/timetable/substitutions/assign")]
        [RequirePermission("academics.timetable.substitutions.assign")]
        public async Task<IActionResult> AssignSubstitution([FromBody] AssignTeacherSubstitutionDto dto)
        {
            try
            {
                var currentUserName = User?.Identity?.Name ?? "Administrator";
                var result = await _substitutionService.AssignSubstitutionAsync(dto, currentUserName);
                return Ok(new { success = true, message = $"Period replaced successfully with {result.SubstituteTeacherName}.", data = result });
            }
            catch (BadRequestException ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Auto-replace all uncovered periods of absent teachers with available leisure teachers
        /// </summary>
        [HttpPost("substitutions/auto-replace")]
        [HttpPost("/api/academics/timetable/substitutions/auto-replace")]
        [RequirePermission("academics.timetable.substitutions.assign")]
        public async Task<IActionResult> AutoReplaceSubstitutions([FromBody] AutoReplaceSubstitutionsRequestDto dto)
        {
            try
            {
                var currentUserName = User?.Identity?.Name ?? "Administrator";
                var result = await _substitutionService.AutoReplaceSubstitutionsAsync(dto, currentUserName);
                return Ok(new { success = result.Success, message = result.Message, data = result });
            }
            catch (BadRequestException ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Cancel / Remove a teacher substitution assignment
        /// </summary>
        [HttpDelete("substitutions/{id:int}")]
        [HttpDelete("/api/academics/timetable/substitutions/{id:int}")]
        [RequirePermission("academics.timetable.substitutions.delete")]
        public async Task<IActionResult> CancelSubstitution(int id)
        {
            try
            {
                var success = await _substitutionService.CancelSubstitutionAsync(id);
                return Ok(new { success = true, message = "Teacher substitution assignment cancelled successfully." });
            }
            catch (NotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }
    }
}
