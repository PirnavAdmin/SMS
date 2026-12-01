using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.AcademicManagement;
using SMS.Api.Models.AcademicManagement;

namespace SMS.Api.Controllers.AcademicManagement
{
    [ApiController]
    [Route("api/curriculum")]
    [Route("api/academics/curriculum")]
    [Authorize]
    public class CurriculumController : ControllerBase
    {
        private static readonly HashSet<string> ValidSyllabusStatuses = new(StringComparer.OrdinalIgnoreCase)
        {
            "Draft",
            "Published",
            "Archived"
        };

        private static readonly HashSet<string> ValidUnitStatuses = new(StringComparer.OrdinalIgnoreCase)
        {
            "Pending",
            "In Progress",
            "Completed"
        };

        private readonly AppDbContext _context;

        public CurriculumController(AppDbContext context)
        {
            _context = context;
        }

        [HttpGet("options")]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher,Student,Parent")]
        public async Task<ActionResult<CurriculumOptionsDto>> GetOptions()
        {
            var classes = await _context.Classes
                .AsNoTracking()
                .Where(c => !string.IsNullOrWhiteSpace(c.ClassName) && c.Status == "Active")
                .OrderBy(c => c.DisplayOrder ?? int.MaxValue)
                .ThenBy(c => c.ClassName)
                .Select(c => c.ClassName!.Trim())
                .Distinct()
                .ToListAsync();

            var sections = await _context.ClassSections
                .AsNoTracking()
                .Where(s => !string.IsNullOrWhiteSpace(s.SectionName) && s.Status == "Active")
                .OrderBy(s => s.SectionName)
                .Select(s => s.SectionName.Trim())
                .Distinct()
                .ToListAsync();

            var subjects = await _context.Subjects
                .AsNoTracking()
                .Where(s => !string.IsNullOrWhiteSpace(s.SubjectName))
                .OrderBy(s => s.SubjectName)
                .Select(s => s.SubjectName!.Trim())
                .Distinct()
                .ToListAsync();

            var academicYears = await _context.AcademicYears
                .AsNoTracking()
                .Where(y => !y.IsDeleted && y.IsActive && !string.IsNullOrWhiteSpace(y.AcademicYearName))
                .OrderByDescending(y => y.IsCurrent)
                .ThenByDescending(y => y.AcademicYearName)
                .Select(y => y.AcademicYearName.Trim())
                .Distinct()
                .ToListAsync();

            var branches = await _context.Branches
                .AsNoTracking()
                .Where(b => b.Status == "Active" && !string.IsNullOrWhiteSpace(b.BranchName))
                .OrderBy(b => b.BranchName)
                .Select(b => b.BranchName.Trim())
                .Distinct()
                .ToListAsync();

            var boards = await _context.CurriculumSyllabi
                .AsNoTracking()
                .Where(c => !string.IsNullOrWhiteSpace(c.Board))
                .OrderBy(c => c.Board)
                .Select(c => c.Board.Trim())
                .Distinct()
                .ToListAsync();

            var terms = await _context.CurriculumSyllabi
                .AsNoTracking()
                .Where(c => !string.IsNullOrWhiteSpace(c.Term))
                .OrderBy(c => c.Term)
                .Select(c => c.Term.Trim())
                .Distinct()
                .ToListAsync();

            return Ok(new CurriculumOptionsDto
            {
                Classes = classes,
                Sections = sections,
                Subjects = subjects,
                AcademicYears = academicYears,
                Branches = branches,
                Boards = boards,
                Terms = terms
            });
        }

        [HttpGet]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher,Student,Parent")]
        public async Task<ActionResult<List<CurriculumSyllabusDto>>> GetAll(
            [FromQuery] string? className = null,
            [FromQuery] string? sectionName = null,
            [FromQuery] string? subjectName = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? branchName = null,
            [FromQuery] string? term = null,
            [FromQuery] string? board = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null)
        {
            var query = _context.CurriculumSyllabi
                .AsNoTracking()
                .Include(s => s.Units)
                .AsQueryable();

            if (IsViewOnlyRole())
            {
                query = query.Where(s => s.Status == "Published");
            }
            else if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var trimmedStatus = status.Trim();
                query = query.Where(s => s.Status == trimmedStatus);
            }

            if (!string.IsNullOrWhiteSpace(className) && !className.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var c = className.Trim();
                query = query.Where(s => s.ClassName == c);
            }

            if (!string.IsNullOrWhiteSpace(sectionName) && !sectionName.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var sec = sectionName.Trim();
                query = query.Where(s => string.IsNullOrEmpty(s.SectionName) || s.SectionName == sec);
            }

            if (!string.IsNullOrWhiteSpace(subjectName) && !subjectName.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var sub = subjectName.Trim();
                query = query.Where(s => s.SubjectName == sub);
            }

            if (!string.IsNullOrWhiteSpace(academicYear) && !academicYear.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var ay = academicYear.Trim();
                query = query.Where(s => s.AcademicYear == ay);
            }

            if (!string.IsNullOrWhiteSpace(branchName) && !branchName.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var br = branchName.Trim();
                query = query.Where(s => string.IsNullOrEmpty(s.BranchName) || s.BranchName == br);
            }

            if (!string.IsNullOrWhiteSpace(term) && !term.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var t = term.Trim();
                query = query.Where(s => s.Term == t);
            }

            if (!string.IsNullOrWhiteSpace(board) && !board.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var bd = board.Trim();
                query = query.Where(s => s.Board == bd);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var trimmedSearch = search.Trim();
                if (trimmedSearch.Length > 100)
                {
                    return BadRequest(new { message = "Search query cannot exceed 100 characters." });
                }
                var termSearch = trimmedSearch.ToLower();
                query = query.Where(s =>
                    s.Title.ToLower().Contains(termSearch) ||
                    s.ClassName.ToLower().Contains(termSearch) ||
                    s.SubjectName.ToLower().Contains(termSearch) ||
                    (s.Description != null && s.Description.ToLower().Contains(termSearch)) ||
                    s.Units.Any(u =>
                        u.UnitTitle.ToLower().Contains(termSearch) ||
                        (u.Topics != null && u.Topics.ToLower().Contains(termSearch))));
            }

            var items = await query
                .OrderByDescending(s => s.UpdatedAt ?? s.CreatedAt)
                .ThenByDescending(s => s.Id)
                .ToListAsync();

            return Ok(items.Select(MapToDto).ToList());
        }

        [HttpGet("{id:int}")]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher,Student,Parent")]
        public async Task<ActionResult<CurriculumSyllabusDto>> GetById(int id)
        {
            var syllabus = await _context.CurriculumSyllabi
                .AsNoTracking()
                .Include(s => s.Units)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (syllabus == null)
            {
                return NotFound(new { message = "Curriculum syllabus not found." });
            }

            if (IsViewOnlyRole() && !string.Equals(syllabus.Status, "Published", StringComparison.OrdinalIgnoreCase))
            {
                return Forbid();
            }

            return Ok(MapToDto(syllabus));
        }

        [HttpPost]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher")]
        public async Task<ActionResult<CurriculumSyllabusDto>> Create([FromBody] CurriculumUpsertRequest request)
        {
            ValidateUnitsConsistency(request);
            if (!ModelState.IsValid)
            {
                return ValidationProblem(ModelState);
            }

            var userId = User.FindFirst("id")?.Value ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var userRole = User.FindFirst(ClaimTypes.Role)?.Value ?? "Teacher";
            var userName = User.FindFirst(ClaimTypes.Name)?.Value
                ?? User.FindFirst("name")?.Value
                ?? User.Identity?.Name
                ?? userRole;

            var status = NormalizeSyllabusStatus(request.Status);
            var units = BuildUnits(request.Units);

            var syllabus = new CurriculumSyllabus
            {
                Title = request.Title.Trim(),
                ClassName = request.ClassName.Trim(),
                SectionName = request.SectionName?.Trim() ?? string.Empty,
                SubjectName = request.SubjectName.Trim(),
                AcademicYear = request.AcademicYear.Trim(),
                BranchName = request.BranchName?.Trim() ?? string.Empty,
                Board = request.Board?.Trim() ?? string.Empty,
                Term = request.Term?.Trim() ?? string.Empty,
                Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
                Status = status,
                TotalUnits = units.Count,
                CompletedUnits = units.Count(u => u.CompletionStatus == "Completed"),
                CreatedByName = userName,
                CreatedByRole = userRole,
                CreatedByUserId = userId,
                CreatedAt = DateTime.UtcNow,
                Units = units
            };

            _context.CurriculumSyllabi.Add(syllabus);
            await _context.SaveChangesAsync();

            return CreatedAtAction(nameof(GetById), new { id = syllabus.Id }, MapToDto(syllabus));
        }

        [HttpPut("{id:int}")]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher")]
        public async Task<ActionResult<CurriculumSyllabusDto>> Update(int id, [FromBody] CurriculumUpsertRequest request)
        {
            ValidateUnitsConsistency(request);
            if (!ModelState.IsValid)
            {
                return ValidationProblem(ModelState);
            }

            var syllabus = await _context.CurriculumSyllabi
                .Include(s => s.Units)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (syllabus == null)
            {
                return NotFound(new { message = "Curriculum syllabus not found." });
            }

            syllabus.Title = request.Title.Trim();
            syllabus.ClassName = request.ClassName.Trim();
            syllabus.SectionName = request.SectionName?.Trim() ?? string.Empty;
            syllabus.SubjectName = request.SubjectName.Trim();
            syllabus.AcademicYear = request.AcademicYear.Trim();
            syllabus.BranchName = request.BranchName?.Trim() ?? string.Empty;
            syllabus.Board = request.Board?.Trim() ?? string.Empty;
            syllabus.Term = request.Term?.Trim() ?? string.Empty;
            syllabus.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
            syllabus.Status = NormalizeSyllabusStatus(request.Status);
            syllabus.UpdatedAt = DateTime.UtcNow;

            var incoming = request.Units ?? new List<CurriculumUnitInputDto>();
            var incomingIds = incoming.Where(u => u.Id.HasValue && u.Id.Value > 0).Select(u => u.Id!.Value).ToHashSet();

            var toRemove = syllabus.Units.Where(u => !incomingIds.Contains(u.Id)).ToList();
            if (toRemove.Count > 0)
            {
                _context.CurriculumUnits.RemoveRange(toRemove);
            }

            var existingById = syllabus.Units.ToDictionary(u => u.Id);
            for (var index = 0; index < incoming.Count; index++)
            {
                var item = incoming[index];
                var normalizedUnitStatus = NormalizeUnitStatus(item.CompletionStatus);
                var unitNumber = item.UnitNumber > 0 ? item.UnitNumber : index + 1;
                var displayOrder = item.DisplayOrder > 0 ? item.DisplayOrder : index + 1;

                if (item.Id.HasValue && existingById.TryGetValue(item.Id.Value, out var existingUnit))
                {
                    existingUnit.UnitNumber = unitNumber;
                    existingUnit.UnitTitle = item.UnitTitle.Trim();
                    existingUnit.Topics = string.IsNullOrWhiteSpace(item.Topics) ? null : item.Topics.Trim();
                    existingUnit.LearningObjectives = string.IsNullOrWhiteSpace(item.LearningObjectives) ? null : item.LearningObjectives.Trim();
                    existingUnit.ReferenceMaterials = string.IsNullOrWhiteSpace(item.ReferenceMaterials) ? null : item.ReferenceMaterials.Trim();
                    existingUnit.EstimatedHours = item.EstimatedHours > 0 ? item.EstimatedHours : 1;
                    existingUnit.TargetMonth = string.IsNullOrWhiteSpace(item.TargetMonth) ? null : item.TargetMonth.Trim();
                    existingUnit.DisplayOrder = displayOrder;

                    if (existingUnit.CompletionStatus != normalizedUnitStatus)
                    {
                        existingUnit.CompletionStatus = normalizedUnitStatus;
                        existingUnit.CompletedDate = normalizedUnitStatus == "Completed" ? DateTime.UtcNow : null;
                    }
                }
                else
                {
                    syllabus.Units.Add(new CurriculumUnit
                    {
                        UnitNumber = unitNumber,
                        UnitTitle = item.UnitTitle.Trim(),
                        Topics = string.IsNullOrWhiteSpace(item.Topics) ? null : item.Topics.Trim(),
                        LearningObjectives = string.IsNullOrWhiteSpace(item.LearningObjectives) ? null : item.LearningObjectives.Trim(),
                        ReferenceMaterials = string.IsNullOrWhiteSpace(item.ReferenceMaterials) ? null : item.ReferenceMaterials.Trim(),
                        EstimatedHours = item.EstimatedHours > 0 ? item.EstimatedHours : 1,
                        TargetMonth = string.IsNullOrWhiteSpace(item.TargetMonth) ? null : item.TargetMonth.Trim(),
                        CompletionStatus = normalizedUnitStatus,
                        CompletedDate = normalizedUnitStatus == "Completed" ? DateTime.UtcNow : null,
                        DisplayOrder = displayOrder
                    });
                }
            }

            var activeUnits = syllabus.Units.Except(toRemove).ToList();
            syllabus.TotalUnits = activeUnits.Count;
            syllabus.CompletedUnits = activeUnits.Count(u => u.CompletionStatus == "Completed");

            await _context.SaveChangesAsync();

            var refreshed = await _context.CurriculumSyllabi
                .AsNoTracking()
                .Include(s => s.Units)
                .FirstAsync(s => s.Id == id);

            return Ok(MapToDto(refreshed));
        }

        [HttpPatch("units/{unitId:int}/status")]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher")]
        public async Task<ActionResult<CurriculumSyllabusDto>> UpdateUnitStatus(int unitId, [FromBody] UpdateUnitStatusRequest request)
        {
            if (!ModelState.IsValid)
            {
                return ValidationProblem(ModelState);
            }

            var unit = await _context.CurriculumUnits
                .FirstOrDefaultAsync(u => u.Id == unitId);

            if (unit == null)
            {
                return NotFound(new { message = "Curriculum unit not found." });
            }

            var normalizedStatus = NormalizeUnitStatus(request.CompletionStatus);
            unit.CompletionStatus = normalizedStatus;
            unit.CompletedDate = normalizedStatus == "Completed" ? DateTime.UtcNow : null;

            await _context.SaveChangesAsync();

            var syllabus = await _context.CurriculumSyllabi
                .Include(s => s.Units)
                .FirstOrDefaultAsync(s => s.Id == unit.SyllabusId);

            if (syllabus == null)
            {
                return NotFound(new { message = "Parent syllabus not found." });
            }

            syllabus.TotalUnits = syllabus.Units.Count;
            syllabus.CompletedUnits = syllabus.Units.Count(u => u.CompletionStatus == "Completed");
            syllabus.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            return Ok(MapToDto(syllabus));
        }

        [HttpDelete("{id:int}")]
        [Authorize(Roles = "SuperAdmin,Super Admin,Admin,Principal,Teacher")]
        public async Task<IActionResult> Delete(int id)
        {
            var syllabus = await _context.CurriculumSyllabi
                .Include(s => s.Units)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (syllabus == null)
            {
                return NotFound(new { message = "Curriculum syllabus not found." });
            }

            _context.CurriculumSyllabi.Remove(syllabus);
            await _context.SaveChangesAsync();

            return NoContent();
        }

        private void ValidateUnitsConsistency(CurriculumUpsertRequest request)
        {
            if (request.Units == null || request.Units.Count == 0)
            {
                ModelState.AddModelError(nameof(request.Units), "Please add at least one curriculum unit.");
                return;
            }

            var seenNumbers = new HashSet<int>();
            var seenTitles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            for (var i = 0; i < request.Units.Count; i++)
            {
                var unit = request.Units[i];
                if (!seenNumbers.Add(unit.UnitNumber))
                {
                    ModelState.AddModelError($"Units[{i}].UnitNumber", $"Duplicate unit number {unit.UnitNumber}.");
                }
                var normalizedTitle = unit.UnitTitle?.Trim() ?? string.Empty;
                if (!string.IsNullOrEmpty(normalizedTitle) && !seenTitles.Add(normalizedTitle))
                {
                    ModelState.AddModelError($"Units[{i}].UnitTitle", $"Duplicate unit title '{normalizedTitle}'.");
                }
            }
        }

        private bool IsViewOnlyRole()
        {
            return (User.IsInRole("Student") || User.IsInRole("Parent"))
                && !User.IsInRole("Admin")
                && !User.IsInRole("SuperAdmin")
                && !User.IsInRole("Super Admin")
                && !User.IsInRole("Principal")
                && !User.IsInRole("Teacher");
        }

        private static string NormalizeSyllabusStatus(string? status)
        {
            if (!string.IsNullOrWhiteSpace(status))
            {
                var trimmed = status.Trim();
                var match = ValidSyllabusStatuses.FirstOrDefault(v => v.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
                if (match != null) return match;
            }
            return "Published";
        }

        private static string NormalizeUnitStatus(string? status)
        {
            if (!string.IsNullOrWhiteSpace(status))
            {
                var trimmed = status.Trim();
                var match = ValidUnitStatuses.FirstOrDefault(v => v.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
                if (match != null) return match;
            }
            return "Pending";
        }

        private static List<CurriculumUnit> BuildUnits(List<CurriculumUnitInputDto>? inputUnits)
        {
            if (inputUnits == null || inputUnits.Count == 0)
            {
                return new List<CurriculumUnit>();
            }

            var units = new List<CurriculumUnit>();
            for (var index = 0; index < inputUnits.Count; index++)
            {
                var item = inputUnits[index];
                if (string.IsNullOrWhiteSpace(item.UnitTitle)) continue;

                var status = NormalizeUnitStatus(item.CompletionStatus);
                units.Add(new CurriculumUnit
                {
                    UnitNumber = item.UnitNumber > 0 ? item.UnitNumber : index + 1,
                    UnitTitle = item.UnitTitle.Trim(),
                    Topics = string.IsNullOrWhiteSpace(item.Topics) ? null : item.Topics.Trim(),
                    LearningObjectives = string.IsNullOrWhiteSpace(item.LearningObjectives) ? null : item.LearningObjectives.Trim(),
                    ReferenceMaterials = string.IsNullOrWhiteSpace(item.ReferenceMaterials) ? null : item.ReferenceMaterials.Trim(),
                    EstimatedHours = item.EstimatedHours > 0 ? item.EstimatedHours : 1,
                    TargetMonth = string.IsNullOrWhiteSpace(item.TargetMonth) ? null : item.TargetMonth.Trim(),
                    CompletionStatus = status,
                    CompletedDate = status == "Completed" ? DateTime.UtcNow : null,
                    DisplayOrder = item.DisplayOrder > 0 ? item.DisplayOrder : index + 1
                });
            }

            return units;
        }

        private static CurriculumSyllabusDto MapToDto(CurriculumSyllabus s)
        {
            var orderedUnits = s.Units
                .OrderBy(u => u.DisplayOrder)
                .ThenBy(u => u.UnitNumber)
                .ThenBy(u => u.Id)
                .Select(u => new CurriculumUnitDto
                {
                    Id = u.Id,
                    SyllabusId = u.SyllabusId,
                    UnitNumber = u.UnitNumber,
                    UnitTitle = u.UnitTitle,
                    Topics = u.Topics,
                    LearningObjectives = u.LearningObjectives,
                    ReferenceMaterials = u.ReferenceMaterials,
                    EstimatedHours = u.EstimatedHours,
                    TargetMonth = u.TargetMonth,
                    CompletionStatus = u.CompletionStatus,
                    CompletedDate = u.CompletedDate,
                    DisplayOrder = u.DisplayOrder
                })
                .ToList();

            return new CurriculumSyllabusDto
            {
                Id = s.Id,
                Title = s.Title,
                ClassName = s.ClassName,
                SectionName = s.SectionName,
                SubjectName = s.SubjectName,
                AcademicYear = s.AcademicYear,
                BranchName = s.BranchName,
                Board = s.Board,
                Term = s.Term,
                Description = s.Description,
                Status = s.Status,
                TotalUnits = orderedUnits.Count,
                CompletedUnits = orderedUnits.Count(u => u.CompletionStatus == "Completed"),
                CreatedByName = s.CreatedByName,
                CreatedByRole = s.CreatedByRole,
                CreatedByUserId = s.CreatedByUserId,
                CreatedAt = s.CreatedAt,
                UpdatedAt = s.UpdatedAt,
                Units = orderedUnits
            };
        }
    }
}
