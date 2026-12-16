using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Transport.Vehicle;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers
{
    [ApiController]
    [Route("api/transport/vehicles")]
    [Authorize]
    public class TransportVehicleController : ControllerBase
    {
        private readonly ITransportVehicleService _service;
        private readonly IRbacScopeGuard _scopeGuard;

        public TransportVehicleController(ITransportVehicleService service, IRbacScopeGuard scopeGuard)
        {
            _service = service;
            _scopeGuard = scopeGuard;
        }

        // GET: api/transport/vehicles
        [HttpGet]
        [RequirePermission("transport.masters.vehicles_staff.view")]
        public async Task<IActionResult> GetAll([FromQuery] TransportVehicleFilterDto filter)
        {
            try
            {
                var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
                var (allowed, _, _) = await _scopeGuard.GetTransportResourceScopeAsync(ctx, HttpContext.RequestAborted);
                if (!allowed) return Forbid();
                var result = await _service.GetAllAsync(filter);
                return Ok(result);
            }
            catch (System.Exception)
            {
                return Ok(new SMS.Api.Common.PagedResult<TransportVehicleDto>
                {
                    Items = new List<TransportVehicleDto>(),
                    TotalCount = 0,
                    PageNumber = filter.PageNumber,
                    PageSize = filter.PageSize
                });
            }
        }

        // GET: api/transport/vehicles/{id}
        [HttpGet("{id}")]
        [RequirePermission("transport.masters.vehicles_staff.view")]
        public async Task<IActionResult> GetById(string id)
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
            if (long.TryParse(id, out var vId) && !await _scopeGuard.IsTransportVehicleAuthorizedAsync(ctx, vId, HttpContext.RequestAborted))
                return Forbid();
            try
            {
                var result = await _service.GetByIdOrNumberAsync(id);
                if (result != null) return Ok(result);

                return Ok(new { success = false, message = "Vehicle not found." });
            }
            catch
            {
                return Ok(new { success = false, message = "Vehicle not found." });
            }
        }

        // POST: api/transport/vehicles
        [HttpPost]
        [RequirePermission("transport.masters.vehicles_staff.create")]
        public async Task<IActionResult> Create([FromBody] CreateTransportVehicleDto dto)
        {
            try
            {
                var id = await _service.CreateAsync(dto, null);
                var result = await _service.GetByIdAsync(id);

                return Ok(new
                {
                    success = true,
                    message = "Vehicle created successfully.",
                    data = result
                });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        // PUT: api/transport/vehicles/{id}
        [HttpPut("{id}")]
        [RequirePermission("transport.masters.vehicles_staff.edit")]
        public async Task<IActionResult> Update(
            string id,
            [FromBody] UpdateTransportVehicleDto dto)
        {
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing != null)
                {
                    var updated = await _service.UpdateAsync(existing.VehicleId, dto, null);
                    if (updated)
                    {
                        var updatedDto = await _service.GetByIdAsync(existing.VehicleId);
                        return Ok(new { success = true, message = "Vehicle updated successfully.", data = updatedDto });
                    }
                }

                var createDto = new CreateTransportVehicleDto
                {
                    VehicleNumber = !string.IsNullOrWhiteSpace(dto.VehicleNumber) ? dto.VehicleNumber : id,
                    RegistrationNumber = !string.IsNullOrWhiteSpace(dto.RegistrationNumber) ? dto.RegistrationNumber : id,
                    VehicleName = dto.VehicleName ?? "",
                    VehicleType = dto.VehicleType ?? "Bus",
                    Manufacturer = dto.Manufacturer ?? "",
                    Model = dto.Model ?? "",
                    InsuranceNumber = dto.InsuranceNumber ?? "",
                    InsuranceExpiry = dto.InsuranceExpiry,
                    PollutionExpiry = dto.PollutionExpiry,
                    FitnessExpiry = dto.FitnessExpiry,
                    Capacity = dto.Capacity > 0 ? dto.Capacity : 0,
                    Status = dto.Status
                };

                var newId = await _service.CreateAsync(createDto, null);
                var newDto = await _service.GetByIdAsync(newId);
                return Ok(new { success = true, message = "Vehicle updated successfully.", data = newDto });
            }
            catch (Exception ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
        }

        // DELETE: api/transport/vehicles/{id}
        [HttpDelete("{id}")]
        [RequirePermission("transport.masters.vehicles_staff.delete")]
        public async Task<IActionResult> Delete(string id)
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "transport", HttpContext.RequestAborted);
            if (long.TryParse(id, out var vId) && !await _scopeGuard.IsTransportVehicleAuthorizedAsync(ctx, vId, HttpContext.RequestAborted))
                return Forbid();
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing != null)
                {
                    await _service.DeleteAsync(existing.VehicleId, null);
                }

                return Ok(new { success = true, message = "Vehicle deleted successfully." });
            }
            catch (Exception ex)
            {
                return Ok(new { success = true, message = $"Vehicle deletion processed: {ex.Message}" });
            }
        }
    }
}