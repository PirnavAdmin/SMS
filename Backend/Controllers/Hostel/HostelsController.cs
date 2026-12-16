using Microsoft.AspNetCore.Authorization;
namespace SMS.Api.Controllers.Auth;

using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos;
using SMS.Api.Services.Interfaces;
using System;
using System.Threading.Tasks;

[ApiController]
[Authorize]
[Route("api/hostels")]
public class HostelsController : ControllerBase
{
    private readonly IHostelService _hostelService;
    private readonly IRbacScopeGuard _scopeGuard;

    public HostelsController(IHostelService hostelService, IRbacScopeGuard scopeGuard)
    {
        _hostelService = hostelService;
        _scopeGuard = scopeGuard;
    }

    private async Task<bool> IsHostelAuthorizedAsync(long? hostelId = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "hostel", HttpContext.RequestAborted);
        return await _scopeGuard.IsHostelResourceAuthorizedAsync(ctx, hostelId, HttpContext.RequestAborted);
    }

    // --- EXECUTIVE DASHBOARD ---
    [HttpGet("dashboard")]
    [RequirePermission("hostel.dashboard.hostel_dashboard.view")]
    public async Task<IActionResult> GetDashboardMetrics()
    {
        if (!await IsHostelAuthorizedAsync()) return Forbid();
        var metrics = await _hostelService.GetExecutiveDashboardMetricsAsync();
        return Ok(metrics);
    }

    // --- HOSTEL BLOCKS (MASTERS) ---
    [HttpGet("blocks")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetAllHostelBlocks([FromQuery] string? search, [FromQuery] string? type)
    {
        if (!await IsHostelAuthorizedAsync()) return Forbid();
        var blocks = await _hostelService.GetAllHostelBlocksAsync(search, type);
        return Ok(blocks);
    }

    [HttpGet("blocks/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetHostelBlockById(int id)
    {
        if (!await IsHostelAuthorizedAsync(id)) return Forbid();
        var block = await _hostelService.GetHostelBlockByIdAsync(id);
        return Ok(block);
    }

    [HttpPost("blocks")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.create")]
    public async Task<IActionResult> CreateHostelBlock([FromBody] CreateHostelBlockDto dto)
    {
        if (!await IsHostelAuthorizedAsync()) return Forbid();
        var created = await _hostelService.CreateHostelBlockAsync(dto);
        return CreatedAtAction(nameof(GetHostelBlockById), new { id = created.HostelId }, created);
    }

    [HttpPut("blocks/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.edit")]
    public async Task<IActionResult> UpdateHostelBlock(int id, [FromBody] CreateHostelBlockDto dto)
    {
        if (!await IsHostelAuthorizedAsync(id)) return Forbid();
        var updated = await _hostelService.UpdateHostelBlockAsync(id, dto);
        return Ok(updated);
    }

    [HttpDelete("blocks/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.delete")]
    public async Task<IActionResult> DeleteHostelBlock(int id)
    {
        await _hostelService.DeleteHostelBlockAsync(id);
        return NoContent();
    }

    // --- ROOM TYPE CONFIGS ---
    [HttpGet("room-types")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetAllRoomTypeConfigs([FromQuery] string? search)
    {
        var configs = await _hostelService.GetAllRoomTypeConfigsAsync(search);
        return Ok(configs);
    }

    [HttpGet("room-types/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetRoomTypeConfigById(int id)
    {
        var config = await _hostelService.GetRoomTypeConfigByIdAsync(id);
        return Ok(config);
    }

    [HttpPost("room-types")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.create")]
    public async Task<IActionResult> CreateRoomTypeConfig([FromBody] CreateRoomTypeConfigDto dto)
    {
        var created = await _hostelService.CreateRoomTypeConfigAsync(dto);
        return CreatedAtAction(nameof(GetRoomTypeConfigById), new { id = created.RoomTypeId }, created);
    }

    [HttpPut("room-types/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.edit")]
    public async Task<IActionResult> UpdateRoomTypeConfig(int id, [FromBody] CreateRoomTypeConfigDto dto)
    {
        var updated = await _hostelService.UpdateRoomTypeConfigAsync(id, dto);
        return Ok(updated);
    }

    [HttpDelete("room-types/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.delete")]
    public async Task<IActionResult> DeleteRoomTypeConfig(int id)
    {
        await _hostelService.DeleteRoomTypeConfigAsync(id);
        return NoContent();
    }

    // --- ROOM MASTERS ---
    [HttpGet("rooms")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetAllRooms([FromQuery] int? hostelId, [FromQuery] string? floor, [FromQuery] int? roomTypeId, [FromQuery] string? search)
    {
        var rooms = await _hostelService.GetAllRoomsAsync(hostelId, floor, roomTypeId, search);
        return Ok(rooms);
    }

    [HttpGet("rooms/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetRoomById(int id)
    {
        var room = await _hostelService.GetRoomByIdAsync(id);
        return Ok(room);
    }

    [HttpPost("rooms")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.create")]
    public async Task<IActionResult> CreateRoom([FromBody] CreateRoomMasterDto dto)
    {
        var created = await _hostelService.CreateRoomAsync(dto);
        return CreatedAtAction(nameof(GetRoomById), new { id = created.RoomId }, created);
    }

    [HttpPut("rooms/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.edit")]
    public async Task<IActionResult> UpdateRoom(int id, [FromBody] CreateRoomMasterDto dto)
    {
        var updated = await _hostelService.UpdateRoomAsync(id, dto);
        return Ok(updated);
    }

    [HttpDelete("rooms/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.delete")]
    public async Task<IActionResult> DeleteRoom(int id)
    {
        await _hostelService.DeleteRoomAsync(id);
        return NoContent();
    }

    // --- WARDENS & STAFF LINK ---
    [HttpGet("wardens")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetAllWardens([FromQuery] int? hostelId, [FromQuery] string? search)
    {
        if (!await IsHostelAuthorizedAsync(hostelId)) return Forbid();
        var wardens = await _hostelService.GetAllWardensAsync(hostelId, search);
        return Ok(wardens);
    }

    [HttpGet("staff-candidates")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.view")]
    public async Task<IActionResult> GetStaffCandidates([FromQuery] string? search)
    {
        var candidates = await _hostelService.GetStaffCandidatesAsync(search);
        return Ok(candidates);
    }

    [HttpPost("wardens")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.create")]
    public async Task<IActionResult> SaveWardenDetails([FromBody] SaveHostelWardenDto dto)
    {
        if (dto == null) return BadRequest("Warden payload is required.");
        if (!await IsHostelAuthorizedAsync(dto.HostelId)) return Forbid();
        var created = await _hostelService.SaveWardenDetailsAsync(dto);
        return Ok(created);
    }

    [HttpDelete("wardens/{id:int}")]
    [RequirePermission("hostel.masters.blocks_rooms_wardens.delete")]
    public async Task<IActionResult> DeleteWarden(int id)
    {
        await _hostelService.DeleteWardenAsync(id);
        return NoContent();
    }

    // --- ELIGIBLE RESIDENTIAL STUDENTS FOR ALLOCATION ---
    [HttpGet("eligible-students")]
    [RequirePermission("hostel.operations.allocations.view")]
    public async Task<IActionResult> GetEligibleStudents([FromQuery] string? search)
    {
        var students = await _hostelService.GetEligibleStudentsForAllocationAsync(search);
        return Ok(students);
    }

    // --- STUDENT BED ALLOCATIONS ---
    [HttpGet("allocations")]
    [RequirePermission("hostel.operations.allocations.view")]
    public async Task<IActionResult> GetAllBedAllocations([FromQuery] int? hostelId, [FromQuery] int? roomId, [FromQuery] string? search)
    {
        if (!await IsHostelAuthorizedAsync(hostelId)) return Forbid();
        var allocations = await _hostelService.GetAllBedAllocationsAsync(hostelId, roomId, search);
        return Ok(allocations);
    }

    [HttpPost("allocations")]
    [RequirePermission("hostel.operations.allocations.create")]
    public async Task<IActionResult> AllocateBed([FromBody] CreateBedAllocationDto dto)
    {
        if (dto == null) return BadRequest("Allocation payload is required.");
        if (!await IsHostelAuthorizedAsync(dto.HostelId)) return Forbid();
        var created = await _hostelService.AllocateBedAsync(dto);
        return Ok(created);
    }

    [HttpPut("allocations/{id:int}/vacate")]
    [RequirePermission("hostel.operations.allocations.edit")]
    public async Task<IActionResult> VacateBed(int id)
    {
        await _hostelService.VacateBedAsync(id);
        return NoContent();
    }

    // --- NIGHT ATTENDANCE ROLL CALL ---
    [HttpGet("attendance")]
    [RequirePermission("hostel.operations.roll_call.view")]
    public async Task<IActionResult> GetNightAttendanceRollCall([FromQuery] DateTime? date, [FromQuery] int? hostelId, [FromQuery] string? floor, [FromQuery] int? roomId)
    {
        if (!await IsHostelAuthorizedAsync(hostelId)) return Forbid();
        var targetDate = date ?? DateTime.UtcNow;
        var rollCall = await _hostelService.GetNightAttendanceRollCallAsync(targetDate, hostelId, floor, roomId);
        return Ok(rollCall);
    }

    [HttpPost("attendance")]
    [RequirePermission("hostel.operations.roll_call.create")]
    public async Task<IActionResult> SaveNightAttendanceRollCall([FromBody] SaveHostelAttendanceRollCallDto dto)
    {
        if (dto == null) return BadRequest("Attendance payload is required.");
        if (!await IsHostelAuthorizedAsync(dto.HostelId)) return Forbid();
        await _hostelService.SaveNightAttendanceRollCallAsync(dto);
        return Ok(new { message = "Hostel night attendance saved successfully." });
    }

    // --- REPORT CENTER ---
    [HttpGet("reports")]
    [RequirePermission("hostel.reports.hostel_reports.view")]
    public async Task<IActionResult> GetFilteredReports([FromQuery] HostelReportFilterDto filter)
    {
        filter ??= new HostelReportFilterDto();
        if (!await IsHostelAuthorizedAsync(filter.HostelId)) return Forbid();
        var report = await _hostelService.GetFilteredReportsAsync(filter);
        return Ok(report);
    }
}
