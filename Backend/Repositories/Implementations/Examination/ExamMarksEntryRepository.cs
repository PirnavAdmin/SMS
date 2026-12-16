namespace SMS.Api.Repositories.Implementations.Examination;

using SMS.Api.Data;
using SMS.Api.Models.Examination;
using SMS.Api.Repositories.Interfaces.Examination;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

public class ExamMarksEntryRepository : IExamMarksEntryRepository
{
    private readonly AppDbContext _context;

    public ExamMarksEntryRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<List<NewStudentMarksEntry>> GetMarksEntriesAsync(string className, string sectionName, string subjectCode)
    {
        string cleanSec = sectionName.Replace("Section ", "").Trim();
        var dbEntries = await _context.NewStudentMarksEntries
            .AsNoTracking()
            .Where(m => m.ClassName == className && 
                       (m.SectionName == sectionName || m.SectionName == cleanSec || m.SectionName == "Section " + cleanSec) && 
                       (m.SubjectCode == subjectCode || m.SubjectName == subjectCode))
            .ToListAsync();

        return dbEntries ?? new List<NewStudentMarksEntry>();
    }

    public async Task<List<NewStudentMarksEntry>> GetClassMarksEntriesAsync(string className, string sectionName, int? examId = null)
    {
        string cleanSec = sectionName.Replace("Section ", "").Trim();
        var query = _context.NewStudentMarksEntries.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(className) && !className.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(m => m.ClassName == className);
        }

        if (!string.IsNullOrWhiteSpace(sectionName) && !sectionName.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(m => m.SectionName == sectionName || m.SectionName == cleanSec || m.SectionName == "Section " + cleanSec);
        }

        if (examId.HasValue && examId.Value > 0)
        {
            query = query.Where(m => m.ExamId == examId.Value);
        }

        var dbEntries = await query.ToListAsync();
        return dbEntries ?? new List<NewStudentMarksEntry>();
    }

    public async Task<List<NewStudentMarksEntry>> GetAllMarksForClassSectionAsync(string? className = null, string? sectionName = null)
    {
        var query = _context.NewStudentMarksEntries.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(className) && !className.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(m => m.ClassName == className);
        }
        if (!string.IsNullOrWhiteSpace(sectionName) && !sectionName.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            string cleanSec = sectionName.Replace("Section ", "").Trim();
            query = query.Where(m => m.SectionName == sectionName || m.SectionName == cleanSec || m.SectionName == "Section " + cleanSec);
        }

        var dbEntries = await query.ToListAsync();
        return dbEntries ?? new List<NewStudentMarksEntry>();
    }

    public async Task<bool> SaveMarksEntriesAsync(string className, string sectionName, string subjectCode, List<NewStudentMarksEntry> entries, bool isFinalSubmit)
    {
        string statusText = isFinalSubmit ? "Submitted" : "Draft";
        foreach (var entry in entries)
        {
            entry.Status = statusText;
        }

        string cleanSec = sectionName.Replace("Section ", "").Trim();
        int examId = entries.FirstOrDefault()?.ExamId ?? 0;

        var query = _context.NewStudentMarksEntries
            .Where(m => m.ClassName == className && 
                       (m.SectionName == sectionName || m.SectionName == cleanSec || m.SectionName == "Section " + cleanSec) && 
                       (m.SubjectCode == subjectCode || m.SubjectName == subjectCode));

        if (examId > 0)
        {
            query = query.Where(m => m.ExamId == examId);
        }

        var existingDb = await query.ToListAsync();

        if (existingDb.Any())
        {
            _context.NewStudentMarksEntries.RemoveRange(existingDb);
        }

        foreach (var e in entries)
        {
            e.EntryId = 0; // Reset EntryId for AUTO_INCREMENT
        }

        await _context.NewStudentMarksEntries.AddRangeAsync(entries);
        await _context.SaveChangesAsync();

        return true;
    }

    public async Task<bool> SaveBulkMarksEntriesAsync(List<NewStudentMarksEntry> entries)
    {
        if (entries == null || !entries.Any()) return true;

        var examIds = entries.Select(e => e.ExamId).Distinct().ToList();
        var classNames = entries.Select(e => e.ClassName).Distinct().ToList();

        var existingDb = await _context.NewStudentMarksEntries
            .Where(m => examIds.Contains(m.ExamId) && classNames.Contains(m.ClassName))
            .ToListAsync();

        if (existingDb.Any())
        {
            var toRemove = existingDb.Where(ex => entries.Any(e => 
                e.ExamId == ex.ExamId &&
                e.ClassName.Equals(ex.ClassName, StringComparison.OrdinalIgnoreCase) && 
                (e.SectionName.Equals(ex.SectionName, StringComparison.OrdinalIgnoreCase) ||
                 e.SectionName.Replace("Section ", "").Trim().Equals(ex.SectionName.Replace("Section ", "").Trim(), StringComparison.OrdinalIgnoreCase)) && 
                (e.SubjectCode.Equals(ex.SubjectCode, StringComparison.OrdinalIgnoreCase) || e.SubjectName.Equals(ex.SubjectName, StringComparison.OrdinalIgnoreCase)) && 
                (e.RollNo.Equals(ex.RollNo, StringComparison.OrdinalIgnoreCase) || e.AdmissionNo.Equals(ex.AdmissionNo, StringComparison.OrdinalIgnoreCase))
            )).ToList();

            if (toRemove.Any())
            {
                _context.NewStudentMarksEntries.RemoveRange(toRemove);
            }
        }

        foreach (var e in entries)
        {
            e.EntryId = 0;
            e.UpdatedAt = DateTime.UtcNow;
        }

        await _context.NewStudentMarksEntries.AddRangeAsync(entries);
        await _context.SaveChangesAsync();

        return true;
    }

    public async Task<bool> ClearMarksEntriesAsync(string className, string sectionName, string subjectCode)
    {

        try
        {
            var existingDb = await _context.NewStudentMarksEntries
                .Where(m => m.ClassName == className && m.SectionName == sectionName && m.SubjectCode == subjectCode)
                .ToListAsync();

            if (existingDb.Any())
            {
                _context.NewStudentMarksEntries.RemoveRange(existingDb);
                await _context.SaveChangesAsync();
            }
            return true;
        }
        catch
        {
            return true;
        }
    }

    public async Task<List<string>> GetClassNamesAsync()
    {
        try
        {
            var classes = await _context.Classes.AsNoTracking()
                .Where(c => c.ClassName != null)
                .Select(c => c.ClassName!)
                .Distinct()
                .ToListAsync();
            if (classes != null && classes.Any()) return classes;
        }
        catch { }
        return new List<string>();
    }

    public async Task<List<SMS.Api.Dtos.Examination.SubjectOptionItemDto>> GetSubjectsAsync()
    {
        try
        {
            var subs = await _context.Subjects.AsNoTracking()
                .Where(s => s.SubjectName != null)
                .Select(s => new SMS.Api.Dtos.Examination.SubjectOptionItemDto 
                { 
                    SubjectCode = s.SubjectCode ?? s.SubjectName ?? "", 
                    SubjectName = s.SubjectName ?? "" 
                })
                .Distinct()
                .ToListAsync();
            if (subs != null && subs.Any()) return subs;
        }
        catch { }
        return new List<SMS.Api.Dtos.Examination.SubjectOptionItemDto>();
    }
}

