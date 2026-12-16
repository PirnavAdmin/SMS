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
[Tags("Finance Master, General Ledger & Reports Hub")]
public class FinanceMasterController : ControllerBase
{
    private readonly IFinanceMasterService _masterService;
    private readonly IRbacScopeGuard _scopeGuard;

    public FinanceMasterController(IFinanceMasterService masterService, IRbacScopeGuard scopeGuard)
    {
        _masterService = masterService;
        _scopeGuard = scopeGuard;
    }

    private async Task<bool> IsBranchAuthorizedAsync(string? branch = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        return await _scopeGuard.IsBranchAuthorizedAsync(ctx, branch, HttpContext.RequestAborted);
    }

    private async Task<bool> IsStudentAuthorizedAsync(int studentId)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        return await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted);
    }

    private async Task<bool> IsStudentIdentifierAuthorizedAsync(string? studentIdRaw)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        if (int.TryParse(studentIdRaw, out var sid) && sid > 0)
            return await _scopeGuard.IsStudentAuthorizedAsync(ctx, sid, HttpContext.RequestAborted);
        return await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted);
    }

    // =========================================================================
    // 1. GENERAL LEDGER & TRANSACTIONS
    // =========================================================================

    [HttpGet("transactions")]
    [RequirePermission("finance.ledger.transactions.view")]
    public async Task<IActionResult> GetTransactions(
        [FromQuery] string? search,
        [FromQuery] string? type,
        [FromQuery] string? module,
        [FromQuery] string? category,
        [FromQuery] string? paymentMode,
        [FromQuery] string? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50)
    {
        var result = await _masterService.GetTransactionsAsync(
            search, type, module, category, paymentMode, status, page, pageSize);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("transactions/summary")]
    [RequirePermission("finance.ledger.transactions.view")]
    public async Task<IActionResult> GetTransactionSummary()
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetTransactionSummaryAsync();
        return Ok(new { success = true, data = result });
    }

    [HttpPost("transactions")]
    [RequirePermission("finance.ledger.transactions.create")]
    public async Task<IActionResult> CreateTransaction([FromBody] CreateTransactionRequestDto request)
    {
        if (request == null || request.Amount <= 0)
            return BadRequest(new { success = false, message = "Valid transaction details and positive amount are required." });

        if (!await IsBranchAuthorizedAsync(request.Branch))
            return Forbid();

        var result = await _masterService.CreateTransactionAsync(request);
        return Ok(new { success = true, message = "Transaction recorded successfully in General Ledger.", data = result });
    }

    [HttpPost("transactions/{id:int}/reverse")]
    [RequirePermission("finance.ledger.transactions.reverse")]
    public async Task<IActionResult> ReverseTransaction(int id, [FromBody] ReverseTransactionRequestDto request)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var success = await _masterService.ReverseTransactionAsync(id, request ?? new ReverseTransactionRequestDto());
        if (!success)
            return NotFound(new { success = false, message = "Transaction not found or could not be reversed." });

        return Ok(new { success = true, message = "Transaction reversed and contra-entry logged." });
    }

    // =========================================================================
    // 2. BANK ACCOUNTS & CATEGORIES
    // =========================================================================

    [HttpGet("accounts")]
    [RequirePermission("finance.ledger.transactions.view")]
    public async Task<IActionResult> GetAccounts()
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetAccountsAsync();
        return Ok(new { success = true, data = result });
    }

    [HttpPost("accounts")]
    [RequirePermission("finance.ledger.transactions.create")]
    public async Task<IActionResult> CreateAccount([FromBody] FinancialAccountDto account)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        if (account == null || string.IsNullOrWhiteSpace(account.AccountName))
            return BadRequest(new { success = false, message = "Account name is required." });

        var result = await _masterService.CreateAccountAsync(account);
        return Ok(new { success = true, message = "Financial account created successfully.", data = result });
    }

    [HttpPut("accounts/{id:int}")]
    [RequirePermission("finance.ledger.transactions.edit")]
    public async Task<IActionResult> UpdateAccount(int id, [FromBody] FinancialAccountDto account)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var success = await _masterService.UpdateAccountAsync(id, account);
        if (!success)
            return NotFound(new { success = false, message = "Account not found." });

        return Ok(new { success = true, message = "Financial account updated successfully." });
    }

    [HttpDelete("accounts/{id:int}")]
    [RequirePermission("finance.ledger.transactions.delete")]
    public async Task<IActionResult> DeleteAccount(int id)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var success = await _masterService.DeleteAccountAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Account not found." });

        return Ok(new { success = true, message = "Financial account deleted successfully." });
    }

    [HttpGet("categories")]
    [RequirePermission("finance.ledger.transactions.view")]
    public async Task<IActionResult> GetCategories([FromQuery] string? type)
    {
        var result = await _masterService.GetCategoriesAsync(type);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("categories")]
    [RequirePermission("finance.ledger.transactions.create")]
    public async Task<IActionResult> CreateCategory([FromBody] FinancialCategoryDto category)
    {
        if (category == null || string.IsNullOrWhiteSpace(category.Name))
            return BadRequest(new { success = false, message = "Category name is required." });

        var result = await _masterService.CreateCategoryAsync(category);
        return Ok(new { success = true, message = "Category created successfully.", data = result });
    }

    [HttpPut("categories/{id:int}")]
    [RequirePermission("finance.ledger.transactions.edit")]
    public async Task<IActionResult> UpdateCategory(int id, [FromBody] FinancialCategoryDto category)
    {
        var success = await _masterService.UpdateCategoryAsync(id, category);
        if (!success)
            return NotFound(new { success = false, message = "Category not found." });

        return Ok(new { success = true, message = "Category updated successfully." });
    }

    [HttpDelete("categories/{id:int}")]
    [RequirePermission("finance.ledger.transactions.delete")]
    public async Task<IActionResult> DeleteCategory(int id)
    {
        var success = await _masterService.DeleteCategoryAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Category not found." });

        return Ok(new { success = true, message = "Category deleted successfully." });
    }

    // =========================================================================
    // 3. BUDGETS
    // =========================================================================

    [HttpGet("budgets")]
    [RequirePermission("finance.ledger.budgets.view")]
    public async Task<IActionResult> GetBudgets([FromQuery] string? branch, [FromQuery] string? academicYear)
    {
        if (!await IsBranchAuthorizedAsync(branch)) return Forbid();
        var result = await _masterService.GetBudgetsAsync(branch, academicYear);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("budgets")]
    [RequirePermission("finance.ledger.budgets.create")]
    public async Task<IActionResult> SaveBudget([FromBody] FinancialBudgetDto budget)
    {
        if (!await IsBranchAuthorizedAsync(budget?.Branch)) return Forbid();
        if (budget == null || (string.IsNullOrWhiteSpace(budget.Department) && string.IsNullOrWhiteSpace(budget.CategoryName)))
            return BadRequest(new { success = false, message = "Category/Department and allocated budget are required." });

        var result = await _masterService.SaveBudgetAsync(budget);
        return Ok(new { success = true, message = "Departmental budget allocation saved.", data = result });
    }

    [HttpPut("budgets/{id:int}")]
    [RequirePermission("finance.ledger.budgets.edit")]
    public async Task<IActionResult> UpdateBudget(int id, [FromBody] FinancialBudgetDto budget)
    {
        if (budget == null) return BadRequest(new { success = false, message = "Budget details are required." });
        if (!await IsBranchAuthorizedAsync(budget.Branch)) return Forbid();
        var success = await _masterService.UpdateBudgetAsync(id, budget);
        if (!success)
            return NotFound(new { success = false, message = "Budget not found." });

        return Ok(new { success = true, message = "Budget allocation updated successfully." });
    }

    [HttpDelete("budgets/{id:int}")]
    [RequirePermission("finance.ledger.budgets.delete")]
    public async Task<IActionResult> DeleteBudget(int id)
    {
        var success = await _masterService.DeleteBudgetAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Budget not found." });

        return Ok(new { success = true, message = "Budget allocation deleted successfully." });
    }

    // =========================================================================
    // 4. REFUND MANAGEMENT
    // =========================================================================

    [HttpGet("refunds")]
    [RequirePermission("finance.refunds.refund_requests.view")]
    public async Task<IActionResult> GetRefundRequests([FromQuery] string? status)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetRefundRequestsAsync(status);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("refunds/request")]
    [RequirePermission("finance.refunds.refund_requests.create")]
    public async Task<IActionResult> CreateRefundRequest([FromBody] CreateRefundRequestDto request)
    {
        if (request == null || request.RefundAmount <= 0)
            return BadRequest(new { success = false, message = "Valid student details and positive refund amount are required." });

        if (request.StudentId > 0 && !await IsStudentAuthorizedAsync(request.StudentId))
            return Forbid();

        var result = await _masterService.CreateRefundRequestAsync(request);
        return Ok(new { success = true, message = "Refund request submitted successfully.", data = result });
    }

    [HttpPost("refunds/{id:int}/process")]
    public async Task<IActionResult> ProcessRefundRequest(int id, [FromBody] ProcessRefundRequestDto request)
    {
        var isReject = string.Equals(request?.Status, "Rejected", System.StringComparison.OrdinalIgnoreCase);
        var requiredPerm = isReject ? "finance.refunds.refund_requests.reject" : "finance.refunds.refund_requests.approve";
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        if (!await _scopeGuard.HasPermissionAsync(ctx, requiredPerm, null, HttpContext.RequestAborted))
            return Forbid();
        if (!await _scopeGuard.IsBranchAuthorizedAsync(ctx, null, HttpContext.RequestAborted))
            return Forbid();
        var success = await _masterService.ProcessRefundRequestAsync(id, request ?? new ProcessRefundRequestDto());
        if (!success)
            return NotFound(new { success = false, message = "Refund request not found." });

        return Ok(new { success = true, message = $"Refund request marked as {request?.Status}." });
    }

    // =========================================================================
    // 5. FINANCE SETUP & SETTINGS
    // =========================================================================

    [HttpGet("fee-schedules")]
    [RequirePermission("finance.masters.fee_schedules.view")]
    public async Task<IActionResult> GetFeeSchedule([FromQuery] string? academicYear = null)
    {
        var result = await _masterService.GetFeeScheduleAsync(academicYear);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("fee-schedules")]
    [RequirePermission("finance.masters.fee_schedules.create")]
    public async Task<IActionResult> SaveFeeSchedule([FromBody] FeeScheduleConfigDto schedule)
    {
        var success = await _masterService.SaveFeeScheduleAsync(schedule);
        return Ok(new { success = true, message = "Fee installment schedule updated." });
    }

    [HttpGet("settings")]
    [RequirePermission("finance.reports.finance_reports.view")]
    public async Task<IActionResult> GetFinanceSettings()
    {
        var result = await _masterService.GetFinanceSettingsAsync();
        return Ok(new { success = true, data = result });
    }

    [HttpPut("settings")]
    [RequirePermission("finance.reports.finance_reports.edit")]
    public async Task<IActionResult> UpdateFinanceSettings([FromBody] FinanceSettingsDto settings)
    {
        var success = await _masterService.UpdateFinanceSettingsAsync(settings);
        return Ok(new { success = true, message = "Finance settings saved successfully." });
    }

    // =========================================================================
    // 6. REPORTS HUB
    // =========================================================================

    [HttpGet("reports/summary")]
    [RequirePermission("finance.reports.finance_reports.view")]
    public async Task<IActionResult> GetReportsSummary([FromQuery] string? academicYear = null)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetReportsSummaryAsync(academicYear);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("reports/daily-collection")]
    [RequirePermission("finance.reports.finance_reports.view")]
    public async Task<IActionResult> GetDailyCollectionReport([FromQuery] string? date)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetDailyCollectionReportAsync(date);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("reports/class-wise-collection")]
    [RequirePermission("finance.reports.finance_reports.view")]
    public async Task<IActionResult> GetClassWiseCollectionReport([FromQuery] string? academicYear = "2026-2027")
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetClassWiseCollectionReportAsync(academicYear);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("reports/payroll-summary")]
    [RequirePermission("finance.reports.finance_reports.view")]
    public async Task<IActionResult> GetPayrollSummaryReport(
        [FromQuery] string? month,
        [FromQuery] int? year,
        [FromQuery] string? branch)
    {
        if (!await IsBranchAuthorizedAsync(branch)) return Forbid();
        var result = await _masterService.GetPayrollSummaryReportAsync(month, year, branch);
        return Ok(new { success = true, data = result });
    }

    // =========================================================================
    // 7. SCHOLARSHIPS MASTER & STUDENT AWARDS
    // =========================================================================

    [HttpGet("scholarships")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetScholarships(
        [FromQuery] string? search,
        [FromQuery] string? type,
        [FromQuery] string? status)
    {
        var result = await _masterService.GetScholarshipsAsync(search, type, status);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("scholarships/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetScholarshipById(int id)
    {
        var item = await _masterService.GetScholarshipByIdAsync(id);
        if (item == null)
            return NotFound(new { success = false, message = "Scholarship not found." });
        return Ok(new { success = true, data = item });
    }

    [HttpPost("scholarships")]
    [RequirePermission("finance.masters.concessions_scholarships.create")]
    public async Task<IActionResult> CreateScholarship([FromBody] ScholarshipMasterDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(new { success = false, message = "Scholarship name is required." });

        var result = await _masterService.CreateScholarshipAsync(dto);
        return Ok(new { success = true, message = "Scholarship created successfully.", data = result });
    }

    [HttpPut("scholarships/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.edit")]
    public async Task<IActionResult> UpdateScholarship(int id, [FromBody] ScholarshipMasterDto dto)
    {
        var result = await _masterService.UpdateScholarshipAsync(id, dto);
        if (result == null)
            return NotFound(new { success = false, message = "Scholarship not found." });

        return Ok(new { success = true, message = "Scholarship updated successfully.", data = result });
    }

    [HttpDelete("scholarships/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.delete")]
    public async Task<IActionResult> DeleteScholarship(int id)
    {
        var success = await _masterService.DeleteScholarshipAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Scholarship not found." });

        return Ok(new { success = true, message = "Scholarship deleted successfully." });
    }

    [HttpGet("student-scholarships")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetStudentScholarships(
        [FromQuery] string? search,
        [FromQuery] string? className,
        [FromQuery] int? scholarshipId)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetStudentScholarshipsAsync(search, className, scholarshipId);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("student-scholarships")]
    [RequirePermission("finance.masters.concessions_scholarships.assign")]
    public async Task<IActionResult> AwardStudentScholarship([FromBody] AwardScholarshipRequestDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.StudentId) || dto.ScholarshipId <= 0)
            return BadRequest(new { success = false, message = "Valid Student and Scholarship are required." });
        if (!await IsStudentIdentifierAuthorizedAsync(dto.StudentId)) return Forbid();

        var result = await _masterService.AwardScholarshipToStudentAsync(dto);
        return Ok(new { success = true, message = "Scholarship awarded to student successfully.", data = result });
    }

    [HttpDelete("student-scholarships/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.delete")]
    public async Task<IActionResult> RevokeStudentScholarship(int id)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var success = await _masterService.RevokeStudentScholarshipAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Scholarship record not found." });

        return Ok(new { success = true, message = "Scholarship revoked successfully." });
    }

    // =========================================================================
    // 8. DISCOUNTS MASTER & STUDENT CONCESSIONS
    // =========================================================================

    [HttpGet("discounts")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetDiscounts(
        [FromQuery] string? search,
        [FromQuery] string? type,
        [FromQuery] string? mode,
        [FromQuery] string? status)
    {
        var result = await _masterService.GetDiscountsAsync(search, type, mode, status);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("discounts/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetDiscountById(int id)
    {
        var item = await _masterService.GetDiscountByIdAsync(id);
        if (item == null)
            return NotFound(new { success = false, message = "Discount rule not found." });
        return Ok(new { success = true, data = item });
    }

    [HttpPost("discounts")]
    [RequirePermission("finance.masters.concessions_scholarships.create")]
    public async Task<IActionResult> CreateDiscount([FromBody] DiscountRuleDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(new { success = false, message = "Discount name is required." });

        var result = await _masterService.CreateDiscountAsync(dto);
        return Ok(new { success = true, message = "Discount rule created successfully.", data = result });
    }

    [HttpPut("discounts/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.edit")]
    public async Task<IActionResult> UpdateDiscount(int id, [FromBody] DiscountRuleDto dto)
    {
        var result = await _masterService.UpdateDiscountAsync(id, dto);
        if (result == null)
            return NotFound(new { success = false, message = "Discount rule not found." });

        return Ok(new { success = true, message = "Discount rule updated successfully.", data = result });
    }

    [HttpDelete("discounts/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.delete")]
    public async Task<IActionResult> DeleteDiscount(int id)
    {
        var success = await _masterService.DeleteDiscountAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Discount rule not found." });

        return Ok(new { success = true, message = "Discount rule deleted successfully." });
    }

    [HttpGet("student-discounts")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetStudentDiscounts(
        [FromQuery] string? search,
        [FromQuery] string? className,
        [FromQuery] int? discountId)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var result = await _masterService.GetStudentDiscountsAsync(search, className, discountId);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("student-discounts")]
    [RequirePermission("finance.masters.concessions_scholarships.assign")]
    public async Task<IActionResult> GrantStudentDiscount([FromBody] GrantDiscountRequestDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.StudentId) || dto.DiscountId <= 0)
            return BadRequest(new { success = false, message = "Valid Student and Discount rule are required." });
        if (!await IsStudentIdentifierAuthorizedAsync(dto.StudentId)) return Forbid();

        var result = await _masterService.GrantDiscountToStudentAsync(dto);
        return Ok(new { success = true, message = "Concession granted to student successfully.", data = result });
    }

    [HttpDelete("student-discounts/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.delete")]
    public async Task<IActionResult> RemoveStudentDiscount(int id)
    {
        if (!await IsBranchAuthorizedAsync()) return Forbid();
        var success = await _masterService.RemoveStudentDiscountAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Concession record not found." });

        return Ok(new { success = true, message = "Concession removed successfully." });
    }

    // =========================================================================
    // 9. LATE FINE RULES
    // =========================================================================

    [HttpGet("fine-rules")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetFineRules(
        [FromQuery] string? search,
        [FromQuery] string? status)
    {
        var result = await _masterService.GetFineRulesAsync(search, status);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("fine-rules/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.view")]
    public async Task<IActionResult> GetFineRuleById(int id)
    {
        var item = await _masterService.GetFineRuleByIdAsync(id);
        if (item == null)
            return NotFound(new { success = false, message = "Fine rule not found." });
        return Ok(new { success = true, data = item });
    }

    [HttpPost("fine-rules")]
    [RequirePermission("finance.masters.concessions_scholarships.create")]
    public async Task<IActionResult> CreateFineRule([FromBody] FineRuleDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.RuleName))
            return BadRequest(new { success = false, message = "Rule name is required." });

        var result = await _masterService.CreateFineRuleAsync(dto);
        return Ok(new { success = true, message = "Fine rule created successfully.", data = result });
    }

    [HttpPut("fine-rules/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.edit")]
    public async Task<IActionResult> UpdateFineRule(int id, [FromBody] FineRuleDto dto)
    {
        var result = await _masterService.UpdateFineRuleAsync(id, dto);
        if (result == null)
            return NotFound(new { success = false, message = "Fine rule not found." });

        return Ok(new { success = true, message = "Fine rule updated successfully.", data = result });
    }

    [HttpDelete("fine-rules/{id:int}")]
    [RequirePermission("finance.masters.concessions_scholarships.delete")]
    public async Task<IActionResult> DeleteFineRule(int id)
    {
        var success = await _masterService.DeleteFineRuleAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Fine rule not found." });

        return Ok(new { success = true, message = "Fine rule deleted successfully." });
    }

    // =========================================================================
    // 9. HOSTEL FEE CONFIGURATIONS
    // =========================================================================

    [HttpGet("hostel-fees")]
    [RequirePermission("finance.masters.fee_structures.view")]
    public async Task<IActionResult> GetHostelFeeConfigs(
        [FromQuery] string? search,
        [FromQuery] string? hostelId,
        [FromQuery] string? status)
    {
        var result = await _masterService.GetHostelFeeConfigsAsync(search, hostelId, status);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("hostel-fees/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.view")]
    public async Task<IActionResult> GetHostelFeeConfigById(int id)
    {
        var item = await _masterService.GetHostelFeeConfigByIdAsync(id);
        if (item == null)
            return NotFound(new { success = false, message = "Hostel fee configuration not found." });
        return Ok(new { success = true, data = item });
    }

    [HttpPost("hostel-fees")]
    [RequirePermission("finance.masters.fee_structures.create")]
    public async Task<IActionResult> CreateHostelFeeConfig([FromBody] CreateFinanceHostelConfigDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.HostelId) || dto.HostelFee < 0)
            return BadRequest(new { success = false, message = "Valid hostel block and non-negative hostel fee are required." });

        var result = await _masterService.CreateHostelFeeConfigAsync(dto);
        return Ok(new { success = true, message = "Hostel fee configuration created successfully.", data = result });
    }

    [HttpPut("hostel-fees/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.edit")]
    public async Task<IActionResult> UpdateHostelFeeConfig(int id, [FromBody] CreateFinanceHostelConfigDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.HostelId) || dto.HostelFee < 0)
            return BadRequest(new { success = false, message = "Valid hostel block and non-negative hostel fee are required." });

        var result = await _masterService.UpdateHostelFeeConfigAsync(id, dto);
        if (result == null)
            return NotFound(new { success = false, message = "Hostel fee configuration not found." });

        return Ok(new { success = true, message = "Hostel fee configuration updated successfully.", data = result });
    }

    [HttpDelete("hostel-fees/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.delete")]
    public async Task<IActionResult> DeleteHostelFeeConfig(int id)
    {
        var success = await _masterService.DeleteHostelFeeConfigAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Hostel fee configuration not found." });

        return Ok(new { success = true, message = "Hostel fee configuration deleted successfully." });
    }

    // =========================================================================
    // 10. UNIFORM FEE CONFIGURATIONS
    // =========================================================================

    [HttpGet("uniform-fees")]
    [RequirePermission("finance.masters.fee_structures.view")]
    public async Task<IActionResult> GetUniformFeeConfigs(
        [FromQuery] string? search,
        [FromQuery] string? className,
        [FromQuery] string? academicYear,
        [FromQuery] string? status)
    {
        var result = await _masterService.GetUniformFeeConfigsAsync(search, className, academicYear, status);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("uniform-fees/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.view")]
    public async Task<IActionResult> GetUniformFeeConfigById(int id)
    {
        var item = await _masterService.GetUniformFeeConfigByIdAsync(id);
        if (item == null)
            return NotFound(new { success = false, message = "Uniform fee configuration not found." });
        return Ok(new { success = true, data = item });
    }

    [HttpPost("uniform-fees")]
    [RequirePermission("finance.masters.fee_structures.create")]
    public async Task<IActionResult> CreateUniformFeeConfig([FromBody] CreateFinanceUniformConfigDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.ClassName) || string.IsNullOrWhiteSpace(dto.UniformPackage) || dto.FeeAmount < 0)
            return BadRequest(new { success = false, message = "Class name, uniform package/item, and non-negative fee amount are required." });

        var result = await _masterService.CreateUniformFeeConfigAsync(dto);
        return Ok(new { success = true, message = "Uniform fee configuration created successfully.", data = result });
    }

    [HttpPut("uniform-fees/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.edit")]
    public async Task<IActionResult> UpdateUniformFeeConfig(int id, [FromBody] CreateFinanceUniformConfigDto dto)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.ClassName) || string.IsNullOrWhiteSpace(dto.UniformPackage) || dto.FeeAmount < 0)
            return BadRequest(new { success = false, message = "Class name, uniform package/item, and non-negative fee amount are required." });

        var result = await _masterService.UpdateUniformFeeConfigAsync(id, dto);
        if (result == null)
            return NotFound(new { success = false, message = "Uniform fee configuration not found." });

        return Ok(new { success = true, message = "Uniform fee configuration updated successfully.", data = result });
    }

    [HttpDelete("uniform-fees/{id:int}")]
    [RequirePermission("finance.masters.fee_structures.delete")]
    public async Task<IActionResult> DeleteUniformFeeConfig(int id)
    {
        var success = await _masterService.DeleteUniformFeeConfigAsync(id);
        if (!success)
            return NotFound(new { success = false, message = "Uniform fee configuration not found." });

        return Ok(new { success = true, message = "Uniform fee configuration deleted successfully." });
    }
}