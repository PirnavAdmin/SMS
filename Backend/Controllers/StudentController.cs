using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/students")]
public class StudentController : ControllerBase
{
    private readonly ISchoolService _schoolService;
    private readonly IRbacScopeGuard _scopeGuard;

    public StudentController(ISchoolService schoolService, IRbacScopeGuard scopeGuard)
    {
        _schoolService = schoolService;
        _scopeGuard = scopeGuard;
    }

    [HttpGet]
    [RequirePermission("students.directory.student_list.view")]
    public async Task<ActionResult<PagedStudentResponseDto>> GetAllStudents(
        [FromQuery] StudentFilterDto filter,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch = null,
        [FromHeader(Name = "X-Academic-Year-Id")] string? headerAcademicYear = null)
    {
        filter ??= new StudentFilterDto();
        filter.AllowedBranchIds = null;
        filter.AllowedStudentIds = null;

        if (string.IsNullOrWhiteSpace(filter.Branch) && !string.IsNullOrWhiteSpace(headerBranch))
        {
            filter.Branch = headerBranch;
        }
        if (string.IsNullOrWhiteSpace(filter.AcademicYear) && !string.IsNullOrWhiteSpace(headerAcademicYear))
        {
            filter.AcademicYear = headerAcademicYear;
        }

        var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
        if (filter.BranchId.HasValue && filter.BranchId.Value > 0)
        {
            if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, filter.BranchId.Value))
                return Forbid();
        }
        else if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, filter.Branch, HttpContext.RequestAborted))
        {
            return Forbid();
        }

        if (!ctx.IsSuperAdmin)
        {
            if (ctx.Scope.SelfOnly || ctx.Scope.ChildrenOnly)
            {
                filter.AllowedStudentIds = ctx.Scope.LinkedStudentIds.ToList();
            }
            else if (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0)
            {
                filter.AllowedBranchIds = ctx.Scope.AllowedBranchIds.ToList();
            }
        }

        var result = await _schoolService.GetAllStudentsAsync(filter);
        return Ok(result);
    }

    [HttpGet("{studentId:int}")]
    [RequirePermission("students.directory.student_list.view")]
    public async Task<ActionResult<StudentDetailsDto>> GetStudentById(int studentId)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted))
            return Forbid();

        var result = await _schoolService.GetStudentByIdAsync(studentId);
        return Ok(result);
    }

    [HttpPost]
    [RequirePermission("students.directory.student_list.create")]
    public async Task<ActionResult<StudentDetailsDto>> CreateStudent(
        [FromBody] CreateStudentDto dto)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
        if (dto == null || !await _scopeGuard.IsBranchAuthorizedAsync(ctx, dto.BranchId))
            return Forbid();

        var result = await _schoolService.CreateStudentAsync(dto);

        return CreatedAtAction(
            nameof(GetStudentById),
            new { studentId = result.StudentId },
            result);
    }

    [HttpPut("{studentId:int}")]
    [RequirePermission("students.directory.student_list.edit")]
    public async Task<ActionResult<StudentDetailsDto>> UpdateStudent(
        int studentId,
        [FromBody] UpdateStudentDto dto)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted))
            return Forbid();
        if (dto != null && dto.BranchId > 0 && !await _scopeGuard.IsBranchAuthorizedAsync(ctx, dto.BranchId))
            return Forbid();

        var result = await _schoolService.UpdateStudentAsync(studentId, dto!);
        return Ok(result);
    }

    [HttpPatch("{studentId:int}/status")]
    [RequirePermission("students.directory.student_list.edit")]
    public async Task<IActionResult> UpdateStudentStatus(
        int studentId,
        [FromBody] UpdateStudentStatusDto dto)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted))
            return Forbid();

        await _schoolService.UpdateStudentStatusAsync(studentId, dto);

        return Ok(new
        {
            message = "Student status updated successfully."
        });
    }

    [HttpDelete("{studentId:int}")]
    [RequirePermission("students.directory.student_list.delete")]
    public async Task<IActionResult> DeleteStudent(int studentId)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
        if (!await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted))
            return Forbid();

        await _schoolService.DeleteStudentAsync(studentId);

        return Ok(new
        {
            message = "Student deleted successfully."
        });
    }

    [HttpGet("dropdowns/academic-years")]
    [RequirePermission("students.directory.student_list.view")]
    public async Task<ActionResult<List<StudentDropdownDto>>> GetAcademicYears(
        [FromQuery] string? search)
    {
        var result = await _schoolService.GetAcademicYearDropdownAsync(search);
        return Ok(result);
    }

    [HttpGet("dropdowns/classes")]
    [RequirePermission("students.directory.student_list.view")]
    public async Task<ActionResult<List<StudentDropdownDto>>> GetClasses(
        [FromQuery] string? search)
    {
        var result = await _schoolService.GetClassDropdownAsync(search);
        return Ok(result);
    }

    [HttpGet("dropdowns/sections")]
    [RequirePermission("students.directory.student_list.view")]
    public async Task<ActionResult<List<StudentDropdownDto>>> GetSections(
        [FromQuery] int classId,
        [FromQuery] string? search)
    {
        var result = await _schoolService.GetSectionDropdownAsync(classId, search);
        return Ok(result);
    }
}