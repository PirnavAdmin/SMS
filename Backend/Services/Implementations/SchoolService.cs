namespace SMS.Api.Services.Implementations;

using SMS.Api.Dtos;
using SMS.Api.Dtos.AcademicManagement;
using SMS.Api.Dtos.FinanceManagement;
using SMS.Api.Exceptions;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Repositories.Interfaces;
using SMS.Api.Services.Interfaces;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Backend.Helpers;

public class SchoolService : ISchoolService
{
	private readonly ISchoolRepository _schoolRepository;
	private readonly Data.AppDbContext _context;
	private readonly IEmailNotificationService _emailNotificationService;
	private readonly SMS.Api.Services.Interfaces.Settings.ISettingsService _settingsService;

	public SchoolService(
		ISchoolRepository schoolRepository,
		Data.AppDbContext context,
		IEmailNotificationService emailNotificationService,
		SMS.Api.Services.Interfaces.Settings.ISettingsService settingsService)
	{
		_schoolRepository = schoolRepository;
		_context = context;
		_emailNotificationService = emailNotificationService;
		_settingsService = settingsService;
	}

	// --- DEPARTMENTS ---
	public async Task<List<DepartmentDto>> GetAllDepartmentsAsync(string? search)
	{
		var list = await _schoolRepository.GetAllDepartmentsAsync(search);
		return list.Select(MapToDepartmentDto).ToList();
	}

	public async Task<DepartmentDto> GetDepartmentByIdAsync(int id)
	{
		var dept = await _schoolRepository.GetDepartmentByIdAsync(id)
			?? throw new NotFoundException($"Department with ID '{id}' not found.");
		return MapToDepartmentDto(dept);
	}

	public async Task<DepartmentDto> GetDepartmentByIdAsync(string idOrCode)
	{
		var dept = await _schoolRepository.GetDepartmentByIdOrCodeAsync(idOrCode)
			?? throw new NotFoundException($"Department '{idOrCode}' not found.");
		return MapToDepartmentDto(dept);
	}

	public async Task<List<DepartmentDropdownDto>> GetActiveDepartmentsDropdownAsync(string? search)
	{
		var list = await _schoolRepository.GetActiveDepartmentsDropdownAsync(search);
		return list.Select(d => new DepartmentDropdownDto
		{
			DepartmentId = d.DepartmentId,
			DepartmentName = d.DepartmentName,
			DepartmentCode = d.DepartmentCode,
			Category = d.Category ?? "Teaching"
		}).ToList();
	}

	public async Task<List<SubjectDto>> GetSubjectsByDepartmentIdAsync(int departmentId)
	{
		var dept = await _schoolRepository.GetDepartmentByIdAsync(departmentId)
			?? throw new NotFoundException($"Department with ID '{departmentId}' not found.");

		var subjects = await _schoolRepository.GetSubjectsByDepartmentIdAsync(departmentId);
		return subjects.Select(MapToSubjectDto).ToList();
	}

	public async Task<List<SubjectDto>> GetSubjectsByDepartmentIdAsync(string idOrCode)
	{
		var dept = await _schoolRepository.GetDepartmentByIdOrCodeAsync(idOrCode)
			?? throw new NotFoundException($"Department '{idOrCode}' not found.");

		var subjects = await _schoolRepository.GetSubjectsByDepartmentIdAsync(dept.DepartmentId);
		return subjects.Select(MapToSubjectDto).ToList();
	}

	public async Task<DepartmentDto> CreateDepartmentAsync(CreateDepartmentDto dto)
	{
		if (string.IsNullOrWhiteSpace(dto.DepartmentName))
			throw new InvalidOperationException("Department name is required.");

		var deptName = dto.DepartmentName.Trim();
		var deptCode = !string.IsNullOrWhiteSpace(dto.DepartmentCode)
			? dto.DepartmentCode.Trim()
			: $"DEPT-{deptName.Substring(0, Math.Min(4, deptName.Length)).ToUpper()}";

		// 1. Check if department with exact code or name already exists
		var existingByCode = await _schoolRepository.GetDepartmentByIdOrCodeAsync(deptCode);
		if (existingByCode != null)
		{
			if (string.Equals(existingByCode.DepartmentName, deptName, StringComparison.OrdinalIgnoreCase))
			{
				return MapToDepartmentDto(existingByCode);
			}

			// Same code but different name -> auto-generate unique suffix
			int counter = 2;
			var uniqueCode = $"{deptCode}-{counter}";
			while (await _schoolRepository.GetDepartmentByIdOrCodeAsync(uniqueCode) != null)
			{
				counter++;
				uniqueCode = $"{deptCode}-{counter}";
			}
			deptCode = uniqueCode;
		}

		var existingByName = await _schoolRepository.GetDepartmentByIdOrCodeAsync(deptName);
		if (existingByName != null)
		{
			return MapToDepartmentDto(existingByName);
		}

		var dept = new Department
		{
			DepartmentName = deptName,
			DepartmentCode = deptCode,
			Description = dto.Description?.Trim(),
			Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim(),
			HeadOfDepartment = dto.HeadOfDepartment?.Trim(),
			Category = string.IsNullOrWhiteSpace(dto.Category) ? "Teaching" : dto.Category.Trim(),
			CreatedDate = System.DateTime.UtcNow
		};

		try
		{
			await _schoolRepository.AddDepartmentAsync(dept);
			await _schoolRepository.SaveChangesAsync();
			return MapToDepartmentDto(dept);
		}
		catch (Microsoft.EntityFrameworkCore.DbUpdateException)
		{
			// In case of a concurrent race condition, recover gracefully with existing record
			var fallback = await _schoolRepository.GetDepartmentByIdOrCodeAsync(deptCode)
				?? await _schoolRepository.GetDepartmentByIdOrCodeAsync(deptName);
			if (fallback != null)
			{
				return MapToDepartmentDto(fallback);
			}
			throw;
		}
	}

	public async Task<DepartmentDto> UpdateDepartmentAsync(int id, CreateDepartmentDto dto)
	{
		var dept = await _schoolRepository.GetDepartmentByIdAsync(id)
			?? throw new NotFoundException($"Department with ID '{id}' not found.");

		if (string.IsNullOrWhiteSpace(dto.DepartmentName))
			throw new InvalidOperationException("Department name is required.");

		dept.DepartmentName = dto.DepartmentName.Trim();
		dept.DepartmentCode = dto.DepartmentCode?.Trim();
		dept.Description = dto.Description?.Trim();
		dept.Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim();
		dept.HeadOfDepartment = dto.HeadOfDepartment?.Trim();
		dept.Category = string.IsNullOrWhiteSpace(dto.Category) ? (dept.Category ?? "Teaching") : dto.Category.Trim();

		await _schoolRepository.SaveChangesAsync();
		return MapToDepartmentDto(dept);
	}

	public async Task<DepartmentDto> UpdateDepartmentAsync(string idOrCode, CreateDepartmentDto dto)
	{
		var dept = await _schoolRepository.GetDepartmentByIdOrCodeAsync(idOrCode)
			?? throw new NotFoundException($"Department '{idOrCode}' not found.");

		if (string.IsNullOrWhiteSpace(dto.DepartmentName))
			throw new InvalidOperationException("Department name is required.");

		dept.DepartmentName = dto.DepartmentName.Trim();
		dept.DepartmentCode = dto.DepartmentCode?.Trim();
		dept.Description = dto.Description?.Trim();
		dept.Status = string.IsNullOrWhiteSpace(dto.Status) ? "Active" : dto.Status.Trim();
		dept.HeadOfDepartment = dto.HeadOfDepartment?.Trim();
		dept.Category = string.IsNullOrWhiteSpace(dto.Category) ? (dept.Category ?? "Teaching") : dto.Category.Trim();

		await _schoolRepository.SaveChangesAsync();
		return MapToDepartmentDto(dept);
	}

	public async Task<bool> DeleteDepartmentAsync(int id)
	{
		var dept = await _schoolRepository.GetDepartmentByIdAsync(id)
			?? throw new NotFoundException($"Department with ID '{id}' not found.");

		bool hasSubjects = await _schoolRepository.DepartmentHasSubjectsAsync(id);
		if (hasSubjects)
		{
			throw new InvalidOperationException("Cannot delete department because subjects are currently assigned to it. Move or delete its subjects first.");
		}

		_schoolRepository.RemoveDepartment(dept);
		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	public async Task<bool> DeleteDepartmentAsync(string idOrCode)
	{
		var dept = await _schoolRepository.GetDepartmentByIdOrCodeAsync(idOrCode)
			?? throw new NotFoundException($"Department '{idOrCode}' not found.");

		bool hasSubjects = await _schoolRepository.DepartmentHasSubjectsAsync(dept.DepartmentId);
		if (hasSubjects)
		{
			throw new InvalidOperationException("Cannot delete department because subjects are currently assigned to it. Move or delete its subjects first.");
		}

		_schoolRepository.RemoveDepartment(dept);
		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	private static DepartmentDto MapToDepartmentDto(Department d) => new()
	{
		DepartmentId = d.DepartmentId,
		DepartmentName = d.DepartmentName,
		DepartmentCode = d.DepartmentCode,
		Description = d.Description,
		Status = d.Status,
		HeadOfDepartment = d.HeadOfDepartment,
		Category = d.Category ?? "Teaching",
		CreatedDate = d.CreatedDate,
		NumberOfSubjects = d.Subjects?.Count ?? 0
	};

	// --- DESIGNATIONS ---
	public async Task<List<DesignationMasterDto>> GetAllDesignationsAsync(string? search)
	{
		var query = _context.DesignationMasters.AsNoTracking().AsQueryable();
		if (!string.IsNullOrWhiteSpace(search))
		{
			query = query.Where(d => d.DesignationName.Contains(search) || d.EmployeeCategory.Contains(search));
		}
		var list = await query.OrderBy(d => d.DesignationName).ToListAsync();
		return list.Select(d => new DesignationMasterDto
		{
			Id = d.Id,
			DesignationName = d.DesignationName,
			EmployeeCategory = d.EmployeeCategory,
			Status = d.Status
		}).ToList();
	}

	public async Task<DesignationMasterDto> GetDesignationByIdAsync(int id)
	{
		var d = await _context.DesignationMasters.FindAsync(id)
			?? throw new NotFoundException($"Designation with ID '{id}' not found.");
		return new DesignationMasterDto
		{
			Id = d.Id,
			DesignationName = d.DesignationName,
			EmployeeCategory = d.EmployeeCategory,
			Status = d.Status
		};
	}

	public async Task<DesignationMasterDto> CreateDesignationAsync(CreateDesignationMasterDto dto)
	{
		if (string.IsNullOrWhiteSpace(dto.DesignationName))
			throw new InvalidOperationException("Designation name is required.");

		var isDuplicate = await _context.DesignationMasters.AnyAsync(d => d.DesignationName.ToLower() == dto.DesignationName.ToLower().Trim());
		if (isDuplicate)
			throw new InvalidOperationException($"Designation '{dto.DesignationName}' already exists.");

		var designation = new SMS.Api.Models.AcademicManagement.DesignationMaster
		{
			DesignationName = dto.DesignationName.Trim(),
			EmployeeCategory = dto.EmployeeCategory,
			Status = dto.Status,
			CreatedDate = DateTime.UtcNow
		};

		await _context.DesignationMasters.AddAsync(designation);
		await _context.SaveChangesAsync();

		return new DesignationMasterDto
		{
			Id = designation.Id,
			DesignationName = designation.DesignationName,
			EmployeeCategory = designation.EmployeeCategory,
			Status = designation.Status
		};
	}

	public async Task<DesignationMasterDto> UpdateDesignationAsync(int id, CreateDesignationMasterDto dto)
	{
		if (string.IsNullOrWhiteSpace(dto.DesignationName))
			throw new InvalidOperationException("Designation name is required.");

		var designation = await _context.DesignationMasters.FindAsync(id)
			?? throw new NotFoundException($"Designation with ID '{id}' not found.");

		var isDuplicate = await _context.DesignationMasters.AnyAsync(d => d.Id != id && d.DesignationName.ToLower() == dto.DesignationName.ToLower().Trim());
		if (isDuplicate)
			throw new InvalidOperationException($"Another designation with name '{dto.DesignationName}' already exists.");

		designation.DesignationName = dto.DesignationName.Trim();
		designation.EmployeeCategory = dto.EmployeeCategory;
		designation.Status = dto.Status;

		await _context.SaveChangesAsync();

		return new DesignationMasterDto
		{
			Id = designation.Id,
			DesignationName = designation.DesignationName,
			EmployeeCategory = designation.EmployeeCategory,
			Status = designation.Status
		};
	}

	public async Task<bool> DeleteDesignationAsync(int id)
	{
		var designation = await _context.DesignationMasters.FindAsync(id)
			?? throw new NotFoundException($"Designation with ID '{id}' not found.");

		// Verify if designation is currently referenced by active staff records
		var hasStaff = await _context.Staff.AnyAsync(s => s.Designation != null && s.Designation.ToLower() == designation.DesignationName.ToLower());
		if (hasStaff)
		{
			throw new InvalidOperationException("Cannot delete designation because staff members are currently assigned to it.");
		}

		_context.DesignationMasters.Remove(designation);
		await _context.SaveChangesAsync();
		return true;
	}

	// --- SUBJECTS ---
	public async Task<List<SubjectDto>> GetAllSubjectsAsync(string? search)
	{
		var list = await _schoolRepository.GetAllSubjectsAsync(search);
		return list.Select(s => MapToSubjectDto(s)).ToList();
	}

	public async Task<SubjectDto> GetSubjectByIdAsync(int id)
	{
		var subject = await _schoolRepository.GetSubjectByIdAsync(id)
			?? throw new NotFoundException($"Subject with ID '{id}' not found.");
		return MapToSubjectDto(subject);
	}

	public async Task<List<SubjectDropdownDto>> GetSubjectsDropdownAsync(string? search)
	{
		var list = await _schoolRepository.GetAllSubjectsAsync(search);
		return list.Select(s => new SubjectDropdownDto
		{
			SubjectId = s.SubjectId,
			SubjectCode = s.SubjectCode ?? "",
			SubjectName = s.SubjectName ?? "",
			DepartmentId = s.DepartmentId,
			DepartmentName = s.Department?.DepartmentName ?? string.Empty
		}).ToList();
	}

	public async Task<SubjectDto> CreateSubjectAsync(CreateSubjectDto dto)
	{
		if (dto.DepartmentId <= 0)
		{
			var activeDepts = await _schoolRepository.GetActiveDepartmentsDropdownAsync(null);
			if (activeDepts.Count > 0)
			{
				dto.DepartmentId = activeDepts[0].DepartmentId;
			}
			else
			{
				var defaultDept = new Department 
				{ 
					DepartmentName = "General", 
					DepartmentCode = "DEPT-GEN", 
					Description = "General Academic Department", 
					Status = "Active",
					CreatedDate = System.DateTime.UtcNow
				};
				await _schoolRepository.AddDepartmentAsync(defaultDept);
				await _schoolRepository.SaveChangesAsync();
				dto.DepartmentId = defaultDept.DepartmentId;
			}
		}

		var dept = await _schoolRepository.GetDepartmentByIdAsync(dto.DepartmentId)
			?? throw new InvalidOperationException($"Department with ID '{dto.DepartmentId}' does not exist.");

		if (dept.Status != "Active")
			throw new InvalidOperationException("Subjects can only be assigned to active departments.");

		string effectiveCode = string.IsNullOrWhiteSpace(dto.SubjectCode)
			? (string.IsNullOrWhiteSpace(dto.CourseCode) ? dto.SubjectName : dto.CourseCode)
			: dto.SubjectCode;

		var subject = new Subject
		{
			SubjectCode = effectiveCode,
			SubjectName = dto.SubjectName.Trim(),
			CourseCode = string.IsNullOrWhiteSpace(dto.CourseCode) ? effectiveCode : dto.CourseCode.Trim(),
			DepartmentId = dto.DepartmentId
		};

		await _schoolRepository.AddSubjectAsync(subject);
		await _schoolRepository.SaveChangesAsync();

		var createdSubject = await _schoolRepository.GetSubjectByIdAsync(subject.SubjectId);
		return MapToSubjectDto(createdSubject ?? subject);
	}

	public async Task<SubjectDto> UpdateSubjectAsync(int id, CreateSubjectDto dto)
	{
		var subject = await _schoolRepository.GetSubjectByIdAsync(id)
			?? throw new NotFoundException($"Subject with ID '{id}' not found.");

		if (dto.DepartmentId <= 0)
		{
			dto.DepartmentId = subject.DepartmentId;
		}

		var dept = await _schoolRepository.GetDepartmentByIdAsync(dto.DepartmentId)
			?? throw new InvalidOperationException($"Department with ID '{dto.DepartmentId}' does not exist.");

		if (dept.Status != "Active")
			throw new InvalidOperationException("Subjects can only be assigned to active departments.");

		string effectiveCode = string.IsNullOrWhiteSpace(dto.SubjectCode)
			? (string.IsNullOrWhiteSpace(dto.CourseCode) ? dto.SubjectName : dto.CourseCode)
			: dto.SubjectCode;

		subject.SubjectCode = effectiveCode;
		subject.SubjectName = dto.SubjectName.Trim();
		subject.CourseCode = dto.CourseCode?.Trim() ?? string.Empty;
		subject.DepartmentId = dto.DepartmentId;

		await _schoolRepository.SaveChangesAsync();

		var updatedSubject = await _schoolRepository.GetSubjectByIdAsync(subject.SubjectId);
		return MapToSubjectDto(updatedSubject ?? subject);
	}

	public async Task<bool> DeleteSubjectAsync(int id)
	{
		var subject = await _schoolRepository.GetSubjectByIdAsync(id)
			?? throw new NotFoundException($"Subject with ID '{id}' not found.");

		_schoolRepository.RemoveSubject(subject);
		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	private static SubjectDto MapToSubjectDto(Subject s) => new()
	{
		SubjectId = s.SubjectId,
		SubjectCode = s.SubjectCode ?? "",
		SubjectName = s.SubjectName ?? "",
		CourseCode = s.CourseCode ?? "",
		DepartmentId = s.DepartmentId,
		DepartmentName = s.Department?.DepartmentName ?? string.Empty,
		DepartmentCode = s.Department?.DepartmentCode
	};

	// --- ACADEMIC CLASSES ---
	public async Task<List<ClassGradeResponseDto>> GetAllClassesAsync()
	{
		var classes = await _schoolRepository.GetAllClassGradesAsync();
		return classes.Select(c => MapToClassGradeResponseDto(c)).ToList();
	}

	public async Task<ClassGradeResponseDto> GetClassByIdAsync(int id)
	{
		var cls = await _schoolRepository.GetClassGradeByIdAsync(id)
			?? throw new NotFoundException($"Class Grade with ID '{id}' not found.");
		return MapToClassGradeResponseDto(cls);
	}

	public async Task<bool> CreateClassGradeAsync(CreateClassGradeDto dto)
	{
		var newClass = new ClassGrade { ClassName = !string.IsNullOrEmpty(dto.Name) ? dto.Name : dto.ClassName };
		await _schoolRepository.AddClassGradeAsync(newClass);
		await _schoolRepository.SaveChangesAsync();

		// BUG-002 FIX: Resolve default active department for auto-created subjects
		var defaultDept = await _context.Departments.FirstOrDefaultAsync(d => d.Status == "Active");
		int safeDeptId = defaultDept?.DepartmentId ?? 1;

		// Handle Subjects mapping
		var subjectIds = new List<int>();
		if (dto.Subjects != null && dto.Subjects.Any())
		{
			foreach (var subName in dto.Subjects)
			{
				var sub = await _context.Subjects.FirstOrDefaultAsync(s => s.SubjectName == subName);
				if (sub == null)
				{
					// Dynamically create the subject if not found with safe DepartmentId
					sub = new Subject
					{
						SubjectName = subName,
						SubjectCode = subName.ToUpper().Replace(" ", "").Substring(0, Math.Min(4, subName.Length)) + "101",
						CourseCode = subName.ToUpper().Replace(" ", "").Substring(0, Math.Min(4, subName.Length)),
						DepartmentId = safeDeptId
					};
					await _context.Subjects.AddAsync(sub);
					await _context.SaveChangesAsync();
				}
				subjectIds.Add(sub.SubjectId);
			}
		}
		else if (dto.SubjectIds != null)
		{
			subjectIds.AddRange(dto.SubjectIds);
		}

		foreach (var subId in subjectIds)
		{
			newClass.SubjectMappings.Add(new ClassSubjectMapping
			{
				ClassId = newClass.ClassId,
				SubjectId = subId
			});
		}

		// Handle Sections and Teachers mapping
		var sectionsList = new List<SectionAssignmentDto>();
		if (dto.SectionNames != null && dto.SectionNames.Any())
		{
			foreach (var secName in dto.SectionNames)
			{
				int? teacherId = null;
				if (dto.SectionTeachers != null && dto.SectionTeachers.TryGetValue(secName, out var teacherName) && !string.IsNullOrEmpty(teacherName))
				{
					var parsedTeacherName = teacherName;
					if (teacherName.Contains("(") && teacherName.Contains(")"))
					{
						parsedTeacherName = teacherName.Substring(0, teacherName.IndexOf("(")).Trim();
					}
					var staff = await _context.Staff.FirstOrDefaultAsync(s => 
						(s.FirstName + " " + s.LastName).Trim().ToLower() == parsedTeacherName.ToLower());
					if (staff != null)
					{
						teacherId = staff.StaffId;
					}
				}
				sectionsList.Add(new SectionAssignmentDto
				{
					SectionName = secName,
					ClassTeacherEmpId = teacherId
				});
			}
		}
		else if (dto.Sections != null)
		{
			sectionsList.AddRange(dto.Sections);
		}

		foreach (var secDto in sectionsList)
		{
			var section = new ClassSection
			{
				ClassId = newClass.ClassId,
				SectionName = secDto.SectionName
			};
			newClass.Sections.Add(section);

			if (secDto.ClassTeacherEmpId.HasValue)
			{
				_context.TeacherAssignments.Add(new TeacherAssignment
				{
					ClassId = newClass.ClassId,
					SectionLetter = secDto.SectionName,
					TeacherId = secDto.ClassTeacherEmpId.Value,
					Role = "Class Teacher",
					Status = "Active",
					SubjectId = subjectIds.FirstOrDefault()
				});
			}
		}

		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	public async Task<bool> UpdateClassGradeAsync(int id, CreateClassGradeDto dto)
	{
		var cls = await _schoolRepository.GetClassGradeByIdAsync(id)
			?? throw new NotFoundException($"Class Grade with ID '{id}' not found.");

		cls.ClassName = !string.IsNullOrEmpty(dto.Name) ? dto.Name : dto.ClassName;

		cls.SubjectMappings.Clear();
		
		var defaultDept = await _context.Departments.FirstOrDefaultAsync(d => d.Status == "Active");
		int safeDeptId = defaultDept?.DepartmentId ?? 1;

		// Handle Subjects mapping
		var subjectIds = new List<int>();
		if (dto.Subjects != null && dto.Subjects.Any())
		{
			foreach (var subName in dto.Subjects)
			{
				var sub = await _context.Subjects.FirstOrDefaultAsync(s => s.SubjectName == subName);
				if (sub == null)
				{
					sub = new Subject
					{
						SubjectName = subName,
						SubjectCode = subName.ToUpper().Replace(" ", "").Substring(0, Math.Min(4, subName.Length)) + "101",
						CourseCode = subName.ToUpper().Replace(" ", "").Substring(0, Math.Min(4, subName.Length)),
						DepartmentId = safeDeptId
					};
					await _context.Subjects.AddAsync(sub);
					await _context.SaveChangesAsync();
				}
				subjectIds.Add(sub.SubjectId);
			}
		}
		else if (dto.SubjectIds != null)
		{
			subjectIds.AddRange(dto.SubjectIds);
		}

		foreach (var subId in subjectIds)
		{
			cls.SubjectMappings.Add(new ClassSubjectMapping
			{
				ClassId = cls.ClassId,
				SubjectId = subId
			});
		}

		// BUG-003 FIX: Do NOT clear all existing sections (causes cascading delete on timetable/students).
		// Merge sections instead.
		var sectionsList = new List<SectionAssignmentDto>();
		if (dto.SectionNames != null && dto.SectionNames.Any())
		{
			foreach (var secName in dto.SectionNames)
			{
				int? teacherId = null;
				if (dto.SectionTeachers != null && dto.SectionTeachers.TryGetValue(secName, out var teacherName) && !string.IsNullOrEmpty(teacherName))
				{
					var parsedTeacherName = teacherName;
					if (teacherName.Contains("(") && teacherName.Contains(")"))
					{
						parsedTeacherName = teacherName.Substring(0, teacherName.IndexOf("(")).Trim();
					}
					var staff = await _context.Staff.FirstOrDefaultAsync(s => 
						(s.FirstName + " " + s.LastName).Trim().ToLower() == parsedTeacherName.ToLower());
					if (staff != null)
					{
						teacherId = staff.StaffId;
					}
				}
				sectionsList.Add(new SectionAssignmentDto
				{
					SectionName = secName,
					ClassTeacherEmpId = teacherId
				});
			}
		}
		else if (dto.Sections != null)
		{
			sectionsList.AddRange(dto.Sections);
		}

		// Update or add sections safely
		var existingSectionNames = cls.Sections.Select(s => s.SectionName.ToLower()).ToHashSet();
		foreach (var secDto in sectionsList)
		{
			if (!existingSectionNames.Contains(secDto.SectionName.ToLower()))
			{
				cls.Sections.Add(new ClassSection
				{
					ClassId = cls.ClassId,
					SectionName = secDto.SectionName
				});
			}
		}

		// Remove existing Class Teacher assignments for this class
		var existingClassTeachers = _context.TeacherAssignments
			.Where(a => a.ClassId == cls.ClassId && a.Role == "Class Teacher")
			.ToList();
		_context.TeacherAssignments.RemoveRange(existingClassTeachers);

		foreach (var secDto in sectionsList)
		{
			if (secDto.ClassTeacherEmpId.HasValue)
			{
				_context.TeacherAssignments.Add(new TeacherAssignment
				{
					ClassId = cls.ClassId,
					SectionLetter = secDto.SectionName,
					TeacherId = secDto.ClassTeacherEmpId.Value,
					Role = "Class Teacher",
					Status = "Active",
					SubjectId = subjectIds.FirstOrDefault()
				});
			}
		}

		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	public async Task<bool> DeleteClassGradeAsync(int id)
	{
		var cls = await _schoolRepository.GetClassGradeByIdAsync(id)
			?? throw new NotFoundException($"Class Grade with ID '{id}' not found.");

		_schoolRepository.RemoveClassGrade(cls);
		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	private static ClassGradeResponseDto MapToClassGradeResponseDto(ClassGrade c) => new()
	{
		ClassId = c.ClassId,
		ClassName = c.ClassName ?? "",
		CampusLocation = c.CampusLocation ?? "",
		AcademicYear = c.AcademicYear ?? "",
		DisplayOrder = c.DisplayOrder,
		Status = string.IsNullOrEmpty(c.Status) ? "Active" : c.Status,
		Remarks = c.Remarks,
		Sections = c.Sections.Select(s => new SectionResponseDto
		{
			SectionId = s.SectionId,
			SectionName = s.SectionName,
			ClassTeacherEmpId = null,
			ClassTeacherName = null,
			EmployeeId = null,
			Capacity = s.Capacity,
			Status = s.Status,
			Remarks = s.Remarks,
			RoomNo = s.RoomNo
		}).ToList(),
		CurriculumSubjects = c.SubjectMappings.Select(cs => new SubjectDto
		{
			SubjectId = cs.Subject.SubjectId,
			SubjectCode = cs.Subject.SubjectCode ?? "",
			SubjectName = cs.Subject.SubjectName ?? "",
			CourseCode = cs.Subject.CourseCode ?? ""
		}).ToList()
	};

	// --- ADMISSIONS ---
	public async Task<List<AdmissionApplicationResponseDto>> GetAllApplicationsAsync(string? search, string? branch, int? classId, string? status, string? academicYear = null)
	{
		var list = await _schoolRepository.GetAllApplicationsAsync(search, branch, classId, status, academicYear);
		var result = list.Select(a => MapToAdmissionResponseDto(a)).ToList();

		var appsMissingAdmNo = result.Where(r => string.IsNullOrWhiteSpace(r.AdmissionNo) || r.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase)).ToList();
		if (appsMissingAdmNo.Any())
		{
			var activeStudents = await _context.Students
				.AsNoTracking()
				.Where(s => !s.IsDeleted && !string.IsNullOrEmpty(s.AdmissionNumber) && s.AdmissionNumber.StartsWith("ADM-"))
				.Select(s => new { s.AdmissionNumber, s.StudentName, s.FatherMobile, s.Email })
				.ToListAsync();

			foreach (var r in appsMissingAdmNo)
			{
				var matchedSt = activeStudents.FirstOrDefault(s =>
					(!string.IsNullOrWhiteSpace(s.FatherMobile) && s.FatherMobile == r.FatherContact && s.StudentName.Equals(r.ApplicantFullName, StringComparison.OrdinalIgnoreCase)) ||
					(!string.IsNullOrWhiteSpace(s.Email) && s.Email.Equals(r.Email, StringComparison.OrdinalIgnoreCase)));
				if (matchedSt != null)
				{
					r.AdmissionNo = matchedSt.AdmissionNumber;
				}
				else if (string.IsNullOrWhiteSpace(r.AdmissionNo) || r.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
				{
					r.AdmissionNo = $"ADM-{DateTime.UtcNow.Year}-{r.Id:D4}";
				}
			}
		}

		var existingRegNos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		var existingStudentKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

		foreach (var r in result)
		{
			if (!string.IsNullOrWhiteSpace(r.RegistrationNo))
				existingRegNos.Add(r.RegistrationNo.Trim().ToLowerInvariant());

			var name = (r.ApplicantFullName ?? r.StudentName ?? $"{r.FirstName} {r.LastName}".Trim()).Trim().ToLowerInvariant();
			var phone = (r.FatherMobileNo ?? r.Phone ?? r.FatherContact ?? "").Trim();
			var cls = (r.AppliedClass ?? r.AppliedClassGrade ?? "").Trim().ToLowerInvariant();

			if (!string.IsNullOrWhiteSpace(name))
			{
				if (!string.IsNullOrWhiteSpace(phone))
					existingStudentKeys.Add($"{name}|{phone}");
				if (!string.IsNullOrWhiteSpace(cls))
					existingStudentKeys.Add($"{name}|{cls}");
			}
		}

		var studentQuery = _context.Students
			.AsNoTracking()
			.Include(s => s.Branch)
			.Include(s => s.ClassGrade)
			.Include(s => s.ClassSection)
			.Where(s => !s.IsDeleted);

		if (!string.IsNullOrWhiteSpace(branch) && !branch.Equals("All Branches", StringComparison.OrdinalIgnoreCase) && !branch.Equals("All", StringComparison.OrdinalIgnoreCase) && !branch.Equals("All Campuses", StringComparison.OrdinalIgnoreCase))
		{
			string cleanBranch = branch.Trim().ToLower();
			string cleanBranchBase = cleanBranch.Replace(" branch", "").Replace(" campus", "").Trim();
			studentQuery = studentQuery.Where(s => s.Branch != null && (s.Branch.BranchName.ToLower() == cleanBranch || s.Branch.BranchName.ToLower() == cleanBranchBase || s.Branch.BranchName.ToLower().Contains(cleanBranchBase)));
		}

		if (!string.IsNullOrWhiteSpace(academicYear) && !academicYear.Equals("All", StringComparison.OrdinalIgnoreCase))
		{
			var cleanYear = academicYear.Trim().ToLower().Replace(" ", "");
			var startYear = cleanYear.Length >= 4 ? cleanYear.Substring(0, 4) : cleanYear;
			studentQuery = studentQuery.Where(s => s.AcademicYear != null && (s.AcademicYear.AcademicYearName.ToLower().Replace(" ", "") == cleanYear || s.AcademicYear.AcademicYearName.StartsWith(startYear)));
		}

		if (classId.HasValue && classId.Value > 0)
		{
			studentQuery = studentQuery.Where(s => s.ClassId == classId.Value);
		}

		if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All Status", StringComparison.OrdinalIgnoreCase) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
		{
			if (status.Equals("Enrolled", StringComparison.OrdinalIgnoreCase) || status.Equals("Admitted", StringComparison.OrdinalIgnoreCase) || status.Equals("Active", StringComparison.OrdinalIgnoreCase))
			{
				studentQuery = studentQuery.Where(s => s.Status == "Active" || s.Status == "Enrolled" || s.Status == "Admitted" || string.IsNullOrEmpty(s.Status));
			}
			else
			{
				studentQuery = studentQuery.Where(s => s.Status.ToLower() == status.ToLower());
			}
		}

		if (!string.IsNullOrWhiteSpace(search))
		{
			var cleanSearch = search.Trim().ToLowerInvariant();
			studentQuery = studentQuery.Where(s =>
				(s.StudentName != null && s.StudentName.ToLower().Contains(cleanSearch)) ||
				(s.AdmissionNumber != null && s.AdmissionNumber.ToLower().Contains(cleanSearch)) ||
				(s.RollNumber != null && s.RollNumber.ToLower().Contains(cleanSearch)) ||
				(s.FatherName != null && s.FatherName.ToLower().Contains(cleanSearch)) ||
				(s.FatherMobile != null && s.FatherMobile.ToLower().Contains(cleanSearch)) ||
				(s.MobileNumber != null && s.MobileNumber.ToLower().Contains(cleanSearch)));
		}

		var rawStudents = await studentQuery.ToListAsync();
		var students = StudentCanonicalHelper.DeduplicateStudents(rawStudents);

		var admList = await _context.Admissions.AsNoTracking().ToListAsync();
		var admDict = admList
			.Where(a => !string.IsNullOrWhiteSpace(a.ApplicationNo))
			.GroupBy(a => a.ApplicationNo!.Trim().ToLowerInvariant())
			.ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

		foreach (var r in result)
		{
			var regKey = (r.RegistrationNo ?? "").Trim().ToLowerInvariant();
			var admKey = (r.AdmissionNo ?? "").Trim().ToLowerInvariant();
			Admission? adm = null;
			if (!string.IsNullOrEmpty(regKey) && admDict.TryGetValue(regKey, out var foundAdm1))
			{
				adm = foundAdm1;
			}
			else if (!string.IsNullOrEmpty(admKey) && admDict.TryGetValue(admKey, out var foundAdm2))
			{
				adm = foundAdm2;
			}
			if (adm != null && !string.IsNullOrWhiteSpace(adm.SectionLetter))
			{
				r.Section = adm.SectionLetter;
			}
		}

		foreach (var s in students)
		{
			var regNo = !string.IsNullOrWhiteSpace(s.AdmissionNumber) ? s.AdmissionNumber.Trim() : $"STU-{s.StudentId:D4}";
			var regKey = regNo.ToLowerInvariant();

			var sName = (s.StudentName ?? "").Trim().ToLowerInvariant();
			var sPhone = (s.FatherMobile ?? s.MobileNumber ?? "").Trim();
			var sCls = ((s.ClassGrade != null && s.ClassGrade.ClassName != null) ? s.ClassGrade.ClassName : (s.ClassId > 0 ? $"Class {s.ClassId}" : "")).Trim().ToLowerInvariant();

			if (existingRegNos.Contains(regKey))
			{
				continue;
			}
			if (!string.IsNullOrWhiteSpace(sName) && !string.IsNullOrWhiteSpace(sPhone) && existingStudentKeys.Contains($"{sName}|{sPhone}"))
			{
				continue;
			}
			if (!string.IsNullOrWhiteSpace(sName) && !string.IsNullOrWhiteSpace(sCls) && existingStudentKeys.Contains($"{sName}|{sCls}"))
			{
				continue;
			}

			admDict.TryGetValue(regKey, out var adm);

			var nameParts = (s.StudentName ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
			var fName = nameParts.Length > 0 ? nameParts[0] : (s.StudentName ?? "");
			var lName = nameParts.Length > 1 ? string.Join(" ", nameParts.Skip(1)) : "";

			result.Add(new AdmissionApplicationResponseDto
			{
				Id = 100000 + s.StudentId,
				RegistrationNo = regNo,
				AdmissionNo = s.AdmissionNumber != null && s.AdmissionNumber.StartsWith("ADM-", StringComparison.OrdinalIgnoreCase) ? s.AdmissionNumber : null,
				FirstName = fName,
				LastName = lName,
				DateOfBirth = s.DateOfBirth?.ToString("yyyy-MM-ddTHH:mm:ssZ"),
				Gender = s.Gender ?? adm?.Gender ?? "",
				AppliedClassGrade = (s.ClassGrade != null && s.ClassGrade.ClassName != null) ? s.ClassGrade.ClassName : (adm?.ClassId != null ? $"Class {adm.ClassId}" : ""),
				Section = s.ClassSection?.SectionName ?? adm?.SectionLetter ?? "A",
				BranchName = s.Branch != null ? s.Branch.BranchName : (branch ?? ""),
				BloodGroup = adm?.BloodGroup ?? "",
				Religion = "",
				Caste = adm?.Caste ?? "",
				FatherName = s.FatherName ?? adm?.FatherName ?? "",
				MotherName = s.MotherName ?? "",
				FatherContact = s.FatherMobile ?? s.MobileNumber ?? adm?.FatherMobile ?? "",
				MotherMobileNumber = s.MotherMobile ?? "",
				ParentEmail = s.Email,
				AreaLocality = s.Address ?? "",
				StudentType = NormalizeStudentType(adm?.AdmissionType),
				Status = !string.IsNullOrWhiteSpace(s.Status) ? s.Status : (adm?.Status ?? "Enrolled"),
				CreatedAt = s.CreatedAt
			});

			existingRegNos.Add(regKey);
			if (!string.IsNullOrWhiteSpace(sName))
			{
				if (!string.IsNullOrWhiteSpace(sPhone))
					existingStudentKeys.Add($"{sName}|{sPhone}");
				if (!string.IsNullOrWhiteSpace(sCls))
					existingStudentKeys.Add($"{sName}|{sCls}");
			}
		}

		static int GetClassSortWeight(string? cls)
		{
			if (string.IsNullOrWhiteSpace(cls)) return 100;
			var l = cls.ToLower().Trim();
			if (l.Contains("nursery") || l.Contains("play")) return 1;
			if (l.Contains("lkg") || l.Contains("pp1") || l.Contains("pre-kg")) return 2;
			if (l.Contains("ukg") || l.Contains("pp2") || l.Contains("kg")) return 3;
			var match = System.Text.RegularExpressions.Regex.Match(l, @"\d+");
			if (match.Success && int.TryParse(match.Value, out var num)) return 10 + num;
			return 100;
		}

		var allMappings = await _context.ParentStudentMappings
			.AsNoTracking()
			.ToListAsync();

		var studentLookup = await _context.Students
			.AsNoTracking()
			.Select(st => new { st.StudentId, st.AdmissionNumber, st.RollNumber })
			.ToListAsync();

		var studentIdByAdmNo = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
		foreach (var st in studentLookup)
		{
			if (!string.IsNullOrWhiteSpace(st.AdmissionNumber))
				studentIdByAdmNo[st.AdmissionNumber.Trim()] = st.StudentId;
			if (!string.IsNullOrWhiteSpace(st.RollNumber))
				studentIdByAdmNo[st.RollNumber.Trim()] = st.StudentId;
		}

		var mappingByStudentId = allMappings
			.GroupBy(m => m.StudentId)
			.ToDictionary(g => g.Key, g => g.OrderByDescending(m => m.Id).First());

		foreach (var r in result)
		{
			int? targetStId = null;
			if (r.Id > 100000)
			{
				targetStId = r.Id - 100000;
			}
			else
			{
				if (!string.IsNullOrWhiteSpace(r.RegistrationNo) && studentIdByAdmNo.TryGetValue(r.RegistrationNo.Trim(), out var sid1))
					targetStId = sid1;
				else if (!string.IsNullOrWhiteSpace(r.AdmissionNo) && studentIdByAdmNo.TryGetValue(r.AdmissionNo.Trim(), out var sid2))
					targetStId = sid2;
			}

			if (targetStId.HasValue && mappingByStudentId.TryGetValue(targetStId.Value, out var mapping))
			{
				r.ParentEmailStatus = mapping.OnboardingStatus;
				r.ParentEmailFailureReason = mapping.EmailFailureReason;
				r.WelcomeEmailSentAt = mapping.WelcomeEmailSentAt;
				r.HasParentAccount = mapping.ParentUserId > 0;
			}
		}

		// Sync verified Hostel Security Deposit payments
		var depositPayments = await _context.FeePayments.AsNoTracking()
			.Where(p => (p.FeeHeadName != null && p.FeeHeadName.Contains("Security Deposit")) ||
			            (p.Remarks != null && p.Remarks.Contains("Security Deposit")) ||
			            (p.PaidItemsJson != null && p.PaidItemsJson.Contains("Security Deposit")))
			.Select(p => new { p.StudentId, p.Amount, p.ReceiptNo })
			.ToListAsync();

		if (depositPayments.Any())
		{
			foreach (var r in result)
			{
				if (!r.HostelSecurityDepositPaid && string.Equals(r.StudentType, "Residential", StringComparison.OrdinalIgnoreCase))
				{
					var match = depositPayments.FirstOrDefault(p =>
						p.StudentId == r.Id.ToString() ||
						(r.Id > 100000 && p.StudentId == (r.Id - 100000).ToString()) ||
						(!string.IsNullOrEmpty(r.AdmissionNo) && p.StudentId == r.AdmissionNo) ||
						(!string.IsNullOrEmpty(r.RegistrationNo) && p.StudentId == r.RegistrationNo) ||
						(!string.IsNullOrEmpty(r.StudentId) && p.StudentId == r.StudentId));

					if (match != null)
					{
						r.HostelSecurityDepositPaid = true;
						if (r.SecurityDepositAmount <= 0) r.SecurityDepositAmount = match.Amount;
						if (string.IsNullOrEmpty(r.SecurityDepositReceiptNo)) r.SecurityDepositReceiptNo = match.ReceiptNo;
					}
				}
			}
		}

		// Sync verified Admission Fee payments
		var admissionFeePayments = await _context.FeePayments.AsNoTracking()
			.Where(p => (p.FeeHeadName != null && (p.FeeHeadName.Contains("Admission Fee") || p.FeeHeadName.Contains("Admission"))) ||
			            (p.Remarks != null && p.Remarks.Contains("Admission")) ||
			            (p.PaidItemsJson != null && p.PaidItemsJson.Contains("Admission")))
			.Select(p => new { p.StudentId, p.Amount, p.ReceiptNo })
			.ToListAsync();

		if (admissionFeePayments.Any())
		{
			foreach (var r in result)
			{
				if (!r.AdmissionFeePaid)
				{
					var match = admissionFeePayments.FirstOrDefault(p =>
						p.StudentId == r.Id.ToString() ||
						(r.Id > 100000 && p.StudentId == (r.Id - 100000).ToString()) ||
						(!string.IsNullOrEmpty(r.AdmissionNo) && p.StudentId == r.AdmissionNo) ||
						(!string.IsNullOrEmpty(r.RegistrationNo) && p.StudentId == r.RegistrationNo) ||
						(!string.IsNullOrEmpty(r.StudentId) && p.StudentId == r.StudentId));

					if (match != null)
					{
						r.AdmissionFeePaid = true;
						if (r.AdmissionFeeAmount <= 0) r.AdmissionFeeAmount = match.Amount;
						if (string.IsNullOrEmpty(r.AdmissionFeeReceiptNo)) r.AdmissionFeeReceiptNo = match.ReceiptNo;
					}
				}
			}
		}

		return result.OrderBy(r => string.Equals(r.Status, "Enrolled", StringComparison.OrdinalIgnoreCase) || string.Equals(r.Status, "Admitted", StringComparison.OrdinalIgnoreCase) || string.Equals(r.Status, "Active", StringComparison.OrdinalIgnoreCase) ? 1 : 0)
					 .ThenBy(r => GetClassSortWeight(r.AppliedClassGrade))
					 .ThenBy(r => r.StudentName)
					 .ToList();
	}

	private async Task PopulateParentOnboardingStatusAsync(AdmissionApplicationResponseDto? resp)
	{
		if (resp == null) return;
		int? studentId = null;
		if (resp.Id > 100000)
		{
			studentId = resp.Id - 100000;
		}
		else
		{
			var reg = !string.IsNullOrWhiteSpace(resp.RegistrationNo) ? resp.RegistrationNo.Trim() : null;
			var adm = !string.IsNullOrWhiteSpace(resp.AdmissionNo) ? resp.AdmissionNo.Trim() : null;
			var st = await _context.Students.AsNoTracking().FirstOrDefaultAsync(s =>
				(!string.IsNullOrEmpty(reg) && (s.AdmissionNumber == reg || s.RollNumber == reg)) ||
				(!string.IsNullOrEmpty(adm) && (s.AdmissionNumber == adm || s.RollNumber == adm)));
			if (st != null)
			{
				studentId = st.StudentId;
			}
		}

		if (studentId.HasValue)
		{
			var mapping = await _context.ParentStudentMappings.AsNoTracking()
				.OrderByDescending(m => m.Id)
				.FirstOrDefaultAsync(m => m.StudentId == studentId.Value);

			if (mapping != null)
			{
				resp.ParentEmailStatus = mapping.OnboardingStatus;
				resp.ParentEmailFailureReason = mapping.EmailFailureReason;
				resp.WelcomeEmailSentAt = mapping.WelcomeEmailSentAt;
				resp.HasParentAccount = mapping.ParentUserId > 0;
			}
		}
	}

	public async Task<AdmissionApplicationResponseDto> GetApplicationByIdAsync(int id)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(id);
		if (app != null)
		{
			var resp = MapToAdmissionResponseDto(app);
			if (!string.IsNullOrEmpty(app.RegistrationNo))
			{
				var adm = await _context.Admissions.AsNoTracking().FirstOrDefaultAsync(a => a.ApplicationNo != null && a.ApplicationNo.ToLower() == app.RegistrationNo.ToLower());
				if (adm != null && !string.IsNullOrWhiteSpace(adm.SectionLetter))
				{
					resp.Section = adm.SectionLetter;
				}
			}
			if (!resp.HostelSecurityDepositPaid && string.Equals(resp.StudentType, "Residential", StringComparison.OrdinalIgnoreCase))
			{
				var depPayment = await _context.FeePayments.AsNoTracking().FirstOrDefaultAsync(p =>
					(p.StudentId == app.Id.ToString() || (!string.IsNullOrEmpty(app.AdmissionNo) && p.StudentId == app.AdmissionNo) || (!string.IsNullOrEmpty(app.RegistrationNo) && p.StudentId == app.RegistrationNo)) &&
					((p.FeeHeadName != null && p.FeeHeadName.Contains("Security Deposit")) ||
					 (p.Remarks != null && p.Remarks.Contains("Security Deposit")) ||
					 (p.PaidItemsJson != null && p.PaidItemsJson.Contains("Security Deposit"))));
				if (depPayment != null)
				{
					resp.HostelSecurityDepositPaid = true;
					if (resp.SecurityDepositAmount <= 0) resp.SecurityDepositAmount = depPayment.Amount;
					if (string.IsNullOrEmpty(resp.SecurityDepositReceiptNo)) resp.SecurityDepositReceiptNo = depPayment.ReceiptNo;
				}
			}
			if (!resp.AdmissionFeePaid)
			{
				var admPayment = await _context.FeePayments.AsNoTracking().FirstOrDefaultAsync(p =>
					(p.StudentId == app.Id.ToString() || (!string.IsNullOrEmpty(app.AdmissionNo) && p.StudentId == app.AdmissionNo) || (!string.IsNullOrEmpty(app.RegistrationNo) && p.StudentId == app.RegistrationNo)) &&
					((p.FeeHeadName != null && (p.FeeHeadName.Contains("Admission Fee") || p.FeeHeadName.Contains("Admission"))) ||
					 (p.Remarks != null && p.Remarks.Contains("Admission")) ||
					 (p.PaidItemsJson != null && p.PaidItemsJson.Contains("Admission"))));
				if (admPayment != null)
				{
					resp.AdmissionFeePaid = true;
					if (resp.AdmissionFeeAmount <= 0) resp.AdmissionFeeAmount = admPayment.Amount;
					if (string.IsNullOrEmpty(resp.AdmissionFeeReceiptNo)) resp.AdmissionFeeReceiptNo = admPayment.ReceiptNo;
				}
			}
			await PopulateParentOnboardingStatusAsync(resp);
			return resp;
		}

		int studentId = id > 100000 ? id - 100000 : id;
		var s = await _context.Students
			.Include(s => s.Branch)
			.Include(s => s.ClassGrade)
			.Include(s => s.ClassSection)
			.FirstOrDefaultAsync(s => s.StudentId == studentId && !s.IsDeleted);

		if (s != null)
		{
			var regNo = !string.IsNullOrWhiteSpace(s.AdmissionNumber) ? s.AdmissionNumber.Trim() : $"STU-{s.StudentId:D4}";
			var regKey = regNo.ToLowerInvariant();
			var adm = await _context.Admissions.AsNoTracking().FirstOrDefaultAsync(a => a.ApplicationNo != null && a.ApplicationNo.ToLower() == regKey);

			var nameParts = (s.StudentName ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
			var fName = nameParts.Length > 0 ? nameParts[0] : (s.StudentName ?? "");
			var lName = nameParts.Length > 1 ? string.Join(" ", nameParts.Skip(1)) : "";

			var stResp = new AdmissionApplicationResponseDto
			{
				Id = id,
				RegistrationNo = regNo,
				AdmissionNo = s.AdmissionNumber != null && s.AdmissionNumber.StartsWith("ADM-", StringComparison.OrdinalIgnoreCase) ? s.AdmissionNumber : null,
				FirstName = fName,
				LastName = lName,
				DateOfBirth = s.DateOfBirth?.ToString("yyyy-MM-ddTHH:mm:ssZ"),
				Gender = s.Gender ?? adm?.Gender ?? "",
				AppliedClassGrade = (s.ClassGrade != null && s.ClassGrade.ClassName != null) ? s.ClassGrade.ClassName : (adm?.ClassId != null ? $"Class {adm.ClassId}" : ""),
				Section = s.ClassSection?.SectionName ?? adm?.SectionLetter ?? "A",
				BranchName = s.Branch != null ? s.Branch.BranchName : "",
				BloodGroup = adm?.BloodGroup ?? "",
				Religion = "",
				Caste = adm?.Caste ?? "",
				FatherName = s.FatherName ?? adm?.FatherName ?? "",
				MotherName = s.MotherName ?? "",
				FatherContact = s.FatherMobile ?? s.MobileNumber ?? adm?.FatherMobile ?? "",
				MotherMobileNumber = s.MotherMobile ?? "",
				ParentEmail = s.Email,
				AreaLocality = s.Address ?? "",
				StudentType = NormalizeStudentType(adm?.AdmissionType),
				Status = !string.IsNullOrWhiteSpace(s.Status) ? s.Status : (adm?.Status ?? "Enrolled"),
				CreatedAt = s.CreatedAt
			};
			await PopulateParentOnboardingStatusAsync(stResp);
			return stResp;
		}

		throw new NotFoundException($"Admission application with ID '{id}' not found.");
	}

	public async Task<AdmissionApplicationResponseDto?> GetApplicationByIdentifierAsync(string identifier)
	{
		if (string.IsNullOrWhiteSpace(identifier)) return null;

		var app = await _schoolRepository.GetApplicationByIdentifierAsync(identifier);
		if (app != null)
		{
			var resp = MapToAdmissionResponseDto(app);
			if (!string.IsNullOrEmpty(app.RegistrationNo))
			{
				var adm = await _context.Admissions.AsNoTracking().FirstOrDefaultAsync(a => a.ApplicationNo != null && a.ApplicationNo.ToLower() == app.RegistrationNo.ToLower());
				if (adm != null && !string.IsNullOrWhiteSpace(adm.SectionLetter))
				{
					resp.Section = adm.SectionLetter;
				}
			}
			if (!resp.HostelSecurityDepositPaid && string.Equals(resp.StudentType, "Residential", StringComparison.OrdinalIgnoreCase))
			{
				var depPayment = await _context.FeePayments.AsNoTracking().FirstOrDefaultAsync(p =>
					(p.StudentId == app.Id.ToString() || (!string.IsNullOrEmpty(app.AdmissionNo) && p.StudentId == app.AdmissionNo) || (!string.IsNullOrEmpty(app.RegistrationNo) && p.StudentId == app.RegistrationNo)) &&
					((p.FeeHeadName != null && p.FeeHeadName.Contains("Security Deposit")) ||
					 (p.Remarks != null && p.Remarks.Contains("Security Deposit")) ||
					 (p.PaidItemsJson != null && p.PaidItemsJson.Contains("Security Deposit"))));
				if (depPayment != null)
				{
					resp.HostelSecurityDepositPaid = true;
					if (resp.SecurityDepositAmount <= 0) resp.SecurityDepositAmount = depPayment.Amount;
					if (string.IsNullOrEmpty(resp.SecurityDepositReceiptNo)) resp.SecurityDepositReceiptNo = depPayment.ReceiptNo;
				}
			}
			if (!resp.AdmissionFeePaid)
			{
				var admPayment = await _context.FeePayments.AsNoTracking().FirstOrDefaultAsync(p =>
					(p.StudentId == app.Id.ToString() || (!string.IsNullOrEmpty(app.AdmissionNo) && p.StudentId == app.AdmissionNo) || (!string.IsNullOrEmpty(app.RegistrationNo) && p.StudentId == app.RegistrationNo)) &&
					((p.FeeHeadName != null && (p.FeeHeadName.Contains("Admission Fee") || p.FeeHeadName.Contains("Admission"))) ||
					 (p.Remarks != null && p.Remarks.Contains("Admission")) ||
					 (p.PaidItemsJson != null && p.PaidItemsJson.Contains("Admission"))));
				if (admPayment != null)
				{
					resp.AdmissionFeePaid = true;
					if (resp.AdmissionFeeAmount <= 0) resp.AdmissionFeeAmount = admPayment.Amount;
					if (string.IsNullOrEmpty(resp.AdmissionFeeReceiptNo)) resp.AdmissionFeeReceiptNo = admPayment.ReceiptNo;
				}
			}
			await PopulateParentOnboardingStatusAsync(resp);
			return resp;
		}

		int studentId = 0;
		if (int.TryParse(identifier, out int parsed))
		{
			studentId = parsed > 100000 ? parsed - 100000 : parsed;
		}

		var clean = identifier.Trim().ToLowerInvariant();
		var s = await _context.Students
			.Include(st => st.Branch)
			.Include(st => st.ClassGrade)
			.Include(st => st.ClassSection)
			.FirstOrDefaultAsync(st => !st.IsDeleted && (
				(studentId > 0 && st.StudentId == studentId) ||
				(st.AdmissionNumber != null && st.AdmissionNumber.ToLower() == clean) ||
				(st.RollNumber != null && st.RollNumber.ToLower() == clean)));

		if (s != null)
		{
			return await GetApplicationByIdAsync(100000 + s.StudentId);
		}

		return null;
	}

	public async Task<bool> DeleteApplicationAsync(int id)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(id);
		if (app != null)
		{
			app.Status = "Deleted";
			app.IsDeleted = true;
			await _schoolRepository.SaveChangesAsync();
			await SyncToAdmissionsTableAsync(app, isDeleted: true);

			var matchingStudents = await _context.Students
				.Where(s => (!string.IsNullOrEmpty(app.AdmissionNo) && s.AdmissionNumber == app.AdmissionNo) ||
							(!string.IsNullOrEmpty(app.RegistrationNo) && s.AdmissionNumber == app.RegistrationNo) ||
							s.StudentId == app.Id)
				.ToListAsync();

			var targetStudentIds = matchingStudents.Select(s => s.StudentId.ToString()).ToHashSet();
			if (!string.IsNullOrEmpty(app.AdmissionNo)) targetStudentIds.Add(app.AdmissionNo);
			if (!string.IsNullOrEmpty(app.RegistrationNo)) targetStudentIds.Add(app.RegistrationNo);
			targetStudentIds.Add(app.Id.ToString());

			foreach (var st in matchingStudents)
			{
				st.IsDeleted = true;
				st.Status = "Inactive";
				st.UpdatedAt = DateTime.UtcNow;
			}

			var targetAssignments = await _context.StudentFeeAssignments
				.Where(a => targetStudentIds.Contains(a.StudentId))
				.ToListAsync();

			foreach (var asg in targetAssignments)
			{
				asg.Status = "Inactive";
			}

			await _context.SaveChangesAsync();
			return true;
		}

		if (id > 100000)
		{
			int studentId = id - 100000;
			return await DeleteStudentAsync(studentId);
		}

		return true;
	}

	public async Task<bool> RejectApplicationAsync(int id)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(id);
		if (app != null)
		{
			app.Status = "Rejected";
			await _schoolRepository.SaveChangesAsync();
			await SyncToAdmissionsTableAsync(app);
			return true;
		}

		if (id > 100000)
		{
			int studentId = id - 100000;
			var st = await _context.Students.FindAsync(studentId);
			if (st != null)
			{
				st.Status = "Rejected";
				st.IsDeleted = true;
				await _context.SaveChangesAsync();
				return true;
			}
		}

		return true;
	}

	private async Task<string> GenerateSequentialAdmissionNoAsync()
	{
		try
		{
			var genAdmission = await _settingsService.GenerateNextIdAsync("admission");
			if (!string.IsNullOrWhiteSpace(genAdmission?.NextId))
			{
				return genAdmission.NextId;
			}
		}
		catch { }

		int maxAdmSeq = 0;
		var existingAdmNos = await _context.AdmissionApplications
			.AsNoTracking()
			.Where(a => a.AdmissionNo != null && a.AdmissionNo.StartsWith("ADM-"))
			.Select(a => a.AdmissionNo!)
			.ToListAsync();

		var existingStudentAdmNos = await _context.Students
			.AsNoTracking()
			.IgnoreQueryFilters()
			.Where(s => s.AdmissionNumber != null && s.AdmissionNumber.StartsWith("ADM-"))
			.Select(s => s.AdmissionNumber!)
			.ToListAsync();

		foreach (var adm in existingAdmNos.Concat(existingStudentAdmNos))
		{
			var matches = System.Text.RegularExpressions.Regex.Matches(adm, @"\d+");
			foreach (System.Text.RegularExpressions.Match m in matches)
			{
				if (int.TryParse(m.Value, out int v) && (v < 2020 || v > 2035) && v > maxAdmSeq)
				{
					maxAdmSeq = v;
				}
			}
		}
		return $"ADM-{DateTime.UtcNow.Year}-{(maxAdmSeq + 1):D4}";
	}

	private async Task<(bool Required, decimal Amount)> GetAdmissionFeeRequirementAsync(AdmissionApplication app)
	{
		if (app.AdmissionFeeAmount.HasValue && app.AdmissionFeeAmount.Value > 0)
		{
			return (true, app.AdmissionFeeAmount.Value);
		}

		string? appClassName = app.AppliedClass?.ClassName;
		if (string.IsNullOrWhiteSpace(appClassName) && app.AppliedClassId.HasValue && app.AppliedClassId.Value > 0)
		{
			var cls = await _context.Classes.AsNoTracking().FirstOrDefaultAsync(c => c.ClassId == app.AppliedClassId.Value);
			appClassName = cls?.ClassName;
		}

		if (string.IsNullOrWhiteSpace(appClassName))
		{
			return (false, 0m);
		}

		var structures = await _context.DynamicFeeStructures.AsNoTracking()
			.Where(s => s.Status == "Active" || string.IsNullOrEmpty(s.Status))
			.ToListAsync();

		var appClass = appClassName.Trim();
		var matchedStructs = structures.Where(s =>
			string.Equals(s.ClassName, appClass, StringComparison.OrdinalIgnoreCase) ||
			(s.ClassName != null && s.ClassName.Contains(appClass, StringComparison.OrdinalIgnoreCase)));

		foreach (var matchedStruct in matchedStructs)
		{
			if (!string.IsNullOrWhiteSpace(matchedStruct.ItemsJson))
			{
				try
				{
					using var doc = System.Text.Json.JsonDocument.Parse(matchedStruct.ItemsJson);
					if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Array)
					{
						foreach (var item in doc.RootElement.EnumerateArray())
						{
							string? headName = item.TryGetProperty("FeeHeadName", out var hn) ? hn.GetString() : null;
							string? category = item.TryGetProperty("Category", out var cat) ? cat.GetString() : null;
							decimal amt = 0m;
							if (item.TryGetProperty("Amount", out var amEl))
							{
								if (amEl.ValueKind == System.Text.Json.JsonValueKind.Number) amt = amEl.GetDecimal();
								else if (amEl.ValueKind == System.Text.Json.JsonValueKind.String && decimal.TryParse(amEl.GetString(), out var parsed)) amt = parsed;
							}

							bool isAdm = (headName != null && headName.Contains("Admission", StringComparison.OrdinalIgnoreCase)) ||
							             (category != null && category.Contains("Admission", StringComparison.OrdinalIgnoreCase));

							if (isAdm && amt > 0)
							{
								return (true, amt);
							}
						}
					}
				}
				catch { }
			}
		}

		var feeHeads = await _context.FeeHeads.AsNoTracking()
			.Where(h => (h.Status == "Active" || string.IsNullOrEmpty(h.Status)) &&
			            (h.Category == "Admission Fee" || h.Category == "Admission" || (h.Name != null && h.Name.Contains("Admission"))))
			.ToListAsync();

		foreach (var head in feeHeads)
		{
			if (head.DefaultAmount > 0)
			{
				bool classMatches = true;
				if (!string.IsNullOrWhiteSpace(head.Description))
				{
					try
					{
						using var doc = System.Text.Json.JsonDocument.Parse(head.Description);
						if (doc.RootElement.TryGetProperty("applicableClasses", out var classesEl) && classesEl.ValueKind == System.Text.Json.JsonValueKind.Array)
						{
							var classes = new List<string>();
							foreach (var c in classesEl.EnumerateArray())
							{
								var s = c.GetString();
								if (!string.IsNullOrWhiteSpace(s)) classes.Add(s);
							}
							if (classes.Count > 0 && !classes.Contains("All") && !classes.Any(c => string.Equals(c, appClass, StringComparison.OrdinalIgnoreCase) || c.Contains(appClass, StringComparison.OrdinalIgnoreCase)))
							{
								classMatches = false;
							}
						}
					}
					catch { }
				}
				if (classMatches)
				{
					return (true, head.DefaultAmount);
				}
			}
		}

		return (false, 0m);
	}

	public async Task<(bool IsEligible, decimal RequiredAmount, decimal PaidAmount, decimal OutstandingAmount, string Reason)> VerifyPreEnrollmentEligibilityAsync(int applicationId)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(applicationId);
		if (app == null)
		{
			throw new NotFoundException($"Admission application with ID {applicationId} not found.");
		}
		return await VerifyPreEnrollmentEligibilityAsync(app);
	}

	public async Task<(bool IsEligible, decimal RequiredAmount, decimal PaidAmount, decimal OutstandingAmount, string Reason)> VerifyPreEnrollmentEligibilityAsync(AdmissionApplication app)
	{
		string? appClass = app.AppliedClass?.ClassName;
		if (string.IsNullOrWhiteSpace(appClass) && app.AppliedClassId.HasValue && app.AppliedClassId.Value > 0)
		{
			var cGrade = await _context.Classes.FindAsync(app.AppliedClassId.Value);
			appClass = cGrade?.ClassName;
		}

		var structures = await _context.DynamicFeeStructures.AsNoTracking().ToListAsync();
		var matching = structures.Where(s =>
			(s.Status == "Active" || string.IsNullOrEmpty(s.Status)) &&
			(string.IsNullOrWhiteSpace(appClass) || string.IsNullOrWhiteSpace(s.ClassName) || s.ClassName.Equals("All", StringComparison.OrdinalIgnoreCase) || s.ClassName.Equals(appClass, StringComparison.OrdinalIgnoreCase) || s.ClassName.Contains(appClass, StringComparison.OrdinalIgnoreCase) || appClass.Contains(s.ClassName, StringComparison.OrdinalIgnoreCase)) &&
			(string.IsNullOrWhiteSpace(app.AcademicYear) || string.IsNullOrWhiteSpace(s.AcademicYear) || s.AcademicYear.Equals(app.AcademicYear, StringComparison.OrdinalIgnoreCase) || s.AcademicYear.Replace(" ", "").Equals(app.AcademicYear.Replace(" ", ""), StringComparison.OrdinalIgnoreCase)) &&
			(string.IsNullOrWhiteSpace(app.BranchName) || string.IsNullOrWhiteSpace(s.Branch) || s.Branch.Equals("All", StringComparison.OrdinalIgnoreCase) || s.Branch.Equals("All Branches", StringComparison.OrdinalIgnoreCase) || s.Branch.Equals(app.BranchName, StringComparison.OrdinalIgnoreCase))
		).ToList();

		decimal requiredPreEnrollment = 0m;
		foreach (var s in matching)
		{
			decimal total = s.TotalAmount;
			List<FeeStructureItemDto>? parsedItems = null;
			if (!string.IsNullOrWhiteSpace(s.ItemsJson))
			{
				try
				{
					parsedItems = JsonSerializer.Deserialize<List<FeeStructureItemDto>>(s.ItemsJson);
					if (total <= 0 && parsedItems != null) total = parsedItems.Sum(i => i.Amount);
				}
				catch { }
			}

			var req = s.PaymentRequirement ?? "Pay After Enrollment";
			if (req.Equals("Pay Before Enrollment", StringComparison.OrdinalIgnoreCase))
			{
				requiredPreEnrollment += total;
			}
			else if (req.Equals("Pay Before & After Enrollment", StringComparison.OrdinalIgnoreCase))
			{
				requiredPreEnrollment += Math.Min(total, s.PreEnrollmentAmount);
			}
			else if (parsedItems != null && parsedItems.Count > 0)
			{
				var admItems = parsedItems.Where(i =>
					(!string.IsNullOrEmpty(i.FeeHeadName) && (i.FeeHeadName.Contains("Admission", StringComparison.OrdinalIgnoreCase) || i.FeeHeadName.Contains("Registration", StringComparison.OrdinalIgnoreCase))) ||
					(!string.IsNullOrEmpty(i.Category) && i.Category.Contains("Admission", StringComparison.OrdinalIgnoreCase))
				).Sum(i => i.Amount);
				if (admItems > 0)
				{
					requiredPreEnrollment += admItems;
				}
			}
		}

		if (requiredPreEnrollment <= 0m)
		{
			var admFeeHead = await _context.FeeHeads.AsNoTracking().FirstOrDefaultAsync(h =>
				h.Status == "Active" &&
				(h.Name.Contains("Admission", StringComparison.OrdinalIgnoreCase) || (h.Code != null && h.Code.Equals("ADM", StringComparison.OrdinalIgnoreCase)))
			);
			if (admFeeHead != null && admFeeHead.DefaultAmount > 0m)
			{
				requiredPreEnrollment += admFeeHead.DefaultAmount;
			}
		}

		if (app.AdmissionFeeAmount.HasValue && app.AdmissionFeeAmount.Value > 0 && requiredPreEnrollment <= 0m)
		{
			requiredPreEnrollment += app.AdmissionFeeAmount.Value;
		}

		if (string.Equals(app.StudentType, "Residential", StringComparison.OrdinalIgnoreCase) && app.SecurityDepositAmount.HasValue && app.SecurityDepositAmount.Value > 0)
		{
			requiredPreEnrollment += app.SecurityDepositAmount.Value;
		}

		if (requiredPreEnrollment <= 0m)
		{
			return (true, 0m, 0m, 0m, string.Empty);
		}

		string canonicalId = app.Id.ToString();
		var allPayments = await _context.FeePayments.AsNoTracking()
			.Where(p => p.Status != "Cancelled" && p.Status != "Reversed" &&
			            (p.StudentId == canonicalId ||
			             (!string.IsNullOrEmpty(app.AdmissionNo) && p.StudentId == app.AdmissionNo) ||
			             (!string.IsNullOrEmpty(app.RegistrationNo) && p.StudentId == app.RegistrationNo)))
			.ToListAsync();

		var qualifyingHeads = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Admission", "Admission Fee", "Registration Fee", "Hostel Security Deposit", "Security Deposit" };
		foreach (var s in matching)
		{
			var req = s.PaymentRequirement ?? "Pay After Enrollment";

			if (!string.IsNullOrWhiteSpace(s.Name))
				qualifyingHeads.Add(s.Name);
			if (!string.IsNullOrWhiteSpace(s.ItemsJson))
			{
				try
				{
					var items = JsonSerializer.Deserialize<List<FeeStructureItemDto>>(s.ItemsJson);
					if (items != null)
					{
						foreach (var it in items)
						{
							if (!string.IsNullOrWhiteSpace(it.FeeHeadName))
								qualifyingHeads.Add(it.FeeHeadName);
						}
					}
				}
				catch { }
			}
		}

		var qualifyingPayments = allPayments.Where(p =>
		{
			if (string.IsNullOrWhiteSpace(p.FeeHeadName) && string.IsNullOrWhiteSpace(p.PaidItemsJson))
				return true;
			if (qualifyingHeads.Count == 0) return true;
			if (!string.IsNullOrWhiteSpace(p.FeeHeadName) && qualifyingHeads.Any(h => p.FeeHeadName.Contains(h, StringComparison.OrdinalIgnoreCase)))
				return true;
			if (!string.IsNullOrWhiteSpace(p.PaidItemsJson) && qualifyingHeads.Any(h => p.PaidItemsJson.Contains(h, StringComparison.OrdinalIgnoreCase)))
				return true;
			if (!string.IsNullOrWhiteSpace(p.Remarks) && qualifyingHeads.Any(h => p.Remarks.Contains(h, StringComparison.OrdinalIgnoreCase)))
				return true;
			return false;
		}).ToList();

		decimal paidAmount = qualifyingPayments.Sum(p => p.Amount);

		if (app.HostelSecurityDepositPaid && app.SecurityDepositAmount.HasValue && app.SecurityDepositAmount.Value > 0 &&
		    !string.IsNullOrWhiteSpace(app.SecurityDepositReceiptNo) &&
		    !allPayments.Any(p => p.ReceiptNo == app.SecurityDepositReceiptNo))
		{
			paidAmount += app.SecurityDepositAmount.Value;
		}
		if (app.AdmissionFeePaid && app.AdmissionFeeAmount.HasValue && app.AdmissionFeeAmount.Value > 0 &&
		    !string.IsNullOrWhiteSpace(app.AdmissionFeeReceiptNo) &&
		    !allPayments.Any(p => p.ReceiptNo == app.AdmissionFeeReceiptNo))
		{
			paidAmount += app.AdmissionFeeAmount.Value;
		}

		decimal outstanding = Math.Max(0m, requiredPreEnrollment - paidAmount);
		bool isEligible = outstanding <= 0m;
		string reason = isEligible
			? string.Empty
			: $"Cannot enroll applicant '{app.FirstName} {app.LastName}'. Outstanding pre-enrollment fee balance of ₹{outstanding:N0} must be paid prior to enrollment.";

		return (isEligible, requiredPreEnrollment, paidAmount, outstanding, reason);
	}

	public async Task<string?> EnrollStudentAsync(int id)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(id);
		if (app == null)
		{
			if (id > 100000)
			{
				int studentId = id - 100000;
				var st = await _context.Students.FindAsync(studentId);
				if (st != null)
				{
					st.Status = "Enrolled";
					st.IsDeleted = false;
					await _context.SaveChangesAsync();
					return st.AdmissionNumber ?? $"ADM-{st.StudentId}";
				}
			}
			throw new NotFoundException($"Admission application with ID {id} not found.");
		}

		if (string.Equals(app.Status, "Enrolled", StringComparison.OrdinalIgnoreCase))
		{
			throw new BadRequestException($"Application with ID {id} is already enrolled.");
		}

		var (isEligible, reqAmt, paidAmt, outstandingAmt, reason) = await VerifyPreEnrollmentEligibilityAsync(app);
		if (!isEligible)
		{
			throw new BadRequestException(reason);
		}

		if (string.IsNullOrWhiteSpace(app.AdmissionNo) || app.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
		{
			app.AdmissionNo = await GenerateSequentialAdmissionNoAsync();
		}

		app.Status = "Enrolled";
		await _schoolRepository.SaveChangesAsync();
		await SyncToAdmissionsTableAsync(app);
		await SyncHostelAllocationAsync(app);
		await SyncTransportAllocationAsync(app);
		return app.AdmissionNo;
	}

	public async Task<EmailDeliveryResultDto> ResendParentWelcomeEmailAsync(string identifier)
	{
		if (string.IsNullOrWhiteSpace(identifier))
		{
			return new EmailDeliveryResultDto
			{
				Success = false,
				ErrorMessage = "Invalid student or application identifier."
			};
		}

		// 1. Locate student or application
		Student? targetStudent = null;
		AdmissionApplication? targetApp = null;

		if (int.TryParse(identifier, out var parsedId))
		{
			if (parsedId > 100000)
			{
				int studentId = parsedId - 100000;
				targetStudent = await _context.Students.Include(s => s.Branch).FirstOrDefaultAsync(s => s.StudentId == studentId);
			}
			else
			{
				targetApp = await _schoolRepository.GetApplicationByIdAsync(parsedId);
			}
		}

		if (targetStudent == null && targetApp == null)
		{
			targetApp = await _schoolRepository.GetApplicationByIdentifierAsync(identifier);
		}

		if (targetStudent == null && targetApp != null)
		{
			var regNo = targetApp.RegistrationNo;
			var admNo = targetApp.AdmissionNo;
			targetStudent = await _context.Students.Include(s => s.Branch).FirstOrDefaultAsync(s =>
				(!string.IsNullOrWhiteSpace(regNo) && s.AdmissionNumber == regNo) ||
				(!string.IsNullOrWhiteSpace(admNo) && s.AdmissionNumber == admNo) ||
				(!string.IsNullOrWhiteSpace(regNo) && s.RollNumber == regNo));
		}

		if (targetStudent == null)
		{
			targetStudent = await _context.Students.Include(s => s.Branch).FirstOrDefaultAsync(s =>
				s.AdmissionNumber == identifier ||
				s.RollNumber == identifier);
		}

		if (targetStudent == null)
		{
			return new EmailDeliveryResultDto
			{
				Success = false,
				ErrorMessage = $"Enrolled student matching identifier '{identifier}' was not found in the database."
			};
		}

		// 2. Resolve parent contact & email
		var parentEmail = !string.IsNullOrWhiteSpace(targetApp?.ParentEmail)
			? targetApp.ParentEmail.Trim()
			: (!string.IsNullOrWhiteSpace(targetStudent.Email) && targetStudent.Email.Contains('@') && !targetStudent.Email.EndsWith(".internal") ? targetStudent.Email.Trim() : null);

		var parentMobile = !string.IsNullOrWhiteSpace(targetApp?.FatherContact)
			? targetApp.FatherContact.Trim()
			: (!string.IsNullOrWhiteSpace(targetStudent.FatherMobile) ? targetStudent.FatherMobile.Trim() : targetStudent.MobileNumber);

		var parentFullName = !string.IsNullOrWhiteSpace(targetApp?.FatherName)
			? targetApp.FatherName.Trim()
			: (!string.IsNullOrWhiteSpace(targetStudent.FatherName) ? targetStudent.FatherName.Trim() : (!string.IsNullOrWhiteSpace(targetStudent.MotherName) ? targetStudent.MotherName.Trim() : "Parent / Guardian"));

		if (string.IsNullOrWhiteSpace(parentEmail) || !parentEmail.Contains('@'))
		{
			return new EmailDeliveryResultDto
			{
				Success = false,
				ErrorMessage = $"No valid registered email address found for the parent of student '{targetStudent.StudentName}'. Please update the email address first."
			};
		}

		var normEmail = parentEmail.ToLowerInvariant();

		// 3. Resolve or create parent user
		var existingParentUser = await _context.Users.Include(u => u.Roles).FirstOrDefaultAsync(u =>
			(!string.IsNullOrWhiteSpace(normEmail) && u.Email != null && u.Email.ToLower() == normEmail) ||
			(!string.IsNullOrWhiteSpace(parentMobile) && u.MobileNumber == parentMobile && (u.Role == "Parent" || u.Role == "Parent / Guardian")));

		bool isNewAccount = false;
		if (existingParentUser == null)
		{
			isNewAccount = true;
			var parentRole = await _context.Roles.FirstOrDefaultAsync(r => r.RoleName == "Parent");
			var initialPassword = normEmail;
			var newParentUser = new User
			{
				FullName = parentFullName,
				Email = parentEmail,
				MobileNumber = !string.IsNullOrWhiteSpace(parentMobile) ? parentMobile : $"PAR-{DateTime.UtcNow.Ticks}",
				PasswordHash = BCrypt.Net.BCrypt.HashPassword(initialPassword),
				Role = "Parent",
				IsEmailVerified = true,
				IsMobileVerified = true,
				CreatedAt = DateTime.UtcNow,
				SchoolId = null
			};

			if (parentRole != null)
			{
				newParentUser.Roles.Add(parentRole);
			}

			await _context.Users.AddAsync(newParentUser);
			await _context.SaveChangesAsync();
			existingParentUser = newParentUser;
		}

		// 4. Resolve or create parent-student mapping
		var existingMapping = await _context.ParentStudentMappings.FirstOrDefaultAsync(
			m => m.ParentUserId == existingParentUser.UserId && m.StudentId == targetStudent.StudentId);

		string relationshipType = !string.IsNullOrWhiteSpace(targetApp?.FatherName) ? "Father" : (!string.IsNullOrWhiteSpace(targetApp?.MotherName) ? "Mother" : "Guardian");

		if (existingMapping == null)
		{
			existingMapping = new ParentStudentMapping
			{
				ParentUserId = existingParentUser.UserId,
				StudentId = targetStudent.StudentId,
				RelationshipType = relationshipType,
				IsPrimaryContact = true,
				Status = "Active",
				BranchId = targetStudent.BranchId,
				AcademicYearId = targetStudent.AcademicYearId,
				OnboardingStatus = "Account Ready",
				CreatedAt = DateTime.UtcNow,
				UpdatedAt = DateTime.UtcNow
			};
			await _context.ParentStudentMappings.AddAsync(existingMapping);
			await _context.SaveChangesAsync();
		}

		// 5. Determine school name
		var schoolName = "Pirnav School";
		if (targetStudent.Branch != null && !string.IsNullOrWhiteSpace(targetStudent.Branch.BranchName))
		{
			schoolName = targetStudent.Branch.BranchName;
		}
		else if (targetStudent.BranchId > 0)
		{
			var branch = await _context.Branches.FirstOrDefaultAsync(b => b.BranchId == targetStudent.BranchId);
			if (branch != null && !string.IsNullOrWhiteSpace(branch.BranchName))
			{
				schoolName = branch.BranchName;
			}
		}

		// 6. Send email
		var initialPassText = isNewAccount ? parentEmail : "Your existing password";
		var emailResult = await _emailNotificationService.SendParentWelcomeEmailWithResultAsync(
			parentEmail: parentEmail,
			parentName: parentFullName,
			studentName: targetStudent.StudentName,
			admissionNo: targetStudent.AdmissionNumber ?? targetApp?.AdmissionNo ?? "N/A",
			loginEmail: parentEmail,
			initialPassword: initialPassText,
			isNewAccount: isNewAccount,
			portalUrl: null,
			schoolName: schoolName);

		// 7. Update status in database
		if (emailResult.Success)
		{
			existingMapping.OnboardingStatus = "Email Sent";
			existingMapping.WelcomeEmailSentAt = emailResult.SentAt ?? DateTime.UtcNow;
			existingMapping.EmailFailureReason = null;
		}
		else
		{
			existingMapping.OnboardingStatus = "Email Failed";
			existingMapping.EmailFailureReason = emailResult.ErrorMessage ?? "SMTP delivery unconfirmed.";
		}
		existingMapping.UpdatedAt = DateTime.UtcNow;
		await _context.SaveChangesAsync();

		return emailResult;
	}

	public async Task<bool> UpdateApplicationStatusAsync(int id, string status)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(id);
		if (app != null)
		{
			if (string.Equals(status, "Enrolled", StringComparison.OrdinalIgnoreCase))
			{
				var (isEligible, reqAmt, paidAmt, outstandingAmt, reason) = await VerifyPreEnrollmentEligibilityAsync(app);
				if (!isEligible)
				{
					throw new BadRequestException(reason);
				}
			}

			app.Status = status;
			if (string.Equals(status, "Enrolled", StringComparison.OrdinalIgnoreCase) && 
			    (string.IsNullOrWhiteSpace(app.AdmissionNo) || app.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase)))
			{
				app.AdmissionNo = await GenerateSequentialAdmissionNoAsync();
			}
			await _schoolRepository.SaveChangesAsync();
			await SyncToAdmissionsTableAsync(app, isDeleted: string.Equals(status, "Deleted", StringComparison.OrdinalIgnoreCase));
			return true;
		}

		if (id > 100000)
		{
			int studentId = id - 100000;
			var st = await _context.Students.FindAsync(studentId);
			if (st != null)
			{
				st.Status = status;
				await _context.SaveChangesAsync();
				return true;
			}
		}

		return true;
	}


	public async Task<AdmissionApplicationResponseDto> SubmitApplicationAsync(SubmitAdmissionDto dto)
	{
		int targetClassId = dto.AppliedClassId;
		if (targetClassId <= 0 && !string.IsNullOrWhiteSpace(dto.AppliedClass))
		{
			if (dto.AppliedClass.StartsWith("CL-", StringComparison.OrdinalIgnoreCase) && 
				int.TryParse(dto.AppliedClass.Substring(3), out var parsedId))
			{
				targetClassId = parsedId;
			}
			else
			{
				var matchedClass = await _context.Classes.FirstOrDefaultAsync(c => 
					c.ClassName != null && (c.ClassName == dto.AppliedClass || 
					c.ClassName.ToLower() == dto.AppliedClass.ToLower()));
				if (matchedClass != null)
				{
					targetClassId = matchedClass.ClassId;
				}
			}
		}

		if (targetClassId > 0)
		{
			var existingClass = await _schoolRepository.GetClassGradeByIdAsync(targetClassId);
			if (existingClass == null)
			{
				var allClasses = await _schoolRepository.GetAllClassGradesAsync();
				if (allClasses != null && allClasses.Any())
					targetClassId = allClasses.First().ClassId;
			}
		}
		else
		{
			var allClasses = await _schoolRepository.GetAllClassGradesAsync();
			if (allClasses != null && allClasses.Any())
				targetClassId = allClasses.First().ClassId;
		}

		DateTime? parsedDob = null;
		if (DateTime.TryParse(dto.DateOfBirth, out var pd)) parsedDob = pd;

		DateTime? parsedAdmDate = null;
		if (!string.IsNullOrWhiteSpace(dto.AdmissionDate) && DateTime.TryParse(dto.AdmissionDate, out var pad))
		{
			parsedAdmDate = pad;
		}

		string? effectiveClassName = dto.AppliedClass;
		if (string.IsNullOrWhiteSpace(effectiveClassName) && targetClassId > 0)
		{
			var cGrade = await _context.Classes.FindAsync(targetClassId);
			effectiveClassName = cGrade?.ClassName;
		}

		ValidateStudentAgeAndAdmissionDate(parsedDob, parsedAdmDate, effectiveClassName);

		// Prevent rapid duplicate submission within same student, parent contact and class
		if (!string.IsNullOrWhiteSpace(dto.FirstName) && !string.IsNullOrWhiteSpace(dto.FatherContact))
		{
			var recentDuplicate = await _context.AdmissionApplications
				.Where(a => !a.IsDeleted &&
							a.FirstName == dto.FirstName &&
							a.LastName == (dto.LastName ?? "") &&
							a.FatherContact == dto.FatherContact &&
							a.AppliedClassId == targetClassId)
				.OrderByDescending(a => a.Id)
				.FirstOrDefaultAsync();

			if (recentDuplicate != null)
			{
				return MapToAdmissionResponseDto(recentDuplicate);
			}
		}

		// Before enrollment, student has only Admission Number from Settings; Student ID is assigned only upon enrollment.
		string? nextRegNo = null; /*
		if (!string.IsNullOrWhiteSpace(dto.RegistrationNo) && dto.RegistrationNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
		{
			bool isTaken = await _context.AdmissionApplications.AnyAsync(a => !a.IsDeleted && a.RegistrationNo == dto.RegistrationNo.Trim());
			if (!isTaken)
			{
				nextRegNo = dto.RegistrationNo.Trim();
			}
		}

		if (string.IsNullOrWhiteSpace(nextRegNo))
		{
			try
			{
				var genReg = await _settingsService.GenerateNextIdAsync("registration");
				nextRegNo = genReg?.NextId ?? "";
			}
			catch
			{
				nextRegNo = "";
			}

			if (string.IsNullOrWhiteSpace(nextRegNo))
			{
				int maxRegSeq = 1000;
				var existingRegNos = await _context.AdmissionApplications
					.AsNoTracking()
					.Where(a => a.RegistrationNo != null && a.RegistrationNo.StartsWith("REG-"))
					.Select(a => a.RegistrationNo!)
					.ToListAsync();

				foreach (var reg in existingRegNos)
				{
					var match = System.Text.RegularExpressions.Regex.Match(reg, @"\d+");
					if (match.Success && int.TryParse(match.Value, out int num) && num > maxRegSeq)
					{
						maxRegSeq = num;
					}
				}
				nextRegNo = $"REG-{maxRegSeq + 1}";
			}
		}

		*/ var allBranches = await _context.Branches.AsNoTracking().ToListAsync();
		var defaultBranch = allBranches.FirstOrDefault();
		string effectiveBranchName = dto.BranchName ?? "";
		if (string.IsNullOrWhiteSpace(effectiveBranchName) || 
		    !allBranches.Any(b => b.BranchName.Equals(effectiveBranchName, StringComparison.OrdinalIgnoreCase)))
		{
			effectiveBranchName = defaultBranch?.BranchName ?? (dto.BranchName ?? "");
		}

		string? targetClassAcademicYear = null;
		if (targetClassId > 0)
		{
			var clsObj = await _schoolRepository.GetClassGradeByIdAsync(targetClassId);
			targetClassAcademicYear = clsObj?.AcademicYear;
		}

		var app = new AdmissionApplication
		{
			RegistrationNo = nextRegNo,
			ProfilePhotoUrl = dto.ProfilePhotoUrl,
			FirstName = dto.FirstName ?? "",
			LastName = dto.LastName ?? "",
			Gender = dto.Gender,
			AppliedClassId = targetClassId,
			BranchName = effectiveBranchName,
			AcademicYear = !string.IsNullOrWhiteSpace(dto.AcademicYear) ? dto.AcademicYear : (targetClassAcademicYear ?? "2026-27"),
			BloodGroup = dto.BloodGroup,
			Religion = dto.Religion,
			Caste = dto.Caste,
			FatherName = dto.FatherName,
			MotherName = dto.MotherName,
			FatherContact = dto.FatherContact,
			MotherMobileNumber = dto.MotherMobileNumber,
			AlternateMobileNumber = dto.AlternateMobileNumber,
			ParentEmail = !string.IsNullOrWhiteSpace(dto.ParentEmail) ? dto.ParentEmail.Trim() : null,
			HouseNo = dto.HouseNo,
			Street = dto.Street,
			AreaLocality = dto.AreaLocality,
			City = dto.City,
			District = dto.District,
			State = dto.State,
			PinCode = dto.PinCode,
			NumberOfSiblings = dto.NumberOfSiblings,
			ExistingSiblingLookup = dto.ExistingSiblingLookup,
			StudentType = NormalizeStudentType(dto.StudentType),
			TransportRequired = dto.TransportRequired,
			TransportType = dto.TransportType,
			BusRoute = dto.BusRoute,
			PickupPoint = dto.PickupPoint,
			DropPoint = dto.DropPoint,
			HostelBlock = dto.HostelBlock,
			FloorLevel = dto.FloorLevel,
			HostelRoom = dto.HostelRoom,
			AvailableBed = dto.AvailableBed,
			AllocatedBedId = dto.AllocatedBedId ?? dto.AvailableBed,
			HostelSecurityDepositPaid = dto.HostelSecurityDepositPaid ?? false,
			SecurityDepositAmount = dto.SecurityDepositAmount ?? 0m,
			SecurityDepositReceiptNo = dto.SecurityDepositReceiptNo,
			AdmissionFeePaid = dto.AdmissionFeePaid ?? false,
			AdmissionFeeAmount = dto.AdmissionFeeAmount ?? 0m,
			AdmissionFeeReceiptNo = dto.AdmissionFeeReceiptNo,
			Scholarship = dto.Scholarship,
			Discount = dto.Discount,
			Status = !string.IsNullOrWhiteSpace(dto.Status) ? dto.Status.Trim() : "Pending"
		};

		if (parsedDob.HasValue) app.DateOfBirth = parsedDob.Value;

		if (string.IsNullOrWhiteSpace(app.AdmissionNo) || app.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
		{
			app.AdmissionNo = await GenerateSequentialAdmissionNoAsync();
		}

		await _schoolRepository.AddApplicationAsync(app);
		await _schoolRepository.SaveChangesAsync();

		await SyncToAdmissionsTableAsync(app, sectionLetter: dto.Section);
		await SyncHostelAllocationAsync(app);
		await SyncTransportAllocationAsync(app);

		var resultDto = MapToAdmissionResponseDto(app);
		resultDto.Section = !string.IsNullOrWhiteSpace(dto.Section) ? dto.Section : "A";
		return resultDto;
	}

	public async Task<AdmissionApplicationResponseDto> UpdateApplicationAsync(int id, SubmitAdmissionDto dto)
	{
		var app = await _schoolRepository.GetApplicationByIdAsync(id)
			?? throw new NotFoundException($"Admission application with ID '{id}' not found.");

		app.ProfilePhotoUrl = dto.ProfilePhotoUrl;
		app.FirstName = dto.FirstName ?? app.FirstName;
		app.LastName = dto.LastName ?? app.LastName;
		app.Gender = dto.Gender;
		int targetClassId = dto.AppliedClassId;
		if (targetClassId <= 0 && !string.IsNullOrWhiteSpace(dto.AppliedClass))
		{
			if (dto.AppliedClass.StartsWith("CL-", StringComparison.OrdinalIgnoreCase) && 
				int.TryParse(dto.AppliedClass.Substring(3), out var parsedId))
			{
				targetClassId = parsedId;
			}
			else
			{
				var matchedClass = await _context.Classes.FirstOrDefaultAsync(c => 
					c.ClassName != null && (c.ClassName == dto.AppliedClass || 
					c.ClassName.ToLower() == dto.AppliedClass.ToLower()));
				if (matchedClass != null)
				{
					targetClassId = matchedClass.ClassId;
				}
			}
		}
		if (targetClassId > 0) app.AppliedClassId = targetClassId;

		DateTime? parsedDob = null;
		if (DateTime.TryParse(dto.DateOfBirth, out var pd)) parsedDob = pd;
		else parsedDob = app.DateOfBirth;

		DateTime? parsedAdmDate = null;
		if (!string.IsNullOrWhiteSpace(dto.AdmissionDate) && DateTime.TryParse(dto.AdmissionDate, out var pad))
		{
			parsedAdmDate = pad;
		}
		else
		{
			parsedAdmDate = app.CreatedAt;
		}

		string? effectiveClassName = dto.AppliedClass;
		if (string.IsNullOrWhiteSpace(effectiveClassName) && (targetClassId > 0 || app.AppliedClassId.HasValue))
		{
			int cId = targetClassId > 0 ? targetClassId : app.AppliedClassId!.Value;
			var cGrade = await _context.Classes.FindAsync(cId);
			effectiveClassName = cGrade?.ClassName;
		}

		ValidateStudentAgeAndAdmissionDate(parsedDob, parsedAdmDate, effectiveClassName);
		if (!string.IsNullOrWhiteSpace(dto.BranchName))
		{
			app.BranchName = dto.BranchName;
		}
		if (!string.IsNullOrWhiteSpace(dto.StudentType)) app.StudentType = NormalizeStudentType(dto.StudentType);
		app.BloodGroup = dto.BloodGroup;
		app.Religion = dto.Religion;
		app.Caste = dto.Caste;
		app.FatherName = dto.FatherName;
		app.MotherName = dto.MotherName;
		app.FatherContact = dto.FatherContact;
		app.MotherMobileNumber = dto.MotherMobileNumber;
		app.AlternateMobileNumber = dto.AlternateMobileNumber;
		app.ParentEmail = !string.IsNullOrWhiteSpace(dto.ParentEmail) ? dto.ParentEmail.Trim() : null;
		app.HouseNo = dto.HouseNo;
		app.Street = dto.Street;
		app.AreaLocality = dto.AreaLocality;
		app.City = dto.City;
		app.District = dto.District;
		app.State = dto.State;
		app.PinCode = dto.PinCode;
		app.NumberOfSiblings = dto.NumberOfSiblings;
		app.ExistingSiblingLookup = dto.ExistingSiblingLookup;
		app.TransportRequired = dto.TransportRequired;
		app.TransportType = dto.TransportType;
		app.BusRoute = dto.BusRoute;
		app.PickupPoint = dto.PickupPoint;
		app.DropPoint = dto.DropPoint;
		if (!string.Equals(app.StudentType, "Residential", StringComparison.OrdinalIgnoreCase))
		{
			app.HostelBlock = null;
			app.FloorLevel = null;
			app.HostelRoom = null;
			app.AvailableBed = null;
			app.AllocatedBedId = null;
			app.HostelSecurityDepositPaid = false;
			app.SecurityDepositAmount = 0m;
			app.SecurityDepositReceiptNo = null;
		}
		else
		{
			app.HostelBlock = dto.HostelBlock;
			app.FloorLevel = dto.FloorLevel;
			app.HostelRoom = dto.HostelRoom;
			app.AvailableBed = dto.AvailableBed;
			app.AllocatedBedId = dto.AllocatedBedId ?? dto.AvailableBed ?? app.AllocatedBedId;
			if (dto.HostelSecurityDepositPaid.HasValue) app.HostelSecurityDepositPaid = dto.HostelSecurityDepositPaid.Value;
			if (dto.SecurityDepositAmount.HasValue) app.SecurityDepositAmount = dto.SecurityDepositAmount.Value;
			if (!string.IsNullOrWhiteSpace(dto.SecurityDepositReceiptNo)) app.SecurityDepositReceiptNo = dto.SecurityDepositReceiptNo;

			app.TransportRequired = false;
			app.TransportType = null;
			app.BusRoute = null;
			app.PickupPoint = null;
			app.DropPoint = null;
		}
		if (dto.AdmissionFeePaid.HasValue) app.AdmissionFeePaid = dto.AdmissionFeePaid.Value;
		if (dto.AdmissionFeeAmount.HasValue) app.AdmissionFeeAmount = dto.AdmissionFeeAmount.Value;
		if (!string.IsNullOrWhiteSpace(dto.AdmissionFeeReceiptNo)) app.AdmissionFeeReceiptNo = dto.AdmissionFeeReceiptNo;

		app.Scholarship = dto.Scholarship;
		app.Discount = dto.Discount;
		if (!string.IsNullOrWhiteSpace(dto.AcademicYear)) app.AcademicYear = dto.AcademicYear;

		if (parsedDob.HasValue) app.DateOfBirth = parsedDob.Value;

		await _schoolRepository.SaveChangesAsync();
		await SyncToAdmissionsTableAsync(app, sectionLetter: dto.Section);
		await SyncHostelAllocationAsync(app);
		await SyncTransportAllocationAsync(app);

		var resultDto = MapToAdmissionResponseDto(app);
		resultDto.Section = !string.IsNullOrWhiteSpace(dto.Section) ? dto.Section : "A";
		return resultDto;
	}



	private async Task<string?> SyncToAdmissionsTableAsync(AdmissionApplication app, bool isDeleted = false, string? sectionLetter = null)
	{
		try
		{
			var existing = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
				_context.Admissions, x => x.ApplicationNo == app.RegistrationNo || (!string.IsNullOrEmpty(app.AdmissionNo) && x.ApplicationNo == app.AdmissionNo));

			var branches = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(_context.Branches);
			var defaultBranch = branches.Find(b => b.BranchId == 1) ?? branches.FirstOrDefault();
			var appBranch = branches.Find(b => b.BranchName.ToLower() == (app.BranchName ?? "").ToLower()) ?? defaultBranch;
			var branchId = appBranch != null ? appBranch.BranchId : 1;

			var allClasses = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(_context.Classes);
			int? targetClassId = allClasses.FirstOrDefault()?.ClassId;
			if (app.AppliedClassId.HasValue && app.AppliedClassId.Value > 0 && allClasses.Any(c => c.ClassId == app.AppliedClassId.Value))
			{
				targetClassId = app.AppliedClassId.Value;
			}
			else if (app.AppliedClass != null && !string.IsNullOrWhiteSpace(app.AppliedClass.ClassName))
			{
				var normalized = app.AppliedClass.ClassName.Trim().ToLower();
				var matchedClass = allClasses.FirstOrDefault(c => 
					(!string.IsNullOrEmpty(c.ClassName) && c.ClassName.Trim().ToLower() == normalized) ||
					(!string.IsNullOrEmpty(c.ClassName) && (normalized == c.ClassName.Trim().ToLower().Replace("class ", "") || normalized == $"class {c.ClassName.Trim().ToLower()}"))
				) ?? allClasses.FirstOrDefault(c => 
					!string.IsNullOrEmpty(c.ClassName) && (normalized.Contains(c.ClassName.Trim().ToLower()) || c.ClassName.Trim().ToLower().Contains(normalized))
				);
				if (matchedClass != null)
				{
					targetClassId = matchedClass.ClassId;
				}
			}

			if (existing == null)
			{
				var newAdmission = new Admission
				{
					ApplicationNo = app.RegistrationNo ?? "",
					StudentName = $"{app.FirstName} {app.LastName}".Trim(),
					Dob = app.DateOfBirth,
					Gender = app.Gender,
					FatherName = app.FatherName,
					FatherMobile = app.FatherContact,
					BloodGroup = app.BloodGroup,
					Caste = app.Caste,
					BranchId = branchId,
					AcademicYear = app.AcademicYear,
					ClassId = targetClassId,
					SectionLetter = !string.IsNullOrWhiteSpace(sectionLetter) ? sectionLetter : "A",
					AdmissionType = app.StudentType ?? "Non-Residential",
					Status = app.Status ?? "",
					IsDeleted = isDeleted,
					CreatedDate = DateTime.UtcNow
				};
				await _context.Admissions.AddAsync(newAdmission);
				existing = newAdmission;
			}
			else
			{
				existing.StudentName = $"{app.FirstName} {app.LastName}".Trim();
				existing.Dob = app.DateOfBirth;
				existing.Gender = app.Gender;
				existing.FatherName = app.FatherName;
				existing.FatherMobile = app.FatherContact;
				existing.BloodGroup = app.BloodGroup;
				existing.Caste = app.Caste;
				existing.BranchId = branchId;
				if (!string.IsNullOrWhiteSpace(app.AcademicYear))
				{
					existing.AcademicYear = app.AcademicYear;
				}
				existing.ClassId = targetClassId;
				existing.AdmissionType = app.StudentType ?? "Non-Residential";
				if (!string.IsNullOrWhiteSpace(sectionLetter))
				{
					existing.SectionLetter = sectionLetter;
				}
				existing.Status = app.Status ?? "";
				existing.IsDeleted = isDeleted;
				existing.ModifiedDate = DateTime.UtcNow;
			}
			await _context.SaveChangesAsync();

			var matchedStudent = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
				_context.Students, s => 
					s.AdmissionNumber == app.RegistrationNo || 
					(existing != null && s.AdmissionNumber == existing.ApplicationNo) ||
					(s.StudentName.ToLower() == $"{app.FirstName} {app.LastName}".Trim().ToLower() && (s.FatherMobile == app.FatherContact || s.MobileNumber == app.FatherContact || s.Email == app.ParentEmail)));

			// Sync to students table ONLY if student already exists OR application status is Enrolled/Admitted/Approved
			var isEnrolledOrAdmitted = string.Equals(app.Status, "Enrolled", StringComparison.OrdinalIgnoreCase) ||
			                           string.Equals(app.Status, "Admitted", StringComparison.OrdinalIgnoreCase) ||
			                           string.Equals(app.Status, "Approved", StringComparison.OrdinalIgnoreCase);

			string? studentAdmissionNo = null;

			if (!isDeleted)
			{
				if (matchedStudent == null && !isEnrolledOrAdmitted)
				{
					// Applications that are Pending or Rejected do NOT go to Student Directory until Enrolled
					return null;
				}

				if (matchedStudent != null && string.Equals(app.Status, "Rejected", StringComparison.OrdinalIgnoreCase))
				{
					matchedStudent.Status = "Inactive";
					matchedStudent.UpdatedAt = DateTime.UtcNow;
					_context.Entry(matchedStudent).State = Microsoft.EntityFrameworkCore.EntityState.Modified;
					await _context.SaveChangesAsync();
					return null;
				}

				if (existing != null && existing.ClassId.HasValue)
				{
					var secLetter = !string.IsNullOrWhiteSpace(sectionLetter)
						? sectionLetter
						: (!string.IsNullOrEmpty(existing.SectionLetter) ? existing.SectionLetter : "A");
					var normSec = secLetter.Trim();
					if (normSec.StartsWith("Section ", StringComparison.OrdinalIgnoreCase))
					{
						normSec = normSec.Substring(8).Trim();
					}
					var sectionObj = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
						_context.ClassSections, s => s.ClassId == existing.ClassId.Value && (
							s.SectionName.ToLower() == secLetter.ToLower() ||
							s.SectionName.ToLower() == normSec.ToLower() ||
							s.SectionName.ToLower() == $"section {normSec}".ToLower()
						));

					if (sectionObj == null)
					{
						sectionObj = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
							_context.ClassSections, s => s.ClassId == existing.ClassId.Value);
					}

					if (sectionObj != null)
					{
							var defaultAcademicYear = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
								_context.AcademicYears, ay => !ay.IsDeleted && ay.IsActive && ay.IsCurrent)
								?? await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
									_context.AcademicYears, ay => !ay.IsDeleted && ay.IsActive)
								?? await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(_context.AcademicYears);

							if (defaultAcademicYear != null)
							{
								var addressParts = new[] { app.HouseNo, app.Street, app.AreaLocality, app.City, app.District, app.State, app.PinCode }
									.Where(s => !string.IsNullOrWhiteSpace(s));
								var fullAddress = string.Join(", ", addressParts);

								studentAdmissionNo = "";
								if (!string.IsNullOrWhiteSpace(app.AdmissionNo) && !app.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
								{
									studentAdmissionNo = app.AdmissionNo;
								}
								else if (matchedStudent != null && !string.IsNullOrWhiteSpace(matchedStudent.AdmissionNumber) && !matchedStudent.AdmissionNumber.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
								{
									studentAdmissionNo = matchedStudent.AdmissionNumber;
								}
								else
								{
									studentAdmissionNo = await GenerateSequentialAdmissionNoAsync();
								}

								if (!string.IsNullOrWhiteSpace(studentAdmissionNo))
								{
									if (string.IsNullOrWhiteSpace(app.AdmissionNo) || app.AdmissionNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
									{
										app.AdmissionNo = studentAdmissionNo;
										_context.Entry(app).State = Microsoft.EntityFrameworkCore.EntityState.Modified;
									}
									if (existing != null)
									{
										existing.ApplicationNo = studentAdmissionNo;
									}
								}

								// Resolve or dynamically generate student registration number from Settings -> Automated ID Settings ("student" key)
								string studentRollNo = "";
								if (!string.IsNullOrWhiteSpace(app.RegistrationNo) && !app.RegistrationNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
								{
									studentRollNo = app.RegistrationNo;
								}
								else if (matchedStudent != null && !string.IsNullOrWhiteSpace(matchedStudent.RollNumber) && !matchedStudent.RollNumber.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
								{
									studentRollNo = matchedStudent.RollNumber;
								}
								else if (!string.IsNullOrWhiteSpace(existing?.RollNo) && !existing!.RollNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
								{
									studentRollNo = existing.RollNo;
								}
								else
								{
									try
									{
										var genStudent = await _settingsService.GenerateNextIdAsync("student");
										studentRollNo = genStudent?.NextId ?? $"STU-{DateTime.UtcNow.Year}-1001";
									}
									catch
									{
										studentRollNo = $"STU-{DateTime.UtcNow.Year}-1001";
									}
								}

								if (existing != null)
								{
									existing.RollNo = studentRollNo;
								}
								app.RegistrationNo = studentRollNo;
								_context.Entry(app).State = Microsoft.EntityFrameworkCore.EntityState.Modified;

								Student? targetStudent = matchedStudent;
								if (matchedStudent != null)
								{
									if (string.IsNullOrWhiteSpace(matchedStudent.AdmissionNumber) || matchedStudent.AdmissionNumber.StartsWith("REG-", StringComparison.OrdinalIgnoreCase))
									{
										matchedStudent.AdmissionNumber = studentAdmissionNo;
									}
									matchedStudent.StudentName = existing?.StudentName ?? $"{app.FirstName} {app.LastName}".Trim();
									matchedStudent.DateOfBirth = existing?.Dob ?? app.DateOfBirth;
									matchedStudent.Gender = existing?.Gender ?? app.Gender;
									matchedStudent.FatherName = app.FatherName ?? existing?.FatherName;
									matchedStudent.FatherMobile = app.FatherContact ?? existing?.FatherMobile;
									matchedStudent.MotherName = app.MotherName ?? matchedStudent.MotherName;
									matchedStudent.MotherMobile = app.MotherMobileNumber ?? matchedStudent.MotherMobile;
									matchedStudent.Email = !string.IsNullOrWhiteSpace(app.ParentEmail) ? app.ParentEmail.Trim() : matchedStudent.Email;
									matchedStudent.MobileNumber = app.FatherContact ?? matchedStudent.MobileNumber;
									if (!string.IsNullOrWhiteSpace(fullAddress)) matchedStudent.Address = fullAddress;
									matchedStudent.ClassId = (existing != null && existing.ClassId.HasValue) ? existing.ClassId.Value : matchedStudent.ClassId;
									matchedStudent.SectionId = sectionObj.SectionId;
									matchedStudent.RollNumber = studentRollNo;
									matchedStudent.BranchId = existing != null ? (int)existing.BranchId : matchedStudent.BranchId;
									matchedStudent.Status = "Active";
									matchedStudent.IsDeleted = false;
									matchedStudent.UpdatedAt = DateTime.UtcNow;
									_context.Entry(matchedStudent).State = Microsoft.EntityFrameworkCore.EntityState.Modified;
								}
								else
								{
									var newStudent = new Student
									{
										AdmissionNumber = studentAdmissionNo,
										RollNumber = studentRollNo,
										StudentName = existing?.StudentName ?? $"{app.FirstName} {app.LastName}".Trim(),
										DateOfBirth = existing?.Dob ?? app.DateOfBirth,
										Gender = existing?.Gender ?? app.Gender,
										FatherName = app.FatherName ?? existing?.FatherName,
										FatherMobile = app.FatherContact ?? existing?.FatherMobile,
										MotherName = app.MotherName,
										MotherMobile = app.MotherMobileNumber,
										Email = !string.IsNullOrWhiteSpace(app.ParentEmail) ? app.ParentEmail.Trim() : null,
										MobileNumber = app.FatherContact,
										Address = !string.IsNullOrWhiteSpace(fullAddress) ? fullAddress : string.Empty,
										BranchId = existing != null ? (int)existing.BranchId : 1,
										AcademicYearId = defaultAcademicYear.AcademicYearId,
										ClassId = (existing != null && existing.ClassId.HasValue) ? existing.ClassId.Value : (app.AppliedClassId ?? 1),
										SectionId = sectionObj.SectionId,
										Status = "Active",
										IsDeleted = false,
										CreatedAt = DateTime.UtcNow
									};
									await _context.Students.AddAsync(newStudent);
									targetStudent = newStudent;
								}
								await _context.SaveChangesAsync();

								// Provision and sync Student User for Student Portal Login
								try
								{
									if (string.Equals(app.Status, "Enrolled", StringComparison.OrdinalIgnoreCase) && targetStudent != null)
									{
										var studentRegNo = !string.IsNullOrWhiteSpace(targetStudent.RollNumber) 
											? targetStudent.RollNumber.Trim() 
											: studentRollNo;

										if (!string.IsNullOrWhiteSpace(studentRegNo))
										{
											var studentRole = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
												_context.Roles, r => r.RoleName == "Student");

											var existingStudentUser = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
												_context.Users.Include(u => u.Roles), u =>
													u.Role == "Student" && (
														(u.Email != null && (u.Email.ToLower() == studentRegNo.ToLower() || u.Email.ToLower().StartsWith(studentRegNo.ToLower() + "@"))) ||
														u.MobileNumber == studentRegNo ||
														(u.FullName != null && targetStudent.StudentName != null && u.FullName.ToLower() == targetStudent.StudentName.ToLower())
													)
											);

											if (existingStudentUser != null)
											{
												existingStudentUser.FullName = targetStudent.StudentName;
												if (string.IsNullOrWhiteSpace(existingStudentUser.PasswordHash))
												{
													existingStudentUser.PasswordHash = BCrypt.Net.BCrypt.HashPassword(studentRegNo);
												}
												existingStudentUser.Role = "Student";
												if (string.IsNullOrWhiteSpace(existingStudentUser.Email))
												{
													existingStudentUser.Email = $"{studentRegNo.ToLowerInvariant()}@school.internal";
												}
												if (string.IsNullOrWhiteSpace(existingStudentUser.MobileNumber))
												{
													existingStudentUser.MobileNumber = studentRegNo;
												}
												if (studentRole != null && existingStudentUser.Roles != null && !existingStudentUser.Roles.Any(r => r.RoleId == studentRole.RoleId || r.RoleName == "Student"))
												{
													existingStudentUser.Roles.Add(studentRole);
												}
												await _context.SaveChangesAsync();
											}
											else
											{
												var newStudentUser = new User
												{
													FullName = targetStudent.StudentName,
													Email = $"{studentRegNo.ToLowerInvariant()}@school.internal",
													MobileNumber = studentRegNo,
													PasswordHash = BCrypt.Net.BCrypt.HashPassword(studentRegNo),
													Role = "Student",
													IsEmailVerified = true,
													IsMobileVerified = true,
													CreatedAt = DateTime.UtcNow,
													SchoolId = null
												};

												if (studentRole != null)
												{
													newStudentUser.Roles.Add(studentRole);
												}

												await _context.Users.AddAsync(newStudentUser);
												await _context.SaveChangesAsync();
											}
										}
									}
								}
								catch (Exception studentSyncEx)
								{
									Console.WriteLine($"[SchoolService] Failed to sync Student user: {studentSyncEx.Message}");
								}

								// Provision and sync Parent User & ParentStudentMapping for Parent Portal Login
								try
								{
									var parentEmail = !string.IsNullOrWhiteSpace(app.ParentEmail) ? app.ParentEmail.Trim() : null;
									var parentMobile = !string.IsNullOrWhiteSpace(app.FatherContact) ? app.FatherContact.Trim() : (!string.IsNullOrWhiteSpace(existing?.FatherMobile) ? existing!.FatherMobile.Trim() : null);
									var parentFullName = !string.IsNullOrWhiteSpace(app.FatherName) ? app.FatherName.Trim() : (!string.IsNullOrWhiteSpace(app.MotherName) ? app.MotherName.Trim() : "Parent");
									var normEmail = parentEmail?.ToLowerInvariant();

									if (!string.IsNullOrWhiteSpace(parentEmail) || !string.IsNullOrWhiteSpace(parentMobile))
									{
										var existingParentUser = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
											_context.Users.Include(u => u.Roles), u =>
												(!string.IsNullOrWhiteSpace(normEmail) && u.Email != null && u.Email.ToLower() == normEmail) ||
												(!string.IsNullOrWhiteSpace(parentMobile) && u.MobileNumber == parentMobile && (u.Role == "Parent" || u.Role == "Parent / Guardian")));

										bool isNewAccount = false;

										if (existingParentUser != null)
										{
											if (!string.IsNullOrWhiteSpace(parentEmail) && string.IsNullOrWhiteSpace(existingParentUser.Email)) 
												existingParentUser.Email = parentEmail;
											if (!string.IsNullOrWhiteSpace(parentMobile) && string.IsNullOrWhiteSpace(existingParentUser.MobileNumber)) 
												existingParentUser.MobileNumber = parentMobile;
											if (!string.IsNullOrWhiteSpace(parentFullName) && string.IsNullOrWhiteSpace(existingParentUser.FullName)) 
												existingParentUser.FullName = parentFullName;
											
											var parentRole = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
												_context.Roles, r => r.RoleName == "Parent");
											if (parentRole != null && existingParentUser.Roles != null && !existingParentUser.Roles.Any(r => r.RoleId == parentRole.RoleId || r.RoleName == "Parent"))
											{
												existingParentUser.Roles.Add(parentRole);
											}
											if (existingParentUser.Role != "Admin" && existingParentUser.Role != "Teacher")
											{
												existingParentUser.Role = "Parent";
											}
											await _context.SaveChangesAsync();
										}
										else
										{
											isNewAccount = true;
											var parentRole = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
												_context.Roles, r => r.RoleName == "Parent");

											// Initial Password is set dynamically to the parent's registered email address
											var initialPassword = normEmail ?? parentEmail ?? parentMobile ?? "Welcome@123";
											var newParentUser = new User
											{
												FullName = parentFullName,
												Email = parentEmail,
												MobileNumber = !string.IsNullOrWhiteSpace(parentMobile) ? parentMobile : $"PAR-{DateTime.UtcNow.Ticks}",
												PasswordHash = BCrypt.Net.BCrypt.HashPassword(initialPassword),
												Role = "Parent",
												IsEmailVerified = true,
												IsMobileVerified = true,
												CreatedAt = DateTime.UtcNow,
												SchoolId = null
											};

											if (parentRole != null)
											{
												newParentUser.Roles.Add(parentRole);
											}

											await _context.Users.AddAsync(newParentUser);
											await _context.SaveChangesAsync();
											existingParentUser = newParentUser;
										}

										// Establish or update the ParentStudentMapping relationship
										if (existingParentUser != null && targetStudent != null)
										{
											var existingMapping = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
												_context.ParentStudentMappings,
												m => m.ParentUserId == existingParentUser.UserId && m.StudentId == targetStudent.StudentId);

											string relationshipType = !string.IsNullOrWhiteSpace(app.FatherName) ? "Father" : (!string.IsNullOrWhiteSpace(app.MotherName) ? "Mother" : "Guardian");

											if (existingMapping == null)
											{
												existingMapping = new ParentStudentMapping
												{
													ParentUserId = existingParentUser.UserId,
													StudentId = targetStudent.StudentId,
													RelationshipType = relationshipType,
													IsPrimaryContact = true,
													Status = "Active",
													BranchId = targetStudent.BranchId,
													AcademicYearId = targetStudent.AcademicYearId,
													OnboardingStatus = "Account Ready",
													CreatedAt = DateTime.UtcNow,
													UpdatedAt = DateTime.UtcNow
												};
												await _context.ParentStudentMappings.AddAsync(existingMapping);
												await _context.SaveChangesAsync();
											}
											else
											{
												existingMapping.Status = "Active";
												existingMapping.RelationshipType = relationshipType;
												existingMapping.UpdatedAt = DateTime.UtcNow;
												await _context.SaveChangesAsync();
											}

											// Automatically send Welcome Email when enrollment is completed
											if (string.Equals(app.Status, "Enrolled", StringComparison.OrdinalIgnoreCase) &&
											    existingMapping.WelcomeEmailSentAt == null &&
											    !string.IsNullOrWhiteSpace(parentEmail) && 
											    parentEmail.Contains('@'))
											{
												try
												{
													var schoolName = "Pirnav School";
													var branch = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
														_context.Branches, b => b.BranchId == targetStudent.BranchId);
													if (branch != null && !string.IsNullOrWhiteSpace(branch.BranchName))
													{
														schoolName = branch.BranchName;
													}

													var initialPassText = isNewAccount ? parentEmail : "Your existing password";

													var emailResult = await _emailNotificationService.SendParentWelcomeEmailWithResultAsync(
														parentEmail: parentEmail,
														parentName: parentFullName,
														studentName: targetStudent.StudentName,
														admissionNo: targetStudent.AdmissionNumber ?? app.AdmissionNo ?? "N/A",
														loginEmail: parentEmail,
														initialPassword: initialPassText,
														isNewAccount: isNewAccount,
														portalUrl: null,
														schoolName: schoolName);

													if (emailResult.Success)
													{
														existingMapping.OnboardingStatus = "Email Sent";
														existingMapping.WelcomeEmailSentAt = emailResult.SentAt ?? DateTime.UtcNow;
														existingMapping.EmailFailureReason = null;
													}
													else
													{
														existingMapping.OnboardingStatus = "Email Failed";
														existingMapping.EmailFailureReason = emailResult.ErrorMessage ?? "SMTP delivery unconfirmed.";
													}
													await _context.SaveChangesAsync();
												}
												catch (Exception emailEx)
												{
													Console.WriteLine($"[SchoolService] Failed to send parent welcome email: {emailEx.Message}");
													existingMapping.OnboardingStatus = "Email Failed";
													existingMapping.EmailFailureReason = emailEx.Message;
													await _context.SaveChangesAsync();
												}
											}
										}
									}
								}
								catch (Exception parentSyncEx)
								{
									Console.WriteLine($"[SchoolService] Failed to sync Parent user or parent-student mapping: {parentSyncEx.Message}");
								}
							}
						}
					}
				else
				{
					var existingStudent = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
						_context.Students, s => s.AdmissionNumber == app.RegistrationNo);
					if (existingStudent != null)
					{
						existingStudent.Status = "Inactive";
						existingStudent.IsDeleted = true;
						await _context.SaveChangesAsync();
					}
				}
			}
			return studentAdmissionNo;
		}
		catch (Exception ex)
		{
			Console.WriteLine($"Error syncing to admissions table: {ex.Message}");
		}
		return null;
	}

	private static string NormalizeStudentType(string? studentType)
	{
		if (string.IsNullOrWhiteSpace(studentType)) return "Non-Residential";
		var lower = studentType.Trim().ToLowerInvariant();
		if (lower.Contains("non-res") || lower.Contains("non res") || lower.Contains("day scholar") || lower.Contains("dayscholar") || lower == "non-resident" || lower == "non resident" || lower == "non-residential" || lower == "regular")
		{
			return "Non-Residential";
		}
		if (lower.Contains("res") || lower.Contains("hostel") || lower == "resident" || lower == "residential" || lower == "hosteller")
		{
			return "Residential";
		}
		return "Non-Residential";
	}

	private static AdmissionApplicationResponseDto MapToAdmissionResponseDto(AdmissionApplication a) => new()
	{
		Id = a.Id,
		RegistrationNo = a.RegistrationNo ?? "",
		StudentId = (!string.IsNullOrWhiteSpace(a.RegistrationNo) && !a.RegistrationNo.StartsWith("REG-", StringComparison.OrdinalIgnoreCase)) ? a.RegistrationNo : null,
		AdmissionNo = a.AdmissionNo,
		ProfilePhotoUrl = a.ProfilePhotoUrl,
		FirstName = a.FirstName ?? "",
		LastName = a.LastName ?? "",
		DateOfBirth = a.DateOfBirth?.ToString("yyyy-MM-ddTHH:mm:ssZ"),
		Gender = a.Gender ?? "",
		AppliedClassGrade = a.AppliedClass != null ? a.AppliedClass.ClassName ?? "N/A" : "N/A",
		BranchName = a.BranchName ?? "",
		AcademicYear = !string.IsNullOrWhiteSpace(a.AcademicYear) ? a.AcademicYear : a.AppliedClass?.AcademicYear,
		BloodGroup = a.BloodGroup,
		Religion = a.Religion,
		Caste = a.Caste,
		FatherName = a.FatherName ?? "",
		MotherName = a.MotherName,
		FatherContact = a.FatherContact ?? "",
		MotherMobileNumber = a.MotherMobileNumber,
		AlternateMobileNumber = a.AlternateMobileNumber,
		ParentEmail = a.ParentEmail,
		HouseNo = a.HouseNo,
		Street = a.Street,
		AreaLocality = a.AreaLocality,
		City = a.City,
		District = a.District,
		State = a.State,
		PinCode = a.PinCode,
		NumberOfSiblings = a.NumberOfSiblings ?? 0,
		ExistingSiblingLookup = a.ExistingSiblingLookup,
		StudentType = NormalizeStudentType(a.StudentType),
		TransportRequired = a.TransportRequired ?? false,
		TransportType = a.TransportType,
		BusRoute = a.BusRoute,
		PickupPoint = a.PickupPoint,
		DropPoint = a.DropPoint,
		HostelBlock = a.HostelBlock,
		FloorLevel = a.FloorLevel,
		HostelRoom = a.HostelRoom,
		AvailableBed = a.AvailableBed,
		HostelSecurityDepositPaid = a.HostelSecurityDepositPaid,
		SecurityDepositAmount = a.SecurityDepositAmount,
		SecurityDepositReceiptNo = a.SecurityDepositReceiptNo,
		AdmissionFeePaid = a.AdmissionFeePaid,
		AdmissionFeeAmount = a.AdmissionFeeAmount,
		AdmissionFeeReceiptNo = a.AdmissionFeeReceiptNo,
		Scholarship = a.Scholarship,
		Discount = a.Discount,
		Status = a.Status ?? "",
		CreatedAt = a.CreatedAt
	};

	private async Task SyncHostelAllocationAsync(AdmissionApplication app)
	{
		try
		{
			bool isEnrolledOrAdmitted = string.Equals(app.Status, "Enrolled", StringComparison.OrdinalIgnoreCase)
				|| string.Equals(app.Status, "Admitted", StringComparison.OrdinalIgnoreCase);
			if (!isEnrolledOrAdmitted)
			{
				return;
			}

			if (!string.Equals(app.StudentType, "Residential", StringComparison.OrdinalIgnoreCase))
			{
				var existingAllocs = await _context.StudentBedAllocations
					.Where(a => (a.StudentId == app.Id || (!string.IsNullOrEmpty(app.AdmissionNo) && a.RegistrationNo == app.AdmissionNo) || (!string.IsNullOrEmpty(app.RegistrationNo) && a.RegistrationNo == app.RegistrationNo)) && (a.Status == "Active" || a.Status == "Occupied"))
					.ToListAsync();

				foreach (var alloc in existingAllocs)
				{
					alloc.Status = "Vacated";
				}
				if (existingAllocs.Any())
				{
					await _context.SaveChangesAsync();
				}
				return;
			}

			string? rawBed = !string.IsNullOrWhiteSpace(app.AllocatedBedId) && app.AllocatedBedId != "N/A" 
				? app.AllocatedBedId 
				: (!string.IsNullOrWhiteSpace(app.AvailableBed) && app.AvailableBed != "N/A" ? app.AvailableBed : null);

			bool depositRequired = (app.SecurityDepositAmount ?? 0) > 0;
			bool depositSatisfied = !depositRequired || app.HostelSecurityDepositPaid;

			if (string.IsNullOrWhiteSpace(app.HostelBlock) || string.IsNullOrWhiteSpace(app.HostelRoom) || string.IsNullOrWhiteSpace(rawBed) || !depositSatisfied)
			{
				var pendingAlloc = await _context.StudentBedAllocations.FirstOrDefaultAsync(
					a => (a.StudentId == app.Id || (!string.IsNullOrEmpty(app.AdmissionNo) && a.RegistrationNo == app.AdmissionNo)) && a.Status == "Active");
				if (pendingAlloc != null)
				{
					pendingAlloc.Status = "Vacated";
					await _context.SaveChangesAsync();
				}
				return;
			}

			var block = await _context.HostelBlocks.FirstOrDefaultAsync(b => b.HostelName == app.HostelBlock && b.Status == "Active");
			if (block == null) return;

			var room = await _context.RoomMasters.FirstOrDefaultAsync(r => r.HostelId == block.HostelId && r.RoomNumber == app.HostelRoom && r.Status == "Active");
			if (room == null) return;

			string regNo = app.AdmissionNo ?? app.RegistrationNo ?? string.Empty;
			string stName = $"{app.FirstName} {app.LastName}".Trim();

			var existingAllocation = await _context.StudentBedAllocations.FirstOrDefaultAsync(
				a => (a.StudentId == app.Id || (!string.IsNullOrEmpty(regNo) && a.RegistrationNo == regNo)) && a.Status == "Active");

			if (existingAllocation == null)
			{
				var allocation = new StudentBedAllocation
				{
					StudentId = app.Id,
					RegistrationNo = regNo,
					StudentName = stName,
					HostelId = block.HostelId,
					RoomId = room.RoomId,
					BedNumber = rawBed!,
					JoiningDate = DateTime.UtcNow,
					Status = "Active"
				};
				await _context.StudentBedAllocations.AddAsync(allocation);
			}
			else
			{
				existingAllocation.RegistrationNo = regNo;
				existingAllocation.StudentName = stName;
				existingAllocation.HostelId = block.HostelId;
				existingAllocation.RoomId = room.RoomId;
				existingAllocation.BedNumber = rawBed!;
			}

			await _context.SaveChangesAsync();
		}
		catch (Exception ex)
		{
			Console.WriteLine($"Error syncing hostel allocation: {ex.Message}");
		}
	}

	private async Task SyncTransportAllocationAsync(AdmissionApplication app)
	{
		try
		{
			bool isEnrolledOrAdmitted = string.Equals(app.Status, "Enrolled", StringComparison.OrdinalIgnoreCase)
				|| string.Equals(app.Status, "Admitted", StringComparison.OrdinalIgnoreCase);
			if (!isEnrolledOrAdmitted)
			{
				return;
			}

			bool isTransportReq = app.TransportRequired == true || 
				(!string.IsNullOrWhiteSpace(app.StudentType) && app.StudentType.Contains("Transport", StringComparison.OrdinalIgnoreCase)) ||
				(!string.IsNullOrWhiteSpace(app.StudentType) && app.StudentType.Equals("Non-Residential", StringComparison.OrdinalIgnoreCase) && app.TransportRequired == true) ||
				!string.IsNullOrWhiteSpace(app.BusRoute) ||
				!string.IsNullOrWhiteSpace(app.PickupPoint);

			string admissionNo = !string.IsNullOrWhiteSpace(app.RegistrationNo) ? app.RegistrationNo : $"REG-{app.Id}";

			if (isTransportReq)
			{
				string routeName = !string.IsNullOrWhiteSpace(app.BusRoute) ? app.BusRoute : "";
				string pickupName = !string.IsNullOrWhiteSpace(app.PickupPoint) ? app.PickupPoint : "Main Stop";

				// Get existing active route
				var route = !string.IsNullOrWhiteSpace(routeName)
					? await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
						_context.TransportRoutes, r => r.RouteName == routeName && !r.IsDeleted)
					: null;

				if (route == null)
				{
					route = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
						_context.TransportRoutes, r => !r.IsDeleted && r.RouteName != "N/A");
				}

				if (route == null)
				{
					return; // No active route found; do not recreate deleted routes
				}

				// Get or create pickup point linked to the route
				var pickup = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
					_context.PickupPoints, p => p.PickupPointName == pickupName && p.RouteId == route.RouteId && !p.IsDeleted);

				if (pickup == null)
				{
					pickup = new PickupPoint { PickupPointName = pickupName, RouteId = route.RouteId, Status = true, IsDeleted = false, CreatedAt = DateTime.UtcNow };
					await _context.PickupPoints.AddAsync(pickup);
					await _context.SaveChangesAsync();
				}

				// Get or create vehicle assignment linked to the route
				var vehicleAssignment = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
					_context.TransportVehicleAssignments, va => va.RouteId == route.RouteId && !va.IsDeleted);

				if (vehicleAssignment == null)
				{
					var vehicle = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
						_context.TransportVehicles, v => !v.IsDeleted)
						?? new TransportVehicle { VehicleNumber = "BUS-" + new Random().Next(100, 999), Capacity = 40, Status = true };

					if (vehicle.VehicleId <= 0)
					{
						await _context.TransportVehicles.AddAsync(vehicle);
						await _context.SaveChangesAsync();
					}

					var driver = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
						_context.TransportDrivers, d => !d.IsDeleted);

					if (driver != null)
					{
						vehicleAssignment = new TransportVehicleAssignment
						{
							RouteId = route.RouteId,
							VehicleId = vehicle.VehicleId,
							DriverId = driver.DriverId,
							Status = true,
							IsDeleted = false,
							EffectiveFrom = DateTime.UtcNow
						};
						await _context.TransportVehicleAssignments.AddAsync(vehicleAssignment);
						await _context.SaveChangesAsync();
					}
				}

				// Sync student assignment
				var existingAssignment = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
					_context.StudentTransportAssignments, sta => sta.AdmissionNo == admissionNo && !sta.IsDeleted);

				if (existingAssignment == null)
				{
					var assignment = new StudentTransportAssignment
					{
						AdmissionNo = admissionNo,
						RouteId = route.RouteId,
						PickupPointId = pickup.PickupPointId,
						VehicleAssignmentId = vehicleAssignment?.AssignmentId ?? 0,
						EffectiveFrom = DateTime.UtcNow,
						TransportType = !string.IsNullOrWhiteSpace(app.TransportType) ? app.TransportType : "Both",
						Status = true,
						IsDeleted = false
					};
					await _context.StudentTransportAssignments.AddAsync(assignment);
				}
				else
				{
					existingAssignment.RouteId = route.RouteId;
					existingAssignment.PickupPointId = pickup.PickupPointId;
					existingAssignment.VehicleAssignmentId = vehicleAssignment?.AssignmentId ?? existingAssignment.VehicleAssignmentId;
					existingAssignment.TransportType = !string.IsNullOrWhiteSpace(app.TransportType) ? app.TransportType : "Both";
					existingAssignment.Status = true;
				}

				await _context.SaveChangesAsync();
			}
			else
			{
				// Deactivate any active transport assignment if transport is no longer requested
				var existingAssignment = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
					_context.StudentTransportAssignments, sta => sta.AdmissionNo == admissionNo && !sta.IsDeleted);

				if (existingAssignment != null)
				{
					existingAssignment.Status = false;
					if (!existingAssignment.EffectiveTo.HasValue) existingAssignment.EffectiveTo = DateTime.UtcNow;
					await _context.SaveChangesAsync();
				}
			}
		}
		catch (Exception ex)
		{
			Console.WriteLine($"Error syncing transport allocation: {ex.Message}");
		}
	}

	// --- ATTENDANCE & LEAVE MANAGEMENT IMPLEMENTATIONS ---
	public async Task<List<LeaveTypeConfigDto>> GetAllLeaveTypesAsync()
	{
		var list = await _schoolRepository.GetAllLeaveTypesAsync();

		return list.Select(l => new LeaveTypeConfigDto
		{
			LeaveTypeId = l.LeaveTypeId,
			Name = l.Name,
			Code = l.Code,
			AnnualAllowance = l.AnnualAllowance,
			CarryForward = l.CarryForward,
			MaxConsecutiveDays = l.MaxConsecutiveDays,
			RequiresAttachment = l.RequiresAttachment,
			IsPaid = l.IsPaid,
			Status = l.Status
		}).ToList();
	}

	public async Task<LeaveTypeConfigDto> CreateLeaveTypeAsync(LeaveTypeConfigDto dto)
	{
		var entity = new LeaveTypeConfig
		{
			Name = dto.Name,
			Code = dto.Code,
			AnnualAllowance = dto.AnnualAllowance,
			CarryForward = dto.CarryForward,
			MaxConsecutiveDays = dto.MaxConsecutiveDays,
			RequiresAttachment = dto.RequiresAttachment,
			IsPaid = dto.IsPaid,
			Status = dto.Status
		};
		await _schoolRepository.AddLeaveTypeAsync(entity);
		await _schoolRepository.SaveChangesAsync();
		dto.LeaveTypeId = entity.LeaveTypeId;
		return dto;
	}

	public async Task<List<LeaveApplicationResponseDto>> GetAllLeaveApplicationsAsync(string? status)
	{
		var list = await _schoolRepository.GetAllLeaveApplicationsAsync(status);
		var distinctList = list
			.GroupBy(l => new { l.StaffId, From = l.FromDate.Date, To = l.ToDate.Date, l.LeaveTypeId, l.Status })
			.Select(g => g.First())
			.ToList();

		return distinctList.Select(l => new LeaveApplicationResponseDto
		{
			LeaveApplicationId = l.LeaveApplicationId,
			StaffId = l.StaffId,
			EmployeeId = l.Staff?.EmployeeId ?? "N/A",
			StaffName = l.Staff != null ? $"{l.Staff.FirstName} {l.Staff.LastName}".Trim() : "N/A",
			Designation = l.Staff?.Designation ?? "N/A",
			Department = l.Staff?.Department ?? "N/A",
			Branch = l.Staff?.BranchName ?? "",
			EmployeeCategory = l.Staff?.EmployeeCategory ?? "Staff",
			LeaveTypeId = l.LeaveTypeId,
			LeaveTypeName = l.LeaveType?.Name ?? "N/A",
			LeaveTypeCode = l.LeaveType?.Code ?? "N/A",
			FromDate = l.FromDate.ToString("yyyy-MM-dd"),
			ToDate = l.ToDate.ToString("yyyy-MM-dd"),
			IsHalfDay = l.IsHalfDay,
			RequestedDays = l.RequestedDays,
			Reason = l.Reason,
			AppliedDate = l.AppliedDate.ToString("yyyy-MM-dd"),
			Status = l.Status,
			ApproverRemarks = l.ApproverRemarks,
			ApprovedBy = l.ApprovedBy
		}).ToList();
	}

	public async Task<LeaveApplicationResponseDto> SubmitLeaveApplicationAsync(LeaveApplicationCreateDto dto)
	{
		Staff? staff = null;
		if (dto.StaffId > 0)
		{
			staff = await _schoolRepository.GetStaffByIdAsync(dto.StaffId);
		}
		if (staff == null && !string.IsNullOrWhiteSpace(dto.EmployeeId))
		{
			staff = await _context.Staff.FirstOrDefaultAsync(s => s.EmployeeId == dto.EmployeeId);
		}
		if (staff == null && dto.StaffId > 0)
		{
			staff = await _context.Staff.FirstOrDefaultAsync(s => s.EmployeeId != null && s.EmployeeId.Contains(dto.StaffId.ToString()));
		}
		if (staff == null)
		{
			staff = await _context.Staff.FirstOrDefaultAsync();
		}

		if (staff == null)
		{
			throw new NotFoundException($"Staff member could not be determined.");
		}

		var leaveType = (dto.LeaveTypeId > 0 ? await _schoolRepository.GetLeaveTypeByIdAsync(dto.LeaveTypeId) : null)
			?? (!string.IsNullOrWhiteSpace(dto.LeaveTypeCode) ? await _context.LeaveTypeConfigs.FirstOrDefaultAsync(lt => lt.Code == dto.LeaveTypeCode) : null)
			?? await _context.LeaveTypeConfigs.FirstOrDefaultAsync();

		if (leaveType == null)
		{
			throw new NotFoundException("No leave type configured. Please configure a leave type first.");
		}

		DateTime from = DateTime.TryParse(dto.FromDate, out var f) ? f : DateTime.UtcNow;
		DateTime to = DateTime.TryParse(dto.ToDate, out var t) ? t : DateTime.UtcNow;
		int days = Math.Max(1, (int)(to - from).TotalDays + 1);

		// Check for duplicate existing pending/approved request for same staff and dates
		var existingPending = await _context.LeaveApplications
			.Include(l => l.LeaveType)
			.Include(l => l.Staff)
			.FirstOrDefaultAsync(l =>
				l.StaffId == staff.StaffId &&
				l.FromDate.Date == from.Date &&
				l.ToDate.Date == to.Date &&
				(l.Status == "Pending" || l.Status == "Approved"));

		if (existingPending != null)
		{
			return new LeaveApplicationResponseDto
			{
				LeaveApplicationId = existingPending.LeaveApplicationId,
				StaffId = staff.StaffId,
				EmployeeId = staff.EmployeeId ?? "",
				StaffName = $"{staff.FirstName} {staff.LastName}".Trim(),
				Designation = staff.Designation ?? "",
				Department = staff.Department ?? "",
				Branch = staff.BranchName ?? "",
				EmployeeCategory = staff.EmployeeCategory ?? "Staff",
				LeaveTypeId = existingPending.LeaveTypeId,
				LeaveTypeName = existingPending.LeaveType?.Name ?? leaveType.Name,
				LeaveTypeCode = existingPending.LeaveType?.Code ?? leaveType.Code,
				FromDate = existingPending.FromDate.ToString("yyyy-MM-dd"),
				ToDate = existingPending.ToDate.ToString("yyyy-MM-dd"),
				IsHalfDay = existingPending.IsHalfDay,
				RequestedDays = existingPending.RequestedDays,
				Reason = existingPending.Reason,
				AppliedDate = existingPending.AppliedDate.ToString("yyyy-MM-dd"),
				Status = existingPending.Status,
				ApproverRemarks = existingPending.ApproverRemarks,
				ApprovedBy = existingPending.ApprovedBy
			};
		}

		var entity = new LeaveApplication
		{
			StaffId = staff.StaffId,
			LeaveTypeId = leaveType.LeaveTypeId,
			FromDate = from,
			ToDate = to,
			IsHalfDay = dto.IsHalfDay,
			RequestedDays = dto.IsHalfDay ? 1 : days,
			Reason = dto.Reason,
			AppliedDate = DateTime.UtcNow,
			Status = "Pending"
		};

		await _schoolRepository.AddLeaveApplicationAsync(entity);
		await _schoolRepository.SaveChangesAsync();

		return new LeaveApplicationResponseDto
		{
			LeaveApplicationId = entity.LeaveApplicationId,
			StaffId = staff.StaffId,
			EmployeeId = staff.EmployeeId ?? "",
			StaffName = $"{staff.FirstName} {staff.LastName}".Trim(),
			Designation = staff.Designation ?? "",
			Department = staff.Department ?? "",
			Branch = staff.BranchName ?? "",
			EmployeeCategory = staff.EmployeeCategory ?? "Staff",
			LeaveTypeId = entity.LeaveTypeId,
			LeaveTypeName = leaveType.Name,
			LeaveTypeCode = leaveType.Code,
			FromDate = entity.FromDate.ToString("yyyy-MM-dd"),
			ToDate = entity.ToDate.ToString("yyyy-MM-dd"),
			IsHalfDay = entity.IsHalfDay,
			RequestedDays = entity.RequestedDays,
			Reason = entity.Reason,
			AppliedDate = entity.AppliedDate.ToString("yyyy-MM-dd"),
			Status = entity.Status,
			ApproverRemarks = entity.ApproverRemarks,
			ApprovedBy = entity.ApprovedBy
		};
	}

	public async Task<LeaveApplicationResponseDto> UpdateLeaveStatusAsync(int applicationId, string status, string? approverRemarks = null, string? approvedBy = null)
	{
		var application = await _schoolRepository.GetLeaveApplicationByIdAsync(applicationId)
			?? throw new NotFoundException($"Leave application with ID {applicationId} not found.");

		var previousStatus = application.Status;
		application.Status = status;
		if (!string.IsNullOrWhiteSpace(approverRemarks)) application.ApproverRemarks = approverRemarks;
		if (!string.IsNullOrWhiteSpace(approvedBy)) application.ApprovedBy = approvedBy;

		if (!previousStatus.Equals("Approved", StringComparison.OrdinalIgnoreCase) && status.Equals("Approved", StringComparison.OrdinalIgnoreCase))
		{
			var staff = await _schoolRepository.GetStaffByIdAsync(application.StaffId);
			if (staff != null)
			{
				var code = (application.LeaveType?.Code ?? "").ToUpper();
				var name = (application.LeaveType?.Name ?? "").ToUpper();
				if (code.Contains("CL") || name.Contains("CASUAL"))
				{
					staff.CasualLeaveBalance = Math.Max(0, staff.CasualLeaveBalance - application.RequestedDays);
				}
				else if (code.Contains("SL") || name.Contains("SICK"))
				{
					staff.SickLeaveBalance = Math.Max(0, staff.SickLeaveBalance - application.RequestedDays);
				}
				else if (code.Contains("EL") || code.Contains("PL") || name.Contains("EARNED") || name.Contains("PAID"))
				{
					staff.EarnedLeaveBalance = Math.Max(0, staff.EarnedLeaveBalance - application.RequestedDays);
				}
				else
				{
					if (staff.CasualLeaveBalance >= application.RequestedDays)
					{
						staff.CasualLeaveBalance -= application.RequestedDays;
					}
					else
					{
						var remainder = application.RequestedDays - staff.CasualLeaveBalance;
						staff.CasualLeaveBalance = 0;
						staff.EarnedLeaveBalance = Math.Max(0, staff.EarnedLeaveBalance - remainder);
					}
				}
			}

			// Generate Staff Attendance Records
			var start = application.FromDate.Date;
			var end = application.ToDate.Date;

			for (var date = start; date <= end; date = date.AddDays(1))
			{
				var existingAttendance = await _context.StaffAttendances
					.FirstOrDefaultAsync(a => a.StaffId == application.StaffId && a.Date.Date == date);

				if (existingAttendance != null)
				{
					existingAttendance.Status = application.IsHalfDay ? "HalfDay" : "Leave";
					existingAttendance.Remarks = $"Approved Leave: {application.LeaveType?.Name ?? "Leave"}";
				}
				else
				{
					var newAttendance = new StaffAttendance
					{
						StaffId = application.StaffId,
						Date = date,
						Status = application.IsHalfDay ? "HalfDay" : "Leave",
						Remarks = $"Approved Leave: {application.LeaveType?.Name ?? "Leave"}",
						InTime = "00:00",
						OutTime = "00:00",
						AcademicYear = "2026-2027",
						Branch = staff?.BranchName ?? ""
					};
					await _context.StaffAttendances.AddAsync(newAttendance);
				}
			}
		}
		else if (previousStatus.Equals("Approved", StringComparison.OrdinalIgnoreCase) && !status.Equals("Approved", StringComparison.OrdinalIgnoreCase))
		{
			// Refund balance if previously approved leave is rejected or cancelled
			var staff = await _schoolRepository.GetStaffByIdAsync(application.StaffId);
			if (staff != null)
			{
				var code = (application.LeaveType?.Code ?? "").ToUpper();
				var name = (application.LeaveType?.Name ?? "").ToUpper();
				if (code.Contains("CL") || name.Contains("CASUAL")) staff.CasualLeaveBalance += application.RequestedDays;
				else if (code.Contains("SL") || name.Contains("SICK")) staff.SickLeaveBalance += application.RequestedDays;
				else if (code.Contains("EL") || code.Contains("PL") || name.Contains("EARNED") || name.Contains("PAID")) staff.EarnedLeaveBalance += application.RequestedDays;
				else staff.CasualLeaveBalance += application.RequestedDays;
			}
		}

		await _schoolRepository.SaveChangesAsync();

		return new LeaveApplicationResponseDto
		{
			LeaveApplicationId = application.LeaveApplicationId,
			StaffId = application.StaffId,
			EmployeeId = application.Staff?.EmployeeId ?? "N/A",
			StaffName = application.Staff != null ? $"{application.Staff.FirstName} {application.Staff.LastName}".Trim() : "N/A",
			Designation = application.Staff?.Designation ?? "N/A",
			Department = application.Staff?.Department ?? "N/A",
			Branch = application.Staff?.BranchName ?? "",
			EmployeeCategory = application.Staff?.EmployeeCategory ?? "Staff",
			LeaveTypeName = application.LeaveType?.Name ?? "N/A",
			LeaveTypeCode = application.LeaveType?.Code ?? "N/A",
			FromDate = application.FromDate.ToString("yyyy-MM-dd"),
			ToDate = application.ToDate.ToString("yyyy-MM-dd"),
			IsHalfDay = application.IsHalfDay,
			RequestedDays = application.RequestedDays,
			Reason = application.Reason,
			AppliedDate = application.AppliedDate.ToString("yyyy-MM-dd"),
			Status = application.Status,
			ApproverRemarks = application.ApproverRemarks,
			ApprovedBy = application.ApprovedBy
		};
	}

	public async Task<bool> DeleteLeaveApplicationAsync(int id)
	{
		var application = await _schoolRepository.GetLeaveApplicationByIdAsync(id);
		if (application != null)
		{
			if (application.Status.Equals("Approved", StringComparison.OrdinalIgnoreCase))
			{
				var staff = await _schoolRepository.GetStaffByIdAsync(application.StaffId);
				if (staff != null)
				{
					var code = (application.LeaveType?.Code ?? "").ToUpper();
					var name = (application.LeaveType?.Name ?? "").ToUpper();
					if (code.Contains("CL") || name.Contains("CASUAL")) staff.CasualLeaveBalance += application.RequestedDays;
					else if (code.Contains("SL") || name.Contains("SICK")) staff.SickLeaveBalance += application.RequestedDays;
					else if (code.Contains("EL") || code.Contains("PL") || name.Contains("EARNED") || name.Contains("PAID")) staff.EarnedLeaveBalance += application.RequestedDays;
					else staff.CasualLeaveBalance += application.RequestedDays;
				}
			}
			_context.LeaveApplications.Remove(application);
			await _context.SaveChangesAsync();
			return true;
		}
		return false;
	}

	public async Task<List<LeaveBalanceDto>> GetLeaveBalancesAsync()
	{
		var allStaff = await _context.Staff.ToListAsync();
		var allApprovedLeaves = await _context.LeaveApplications
			.Include(l => l.LeaveType)
			.Where(l => l.Status == "Approved")
			.ToListAsync();

		var leaveConfigs = await _context.LeaveTypeConfigs.AsNoTracking().ToListAsync();
		var clDef = leaveConfigs.FirstOrDefault(l => (l.Code != null && l.Code.ToUpper().Contains("CL")) || (l.Name != null && l.Name.ToUpper().Contains("CASUAL")))?.AnnualAllowance ?? 10;
		var slDef = leaveConfigs.FirstOrDefault(l => (l.Code != null && l.Code.ToUpper().Contains("SL")) || (l.Name != null && l.Name.ToUpper().Contains("SICK")))?.AnnualAllowance ?? 10;
		var elDef = leaveConfigs.FirstOrDefault(l => (l.Code != null && (l.Code.ToUpper().Contains("PL") || l.Code.ToUpper().Contains("EL"))) || (l.Name != null && (l.Name.ToUpper().Contains("EARNED") || l.Name.ToUpper().Contains("PAID"))))?.AnnualAllowance ?? 15;

		var result = new List<LeaveBalanceDto>();
		bool hasUpdates = false;

		foreach (var s in allStaff)
		{
			var staffLeaves = allApprovedLeaves.Where(l => l.StaffId == s.StaffId).ToList();
			int casualUsed = 0;
			int sickUsed = 0;
			int earnedUsed = 0;
			int otherUsed = 0;

			foreach (var l in staffLeaves)
			{
				var code = (l.LeaveType?.Code ?? "").ToUpper();
				var name = (l.LeaveType?.Name ?? "").ToUpper();
				if (code.Contains("CL") || name.Contains("CASUAL")) casualUsed += l.RequestedDays;
				else if (code.Contains("SL") || name.Contains("SICK")) sickUsed += l.RequestedDays;
				else if (code.Contains("EL") || code.Contains("PL") || name.Contains("EARNED") || name.Contains("PAID")) earnedUsed += l.RequestedDays;
				else otherUsed += l.RequestedDays;
			}

			int calculatedCasual = Math.Max(0, clDef - casualUsed - otherUsed);
			int calculatedSick = Math.Max(0, slDef - sickUsed);
			int calculatedEarned = Math.Max(0, elDef - earnedUsed);

			if (s.CasualLeaveBalance != calculatedCasual || s.SickLeaveBalance != calculatedSick || s.EarnedLeaveBalance != calculatedEarned)
			{
				s.CasualLeaveBalance = calculatedCasual;
				s.SickLeaveBalance = calculatedSick;
				s.EarnedLeaveBalance = calculatedEarned;
				hasUpdates = true;
			}

			result.Add(new LeaveBalanceDto
			{
				StaffId = s.StaffId,
				EmployeeId = s.EmployeeId ?? "",
				StaffName = $"{s.FirstName} {s.LastName}",
				Designation = s.Designation ?? "",
				CasualLeaveBalance = s.CasualLeaveBalance,
				SickLeaveBalance = s.SickLeaveBalance,
				EarnedLeaveBalance = s.EarnedLeaveBalance,
				TotalRemainingBalance = s.CasualLeaveBalance + s.SickLeaveBalance + s.EarnedLeaveBalance
			});
		}

		if (hasUpdates)
		{
			await _context.SaveChangesAsync();
		}

		return result;
	}

	public async Task<List<HolidayCalendarDto>> GetAllHolidaysAsync()
	{
		var holidays = await _schoolRepository.GetAllHolidaysAsync();
		return holidays.Select(h => new HolidayCalendarDto
		{
			HolidayId = h.HolidayId,
			Name = h.Name,
			Type = h.Type,
			FromDate = h.FromDate.ToString("yyyy-MM-dd"),
			ToDate = h.ToDate.ToString("yyyy-MM-dd"),
			ApplicableBranch = h.ApplicableBranch,
			Description = h.Description
		}).ToList();
	}

	public async Task<HolidayCalendarDto> CreateHolidayAsync(HolidayCalendarDto dto)
	{
		DateTime from = DateTime.TryParse(dto.FromDate, out var f) ? f : DateTime.UtcNow;
		DateTime to = DateTime.TryParse(dto.ToDate, out var t) ? t : DateTime.UtcNow;

		var holiday = new HolidayCalendar
		{
			Name = dto.Name,
			Type = dto.Type,
			FromDate = from,
			ToDate = to,
			ApplicableBranch = dto.ApplicableBranch,
			Description = dto.Description
		};

		await _schoolRepository.AddHolidayAsync(holiday);
		await _schoolRepository.SaveChangesAsync();

		dto.HolidayId = holiday.HolidayId;
		return dto;
	}

	public async Task<bool> DeleteHolidayAsync(int id)
	{
		var holiday = await _schoolRepository.GetHolidayByIdAsync(id)
			?? throw new NotFoundException($"Holiday with ID {id} not found.");

		_schoolRepository.RemoveHoliday(holiday);
		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	// --- STUDENT MANAGEMENT ---
	public async Task<PagedStudentResponseDto> GetAllStudentsAsync(StudentFilterDto filter)
	{
		filter ??= new StudentFilterDto();
		filter.PageNumber = filter.PageNumber < 1 ? 1 : filter.PageNumber;
		filter.PageSize = filter.PageSize is < 1 or > 10000 ? 10000 : filter.PageSize;

		return await _schoolRepository.GetAllStudentsAsync(filter);
	}

	public async Task<StudentDetailsDto> GetStudentByIdAsync(int studentId)
	{
		if (studentId <= 0)
			throw new InvalidOperationException("A valid student ID is required.");

		return await _schoolRepository.GetStudentByIdAsync(studentId)
			?? throw new NotFoundException($"Student with ID '{studentId}' not found.");
	}

	public async Task<StudentDetailsDto> CreateStudentAsync(CreateStudentDto dto)
	{
		await ValidateStudentReferencesAsync(
			dto.BranchId,
			dto.AcademicYearId,
			dto.ClassId,
			dto.SectionId);

		string? effectiveClassName = null;
		if (dto.ClassId > 0)
		{
			var cGrade = await _context.Classes.FindAsync(dto.ClassId);
			effectiveClassName = cGrade?.ClassName;
		}

		ValidateStudentAgeAndAdmissionDate(dto.DateOfBirth, dto.AdmissionDate, effectiveClassName);

		var admissionNumber = dto.AdmissionNumber?.Trim() ?? string.Empty;
		if (string.IsNullOrWhiteSpace(admissionNumber))
		{
			try
			{
				var genAdmission = await _settingsService.GenerateNextIdAsync("admission");
				admissionNumber = genAdmission?.NextId ?? $"ADM-{DateTime.UtcNow.Year}-{DateTime.UtcNow.Ticks % 10000:D4}";
			}
			catch
			{
				admissionNumber = $"ADM-{DateTime.UtcNow.Year}-{DateTime.UtcNow.Ticks % 10000:D4}";
			}
		}

		var rollNumber = dto.RollNumber?.Trim() ?? string.Empty;
		if (string.IsNullOrWhiteSpace(rollNumber))
		{
			try
			{
				var genStudent = await _settingsService.GenerateNextIdAsync("student");
				rollNumber = genStudent?.NextId ?? $"STU-{DateTime.UtcNow.Year}-{DateTime.UtcNow.Ticks % 10000:D4}";
			}
			catch
			{
				rollNumber = $"STU-{DateTime.UtcNow.Year}-{DateTime.UtcNow.Ticks % 10000:D4}";
			}
		}

		if (await _schoolRepository.AdmissionNumberExistsAsync(admissionNumber))
			throw new InvalidOperationException($"Admission number '{admissionNumber}' already exists.");

		if (await _schoolRepository.RollNumberExistsAsync(
			rollNumber,
			dto.AcademicYearId,
			dto.ClassId,
			dto.SectionId))
		{
			throw new InvalidOperationException(
				$"Roll number '{rollNumber}' already exists for the selected academic year, class, and section.");
		}

		var student = new Student
		{
			AdmissionNumber = admissionNumber,
			RollNumber = rollNumber,
			StudentName = dto.StudentName.Trim(),
			DateOfBirth = dto.DateOfBirth,
			Gender = Clean(dto.Gender),
			FatherName = Clean(dto.FatherName),
			FatherMobile = Clean(dto.FatherMobile),
			MotherName = Clean(dto.MotherName),
			MotherMobile = Clean(dto.MotherMobile),
			Email = Clean(dto.Email),
			MobileNumber = Clean(dto.MobileNumber),
			Address = Clean(dto.Address),
			BranchId = dto.BranchId,
			AcademicYearId = dto.AcademicYearId,
			ClassId = dto.ClassId,
			SectionId = dto.SectionId,
			Status = NormalizeStudentStatus(dto.Status),
			IsDeleted = false,
			CreatedAt = DateTime.UtcNow
		};

		await _schoolRepository.AddStudentAsync(student);
		await _schoolRepository.SaveChangesAsync();

		return await GetStudentByIdAsync(student.StudentId);
	}

	public async Task<StudentDetailsDto> UpdateStudentAsync(int studentId, UpdateStudentDto dto)
	{
		var student = await _schoolRepository.GetStudentEntityByIdAsync(studentId)
			?? throw new NotFoundException($"Student with ID '{studentId}' not found.");

		await ValidateStudentReferencesAsync(
			dto.BranchId,
			dto.AcademicYearId,
			dto.ClassId,
			dto.SectionId);

		string? effectiveClassName = null;
		if (dto.ClassId > 0)
		{
			var cGrade = await _context.Classes.FindAsync(dto.ClassId);
			effectiveClassName = cGrade?.ClassName;
		}

		ValidateStudentAgeAndAdmissionDate(dto.DateOfBirth, dto.AdmissionDate ?? student.CreatedAt, effectiveClassName);

		var admissionNumber = dto.AdmissionNumber.Trim();
		var rollNumber = dto.RollNumber.Trim();

		if (await _schoolRepository.AdmissionNumberExistsAsync(admissionNumber, studentId))
			throw new InvalidOperationException($"Admission number '{admissionNumber}' already exists.");

		if (!string.IsNullOrWhiteSpace(rollNumber) && await _schoolRepository.RollNumberExistsAsync(
			rollNumber,
			dto.AcademicYearId,
			dto.ClassId,
			dto.SectionId,
			studentId))
		{
			int rollSeq = 1;
			string basePrefix = "R-";
			var match = System.Text.RegularExpressions.Regex.Match(rollNumber, @"^([A-Za-z]+-?)");
			if (match.Success) basePrefix = match.Groups[1].Value;
			string candidateRoll = $"{basePrefix}{rollSeq}";
			while (await _schoolRepository.RollNumberExistsAsync(candidateRoll, dto.AcademicYearId, dto.ClassId, dto.SectionId, studentId))
			{
				rollSeq++;
				candidateRoll = $"{basePrefix}{rollSeq}";
			}
			rollNumber = candidateRoll;
		}

		student.AdmissionNumber = admissionNumber;
		student.RollNumber = rollNumber;
		student.StudentName = dto.StudentName.Trim();
		student.DateOfBirth = dto.DateOfBirth;
		student.Gender = Clean(dto.Gender);
		student.FatherName = Clean(dto.FatherName);
		student.FatherMobile = Clean(dto.FatherMobile);
		student.MotherName = Clean(dto.MotherName);
		student.MotherMobile = Clean(dto.MotherMobile);
		student.Email = Clean(dto.Email);
		student.MobileNumber = Clean(dto.MobileNumber);
		student.Address = Clean(dto.Address);
		student.BranchId = dto.BranchId;
		student.AcademicYearId = dto.AcademicYearId;
		student.ClassId = dto.ClassId;
		student.SectionId = dto.SectionId;
		student.Status = NormalizeStudentStatus(dto.Status);
		student.UpdatedAt = DateTime.UtcNow;

		await _schoolRepository.SaveChangesAsync();

		// Keep Admissions table in sync with Students table
		try
		{
			var adm = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(
				_context.Admissions, a => a.ApplicationNo == student.AdmissionNumber);
			if (adm != null)
			{
				var secObj = await _context.ClassSections.FindAsync(dto.SectionId);
				if (secObj != null)
				{
					adm.SectionLetter = (secObj.SectionName ?? "").Replace("Section", "", StringComparison.OrdinalIgnoreCase).Trim();
				}
				adm.RollNo = rollNumber;
				adm.ClassId = dto.ClassId;
				await _context.SaveChangesAsync();
			}
		}
		catch { }

		return await GetStudentByIdAsync(studentId);
	}

	public async Task<bool> UpdateStudentStatusAsync(int studentId, UpdateStudentStatusDto dto)
	{
		var student = await _schoolRepository.GetStudentEntityByIdAsync(studentId)
			?? throw new NotFoundException($"Student with ID '{studentId}' not found.");

		student.Status = NormalizeStudentStatus(dto.Status);
		student.UpdatedAt = DateTime.UtcNow;

		await _schoolRepository.SaveChangesAsync();
		return true;
	}

	public async Task<bool> DeleteStudentAsync(int studentId)
	{
		var student = await _schoolRepository.GetStudentEntityByIdAsync(studentId)
			?? throw new NotFoundException($"Student with ID '{studentId}' not found.");

		student.IsDeleted = true;
		student.Status = "Inactive";
		student.UpdatedAt = DateTime.UtcNow;

		var studentIdStr = student.StudentId.ToString();
		var admNo = student.AdmissionNumber ?? "";

		var targetAssignments = await _context.StudentFeeAssignments
			.Where(a => a.StudentId == studentIdStr || (!string.IsNullOrEmpty(admNo) && a.StudentId == admNo))
			.ToListAsync();

		foreach (var asg in targetAssignments)
		{
			asg.Status = "Inactive";
		}

		if (!string.IsNullOrWhiteSpace(student.AdmissionNumber))
		{
			var apps = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(
				_context.AdmissionApplications.Where(a => a.RegistrationNo == student.AdmissionNumber || a.AdmissionNo == student.AdmissionNumber || a.Id == studentId));
			foreach (var a in apps)
			{
				a.Status = "Deleted";
				a.IsDeleted = true;
			}

			var admissions = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(
				_context.Admissions.Where(a => a.ApplicationNo == student.AdmissionNumber));
			foreach (var adm in admissions)
			{
				adm.Status = "Deleted";
				adm.IsDeleted = true;
			}
		}

		await _schoolRepository.SaveChangesAsync();
		await _context.SaveChangesAsync();
		return true;
	}

	public Task<List<StudentDropdownDto>> GetAcademicYearDropdownAsync(string? search)
		=> _schoolRepository.GetAcademicYearDropdownAsync(search);

	public Task<List<StudentDropdownDto>> GetClassDropdownAsync(string? search)
		=> _schoolRepository.GetClassDropdownAsync(search);

	public async Task<List<StudentDropdownDto>> GetSectionDropdownAsync(int classId, string? search)
	{
		if (!await _schoolRepository.ClassGradeExistsAsync(classId))
			throw new NotFoundException($"Class with ID '{classId}' not found.");

		return await _schoolRepository.GetSectionDropdownAsync(classId, search);
	}

	private async Task ValidateStudentReferencesAsync(
		int branchId,
		int academicYearId,
		int classId,
		int sectionId)
	{
		if (!await _schoolRepository.BranchExistsAsync(branchId))
			throw new NotFoundException($"Branch with ID '{branchId}' not found.");

		if (!await _schoolRepository.AcademicYearExistsAsync(academicYearId))
			throw new NotFoundException($"Academic year with ID '{academicYearId}' not found.");

		if (!await _schoolRepository.ClassGradeExistsAsync(classId))
			throw new NotFoundException($"Class with ID '{classId}' not found.");

		if (!await _schoolRepository.SectionBelongsToClassAsync(sectionId, classId))
			throw new InvalidOperationException(
				$"Section with ID '{sectionId}' does not belong to class ID '{classId}'.");
	}

	private static string NormalizeStudentStatus(string? status)
	{
		if (string.IsNullOrWhiteSpace(status))
			return "Active";

		if (status.Equals("Active", StringComparison.OrdinalIgnoreCase))
			return "Active";

		if (status.Equals("Inactive", StringComparison.OrdinalIgnoreCase))
			return "Inactive";

		throw new InvalidOperationException("Student status must be either 'Active' or 'Inactive'.");
	}

	private static string? Clean(string? value)
		=> string.IsNullOrWhiteSpace(value) ? null : value.Trim();

	private void ValidateStudentAgeAndAdmissionDate(DateTime? dob, DateTime? admissionDate, string? className)
	{
		if (!dob.HasValue) return;

		var effectiveAdmissionDate = admissionDate ?? DateTime.UtcNow.Date;
		var dobDate = dob.Value.Date;
		var admDate = effectiveAdmissionDate.Date;

		if (admDate < dobDate)
		{
			throw new InvalidOperationException("Date of Admission cannot be earlier than Date of Birth.");
		}

		if (string.IsNullOrWhiteSpace(className)) return;

		int minAge = GetMinimumAgeForClass(className);
		if (minAge <= 0) return;

		// Calculate exact completed age at admission date
		int age = admDate.Year - dobDate.Year;
		if (admDate.Month < dobDate.Month || (admDate.Month == dobDate.Month && admDate.Day < dobDate.Day))
		{
			age--;
		}

		if (age < minAge)
		{
			throw new InvalidOperationException("Student does not meet the minimum age requirement for the selected class.");
		}
	}

	private static int GetMinimumAgeForClass(string className)
	{
		var lower = (className ?? "").Trim().ToLowerInvariant();
		if (string.IsNullOrWhiteSpace(lower)) return 0;

		if (lower.Contains("nursery") || lower.Contains("playgroup") || lower.Contains("play"))
			return 3;
		if (lower.Contains("lkg") || lower.Contains("pp1") || lower.Contains("pp-1") || lower.Contains("pre-kg"))
			return 4;
		if (lower.Contains("ukg") || lower.Contains("pp2") || lower.Contains("pp-2") || lower.Contains("kg"))
			return 5;

		var match = System.Text.RegularExpressions.Regex.Match(lower, @"\d+");
		if (match.Success && int.TryParse(match.Value, out int grade))
		{
			if (grade >= 1 && grade <= 12)
			{
				return grade + 5;
			}
		}

		return 0;
	}
}
