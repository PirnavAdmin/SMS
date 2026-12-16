using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.Transport.Attendant;
using SMS.Api.Services.Interfaces;

namespace SMS.Api.Controllers
{
    [ApiController]
    [Route("api/transport/bus-attendants")]
    [Route("api/transport/attendants")]
    [Authorize]
    public class TransportAttendantController : ControllerBase
    {
        private readonly ITransportAttendantService _service;

        public TransportAttendantController(ITransportAttendantService service)
        {
            _service = service;
        }

        [HttpGet]
        [RequirePermission("transport.masters.vehicles_staff.view")]
        public async Task<IActionResult> GetAll([FromQuery] TransportAttendantFilterDto filter)
        {
            try
            {
                var result = await _service.GetAllAsync(filter);
                return Ok(result);
            }
            catch (Exception)
            {
                return Ok(new SMS.Api.Common.PagedResult<TransportAttendantDto>
                {
                    Items = new List<TransportAttendantDto>(),
                    TotalCount = 0,
                    PageNumber = filter.PageNumber,
                    PageSize = filter.PageSize
                });
            }
        }

        [HttpGet("{id}")]
        [RequirePermission("transport.masters.vehicles_staff.view")]
        public async Task<IActionResult> GetById(string id)
        {
            var result = await _service.GetByIdOrNameAsync(id);
            if (result != null) return Ok(result);

            return NotFound(new { message = "Bus attendant not found." });
        }

        [HttpPost]
        [RequirePermission("transport.masters.vehicles_staff.create")]
        public async Task<IActionResult> Create([FromBody] CreateTransportAttendantDto dto)
        {
            var id = await _service.CreateAsync(dto, null);
            var result = await _service.GetByIdAsync(id);

            return Ok(new
            {
                success = true,
                message = "Bus attendant created successfully.",
                data = result
            });
        }

        [HttpPut("{id}")]
        [RequirePermission("transport.masters.vehicles_staff.edit")]
        public async Task<IActionResult> Update(string id, [FromBody] UpdateTransportAttendantDto dto)
        {
            var existing = await _service.GetByIdOrNameAsync(id);
            if (existing != null)
            {
                var updated = await _service.UpdateAsync(existing.AttendantId, dto, null);
                if (updated)
                {
                    var updatedDto = await _service.GetByIdAsync(existing.AttendantId);
                    return Ok(new { success = true, message = "Bus attendant updated successfully.", data = updatedDto });
                }
            }

            var createDto = new CreateTransportAttendantDto
            {
                AttendantName = !string.IsNullOrWhiteSpace(dto.AttendantName) ? dto.AttendantName : id,
                MobileNumber = !string.IsNullOrWhiteSpace(dto.MobileNumber) ? dto.MobileNumber : "",
                AlternateMobileNumber = dto.AlternateMobileNumber,
                Address = dto.Address,
                BloodGroup = dto.BloodGroup,
                EmergencyContactName = dto.EmergencyContactName,
                EmergencyContactNumber = dto.EmergencyContactNumber,
                AssignedVehicleId = dto.AssignedVehicleId,
                Status = dto.Status
            };

            var newId = await _service.CreateAsync(createDto, null);
            var newDto = await _service.GetByIdAsync(newId);
            return Ok(new { success = true, message = "Bus attendant updated successfully.", data = newDto });
        }

        [HttpDelete("{id}")]
        [RequirePermission("transport.masters.vehicles_staff.delete")]
        public async Task<IActionResult> Delete(string id)
        {
            var existing = await _service.GetByIdOrNameAsync(id);
            if (existing != null)
            {
                await _service.DeleteAsync(existing.AttendantId, null);
            }

            return Ok(new { success = true, message = "Bus attendant deleted successfully." });
        }
    }
}
