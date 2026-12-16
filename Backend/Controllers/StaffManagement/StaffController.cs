namespace SMS.Api.Controllers.StaffManagement;

using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos;
using SMS.Api.Services.Interfaces.StaffManagement;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

[ApiController]
[Route("api/staff")]
[Authorize]
[Tags("Faculty & Staff Management")]
public class StaffController : ControllerBase
{
    private readonly IStaffService _staffService;
    private readonly IRbacScopeGuard _scopeGuard;

    public StaffController(IStaffService staffService, IRbacScopeGuard scopeGuard)
    {
        _staffService = staffService;
        _scopeGuard = scopeGuard;
    }

    [HttpGet("next-emp-id")]
    [RequirePermission("staff.directory.staff_list.create")]
    public async Task<IActionResult> GetNextEmployeeId([FromQuery] string? category) =>
        Ok(new { success = true, data = new { nextEmployeeId = await _staffService.GetNextEmployeeIdAsync(category) } });

    [HttpGet]
    [RequirePermission("staff.directory.staff_list.view")]
    public async Task<IActionResult> GetAllStaff(
        [FromQuery] string? search = null,
        [FromQuery] string? department = null,
        [FromQuery] string? branch = null,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch = null)
    {
        string? effectiveBranch = !string.IsNullOrWhiteSpace(branch)
            ? branch
            : (!string.IsNullOrWhiteSpace(headerBranch) ? headerBranch : null);

        var ctx = await _scopeGuard.ResolveContextAsync(User, "staff");
        if (!string.IsNullOrWhiteSpace(effectiveBranch) &&
            !await _scopeGuard.IsBranchAuthorizedAsync(ctx, effectiveBranch))
        {
            return Forbid();
        }

        return Ok(new { success = true, data = await _staffService.GetAllStaffAsync(search, department, effectiveBranch) });
    }

    [HttpGet("{id:int}")]
    [RequirePermission("staff.directory.staff_list.view")]
    public async Task<IActionResult> GetStaffById(int id) =>
        Ok(new { success = true, data = await _staffService.GetStaffByIdAsync(id) });

    [HttpGet("teachers/dropdown")]
    [RequirePermission("staff.directory.staff_list.view")]
    public async Task<IActionResult> GetTeachersDropdown([FromQuery] string? search) =>
        Ok(new { success = true, data = await _staffService.GetTeachersForDropdownAsync(search) });

    [HttpPost]
    [RequirePermission("staff.directory.staff_list.create")]
    public async Task<IActionResult> CreateStaff([FromBody] StaffCreateDto dto) =>
        Ok(new { success = true, message = "Staff member created successfully.", data = await _staffService.CreateStaffAsync(dto) });

    [HttpPut("{id:int}")]
    [RequirePermission("staff.directory.staff_list.edit")]
    public async Task<IActionResult> UpdateStaff(int id, [FromBody] StaffCreateDto dto) =>
        Ok(new { success = true, message = "Staff member updated successfully.", data = await _staffService.UpdateStaffAsync(id, dto) });

    [HttpPatch("{id:int}")]
    [RequirePermission("staff.directory.staff_list.edit")]
    public async Task<IActionResult> UpdateStaffStatus(int id, [FromBody] StaffStatusPatchDto dto) =>
        Ok(new { success = true, message = "Staff status updated successfully.", data = await _staffService.UpdateStaffStatusAsync(id, dto) });

    [HttpDelete("{id:int}")]
    [RequirePermission("staff.directory.staff_list.delete")]
    public async Task<IActionResult> DeleteStaff(int id)
    {
        try
        {
            await _staffService.DeleteStaffAsync(id);
            return Ok(new { success = true, message = "Staff member deleted successfully." });
        }
        catch (DbUpdateException)
        {
            return BadRequest(new
            {
                success = false,
                message = "Cannot delete this staff member. They are currently assigned to active classes, timetable slots, or other records. Please remove those assignments first."
            });
        }
        catch (Exception)
        {
            return StatusCode(500, new { success = false, message = "Failed to delete staff member." });
        }
    }
}
