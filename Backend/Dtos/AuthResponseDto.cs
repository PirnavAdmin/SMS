namespace SMS.Api.Dtos.Auth;

public record AuthResponseDto(
    int UserId,
    string? FullName,
    string Token,
    List<string> Roles,
    string? Email = null,
    string? MobileNumber = null,
    string? Avatar = null,
    string? Branch = null,
    string? EmployeeId = null,
    int? StaffId = null,
    int? StudentId = null,
    string? AdmissionNo = null,
    string? RollNo = null,
    string? ClassName = null,
    string? Section = null,
    string? Designation = null,
    string? Department = null,
    string? EmployeeCategory = null
);
