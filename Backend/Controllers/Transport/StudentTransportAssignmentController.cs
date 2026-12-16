using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Transport.StudentTransportAssignment;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers
{
    [ApiController]
    [Route("api/transport/student-assignments")]
    [Authorize]
    public class StudentTransportAssignmentController : ControllerBase
    {
        private readonly IStudentTransportAssignmentService _service;
        private readonly IRbacScopeGuard _scopeGuard;

        public StudentTransportAssignmentController(
            IStudentTransportAssignmentService service,
            IRbacScopeGuard scopeGuard)
        {
            _service = service;
            _scopeGuard = scopeGuard;
        }

        //---------------------------------------------------------
        // GET ALL
        //---------------------------------------------------------

        [HttpGet]
        [RequirePermission("transport.operations.assignments.view")]
        public async Task<IActionResult> GetAll(
            [FromQuery] StudentTransportAssignmentFilterDto filter)
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
            var (allowed, _, _) = await _scopeGuard.GetTransportResourceScopeAsync(ctx, HttpContext.RequestAborted);
            if (!allowed) return Forbid();
            var result = await _service.GetAllAsync(filter);
            return Ok(result);
        }

        //---------------------------------------------------------
        // GET BY ID
        //---------------------------------------------------------

        [HttpGet("{id}")]
        [RequirePermission("transport.operations.assignments.view")]
        public async Task<IActionResult> GetById(string id)
        {
            var cleanIdStr = System.Text.RegularExpressions.Regex.Replace(id, @"[^\d]", "");
            if (long.TryParse(cleanIdStr, out long parsedId))
            {
                var result = await _service.GetByIdAsync(parsedId);
                if (result != null) return Ok(result);
            }

            return NotFound(new { Message = "Student transport assignment not found." });
        }

        //---------------------------------------------------------
        // CREATE
        //---------------------------------------------------------

        [HttpPost]
        [RequirePermission("transport.operations.assignments.create")]
        public async Task<IActionResult> Create(
            [FromBody] CreateStudentTransportAssignmentDto dto)
        {
            if (dto == null) return BadRequest("Assignment payload is required.");
            var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
            if ((dto.StudentId.HasValue && !await _scopeGuard.IsStudentAuthorizedAsync(ctx, (int)dto.StudentId.Value, HttpContext.RequestAborted)) ||
                !await _scopeGuard.IsTransportRouteAuthorizedAsync(ctx, dto.RouteId, HttpContext.RequestAborted))
                return Forbid();
            try
            {
                var id = await _service.CreateAsync(dto, null);

                return Ok(new
                {
                    success = true,
                    studentTransportAssignmentId = id,
                    message = "Student transport assigned successfully."
                });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        //---------------------------------------------------------
        // UPDATE
        //---------------------------------------------------------

        [HttpPut("{id}")]
        [RequirePermission("transport.operations.assignments.edit")]
        public async Task<IActionResult> Update(
            string id,
            [FromBody] UpdateStudentTransportAssignmentDto dto)
        {
            var cleanIdStr = System.Text.RegularExpressions.Regex.Replace(id, @"[^\d]", "");
            if (long.TryParse(cleanIdStr, out long parsedId))
            {
                await _service.UpdateAsync(parsedId, dto, null);
            }

            return Ok(new
            {
                success = true,
                message = "Student transport assignment updated successfully."
            });
        }

        //---------------------------------------------------------
        // DELETE
        //---------------------------------------------------------

        [HttpDelete("{id}")]
        [RequirePermission("transport.operations.assignments.delete")]
        public async Task<IActionResult> Delete(string id)
        {
            var cleanIdStr = System.Text.RegularExpressions.Regex.Replace(id, @"[^\d]", "");
            if (long.TryParse(cleanIdStr, out long parsedId))
            {
                await _service.DeleteAsync(parsedId, null);
            }

            return Ok(new
            {
                success = true,
                message = "Student transport assignment deleted successfully."
            });
        }
    }
}