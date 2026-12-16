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
[Tags("Finance & Fee Collection Module")]
public class FeeCollectionController : ControllerBase
{
    private readonly IFeeCollectionService _feeCollectionService;
    private readonly IRbacScopeGuard _scopeGuard;

    public FeeCollectionController(IFeeCollectionService feeCollectionService, IRbacScopeGuard scopeGuard)
    {
        _feeCollectionService = feeCollectionService;
        _scopeGuard = scopeGuard;
    }

    private async Task<bool> IsAuthorizedForStudentAsync(int studentId)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        return await _scopeGuard.IsStudentAuthorizedAsync(ctx, studentId, HttpContext.RequestAborted);
    }

    private async Task<bool> IsAuthorizedForBranchAsync(string? branch = null)
    {
        var ctx = await _scopeGuard.ResolveContextAsync(User, "finance", HttpContext.RequestAborted);
        return await _scopeGuard.IsBranchAuthorizedAsync(ctx, branch, HttpContext.RequestAborted);
    }

    // =========================================================================
    // 1. FEE COLLECTION ROSTER & DETAIL
    // =========================================================================

    [HttpGet("fee-collection/students")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetStudentRoster(
        [FromQuery] string? search,
        [FromQuery] string? className,
        [FromQuery] string? sectionName,
        [FromQuery] string? studentType,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50)
    {
        if (!await IsAuthorizedForBranchAsync())
            return Forbid();

        var result = await _feeCollectionService.GetStudentRosterAsync(
            search, className, sectionName, studentType, page, pageSize);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("fee-collection/student/{studentId:int}")]
    [RequirePermission("finance.fee_collection.collection_list.view")]
    public async Task<IActionResult> GetStudentFeeProfile(
        int studentId,
        [FromQuery] string? academicYear = null)
    {
        if (!await IsAuthorizedForStudentAsync(studentId))
            return Forbid();

        var result = await _feeCollectionService.GetStudentFeeProfileAsync(studentId, academicYear);
        if (result == null)
            return NotFound(new { success = false, message = "Student not found." });

        return Ok(new { success = true, data = result });
    }

    [HttpPost("fee-collection/collect")]
    [RequirePermission("finance.fee_collection.collection_list.create")]
    public async Task<IActionResult> CollectFeePayment([FromBody] CollectFeePaymentRequestDto request)
    {
        if (request == null || request.TotalAmountPaid <= 0)
            return BadRequest(new { success = false, message = "Valid payment details and amount are required." });

        if (request.StudentId > 0 && !await IsAuthorizedForStudentAsync(request.StudentId))
            return Forbid();

        var response = await _feeCollectionService.CollectPaymentAsync(request);
        return Ok(response);
    }

    [HttpPost("fee-collection/student-transition")]
    [RequirePermission("finance.fee_collection.collection_list.edit")]
    public async Task<IActionResult> TransitionStudentCategory([FromBody] StudentCategoryTransitionRequestDto request)
    {
        if (request == null || request.StudentId <= 0)
            return BadRequest(new { success = false, message = "Valid student details are required for category transition." });

        if (!await IsAuthorizedForStudentAsync(request.StudentId))
            return Forbid();

        var response = await _feeCollectionService.TransitionStudentCategoryAsync(request);
        return Ok(response);
    }

    [HttpPost("fee-collection/apply-transport-credit")]
    [RequirePermission("finance.fee_collection.collection_list.edit")]
    public async Task<IActionResult> ApplyTransportCredit([FromBody] ApplyTransportCreditRequestDto request)
    {
        if (request == null || request.StudentId <= 0 || request.Amount <= 0)
            return BadRequest(new { success = false, message = "Valid student ID and positive credit amount are required." });

        if (!await IsAuthorizedForStudentAsync(request.StudentId))
            return Forbid();

        var success = await _feeCollectionService.ApplyTransportCreditAsync(request);
        return Ok(new { success, message = success ? "Transport credit applied successfully." : "Failed to apply transport credit." });
    }

    [HttpPost("fee-collection/refund-security-deposit")]
    [RequirePermission("finance.refunds.refund_requests.approve")]
    public async Task<IActionResult> RefundSecurityDeposit([FromBody] ProcessDepositRefundRequestDto request)
    {
        if (request == null || request.StudentId <= 0 || request.RefundAmount <= 0)
            return BadRequest(new { success = false, message = "Valid student ID and refund amount are required." });

        if (!await IsAuthorizedForStudentAsync(request.StudentId))
            return Forbid();

        var success = await _feeCollectionService.ProcessDepositRefundAsync(request);
        return Ok(new { success, message = success ? "Security deposit refund processed successfully." : "Failed to process security deposit refund." });
    }

    [HttpPost("fee-collection/recalculate-student/{studentId:int}")]
    [RequirePermission("finance.fee_collection.collection_list.edit")]
    public async Task<IActionResult> RecalculateStudentFeeProfile(int studentId, [FromQuery] string? academicYear)
    {
        if (!await IsAuthorizedForStudentAsync(studentId))
            return Forbid();

        var result = await _feeCollectionService.RecalculateStudentFeeProfileAsync(studentId, academicYear);
        if (result == null)
            return NotFound(new { success = false, message = "Student not found." });

        return Ok(new { success = true, data = result });
    }

    // =========================================================================
    // 2. DUE FEES & DEFAULTERS
    // =========================================================================

    [HttpGet("due-fees")]
    [RequirePermission("finance.fee_collection.due_fees.view")]
    public async Task<IActionResult> GetDueFeesSummary(
        [FromQuery] string? className,
        [FromQuery] string? sectionName,
        [FromQuery] int minDaysOverdue = 0)
    {
        if (!await IsAuthorizedForBranchAsync())
            return Forbid();

        var result = await _feeCollectionService.GetDueFeesSummaryAsync(className, sectionName, minDaysOverdue);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("category-dues")]
    [RequirePermission("finance.fee_collection.due_fees.view")]
    public async Task<IActionResult> GetCategoryWiseDues(
        [FromQuery] string? branch,
        [FromQuery] string? academicYear,
        [FromQuery] string? className,
        [FromQuery] string? sectionName)
    {
        if (!await IsAuthorizedForBranchAsync(branch))
            return Forbid();

        var result = await _feeCollectionService.GetCategoryWiseDuesAsync(branch, academicYear, className, sectionName);
        return Ok(new { success = true, data = result });
    }

    [HttpPost("due-fees/send-reminder")]
    [RequirePermission("finance.fee_collection.due_fees.notify")]
    public async Task<IActionResult> SendFeeReminder([FromBody] SendFeeReminderRequestDto request)
    {
        if (request == null || request.StudentId <= 0)
            return BadRequest(new { success = false, message = "Student ID is required." });

        if (!await IsAuthorizedForStudentAsync(request.StudentId))
            return Forbid();

        return Ok(new
        {
            success = true,
            message = $"Payment reminder {request.ReminderType} sent successfully to student's registered parent phone number."
        });
    }

    // =========================================================================
    // 3. PROMOTED STUDENTS DUES
    // =========================================================================

    [HttpGet("promoted-students-dues")]
    [RequirePermission("finance.fee_collection.due_fees.view")]
    public async Task<IActionResult> GetPromotedStudentsDues(
        [FromQuery] string? search,
        [FromQuery] string? className,
        [FromQuery] string? previousAcademicYear,
        [FromQuery] string? status)
    {
        if (!await IsAuthorizedForBranchAsync())
            return Forbid();

        var result = await _feeCollectionService.GetPromotedStudentsDuesAsync(search, className, previousAcademicYear, status);
        return Ok(new { success = true, data = result });
    }

    // =========================================================================
    // 4. RECEIPTS REGISTER & PRINTABLE RECEIPT
    // =========================================================================

    [HttpGet("receipts")]
    [RequirePermission("finance.fee_collection.receipts.view")]
    public async Task<IActionResult> GetReceiptsRegister(
        [FromQuery] string? search,
        [FromQuery] string? paymentMode,
        [FromQuery] string? fromDate,
        [FromQuery] string? toDate,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50)
    {
        if (!await IsAuthorizedForBranchAsync())
            return Forbid();

        var result = await _feeCollectionService.GetReceiptsRegisterAsync(
            search, paymentMode, fromDate, toDate, page, pageSize);
        return Ok(new { success = true, data = result });
    }

    [HttpGet("receipts/{receiptNo}")]
    [RequirePermission("finance.fee_collection.receipts.view")]
    public async Task<IActionResult> GetReceiptByNo(string receiptNo)
    {
        var result = await _feeCollectionService.GetReceiptByNoAsync(receiptNo);
        if (result == null)
            return NotFound(new { success = false, message = "Receipt not found." });

        if (!await IsAuthorizedForStudentAsync(result.StudentId))
            return Forbid();

        return Ok(new { success = true, data = result });
    }

    [HttpPost("receipts/{receiptNo}/cancel")]
    [RequirePermission("finance.fee_collection.receipts.cancel")]
    public async Task<IActionResult> CancelReceipt(string receiptNo, [FromBody] string? reason)
    {
        var existing = await _feeCollectionService.GetReceiptByNoAsync(receiptNo);
        if (existing != null && !await IsAuthorizedForStudentAsync(existing.StudentId))
            return Forbid();

        var success = await _feeCollectionService.CancelReceiptAsync(receiptNo, reason ?? "Administrative cancellation");
        if (!success)
            return NotFound(new { success = false, message = "Receipt not found." });

        return Ok(new { success = true, message = "Receipt cancelled successfully." });
    }

    // =========================================================================
    // 5. FINANCE DASHBOARD & REPORTS
    // =========================================================================

    [HttpGet("dashboard")]
    [HttpGet("dashboard/summary")]
    [RequirePermission("finance.dashboard.finance_dashboard.view")]
    public async Task<IActionResult> GetDashboardStats(
        [FromQuery] string? branch,
        [FromQuery] string? academicYear,
        [FromHeader(Name = "X-Branch-Id")] string? headerBranch,
        [FromHeader(Name = "X-Academic-Year-Id")] string? headerAcademicYear)
    {
        try
        {
            string? effectiveBranch = !string.IsNullOrWhiteSpace(branch) ? branch : (!string.IsNullOrWhiteSpace(headerBranch) ? headerBranch : null);
            string? effectiveAcademicYear = !string.IsNullOrWhiteSpace(academicYear) ? academicYear : (!string.IsNullOrWhiteSpace(headerAcademicYear) ? headerAcademicYear : null);

            if (!await IsAuthorizedForBranchAsync(effectiveBranch))
                return Forbid();

            var result = await _feeCollectionService.GetDashboardStatsAsync(effectiveBranch, effectiveAcademicYear);
            return Ok(new { success = true, data = result });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { success = false, message = ex.Message });
        }
    }
}