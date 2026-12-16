namespace SMS.Api.Controllers.FinanceManagement;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SMS.Api.Authorization;
using SMS.Api.Dtos.FinanceManagement;
using SMS.Api.Services.Interfaces.FinanceManagement;
using System.Threading.Tasks;

[ApiController]
[Route("api/finance")]
[Authorize]
[Tags("Finance & Fee Management (Full)")]
public class FinanceController : ControllerBase
{
    private readonly IFinanceService _service;
    private readonly IRbacScopeGuard _scopeGuard;

    public FinanceController(IFinanceService service, IRbacScopeGuard scopeGuard)
    {
        _service = service;
        _scopeGuard = scopeGuard;
    }

    private async Task<bool> IsBranchAuthorizedAsync(string? branch = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        return await _scopeGuard.IsBranchAuthorizedAsync(ctx, branch, HttpContext.RequestAborted);
    }

    private async Task<bool> IsStudentIdentifierAuthorizedAsync(string? studentIdRaw)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        if (int.TryParse(studentIdRaw, out var sid) && sid > 0)
            return await _scopeGuard.IsStudentAuthorizedAsync(ctx, sid, HttpContext.RequestAborted);
        return await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted);
    }

    [HttpGet("fee-heads")]
    [RequirePermission("finance.masters.fee_heads.view")]
    public async Task<IActionResult> GetFeeHeads(
        [FromQuery] string? search,
        [FromQuery] string? category,
        [FromQuery] string? frequency,
        [FromQuery] string? status,
        [FromQuery] string? className,
        [FromQuery] string? academicYear,
        [FromQuery] string? branch,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch = null,
        [FromHeader(Name = "X-Academic-Year-Id")] string? headerAcademicYear = null)
    {
        try
        {
            branch = !string.IsNullOrWhiteSpace(branch) ? branch : (!string.IsNullOrWhiteSpace(headerBranch) ? headerBranch : null);
            academicYear = !string.IsNullOrWhiteSpace(academicYear) ? academicYear : (!string.IsNullOrWhiteSpace(headerAcademicYear) ? headerAcademicYear : null);

            if (!await IsBranchAuthorizedAsync(branch))
                return Forbid();

            var result = await _service.GetFeeHeadsAsync();
            if (result == null) return Ok(new { success = true, data = new List<FeeHeadDto>() });
            var allResult = result.ToList();

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim().ToLower();
                result = result.Where(h => (h.Name != null && h.Name.ToLower().Contains(s)) || (h.Code != null && h.Code.ToLower().Contains(s)));
            }
            if (!string.IsNullOrWhiteSpace(category) && !category.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
                result = result.Where(h => h.Category != null && h.Category.Equals(category, System.StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(frequency) && !frequency.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
                result = result.Where(h => h.Frequency != null && h.Frequency.Equals(frequency, System.StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
            {
                string cleanStatus = status.Replace(" Only", "", System.StringComparison.OrdinalIgnoreCase).Trim();
                result = result.Where(h => h.Status != null && h.Status.Equals(cleanStatus, System.StringComparison.OrdinalIgnoreCase));
            }
            if (!string.IsNullOrWhiteSpace(academicYear) && !academicYear.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
            {
                var cleanYear = academicYear.Trim().ToLower().Replace(" ", "").Replace("-", "");
                var startYear = cleanYear.Length >= 4 ? cleanYear.Substring(0, 4) : cleanYear;
                result = result.Where(h => string.IsNullOrWhiteSpace(h.AcademicYear) || 
                                           h.AcademicYear.Equals("All", System.StringComparison.OrdinalIgnoreCase) || 
                                           h.AcademicYear.Equals(academicYear, System.StringComparison.OrdinalIgnoreCase) ||
                                           h.AcademicYear.Replace(" ", "").Replace("-", "").Contains(startYear) ||
                                           h.AcademicYear.Trim().StartsWith(startYear));
            }
            if (!string.IsNullOrWhiteSpace(branch) && !branch.Equals("ALL", System.StringComparison.OrdinalIgnoreCase) && !branch.Equals("All Branches", System.StringComparison.OrdinalIgnoreCase))
            {
                result = result.Where(h => h.ApplicableBranches == null || 
                                           !h.ApplicableBranches.Any() || 
                                           h.ApplicableBranches.Contains("All Branches", StringComparer.OrdinalIgnoreCase) || 
                                           h.ApplicableBranches.Contains("All", StringComparer.OrdinalIgnoreCase) || 
                                           h.ApplicableBranches.Any(b => b.Equals(branch, System.StringComparison.OrdinalIgnoreCase)));
            }
            if (!string.IsNullOrWhiteSpace(className) && !className.Equals("ALL", System.StringComparison.OrdinalIgnoreCase) && !className.Equals("All Classes", System.StringComparison.OrdinalIgnoreCase))
            {
                string normClass = className.Replace("Class ", "", System.StringComparison.OrdinalIgnoreCase).Trim();
                result = result.Where(h => h.ApplicableClasses != null && 
                                           (h.ApplicableClasses.Contains("All Classes", StringComparer.OrdinalIgnoreCase) ||
                                            h.ApplicableClasses.Contains("All", StringComparer.OrdinalIgnoreCase) ||
                                            h.ApplicableClasses.Any(c => c.Equals(className, System.StringComparison.OrdinalIgnoreCase) || 
                                                                         c.Replace("Class ", "", System.StringComparison.OrdinalIgnoreCase).Trim().Equals(normClass, System.StringComparison.OrdinalIgnoreCase))));
            }

            return Ok(new { success = true, data = result });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }
    
    [HttpPost("fee-heads")]
    [RequirePermission("finance.masters.fee_heads.create")]
    public async Task<IActionResult> CreateFeeHead([FromBody] FeeHeadDto dto)
    {
        try
        {
            if (!await IsBranchAuthorizedAsync())
                return Forbid();
            var data = await _service.CreateFeeHeadAsync(dto);
            return Ok(new { success = true, data });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }

    [HttpPut("fee-heads/{id}")]
    [RequirePermission("finance.masters.fee_heads.edit")]
    public async Task<IActionResult> UpdateFeeHead(int id, [FromBody] FeeHeadDto dto)
    {
        try
        {
            if (!await IsBranchAuthorizedAsync())
                return Forbid();
            var data = await _service.UpdateFeeHeadAsync(id, dto);
            return Ok(new { success = true, data });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }
    
    [HttpPatch("fee-heads/{id}/toggle-status")]
    [RequirePermission("finance.masters.fee_heads.edit")]
    public async Task<IActionResult> ToggleFeeHeadStatus(int id)
    {
        if (!await IsBranchAuthorizedAsync())
            return Forbid();
        var updated = await _service.ToggleFeeHeadStatusAsync(id);
        if (updated == null) return NotFound(new { success = false, message = "Fee Head not found." });
        return Ok(new { success = true, data = updated });
    }

    [HttpDelete("fee-heads/{id}")]
    [RequirePermission("finance.masters.fee_heads.delete")]
    public async Task<IActionResult> DeleteFeeHead(int id)
    {
        if (!await IsBranchAuthorizedAsync())
            return Forbid();
        await _service.DeleteFeeHeadAsync(id);
        return Ok(new { success = true });
    }
    
    [HttpGet("fee-types")]
    [HttpGet("fee-categories")]
    [RequirePermission("finance.masters.fee_heads.view")]
    public IActionResult GetFeeTypes()
    {
        var types = new List<string> { "Tuition Fee", "Admission Fee", "Others", "Hostel", "Transport", "Uniform" };
        return Ok(new { success = true, data = types });
    }

    [HttpGet("fee-structures")]
    [RequirePermission("finance.masters.fee_structures.view")]
    public async Task<IActionResult> GetDynamicFeeStructures(
        [FromQuery] string? search,
        [FromQuery] string? className,
        [FromQuery] string? academicYear,
        [FromQuery] string? category,
        [FromQuery] string? branch,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch = null,
        [FromHeader(Name = "X-Academic-Year-Id")] string? headerAcademicYear = null)
    {
        try
        {
            branch = !string.IsNullOrWhiteSpace(branch) ? branch : (!string.IsNullOrWhiteSpace(headerBranch) ? headerBranch : null);
            academicYear = !string.IsNullOrWhiteSpace(academicYear) ? academicYear : (!string.IsNullOrWhiteSpace(headerAcademicYear) ? headerAcademicYear : null);

            if (!await IsBranchAuthorizedAsync(branch))
                return Forbid();

            var list = await _service.GetDynamicFeeStructuresAsync();
            if (list == null) return Ok(new { success = true, data = new List<DynamicFeeStructureDto>() });
            var allList = list.ToList();

            if (!string.IsNullOrWhiteSpace(category) && !category.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
            {
                list = list.Where(x => (x.Category != null && x.Category.Equals(category, System.StringComparison.OrdinalIgnoreCase))
                                    || (x.FeeCategory != null && x.FeeCategory.Equals(category, System.StringComparison.OrdinalIgnoreCase))
                                    || (x.TargetAudience != null && x.TargetAudience.Equals(category, System.StringComparison.OrdinalIgnoreCase)));
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim().ToLower();
                list = list.Where(x => (x.Name != null && x.Name.ToLower().Contains(s)) || (x.ClassName != null && x.ClassName.ToLower().Contains(s)));
            }
            if (!string.IsNullOrWhiteSpace(className) && !className.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
                list = list.Where(x => x.ClassName != null && x.ClassName.Equals(className, System.StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(academicYear) && !academicYear.Equals("ALL", System.StringComparison.OrdinalIgnoreCase))
            {
                var cleanYear = academicYear.Trim().ToLower().Replace(" ", "");
                var startYear = cleanYear.Length >= 4 ? cleanYear.Substring(0, 4) : cleanYear;
                list = list.Where(x => string.IsNullOrEmpty(x.AcademicYear) || 
                                       x.AcademicYear.Equals("All", System.StringComparison.OrdinalIgnoreCase) ||
                                       x.AcademicYear.ToLower().Replace(" ", "") == cleanYear ||
                                       x.AcademicYear.ToLower().Replace(" ", "").Contains(cleanYear) ||
                                       x.AcademicYear.StartsWith(startYear));
            }
            if (!string.IsNullOrWhiteSpace(branch) && !branch.Equals("ALL", System.StringComparison.OrdinalIgnoreCase) && !branch.Equals("All Branches", System.StringComparison.OrdinalIgnoreCase))
            {
                string cleanBranch = branch.Trim().ToLower();
                string cleanBranchBase = cleanBranch.Replace(" branch", "").Replace(" campus", "").Trim();
                list = list.Where(x => string.IsNullOrEmpty(x.Branch) || 
                                       x.Branch.Equals("All", System.StringComparison.OrdinalIgnoreCase) || 
                                       x.Branch.Equals("All Branches", System.StringComparison.OrdinalIgnoreCase) ||
                                       x.Branch.Equals(branch, System.StringComparison.OrdinalIgnoreCase) ||
                                       x.Branch.ToLower().Contains(cleanBranchBase));
            }

            return Ok(new { success = true, data = list });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }

    [HttpGet("fee-structures/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.view")]
    public async Task<IActionResult> GetDynamicFeeStructureById(int id)
    {
        var item = await _service.GetDynamicFeeStructureByIdAsync(id);
        if (item == null) return NotFound(new { success = false, message = "Fee Structure not found." });
        if (!await IsBranchAuthorizedAsync(item.Branch)) return Forbid();
        return Ok(new { success = true, data = item });
    }
    
    [HttpPost("fee-structures")]
    [RequirePermission("finance.masters.fee_structures.create")]
    public async Task<IActionResult> CreateDynamicFeeStructure([FromBody] DynamicFeeStructureDto dto)
    {
        try
        {
            if (!await IsBranchAuthorizedAsync(dto?.Branch)) return Forbid();
            var data = await _service.CreateDynamicFeeStructureAsync(dto!);
            return Ok(new { success = true, data });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }

    [HttpPut("fee-structures/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.edit")]
    public async Task<IActionResult> UpdateDynamicFeeStructure(int id, [FromBody] DynamicFeeStructureDto dto)
    {
        try
        {
            if (!await IsBranchAuthorizedAsync(dto?.Branch)) return Forbid();
            var item = await _service.UpdateDynamicFeeStructureAsync(id, dto!);
            if (item == null) return NotFound(new { success = false, message = "Fee Structure not found." });
            return Ok(new { success = true, data = item });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }

    [HttpDelete("fee-structures/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.delete")]
    public async Task<IActionResult> DeleteDynamicFeeStructure(int id)
    {
        var existing = await _service.GetDynamicFeeStructureByIdAsync(id);
        if (existing != null && !await IsBranchAuthorizedAsync(existing.Branch)) return Forbid();
        await _service.DeleteDynamicFeeStructureAsync(id);
        return Ok(new { success = true });
    }
    
    [HttpGet("fee-assignments")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetStudentFeeAssignments()
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        return Ok(new { success = true, data = await _service.GetStudentFeeAssignmentsAsync() });
    }

    [HttpGet("fee-assignments/{id:int}")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetStudentFeeAssignmentById(int id)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var item = await _service.GetStudentFeeAssignmentByIdAsync(id);
        if (item == null) return NotFound(new { success = false, message = "Fee assignment not found." });
        return Ok(new { success = true, data = item });
    }
    
    [HttpPost("fee-assignments")]
    [RequirePermission("finance.fee_collection.collection_list.create")]
    public async Task<IActionResult> CreateStudentFeeAssignment([FromBody] StudentFeeAssignmentDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.StudentId))
            return BadRequest(new { success = false, message = "Student ID is required." });
        if (!await IsStudentIdentifierAuthorizedAsync(dto.StudentId)) return Forbid();
        var res = await _service.CreateStudentFeeAssignmentAsync(dto);
        return Ok(new { success = true, message = "Fee assignment saved successfully.", data = res });
    }

    [HttpPost("fee-assignments/bulk")]
    [RequirePermission("finance.fee_collection.collection_list.create")]
    public async Task<IActionResult> BulkAssignStudentFees([FromBody] BulkFeeAssignmentRequestDto request)
    {
        if (request == null || request.StudentIds == null || !request.StudentIds.Any())
            return BadRequest(new { success = false, message = "At least one student must be selected." });
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var list = await _service.BulkAssignStudentFeesAsync(request);
        return Ok(new { success = true, message = $"Successfully assigned fee structure to {list.Count} students.", data = list });
    }

    [HttpPost("fee-assignments/custom")]
    [RequirePermission("finance.fee_collection.collection_list.create")]
    public async Task<IActionResult> SaveCustomStudentFeeAssignment([FromBody] CustomFeeAssignmentRequestDto request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.StudentId))
            return BadRequest(new { success = false, message = "Student ID is required." });
        if (!await IsStudentIdentifierAuthorizedAsync(request.StudentId)) return Forbid();
        var res = await _service.SaveCustomStudentFeeAssignmentAsync(request);
        return Ok(new { success = true, message = "Custom fee policy assignment saved successfully.", data = res });
    }

    [HttpPut("fee-assignments/{id:int}")]
    [RequirePermission("finance.fee_collection.collection_list.edit")]
    public async Task<IActionResult> UpdateStudentFeeAssignment(int id, [FromBody] StudentFeeAssignmentDto dto)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var res = await _service.UpdateStudentFeeAssignmentAsync(id, dto);
        if (res == null) return NotFound(new { success = false, message = "Fee assignment not found." });
        return Ok(new { success = true, message = "Fee assignment updated successfully.", data = res });
    }

    [HttpDelete("fee-assignments/{id:int}")]
    [RequirePermission("finance.fee_collection.collection_list.delete")]
    public async Task<IActionResult> DeleteStudentFeeAssignment(int id)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var success = await _service.DeleteStudentFeeAssignmentAsync(id);
        if (!success) return NotFound(new { success = false, message = "Fee assignment not found." });
        return Ok(new { success = true, message = "Fee assignment deleted successfully." });
    }
    
    [HttpGet("fee-payments")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetFeePayments()
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        return Ok(new { success = true, data = await _service.GetFeePaymentsAsync() });
    }
    
    [HttpPost("fee-payments")]
    [RequirePermission("finance.fee_collection.collection_list.create")]
    public async Task<IActionResult> CreateFeePayment([FromBody] FeePaymentDto dto)
    {
        if (!await IsStudentIdentifierAuthorizedAsync(dto?.StudentId)) return Forbid();
        return Ok(new { success = true, data = await _service.CreateFeePaymentAsync(dto!) });
    }
}
