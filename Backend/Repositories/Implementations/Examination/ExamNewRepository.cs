namespace SMS.Api.Repositories.Implementations.Examination;

using SMS.Api.Data;
using SMS.Api.Models.Examination;
using SMS.Api.Repositories.Interfaces.Examination;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

public class ExamNewRepository : IExamNewRepository
{
    private readonly AppDbContext _context;

    public ExamNewRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<List<NewExamination>> GetAllExamsAsync()
    {
        var dbExams = await _context.NewExaminations.AsNoTracking().ToListAsync();
        return dbExams ?? new List<NewExamination>();
    }

    public async Task<NewExamination?> GetExamByIdAsync(int examId)
    {
        return await _context.NewExaminations.AsNoTracking().FirstOrDefaultAsync(e => e.ExamId == examId);
    }

    public async Task<NewExamination> SaveExamDetailsAsync(NewExamination exam)
    {
        if (exam.ExamId == 0)
        {
            await _context.NewExaminations.AddAsync(exam);
        }
        else
        {
            var dbExisting = await _context.NewExaminations.FindAsync(exam.ExamId);
            if (dbExisting != null)
            {
                dbExisting.ExamName = exam.ExamName;
                dbExisting.AssessmentType = exam.AssessmentType;
                dbExisting.AcademicTerm = exam.AcademicTerm;
                dbExisting.StartDate = exam.StartDate;
                dbExisting.EndDate = exam.EndDate;
                dbExisting.ApplicableClasses = exam.ApplicableClasses;
                dbExisting.Status = exam.Status;
            }
            else
            {
                await _context.NewExaminations.AddAsync(exam);
            }
        }

        await _context.SaveChangesAsync();
        return exam;
    }

    public async Task<bool> SaveSubjectConfigsAsync(int examId, string className, List<NewExamSubjectConfig> configs, bool markAsScheduled)
    {
        var exam = await _context.NewExaminations.FirstOrDefaultAsync(e => e.ExamId == examId);
        if (exam != null && markAsScheduled)
        {
            exam.Status = "Scheduled";
        }

        var existingDbConfigs = await _context.NewExamSubjectConfigs
            .Where(c => c.ExamId == examId && c.ClassName == className)
            .ToListAsync();

        if (existingDbConfigs.Any())
        {
            _context.NewExamSubjectConfigs.RemoveRange(existingDbConfigs);
        }

        await _context.NewExamSubjectConfigs.AddRangeAsync(configs);
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<List<NewExamSubjectConfig>> GetSubjectConfigsAsync(int examId, string className)
    {
        var dbConfigs = await _context.NewExamSubjectConfigs
            .AsNoTracking()
            .Where(c => c.ExamId == examId && c.ClassName == className)
            .ToListAsync();
        return dbConfigs ?? new List<NewExamSubjectConfig>();
    }

    public async Task<bool> DeleteExamAsync(int examId)
    {
        var dbExam = await _context.NewExaminations.FindAsync(examId);
        if (dbExam != null)
        {
            _context.NewExaminations.Remove(dbExam);
            await _context.SaveChangesAsync();
        }
        return true;
    }

    public async Task<List<string>> GetAvailableClassesAsync()
    {
        try
        {
            return await _context.Classes.AsNoTracking().Where(c => !string.IsNullOrEmpty(c.ClassName)).Select(c => c.ClassName!).Distinct().ToListAsync();
        }
        catch
        {
            return new List<string>();
        }
    }
}

