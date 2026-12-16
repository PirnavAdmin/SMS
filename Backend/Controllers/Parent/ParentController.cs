using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Parent;
using SMS.Api.Services.Interfaces.Parent;

namespace SMS.Api.Controllers.Parent
{
    [ApiController]
    [Route("api/parent")]
    [Authorize]
    [Tags("Parent Portal Operations")]
    public class ParentController : ControllerBase
    {
        private readonly IParentService _parentService;
        private readonly IRbacScopeGuard _scopeGuard;

        public ParentController(IParentService parentService, IRbacScopeGuard scopeGuard)
        {
            _parentService = parentService;
            _scopeGuard = scopeGuard;
        }

        private bool TryGetAuthenticatedUserId(out int userId)
        {
            userId = 0;
            var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                        ?? User.FindFirst("id")?.Value
                        ?? User.FindFirst("sub")?.Value;

            return int.TryParse(claim, out userId) && userId > 0;
        }

        private async Task<bool> ValidateParentAccessAsync(int studentId)
        {
            if (studentId <= 0)
                return false;

            var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);
            return await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted);
        }

        [HttpGet("children")]
        [RequirePermission("dashboard.overview.main_dashboard.view")]
        public async Task<IActionResult> GetChildren([FromQuery] string? identifier)
        {
            if (!TryGetAuthenticatedUserId(out int userId))
                return Unauthorized(new { success = false, message = "User not authenticated." });

            var ctx = await _scopeGuard.ResolveContextAsync(User, "students", HttpContext.RequestAborted);

            if (ctx.Scope.ChildrenOnly)
            {
                // Parent callers MUST strictly see only their own mapped students.
                // Request parameters or headers are strictly ignored to prevent authorization bypass.
                var children = await _parentService.GetChildrenByUserIdAsync(userId);
                return Ok(new { success = true, data = children });
            }

            if (ctx.Scope.SelfOnly)
            {
                return Ok(new { success = true, data = Array.Empty<object>() });
            }

            if (ctx.IsSuperAdmin || ctx.Scope.AllBranches || ctx.Scope.AllowedBranchIds.Count > 0)
            {
                if (!string.IsNullOrWhiteSpace(identifier))
                {
                    if (!await _scopeGuard.HasPermissionAsync(ctx, "students.directory.student_list.view", null, HttpContext.RequestAborted))
                        return StatusCode(403, new { success = false, message = "Access denied: insufficient permissions." });

                    var adminChildren = await _parentService.GetChildrenAsync(identifier);
                    return Ok(new { success = true, data = adminChildren });
                }

                var children = await _parentService.GetChildrenByUserIdAsync(userId);
                return Ok(new { success = true, data = children });
            }

            return StatusCode(403, new { success = false, message = "Access denied: insufficient permissions." });
        }

        [HttpGet("dashboard/{studentId:int}")]
        [RequirePermission("dashboard.overview.main_dashboard.view")]
        public async Task<IActionResult> GetDashboardSummary(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var summary = await _parentService.GetDashboardSummaryAsync(studentId);
            return Ok(new { success = true, data = summary });
        }

        [HttpGet("student/{studentId:int}")]
        [RequirePermission("students.directory.virtual_id.view")]
        public async Task<IActionResult> GetStudentDetails(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var details = await _parentService.GetStudentDetailsAsync(studentId);
            if (details == null)
                return NotFound(new { success = false, message = "Student not found." });

            return Ok(new { success = true, data = details });
        }

        [HttpGet("attendance/{studentId:int}")]
        [RequirePermission("attendance.student.daily_register.view")]
        public async Task<IActionResult> GetAttendanceSummary(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var summary = await _parentService.GetAttendanceSummaryAsync(studentId);
            return Ok(new { success = true, data = summary });
        }

        [HttpGet("timetable/{studentId:int}")]
        [RequirePermission("academics.timetable.class_timetable.view")]
        public async Task<IActionResult> GetTimetable(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var timetable = await _parentService.GetTimetableAsync(studentId);
            return Ok(new { success = true, data = timetable });
        }

        [HttpGet("homework/{studentId:int}")]
        [RequirePermission("homework.assignments.homework_list.view")]
        public async Task<IActionResult> GetHomework(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var homework = await _parentService.GetHomeworkAsync(studentId);
            return Ok(new { success = true, data = homework });
        }

        [HttpGet("report-cards/{studentId:int}")]
        [HttpGet("exam-results/{studentId:int}")]
        [RequirePermission("examination.results.report_cards.view")]
        public async Task<IActionResult> GetExamResults(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var results = await _parentService.GetExamResultsAsync(studentId);
            return Ok(new { success = true, data = results });
        }

        [HttpGet("fee-details/{studentId:int}")]
        [RequirePermission("finance.fee_collection.collection_list.view")]
        public async Task<IActionResult> GetFeeSummary(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var feeSummary = await _parentService.GetFeeSummaryAsync(studentId);
            return Ok(new { success = true, data = feeSummary });
        }

        [HttpPost("pay-fee")]
        [RequirePermission("finance.fee_collection.collection_list.create")]
        public async Task<IActionResult> PayFee([FromBody] ParentFeePaymentRequestDto request)
        {
            if (request == null || request.AmountPaid <= 0)
            {
                return BadRequest(new { success = false, message = "A positive payment amount is required." });
            }
            if (!await ValidateParentAccessAsync(request.StudentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var response = await _parentService.PayFeeAsync(request);
            if (!response.Success)
            {
                return BadRequest(new { success = false, message = response.Message, data = response });
            }
            return Ok(new { success = true, data = response });
        }

        [HttpGet("teachers/{studentId:int}")]
        [RequirePermission("academics.classes.class_management.view")]
        public async Task<IActionResult> GetTeachers(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var teachers = await _parentService.GetTeachersAsync(studentId);
            return Ok(new { success = true, data = teachers });
        }

        [HttpGet("transport/{studentId:int}")]
        [RequirePermission("transport.operations.assignments.view")]
        public async Task<IActionResult> GetTransportInfo(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var transport = await _parentService.GetTransportInfoAsync(studentId);
            return Ok(new { success = true, data = transport });
        }

        [HttpGet("hostel/{studentId:int}")]
        [RequirePermission("hostel.operations.allocations.view")]
        public async Task<IActionResult> GetHostelInfo(int studentId)
        {
            if (!await ValidateParentAccessAsync(studentId))
                return StatusCode(403, new { success = false, message = "Access denied: student not associated with this parent account." });

            var hostel = await _parentService.GetHostelInfoAsync(studentId);
            return Ok(new { success = true, data = hostel });
        }

        [HttpGet("events")]
        [RequirePermission("events.calendar.events_holidays.view")]
        public async Task<IActionResult> GetUpcomingEvents()
        {
            var events = await _parentService.GetUpcomingEventsAsync();
            return Ok(new { success = true, data = events });
        }

        [HttpGet("communications")]
        [RequirePermission("communication.hub.circulars_emergency.view")]
        public async Task<IActionResult> GetCommunications()
        {
            var communications = await _parentService.GetCommunicationsAsync();
            return Ok(new { success = true, data = communications });
        }
    }
}
