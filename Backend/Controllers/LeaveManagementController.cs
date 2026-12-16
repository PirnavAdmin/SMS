namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos;
using SMS.Api.Services.Interfaces;
using System.Threading.Tasks;

[ApiController]
[Authorize]
[Route("api/hr")]
[Tags("Leave & HR Management")]
public class LeaveManagementController : ControllerBase
{
    private readonly ISchoolService _schoolService;
    private readonly IRbacScopeGuard _scopeGuard;

    public LeaveManagementController(ISchoolService schoolService, IRbacScopeGuard scopeGuard)
    {
        _schoolService = schoolService;
        _scopeGuard = scopeGuard;
    }

    // Leave Types
    [HttpGet("leave-types")]
    [RequirePermission("staff.leave.leave_management.view")]
    public async Task<IActionResult> GetAllLeaveTypes() =>
        Ok(new { success = true, data = await _schoolService.GetAllLeaveTypesAsync() });

    [HttpPost("leave-types")]
    [RequirePermission("staff.leave.leave_management.configure")]
    public async Task<IActionResult> CreateLeaveType([FromBody] LeaveTypeConfigDto dto) =>
        Ok(new { success = true, message = "Leave type configured successfully.", data = await _schoolService.CreateLeaveTypeAsync(dto) });

    // Leave Applications
    [HttpGet("leave-applications")]
    [RequirePermission("staff.leave.leave_management.view")]
    public async Task<IActionResult> GetAllLeaveApplications([FromQuery] string? status) =>
        Ok(new { success = true, data = await _schoolService.GetAllLeaveApplicationsAsync(status) });

    [HttpPost("leave-applications")]
    [RequirePermission("staff.leave.leave_management.create")]
    public async Task<IActionResult> SubmitLeaveApplication([FromBody] LeaveApplicationCreateDto dto) =>
        Ok(new { success = true, message = "Leave application submitted successfully.", data = await _schoolService.SubmitLeaveApplicationAsync(dto) });

    [HttpPut("leave-applications/{id:int}/status")]
    [RequirePermission("staff.leave.leave_management.view")]
    public async Task<IActionResult> UpdateLeaveStatus(int id, [FromBody] UpdateLeaveStatusRequest request)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "staff");
        var requiredPerm = string.Equals(request.Status, "Rejected", System.StringComparison.OrdinalIgnoreCase)
            ? "staff.leave.leave_management.reject"
            : "staff.leave.leave_management.approve";
        if (!await _scopeGuard.HasPermissionAsync(ctx, requiredPerm))
        {
            return Forbid();
        }

        return Ok(new { success = true, message = $"Leave application {request.Status.ToLower()} successfully.", data = await _schoolService.UpdateLeaveStatusAsync(id, request.Status, request.ApproverRemarks, request.ApprovedBy) });
    }

    [HttpDelete("leave-applications/{id:int}")]
    [RequirePermission("staff.leave.leave_management.delete")]
    public async Task<IActionResult> DeleteLeaveApplication(int id)
    {
        await _schoolService.DeleteLeaveApplicationAsync(id);
        return Ok(new { success = true, message = "Leave application deleted successfully." });
    }

    // Leave Balances
    [HttpGet("leave-balances")]
    [RequirePermission("staff.leave.leave_management.view")]
    public async Task<IActionResult> GetLeaveBalances() =>
        Ok(new { success = true, data = await _schoolService.GetLeaveBalancesAsync() });

    // Holidays
    [HttpGet("holidays")]
    [RequirePermission("staff.leave.leave_management.view")]
    public async Task<IActionResult> GetAllHolidays() =>
        Ok(new { success = true, data = await _schoolService.GetAllHolidaysAsync() });

    [HttpPost("holidays")]
    [RequirePermission("staff.leave.leave_management.configure")]
    public async Task<IActionResult> CreateHoliday([FromBody] HolidayCalendarDto dto) =>
        Ok(new { success = true, message = "Holiday added successfully.", data = await _schoolService.CreateHolidayAsync(dto) });

    [HttpDelete("holidays/{id:int}")]
    [RequirePermission("staff.leave.leave_management.configure")]
    public async Task<IActionResult> DeleteHoliday(int id)
    {
        await _schoolService.DeleteHolidayAsync(id);
        return Ok(new { success = true, message = "Holiday deleted successfully." });
    }
}
