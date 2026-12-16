using System;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos;
using SMS.Api.Services.Interfaces.Settings;

namespace SMS.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class SettingsController : ControllerBase
    {
        private readonly ISettingsService _settingsService;

        public SettingsController(ISettingsService settingsService)
        {
            _settingsService = settingsService;
        }

        // GET: api/Settings/public-branding
        [HttpGet("public-branding")]
        [AllowAnonymous]
        public async Task<IActionResult> GetPublicBranding()
        {
            try
            {
                var settings = await _settingsService.GetSettingsAsync();
                return Ok(new
                {
                    success = true,
                    data = new
                    {
                        schoolName = !string.IsNullOrWhiteSpace(settings?.SchoolName) ? settings.SchoolName : "School Management System",
                        logoUrl = settings?.LogoUrl ?? string.Empty,
                        tagline = settings?.Tagline ?? string.Empty,
                        address = settings?.Address ?? string.Empty,
                        phone = settings?.Phone ?? string.Empty,
                        email = settings?.Email ?? string.Empty,
                        website = settings?.Website ?? string.Empty,
                        theme = settings?.Theme
                    }
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Settings
        [HttpGet]
        [BranchIndependent]
        [RequirePermission("settings.school.school_profile.view")]
        public async Task<IActionResult> GetSettings()
        {
            try
            {
                var settings = await _settingsService.GetSettingsAsync();
                return Ok(new
                {
                    success = true,
                    data = settings
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings
        [HttpPost]
        [HttpPut]
        [BranchIndependent]
        [RequirePermission("settings.school.school_profile.edit")]
        public async Task<IActionResult> UpdateSettings([FromBody] SchoolSettingsDto dto)
        {
            if (dto == null) return BadRequest("Invalid settings payload.");

            try
            {
                var updated = await _settingsService.UpdateSettingsAsync(dto);
                return Ok(new
                {
                    success = true,
                    message = "School profile and settings saved successfully to database.",
                    data = updated
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/logo
        [HttpPost("logo")]
        [BranchIndependent]
        [RequirePermission("settings.school.school_profile.edit")]
        public async Task<IActionResult> UploadLogo([FromBody] UploadLogoDto dto)
        {
            if (dto == null)
                return BadRequest("Logo payload is required.");

            try
            {
                var logoUrl = await _settingsService.UploadLogoAsync(dto);
                return Ok(new
                {
                    success = true,
                    message = string.IsNullOrWhiteSpace(logoUrl) ? "School logo removed from database successfully." : "School logo saved to database successfully.",
                    logoUrl = logoUrl
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/logo/upload
        [HttpPost("logo/upload")]
        [BranchIndependent]
        [RequirePermission("settings.school.school_profile.edit")]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> UploadLogoFile([FromForm] UploadLogoFileRequest request)
        {
            var file = request?.File ?? (Request.HasFormContentType && Request.Form.Files.Count > 0 ? Request.Form.Files[0] : null);
            if (file == null || file.Length == 0)
                return BadRequest("No image file provided.");

            try
            {
                var logoUrl = await _settingsService.UploadLogoFileAsync(file);
                return Ok(new
                {
                    success = true,
                    message = "School logo uploaded and saved to database successfully.",
                    logoUrl = logoUrl
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/certificate-templates
        [HttpPost("certificate-templates")]
        [BranchIndependent]
        [RequirePermission("settings.templates.certificates.edit")]
        public async Task<IActionResult> UpdateCertificateTemplates([FromBody] object templates)
        {
            if (templates == null) return BadRequest("Templates payload required.");

            try
            {
                await _settingsService.UpdateCertificateTemplatesAsync(templates);
                return Ok(new { success = true, message = "Certificate templates saved to database." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Settings/id-card-templates
        [HttpGet("id-card-templates")]
        [BranchIndependent]
        [RequirePermission("settings.templates.id_cards.view")]
        public async Task<IActionResult> GetIdCardTemplates()
        {
            try
            {
                var templates = await _settingsService.GetIdCardTemplatesAsync();
                return Ok(new { success = true, data = templates });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/id-card-templates
        [HttpPost("id-card-templates")]
        [HttpPut("id-card-templates")]
        [BranchIndependent]
        [RequirePermission("settings.templates.id_cards.edit")]
        public async Task<IActionResult> UpdateIdCardTemplates([FromBody] object templates)
        {
            if (templates == null) return BadRequest("ID card templates payload is required.");

            try
            {
                await _settingsService.UpdateIdCardTemplatesAsync(templates);
                return Ok(new { success = true, message = "Global ID card templates saved to database.", data = templates });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/id-card-signature/upload
        [HttpPost("id-card-signature/upload")]
        [BranchIndependent]
        [RequirePermission("settings.templates.id_cards.edit")]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> UploadIdCardSignature([FromForm] UploadIdCardSignatureRequest request)
        {
            var file = request?.File ?? (Request.HasFormContentType && Request.Form.Files.Count > 0 ? Request.Form.Files[0] : null);
            if (file == null || file.Length == 0)
                return BadRequest("No signature image file provided.");

            try
            {
                var signatureUrl = await _settingsService.UploadIdCardSignatureFileAsync(file, request?.Target);
                return Ok(new
                {
                    success = true,
                    message = "Principal / authorized signature uploaded successfully.",
                    signatureUrl = signatureUrl
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/campuses
        [HttpPost("campuses")]
        [BranchIndependent]
        [RequirePermission("settings.school.school_profile.edit")]
        public async Task<IActionResult> UpdateCampuses([FromBody] object campuses)
        {
            if (campuses == null) return BadRequest("Campuses payload required.");

            try
            {
                await _settingsService.UpdateCampusesAsync(campuses);
                return Ok(new { success = true, message = "Campuses saved to database." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Settings/id-sequences
        [HttpGet("id-sequences")]
        [BranchIndependent]
        [RequirePermission("settings.templates.automated_ids.view")]
        public async Task<IActionResult> GetIdSequences()
        {
            try
            {
                var settings = await _settingsService.GetIdSequenceSettingsAsync();
                return Ok(new
                {
                    success = true,
                    data = settings
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/id-sequences
        [HttpPost("id-sequences")]
        [HttpPut("id-sequences")]
        [BranchIndependent]
        [RequirePermission("settings.templates.automated_ids.edit")]
        public async Task<IActionResult> UpdateIdSequences([FromBody] IdSequenceSettingsDto dto)
        {
            if (dto == null) return BadRequest("Invalid ID sequence payload.");

            try
            {
                var updated = await _settingsService.UpdateIdSequenceSettingsAsync(dto);
                return Ok(new
                {
                    success = true,
                    message = "Automated ID sequence settings saved successfully to database.",
                    data = updated
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Settings/id-sequences/next
        [HttpGet("id-sequences/next")]
        [BranchIndependent]
        [RequirePermission("settings.templates.automated_ids.view")]
        public async Task<IActionResult> GenerateNextId([FromQuery] string type = "student", [FromQuery] string? sequenceId = null)
        {
            try
            {
                var result = await _settingsService.GenerateNextIdAsync(type, sequenceId);
                return Ok(new
                {
                    success = true,
                    data = result
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/id-sequences/custom
        [HttpPost("id-sequences/custom")]
        [BranchIndependent]
        [RequirePermission("settings.templates.automated_ids.edit")]
        public async Task<IActionResult> AddOrUpdateCustomIdSequence([FromBody] CustomIdSequenceDto dto)
        {
            if (dto == null) return BadRequest("Invalid custom ID sequence payload.");

            try
            {
                var saved = await _settingsService.AddOrUpdateCustomIdFormatAsync(dto);
                return Ok(new
                {
                    success = true,
                    message = "Custom ID format saved successfully to database.",
                    data = saved
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // DELETE: api/Settings/id-sequences/custom/{formatKey}
        [HttpDelete("id-sequences/custom/{formatKey}")]
        [BranchIndependent]
        [RequirePermission("settings.templates.automated_ids.delete")]
        public async Task<IActionResult> DeleteCustomIdSequence(string formatKey)
        {
            if (string.IsNullOrWhiteSpace(formatKey)) return BadRequest("Format key is required.");

            try
            {
                var deleted = await _settingsService.DeleteCustomIdFormatAsync(formatKey);
                if (!deleted)
                {
                    return NotFound(new { success = false, message = "Custom ID format not found or cannot delete standard formats." });
                }
                return Ok(new
                {
                    success = true,
                    message = "Custom ID format deleted successfully from database."
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Settings/profile
        [HttpGet("profile")]
        [Authorize]
        public async Task<IActionResult> GetUserProfile()
        {
            try
            {
                var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var email = User.FindFirst(ClaimTypes.Email)?.Value;
                var mobile = User.FindFirst(ClaimTypes.MobilePhone)?.Value;
                var name = User.FindFirst(ClaimTypes.Name)?.Value;
                var role = User.FindFirst(ClaimTypes.Role)?.Value;
                var profile = await _settingsService.GetUserProfileAsync(userId, email, mobile, name, role);
                return Ok(new
                {
                    success = true,
                    data = profile
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST/PUT: api/Settings/profile
        [HttpPost("profile")]
        [HttpPut("profile")]
        [Authorize]
        public async Task<IActionResult> UpdateUserProfile([FromBody] UserProfileDto dto)
        {
            if (dto == null) return BadRequest("Profile payload is required.");

            try
            {
                var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var email = User.FindFirst(ClaimTypes.Email)?.Value;
                var updated = await _settingsService.UpdateUserProfileAsync(dto, userId, email);
                return Ok(new
                {
                    success = true,
                    message = "User profile saved successfully to database.",
                    data = updated
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/profile/upload
        [HttpPost("profile/upload")]
        [Authorize]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> UploadProfileImage([FromForm] UploadProfileImageFileRequest request)
        {
            var file = request?.File ?? (Request.HasFormContentType && Request.Form.Files.Count > 0 ? Request.Form.Files[0] : null);
            if (file == null || file.Length == 0)
                return BadRequest("No image file provided.");

            try
            {
                var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var email = User.FindFirst(ClaimTypes.Email)?.Value;
                var avatarUrl = await _settingsService.UploadProfileImageFileAsync(file, userId, email);
                return Ok(new
                {
                    success = true,
                    message = "Profile image uploaded and saved successfully.",
                    avatarUrl = avatarUrl
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Settings/audit-logs
        [HttpGet("audit-logs")]
        [BranchIndependent]
        [RequirePermission("settings.system.audit_logs.view")]
        public async Task<IActionResult> GetAuditLogs([FromQuery] int limit = 100)
        {
            try
            {
                int? schoolId = null;
                var schoolIdClaim = User.FindFirst("schoolId")?.Value;
                if (int.TryParse(schoolIdClaim, out var parsedSchoolId))
                {
                    schoolId = parsedSchoolId;
                }

                var userName = User.FindFirst(ClaimTypes.Name)?.Value;
                var userRole = User.FindFirst(ClaimTypes.Role)?.Value;
                var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString();

                var logs = await _settingsService.GetAuditLogsAsync(schoolId, limit, userName, userRole, clientIp);
                return Ok(new
                {
                    success = true,
                    data = logs
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Settings/audit-logs
        [HttpPost("audit-logs")]
        [Authorize]
        public async Task<IActionResult> CreateAuditLog([FromBody] CreateAuditLogRequestDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.Action))
                return BadRequest(new { success = false, message = "Audit action is required." });

            try
            {
                int? userId = null;
                var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                if (int.TryParse(userIdClaim, out var parsedUserId))
                {
                    userId = parsedUserId;
                }

                int? schoolId = null;
                var schoolIdClaim = User.FindFirst("schoolId")?.Value;
                if (int.TryParse(schoolIdClaim, out var parsedSchoolId))
                {
                    schoolId = parsedSchoolId;
                }

                var userName = User.FindFirst(ClaimTypes.Name)?.Value;
                var userRole = User.FindFirst(ClaimTypes.Role)?.Value;
                var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString();

                var created = await _settingsService.CreateAuditLogAsync(dto, userId, userName, userRole, schoolId, clientIp);
                return Ok(new
                {
                    success = true,
                    message = "Audit log recorded successfully.",
                    data = created
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }
    }
}
