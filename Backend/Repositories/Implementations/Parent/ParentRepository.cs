using SMS.Api.Repositories.Interfaces.FinanceManagement;
using SMS.Api.Models.FinanceManagement;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Data;
using SMS.Api.Dtos.Parent;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Repositories.Interfaces.Parent;

namespace SMS.Api.Repositories.Implementations.Parent
{
    public class ParentRepository : IParentRepository
    {
        private readonly AppDbContext _context;
        private readonly IFeeCollectionRepository _feeCollectionRepository;

        public ParentRepository(AppDbContext context, IFeeCollectionRepository feeCollectionRepository)
        {
            _context = context;
            _feeCollectionRepository = feeCollectionRepository;
        }

        public async Task<List<Student>> GetChildrenByParentUserIdAsync(int parentUserId)
        {
            try
            {
                if (parentUserId <= 0)
                    return new List<Student>();

                var studentIds = await _context.ParentStudentMappings
                    .AsNoTracking()
                    .Where(m => m.ParentUserId == parentUserId && m.Status == "Active")
                    .Select(m => m.StudentId)
                    .Distinct()
                    .ToListAsync();

                if (studentIds == null || studentIds.Count == 0)
                    return new List<Student>();

                return await _context.Students
                    .AsNoTracking()
                    .Where(s => studentIds.Contains(s.StudentId) && !s.IsDeleted && s.Status == "Active")
                    .Include(s => s.ClassGrade)
                    .Include(s => s.ClassSection)
                    .ToListAsync();
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetChildrenByParentUserId Exception: {ex.Message}");
                return new List<Student>();
            }
        }

        public async Task<bool> IsStudentAssociatedWithParentAsync(int parentUserId, int studentId)
        {
            try
            {
                if (parentUserId <= 0 || studentId <= 0)
                    return false;

                return await _context.ParentStudentMappings
                    .AsNoTracking()
                    .AnyAsync(m => m.ParentUserId == parentUserId && m.StudentId == studentId && m.Status == "Active");
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] IsStudentAssociatedWithParent Exception: {ex.Message}");
                return false;
            }
        }

        public async Task<int?> GetStudentIdForUserAsync(int userId)
        {
            if (userId <= 0) return null;

            var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == userId);
            if (user == null)
            {
                var directStu = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == userId && !s.IsDeleted);
                return directStu?.StudentId;
            }

            var mobile = user.MobileNumber?.Trim() ?? string.Empty;
            var emailLower = user.Email?.Trim().ToLowerInvariant() ?? string.Empty;

            if (!string.IsNullOrEmpty(mobile))
            {
                var byCode = await _context.Students.AsNoTracking()
                    .FirstOrDefaultAsync(s => !s.IsDeleted && (s.RollNumber == mobile || s.AdmissionNumber == mobile));
                if (byCode != null) return byCode.StudentId;
            }

            if (!string.IsNullOrEmpty(emailLower))
            {
                var byEmail = await _context.Students.AsNoTracking()
                    .FirstOrDefaultAsync(s => !s.IsDeleted && s.Email != null && s.Email.ToLower() == emailLower);
                if (byEmail != null) return byEmail.StudentId;
            }

            if (!string.IsNullOrEmpty(mobile) && !string.IsNullOrWhiteSpace(user.FullName))
            {
                var nameLower = user.FullName.Trim().ToLowerInvariant();
                var byMobileAndName = await _context.Students.AsNoTracking()
                    .FirstOrDefaultAsync(s => !s.IsDeleted && s.MobileNumber == mobile && s.StudentName != null && s.StudentName.ToLower() == nameLower);
                if (byMobileAndName != null) return byMobileAndName.StudentId;
            }

            return null;
        }

        public async Task<List<Student>> GetChildrenByParentIdentifierAsync(string identifier)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(identifier))
                    return new List<Student>();

                identifier = identifier.Trim();

                // 1. If identifier is an integer User ID
                if (int.TryParse(identifier, out int userId))
                {
                    return await GetChildrenByParentUserIdAsync(userId);
                }

                // 2. Authoritative lookup in users table by exact email or exact mobile only (never by name or tokens)
                var lowerIdentifier = identifier.ToLowerInvariant();
                var parentUser = await _context.Users
                    .AsNoTracking()
                    .FirstOrDefaultAsync(u =>
                        (u.Email != null && u.Email.ToLower() == lowerIdentifier) ||
                        (u.MobileNumber != null && u.MobileNumber == identifier)
                    );

                if (parentUser != null)
                {
                    return await GetChildrenByParentUserIdAsync(parentUser.UserId);
                }

                // If no matching parent user found, return empty list (fail securely, zero guesses)
                return new List<Student>();
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetChildren Exception: {ex.Message}");
                return new List<Student>();
            }
        }

        public async Task<Student?> GetStudentByIdAsync(int studentId)
        {
            try
            {
                return await _context.Students
                    .Include(s => s.ClassGrade)
                    .Include(s => s.ClassSection)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s => s.StudentId == studentId && !s.IsDeleted);
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetStudentById Exception: {ex.Message}");
                return null;
            }
        }

        public async Task<ParentDashboardSummaryDto> GetDashboardSummaryAsync(int studentId)
        {
            var student = await GetStudentByIdAsync(studentId);
            if (student == null)
                return new ParentDashboardSummaryDto();

            var attSummary = await GetAttendanceSummaryAsync(studentId);
            var feeSummary = await GetFeeSummaryAsync(studentId);
            var homeworkList = await GetHomeworkAsync(studentId);
            var pendingHomeworkCount = homeworkList.Count(h => h.Status == "Pending");
            var upcomingEvents = await GetUpcomingEventsAsync();

            var studentInfo = new ParentStudentDetailsDto
            {
                StudentId = student.StudentId,
                AdmissionNumber = student.AdmissionNumber,
                RollNumber = student.RollNumber,
                StudentName = student.StudentName,
                DateOfBirth = student.DateOfBirth,
                Gender = student.Gender,
                BloodGroup = "O+",
                BoardType = "CBSE",
                StudentType = "Day Scholar",
                JoiningDate = student.CreatedAt,
                CasteCategory = "General",
                FatherName = student.FatherName,
                FatherMobile = student.FatherMobile,
                MotherName = student.MotherName,
                MotherMobile = student.MotherMobile,
                Email = student.Email,
                MobileNumber = student.MobileNumber,
                Address = student.Address,
                ClassName = student.ClassGrade?.ClassName ?? string.Empty,
                SectionName = student.ClassSection?.SectionName ?? string.Empty,
                BranchName = student.Branch?.BranchName ?? string.Empty,
                AcademicYear = student.AcademicYear?.AcademicYearName ?? string.Empty
            };

            var notices = await _context.Circulars
                .AsNoTracking()
                .Where(c =>
                    (c.Category == null || (c.Category.ToUpper() != "HEALTH" && c.Category.ToUpper() != "FACULTY" && c.Category.ToUpper() != "WORKSHOP" && c.Category.ToUpper() != "ASSESSMENT")) &&
                    (c.Category != null && (c.Category.ToUpper() == "URGENT" || c.Category.ToUpper() == "HOLIDAY") ||
                     c.TargetAudience == null || c.TargetAudience == "" ||
                     c.TargetAudience.ToUpper() == "ALL" || c.TargetAudience.ToUpper() == "ALL AUDIENCES" ||
                     c.TargetAudience.ToUpper() == "GENERAL" || c.TargetAudience.ToUpper() == "EVERYONE" ||
                     c.TargetAudience.ToUpper().Contains("PARENT") || c.TargetAudience.ToUpper().Contains("STUDENT")))
                .OrderByDescending(c => c.CreatedDate)
                .Take(5)
                .Select(c => new ParentNoticeDto
                {
                    Date = c.CreatedDate.ToString("yyyy-MM-dd"),
                    Title = c.Title,
                    Description = c.Content,
                    Type = c.Category ?? "notice"
                })
                .ToListAsync();

            return new ParentDashboardSummaryDto
            {
                StudentId = student.StudentId,
                StudentName = student.StudentName,
                ClassName = student.ClassGrade?.ClassName ?? string.Empty,
                SectionName = student.ClassSection?.SectionName ?? string.Empty,
                AttendancePercentage = attSummary.Percentage,
                FeeDueAmount = feeSummary.TotalDue,
                PendingHomeworkCount = pendingHomeworkCount,
                StudentInfo = studentInfo,
                UpcomingEvents = upcomingEvents,
                Notices = notices
            };
        }

        public async Task<ParentAttendanceSummaryDto> GetAttendanceSummaryAsync(int studentId)
        {
            try
            {
                var logs = await _context.StudentAttendances
                    .Where(a => a.StudentId == studentId)
                    .OrderByDescending(a => a.CreatedAt)
                    .ToListAsync();

                if (logs.Any())
                {
                    int present = logs.Count(l => l.Status == "Present");
                    int absent = logs.Count(l => l.Status == "Absent");
                    int late = logs.Count(l => l.Status == "Late");
                    int halfDays = logs.Count(l => l.Status == "HalfDay" || l.Status == "Half Day");
                    int total = logs.Count;
                    int pct = total > 0 ? (int)Math.Round((double)(present + late) / total * 100) : 91;

                    var logDtos = logs.Select(l => new ParentAttendanceLogDto
                    {
                        AttendanceId = l.Id,
                        Date = l.CreatedAt.ToString("yyyy-MM-dd"),
                        Status = l.Status ?? "Present",
                        Remarks = l.Remarks,
                        CheckInTime = "08:30 AM",
                        CheckOutTime = "03:30 PM"
                    }).ToList();

                    return new ParentAttendanceSummaryDto
                    {
                        TotalDays = total,
                        PresentDays = present,
                        AbsentDays = absent,
                        LateDays = late,
                        HalfDays = halfDays,
                        Percentage = pct,
                        Logs = logDtos
                    };
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetAttendanceSummary Exception: {ex.Message}");
            }

            return new ParentAttendanceSummaryDto
            {
                TotalDays = 0,
                PresentDays = 0,
                AbsentDays = 0,
                LateDays = 0,
                HalfDays = 0,
                Percentage = 0,
                Logs = new List<ParentAttendanceLogDto>()
            };
        }

        public async Task<List<ParentTimetableDayDto>> GetTimetableAsync(int studentId)
        {
            var student = await _context.Students
                .Include(s => s.ClassGrade)
                .Include(s => s.ClassSection)
                .FirstOrDefaultAsync(s => s.StudentId == studentId);

            if (student == null)
            {
                return new List<ParentTimetableDayDto>();
            }

            int classId = student.ClassId;
            int sectionId = student.SectionId;

            if (classId <= 0 && student.ClassGrade != null)
            {
                classId = student.ClassGrade.ClassId;
            }
            if (sectionId <= 0 && student.ClassSection != null)
            {
                sectionId = student.ClassSection.SectionId;
            }

            if (classId <= 0)
            {
                return new List<ParentTimetableDayDto>();
            }

            // Find published or configured timetable header for this class and section
            var header = await _context.TimetableHeaders
                .Include(h => h.Slots)
                    .ThenInclude(s => s.Subject)
                .Include(h => h.Slots)
                    .ThenInclude(s => s.Teacher)
                .Include(h => h.Slots)
                    .ThenInclude(s => s.Period)
                .FirstOrDefaultAsync(h => h.ClassId == classId && (h.SectionId == sectionId || h.SectionId == 0));

            if (header == null || header.Slots == null || !header.Slots.Any())
            {
                return new List<ParentTimetableDayDto>();
            }

            var days = new List<string> { "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday" };
            var result = new List<ParentTimetableDayDto>();

            foreach (var day in days)
            {
                var daySlots = header.Slots
                    .Where(s => s.DayOfWeek != null && s.DayOfWeek.Equals(day, StringComparison.OrdinalIgnoreCase))
                    .OrderBy(s => s.StartTime)
                    .Select(s => new ParentTimetableSlotDto
                    {
                        PeriodName = s.Period?.PeriodName ?? "Period",
                        StartTime = DateTime.Today.Add(s.StartTime).ToString("hh:mm tt", System.Globalization.CultureInfo.InvariantCulture),
                        EndTime = DateTime.Today.Add(s.EndTime).ToString("hh:mm tt", System.Globalization.CultureInfo.InvariantCulture),
                        SubjectName = s.Subject?.SubjectName ?? (s.SubjectId > 0 ? $"Subject #{s.SubjectId}" : "Subject"),
                        TeacherName = s.Teacher != null ? $"{s.Teacher.FirstName} {s.Teacher.LastName}".Trim() : "",
                        DayOfWeek = day,
                        RoomNo = !string.IsNullOrWhiteSpace(s.RoomNo) ? s.RoomNo : (student.ClassSection?.RoomNo ?? "101")
                    })
                    .ToList();

                if (daySlots.Any())
                {
                    result.Add(new ParentTimetableDayDto
                    {
                        DayOfWeek = day,
                        Slots = daySlots
                    });
                }
            }

            return result;
        }

        public async Task<List<ParentHomeworkItemDto>> GetHomeworkAsync(int studentId)
        {
            var student = await GetStudentByIdAsync(studentId);
            if (student == null) return new List<ParentHomeworkItemDto>();

            var className = student.ClassGrade?.ClassName ?? string.Empty;
            var sectionName = student.ClassSection?.SectionName ?? string.Empty;
            var fullClass = !string.IsNullOrEmpty(className) && !string.IsNullOrEmpty(sectionName)
                ? $"{className}-{sectionName}"
                : className;

            try
            {
                var homeworks = await _context.Homeworks
                    .Where(h => (!string.IsNullOrEmpty(className) && (h.ClassName == className || h.ClassName == fullClass || h.ClassName.Contains(className))))
                    .OrderByDescending(h => h.CreatedAt)
                    .ToListAsync();

                if (homeworks.Any())
                {
                    return homeworks.Select(h => new ParentHomeworkItemDto
                    {
                        HomeworkId = h.HomeworkId,
                        SubjectName = h.SubjectName ?? string.Empty,
                        Title = h.Title ?? string.Empty,
                        Description = h.Description ?? string.Empty,
                        AssignedDate = h.CreatedAt.ToString("dd/MM/yyyy"),
                        DueDate = h.DueDate.ToString("dd/MM/yyyy"),
                        TeacherName = h.TeacherName ?? string.Empty,
                        Status = "Pending"
                    }).ToList();
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetHomework Exception: {ex.Message}");
            }

            return new List<ParentHomeworkItemDto>();
        }

        public async Task<List<ParentExamResultReportDto>> GetExamResultsAsync(int studentId)
        {
            var student = await GetStudentByIdAsync(studentId);
            if (student == null) return new List<ParentExamResultReportDto>();

            try
            {
                var results = await _context.NewStudentExamResults
                    .Where(r => r.StudentId == studentId || (!string.IsNullOrEmpty(student.AdmissionNumber) && r.AdmissionNo == student.AdmissionNumber))
                    .ToListAsync();

                if (results.Any())
                {
                    var examIds = results.Select(r => r.ExamId).Distinct().ToList();
                    var exams = await _context.NewExaminations
                        .Where(e => examIds.Contains(e.ExamId))
                        .ToListAsync();

                    var reportList = new List<ParentExamResultReportDto>();

                    foreach (var exam in exams)
                    {
                        var examResult = results.FirstOrDefault(r => r.ExamId == exam.ExamId);
                        if (examResult == null) continue;

                        reportList.Add(new ParentExamResultReportDto
                        {
                            ExamId = exam.ExamId,
                            ExamName = exam.ExamName,
                            AcademicYear = exam.AcademicTerm ?? "2026-2027",
                            TotalMaxMarks = examResult.TotalMaxMarks,
                            TotalObtainedMarks = examResult.TotalMarksObtained,
                            Percentage = Math.Round(examResult.Percentage, 1),
                            OverallGrade = examResult.Grade ?? "A",
                            ResultStatus = examResult.ResultStatus ?? "Pass",
                            SubjectResults = new List<ParentExamSubjectResultDto>()
                        });
                    }

                    if (reportList.Any())
                    {
                        return reportList;
                    }
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetExamResults Exception: {ex.Message}");
            }

            return new List<ParentExamResultReportDto>();
        }

        public async Task<ParentFeeSummaryDto> GetFeeSummaryAsync(int studentId)
        {
            try
            {
                // 1. Authoritative dynamic fee profile from the Finance & Fee Collection system
                var profile = await _feeCollectionRepository.GetStudentFeeProfileAsync(studentId, null);
                if (profile != null)
                {
                    decimal totalFee = 0;
                    decimal totalPaid = 0;
                    decimal totalDue = 0;
                    var items = new List<ParentFeeItemDto>();
                    int feeIdCounter = 1;

                    // Resolve student policy dynamically
                    string sIdStr = studentId.ToString();
                    var student = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == studentId);
                    string sAdmNo = student?.AdmissionNumber ?? string.Empty;

                    var feeAssignment = await _context.StudentFeeAssignments.AsNoTracking()
                        .FirstOrDefaultAsync(a => (a.StudentId == sIdStr || (sAdmNo != "" && a.StudentId == sAdmNo)) &&
                                                  (a.Status == "Active" || string.IsNullOrEmpty(a.Status)));

                    string studentPolicy = feeAssignment?.FeePolicy ?? profile.FeePolicy ?? "Default Annual";

                    string polLower = (studentPolicy ?? "Default Annual").Trim().ToLower();
                    bool isAnnualPolicy = polLower == "default annual" ||
                                          polLower == "full annual fee" ||
                                          polLower == "full annual" ||
                                          polLower == "annual" ||
                                          polLower == "one time" ||
                                          polLower == "one-time" ||
                                          (!polLower.Contains("term") && !polLower.Contains("quarter") && !polLower.Contains("pro-rata") && !polLower.Contains("prorated") && !polLower.Contains("monthly"));

                    if (profile.CurrentAcademicYearFees != null && profile.CurrentAcademicYearFees.Count > 0)
                    {
                        foreach (var head in profile.CurrentAcademicYearFees)
                        {
                            totalFee += head.TotalAmount;
                            totalPaid += head.PaidAmount;
                            totalDue += head.RemainingAmount;

                            bool isHeadAnnual = isAnnualPolicy || (head.Frequency != null && head.Frequency.ToLower().Contains("annual"));

                            if (!isHeadAnnual && head.Terms != null && head.Terms.Count > 0)
                            {
                                foreach (var term in head.Terms)
                                {
                                    items.Add(new ParentFeeItemDto
                                    {
                                        FeeId = feeIdCounter++,
                                        FeeHeadName = !string.IsNullOrWhiteSpace(head.HeadName) ? $"{head.HeadName} - {term.TermName}" : term.TermName,
                                        Amount = term.Amount,
                                        PaidAmount = term.PaidAmount,
                                        BalanceDue = term.RemainingAmount,
                                        DueDate = !string.IsNullOrEmpty(term.DueDate) ? term.DueDate : (head.DueDate ?? DateTime.UtcNow.ToString("yyyy-MM-dd")),
                                        Status = term.RemainingAmount <= 0 ? "Paid" : (term.PaidAmount > 0 ? "Partial" : (term.IsOverdue ? "Overdue" : "Pending"))
                                    });
                                }
                            }
                            else
                            {
                                string displayHeadName = head.HeadName;
                                if (isHeadAnnual && !displayHeadName.ToLower().Contains("annual"))
                                {
                                    displayHeadName = $"{displayHeadName} (Annual)";
                                }

                                items.Add(new ParentFeeItemDto
                                {
                                    FeeId = feeIdCounter++,
                                    FeeHeadName = displayHeadName,
                                    Amount = head.TotalAmount,
                                    PaidAmount = head.PaidAmount,
                                    BalanceDue = head.RemainingAmount,
                                    DueDate = !string.IsNullOrEmpty(head.DueDate) ? head.DueDate : DateTime.UtcNow.ToString("yyyy-MM-dd"),
                                    Status = head.RemainingAmount <= 0 ? "Paid" : (head.PaidAmount > 0 ? "Partial" : (head.IsOverdue ? "Overdue" : "Pending"))
                                });
                            }
                        }
                    }

                    if (profile.PreviousYearsArrears > 0)
                    {
                        totalFee += profile.PreviousYearsArrears;
                        totalDue += profile.PreviousYearsArrears;
                        items.Insert(0, new ParentFeeItemDto
                        {
                            FeeId = feeIdCounter++,
                            FeeHeadName = "Previous Years Arrears",
                            Amount = profile.PreviousYearsArrears,
                            PaidAmount = 0,
                            BalanceDue = profile.PreviousYearsArrears,
                            DueDate = DateTime.UtcNow.ToString("yyyy-MM-dd"),
                            Status = "Overdue"
                        });
                    }

                    if (items.Count > 0 || totalFee > 0)
                    {
                        return new ParentFeeSummaryDto
                        {
                            TotalFee = totalFee,
                            TotalPaid = totalPaid,
                            TotalDue = totalDue,
                            FeeItems = items
                        };
                    }
                }

                // 2. Fallback to StudentFeeAssignments if any
                var studentIdStr = studentId.ToString();
                var feeAssignments = await _context.StudentFeeAssignments
                    .Where(f => f.StudentId == studentIdStr && f.Status == "Active")
                    .ToListAsync();

                if (feeAssignments.Any())
                {
                    decimal totalFee = feeAssignments.Sum(f => f.TotalAmount);
                    decimal totalPaid = feeAssignments.Sum(f => f.PaidAmount);
                    decimal totalDue = feeAssignments.Sum(f => f.DueAmount);

                    var items = feeAssignments.Select(f => new ParentFeeItemDto
                    {
                        FeeId = f.Id,
                        FeeHeadName = f.FeePolicy ?? "School Fee Policy",
                        Amount = f.TotalAmount,
                        PaidAmount = f.PaidAmount,
                        BalanceDue = f.DueAmount,
                        DueDate = DateTime.UtcNow.ToString("yyyy-MM-dd"),
                        Status = f.DueAmount <= 0 ? "Paid" : (f.PaidAmount > 0 ? "Partial" : "Pending")
                    }).ToList();

                    return new ParentFeeSummaryDto
                    {
                        TotalFee = totalFee,
                        TotalPaid = totalPaid,
                        TotalDue = totalDue,
                        FeeItems = items
                    };
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetFeeSummary Exception: {ex.Message}");
            }

            return new ParentFeeSummaryDto
            {
                TotalFee = 0,
                TotalPaid = 0,
                TotalDue = 0,
                FeeItems = new List<ParentFeeItemDto>()
            };
        }

        public async Task<ParentFeePaymentResponseDto> PayFeeAsync(ParentFeePaymentRequestDto request)
        {
            if (request == null || request.StudentId <= 0 || request.AmountPaid <= 0)
            {
                return new ParentFeePaymentResponseDto
                {
                    Success = false,
                    Message = "A valid student and positive payment amount are required."
                };
            }

            var dateStr = DateTime.UtcNow.ToString("yyyy-MM-dd");

            try
            {
                // Validate outstanding balance before accepting payment
                var summary = await GetFeeSummaryAsync(request.StudentId);
                if (summary == null || summary.TotalDue <= 0)
                {
                    return new ParentFeePaymentResponseDto
                    {
                        Success = false,
                        Message = "No pending fee dues found for this student."
                    };
                }

                if (request.AmountPaid > summary.TotalDue + 0.01m)
                {
                    return new ParentFeePaymentResponseDto
                    {
                        Success = false,
                        Message = $"Payment amount (₹{request.AmountPaid:N2}) exceeds remaining due balance of ₹{summary.TotalDue:N2}."
                    };
                }

                var selectedIds = request.FeeItemIds != null
                    ? new HashSet<string>(request.FeeItemIds.Where(id => !string.IsNullOrWhiteSpace(id)), StringComparer.OrdinalIgnoreCase)
                    : new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                var matchedItems = selectedIds.Count > 0 && summary.FeeItems != null
                    ? summary.FeeItems.Where(i => selectedIds.Contains(i.FeeId.ToString())).ToList()
                    : new List<ParentFeeItemDto>();

                string resolvedHeadName = matchedItems.Count > 0
                    ? string.Join(", ", matchedItems.Select(i => i.FeeHeadName).Distinct())
                    : "Tuition Fee";
                string resolvedTerm = matchedItems.Count > 0
                    ? string.Join(", ", matchedItems.Select(i => i.FeeHeadName).Distinct())
                    : (request.PaymentType == "Due" ? "Term Payment" : "School Fee Payment");

                // Generate unique receipt number honoring FinanceSettings prefix
                string prefix = $"REC-{DateTime.UtcNow.Year}-";
                var settingsRow = await _context.SchoolSettings.AsNoTracking().FirstOrDefaultAsync();
                if (settingsRow != null && !string.IsNullOrWhiteSpace(settingsRow.FinanceSettingsJson))
                {
                    try
                    {
                        using var doc = System.Text.Json.JsonDocument.Parse(settingsRow.FinanceSettingsJson);
                        if (doc.RootElement.TryGetProperty("ReceiptPrefix", out var rp) || doc.RootElement.TryGetProperty("receiptPrefix", out rp))
                        {
                            var val = rp.GetString();
                            if (!string.IsNullOrWhiteSpace(val)) prefix = val;
                        }
                    }
                    catch { }
                }
                string uniqueSuffix = $"{DateTime.UtcNow:MMddHHmmss}-{Guid.NewGuid().ToString("N")[..4].ToUpper()}";
                var receiptNo = $"{prefix}{uniqueSuffix}";

                var studentIdStr = request.StudentId.ToString();
                var student = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s => s.StudentId == request.StudentId);

                var strategy = _context.Database.CreateExecutionStrategy();
                await strategy.ExecuteAsync(async () =>
                {
                    await using var tx = _context.Database.IsRelational()
                        ? await _context.Database.BeginTransactionAsync()
                        : null;

                    // Record payment in feepayments so Finance module, receipts, and fee profiles see it
                    var feePayment = new FeePayment
                    {
                        ReceiptNo = receiptNo,
                        StudentId = studentIdStr,
                        Amount = request.AmountPaid,
                        PaymentDate = DateTime.UtcNow,
                        PaymentMethod = request.PaymentMode ?? "Online (Credit Card)",
                        Status = "Completed",
                        TermName = resolvedTerm.Length > 100 ? resolvedTerm[..100] : resolvedTerm,
                        FeeHeadName = resolvedHeadName.Length > 100 ? resolvedHeadName[..100] : resolvedHeadName,
                        Remarks = $"Online fee payment by Parent. Mode: {request.PaymentMode ?? "Online"}"
                    };
                    await _context.FeePayments.AddAsync(feePayment);

                    // Sync to General Ledger & FinancialAccount
                    var targetAccount = await _context.FinancialAccounts
                        .FirstOrDefaultAsync(a => a.Status == "Active" && a.Type != "Cash" && a.Type != "Petty Cash")
                        ?? await _context.FinancialAccounts.FirstOrDefaultAsync(a => a.Status == "Active");

                    if (targetAccount != null)
                    {
                        targetAccount.CurrentBalance += request.AmountPaid;
                    }

                    _context.LedgerEntries.Add(new LedgerEntry
                    {
                        TransactionDate = feePayment.PaymentDate,
                        TransactionType = "Fee Payment",
                        Category = "Income",
                        ReferenceNo = receiptNo,
                        FinancialAccountId = targetAccount?.Id,
                        StudentId = request.StudentId,
                        AdmissionNo = student?.AdmissionNumber ?? studentIdStr,
                        Credit = request.AmountPaid,
                        Debit = 0m,
                        Balance = targetAccount?.CurrentBalance ?? 0m,
                        Particulars = $"Online Fee Payment by Parent ({resolvedHeadName}) — Receipt {receiptNo}",
                        AcademicYearId = student?.AcademicYearId ?? 0,
                        BranchId = student?.BranchId ?? 0
                    });

                    // Update matching StudentFeeAssignments
                    var feeAssignments = await _context.StudentFeeAssignments
                        .Where(f => f.StudentId == studentIdStr && (f.Status == "Active" || string.IsNullOrEmpty(f.Status)))
                        .ToListAsync();

                    if (feeAssignments.Any())
                    {
                        decimal remPay = request.AmountPaid;
                        foreach (var assignment in feeAssignments)
                        {
                            if (assignment.DueAmount > 0 && remPay > 0)
                            {
                                var payAmount = Math.Min(assignment.DueAmount, remPay);
                                assignment.PaidAmount += payAmount;
                                assignment.DueAmount = Math.Max(0m, assignment.DueAmount - payAmount);
                                remPay -= payAmount;
                            }
                        }
                    }

                    await _context.SaveChangesAsync();
                    if (tx != null)
                    {
                        await tx.CommitAsync();
                    }
                });

                return new ParentFeePaymentResponseDto
                {
                    Success = true,
                    Message = "Fee payment processed successfully.",
                    ReceiptNo = receiptNo,
                    Date = dateStr,
                    AmountPaid = request.AmountPaid,
                    PaymentMode = request.PaymentMode ?? "Online (Credit Card)",
                    Term = resolvedTerm
                };
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] PayFee Exception: {ex.Message}");
                return new ParentFeePaymentResponseDto
                {
                    Success = false,
                    Message = $"Payment processing failed: {ex.Message}"
                };
            }
        }

        public async Task<List<ParentTeacherInfoDto>> GetTeachersAsync(int studentId)
        {
            var student = await GetStudentByIdAsync(studentId);
            if (student == null)
            {
                return new List<ParentTeacherInfoDto>();
            }

            int classId = student.ClassId;
            string sectionLetter = student.ClassSection?.SectionName ?? "A";

            try
            {
                var assignments = await _context.TeacherAssignments
                    .Include(ta => ta.Teacher)
                    .Include(ta => ta.Subject)
                    .Where(ta => ta.ClassId == classId && (ta.SectionLetter == sectionLetter || ta.SectionLetter == "All" || string.IsNullOrEmpty(ta.SectionLetter)))
                    .ToListAsync();

                var timetableSlots = await _context.TimetableSlots
                    .Include(ts => ts.Teacher)
                    .Include(ts => ts.Subject)
                    .Include(ts => ts.Header)
                    .Where(ts => ts.Header != null && ts.Header.ClassId == classId && (ts.Header.SectionId == student.SectionId || ts.Header.SectionId == 0))
                    .ToListAsync();

                var teacherMap = new Dictionary<int, ParentTeacherInfoDto>();

                foreach (var a in assignments)
                {
                    if (a.Teacher != null && !teacherMap.ContainsKey(a.Teacher.StaffId))
                    {
                        teacherMap[a.Teacher.StaffId] = new ParentTeacherInfoDto
                        {
                            TeacherId = a.Teacher.StaffId,
                            TeacherName = $"{a.Teacher.FirstName} {a.Teacher.LastName}".Trim(),
                            FirstName = a.Teacher.FirstName ?? "",
                            LastName = a.Teacher.LastName ?? "",
                            Designation = a.Teacher.Designation ?? (a.Role == "Class Teacher" ? "Class Teacher" : "Faculty"),
                            SubjectTaught = a.Subject?.SubjectName ?? a.Teacher.Department ?? "General",
                            SubjectCode = a.Subject?.SubjectCode ?? "",
                            Email = a.Teacher.Email ?? "",
                            Phone = a.Teacher.Phone ?? "",
                            IsClassTeacher = a.Role == "Class Teacher" || a.Teacher.IsClassTeacherEligible == true
                        };
                    }
                }

                foreach (var s in timetableSlots)
                {
                    if (s.Teacher != null && !teacherMap.ContainsKey(s.Teacher.StaffId))
                    {
                        teacherMap[s.Teacher.StaffId] = new ParentTeacherInfoDto
                        {
                            TeacherId = s.Teacher.StaffId,
                            TeacherName = $"{s.Teacher.FirstName} {s.Teacher.LastName}".Trim(),
                            FirstName = s.Teacher.FirstName ?? "",
                            LastName = s.Teacher.LastName ?? "",
                            Designation = s.Teacher.Designation ?? "Faculty",
                            SubjectTaught = s.Subject?.SubjectName ?? s.Teacher.Department ?? "General",
                            SubjectCode = s.Subject?.SubjectCode ?? "",
                            Email = s.Teacher.Email ?? "",
                            Phone = s.Teacher.Phone ?? "",
                            IsClassTeacher = false
                        };
                    }
                }

                if (teacherMap.Any())
                {
                    return teacherMap.Values.ToList();
                }

                var teachingStaff = await _context.Staff
                    .AsNoTracking()
                    .Where(s => s.IsActive == true && ((s.Designation != null && (s.Designation == "Teacher" || s.Designation.Contains("Teacher"))) || s.Department != "Transport"))
                    .Take(6)
                    .ToListAsync();

                return teachingStaff.Select(t => new ParentTeacherInfoDto
                {
                    TeacherId = t.StaffId,
                    TeacherName = $"{t.FirstName} {t.LastName}".Trim(),
                    FirstName = t.FirstName ?? "",
                    LastName = t.LastName ?? "",
                    Designation = t.Designation ?? "Faculty",
                    SubjectTaught = t.Department ?? "General",
                    SubjectCode = "",
                    Email = t.Email ?? "",
                    Phone = t.Phone ?? "",
                    IsClassTeacher = false
                }).ToList();
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetTeachers Exception: {ex.Message}");
                return new List<ParentTeacherInfoDto>();
            }
        }

        public async Task<ParentTransportInfoDto> GetTransportInfoAsync(int studentId)
        {
            var student = await GetStudentByIdAsync(studentId);
            if (student == null)
            {
                return new ParentTransportInfoDto { IsAssigned = false };
            }

            try
            {
                var assignment = await _context.StudentTransportAssignments
                    .Include(a => a.Route)
                    .Include(a => a.PickupPoint)
                    .Include(a => a.VehicleAssignment)
                        .ThenInclude(va => va.Vehicle)
                    .Include(a => a.VehicleAssignment)
                        .ThenInclude(va => va.Driver)
                    .FirstOrDefaultAsync(a => !a.IsDeleted && a.Status && 
                        ((a.StudentId.HasValue && a.StudentId.Value == studentId) ||
                         (!string.IsNullOrEmpty(student.AdmissionNumber) && a.AdmissionNo == student.AdmissionNumber)));

                if (assignment != null)
                {
                    return new ParentTransportInfoDto
                    {
                        IsAssigned = true,
                        RouteName = assignment.Route?.RouteName ?? "",
                        VehicleNumber = assignment.VehicleAssignment?.Vehicle?.VehicleNumber ?? "",
                        PickupPoint = assignment.PickupPoint?.PickupPointName ?? "",
                        PickupTime = assignment.PickupPoint != null ? assignment.PickupPoint.PickupTime.ToString(@"hh\:mm") : (assignment.VehicleAssignment?.MorningTripTime ?? ""),
                        DropTime = assignment.PickupPoint != null ? assignment.PickupPoint.DropTime.ToString(@"hh\:mm") : (assignment.VehicleAssignment?.EveningTripTime ?? ""),
                        DriverName = assignment.VehicleAssignment?.Driver?.DriverName ?? "",
                        DriverPhone = assignment.VehicleAssignment?.Driver?.MobileNumber ?? ""
                    };
                }

                if (!string.IsNullOrEmpty(student.AdmissionNumber))
                {
                    var adm = await _context.AdmissionApplications
                        .FirstOrDefaultAsync(a => !a.IsDeleted && a.AdmissionNo == student.AdmissionNumber && (a.TransportRequired == true || !string.IsNullOrEmpty(a.BusRoute)));
                    if (adm != null && (!string.IsNullOrEmpty(adm.BusRoute) || !string.IsNullOrEmpty(adm.PickupPoint)))
                    {
                        var route = await _context.TransportRoutes
                            .FirstOrDefaultAsync(r => !r.IsDeleted && (r.RouteName == adm.BusRoute || r.RouteCode == adm.BusRoute || r.RouteId.ToString() == adm.BusRoute));

                        PickupPoint? pickup = null;
                        if (route != null)
                        {
                            pickup = await _context.PickupPoints
                                .FirstOrDefaultAsync(p => !p.IsDeleted && p.RouteId == route.RouteId && (p.PickupPointName == adm.PickupPoint || p.Landmark == adm.PickupPoint));
                        }
                        if (pickup == null && !string.IsNullOrEmpty(adm.PickupPoint))
                        {
                            pickup = await _context.PickupPoints
                                .FirstOrDefaultAsync(p => !p.IsDeleted && (p.PickupPointName == adm.PickupPoint || p.Landmark == adm.PickupPoint));
                        }

                        TransportVehicleAssignment? vAssign = null;
                        if (route != null)
                        {
                            vAssign = await _context.TransportVehicleAssignments
                                .Include(va => va.Vehicle)
                                .Include(va => va.Driver)
                                .FirstOrDefaultAsync(va => !va.IsDeleted && va.Status && va.RouteId == route.RouteId);
                        }

                        return new ParentTransportInfoDto
                        {
                            IsAssigned = true,
                            RouteName = route?.RouteName ?? adm.BusRoute ?? "",
                            VehicleNumber = vAssign?.Vehicle?.VehicleNumber ?? "",
                            PickupPoint = pickup?.PickupPointName ?? adm.PickupPoint ?? "",
                            PickupTime = pickup != null ? pickup.PickupTime.ToString(@"hh\:mm") : (vAssign?.MorningTripTime ?? ""),
                            DropTime = pickup != null ? pickup.DropTime.ToString(@"hh\:mm") : (vAssign?.EveningTripTime ?? ""),
                            DriverName = vAssign?.Driver?.DriverName ?? "",
                            DriverPhone = vAssign?.Driver?.MobileNumber ?? ""
                        };
                    }
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetTransportInfo Exception: {ex.Message}");
            }

            return new ParentTransportInfoDto
            {
                IsAssigned = false,
                RouteName = "",
                VehicleNumber = "",
                PickupPoint = "",
                PickupTime = "",
                DropTime = "",
                DriverName = "",
                DriverPhone = ""
            };
        }

        public async Task<ParentHostelInfoDto> GetHostelInfoAsync(int studentId)
        {
            var student = await GetStudentByIdAsync(studentId);
            if (student == null)
            {
                return new ParentHostelInfoDto { IsAllocated = false };
            }

            try
            {
                var alloc = await _context.StudentBedAllocations
                    .Include(a => a.Hostel)
                    .Include(a => a.Room)
                    .FirstOrDefaultAsync(a => a.Status == "Active" && 
                        ((a.StudentId.HasValue && a.StudentId.Value == studentId) ||
                         (!string.IsNullOrEmpty(student.AdmissionNumber) && a.RegistrationNo == student.AdmissionNumber)));

                if (alloc != null)
                {
                    return new ParentHostelInfoDto
                    {
                        IsAllocated = true,
                        HostelName = alloc.Hostel?.HostelName ?? "",
                        BlockName = alloc.Hostel?.HostelType ?? alloc.Hostel?.HostelCode ?? "",
                        RoomNumber = alloc.Room?.RoomNumber ?? "",
                        BedNumber = alloc.BedNumber ?? "",
                        RoomType = alloc.Room?.FloorLevel ?? "",
                        WardenName = alloc.Hostel?.WardenName ?? "",
                        WardenPhone = alloc.Hostel?.PrimaryMobileNumber ?? ""
                    };
                }

                if (!string.IsNullOrEmpty(student.AdmissionNumber))
                {
                    var adm = await _context.AdmissionApplications
                        .FirstOrDefaultAsync(a => !a.IsDeleted && a.AdmissionNo == student.AdmissionNumber && (a.StudentType == "Residential" || !string.IsNullOrEmpty(a.HostelBlock)));
                    if (adm != null && (!string.IsNullOrEmpty(adm.HostelBlock) || !string.IsNullOrEmpty(adm.HostelRoom)))
                    {
                        var block = await _context.HostelBlocks
                            .FirstOrDefaultAsync(b => b.Status == "Active" && (b.HostelName == adm.HostelBlock || b.HostelCode == adm.HostelBlock || b.HostelType == adm.HostelBlock));

                        RoomMaster? room = null;
                        if (block != null && !string.IsNullOrEmpty(adm.HostelRoom))
                        {
                            room = await _context.RoomMasters
                                .FirstOrDefaultAsync(r => r.HostelId == block.HostelId && r.RoomNumber == adm.HostelRoom);
                        }

                        return new ParentHostelInfoDto
                        {
                            IsAllocated = true,
                            HostelName = block?.HostelName ?? adm.HostelBlock ?? "",
                            BlockName = block?.HostelType ?? block?.HostelCode ?? "",
                            RoomNumber = room?.RoomNumber ?? adm.HostelRoom ?? "",
                            BedNumber = adm.AvailableBed ?? adm.AllocatedBedId ?? "",
                            RoomType = room?.FloorLevel ?? adm.FloorLevel ?? "",
                            WardenName = block?.WardenName ?? "",
                            WardenPhone = block?.PrimaryMobileNumber ?? ""
                        };
                    }
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetHostelInfo Exception: {ex.Message}");
            }

            return new ParentHostelInfoDto
            {
                IsAllocated = false,
                HostelName = "",
                BlockName = "",
                RoomNumber = "",
                BedNumber = "",
                RoomType = "",
                WardenName = "",
                WardenPhone = ""
            };
        }

        public async Task<List<ParentEventItemDto>> GetUpcomingEventsAsync()
        {
            try
            {
                var today = DateTime.UtcNow.Date;
                var events = await _context.SchoolEvents
                    .Where(e => e.StartDate >= today)
                    .OrderBy(e => e.StartDate)
                    .Take(5)
                    .ToListAsync();

                if (events.Any())
                {
                    return events.Select(e => new ParentEventItemDto
                    {
                        Id = $"SE-{e.EventId}",
                        Title = e.Title ?? "School Event",
                        Category = e.Category ?? "Event",
                        Date = e.StartDate.ToString("yyyy-MM-dd"),
                        Type = "Event"
                    }).ToList();
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetUpcomingEvents Exception: {ex.Message}");
            }

            return new List<ParentEventItemDto>();
        }

        public async Task<List<ParentCommunicationDto>> GetCommunicationsAsync()
        {
            try
            {
                var circulars = await _context.Circulars
                    .AsNoTracking()
                    .Where(c =>
                        (c.Category == null || (c.Category.ToUpper() != "HEALTH" && c.Category.ToUpper() != "FACULTY" && c.Category.ToUpper() != "WORKSHOP" && c.Category.ToUpper() != "ASSESSMENT")) &&
                        (c.Category != null && (c.Category.ToUpper() == "URGENT" || c.Category.ToUpper() == "HOLIDAY") ||
                         c.TargetAudience == null || c.TargetAudience == "" ||
                         c.TargetAudience.ToUpper() == "ALL" || c.TargetAudience.ToUpper() == "ALL AUDIENCES" ||
                         c.TargetAudience.ToUpper() == "GENERAL" || c.TargetAudience.ToUpper() == "EVERYONE" ||
                         c.TargetAudience.ToUpper().Contains("PARENT") || c.TargetAudience.ToUpper().Contains("STUDENT")))
                    .OrderByDescending(c => c.CreatedDate)
                    .Take(20)
                    .ToListAsync();

                if (circulars.Any())
                {
                    return circulars.Select(c => new ParentCommunicationDto
                    {
                        Id = $"ANN-{c.CircularId}",
                        Title = c.Title ?? "Announcement",
                        Content = c.Content ?? "",
                        TargetAudience = c.TargetAudience ?? "ALL",
                        Category = c.Category ?? "NOTICE",
                        Date = c.CreatedDate.ToString("yyyy-MM-dd"),
                        Time = c.CreatedDate.ToString("hh:mm tt"),
                        Author = c.Author ?? "School Administration",
                        IsPinned = c.IsPinned,
                        RecipientsCount = c.DeliveredCount,
                        DeliveryChannels = "Sent via System Notification"
                    }).ToList();
                }
            }
            catch (Exception ex)
            {
                System.Console.WriteLine($"[ParentRepository] GetCommunications Exception: {ex.Message}");
            }

            return new List<ParentCommunicationDto>();
        }
    }
}
