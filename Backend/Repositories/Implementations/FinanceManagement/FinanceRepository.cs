namespace SMS.Api.Repositories.Implementations.FinanceManagement;

using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.FinanceManagement;
using SMS.Api.Models;
using SMS.Api.Models.FinanceManagement;
using SMS.Api.Repositories.Interfaces.FinanceManagement;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;

public class FinanceRepository : IFinanceRepository
{
    private readonly AppDbContext _context;

    public FinanceRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<IEnumerable<FeeHead>> GetFeeHeadsAsync()
    {
        return await _context.FeeHeads.ToListAsync();
    }

    public async Task<FeeHead> CreateFeeHeadAsync(FeeHead feeHead)
    {
        _context.FeeHeads.Add(feeHead);
        await _context.SaveChangesAsync();
        return feeHead;
    }

    public async Task<FeeHead> UpdateFeeHeadAsync(FeeHead feeHead)
    {
        var existing = await _context.FeeHeads.FindAsync(feeHead.Id);
        if (existing != null)
        {
            existing.Code = feeHead.Code;
            existing.Name = feeHead.Name;
            existing.Category = feeHead.Category;
            existing.Frequency = feeHead.Frequency;
            existing.DefaultAmount = feeHead.DefaultAmount;
            existing.Mandatory = feeHead.Mandatory;
            existing.IsRefundable = feeHead.IsRefundable;
            existing.IsTaxable = feeHead.IsTaxable;
            existing.TaxPercentage = feeHead.TaxPercentage;
            existing.DisplayOrder = feeHead.DisplayOrder;
            existing.Status = feeHead.Status;
            existing.Description = feeHead.Description;
            await _context.SaveChangesAsync();
            return existing;
        }

        _context.FeeHeads.Update(feeHead);
        await _context.SaveChangesAsync();
        return feeHead;
    }

    public async Task DeleteFeeHeadAsync(int id)
    {
        var item = await _context.FeeHeads.FindAsync(id);
        if (item != null)
        {
            var headIdStr = id.ToString();
            var headName = item.Name?.Trim();

            // Cascade removal: clean up any Fee Structure containing this deleted fee head
            var structures = await _context.DynamicFeeStructures.ToListAsync();
            foreach (var s in structures)
            {
                if (string.IsNullOrWhiteSpace(s.ItemsJson))
                    continue;

                try
                {
                    var items = JsonSerializer.Deserialize<List<FeeStructureItemDto>>(s.ItemsJson);
                    if (items != null && items.Count > 0)
                    {
                        var remainingItems = items.Where(i =>
                            !string.Equals(i.FeeHeadId, headIdStr, StringComparison.OrdinalIgnoreCase) &&
                            (string.IsNullOrEmpty(headName) || !string.Equals(i.FeeHeadName?.Trim(), headName, StringComparison.OrdinalIgnoreCase))
                        ).ToList();

                        if (remainingItems.Count != items.Count)
                        {
                            s.ItemsJson = JsonSerializer.Serialize(remainingItems);
                            s.TotalAmount = remainingItems.Sum(x => x.Amount);
                            _context.DynamicFeeStructures.Update(s);

                            var linked = await _context.StudentFeeAssignments.Where(a => a.DynamicFeeStructureId == s.Id).ToListAsync();
                            foreach (var la in linked)
                            {
                                la.TotalAmount = s.TotalAmount;
                                la.DueAmount = Math.Max(0m, s.TotalAmount - la.PaidAmount);
                                _context.StudentFeeAssignments.Update(la);
                            }
                        }
                    }
                }
                catch
                {
                    // Ignore JSON parsing failures on legacy structures
                }
            }

            _context.FeeHeads.Remove(item);
            await _context.SaveChangesAsync();
        }
    }

    public async Task<IEnumerable<DynamicFeeStructure>> GetDynamicFeeStructuresAsync()
    {
        return await _context.DynamicFeeStructures.ToListAsync();
    }

    public async Task<DynamicFeeStructure?> GetDynamicFeeStructureByIdAsync(int id)
    {
        return await _context.DynamicFeeStructures.FindAsync(id);
    }

    public async Task<DynamicFeeStructure> CreateDynamicFeeStructureAsync(DynamicFeeStructure structure)
    {
        _context.DynamicFeeStructures.Add(structure);
        await _context.SaveChangesAsync();
        return structure;
    }

    public async Task<DynamicFeeStructure> UpdateDynamicFeeStructureAsync(DynamicFeeStructure structure)
    {
        var existing = await _context.DynamicFeeStructures.FindAsync(structure.Id);
        if (existing != null)
        {
            existing.Name = structure.Name;
            existing.Description = structure.Description;
            existing.TargetAudience = structure.TargetAudience;
            existing.AcademicYear = structure.AcademicYear;
            existing.Branch = structure.Branch;
            existing.ClassName = structure.ClassName;
            existing.Section = structure.Section;
            existing.StudentCategory = structure.StudentCategory;
            existing.TotalAmount = structure.TotalAmount;
            existing.Status = structure.Status;
            existing.PaymentRequirement = structure.PaymentRequirement;
            existing.PreEnrollmentAmount = structure.PreEnrollmentAmount;
            existing.ItemsJson = structure.ItemsJson;
            await _context.SaveChangesAsync();
            return existing;
        }

        _context.DynamicFeeStructures.Add(structure);
        await _context.SaveChangesAsync();
        return structure;
    }

    public async Task DeleteDynamicFeeStructureAsync(int id)
    {
        var item = await _context.DynamicFeeStructures.FindAsync(id);
        if (item != null)
        {
            _context.DynamicFeeStructures.Remove(item);
        }

        var linkedAssignments = await _context.StudentFeeAssignments
            .Where(a => a.DynamicFeeStructureId == id)
            .ToListAsync();
        if (linkedAssignments.Count > 0)
        {
            _context.StudentFeeAssignments.RemoveRange(linkedAssignments);
        }

        await _context.SaveChangesAsync();
    }

    public async Task<IEnumerable<StudentFeeAssignment>> GetStudentFeeAssignmentsAsync()
    {
        return await _context.StudentFeeAssignments.ToListAsync();
    }

    public async Task<StudentFeeAssignment?> GetStudentFeeAssignmentByIdAsync(int id)
    {
        return await _context.StudentFeeAssignments.FirstOrDefaultAsync(x => x.Id == id);
    }

    public async Task<StudentFeeAssignment> CreateStudentFeeAssignmentAsync(StudentFeeAssignment assignment)
    {
        var allAssignments = await _context.StudentFeeAssignments.ToListAsync();
        string sId = assignment.StudentId?.Trim().ToLower() ?? "";
        
        bool hasNumericId = int.TryParse(sId, out var numericStudentId);
        var student = await _context.Students.AsNoTracking()
            .FirstOrDefaultAsync(s => (hasNumericId && s.StudentId == numericStudentId) || (s.AdmissionNumber != null && s.AdmissionNumber.ToLower() == sId));

        var existing = allAssignments.FirstOrDefault(x =>
            (x.StudentId != null && x.StudentId.Trim().ToLower() == sId) ||
            (student != null && (
                (x.StudentId != null && x.StudentId.Trim().ToLower() == student.StudentId.ToString()) ||
                (x.StudentId != null && student.AdmissionNumber != null && x.StudentId.Trim().ToLower() == student.AdmissionNumber.ToLower())
            )));

        if (existing != null)
        {
            existing.DynamicFeeStructureId = assignment.DynamicFeeStructureId ?? existing.DynamicFeeStructureId;
            existing.TotalAmount = assignment.TotalAmount > 0 ? assignment.TotalAmount : existing.TotalAmount;
            existing.DueAmount = Math.Max(0m, existing.TotalAmount - existing.PaidAmount);
            existing.FeePolicy = !string.IsNullOrWhiteSpace(assignment.FeePolicy) ? assignment.FeePolicy : existing.FeePolicy;
            existing.Status = !string.IsNullOrWhiteSpace(assignment.Status) ? assignment.Status : "Active";
            _context.StudentFeeAssignments.Update(existing);

            var duplicates = allAssignments.Where(x => x.Id != existing.Id && (
                (x.StudentId != null && x.StudentId.Trim().ToLower() == sId) ||
                (student != null && (
                    (x.StudentId != null && x.StudentId.Trim().ToLower() == student.StudentId.ToString()) ||
                    (x.StudentId != null && student.AdmissionNumber != null && x.StudentId.Trim().ToLower() == student.AdmissionNumber.ToLower())
                ))
            )).ToList();
            if (duplicates.Count > 0)
            {
                _context.StudentFeeAssignments.RemoveRange(duplicates);
            }

            await _context.SaveChangesAsync();
            return existing;
        }

        _context.StudentFeeAssignments.Add(assignment);
        await _context.SaveChangesAsync();
        return assignment;
    }

    public async Task<StudentFeeAssignment> UpdateStudentFeeAssignmentAsync(StudentFeeAssignment assignment)
    {
        _context.StudentFeeAssignments.Update(assignment);
        await _context.SaveChangesAsync();
        return assignment;
    }

    public async Task DeleteStudentFeeAssignmentAsync(int id)
    {
        var item = await _context.StudentFeeAssignments.FirstOrDefaultAsync(x => x.Id == id);
        if (item != null)
        {
            _context.StudentFeeAssignments.Remove(item);
            await _context.SaveChangesAsync();
        }
    }

    public async Task<IEnumerable<FeePayment>> GetFeePaymentsAsync()
    {
        return await _context.FeePayments.ToListAsync();
    }

    public async Task<FeePayment> CreateFeePaymentAsync(FeePayment payment)
    {
        if (!string.IsNullOrEmpty(payment.ReceiptNo))
        {
            var existing = await _context.FeePayments.FirstOrDefaultAsync(p => p.ReceiptNo == payment.ReceiptNo);
            if (existing != null)
            {
                existing.Amount = payment.Amount;
                existing.DiscountAmount = payment.DiscountAmount;
                existing.FineAmount = payment.FineAmount;
                existing.TransportFee = payment.TransportFee;
                existing.PaymentMethod = payment.PaymentMethod;
                existing.TransactionId = payment.TransactionId;
                existing.PaymentDate = payment.PaymentDate;
                existing.Status = payment.Status;
                existing.TermName = payment.TermName;
                existing.FeeHeadName = payment.FeeHeadName;
                existing.Remarks = payment.Remarks;
                existing.PaidItemsJson = payment.PaidItemsJson;
                await _context.SaveChangesAsync();
                return existing;
            }
        }

        if (!string.IsNullOrEmpty(payment.StudentId) && int.TryParse(payment.StudentId, out int rawId))
        {
            bool existsInStudents = await _context.Students.AnyAsync(s => s.StudentId == rawId);
            if (!existsInStudents)
            {
                var admission = await _context.Admissions.FirstOrDefaultAsync(a => a.AdmissionId == rawId);
                if (admission != null && !string.IsNullOrEmpty(admission.ApplicationNo))
                {
                    var resolvedStudent = await _context.Students.FirstOrDefaultAsync(s =>
                        s.AdmissionNumber == admission.ApplicationNo);
                    if (resolvedStudent != null)
                    {
                        payment.StudentId = resolvedStudent.StudentId.ToString();
                    }
                }
            }
        }

        var strategy = _context.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = _context.Database.IsRelational()
                ? await _context.Database.BeginTransactionAsync()
                : null;

            _context.FeePayments.Add(payment);

            // Check if this payment is for an Admission Application and auto-settle / auto-enroll
            if (!string.IsNullOrWhiteSpace(payment.StudentId))
            {
                AdmissionApplication? matchedApp = null;
                if (int.TryParse(payment.StudentId, out int admId))
                {
                    matchedApp = await _context.AdmissionApplications.FirstOrDefaultAsync(a => a.Id == admId && !a.IsDeleted);
                }
                if (matchedApp == null)
                {
                    matchedApp = await _context.AdmissionApplications.FirstOrDefaultAsync(a =>
                        (!string.IsNullOrEmpty(a.AdmissionNo) && a.AdmissionNo == payment.StudentId) ||
                        (!string.IsNullOrEmpty(a.RegistrationNo) && a.RegistrationNo == payment.StudentId));
                }

                if (matchedApp != null)
                {
                    bool isAdmFee = (!string.IsNullOrWhiteSpace(payment.FeeHeadName) && payment.FeeHeadName.Contains("Admission", StringComparison.OrdinalIgnoreCase)) ||
                                    (!string.IsNullOrWhiteSpace(payment.PaidItemsJson) && payment.PaidItemsJson.Contains("Admission", StringComparison.OrdinalIgnoreCase)) ||
                                    (!string.IsNullOrWhiteSpace(payment.Remarks) && payment.Remarks.Contains("Admission", StringComparison.OrdinalIgnoreCase));

                    bool isSecDeposit = (!string.IsNullOrWhiteSpace(payment.FeeHeadName) && (payment.FeeHeadName.Contains("Security Deposit", StringComparison.OrdinalIgnoreCase) || payment.FeeHeadName.Contains("Hostel Deposit", StringComparison.OrdinalIgnoreCase))) ||
                                        (!string.IsNullOrWhiteSpace(payment.PaidItemsJson) && payment.PaidItemsJson.Contains("Security Deposit", StringComparison.OrdinalIgnoreCase)) ||
                                        (!string.IsNullOrWhiteSpace(payment.Remarks) && payment.Remarks.Contains("Security Deposit", StringComparison.OrdinalIgnoreCase));

                    if (isAdmFee)
                    {
                        matchedApp.AdmissionFeePaid = true;
                        matchedApp.AdmissionFeeAmount = (matchedApp.AdmissionFeeAmount ?? 0m) + payment.Amount;
                        matchedApp.AdmissionFeeReceiptNo = payment.ReceiptNo;
                    }

                    if (isSecDeposit)
                    {
                        matchedApp.HostelSecurityDepositPaid = true;
                        matchedApp.SecurityDepositAmount = (matchedApp.SecurityDepositAmount ?? 0m) + payment.Amount;
                        matchedApp.SecurityDepositReceiptNo = payment.ReceiptNo;
                    }

                    if (string.Equals(matchedApp.Status, "Pending", StringComparison.OrdinalIgnoreCase))
                    {
                        bool isResident = string.Equals(matchedApp.StudentType, "Residential", StringComparison.OrdinalIgnoreCase);
                        bool depOk = !isResident || matchedApp.HostelSecurityDepositPaid;
                        bool admOk = matchedApp.AdmissionFeePaid || isAdmFee;

                        if (depOk && admOk)
                        {
                            matchedApp.Status = "Enrolled";
                            if (string.IsNullOrWhiteSpace(matchedApp.AdmissionNo) || matchedApp.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
                            {
                                var maxAdm = await _context.AdmissionApplications
                                    .Where(a => a.AdmissionNo != null && a.AdmissionNo.StartsWith("2026EN"))
                                    .OrderByDescending(a => a.AdmissionNo)
                                    .Select(a => a.AdmissionNo)
                                    .FirstOrDefaultAsync();

                                int nextNum = 1;
                                if (maxAdm != null && maxAdm.Length >= 10 && int.TryParse(maxAdm.Substring(6), out int parsedNum))
                                {
                                    nextNum = parsedNum + 1;
                                }
                                matchedApp.AdmissionNo = $"2026EN{nextNum:D4}";
                            }
                        }
                    }
                }
            }

            bool isEffectiveCollection = payment.Amount > 0 &&
                !string.Equals(payment.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(payment.Status, "Reversed", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(payment.Status, "Refunded", StringComparison.OrdinalIgnoreCase);

            if (isEffectiveCollection)
            {
                if (!string.IsNullOrWhiteSpace(payment.StudentId))
                {
                    var assignment = await _context.StudentFeeAssignments
                        .FirstOrDefaultAsync(a => a.StudentId == payment.StudentId && (a.Status == "Active" || string.IsNullOrEmpty(a.Status)));
                    if (assignment != null)
                    {
                        assignment.PaidAmount += payment.Amount;
                        assignment.DueAmount = Math.Max(0m, assignment.TotalAmount - assignment.PaidAmount - payment.DiscountAmount);
                    }
                }

                bool hasLedger = !string.IsNullOrWhiteSpace(payment.ReceiptNo) &&
                    await _context.LedgerEntries.AnyAsync(l => l.ReferenceNo == payment.ReceiptNo && l.Credit > 0);

                if (!hasLedger)
                {
                    var accounts = await _context.FinancialAccounts
                        .Where(a => a.Status == "Active")
                        .OrderBy(a => a.Id)
                        .ToListAsync();
                    bool isCash = !string.IsNullOrWhiteSpace(payment.PaymentMethod) &&
                        payment.PaymentMethod.Contains("Cash", StringComparison.OrdinalIgnoreCase);
                    var acct = isCash
                        ? (accounts.FirstOrDefault(a => (a.Type ?? string.Empty).Contains("Cash", StringComparison.OrdinalIgnoreCase) || (a.Name ?? string.Empty).Contains("Cash", StringComparison.OrdinalIgnoreCase)) ?? accounts.FirstOrDefault())
                        : (accounts.FirstOrDefault(a => !(a.Type ?? string.Empty).Contains("Cash", StringComparison.OrdinalIgnoreCase)) ?? accounts.FirstOrDefault());

                    if (acct != null)
                    {
                        acct.CurrentBalance += payment.Amount;
                    }

                    int.TryParse(payment.StudentId, out int studentIdNum);
                    _context.LedgerEntries.Add(new LedgerEntry
                    {
                        TransactionDate = payment.PaymentDate == default ? DateTime.UtcNow : payment.PaymentDate,
                        TransactionType = "Fee Collection",
                        Category = "Tuition & Academic Fees",
                        ReferenceNo = payment.ReceiptNo ?? string.Empty,
                        FinancialAccountId = acct?.Id,
                        StudentId = studentIdNum > 0 ? studentIdNum : null,
                        AdmissionNo = payment.StudentId ?? string.Empty,
                        Debit = 0m,
                        Credit = payment.Amount,
                        Balance = acct?.CurrentBalance ?? 0m,
                        Particulars = $"Fee Collection Receipt ({payment.ReceiptNo}) - {payment.FeeHeadName}"
                    });
                }
            }

            await _context.SaveChangesAsync();
            if (transaction != null)
            {
                await transaction.CommitAsync();
            }
        });
        return payment;
    }
}