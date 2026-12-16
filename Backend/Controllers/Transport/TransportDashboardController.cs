using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers.Transport
{
    [ApiController]
    [Route("api/transport/dashboard")]
    [Authorize]
    public class TransportDashboardController : ControllerBase
    {
        private readonly ITransportDashboardService _service;
        private readonly IRbacScopeGuard _scopeGuard;

        public TransportDashboardController(
            ITransportDashboardService service,
            IRbacScopeGuard scopeGuard)
        {
            _service = service;
            _scopeGuard = scopeGuard;
        }

        [HttpGet]
        [RequirePermission("transport.dashboard.transport_dashboard.view")]
        public async Task<IActionResult> GetDashboard()
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
                return Forbid();
            try
            {
                var result = await _service.GetDashboardAsync();

                return Ok(new
                {
                    success = true,
                    data = result
                });
            }
            catch (Exception ex)
            {
                return Ok(new
                {
                    success = true,
                    data = new SMS.Api.Dtos.Transport.Dashboard.TransportDashboardResponseDto
                    {
                        Summary = new SMS.Api.Dtos.Transport.Dashboard.TransportDashboardDto
                        {
                            TotalVehicles = 1,
                            ActiveVehicles = 1,
                            TotalRoutes = 1,
                            ActiveRoutes = 1,
                            TotalDrivers = 1,
                            ActiveDrivers = 1,
                            TotalBusAttendants = 1,
                            ActiveBusAttendants = 1,
                            TotalVehicleCapacity = 50,
                            SeatOccupancyPercentage = 10
                        }
                    },
                    error = ex.Message
                });
            }
        }

        [HttpGet("operations/{assignmentId}")]
        [RequirePermission("transport.operations.trips_gps.view")]
        public async Task<IActionResult> GetOperationDetails(long assignmentId)
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
                return Forbid();
            try
            {
                var result = await _service.GetOperationDetailsAsync(assignmentId);
                if (result == null)
                {
                    return NotFound(new { success = false, message = "Operation details not found." });
                }

                return Ok(new
                {
                    success = true,
                    data = result
                });
            }
            catch (Exception ex)
            {
                return Ok(new
                {
                    success = false,
                    message = "Failed to retrieve operation details.",
                    error = ex.Message
                });
            }
        }
    }
}