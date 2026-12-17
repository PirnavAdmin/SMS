using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace SMS.Api.Dtos.Sports
{
    public class SportDto
    {
        public int SportId { get; set; }
        public string SportCode { get; set; } = string.Empty;
        public string SportName { get; set; } = string.Empty;
        public string SportCategory { get; set; } = "Team";
        public string SportType { get; set; } = "Outdoor";
        public string? Description { get; set; }
        public int MinPlayers { get; set; }
        public int MaxPlayers { get; set; }
        public string GenderEligibility { get; set; } = "Both";
        public string? AgeGroup { get; set; }
        public List<string> RequiredEquipment { get; set; } = new();
        public string? ImageUrl { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
        public int RegisteredCount { get; set; }
        public int TeamCount { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    public class UpsertSportDto
    {
        [Required, MaxLength(120)]
        public string SportName { get; set; } = string.Empty;
        [Required, MaxLength(40)]
        public string SportCode { get; set; } = string.Empty;
        [Required, MaxLength(30)]
        public string SportCategory { get; set; } = "Team";
        [Required, MaxLength(30)]
        public string SportType { get; set; } = "Outdoor";
        public string? Description { get; set; }
        public int MinPlayers { get; set; } = 1;
        public int MaxPlayers { get; set; } = 15;
        public string GenderEligibility { get; set; } = "Both";
        public string? AgeGroup { get; set; }
        public List<string>? RequiredEquipment { get; set; }
        public string? ImageUrl { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
    }

    public class CoachDto
    {
        public int CoachId { get; set; }
        public string CoachCode { get; set; } = string.Empty;
        public int? StaffId { get; set; }
        public string? EmployeeId { get; set; }
        public string CoachName { get; set; } = string.Empty;
        public string Department { get; set; } = "Physical Education & Sports Department";
        public string Designation { get; set; } = "Sports Coach";
        public List<string> SportSpecialization { get; set; } = new();
        public string? Certifications { get; set; }
        public List<int> AssignedSportIds { get; set; } = new();
        public string? Qualification { get; set; }
        public string? Experience { get; set; }
        public string? ContactNumber { get; set; }
        public string? Email { get; set; }
        public List<int> AssignedClassIds { get; set; } = new();
        public List<string> AssignedClasses { get; set; } = new();
        public List<string> AssignedTeams { get; set; } = new();
        public string EmploymentType { get; set; } = "Permanent";
        public string EmploymentStatus { get; set; } = "Active";
        public bool IsStaffActive { get; set; } = true;
        public DateTime? JoiningDate { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
        public int WeeklySessionsCount { get; set; }
        public int ActiveTeamsCount { get; set; }
    }

    public class UpsertCoachDto
    {
        [Required(ErrorMessage = "Please select an existing Sports Department staff member.")]
        public int? StaffId { get; set; }
        public string? EmployeeId { get; set; }
        [MaxLength(150)]
        public string? CoachName { get; set; }
        public string? Department { get; set; }
        public string? Designation { get; set; }
        public List<string>? SportSpecialization { get; set; }
        public string? Certifications { get; set; }
        public List<int>? AssignedSportIds { get; set; }
        public string? Qualification { get; set; }
        public string? Experience { get; set; }
        public string? ContactNumber { get; set; }
        public string? Email { get; set; }
        public List<int>? AssignedClassIds { get; set; }
        public List<string>? AssignedClasses { get; set; }
        public string? EmploymentType { get; set; }
        public DateTime? JoiningDate { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
    }

    public class RegistrationDto
    {
        public int RegistrationId { get; set; }
        public string RegistrationCode { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public int StudentId { get; set; }
        public string AdmissionNumber { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string ClassName { get; set; } = string.Empty;
        public string SectionName { get; set; } = string.Empty;
        public string? Gender { get; set; }
        public DateTime? DateOfBirth { get; set; }
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public int? EventId { get; set; }
        public string? EventCode { get; set; }
        public string? EventName { get; set; }
        public int? EventMaxParticipants { get; set; }
        public int? EventApprovedCount { get; set; }
        public DateTime RegistrationDate { get; set; }
        public string? ParticipationCategory { get; set; }
        public string SkillLevel { get; set; } = "Beginner";
        public string? PreviousExperience { get; set; }
        public string? PreviousAchievements { get; set; }
        public string MedicalFitnessStatus { get; set; } = "Fit";
        public string? MedicalCertificateUrl { get; set; }
        public string? MedicalRestrictions { get; set; }
        public string? EmergencyContact { get; set; }
        public DateTime? FitnessAssessmentDate { get; set; }
        public bool ParentConsent { get; set; }
        public string ConsentStatus { get; set; } = "Pending";
        public DateTime? ConsentDate { get; set; }
        public string? ConsentDocumentUrl { get; set; }
        public int? AssignedCoachId { get; set; }
        public string? AssignedCoachName { get; set; }
        public string RegistrationStatus { get; set; } = "Pending";
        public string? Remarks { get; set; }
        public string? BranchName { get; set; }
    }

    public class UpsertRegistrationDto
    {
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        [Required]
        public int StudentId { get; set; }
        [Required]
        public int SportId { get; set; }
        public int? EventId { get; set; }
        public DateTime? RegistrationDate { get; set; }
        public string? ParticipationCategory { get; set; }
        public string SkillLevel { get; set; } = "Beginner";
        public string? PreviousExperience { get; set; }
        public string? PreviousAchievements { get; set; }
        public string MedicalFitnessStatus { get; set; } = "Fit";
        public string? MedicalCertificateUrl { get; set; }
        public string? MedicalRestrictions { get; set; }
        public string? EmergencyContact { get; set; }
        public DateTime? FitnessAssessmentDate { get; set; }
        public bool ParentConsent { get; set; } = false;
        public string? ConsentStatus { get; set; }
        public DateTime? ConsentDate { get; set; }
        public string? ConsentDocumentUrl { get; set; }
        public int? AssignedCoachId { get; set; }
        public string RegistrationStatus { get; set; } = "Pending";
        public string? Remarks { get; set; }
        public string? BranchName { get; set; }
    }

    public class ParentConsentActionDto
    {
        public bool ParentConsent { get; set; }
        public string ConsentStatus { get; set; } = "Provided"; // Provided / Declined
        public string? ConsentDocumentUrl { get; set; }
        public string? Remarks { get; set; }
    }

    public class UpdateRegistrationStatusDto
    {
        [Required]
        public string Status { get; set; } = "Approved";
        public int? AssignedCoachId { get; set; }
        public string? Remarks { get; set; }
    }

    public class TeamMemberDto
    {
        public int TeamMemberId { get; set; }
        public int StudentId { get; set; }
        public string AdmissionNumber { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string ClassName { get; set; } = string.Empty;
        public string SectionName { get; set; } = string.Empty;
        public string? Gender { get; set; }
        public string? Position { get; set; }
        public string? JerseyNumber { get; set; }
        public string MemberRole { get; set; } = "Player";
        public string FitnessStatus { get; set; } = "Fit";
        public DateTime JoinedDate { get; set; }
    }

    public class TeamDto
    {
        public int TeamId { get; set; }
        public string TeamCode { get; set; } = string.Empty;
        public string TeamName { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public string TeamCategory { get; set; } = "Boys";
        public string? ClassGroup { get; set; }
        public string? Section { get; set; }
        public string? AgeCategory { get; set; }
        public int? CaptainStudentId { get; set; }
        public string? CaptainName { get; set; }
        public int? ViceCaptainStudentId { get; set; }
        public string? ViceCaptainName { get; set; }
        public int? AssignedCoachId { get; set; }
        public string? AssignedCoachName { get; set; }
        public int MaxTeamSize { get; set; }
        public DateTime FormationDate { get; set; }
        public string TeamStatus { get; set; } = "Active";
        public string? BranchName { get; set; }
        public int MembersCount { get; set; }
        public int AchievementsCount { get; set; }
        public List<TeamMemberDto> Members { get; set; } = new();
    }

    public class UpsertTeamDto
    {
        [Required, MaxLength(150)]
        public string TeamName { get; set; } = string.Empty;
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        [Required]
        public int SportId { get; set; }
        public string TeamCategory { get; set; } = "Boys";
        public string? ClassGroup { get; set; }
        public string? Section { get; set; }
        public string? AgeCategory { get; set; }
        public int? CaptainStudentId { get; set; }
        public int? ViceCaptainStudentId { get; set; }
        public int? AssignedCoachId { get; set; }
        public int MaxTeamSize { get; set; } = 15;
        public DateTime? FormationDate { get; set; }
        public string TeamStatus { get; set; } = "Active";
        public string? BranchName { get; set; }
        public List<TeamMemberInputDto>? Members { get; set; }
    }

    public class TeamMemberInputDto
    {
        public int StudentId { get; set; }
        public string? Position { get; set; }
        public string? JerseyNumber { get; set; }
        public string MemberRole { get; set; } = "Player";
        public string FitnessStatus { get; set; } = "Fit";
    }

    public class SportsEventDto
    {
        public int EventId { get; set; }
        public string EventCode { get; set; } = string.Empty;
        public string EventName { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public string EventType { get; set; } = "Tournament";
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public string CompetitionLevel { get; set; } = "Intra-School";
        public string ParticipantType { get; set; } = "Individual";
        public DateTime EventDate { get; set; }
        public string StartTime { get; set; } = string.Empty;
        public string EndTime { get; set; } = string.Empty;
        public string Venue { get; set; } = string.Empty;
        public List<string> EligibleClasses { get; set; } = new();
        public string GenderCategory { get; set; } = "Both";
        public string? AgeCategory { get; set; }
        public int MaxParticipants { get; set; }
        public DateTime? RegistrationStartDate { get; set; }
        public DateTime? RegistrationDeadline { get; set; }
        public string? EventCoordinator { get; set; }
        public List<string> ParticipatingSchools { get; set; } = new();
        public string? WinnerName { get; set; }
        public string? RunnerUpName { get; set; }
        public int MatchesCount { get; set; }
        public int? AssignedCoachId { get; set; }
        public string? AssignedCoachName { get; set; }
        public string? EventDescription { get; set; }
        public string EventStatus { get; set; } = "Upcoming";
        public string? BranchName { get; set; }
        public int ParticipantsCount { get; set; }
    }

    public class UpsertSportsEventDto
    {
        [Required, MaxLength(200)]
        public string EventName { get; set; } = string.Empty;
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        public string EventType { get; set; } = "Tournament";
        [Required]
        public int SportId { get; set; }
        public string CompetitionLevel { get; set; } = "Intra-School";
        public string ParticipantType { get; set; } = "Individual";
        [Required]
        public DateTime EventDate { get; set; }
        public string StartTime { get; set; } = "09:00 AM";
        public string EndTime { get; set; } = "04:00 PM";
        public string Venue { get; set; } = string.Empty;
        public List<string>? EligibleClasses { get; set; }
        public string GenderCategory { get; set; } = "Both";
        public string? AgeCategory { get; set; }
        public int MaxParticipants { get; set; } = 100;
        public DateTime? RegistrationStartDate { get; set; }
        public DateTime? RegistrationDeadline { get; set; }
        public string? EventCoordinator { get; set; }
        public List<string>? ParticipatingSchools { get; set; }
        public string? WinnerName { get; set; }
        public string? RunnerUpName { get; set; }
        public int? AssignedCoachId { get; set; }
        public string? EventDescription { get; set; }
        public string EventStatus { get; set; } = "Upcoming";
        public string? BranchName { get; set; }
    }

    public class EventParticipantDto
    {
        public int ParticipantId { get; set; }
        public int EventId { get; set; }
        public string ParticipantType { get; set; } = "Individual";
        public int? StudentId { get; set; }
        public string? StudentName { get; set; }
        public string? AdmissionNumber { get; set; }
        public string? ClassName { get; set; }
        public int? TeamId { get; set; }
        public string? TeamName { get; set; }
        public string? MatchRound { get; set; }
        public DateTime RegistrationDate { get; set; }
        public string AttendanceStatus { get; set; } = "Registered";
        public int? RegistrationId { get; set; }
        public string? ApprovalStatus { get; set; }
        public string? Remarks { get; set; }
    }

    public class AddEventParticipantDto
    {
        public string ParticipantType { get; set; } = "Individual";
        public int? StudentId { get; set; }
        public int? TeamId { get; set; }
        public string? MatchRound { get; set; }
        public string? Remarks { get; set; }
    }

    public class SportsTimetableDto
    {
        public int TimetableId { get; set; }
        public string TimetableCode { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public int? ClassId { get; set; }
        public string? ClassName { get; set; }
        public int? SectionId { get; set; }
        public string? SectionName { get; set; }
        public int? CoachId { get; set; }
        public string? CoachName { get; set; }
        public string DayOfWeek { get; set; } = "Monday";
        public string StartTime { get; set; } = string.Empty;
        public string EndTime { get; set; } = string.Empty;
        public string GroundVenue { get; set; } = string.Empty;
        public string SessionType { get; set; } = "Practice";
        public string? SessionTitle { get; set; }
        public bool IsTemporary { get; set; } = true;
        public DateTime? EffectiveFrom { get; set; }
        public DateTime? EffectiveTo { get; set; }
        public int? EventId { get; set; }
        public string? EventName { get; set; }
        public string Source { get; set; } = "Temporary"; // Temporary | Academic
        public bool IsReadOnly { get; set; }
        public string? PeriodName { get; set; }
        public string? SubjectName { get; set; }
        public int MaxStudents { get; set; }
        public string? Remarks { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
    }

    public class UpsertTimetableDto
    {
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        [Required]
        public int SportId { get; set; }
        public int? ClassId { get; set; }
        public string? ClassName { get; set; }
        public int? SectionId { get; set; }
        public string? SectionName { get; set; }
        public int? CoachId { get; set; }
        [Required]
        public string DayOfWeek { get; set; } = "Monday";
        [Required]
        public string StartTime { get; set; } = string.Empty;
        [Required]
        public string EndTime { get; set; } = string.Empty;
        [Required]
        public string GroundVenue { get; set; } = string.Empty;
        public string SessionType { get; set; } = "Practice";
        [MaxLength(150)]
        public string? SessionTitle { get; set; }
        public bool IsTemporary { get; set; } = true;
        public DateTime? EffectiveFrom { get; set; }
        public DateTime? EffectiveTo { get; set; }
        public int? EventId { get; set; }
        public int MaxStudents { get; set; } = 30;
        public string? Remarks { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
    }

    public class SportsAttendanceDto
    {
        public int AttendanceId { get; set; }
        public string AttendanceCode { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public DateTime AttendanceDate { get; set; }
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public string SessionType { get; set; } = "Practice";
        public int? TimetableId { get; set; }
        public int? EventId { get; set; }
        public string? EventName { get; set; }
        public int? CoachId { get; set; }
        public string? CoachName { get; set; }
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        public int StudentId { get; set; }
        public string AdmissionNumber { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string AttendanceStatus { get; set; } = "Present";
        public string? Remarks { get; set; }
        public string? MarkedBy { get; set; }
        public string? MarkedByRole { get; set; }
    }

    public class BulkSportsAttendanceDto
    {
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        [Required]
        public DateTime AttendanceDate { get; set; }
        [Required]
        public int SportId { get; set; }
        public string SessionType { get; set; } = "Practice";
        public int? TimetableId { get; set; }
        public int? EventId { get; set; }
        public int? CoachId { get; set; }
        public string? ClassName { get; set; }
        public string? SectionName { get; set; }
        public string? BranchName { get; set; }
        [Required]
        public List<StudentAttendanceEntryDto> Entries { get; set; } = new();
    }

    public class StudentAttendanceEntryDto
    {
        public int StudentId { get; set; }
        public string AttendanceStatus { get; set; } = "Present";
        public string? Remarks { get; set; }
    }

    public class SportsResultDto
    {
        public int ResultId { get; set; }
        public string ResultCode { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public int EventId { get; set; }
        public string EventName { get; set; } = string.Empty;
        public string EventStatus { get; set; } = string.Empty;
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public string CompetitionLevel { get; set; } = "Intra-School";
        public string? CompetitionCategory { get; set; }
        public string ParticipantType { get; set; } = "Individual";
        public int? StudentId { get; set; }
        public string? StudentName { get; set; }
        public string? AdmissionNumber { get; set; }
        public int? TeamId { get; set; }
        public string? TeamName { get; set; }
        public string? MatchRound { get; set; }
        public string? Score { get; set; }
        public string Position { get; set; } = "Participation";
        public string MedalType { get; set; } = "None";
        public string? AchievementTitle { get; set; }
        public string? AchievementDescription { get; set; }
        public DateTime AchievementDate { get; set; }
        public string? CertificateNumber { get; set; }
        public string? CertificateFileUrl { get; set; }
        public string? Remarks { get; set; }
    }

    public class UpsertSportsResultDto
    {
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        [Required]
        public int EventId { get; set; }
        [Required]
        public int SportId { get; set; }
        public string CompetitionLevel { get; set; } = "Intra-School";
        public string? CompetitionCategory { get; set; }
        public string ParticipantType { get; set; } = "Individual";
        public int? StudentId { get; set; }
        public int? TeamId { get; set; }
        public string? MatchRound { get; set; }
        public string? Score { get; set; }
        public string Position { get; set; } = "Participation";
        public string MedalType { get; set; } = "None";
        public string? AchievementTitle { get; set; }
        public string? AchievementDescription { get; set; }
        public DateTime? AchievementDate { get; set; }
        public string? CertificateNumber { get; set; }
        public string? CertificateFileUrl { get; set; }
        public string? Remarks { get; set; }
        public string? BranchName { get; set; }
    }

    public class SportsAchievementDto
    {
        public int AchievementId { get; set; }
        public int? ResultId { get; set; }
        public string AcademicYear { get; set; } = string.Empty;
        public int? EventId { get; set; }
        public string? EventName { get; set; }
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public int StudentId { get; set; }
        public string StudentName { get; set; } = string.Empty;
        public string AdmissionNumber { get; set; } = string.Empty;
        public string ClassName { get; set; } = string.Empty;
        public int? TeamId { get; set; }
        public string? TeamName { get; set; }
        public string CompetitionLevel { get; set; } = "Intra-School";
        public string Position { get; set; } = "Participation";
        public string MedalType { get; set; } = "None";
        public string AchievementTitle { get; set; } = string.Empty;
        public string? AchievementDescription { get; set; }
        public DateTime AchievementDate { get; set; }
        public string? CertificateNumber { get; set; }
        public string? CertificateFileUrl { get; set; }
        public string? Remarks { get; set; }
    }

    public class SportsEquipmentDto
    {
        public int EquipmentId { get; set; }
        public string EquipmentCode { get; set; } = string.Empty;
        public string EquipmentName { get; set; } = string.Empty;
        public int? SportId { get; set; }
        public string? SportName { get; set; }
        public string? SportCategory { get; set; }
        public string? EquipmentType { get; set; }
        public int TotalQuantity { get; set; }
        public int AvailableQuantity { get; set; }
        public int IssuedQuantity { get; set; }
        public int DamagedQuantity { get; set; }
        public int LostQuantity { get; set; }
        public DateTime? PurchaseDate { get; set; }
        public decimal PurchaseCost { get; set; }
        public string? SupplierName { get; set; }
        public string? StorageLocation { get; set; }
        public string EquipmentCondition { get; set; } = "Good";
        public int? AssignedCoachId { get; set; }
        public string? AssignedCoachName { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
    }

    public class UpsertEquipmentDto
    {
        [Required, MaxLength(150)]
        public string EquipmentName { get; set; } = string.Empty;
        [Required, MaxLength(40)]
        public string EquipmentCode { get; set; } = string.Empty;
        public int? SportId { get; set; }
        public string? SportCategory { get; set; }
        public string? EquipmentType { get; set; }
        public int TotalQuantity { get; set; }
        public int DamagedQuantity { get; set; }
        public int LostQuantity { get; set; }
        public DateTime? PurchaseDate { get; set; }
        public decimal PurchaseCost { get; set; }
        public string? SupplierName { get; set; }
        public string? StorageLocation { get; set; }
        public string EquipmentCondition { get; set; } = "Good";
        public int? AssignedCoachId { get; set; }
        public string Status { get; set; } = "Active";
        public string? BranchName { get; set; }
    }

    public class IssueEquipmentDto
    {
        [Required]
        public int EquipmentId { get; set; }
        [Required]
        public int Quantity { get; set; }
        public int? CoachId { get; set; }
        public string? IssuedToName { get; set; }
        public DateTime? IssuedDate { get; set; }
        public DateTime? ExpectedReturnDate { get; set; }
        public string? Remarks { get; set; }
    }

    public class ReturnEquipmentDto
    {
        [Required]
        public int TransactionId { get; set; }
        [Required]
        public int ReturnedQuantity { get; set; }
        public int DamagedQuantity { get; set; }
        public int LostQuantity { get; set; }
        public string ConditionOnReturn { get; set; } = "Good";
        public string? Remarks { get; set; }
    }

    public class EquipmentTransactionDto
    {
        public int TransactionId { get; set; }
        public string TransactionCode { get; set; } = string.Empty;
        public int EquipmentId { get; set; }
        public string EquipmentName { get; set; } = string.Empty;
        public string EquipmentCode { get; set; } = string.Empty;
        public string TransactionType { get; set; } = "Issue";
        public int Quantity { get; set; }
        public int? CoachId { get; set; }
        public string? CoachName { get; set; }
        public string? IssuedToName { get; set; }
        public DateTime IssuedDate { get; set; }
        public DateTime? ExpectedReturnDate { get; set; }
        public DateTime? ReturnedDate { get; set; }
        public string? ConditionOnReturn { get; set; }
        public int ReturnedQuantity { get; set; }
        public int DamagedQuantity { get; set; }
        public int LostQuantity { get; set; }
        public string? Remarks { get; set; }
        public string? HandledBy { get; set; }
        public string Status { get; set; } = "Issued";
    }

    public class CompetitionMatchDto
    {
        public int MatchId { get; set; }
        public string MatchCode { get; set; } = string.Empty;
        public int EventId { get; set; }
        public string MatchTitle { get; set; } = string.Empty;
        public string? MatchRound { get; set; }
        public string? OpponentSchool { get; set; }
        public string? OpponentDetails { get; set; }
        public int? TeamId { get; set; }
        public string? TeamName { get; set; }
        public DateTime MatchDate { get; set; }
        public string? MatchTime { get; set; }
        public string? Venue { get; set; }
        public string? TeamScore { get; set; }
        public string? OpponentScore { get; set; }
        public string? WinnerName { get; set; }
        public string? RunnerUpName { get; set; }
        public string Status { get; set; } = "Scheduled";
        public string? Remarks { get; set; }
    }

    public class UpsertCompetitionMatchDto
    {
        [Required, MaxLength(150)]
        public string MatchTitle { get; set; } = string.Empty;
        public string? MatchRound { get; set; }
        public string? OpponentSchool { get; set; }
        public string? OpponentDetails { get; set; }
        public int? TeamId { get; set; }
        public DateTime? MatchDate { get; set; }
        public string? MatchTime { get; set; }
        public string? Venue { get; set; }
        public string? TeamScore { get; set; }
        public string? OpponentScore { get; set; }
        public string? WinnerName { get; set; }
        public string? RunnerUpName { get; set; }
        public string Status { get; set; } = "Scheduled";
        public string? Remarks { get; set; }
    }

    public class SportsIncidentDto
    {
        public int IncidentId { get; set; }
        public string IncidentCode { get; set; } = string.Empty;
        public string AcademicYear { get; set; } = string.Empty;
        public int StudentId { get; set; }
        public string AdmissionNumber { get; set; } = string.Empty;
        public string StudentName { get; set; } = string.Empty;
        public string ClassName { get; set; } = string.Empty;
        public string SectionName { get; set; } = string.Empty;
        public int SportId { get; set; }
        public string SportName { get; set; } = string.Empty;
        public int? EventId { get; set; }
        public string? EventName { get; set; }
        public int? TimetableId { get; set; }
        public string? TimetableSummary { get; set; }
        public DateTime IncidentDateTime { get; set; }
        public string InjuryDescription { get; set; } = string.Empty;
        public string InjuryType { get; set; } = "Sprain";
        public string Severity { get; set; } = "Minor";
        public bool FirstAidProvided { get; set; }
        public string? FirstAidDetails { get; set; }
        public bool HospitalReferral { get; set; }
        public string? HospitalDetails { get; set; }
        public bool ParentNotified { get; set; }
        public DateTime? ParentNotifiedAt { get; set; }
        public string RecoveryStatus { get; set; } = "Under Observation";
        public string? FollowUpRemarks { get; set; }
        public string? ReportedBy { get; set; }
        public string? BranchName { get; set; }
    }

    public class UpsertSportsIncidentDto
    {
        [Required]
        public string AcademicYear { get; set; } = string.Empty;
        [Required]
        public int StudentId { get; set; }
        [Required]
        public int SportId { get; set; }
        public int? EventId { get; set; }
        public int? TimetableId { get; set; }
        public DateTime? IncidentDateTime { get; set; }
        [Required]
        public string InjuryDescription { get; set; } = string.Empty;
        public string InjuryType { get; set; } = "Sprain";
        public string Severity { get; set; } = "Minor";
        public bool FirstAidProvided { get; set; }
        public string? FirstAidDetails { get; set; }
        public bool HospitalReferral { get; set; }
        public string? HospitalDetails { get; set; }
        public bool ParentNotified { get; set; }
        public DateTime? ParentNotifiedAt { get; set; }
        public string RecoveryStatus { get; set; } = "Under Observation";
        public string? FollowUpRemarks { get; set; }
        public string? BranchName { get; set; }
    }

    public class SportsIncidentNotificationResultDto
    {
        public bool EmailSent { get; set; }
        public List<string> EmailRecipients { get; set; } = new();
        public string? EmailError { get; set; }

        public bool SmsSent { get; set; }
        public List<string> SmsRecipients { get; set; } = new();
        public string? SmsError { get; set; }

        public bool PortalSent { get; set; }
        public string? PortalReceiverId { get; set; }
        public string? PortalError { get; set; }

        public bool AnyDelivered => EmailSent || SmsSent || PortalSent;
        public string Summary { get; set; } = string.Empty;
    }
}
