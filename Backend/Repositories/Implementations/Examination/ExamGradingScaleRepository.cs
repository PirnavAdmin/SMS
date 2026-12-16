namespace SMS.Api.Repositories.Implementations.Examination;

using SMS.Api.Data;
using SMS.Api.Models.Examination;
using SMS.Api.Repositories.Interfaces.Examination;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

public class ExamGradingScaleRepository : IExamGradingScaleRepository
{
    private readonly AppDbContext _context;

    public ExamGradingScaleRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<List<NewGradingScaleRule>> GetScaleRulesAsync(string examType)
    {
        string targetType = string.IsNullOrWhiteSpace(examType) ? "All" : examType;
        bool isAll = targetType.Equals("All", StringComparison.OrdinalIgnoreCase);

        var query = _context.NewGradingScaleRules.AsNoTracking();

        if (!isAll)
        {
            var specificRules = await query
                .Where(r => r.ExamType == targetType)
                .OrderByDescending(r => r.MinMarks)
                .ToListAsync();

            if (specificRules != null && specificRules.Any())
            {
                return specificRules;
            }

            // Fallback to "All" rules if no specific rules exist for this exam type
            var fallbackRules = await query
                .Where(r => r.ExamType == "All" || string.IsNullOrEmpty(r.ExamType))
                .OrderByDescending(r => r.MinMarks)
                .ToListAsync();

            return fallbackRules ?? new List<NewGradingScaleRule>();
        }

        var allDbRules = await query
            .Where(r => r.ExamType == "All" || string.IsNullOrEmpty(r.ExamType))
            .OrderByDescending(r => r.MinMarks)
            .ToListAsync();

        return allDbRules ?? new List<NewGradingScaleRule>();
    }

    public async Task<List<string>> GetDistinctExamTypesAsync()
    {
        var types = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "All" };

        var examTypes = await _context.NewExaminations
            .AsNoTracking()
            .Select(e => e.AssessmentType)
            .Where(t => !string.IsNullOrEmpty(t) && t != "Main Exam")
            .Distinct()
            .ToListAsync();

        foreach (var t in examTypes) types.Add(t);

        var ruleTypes = await _context.NewGradingScaleRules
            .AsNoTracking()
            .Select(r => r.ExamType)
            .Where(t => !string.IsNullOrEmpty(t) && t != "Main Exam")
            .Distinct()
            .ToListAsync();

        foreach (var t in ruleTypes) types.Add(t);

        return types.ToList();
    }

    public async Task<bool> SaveScaleRulesAsync(string examType, List<NewGradingScaleRule> rules)
    {
        string targetType = string.IsNullOrWhiteSpace(examType) ? "All" : examType;
        bool isAll = targetType.Equals("All", StringComparison.OrdinalIgnoreCase);

        var existingDb = await _context.NewGradingScaleRules
            .Where(r => r.ExamType == targetType || (isAll && (r.ExamType == "All" || string.IsNullOrEmpty(r.ExamType))))
            .ToListAsync();

        if (existingDb.Any())
        {
            _context.NewGradingScaleRules.RemoveRange(existingDb);
        }

        foreach (var r in rules)
        {
            r.RuleId = 0; // Reset RuleId for AUTO_INCREMENT
            r.ExamType = targetType;
            r.UpdatedAt = DateTime.UtcNow;
        }

        if (rules.Any())
        {
            await _context.NewGradingScaleRules.AddRangeAsync(rules);
        }

        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<bool> DeleteScaleRuleAsync(int ruleId)
    {
        var dbRule = await _context.NewGradingScaleRules.FirstOrDefaultAsync(r => r.RuleId == ruleId);
        if (dbRule != null)
        {
            _context.NewGradingScaleRules.Remove(dbRule);
            await _context.SaveChangesAsync();
        }
        return true;
    }
}

