namespace SMS.Api.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Authorization;
using SMS.Api.Data;
using SMS.Api.Dtos;
using SMS.Api.Models;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

[ApiController]
[Route("api/librarian-attendance")]
[Route("api/library/librarian-attendance")]
[Authorize]
[Tags("Librarian Attendance Management")]
public class LibrarianAttendanceController : ControllerBase
{
    private readonly AppDbContext _context;

    public LibrarianAttendanceController(AppDbContext context)
    {
        _context = context;
    }

    private static bool _tableEnsured = false;

    private async Task EnsureDefaultAttendanceLogsAsync()
    {
        if (_tableEnsured) return;
        try
        {
            var createSql = @"
CREATE TABLE IF NOT EXISTS `librarian_attendances` (
  `AttendanceId` INT NOT NULL AUTO_INCREMENT,
  `Date` DATETIME(6) NOT NULL,
  `StaffName` VARCHAR(255) NOT NULL,
  `EmployeeCode` VARCHAR(100) NOT NULL DEFAULT '',
  `ShiftDetails` VARCHAR(255) NULL,
  `CheckInTime` VARCHAR(50) NULL,
  `CheckOutTime` VARCHAR(50) NULL,
  `TotalHours` DOUBLE NOT NULL DEFAULT 0,
  `Status` VARCHAR(50) NOT NULL DEFAULT '',
  `DutyRemarks` LONGTEXT NULL,
  PRIMARY KEY (`AttendanceId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;";
            await _context.Database.ExecuteSqlRawAsync(createSql);
            _tableEnsured = true;
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[LibrarianAttendance] Table ensure notice: {ex.Message}");
        }
    }

    [HttpGet]
    [RequirePermission("library.operations.timetable_attendance.view")]
    public async Task<IActionResult> GetLibrarianAttendance(
        [FromQuery] string? view = "daily",
        [FromQuery] string? date = null,
        [FromQuery] string? month = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50)
    {
        await EnsureDefaultAttendanceLogsAsync();

        var query = _context.LibrarianAttendances.AsNoTracking().AsQueryable();

        string viewMode = (view ?? "daily").ToLower().Trim();

        if (viewMode == "daily")
        {
            if (!string.IsNullOrWhiteSpace(date) && DateTime.TryParse(date, out var parsedDate))
            {
                query = query.Where(a => a.Date.Date == parsedDate.Date);
            }
        }
        else if (viewMode == "weekly")
        {
            DateTime refDate = DateTime.Today;
            if (!string.IsNullOrWhiteSpace(date) && DateTime.TryParse(date, out var parsedDate))
            {
                refDate = parsedDate.Date;
            }
            DateTime startDate = refDate.AddDays(-7);
            DateTime endDate = refDate.AddDays(1);
            query = query.Where(a => a.Date.Date >= startDate && a.Date.Date <= endDate);
        }
        else if (viewMode == "monthly")
        {
            if (!string.IsNullOrWhiteSpace(month) && DateTime.TryParse(month + "-01", out var parsedMonth))
            {
                query = query.Where(a => a.Date.Year == parsedMonth.Year && a.Date.Month == parsedMonth.Month);
            }
            else if (!string.IsNullOrWhiteSpace(date) && DateTime.TryParse(date, out var parsedDate))
            {
                query = query.Where(a => a.Date.Year == parsedDate.Year && a.Date.Month == parsedDate.Month);
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            string s = search.Trim().ToLower();
            query = query.Where(a => a.StaffName.ToLower().Contains(s) || a.EmployeeCode.ToLower().Contains(s) || a.Status.ToLower().Contains(s));
        }

        var dbLogs = await query.OrderByDescending(a => a.Date).ThenByDescending(a => a.AttendanceId).ToListAsync();

        var dataList = dbLogs.Select(a => new LibrarianAttendanceDto
        {
            Id = $"ATT-LIB-{a.AttendanceId}",
            AttendanceId = a.AttendanceId,
            Date = a.Date.ToString("yyyy-MM-dd"),
            StaffId = a.EmployeeCode,
            StaffName = a.StaffName,
            Role = "Librarian",
            Shift = a.ShiftDetails,
            CheckInTime = a.CheckInTime,
            CheckOutTime = a.CheckOutTime ?? "",
            TotalHours = a.TotalHours,
            WorkingHours = string.IsNullOrWhiteSpace(a.CheckOutTime) ? "--" : $"{a.TotalHours:F1} Hours",
            Status = a.Status,
            DutyRemarks = a.DutyRemarks ?? ""
        }).ToList();

        int presentCount = dbLogs.Count(a => a.Status.Equals("Present", StringComparison.OrdinalIgnoreCase) || a.Status.Equals("Late", StringComparison.OrdinalIgnoreCase));
        int lateCount = dbLogs.Count(a => a.Status.Equals("Late", StringComparison.OrdinalIgnoreCase));
        int leaveCount = dbLogs.Count(a => a.Status.Equals("On Leave", StringComparison.OrdinalIgnoreCase) || a.Status.Equals("Absent", StringComparison.OrdinalIgnoreCase));

        return Ok(new
        {
            success = true,
            summary = new
            {
                present = presentCount,
                late = lateCount,
                onLeave = leaveCount
            },
            totalCount = dataList.Count,
            data = dataList
        });
    }

    [HttpPost]
    [RequirePermission("library.operations.timetable_attendance.create")]
    public async Task<IActionResult> LogAttendance([FromBody] CreateLibrarianAttendanceDto dto)
    {
        await EnsureDefaultAttendanceLogsAsync();
        if (dto == null) return BadRequest(new { success = false, message = "Invalid attendance payload." });

        string staffName = !string.IsNullOrWhiteSpace(dto.StaffName) ? dto.StaffName.Trim() : (User?.Identity?.Name ?? "Staff");
        string empCode = !string.IsNullOrWhiteSpace(dto.StaffId) ? dto.StaffId.Trim() : (!string.IsNullOrWhiteSpace(dto.EmployeeCode) ? dto.EmployeeCode.Trim() : "");
        DateTime attDate = DateTime.TryParse(dto.Date, out var pDate) ? pDate.Date : DateTime.UtcNow.Date;

        // Check if attendance record already exists for staff on this date
        var existing = !string.IsNullOrWhiteSpace(empCode)
            ? await _context.LibrarianAttendances.FirstOrDefaultAsync(a => a.EmployeeCode.ToLower() == empCode.ToLower() && a.Date.Date == attDate.Date)
            : null;

        if (existing != null)
        {
            if (!string.IsNullOrWhiteSpace(dto.CheckInTime)) existing.CheckInTime = dto.CheckInTime.Trim();
            if (!string.IsNullOrWhiteSpace(dto.CheckOutTime)) existing.CheckOutTime = dto.CheckOutTime.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Status)) existing.Status = dto.Status.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Remarks)) existing.DutyRemarks = dto.Remarks;
            else if (!string.IsNullOrWhiteSpace(dto.DutyRemarks)) existing.DutyRemarks = dto.DutyRemarks;

            await _context.SaveChangesAsync();

            var updatedDto = new LibrarianAttendanceDto
            {
                Id = $"ATT-LIB-{existing.AttendanceId}",
                AttendanceId = existing.AttendanceId,
                Date = existing.Date.ToString("yyyy-MM-dd"),
                StaffId = existing.EmployeeCode,
                StaffName = existing.StaffName,
                Role = "Librarian",
                Shift = existing.ShiftDetails,
                CheckInTime = existing.CheckInTime,
                CheckOutTime = existing.CheckOutTime ?? "",
                TotalHours = existing.TotalHours,
                WorkingHours = string.IsNullOrWhiteSpace(existing.CheckOutTime) ? "--" : $"{existing.TotalHours:F1} Hours",
                Status = existing.Status,
                DutyRemarks = existing.DutyRemarks ?? ""
            };

            return Ok(new { success = true, message = "Librarian shift updated successfully.", data = updatedDto });
        }

        var entity = new LibrarianAttendance
        {
            Date = attDate,
            StaffName = staffName,
            EmployeeCode = empCode,
            ShiftDetails = !string.IsNullOrWhiteSpace(dto.Shift) ? dto.Shift.Trim() : (!string.IsNullOrWhiteSpace(dto.ShiftDetails) ? dto.ShiftDetails.Trim() : ""),
            CheckInTime = !string.IsNullOrWhiteSpace(dto.CheckInTime) ? dto.CheckInTime.Trim() : DateTime.Now.ToString("hh:mm tt"),
            CheckOutTime = !string.IsNullOrWhiteSpace(dto.CheckOutTime) ? dto.CheckOutTime.Trim() : null,
            TotalHours = dto.TotalHours > 0 ? dto.TotalHours : 0,
            Status = !string.IsNullOrWhiteSpace(dto.Status) ? dto.Status.Trim() : "Present",
            DutyRemarks = dto.Remarks ?? dto.DutyRemarks ?? ""
        };

        await _context.LibrarianAttendances.AddAsync(entity);
        await _context.SaveChangesAsync();

        var resultDto = new LibrarianAttendanceDto
        {
            Id = $"ATT-LIB-{entity.AttendanceId}",
            AttendanceId = entity.AttendanceId,
            Date = entity.Date.ToString("yyyy-MM-dd"),
            StaffId = entity.EmployeeCode,
            StaffName = entity.StaffName,
            Role = "Librarian",
            Shift = entity.ShiftDetails,
            CheckInTime = entity.CheckInTime,
            CheckOutTime = entity.CheckOutTime ?? "",
            TotalHours = entity.TotalHours,
            WorkingHours = string.IsNullOrWhiteSpace(entity.CheckOutTime) ? "--" : $"{entity.TotalHours:F1} Hours",
            Status = entity.Status,
            DutyRemarks = entity.DutyRemarks ?? ""
        };

        return Ok(new { success = true, message = "Librarian check-in recorded successfully.", data = resultDto });
    }

    [HttpPut("{id}")]
    [RequirePermission("library.operations.timetable_attendance.edit")]
    public async Task<IActionResult> UpdateAttendance(string id, [FromBody] CreateLibrarianAttendanceDto dto)
    {
        await EnsureDefaultAttendanceLogsAsync();
        if (dto == null) return BadRequest(new { success = false, message = "Invalid attendance update payload." });

        int numId = 0;
        if (int.TryParse(id, out var parsed)) numId = parsed;
        else if (id.StartsWith("ATT-LIB-") && int.TryParse(id.Replace("ATT-LIB-", ""), out var parsedLib)) numId = parsedLib;

        LibrarianAttendance? item = null;

        if (numId > 0)
        {
            item = await _context.LibrarianAttendances.FindAsync(numId);
        }

        if (item == null)
        {
            string staffCode = !string.IsNullOrWhiteSpace(dto.StaffId) ? dto.StaffId.Trim() : (!string.IsNullOrWhiteSpace(dto.EmployeeCode) ? dto.EmployeeCode.Trim() : "");
            DateTime targetDate = DateTime.TryParse(dto.Date, out var d) ? d.Date : DateTime.UtcNow.Date;

            if (!string.IsNullOrWhiteSpace(staffCode))
            {
                item = await _context.LibrarianAttendances
                    .FirstOrDefaultAsync(a => a.EmployeeCode.ToLower() == staffCode.ToLower() && a.Date.Date == targetDate.Date);
            }
        }

        if (item == null) return NotFound(new { success = false, message = "Attendance record not found." });

        if (!string.IsNullOrWhiteSpace(dto.StaffName)) item.StaffName = dto.StaffName.Trim();
        if (!string.IsNullOrWhiteSpace(dto.CheckInTime)) item.CheckInTime = dto.CheckInTime.Trim();
        if (!string.IsNullOrWhiteSpace(dto.CheckOutTime)) item.CheckOutTime = dto.CheckOutTime.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Status)) item.Status = dto.Status.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Remarks)) item.DutyRemarks = dto.Remarks.Trim();
        else if (!string.IsNullOrWhiteSpace(dto.DutyRemarks)) item.DutyRemarks = dto.DutyRemarks.Trim();

        await _context.SaveChangesAsync();

        var resultDto = new LibrarianAttendanceDto
        {
            Id = $"ATT-LIB-{item.AttendanceId}",
            AttendanceId = item.AttendanceId,
            Date = item.Date.ToString("yyyy-MM-dd"),
            StaffId = item.EmployeeCode,
            StaffName = item.StaffName,
            Role = "Librarian",
            Shift = item.ShiftDetails,
            CheckInTime = item.CheckInTime,
            CheckOutTime = item.CheckOutTime ?? "",
            TotalHours = item.TotalHours,
            WorkingHours = string.IsNullOrWhiteSpace(item.CheckOutTime) ? "--" : $"{item.TotalHours:F1} Hours",
            Status = item.Status,
            DutyRemarks = item.DutyRemarks ?? ""
        };

        return Ok(new { success = true, message = "Librarian check-out / shift updated successfully.", data = resultDto });
    }

    [HttpDelete("{id}")]
    [RequirePermission("library.operations.timetable_attendance.delete")]
    public async Task<IActionResult> DeleteAttendance(string id)
    {
        await EnsureDefaultAttendanceLogsAsync();
        int numId = 0;
        if (int.TryParse(id, out var parsed)) numId = parsed;
        else if (id.StartsWith("ATT-LIB-") && int.TryParse(id.Replace("ATT-LIB-", ""), out var parsedLib)) numId = parsedLib;

        if (numId > 0)
        {
            var item = await _context.LibrarianAttendances.FindAsync(numId);
            if (item != null)
            {
                _context.LibrarianAttendances.Remove(item);
                await _context.SaveChangesAsync();
            }
        }

        return Ok(new { success = true, message = "Attendance record deleted." });
    }
}
