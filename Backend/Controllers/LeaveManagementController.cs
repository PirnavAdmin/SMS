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

    public LeaveManagementController(ISchoolService schoolService)
    {
        _schoolService = schoolService;
    }

    // Leave Types
    [HttpGet("leave-types")]
    public async Task<IActionResult> GetAllLeaveTypes() =>
        Ok(new { success = true, data = await _schoolService.GetAllLeaveTypesAsync() });

    [HttpPost("leave-types")]
    [RequirePermission("staff.leave.leave_management.configure")]
    public async Task<IActionResult> CreateLeaveType([FromBody] LeaveTypeConfigDto dto) =>
        Ok(new { success = true, message = "Leave type configured successfully.", data = await _schoolService.CreateLeaveTypeAsync(dto) });

    // Leave Applications
    [HttpGet("leave-applications")]
    public async Task<IActionResult> GetAllLeaveApplications([FromQuery] string? status) =>
        Ok(new { success = true, data = await _schoolService.GetAllLeaveApplicationsAsync(status) });

    [HttpPost("leave-applications")]
    public async Task<IActionResult> SubmitLeaveApplication([FromBody] LeaveApplicationCreateDto dto) =>
        Ok(new { success = true, message = "Leave application submitted successfully.", data = await _schoolService.SubmitLeaveApplicationAsync(dto) });

    [HttpPut("leave-applications/{id:int}/status")]
    [RequirePermission("staff.leave.leave_management.approve")]
    public async Task<IActionResult> UpdateLeaveStatus(int id, [FromBody] UpdateLeaveStatusRequest request) =>
        Ok(new { success = true, message = $"Leave application {request.Status.ToLower()} successfully.", data = await _schoolService.UpdateLeaveStatusAsync(id, request.Status, request.ApproverRemarks, request.ApprovedBy) });

    [HttpDelete("leave-applications/{id:int}")]
    [RequirePermission("staff.leave.leave_management.delete")]
    public async Task<IActionResult> DeleteLeaveApplication(int id)
    {
        await _schoolService.DeleteLeaveApplicationAsync(id);
        return Ok(new { success = true, message = "Leave application deleted successfully." });
    }

    // Leave Balances
    [HttpGet("leave-balances")]
    public async Task<IActionResult> GetLeaveBalances() =>
        Ok(new { success = true, data = await _schoolService.GetLeaveBalancesAsync() });

    // Holidays
    [HttpGet("holidays")]
    public async Task<IActionResult> GetAllHolidays() =>
        Ok(new { success = true, data = await _schoolService.GetAllHolidaysAsync() });

    [HttpPost("holidays")]
    [RequirePermission("events.calendar.events_holidays.create")]
    public async Task<IActionResult> CreateHoliday([FromBody] HolidayCalendarDto dto) =>
        Ok(new { success = true, message = "Holiday added successfully.", data = await _schoolService.CreateHolidayAsync(dto) });

    [HttpDelete("holidays/{id:int}")]
    [RequirePermission("events.calendar.events_holidays.delete")]
    public async Task<IActionResult> DeleteHoliday(int id)
    {
        await _schoolService.DeleteHolidayAsync(id);
        return Ok(new { success = true, message = "Holiday deleted successfully." });
    }
}
