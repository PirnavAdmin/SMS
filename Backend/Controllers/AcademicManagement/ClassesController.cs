using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Dtos.AcademicManagement;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;

namespace SMS.Api.Controllers.AcademicManagement
{
    [ApiController]
    [Route("api/classes")]
    [Authorize]
    [Tags("Academic Classes & Sections")]
    public class ClassesController : ControllerBase
    {
        private readonly AppDbContext _context;

        public ClassesController(AppDbContext context)
        {
            _context = context;
        }

        // =========================================================
        // CATEGORY A: CLASS & SECTIONS CRUD
        // =========================================================

        // --- GET ALL TEACHER ASSIGNMENTS (for frontend persistence on reload) ---

        [HttpGet("teacher-assignments")]
        [RequirePermission("academics.classes.class_management.view")]
        public async Task<IActionResult> GetAllTeacherAssignments()
        {
            var assignments = await _context.TeacherAssignments
                .AsNoTracking()
                .Include(ta => ta.Teacher)
                .Include(ta => ta.Subject)
                .Include(ta => ta.ClassGrade)
                .Where(ta => ta.Status == "Active")
                .OrderByDescending(ta => ta.Id)
                .ToListAsync();

            // Deduplicate to ensure latest assignment per (ClassId, SectionLetter, SubjectId/Role)
            var deduplicated = assignments
                .GroupBy(ta => (
                    ta.ClassId,
                    Section: (ta.SectionLetter ?? "").ToLower().Replace("section", "").Trim(),
                    ta.SubjectId,
                    Role: (ta.Role ?? "Subject Teacher").ToLower()
                ))
                .Select(g => g.First())
                .ToList();

            var result = deduplicated.Select(ta => new
            {
                id = $"TA-{ta.Id}",
                classId = $"CL-{ta.ClassId}",
                className = ta.ClassGrade?.ClassName ?? "",
                section = ta.SectionLetter,
                teacherId = ta.TeacherId.ToString(),
                teacherName = ta.Teacher != null ? System.Text.RegularExpressions.Regex.Replace($"{ta.Teacher.FirstName} {ta.Teacher.LastName}".Trim(), @"\s*\([^)]*\)$", "").Trim() : "",
                subject = ta.Subject?.SubjectName ?? "",
                subjectId = ta.SubjectId,
                role = ta.Role,
                status = ta.Status
            });

            return Ok(new { success = true, data = result });
        }

        [HttpGet]
        [RequirePermission("academics.classes.class_management.view")]
        public async Task<IActionResult> GetClasses()
        {
            var campus = Request.Headers["X-Branch-Id"].ToString()?.Trim() ?? string.Empty;
            if (campus.Equals("All", StringComparison.OrdinalIgnoreCase) || campus.Equals("All Branches", StringComparison.OrdinalIgnoreCase))
            {
                campus = string.Empty;
            }

            var academicYear = Request.Headers["X-Academic-Year-Id"].ToString()?.Trim() ?? string.Empty;
            if (academicYear.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                academicYear = string.Empty;
            }

            var query = _context.Classes
                .AsNoTracking()
                .Include(c => c.Sections)
                .Include(c => c.SubjectMappings)
                    .ThenInclude(cs => cs.Subject)
                .Include(c => c.TeacherAssignments)
                    .ThenInclude(ta => ta.Teacher)
                .AsQueryable();

            if (!string.IsNullOrEmpty(campus))
            {
                var cleanCampus = campus.ToLowerInvariant();
                query = query.Where(c => string.IsNullOrEmpty(c.CampusLocation) ||
                    c.CampusLocation.ToLower() == "all" ||
                    c.CampusLocation.ToLower() == "all branches" ||
                    c.CampusLocation.ToLower() == cleanCampus ||
                    c.CampusLocation.ToLower().Contains(cleanCampus));
            }

            if (!string.IsNullOrEmpty(academicYear))
            {
                var cleanYear = academicYear.ToLowerInvariant().Replace(" ", "");
                var startYear = cleanYear.Length >= 4 ? cleanYear.Substring(0, 4) : cleanYear;
                query = query.Where(c => string.IsNullOrEmpty(c.AcademicYear) ||
                    c.AcademicYear.ToLower() == "all" ||
                    c.AcademicYear.ToLower().Replace(" ", "") == cleanYear ||
                    c.AcademicYear.ToLower().Replace(" ", "").Contains(cleanYear) ||
                    c.AcademicYear.StartsWith(startYear));
            }

            var classes = await query.ToListAsync();

            var response = classes.Select(c => new ClassGradeResponseDto
            {
                ClassId = c.ClassId,
                ClassName = c.ClassName ?? "",
                CampusLocation = c.CampusLocation ?? "",
                AcademicYear = c.AcademicYear ?? "",
                DisplayOrder = c.DisplayOrder,
                Status = string.IsNullOrEmpty(c.Status) ? "Active" : c.Status,
                Remarks = c.Remarks,
                Sections = c.Sections.Select(s =>
                {
                    var cleanSec = (s.SectionName ?? "").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
                    var prefixedSec = "Section " + cleanSec;

                    var classTeacherAssign = c.TeacherAssignments
                        .Where(ta => ta.Status == "Active" &&
                            (ta.SectionLetter.Equals(s.SectionName, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(cleanSec, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(prefixedSec, StringComparison.OrdinalIgnoreCase)))
                        .OrderByDescending(ta => ta.Id)
                        .FirstOrDefault(ta => ta.Role == "Class Teacher")
                        ?? c.TeacherAssignments
                        .Where(ta => ta.Status == "Active" &&
                            (ta.SectionLetter.Equals(s.SectionName, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(cleanSec, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(prefixedSec, StringComparison.OrdinalIgnoreCase)))
                        .OrderByDescending(ta => ta.Id)
                        .FirstOrDefault(ta => ta.Teacher != null && ta.Teacher.IsClassTeacherEligible == true);

                    return new SectionResponseDto
                    {
                        SectionId = s.SectionId,
                        SectionName = s.SectionName ?? "",
                        ClassTeacherEmpId = classTeacherAssign?.TeacherId,
                        ClassTeacherName = classTeacherAssign?.Teacher != null
                            ? System.Text.RegularExpressions.Regex.Replace($"{classTeacherAssign.Teacher.FirstName} {classTeacherAssign.Teacher.LastName}".Trim(), @"\s*\([^)]*\)$", "").Trim()
                            : null,
                        EmployeeId = classTeacherAssign?.Teacher?.EmployeeId,
                        Capacity = s.Capacity,
                        Status = s.Status,
                        Remarks = s.Remarks,
                        RoomNo = s.RoomNo
                    };
                }).ToList(),
                CurriculumSubjects = c.SubjectMappings.Select(sm => new SubjectDto
                {
                    SubjectId = sm.Subject.SubjectId,
                    SubjectCode = sm.Subject.SubjectCode ?? "",
                    SubjectName = sm.Subject.SubjectName ?? "",
                    CourseCode = sm.Subject.CourseCode ?? ""
                }).ToList()
            });

            return Ok(response);
        }


        [HttpGet("{id:int}")]
        [RequirePermission("academics.classes.class_management.view")]
        public async Task<IActionResult> GetClassById(int id)
        {
            var classObj = await _context.Classes
                .AsNoTracking()
                .Include(c => c.Sections)
                .Include(c => c.SubjectMappings)
                    .ThenInclude(cs => cs.Subject)
                .Include(c => c.TeacherAssignments)
                    .ThenInclude(ta => ta.Teacher)
                .FirstOrDefaultAsync(c => c.ClassId == id);

            if (classObj == null)
            {
                return NotFound(new { success = false, message = $"Class Grade with ID '{id}' not found." });
            }

            var dto = new ClassGradeResponseDto
            {
                ClassId = classObj.ClassId,
                ClassName = classObj.ClassName ?? "",
                CampusLocation = classObj.CampusLocation ?? "",
                AcademicYear = classObj.AcademicYear ?? "",
                DisplayOrder = classObj.DisplayOrder,
                Status = string.IsNullOrEmpty(classObj.Status) ? "Active" : classObj.Status,
                Remarks = classObj.Remarks,
                Sections = classObj.Sections.Select(s =>
                {
                    var cleanSec = (s.SectionName ?? "").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
                    var prefixedSec = "Section " + cleanSec;

                    var classTeacherAssign = classObj.TeacherAssignments
                        .Where(ta => ta.Status == "Active" &&
                            (ta.SectionLetter.Equals(s.SectionName, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(cleanSec, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(prefixedSec, StringComparison.OrdinalIgnoreCase)))
                        .OrderByDescending(ta => ta.Id)
                        .FirstOrDefault(ta => ta.Role == "Class Teacher")
                        ?? classObj.TeacherAssignments
                        .Where(ta => ta.Status == "Active" &&
                            (ta.SectionLetter.Equals(s.SectionName, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(cleanSec, StringComparison.OrdinalIgnoreCase) ||
                             ta.SectionLetter.Equals(prefixedSec, StringComparison.OrdinalIgnoreCase)))
                        .OrderByDescending(ta => ta.Id)
                        .FirstOrDefault(ta => ta.Teacher != null && ta.Teacher.IsClassTeacherEligible == true);

                    return new SectionResponseDto
                    {
                        SectionId = s.SectionId,
                        SectionName = s.SectionName ?? string.Empty,
                        ClassTeacherEmpId = classTeacherAssign?.TeacherId,
                        ClassTeacherName = classTeacherAssign?.Teacher != null
                            ? System.Text.RegularExpressions.Regex.Replace($"{classTeacherAssign.Teacher.FirstName} {classTeacherAssign.Teacher.LastName}".Trim(), @"\s*\([^)]*\)$", "").Trim()
                            : null,
                        EmployeeId = classTeacherAssign?.Teacher?.EmployeeId,
                        Capacity = s.Capacity,
                        Status = s.Status,
                        Remarks = s.Remarks,
                        RoomNo = s.RoomNo
                    };
                }).ToList(),
                CurriculumSubjects = classObj.SubjectMappings.Select(sm => new SubjectDto
                {
                    SubjectId = sm.Subject.SubjectId,
                    SubjectCode = sm.Subject.SubjectCode ?? "",
                    SubjectName = sm.Subject.SubjectName ?? "",
                    CourseCode = sm.Subject.CourseCode ?? ""
                }).ToList()
            };

            return Ok(dto);
        }

        [HttpPost]
        [RequirePermission("academics.classes.class_management.create")]
        public async Task<IActionResult> CreateClassGrade([FromBody] CreateClassGradeDto dto)
        {
            var campus = !string.IsNullOrWhiteSpace(dto.CampusLocation)
                ? dto.CampusLocation.Trim()
                : Request.Headers["X-Branch-Id"].ToString();
            if (string.IsNullOrEmpty(campus))
            {
                campus = await _context.Branches
                    .AsNoTracking()
                    .Where(b => b.Status == "Active")
                    .Select(b => b.BranchName)
                    .FirstOrDefaultAsync() ?? string.Empty;
            }

            var academicYear = !string.IsNullOrWhiteSpace(dto.AcademicYear)
                ? dto.AcademicYear.Trim()
                : Request.Headers["X-Academic-Year-Id"].ToString();
            if (string.IsNullOrEmpty(academicYear))
            {
                academicYear = await _context.AcademicYears
                    .AsNoTracking()
                    .Where(ay => !ay.IsDeleted && ay.IsActive && ay.IsCurrent)
                    .Select(ay => ay.AcademicYearName)
                    .FirstOrDefaultAsync() ?? string.Empty;
            }

            var normalizedInput = NormalizeClassName(dto.Name ?? dto.ClassName ?? "");
            var existingClasses = await _context.Classes
                .Where(c => (c.CampusLocation == campus || string.IsNullOrEmpty(c.CampusLocation)) && 
                            (c.AcademicYear == academicYear || string.IsNullOrEmpty(c.AcademicYear)))
                .ToListAsync();

            if (existingClasses.Any(c => NormalizeClassName(c.ClassName ?? "") == normalizedInput))
            {
                return BadRequest(new { success = false, message = "A duplicate class name already exists for this campus and academic year." });
            }

            var strategy = _context.Database.CreateExecutionStrategy();
            ClassGrade? createdClassGrade = null;
            int sectionCount = 0;

            await strategy.ExecuteAsync(async () =>
            {
                await using var transaction = await _context.Database.BeginTransactionAsync();

                var classGrade = new ClassGrade
                {
                    ClassName = dto.Name ?? dto.ClassName,
                    CampusLocation = campus,
                    AcademicYear = academicYear,
                    DisplayOrder = dto.DisplayOrder,
                    Status = !string.IsNullOrWhiteSpace(dto.Status) ? dto.Status.Trim() : "Active",
                    Remarks = dto.Remarks,
                    CreatedAt = DateTime.UtcNow
                };

                await _context.Classes.AddAsync(classGrade);
                await _context.SaveChangesAsync();

                // Handle sections
                var sectionLetters = dto.SectionNames ?? dto.Sections.Select(s => s.SectionName).ToList();
                if (sectionLetters == null || !sectionLetters.Any())
                {
                    sectionLetters = new List<string> { "A" };
                }

                foreach (var secLetter in sectionLetters)
                {
                    var section = new ClassSection
                    {
                        ClassId = classGrade.ClassId,
                        SectionName = secLetter,
                        Capacity = 40,
                        Status = "Active"
                    };
                    await _context.ClassSections.AddAsync(section);
                }

                // Handle subjects
                // BUG-002 FIX: resolve a safe default DepartmentId before creating subjects
                var subjectsInput = dto.Subjects ?? new List<string>();
                if (subjectsInput.Any())
                {
                    var defaultDept = await _context.Departments.FirstOrDefaultAsync(d => d.Status == "Active");
                    int safeDeptId = defaultDept?.DepartmentId ?? 1;

                    foreach (var subName in subjectsInput)
                    {
                        var subject = await _context.Subjects.FirstOrDefaultAsync(s => s.SubjectName == subName);
                        if (subject == null)
                        {
                            // BUG-012 FIX: generate unique subject code by checking for collisions
                            var baseCode = subName.ToUpper().Replace(" ", "").Substring(0, Math.Min(4, subName.Length));
                            var candidateCode = baseCode + "101";
                            int codeSeq = 101;
                            while (await _context.Subjects.AnyAsync(s => s.SubjectCode == candidateCode))
                            {
                                codeSeq++;
                                candidateCode = baseCode + codeSeq;
                            }
                            subject = new Subject
                            {
                                SubjectName = subName,
                                SubjectCode = candidateCode,
                                CourseCode = baseCode,
                                DepartmentId = safeDeptId
                            };
                            await _context.Subjects.AddAsync(subject);
                            await _context.SaveChangesAsync();
                        }

                        var mapping = new ClassSubjectMapping
                        {
                            ClassId = classGrade.ClassId,
                            SubjectId = subject.SubjectId,
                            WeeklyPeriods = 5
                        };
                        await _context.ClassSubjectMappings.AddAsync(mapping);
                    }
                }

                // Handle teacher assignments
                if (dto.SectionTeachers != null)
                {
                    foreach (var kvp in dto.SectionTeachers)
                    {
                        var secLetter = kvp.Key;
                        var teacherIdStr = kvp.Value;

                        Staff? staff = null;
                        if (int.TryParse(teacherIdStr, out int staffId))
                        {
                            staff = await _context.Staff.FindAsync(staffId);
                        }
                        if (staff == null)
                        {
                            staff = await _context.Staff.FirstOrDefaultAsync(s => s.EmployeeId == teacherIdStr);
                        }

                        if (staff != null)
                        {
                            // BUG-001 FIX: Class Teacher assignments must not use SubjectId=1 hardcode
                            // Use first subject mapped to THIS class; default to 0 which the model must allow
                            var firstClassSubject = await _context.ClassSubjectMappings
                                .FirstOrDefaultAsync(m => m.ClassId == classGrade.ClassId);
                            var assignment = new TeacherAssignment
                            {
                                ClassId = classGrade.ClassId,
                                SectionLetter = secLetter,
                                TeacherId = staff.StaffId,
                                Role = "Class Teacher",
                                Status = "Active",
                                SubjectId = firstClassSubject?.SubjectId ?? 0
                            };
                            await _context.TeacherAssignments.AddAsync(assignment);
                        }
                    }
                }

                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                createdClassGrade = classGrade;
                sectionCount = sectionLetters.Count;
            });

            await LogAuditActionAsync("Create Class", $"Created class grade '{createdClassGrade?.ClassName}' with {sectionCount} sections.");

            return Ok(new { success = true, id = $"CL-{createdClassGrade?.ClassId}", message = "Class created successfully." });
        }

        [HttpPut("{id:int}")]
        [RequirePermission("academics.classes.class_management.edit")]
        public async Task<IActionResult> UpdateClassGrade(int id, [FromBody] CreateClassGradeDto dto)
        {
            var classObj = await _context.Classes.FindAsync(id);
            if (classObj == null)
            {
                return NotFound(new { success = false, message = "Class not found." });
            }

            var campus = !string.IsNullOrWhiteSpace(dto.CampusLocation)
                ? dto.CampusLocation.Trim()
                : (classObj.CampusLocation ?? string.Empty);
            var academicYear = !string.IsNullOrWhiteSpace(dto.AcademicYear)
                ? dto.AcademicYear.Trim()
                : (classObj.AcademicYear ?? string.Empty);

            var newClassName = dto.Name ?? dto.ClassName;
            if (!string.IsNullOrEmpty(newClassName) && newClassName != classObj.ClassName)
            {
                var normalizedInput = NormalizeClassName(newClassName);
                var existingClasses = await _context.Classes
                    .Where(c => (c.CampusLocation == campus || string.IsNullOrEmpty(c.CampusLocation)) && 
                                (c.AcademicYear == academicYear || string.IsNullOrEmpty(c.AcademicYear)) && 
                                c.ClassId != id)
                    .ToListAsync();

                if (existingClasses.Any(c => NormalizeClassName(c.ClassName ?? "") == normalizedInput))
                {
                    return BadRequest(new { success = false, message = "A duplicate class name already exists." });
                }

                classObj.ClassName = newClassName;
            }

            if (!string.IsNullOrWhiteSpace(dto.Status))
            {
                classObj.Status = dto.Status.Trim();
            }

            classObj.DisplayOrder = dto.DisplayOrder;

            if (dto.Remarks != null)
            {
                classObj.Remarks = dto.Remarks;
            }

            if (!string.IsNullOrWhiteSpace(dto.CampusLocation))
            {
                classObj.CampusLocation = dto.CampusLocation.Trim();
            }

            if (!string.IsNullOrWhiteSpace(dto.AcademicYear))
            {
                classObj.AcademicYear = dto.AcademicYear.Trim();
            }

            classObj.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            await LogAuditActionAsync("Update Class", $"Updated class grade ID {id}.");
            return Ok(new { success = true, message = "Class updated successfully." });
        }

        [HttpDelete("{id:int}")]
        [RequirePermission("academics.classes.class_management.delete")]
        public async Task<IActionResult> DeleteClassGrade(int id)
        {
            try
            {
                var classObj = await _context.Classes.FindAsync(id);
                if (classObj == null)
                {
                    return NotFound(new { success = false, message = "Class not found." });
                }

                // Check for truly active students enrolled in this class
                var hasActiveStudents = await _context.Students.AnyAsync(s => s.ClassId == id && !s.IsDeleted && (s.Status == "Active" || s.Status == "Enrolled" || s.Status == "Admitted"));
                if (hasActiveStudents)
                    return BadRequest(new { success = false, message = "Cannot delete class. Active students are currently assigned to it." });

                var hasTimetable = await _context.TimetableHeaders.AnyAsync(h => h.ClassId == id);
                if (hasTimetable)
                    return BadRequest(new { success = false, message = "Cannot delete class. It has timetable records. Please delete the timetable first." });

                // Unlink any non-enrolled admission applications pointing to this class
                var relatedAdmissions = await _context.Admissions.Where(s => s.ClassId == id).ToListAsync();
                foreach (var adm in relatedAdmissions)
                {
                    adm.ClassId = null;
                    adm.SectionLetter = null;
                }

                var relatedApplications = await _context.AdmissionApplications.Where(a => a.AppliedClassId == id).ToListAsync();
                foreach (var app in relatedApplications)
                {
                    app.AppliedClassId = null;
                }

                // Clean up teacher assignments and teacher subject assignments for this class
                var teacherAssignments = await _context.TeacherAssignments.Where(ta => ta.ClassId == id).ToListAsync();
                if (teacherAssignments.Any())
                {
                    _context.TeacherAssignments.RemoveRange(teacherAssignments);
                }

                var tsaRecords = await _context.TeacherSubjectAssignments.Where(tsa => tsa.ClassId == id).ToListAsync();
                if (tsaRecords.Any())
                {
                    _context.TeacherSubjectAssignments.RemoveRange(tsaRecords);
                }

                // Clean up subject mappings
                var subjectMappings = await _context.ClassSubjectMappings.Where(sm => sm.ClassId == id).ToListAsync();
                if (subjectMappings.Any())
                {
                    _context.ClassSubjectMappings.RemoveRange(subjectMappings);
                }

                // Clean up sections
                var sections = await _context.ClassSections.Where(sec => sec.ClassId == id).ToListAsync();
                if (sections.Any())
                {
                    _context.ClassSections.RemoveRange(sections);
                }

                // Remove any soft-deleted or inactive student stubs tied to this class
                var inactiveStudents = await _context.Students.Where(s => s.ClassId == id).ToListAsync();
                if (inactiveStudents.Any())
                {
                    _context.Students.RemoveRange(inactiveStudents);
                }

                _context.Classes.Remove(classObj);
                await _context.SaveChangesAsync();

                await LogAuditActionAsync("Delete Class", $"Deleted class grade '{classObj.ClassName}' (ID {id}).");
                return Ok(new { success = true, message = "Class deleted successfully." });
            }
            catch (DbUpdateException ex)
            {
                return BadRequest(new { success = false, message = "Cannot delete class. It is currently referenced by other records (e.g., sections, timetables, or student records) in the database.", details = ex.InnerException?.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = $"An error occurred: {ex.Message}", details = ex.InnerException?.Message });
            }
        }

        // --- SECTIONS SUB-ROUTES ---

        [HttpPost("{id:int}/sections")]
        [RequirePermission("academics.classes.class_management.edit")]
        public async Task<IActionResult> AddSection(int id, [FromBody] SectionCreateDto dto)
        {
            var classObj = await _context.Classes.FindAsync(id);
            if (classObj == null)
            {
                return NotFound(new { success = false, message = "Class not found." });
            }

            // Check if section letter already exists in class
            var exists = await _context.ClassSections
                .AnyAsync(s => s.ClassId == id && s.SectionName.ToLower() == dto.SectionLetter.ToLower());

            if (exists)
            {
                return BadRequest(new { success = false, message = $"Section '{dto.SectionLetter}' already exists in this class." });
            }

            var section = new ClassSection
            {
                ClassId = id,
                SectionName = dto.SectionLetter,
                Capacity = dto.Capacity,
                Status = dto.Status,
                Remarks = dto.Remarks
            };

            await _context.ClassSections.AddAsync(section);
            await _context.SaveChangesAsync();

            await LogAuditActionAsync("Add Section", $"Added section '{dto.SectionLetter}' to class ID {id}.");
            return Ok(new { success = true, message = "Section added successfully." });
        }

        [HttpPut("{id:int}/sections/{section_letter}")]
        [RequirePermission("academics.classes.class_management.edit")]
        public async Task<IActionResult> UpdateSection(int id, string section_letter, [FromBody] SectionUpdateDto dto)
        {
            var section = await _context.ClassSections
                .FirstOrDefaultAsync(s => s.ClassId == id && s.SectionName.ToLower() == section_letter.ToLower());

            if (section == null)
            {
                return NotFound(new { success = false, message = "Section not found." });
            }

            section.Capacity = dto.Capacity;
            section.Status = dto.Status;
            section.Remarks = dto.Remarks;

            await _context.SaveChangesAsync();
            await LogAuditActionAsync("Update Section", $"Updated section '{section_letter}' in class ID {id}.");
            return Ok(new { success = true, message = "Section updated successfully." });
        }

        [HttpDelete("{id:int}/sections/{section_letter}")]
        [RequirePermission("academics.classes.class_management.delete")]
        public async Task<IActionResult> DeleteSection(int id, string section_letter)
        {
            try
            {
                var section = await _context.ClassSections
                    .FirstOrDefaultAsync(s => s.ClassId == id && s.SectionName.ToLower() == section_letter.ToLower());

                if (section == null)
                {
                    return NotFound(new { success = false, message = "Section not found." });
                }

                // Check if active students are allocated to this section
                var hasStudents = await _context.Students
                    .AnyAsync(s => s.SectionId == section.SectionId && !s.IsDeleted && (s.Status == "Active" || s.Status == "Enrolled" || s.Status == "Admitted"));

                if (hasStudents)
                {
                    return BadRequest(new { success = false, message = "Cannot delete section. Active students are currently allocated to it." });
                }

                // Unlink any non-enrolled admission applications referencing this section
                var relatedAdmissions = await _context.Admissions
                    .Where(s => s.ClassId == id && s.SectionLetter == section_letter)
                    .ToListAsync();
                foreach (var adm in relatedAdmissions)
                {
                    adm.SectionLetter = null;
                }

                // Remove inactive or deleted students referencing this section to prevent FK block
                var inactiveStudents = await _context.Students
                    .Where(s => s.SectionId == section.SectionId)
                    .ToListAsync();
                if (inactiveStudents.Any())
                {
                    _context.Students.RemoveRange(inactiveStudents);
                }

                _context.ClassSections.Remove(section);

                // Clean up teacher_assignments for this section
                var assignments = await _context.TeacherAssignments
                    .Where(a => a.ClassId == id && a.SectionLetter.ToLower() == section_letter.ToLower())
                    .ToListAsync();
                _context.TeacherAssignments.RemoveRange(assignments);

                // Also clean up teacher_subject_assignments for this section (cross-module cleanup)
                var tsaAssignments = await _context.TeacherSubjectAssignments
                    .Where(tsa => tsa.ClassId == id && tsa.SectionId == section.SectionId)
                    .ToListAsync();
                _context.TeacherSubjectAssignments.RemoveRange(tsaAssignments);

                await _context.SaveChangesAsync();
                await LogAuditActionAsync("Delete Section", $"Deleted section '{section_letter}' from class ID {id}.");
                return Ok(new { success = true, message = "Section deleted successfully." });
            }
            catch (DbUpdateException)
            {
                return BadRequest(new { success = false, message = "Cannot delete section. It is currently referenced by other records (e.g., timetables, attendance, or student records) in the database." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = $"An error occurred: {ex.Message}", details = ex.InnerException?.Message });
            }
        }

        // --- SUBJECTS SUB-ROUTES ---

        [HttpPost("{id:int}/subjects")]
        [RequirePermission("academics.classes.class_management.assign")]
        public async Task<IActionResult> MapSubject(int id, [FromBody] SubjectMapDto dto)
        {
            var classObj = await _context.Classes.FindAsync(id);
            if (classObj == null)
            {
                return NotFound(new { success = false, message = "Class not found." });
            }

            var subject = await _context.Subjects
                .FirstOrDefaultAsync(s => (s.SubjectName ?? "").ToLower() == (dto.SubjectName ?? "").ToLower());

            if (subject == null)
            {
                // BUG-002 & BUG-012 FIX: assign valid DeptId and unique subject code
                var defaultDept = await _context.Departments.FirstOrDefaultAsync(d => d.Status == "Active");
                int safeDeptId = defaultDept?.DepartmentId ?? 1;
                var baseCode = dto.SubjectName.ToUpper().Replace(" ", "").Substring(0, Math.Min(4, dto.SubjectName.Length));
                var candidateCode = baseCode + "101";
                int codeSeq = 101;
                while (await _context.Subjects.AnyAsync(s => s.SubjectCode == candidateCode))
                {
                    codeSeq++;
                    candidateCode = baseCode + codeSeq;
                }
                subject = new Subject
                {
                    SubjectName = dto.SubjectName,
                    SubjectCode = candidateCode,
                    CourseCode = baseCode,
                    DepartmentId = safeDeptId
                };
                await _context.Subjects.AddAsync(subject);
                await _context.SaveChangesAsync();
            }

            // Check duplicate mapping
            var alreadyMapped = await _context.ClassSubjectMappings
                .AnyAsync(sm => sm.ClassId == id && sm.SubjectId == subject.SubjectId);

            if (alreadyMapped)
            {
                return BadRequest(new { success = false, message = "Subject is already mapped to this class." });
            }

            var mapping = new ClassSubjectMapping
            {
                ClassId = id,
                SubjectId = subject.SubjectId,
                WeeklyPeriods = dto.WeeklyPeriods
            };

            await _context.ClassSubjectMappings.AddAsync(mapping);
            await _context.SaveChangesAsync();

            await LogAuditActionAsync("Map Subject", $"Mapped subject '{dto.SubjectName}' to class ID {id}.");
            return Ok(new { success = true, message = "Subject mapped successfully." });
        }

        [HttpDelete("{id:int}/subjects/{subject_id:int}")]
        [RequirePermission("academics.classes.class_management.assign")]
        public async Task<IActionResult> RemoveSubject(int id, int subject_id)
        {
            var mapping = await _context.ClassSubjectMappings
                .FirstOrDefaultAsync(sm => sm.ClassId == id && sm.SubjectId == subject_id);

            if (mapping == null)
            {
                return NotFound(new { success = false, message = "Subject mapping not found." });
            }

            _context.ClassSubjectMappings.Remove(mapping);

            // Clean up teacher assignments for this class and subject
            var assignments = await _context.TeacherAssignments
                .Where(a => a.ClassId == id && a.SubjectId == subject_id)
                .ToListAsync();
            _context.TeacherAssignments.RemoveRange(assignments);

            await _context.SaveChangesAsync();
            await LogAuditActionAsync("Remove Subject", $"Removed subject ID {subject_id} mapping from class ID {id}.");
            return Ok(new { success = true, message = "Subject mapping removed successfully." });
        }

        // --- TEACHERS SUB-ROUTES ---

        [HttpPost("{id:int}/sections/{section_letter}/assign-teacher")]
        [RequirePermission("academics.classes.class_management.assign")]
        public async Task<IActionResult> AssignTeacher(int id, string section_letter, [FromBody] AssignTeacherDto dto)
        {
            var classObj = await _context.Classes.FindAsync(id);
            if (classObj == null)
            {
                return NotFound(new { success = false, message = "Class not found." });
            }

            var cleanSec = section_letter.Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
            var prefixedSec = "Section " + cleanSec;

            // Handle Unassign request
            if (string.IsNullOrWhiteSpace(dto.TeacherId) || dto.TeacherId.Trim() == "0" || dto.TeacherId.Trim().Equals("unassigned", StringComparison.OrdinalIgnoreCase))
            {
                if (dto.Role == "Class Teacher")
                {
                    var existingCTs = await _context.TeacherAssignments
                        .Where(a => a.ClassId == id &&
                            (a.SectionLetter.ToLower() == section_letter.ToLower() ||
                             a.SectionLetter.ToLower() == cleanSec.ToLower() ||
                             a.SectionLetter.ToLower() == prefixedSec.ToLower()) &&
                            a.Role == "Class Teacher")
                        .ToListAsync();

                    if (existingCTs.Any())
                    {
                        _context.TeacherAssignments.RemoveRange(existingCTs);
                        await _context.SaveChangesAsync();
                    }
                    return Ok(new { success = true, message = "Class teacher unassigned successfully." });
                }
            }

            Staff? staff = null;
            var cleanTeacherId = (dto.TeacherId ?? "").Trim();
            var cleanNumeric = cleanTeacherId.Replace("STF-", "", StringComparison.OrdinalIgnoreCase).Trim();

            if (int.TryParse(cleanTeacherId, out int staffId))
            {
                staff = await _context.Staff.FindAsync(staffId);
            }
            if (staff == null && int.TryParse(cleanNumeric, out int numericId))
            {
                staff = await _context.Staff.FindAsync(numericId);
            }
            if (staff == null)
            {
                staff = await _context.Staff.FirstOrDefaultAsync(s => s.EmployeeId == cleanTeacherId || s.EmployeeId == dto.TeacherId);
            }
            if (staff == null)
            {
                staff = await _context.Staff.FirstOrDefaultAsync(s => s.StaffId.ToString() == cleanTeacherId);
            }
            if (staff == null)
            {
                var lowerTeacherId = cleanTeacherId.ToLower();
                staff = await _context.Staff.FirstOrDefaultAsync(s =>
                    ((s.FirstName ?? "") + " " + (s.LastName ?? "")).ToLower() == lowerTeacherId ||
                    ((s.LastName ?? "") + " " + (s.FirstName ?? "")).ToLower() == lowerTeacherId ||
                    (s.DisplayName != null && s.DisplayName.ToLower() == lowerTeacherId) ||
                    (s.FirstName != null && s.FirstName.ToLower() == lowerTeacherId) ||
                    (s.LastName != null && s.LastName.ToLower() == lowerTeacherId) ||
                    ((s.FirstName ?? "") + " " + (s.LastName ?? "")).ToLower().Contains(lowerTeacherId) ||
                    lowerTeacherId.Contains(((s.FirstName ?? "") + " " + (s.LastName ?? "")).ToLower()));
            }

            if (staff == null)
            {
                return NotFound(new { success = false, message = "Teacher record not found." });
            }

            int subjectId = 0;
            if (!string.IsNullOrEmpty(dto.SubjectName))
            {
                var cleanSubName = dto.SubjectName.Trim().ToLower();
                var subject = await _context.Subjects
                    .FirstOrDefaultAsync(s => (s.SubjectName ?? "").ToLower() == cleanSubName ||
                                              (s.SubjectCode != null && s.SubjectCode.ToLower() == cleanSubName));
                if (subject != null)
                {
                    subjectId = subject.SubjectId;
                }
                else
                {
                    if (int.TryParse(dto.SubjectName, out int parsedSubId))
                    {
                        var subById = await _context.Subjects.FindAsync(parsedSubId);
                        if (subById != null) subjectId = subById.SubjectId;
                    }
                    if (subjectId == 0 && dto.Role != "Class Teacher")
                    {
                        return BadRequest(new { success = false, message = $"Subject '{dto.SubjectName}' not found in the system. Please map the subject to this class first." });
                    }
                }
            }

            if (subjectId == 0 && dto.Role == "Class Teacher")
            {
                // Smart Subject Resolution: match staff primary subject or department with class subjects
                var classSubjectIds = await _context.ClassSubjectMappings
                    .Where(sm => sm.ClassId == id)
                    .Select(sm => sm.SubjectId)
                    .ToListAsync();

                if (!string.IsNullOrEmpty(staff.PrimarySubject))
                {
                    var staffPrimSub = staff.PrimarySubject.Trim().ToLower();
                    var matchedClassSub = await _context.Subjects
                        .Where(s => classSubjectIds.Contains(s.SubjectId) &&
                                    ((s.SubjectName != null && s.SubjectName.ToLower() == staffPrimSub) ||
                                     (s.SubjectCode != null && s.SubjectCode.ToLower() == staffPrimSub) ||
                                     (s.SubjectName != null && s.SubjectName.ToLower().Contains(staffPrimSub)) ||
                                     (s.SubjectName != null && staffPrimSub.Contains(s.SubjectName.ToLower()))))
                        .FirstOrDefaultAsync();

                    if (matchedClassSub != null)
                    {
                        subjectId = matchedClassSub.SubjectId;
                    }
                }

                if (subjectId == 0 && !string.IsNullOrEmpty(staff.Department))
                {
                    var staffDept = staff.Department.Trim().ToLower();
                    var matchedDeptSub = await _context.Subjects
                        .Where(s => classSubjectIds.Contains(s.SubjectId) &&
                                    ((s.SubjectName != null && s.SubjectName.ToLower() == staffDept) ||
                                     (s.SubjectCode != null && s.SubjectCode.ToLower() == staffDept) ||
                                     (s.SubjectName != null && s.SubjectName.ToLower().Contains(staffDept)) ||
                                     (s.SubjectName != null && staffDept.Contains(s.SubjectName.ToLower()))))
                        .FirstOrDefaultAsync();

                    if (matchedDeptSub != null)
                    {
                        subjectId = matchedDeptSub.SubjectId;
                    }
                }

                // If still not matched, check if teacher is already assigned to a subject in this section
                if (subjectId == 0)
                {
                    var sectionRecord = await _context.ClassSections
                        .FirstOrDefaultAsync(s => s.ClassId == id &&
                            (s.SectionName.ToLower() == section_letter.ToLower() ||
                             s.SectionName.ToLower() == cleanSec.ToLower() ||
                             s.SectionName.ToLower() == prefixedSec.ToLower()));

                    if (sectionRecord != null)
                    {
                        var tsaRecord = await _context.TeacherSubjectAssignments
                            .FirstOrDefaultAsync(tsa => tsa.ClassId == id && tsa.SectionId == sectionRecord.SectionId && tsa.StaffId == staff.StaffId);
                        if (tsaRecord != null)
                        {
                            subjectId = tsaRecord.SubjectId;
                        }
                    }
                }

                // Fallback to first class subject mapping if available
                if (subjectId == 0)
                {
                    var firstClassSub = await _context.ClassSubjectMappings
                        .Where(sm => sm.ClassId == id)
                        .Select(sm => sm.SubjectId)
                        .FirstOrDefaultAsync();
                    if (firstClassSub > 0)
                    {
                        subjectId = firstClassSub;
                    }
                }
            }

            if (subjectId == 0 && dto.Role != "Class Teacher")
            {
                return BadRequest(new { success = false, message = "Subject name is required when assigning a Subject Teacher." });
            }

            int? finalSubjectId = subjectId > 0 ? subjectId : null;

            if (dto.Role == "Class Teacher")
            {
                // Ensure teacher is flagged as eligible for class teacher
                if (staff.IsClassTeacherEligible != true)
                {
                    staff.IsClassTeacherEligible = true;
                }

                // Unassign or update any existing Class Teacher for this section
                var existingClassTeachers = await _context.TeacherAssignments
                    .Where(a => a.ClassId == id &&
                        (a.SectionLetter.ToLower() == section_letter.ToLower() ||
                         a.SectionLetter.ToLower() == cleanSec.ToLower() ||
                         a.SectionLetter.ToLower() == prefixedSec.ToLower()) &&
                        a.Role == "Class Teacher")
                    .ToListAsync();

                var existingCt = existingClassTeachers.FirstOrDefault();
                if (existingCt != null)
                {
                    existingCt.TeacherId = staff.StaffId;
                    existingCt.Status = "Active";
                    existingCt.SubjectId = finalSubjectId;
                    existingCt.SectionLetter = section_letter;

                    if (existingClassTeachers.Count > 1)
                    {
                        _context.TeacherAssignments.RemoveRange(existingClassTeachers.Skip(1));
                    }
                }
                else
                {
                    await _context.TeacherAssignments.AddAsync(new TeacherAssignment
                    {
                        ClassId = id,
                        SectionLetter = section_letter,
                        TeacherId = staff.StaffId,
                        Role = dto.Role,
                        Status = "Active",
                        SubjectId = finalSubjectId
                    });
                }
            }
            else
            {
                // Prevent duplicate assignments for same class/section/subject (regardless of previous role)
                var existingAssignments = await _context.TeacherAssignments
                    .Where(a => a.ClassId == id &&
                        (a.SectionLetter.ToLower() == section_letter.ToLower() ||
                         a.SectionLetter.ToLower() == cleanSec.ToLower() ||
                         a.SectionLetter.ToLower() == prefixedSec.ToLower()) &&
                        a.SubjectId == subjectId)
                    .ToListAsync();

                var existingAssignment = existingAssignments.FirstOrDefault();
                if (existingAssignment != null)
                {
                    existingAssignment.TeacherId = staff.StaffId;
                    existingAssignment.Role = dto.Role;
                    existingAssignment.Status = "Active";
                    existingAssignment.SectionLetter = section_letter;

                    if (existingAssignments.Count > 1)
                    {
                        _context.TeacherAssignments.RemoveRange(existingAssignments.Skip(1));
                    }
                }
                else
                {
                    await _context.TeacherAssignments.AddAsync(new TeacherAssignment
                    {
                        ClassId = id,
                        SectionLetter = section_letter,
                        TeacherId = staff.StaffId,
                        Role = dto.Role,
                        Status = "Active",
                        SubjectId = finalSubjectId
                    });
                }
            }

            // Sync to teacher_subject_assignments (used by Timetable & Attendance modules)
            var section = await _context.ClassSections
                .FirstOrDefaultAsync(s => s.ClassId == id &&
                    (s.SectionName.ToLower() == section_letter.ToLower() ||
                     s.SectionName.ToLower() == cleanSec.ToLower() ||
                     s.SectionName.ToLower() == prefixedSec.ToLower()));

            if (section != null && subjectId > 0)
            {
                var existingTsas = await _context.TeacherSubjectAssignments
                    .Where(tsa => tsa.ClassId == id && tsa.SectionId == section.SectionId && tsa.SubjectId == subjectId)
                    .ToListAsync();

                if (existingTsas.Any())
                {
                    // Only update if it's explicitly a Subject Teacher assignment or if the existing TSA is unassigned or belongs to this teacher
                    if (dto.Role == "Subject Teacher" || existingTsas.All(tsa => tsa.StaffId == staff.StaffId || tsa.StaffId <= 0))
                    {
                        foreach (var tsa in existingTsas)
                        {
                            tsa.StaffId = staff.StaffId;
                        }
                    }
                }
                else
                {
                    await _context.TeacherSubjectAssignments.AddAsync(new TeacherSubjectAssignment
                    {
                        ClassId = id,
                        SectionId = section.SectionId,
                        SubjectId = subjectId,
                        StaffId = staff.StaffId
                    });
                }
            }

            await _context.SaveChangesAsync();

            await LogAuditActionAsync("Assign Teacher", $"Assigned teacher '{staff.FirstName} {staff.LastName}' as {dto.Role} to section '{section_letter}' in class ID {id}.");
            return Ok(new { success = true, message = "Teacher assigned successfully." });
        }

        [HttpDelete("{id:int}/sections/{section_letter}/subjects/{subject_id:int}/unassign-teacher")]
        [RequirePermission("academics.classes.class_management.assign")]
        public async Task<IActionResult> UnassignTeacher(int id, string section_letter, int subject_id)
        {
            var cleanSec = section_letter.Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
            var prefixedSec = "Section " + cleanSec;

            // Remove from teacher_assignments
            var assignments = await _context.TeacherAssignments
                .Where(a => a.ClassId == id &&
                    (a.SectionLetter.ToLower() == section_letter.ToLower() ||
                     a.SectionLetter.ToLower() == cleanSec.ToLower() ||
                     a.SectionLetter.ToLower() == prefixedSec.ToLower()) &&
                    a.SubjectId == subject_id)
                .ToListAsync();
            _context.TeacherAssignments.RemoveRange(assignments);

            // Also remove from teacher_subject_assignments
            var section = await _context.ClassSections
                .FirstOrDefaultAsync(s => s.ClassId == id &&
                    (s.SectionName.ToLower() == section_letter.ToLower() ||
                     s.SectionName.ToLower() == cleanSec.ToLower() ||
                     s.SectionName.ToLower() == prefixedSec.ToLower()));

            if (section != null)
            {
                var tsaRecords = await _context.TeacherSubjectAssignments
                    .Where(tsa => tsa.ClassId == id && tsa.SectionId == section.SectionId && tsa.SubjectId == subject_id)
                    .ToListAsync();
                _context.TeacherSubjectAssignments.RemoveRange(tsaRecords);
            }

            await _context.SaveChangesAsync();
            await LogAuditActionAsync("Unassign Teacher", $"Unassigned teacher from subject ID {subject_id} in class ID {id}, section '{section_letter}'.");
            return Ok(new { success = true, message = "Teacher unassigned successfully." });
        }

        // --- STUDENTS SUB-ROUTES ---

        [HttpGet("{id:int}/students")]
        [RequirePermission("academics.classes.class_management.view")]
        public async Task<IActionResult> GetClassStudents(int id, [FromQuery] string? section)
        {
            var classObj = await _context.Classes.FindAsync(id);
            if (classObj == null)
            {
                return NotFound(new { success = false, message = "Class not found." });
            }

            var enrolledQuery = _context.Students
                .AsNoTracking()
                .Include(s => s.ClassGrade)
                .Include(s => s.ClassSection)
                .Where(s => s.ClassId == id && !s.IsDeleted);

            if (!string.IsNullOrEmpty(section))
            {
                var cleanSec = section.ToLower().Replace("section", "").Trim();
                enrolledQuery = enrolledQuery.Where(s => s.ClassSection != null &&
                    (s.ClassSection.SectionName.ToLower() == section.ToLower() ||
                     s.ClassSection.SectionName.ToLower().Replace("section", "").Trim() == cleanSec));
            }

            var enrolledStudents = await enrolledQuery.ToListAsync();

            List<StudentResponseDto> response;
            if (enrolledStudents.Any())
            {
                response = enrolledStudents.Select(s =>
                {
                    var names = (s.StudentName ?? "").Split(new[] { ' ' }, 2);
                    var fName = names.Length > 0 ? names[0] : "";
                    var lName = names.Length > 1 ? names[1] : "";

                    return new StudentResponseDto
                    {
                        Id = s.StudentId.ToString(),
                        AdmissionNo = s.AdmissionNumber ?? "",
                        RollNo = s.RollNumber ?? "",
                        FirstName = fName,
                        LastName = lName,
                        Gender = s.Gender ?? "Male",
                        Dob = s.DateOfBirth?.ToString("yyyy-MM-ddTHH:mm:ssZ") ?? "",
                        ClassName = s.ClassGrade?.ClassName ?? classObj.ClassName ?? "",
                        Section = s.ClassSection?.SectionName ?? "",
                        FatherName = s.FatherName ?? "",
                        FatherPhone = s.FatherMobile ?? "",
                        Email = s.Email ?? "",
                        Status = s.Status == "Enrolled" || s.Status == "Active" ? "Active" : s.Status,
                        TotalFee = 0,
                        PaidFee = 0,
                        DueFee = 0,
                        AttendancePct = 0,
                        Gpa = 0
                    };
                }).ToList();
            }
            else
            {
                var query = _context.Admissions
                    .Where(s => s.ClassId == id && !s.IsDeleted);

                if (!string.IsNullOrEmpty(section))
                {
                    query = query.Where(s => (s.SectionLetter ?? "").ToLower() == section.ToLower());
                }

                var students = await query.ToListAsync();

                response = students.Select(s =>
                {
                    var names = (s.StudentName ?? "").Split(new[] { ' ' }, 2);
                    var fName = names.Length > 0 ? names[0] : "";
                    var lName = names.Length > 1 ? names[1] : "";

                    return new StudentResponseDto
                    {
                        Id = s.AdmissionId.ToString(),
                        AdmissionNo = s.ApplicationNo ?? "",
                        RollNo = s.RollNo,
                        FirstName = fName,
                        LastName = lName,
                        Gender = s.Gender ?? "Male",
                        Dob = s.Dob?.ToString("yyyy-MM-ddTHH:mm:ssZ") ?? "",
                        ClassName = classObj.ClassName ?? "",
                        Section = s.SectionLetter ?? "",
                        FatherName = s.FatherName ?? "",
                        FatherPhone = s.FatherMobile ?? "",
                        Email = "",
                        Status = s.Status == "Enrolled" || s.Status == "Active" ? "Active" : "Inactive",
                        TotalFee = 0,
                        PaidFee = 0,
                        DueFee = 0,
                        AttendancePct = 0,
                        Gpa = 0
                    };
                }).ToList();
            }
            return Ok(response);
        }

        [HttpPut("/api/students/{student_id}/allocate")]
        [RequirePermission("academics.classes.class_management.assign")]
        public async Task<IActionResult> AllocateStudent(string student_id, [FromBody] StudentAllocateDto dto)
        {
            // Parse student ID (format can be "STD-123", raw "123", or admission number "ADM-...")
            int numericId = 0;
            if (student_id.StartsWith("STD-", StringComparison.OrdinalIgnoreCase))
            {
                int.TryParse(student_id.Replace("STD-", ""), out numericId);
            }
            else
            {
                int.TryParse(student_id, out numericId);
            }

            // 1. Find the student in Students table
            Student? studentEntity = null;
            if (numericId > 0)
            {
                studentEntity = await _context.Students
                    .Include(s => s.ClassGrade)
                    .Include(s => s.ClassSection)
                    .FirstOrDefaultAsync(s => s.StudentId == numericId);
            }
            if (studentEntity == null)
            {
                studentEntity = await _context.Students
                    .Include(s => s.ClassGrade)
                    .Include(s => s.ClassSection)
                    .FirstOrDefaultAsync(s => s.AdmissionNumber == student_id);
            }

            // 2. Find the admission in Admissions table
            Admission? admission = null;
            if (numericId > 0)
            {
                admission = await _context.Admissions.FirstOrDefaultAsync(a => a.AdmissionId == numericId);
            }
            if (admission == null)
            {
                admission = await _context.Admissions.FirstOrDefaultAsync(a => a.ApplicationNo == student_id);
            }
            if (admission == null && studentEntity != null && !string.IsNullOrEmpty(studentEntity.AdmissionNumber))
            {
                admission = await _context.Admissions.FirstOrDefaultAsync(a => a.ApplicationNo == studentEntity.AdmissionNumber);
            }
            if (studentEntity == null && admission != null && !string.IsNullOrEmpty(admission.ApplicationNo))
            {
                studentEntity = await _context.Students
                    .Include(s => s.ClassGrade)
                    .Include(s => s.ClassSection)
                    .FirstOrDefaultAsync(s => s.AdmissionNumber == admission.ApplicationNo);
            }

            // 3. Fallback: Search AdmissionApplications table (enrolled / admitted only)
            if (studentEntity == null && admission == null)
            {
                var app = await _context.AdmissionApplications.FirstOrDefaultAsync(a => 
                    !a.IsDeleted && (a.Status == "Enrolled" || a.Status == "Admitted" || a.Status == "Active") &&
                    (a.RegistrationNo == student_id || 
                    a.AdmissionNo == student_id || 
                    (numericId > 0 && a.Id == numericId)));
                if (app != null)
                {
                    if (!string.IsNullOrEmpty(app.AdmissionNo))
                    {
                        studentEntity = await _context.Students
                            .Include(s => s.ClassGrade)
                            .Include(s => s.ClassSection)
                            .FirstOrDefaultAsync(s => s.AdmissionNumber == app.AdmissionNo);
                        admission = await _context.Admissions.FirstOrDefaultAsync(a => a.ApplicationNo == app.AdmissionNo);
                    }
                    if (studentEntity == null && !string.IsNullOrEmpty(app.RegistrationNo))
                    {
                        studentEntity = await _context.Students
                            .Include(s => s.ClassGrade)
                            .Include(s => s.ClassSection)
                            .FirstOrDefaultAsync(s => s.AdmissionNumber == app.RegistrationNo);
                    }
                    if (admission == null && !string.IsNullOrEmpty(app.RegistrationNo))
                    {
                        admission = await _context.Admissions.FirstOrDefaultAsync(a => a.ApplicationNo == app.RegistrationNo);
                    }
                }
            }

            if (studentEntity == null && admission == null)
            {
                return NotFound(new { success = false, message = "Student not found." });
            }

            int? targetClassId = studentEntity?.ClassId ?? admission?.ClassId;
            if (targetClassId == null || targetClassId <= 0)
            {
                var firstClass = await _context.Classes.FirstOrDefaultAsync(c => c.Status == "Active");
                targetClassId = firstClass?.ClassId ?? 1;
            }

            bool isDeallocation = string.IsNullOrWhiteSpace(dto.SectionLetter) || 
                                  dto.SectionLetter.Equals("Unassigned", StringComparison.OrdinalIgnoreCase) || 
                                  dto.SectionLetter.Equals("None", StringComparison.OrdinalIgnoreCase);

            if (isDeallocation)
            {
                if (admission != null)
                {
                    admission.SectionLetter = null;
                    admission.RollNo = null;
                    _context.Entry(admission).State = EntityState.Modified;
                }
                if (studentEntity != null)
                {
                    var unassignedSec = await _context.ClassSections
                        .FirstOrDefaultAsync(s => s.ClassId == targetClassId.Value && 
                            (s.SectionName.ToLower() == "unassigned" || s.SectionName.ToLower() == "none"));
                    if (unassignedSec == null)
                    {
                        unassignedSec = new ClassSection
                        {
                            ClassId = targetClassId.Value,
                            SectionName = "Unassigned",
                            Capacity = 999,
                            Status = "Active"
                        };
                        await _context.ClassSections.AddAsync(unassignedSec);
                        await _context.SaveChangesAsync();
                    }
                    studentEntity.SectionId = unassignedSec.SectionId;
                    studentEntity.RollNumber = $"U-{studentEntity.StudentId}";
                    studentEntity.UpdatedAt = DateTime.UtcNow;
                    _context.Entry(studentEntity).State = EntityState.Modified;
                }
                try
                {
                    await _context.SaveChangesAsync();
                }
                catch (Exception ex)
                {
                    return StatusCode(500, new { success = false, message = $"Failed to de-allocate student: {ex.Message}" });
                }
                string sName = studentEntity?.StudentName ?? admission?.StudentName ?? "Student";
                await LogAuditActionAsync("Deallocate Student", $"De-allocated student '{sName}' ({student_id}).");
                return Ok(new { success = true, message = "Student de-allocated successfully." });
            }

            // Clean section letter (e.g. "Section B" -> "B", "B" -> "B")
            string cleanLetter = dto.SectionLetter.Trim();
            if (cleanLetter.StartsWith("Section ", StringComparison.OrdinalIgnoreCase))
            {
                cleanLetter = cleanLetter.Substring(8).Trim();
            }

            // Find or dynamically create target ClassSection
            var classSections = await _context.ClassSections
                .Where(s => s.ClassId == targetClassId.Value)
                .ToListAsync();

            var section = classSections.FirstOrDefault(s =>
                string.Equals(s.SectionName?.Trim(), cleanLetter, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(s.SectionName?.Trim(), $"Section {cleanLetter}", StringComparison.OrdinalIgnoreCase) ||
                (cleanLetter.Length == 1 && (s.SectionName ?? "").Trim().EndsWith(cleanLetter, StringComparison.OrdinalIgnoreCase))
            );

            if (section == null)
            {
                section = new ClassSection
                {
                    ClassId = targetClassId.Value,
                    SectionName = cleanLetter,
                    Capacity = 40,
                    Status = "Active"
                };
                await _context.ClassSections.AddAsync(section);
                await _context.SaveChangesAsync();
            }

            var currentCount = await _context.Students
                .CountAsync(s => s.ClassId == targetClassId.Value && s.SectionId == section.SectionId && !s.IsDeleted && (studentEntity == null || s.StudentId != studentEntity.StudentId));

            // Auto-expand section capacity if needed so admin section allocations are never blocked
            if (section.Capacity <= 0 || currentCount >= section.Capacity)
            {
                section.Capacity = Math.Max(section.Capacity + 10, currentCount + 10);
                _context.Entry(section).State = EntityState.Modified;
            }

            // Guarantee a unique roll number for (AcademicYearId, ClassId, SectionId, RollNumber)
            string assignedRoll = !string.IsNullOrWhiteSpace(dto.RollNo) ? dto.RollNo.Trim() : $"R-{currentCount + 1}";
            int rollSeq = currentCount + 1;
            int acYearId = studentEntity?.AcademicYearId ?? 1;
            while (await _context.Students.AnyAsync(s => 
                s.AcademicYearId == acYearId && 
                s.ClassId == targetClassId.Value && 
                s.SectionId == section.SectionId && 
                s.RollNumber == assignedRoll && 
                (studentEntity == null || s.StudentId != studentEntity.StudentId)))
            {
                rollSeq++;
                assignedRoll = $"R-{rollSeq}";
            }

            if (admission != null)
            {
                admission.SectionLetter = cleanLetter;
                admission.RollNo = assignedRoll;
                admission.ClassId = targetClassId.Value;
                _context.Entry(admission).State = EntityState.Modified;
            }

            if (studentEntity != null)
            {
                studentEntity.SectionId = section.SectionId;
                studentEntity.RollNumber = assignedRoll;
                studentEntity.ClassId = targetClassId.Value;
                studentEntity.UpdatedAt = DateTime.UtcNow;
                _context.Entry(studentEntity).State = EntityState.Modified;
            }

            // Keep AdmissionApplications in sync
            var admApp = await _context.AdmissionApplications.FirstOrDefaultAsync(a => 
                (studentEntity != null && !string.IsNullOrEmpty(studentEntity.AdmissionNumber) && a.AdmissionNo == studentEntity.AdmissionNumber) ||
                (admission != null && !string.IsNullOrEmpty(admission.ApplicationNo) && a.RegistrationNo == admission.ApplicationNo) ||
                a.RegistrationNo == student_id || 
                a.AdmissionNo == student_id);
            if (admApp != null)
            {
                admApp.AppliedClassId = targetClassId.Value;
                _context.Entry(admApp).State = EntityState.Modified;
            }

            try
            {
                await _context.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = $"Failed to save student allocation to database: {ex.Message}" });
            }

            string studentName = studentEntity?.StudentName ?? admission?.StudentName ?? "Student";
            await LogAuditActionAsync("Allocate Student", $"Allocated student '{studentName}' ({student_id}) to section '{cleanLetter}' with roll no '{assignedRoll}'.");

            return Ok(new { 
                success = true, 
                message = $"Allocated student to Section {cleanLetter} successfully.",
                sectionId = section.SectionId,
                sectionLetter = cleanLetter,
                rollNo = assignedRoll
            });
        }

        [HttpPost("{id:int}/auto-allocate")]
        [RequirePermission("academics.classes.class_management.assign")]
        public async Task<IActionResult> AutoAllocate(int id)
        {
            var classObj = await _context.Classes.FindAsync(id);
            if (classObj == null)
            {
                return NotFound(new { success = false, message = "Class not found." });
            }

            var sections = await _context.ClassSections
                .Where(s => s.ClassId == id && s.Status == "Active")
                .ToListAsync();

            if (!sections.Any())
            {
                return BadRequest(new { success = false, message = "Please configure active class sections first." });
            }

            var unassignedStudents = await _context.Admissions
                .Where(s => s.ClassId == id && (s.SectionLetter == null || s.SectionLetter == "") && !s.IsDeleted)
                .ToListAsync();

            var allClassStudents = await _context.Students
                .Where(s => s.ClassId == id && !s.IsDeleted)
                .ToListAsync();

            var sectionCounts = new Dictionary<int, int>();
            foreach (var sec in sections)
            {
                sectionCounts[sec.SectionId] = allClassStudents.Count(s => s.SectionId == sec.SectionId);
            }

            int allocatedCount = 0;
            foreach (var student in unassignedStudents)
            {
                var targetSection = sections
                    .Where(sec => sectionCounts[sec.SectionId] < sec.Capacity)
                    .OrderBy(sec => sectionCounts[sec.SectionId])
                    .FirstOrDefault();

                if (targetSection == null)
                    break; // All sections full

                var cleanSec = (targetSection.SectionName ?? "").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
                var currentCount = sectionCounts[targetSection.SectionId];
                var roll = $"R-{currentCount + 1}";

                student.SectionLetter = cleanSec;
                student.RollNo = roll;

                // Sync with Students table
                var match = allClassStudents.FirstOrDefault(s => 
                    s.AdmissionNumber == student.ApplicationNo || 
                    (s.StudentName.ToLower() == (student.StudentName ?? "").ToLower().Trim() && s.FatherMobile == student.FatherMobile));
                if (match != null)
                {
                    match.SectionId = targetSection.SectionId;
                    match.RollNumber = roll;
                    match.UpdatedAt = DateTime.UtcNow;
                }

                sectionCounts[targetSection.SectionId]++;
                allocatedCount++;
            }

            // Also check any students in Students table whose section isn't set or invalid
            var validSecIds = sections.Select(s => s.SectionId).ToHashSet();
            var unassignedEntities = allClassStudents.Where(s => !validSecIds.Contains(s.SectionId)).ToList();
            foreach (var st in unassignedEntities)
            {
                var targetSection = sections
                    .Where(sec => sectionCounts[sec.SectionId] < sec.Capacity)
                    .OrderBy(sec => sectionCounts[sec.SectionId])
                    .FirstOrDefault();

                if (targetSection == null) break;

                var cleanSec = (targetSection.SectionName ?? "").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
                var currentCount = sectionCounts[targetSection.SectionId];
                var roll = $"R-{currentCount + 1}";

                st.SectionId = targetSection.SectionId;
                st.RollNumber = roll;
                st.UpdatedAt = DateTime.UtcNow;

                var matchAdm = await _context.Admissions.FirstOrDefaultAsync(a => a.ApplicationNo == st.AdmissionNumber);
                if (matchAdm != null)
                {
                    matchAdm.SectionLetter = cleanSec;
                    matchAdm.RollNo = roll;
                }

                sectionCounts[targetSection.SectionId]++;
                allocatedCount++;
            }

            await _context.SaveChangesAsync();
            await LogAuditActionAsync("Auto Allocate Students", $"Allocated {allocatedCount} students evenly to sections in class '{classObj.ClassName}' (ID {id}).");

            return Ok(new { success = true, count = allocatedCount, message = $"Auto-allocated {allocatedCount} students evenly among active sections." });
        }

        // =========================================================
        // PRIVATE HELPER METHODS
        // =========================================================

        private string NormalizeClassName(string name)
        {
            if (string.IsNullOrEmpty(name)) return "";
            var normalized = name.ToLowerInvariant();
            // Use word-boundary pattern to avoid false positives (e.g. "Classic" matching "class")
            normalized = System.Text.RegularExpressions.Regex.Replace(normalized, @"\b(class|grade|std|standard)\b", "").Trim();
            // Collapse multiple spaces
            normalized = System.Text.RegularExpressions.Regex.Replace(normalized, @"\s+", " ").Trim();
            return normalized;
        }

        private async Task LogAuditActionAsync(string action, string details)
        {
            int? userId = null;
            var userIdClaim = User.FindFirst("id")?.Value ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (int.TryParse(userIdClaim, out int uid))
            {
                userId = uid;
            }

            var log = new AuditLog
            {
                UserId = userId,
                UserName = User.Identity?.Name ?? "Admin",
                UserRole = User.FindFirst(ClaimTypes.Role)?.Value ?? "Admin",
                Action = action,
                Details = details,
                IpAddress = Request.HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1",
                Timestamp = DateTime.UtcNow
            };

            await _context.AuditLogs.AddAsync(log);
            await _context.SaveChangesAsync();
        }
    }
}
