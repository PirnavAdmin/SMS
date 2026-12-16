using Microsoft.AspNetCore.Authorization;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;

namespace SMS.Api.Controllers
{
    [ApiController]
    [Authorize]
    [Route("api/branches")]
    public class BranchesController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly IRbacScopeGuard _scopeGuard;

        public BranchesController(AppDbContext context, IRbacScopeGuard scopeGuard)
        {
            _context = context;
            _scopeGuard = scopeGuard;
        }

        [HttpGet("/api/user/default-context")]
        [AllowAnonymous]
        public async Task<IActionResult> GetDefaultContext()
        {
            try
            {
                var branchQuery = _context.Branches.AsNoTracking()
                    .Where(b => b.Status == "Active");

                if (User.Identity?.IsAuthenticated == true)
                {
                    var ctx = await _scopeGuard.ResolveContextAsync(User, "settings", HttpContext.RequestAborted);
                    if (!ctx.IsSuperAdmin)
                    {
                        if (ctx.Scope.AllowedBranchIds.Count == 0 && !ctx.Scope.AllBranches)
                        {
                            branchQuery = branchQuery.Where(_ => false);
                        }
                        else if (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0)
                        {
                            var allowed = ctx.Scope.AllowedBranchIds;
                            branchQuery = branchQuery.Where(b => allowed.Contains(b.BranchId));
                        }
                    }
                }

                var defaultBranch = await branchQuery
                    .OrderBy(b => b.BranchId)
                    .FirstOrDefaultAsync();

                var activeYear = await _context.AcademicYears.AsNoTracking()
                    .Where(ay => !ay.IsDeleted && ay.IsCurrent)
                    .OrderByDescending(ay => ay.AcademicYearId)
                    .FirstOrDefaultAsync()
                    ?? await _context.AcademicYears.AsNoTracking()
                        .Where(ay => !ay.IsDeleted && ay.IsActive)
                        .OrderByDescending(ay => ay.AcademicYearId)
                        .FirstOrDefaultAsync();

                return Ok(new
                {
                    success = true,
                    data = new
                    {
                        defaultBranchId = defaultBranch?.BranchId.ToString() ?? "",
                        defaultBranchName = defaultBranch?.BranchName ?? "",
                        activeAcademicYearId = activeYear?.AcademicYearId.ToString() ?? "",
                        activeAcademicYearName = activeYear?.AcademicYearName ?? ""
                    }
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // GET: api/Branches
        [HttpGet]
        [BranchIndependent]
        [RequirePermission("settings.organization.branches.view")]
        public async Task<IActionResult> GetBranches()
        {
            try
            {
                var ctx = await _scopeGuard.ResolveContextAsync(User, "settings", HttpContext.RequestAborted);
                if (!ctx.IsSuperAdmin && !ctx.Scope.AllBranches && ctx.Scope.AllowedBranchIds.Count == 0)
                {
                    return Forbid();
                }
                // Synchronize SchoolSettings.CampusesJson into Branches table if missing
                var settings = await _context.SchoolSettings.FirstOrDefaultAsync();
                if (settings != null && !string.IsNullOrWhiteSpace(settings.CampusesJson))
                {
                    try
                    {
                        var jsonCampuses = System.Text.Json.JsonSerializer.Deserialize<List<BranchDto>>(settings.CampusesJson, new System.Text.Json.JsonSerializerOptions
                        {
                            PropertyNameCaseInsensitive = true
                        });

                        if (jsonCampuses != null && jsonCampuses.Count > 0)
                        {
                            var existingBranches = await _context.Branches.ToListAsync();
                            bool changed = false;

                            foreach (var jc in jsonCampuses)
                            {
                                if (string.IsNullOrWhiteSpace(jc.Name)) continue;
                                var match = existingBranches.FirstOrDefault(eb =>
                                    string.Equals(eb.BranchName.Trim(), jc.Name.Trim(), StringComparison.OrdinalIgnoreCase) ||
                                    (!string.IsNullOrWhiteSpace(jc.Code) && string.Equals(eb.BranchCode.Trim(), jc.Code.Trim(), StringComparison.OrdinalIgnoreCase)));

                                if (match == null)
                                {
                                    _context.Branches.Add(new Branch
                                    {
                                        BranchName = jc.Name.Trim(),
                                        BranchCode = !string.IsNullOrWhiteSpace(jc.Code) ? jc.Code.Trim().ToUpper() : jc.Name.Trim().Substring(0, Math.Min(5, jc.Name.Trim().Length)).ToUpper(),
                                        Address = jc.Address?.Trim() ?? "",
                                        Phone = jc.Phone?.Trim() ?? "",
                                        Email = jc.Email?.Trim() ?? "",
                                        Status = string.IsNullOrWhiteSpace(jc.Status) ? "Active" : jc.Status
                                    });
                                    changed = true;
                                }
                                else if (!string.IsNullOrWhiteSpace(jc.Status) && match.Status != jc.Status)
                                {
                                    match.Status = jc.Status;
                                    changed = true;
                                }
                            }

                            if (changed)
                            {
                                await _context.SaveChangesAsync();
                            }
                        }
                    }
                    catch { }
                }

                var list = await _context.Branches
                    .OrderBy(b => b.BranchId)
                    .Select(b => new BranchDto
                    {
                        Id = $"CMP-{b.BranchId:D2}",
                        BranchId = b.BranchId,
                        Name = b.BranchName,
                        Code = b.BranchCode,
                        Address = b.Address ?? "",
                        Phone = b.Phone ?? "",
                        Email = b.Email ?? "",
                        Status = b.Status ?? "Active"
                    })
                    .ToListAsync();

                // If Branches exist in table but settings is missing or empty, sync them to settings
                if (list.Count > 0 && settings != null && (string.IsNullOrWhiteSpace(settings.CampusesJson) || settings.CampusesJson == "[]"))
                {
                    try
                    {
                        settings.CampusesJson = System.Text.Json.JsonSerializer.Serialize(list);
                        settings.UpdatedAt = DateTime.UtcNow;
                        await _context.SaveChangesAsync();
                    }
                    catch { }
                }

                // If Branches table is still empty but settings has campuses, return settings campuses
                if (list.Count == 0 && settings != null && !string.IsNullOrWhiteSpace(settings.CampusesJson))
                {
                    try
                    {
                        var jsonCampuses = System.Text.Json.JsonSerializer.Deserialize<List<BranchDto>>(settings.CampusesJson, new System.Text.Json.JsonSerializerOptions
                        {
                            PropertyNameCaseInsensitive = true
                        });
                        if (jsonCampuses != null && jsonCampuses.Count > 0)
                        {
                            if (!ctx.IsSuperAdmin && (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0))
                            {
                                jsonCampuses = jsonCampuses.Where(c => ctx.Scope.AllowedBranchIds.Contains(c.BranchId)).ToList();
                            }
                            return Ok(new { success = true, data = jsonCampuses });
                        }
                    }
                    catch { }
                }

                if (!ctx.IsSuperAdmin && (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0))
                {
                    list = list.Where(b => ctx.Scope.AllowedBranchIds.Contains(b.BranchId)).ToList();
                }

                return Ok(new { success = true, data = list });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        // POST: api/Branches
        [HttpPost]
        [BranchIndependent]
        [RequirePermission("settings.organization.branches.create")]
        public async Task<IActionResult> CreateBranch([FromBody] BranchDto dto)
        {
            var ctx = await _scopeGuard.ResolveContextAsync(User, "settings", HttpContext.RequestAborted);
            if (!ctx.IsSuperAdmin && (!ctx.Scope.AllBranches || ctx.Scope.RestrictedBranchIds.Count > 0))
                return Forbid();

            if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
                return BadRequest("Campus name is required.");

            var b = new Branch
            {
                BranchName = dto.Name.Trim(),
                BranchCode = !string.IsNullOrWhiteSpace(dto.Code) ? dto.Code.Trim().ToUpper() : dto.Name.Trim().Substring(0, Math.Min(5, dto.Name.Trim().Length)).ToUpper(),
                Address = dto.Address?.Trim() ?? "",
                Phone = dto.Phone?.Trim() ?? "",
                Email = dto.Email?.Trim() ?? "",
                Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status
            };

            _context.Branches.Add(b);
            await _context.SaveChangesAsync();

            await SyncBranchesToSchoolSettingsAsync();

            var result = new BranchDto
            {
                Id = $"CMP-{b.BranchId:D2}",
                BranchId = b.BranchId,
                Name = b.BranchName,
                Code = b.BranchCode,
                Address = b.Address ?? "",
                Phone = b.Phone ?? "",
                Email = b.Email ?? "",
                Status = b.Status
            };

            return Ok(new { success = true, message = "Campus branch created successfully.", data = result });
        }

        // PUT: api/Branches/{id}
        [HttpPut("{id}")]
        [BranchIndependent]
        [RequirePermission("settings.organization.branches.edit")]
        public async Task<IActionResult> UpdateBranch(string id, [FromBody] BranchDto dto)
        {
            if (dto == null) return BadRequest("Invalid branch payload.");

            int numId = 0;
            if (int.TryParse(id, out var parsed)) numId = parsed;
            else if (id.StartsWith("CMP-") && int.TryParse(id.Replace("CMP-", ""), out var parsedCmp)) numId = parsedCmp;
            else if (dto.BranchId > 0) numId = dto.BranchId;

            var b = await _context.Branches.FirstOrDefaultAsync(x => x.BranchId == numId || x.BranchName.ToLower() == id.ToLower());
            if (b == null) return NotFound("Campus branch not found.");

            var ctx = await _scopeGuard.ResolveContextAsync(User, "settings", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, b.BranchId))
                return Forbid();

            var headerBranchRaw = HttpContext?.Request?.Headers["X-Branch-Id"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(headerBranchRaw) && int.TryParse(headerBranchRaw, out var headerBranchId) && headerBranchId > 0 && headerBranchId != b.BranchId)
                return Forbid();

            if (!string.IsNullOrWhiteSpace(dto.Name)) b.BranchName = dto.Name.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Code)) b.BranchCode = dto.Code.Trim().ToUpper();
            b.Address = dto.Address?.Trim() ?? "";
            if (dto.Phone != null) b.Phone = dto.Phone.Trim();
            if (dto.Email != null) b.Email = dto.Email.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Status)) b.Status = dto.Status;

            await _context.SaveChangesAsync();

            await SyncBranchesToSchoolSettingsAsync();

            var result = new BranchDto
            {
                Id = $"CMP-{b.BranchId:D2}",
                BranchId = b.BranchId,
                Name = b.BranchName,
                Code = b.BranchCode,
                Address = b.Address ?? "",
                Phone = b.Phone ?? "",
                Email = b.Email ?? "",
                Status = b.Status
            };

            return Ok(new { success = true, message = "Campus branch updated successfully.", data = result });
        }

        // DELETE: api/Branches/{id}
        [HttpDelete("{id}")]
        [BranchIndependent]
        [RequirePermission("settings.organization.branches.delete")]
        public async Task<IActionResult> DeleteBranch(string id)
        {
            int numId = 0;
            if (int.TryParse(id, out var parsed)) numId = parsed;
            else if (id.StartsWith("CMP-") && int.TryParse(id.Replace("CMP-", ""), out var parsedCmp)) numId = parsedCmp;

            var b = await _context.Branches.FirstOrDefaultAsync(x => x.BranchId == numId || x.BranchName.ToLower() == id.ToLower());
            if (b == null) return NotFound("Campus branch not found.");

            var ctx = await _scopeGuard.ResolveContextAsync(User, "settings", HttpContext.RequestAborted);
            if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, b.BranchId))
                return Forbid();

            try
            {
                _context.Branches.Remove(b);
                await _context.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                _context.Entry(b).State = EntityState.Unchanged;
                b.Status = "Inactive";
                await _context.SaveChangesAsync();
            }

            await SyncBranchesToSchoolSettingsAsync();

            return Ok(new { success = true, message = "Campus branch deleted successfully." });
        }

        private async Task SyncBranchesToSchoolSettingsAsync()
        {
            try
            {
                var allBranches = await _context.Branches
                    .Where(b => b.Status != "Inactive")
                    .OrderBy(b => b.BranchId)
                    .Select(b => new BranchDto
                    {
                        Id = $"CMP-{b.BranchId:D2}",
                        BranchId = b.BranchId,
                        Name = b.BranchName,
                        Code = b.BranchCode,
                        Address = b.Address ?? "",
                        Phone = b.Phone ?? "",
                        Email = b.Email ?? "",
                        Status = b.Status ?? "Active"
                    })
                    .ToListAsync();

                var settings = await _context.SchoolSettings.FirstOrDefaultAsync();
                if (settings != null)
                {
                    settings.CampusesJson = System.Text.Json.JsonSerializer.Serialize(allBranches);
                    settings.UpdatedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                }
            }
            catch { }
        }
    }
}
