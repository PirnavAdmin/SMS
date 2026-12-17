using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Finbuckle.MultiTenant;
using SMS.Api.Models.AcademicManagement;

namespace SMS.Api.Models.Sports
{
    [MultiTenant]
    [Table("sports_master")]
    public class Sport
    {
        [Key]
        public int SportId { get; set; }

        [Required]
        [MaxLength(40)]
        public string SportCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(120)]
        public string SportName { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string SportCategory { get; set; } = "Team"; // Individual / Team

        [Required]
        [MaxLength(30)]
        public string SportType { get; set; } = "Outdoor"; // Indoor / Outdoor

        public string? Description { get; set; }

        public int MinPlayers { get; set; } = 1;

        public int MaxPlayers { get; set; } = 15;

        [Required]
        [MaxLength(20)]
        public string GenderEligibility { get; set; } = "Both"; // Boys / Girls / Both

        [MaxLength(60)]
        public string? AgeGroup { get; set; }

        public string? RequiredEquipmentJson { get; set; }

        public string? ImageUrl { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Active"; // Active / Inactive

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }

        public ICollection<SportsRegistration> Registrations { get; set; } = new List<SportsRegistration>();
        public ICollection<SportsTeam> Teams { get; set; } = new List<SportsTeam>();
        public ICollection<SportsEvent> Events { get; set; } = new List<SportsEvent>();
        public ICollection<SportsTimetable> Timetables { get; set; } = new List<SportsTimetable>();
    }

    [MultiTenant]
    [Table("sports_coaches")]
    public class CoachAssignment
    {
        [Key]
        public int CoachId { get; set; }

        [Required]
        [MaxLength(40)]
        public string CoachCode { get; set; } = string.Empty;

        public int? StaffId { get; set; }

        [ForeignKey(nameof(StaffId))]
        public Staff? Staff { get; set; }

        [MaxLength(50)]
        public string? EmployeeId { get; set; }

        [Required]
        [MaxLength(150)]
        public string CoachName { get; set; } = string.Empty;

        [MaxLength(150)]
        public string Department { get; set; } = "Physical Education & Sports Department";

        [MaxLength(120)]
        public string Designation { get; set; } = "Sports Coach";

        public string? SportSpecializationJson { get; set; }

        [MaxLength(350)]
        public string? Certifications { get; set; }

        public string? AssignedSportIdsJson { get; set; }

        [MaxLength(250)]
        public string? Qualification { get; set; }

        [MaxLength(100)]
        public string? Experience { get; set; }

        [MaxLength(30)]
        public string? ContactNumber { get; set; }

        [MaxLength(150)]
        public string? Email { get; set; }

        public string? AssignedClassesJson { get; set; }

        public string? AssignedClassIdsJson { get; set; }

        [Required]
        [MaxLength(30)]
        public string EmploymentType { get; set; } = "Permanent"; // Permanent / Contract / External

        public DateTime? JoiningDate { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Active"; // Active / Inactive

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("sports_registrations")]
    public class SportsRegistration
    {
        [Key]
        public int RegistrationId { get; set; }

        [Required]
        [MaxLength(40)]
        public string RegistrationCode { get; set; } = string.Empty;

        public int? AcademicYearId { get; set; }
        [ForeignKey(nameof(AcademicYearId))]
        public AcademicYear? AcademicYearRef { get; set; }

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required]
        public int StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student Student { get; set; } = null!;

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        public int? EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent? Event { get; set; }

        public DateTime RegistrationDate { get; set; } = DateTime.UtcNow;

        [MaxLength(80)]
        public string? ParticipationCategory { get; set; }

        [Required]
        [MaxLength(30)]
        public string SkillLevel { get; set; } = "Beginner"; // Beginner / Intermediate / Advanced

        public string? PreviousExperience { get; set; }
        public string? PreviousAchievements { get; set; }

        [MaxLength(60)]
        public string MedicalFitnessStatus { get; set; } = "Fit";

        public string? MedicalCertificateUrl { get; set; }

        public string? MedicalRestrictions { get; set; }

        [MaxLength(150)]
        public string? EmergencyContact { get; set; }

        public DateTime? FitnessAssessmentDate { get; set; }

        public bool ParentConsent { get; set; } = false;

        [MaxLength(20)]
        public string ConsentStatus { get; set; } = "Pending"; // Pending / Provided / Declined

        public DateTime? ConsentDate { get; set; }

        public string? ConsentDocumentUrl { get; set; }

        public int? AssignedCoachId { get; set; }
        [ForeignKey(nameof(AssignedCoachId))]
        public CoachAssignment? AssignedCoach { get; set; }

        [Required]
        [MaxLength(20)]
        public string RegistrationStatus { get; set; } = "Pending"; // Pending / Approved / Rejected

        public string? Remarks { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("sports_teams")]
    public class SportsTeam
    {
        [Key]
        public int TeamId { get; set; }

        [Required]
        [MaxLength(40)]
        public string TeamCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(150)]
        public string TeamName { get; set; } = string.Empty;

        public int? AcademicYearId { get; set; }
        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        [Required]
        [MaxLength(20)]
        public string TeamCategory { get; set; } = "Boys"; // Boys / Girls / Mixed

        [MaxLength(80)]
        public string? ClassGroup { get; set; }

        [MaxLength(40)]
        public string? Section { get; set; }

        [MaxLength(50)]
        public string? AgeCategory { get; set; }

        public int? CaptainStudentId { get; set; }
        [ForeignKey(nameof(CaptainStudentId))]
        public Student? CaptainStudent { get; set; }

        public int? ViceCaptainStudentId { get; set; }
        [ForeignKey(nameof(ViceCaptainStudentId))]
        public Student? ViceCaptainStudent { get; set; }

        public int? AssignedCoachId { get; set; }
        [ForeignKey(nameof(AssignedCoachId))]
        public CoachAssignment? AssignedCoach { get; set; }

        public int MaxTeamSize { get; set; } = 15;

        public DateTime FormationDate { get; set; } = DateTime.UtcNow;

        [Required]
        [MaxLength(20)]
        public string TeamStatus { get; set; } = "Active"; // Active / Inactive / Archived

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }

        public ICollection<SportsTeamMember> Members { get; set; } = new List<SportsTeamMember>();
    }

    [MultiTenant]
    [Table("sports_team_members")]
    public class SportsTeamMember
    {
        [Key]
        public int TeamMemberId { get; set; }

        [Required]
        public int TeamId { get; set; }
        [ForeignKey(nameof(TeamId))]
        public SportsTeam Team { get; set; } = null!;

        [Required]
        public int StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student Student { get; set; } = null!;

        [MaxLength(80)]
        public string? Position { get; set; }

        [MaxLength(20)]
        public string? JerseyNumber { get; set; }

        [MaxLength(30)]
        public string MemberRole { get; set; } = "Player"; // Player / Captain / Vice Captain

        [MaxLength(30)]
        public string FitnessStatus { get; set; } = "Fit";

        public DateTime JoinedDate { get; set; } = DateTime.UtcNow;

        [MaxLength(20)]
        public string Status { get; set; } = "Active";

        public bool IsDeleted { get; set; }
    }

    [MultiTenant]
    [Table("sports_events")]
    public class SportsEvent
    {
        [Key]
        public int EventId { get; set; }

        [Required]
        [MaxLength(40)]
        public string EventCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(200)]
        public string EventName { get; set; } = string.Empty;

        public int? AcademicYearId { get; set; }
        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string EventType { get; set; } = "Tournament"; // Sports Day / Tournament / Competition

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        [Required]
        [MaxLength(40)]
        public string CompetitionLevel { get; set; } = "Intra-School"; // Intra-School / Inter-School / District / State / National

        [Required]
        [MaxLength(20)]
        public string ParticipantType { get; set; } = "Individual"; // Individual / Team

        public DateTime EventDate { get; set; }

        [MaxLength(30)]
        public string StartTime { get; set; } = string.Empty;

        [MaxLength(30)]
        public string EndTime { get; set; } = string.Empty;

        [MaxLength(150)]
        public string Venue { get; set; } = string.Empty;

        public string? EligibleClassesJson { get; set; }

        [MaxLength(20)]
        public string GenderCategory { get; set; } = "Both";

        [MaxLength(50)]
        public string? AgeCategory { get; set; }

        public int MaxParticipants { get; set; } = 100;

        public DateTime? RegistrationStartDate { get; set; }
        public DateTime? RegistrationDeadline { get; set; }

        [MaxLength(150)]
        public string? EventCoordinator { get; set; }

        public string? ParticipatingSchoolsJson { get; set; }

        [MaxLength(150)]
        public string? WinnerName { get; set; }

        [MaxLength(150)]
        public string? RunnerUpName { get; set; }

        public int? AssignedCoachId { get; set; }
        [ForeignKey(nameof(AssignedCoachId))]
        public CoachAssignment? AssignedCoach { get; set; }

        public string? EventDescription { get; set; }

        [Required]
        [MaxLength(30)]
        public string EventStatus { get; set; } = "Upcoming"; // Upcoming / Ongoing / Completed / Cancelled

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }

        public ICollection<SportsEventParticipant> Participants { get; set; } = new List<SportsEventParticipant>();
        public ICollection<SportsCompetitionMatch> Matches { get; set; } = new List<SportsCompetitionMatch>();
    }

    [MultiTenant]
    [Table("sports_event_participants")]
    public class SportsEventParticipant
    {
        [Key]
        public int ParticipantId { get; set; }

        [Required]
        public int EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent Event { get; set; } = null!;

        [Required]
        [MaxLength(20)]
        public string ParticipantType { get; set; } = "Individual"; // Individual / Team

        public int? StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student? Student { get; set; }

        public int? TeamId { get; set; }
        [ForeignKey(nameof(TeamId))]
        public SportsTeam? Team { get; set; }

        [MaxLength(100)]
        public string? MatchRound { get; set; }

        public DateTime RegistrationDate { get; set; } = DateTime.UtcNow;

        [MaxLength(20)]
        public string AttendanceStatus { get; set; } = "Registered"; // Registered / Present / Absent / Excused

        public string? Remarks { get; set; }

        public bool IsDeleted { get; set; }
    }

    [MultiTenant]
    [Table("sports_timetables")]
    public class SportsTimetable
    {
        [Key]
        public int TimetableId { get; set; }

        [Required]
        [MaxLength(40)]
        public string TimetableCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        public int? ClassId { get; set; }
        [MaxLength(80)]
        public string? ClassName { get; set; }

        public int? SectionId { get; set; }
        [MaxLength(40)]
        public string? SectionName { get; set; }

        public int? CoachId { get; set; }
        [ForeignKey(nameof(CoachId))]
        public CoachAssignment? Coach { get; set; }

        [Required]
        [MaxLength(20)]
        public string DayOfWeek { get; set; } = "Monday";

        [Required]
        [MaxLength(20)]
        public string StartTime { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string EndTime { get; set; } = string.Empty;

        [Required]
        [MaxLength(150)]
        public string GroundVenue { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string SessionType { get; set; } = "Practice"; // Practice / Training / Competition / Sports Day / Tournament

        [MaxLength(150)]
        public string? SessionTitle { get; set; }

        public bool IsTemporary { get; set; } = true;

        public DateTime? EffectiveFrom { get; set; }

        public DateTime? EffectiveTo { get; set; }

        public int? EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent? Event { get; set; }

        public int MaxStudents { get; set; } = 30;

        public string? Remarks { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Active"; // Active / Inactive

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("sports_attendances")]
    public class SportsAttendance
    {
        [Key]
        public int AttendanceId { get; set; }

        [Required]
        [MaxLength(40)]
        public string AttendanceCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        public DateTime AttendanceDate { get; set; }

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        [Required]
        [MaxLength(30)]
        public string SessionType { get; set; } = "Practice";

        public int? TimetableId { get; set; }
        [ForeignKey(nameof(TimetableId))]
        public SportsTimetable? Timetable { get; set; }

        public int? EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent? Event { get; set; }

        public int? CoachId { get; set; }
        [ForeignKey(nameof(CoachId))]
        public CoachAssignment? Coach { get; set; }

        [MaxLength(80)]
        public string? ClassName { get; set; }

        [MaxLength(40)]
        public string? SectionName { get; set; }

        [Required]
        public int StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student Student { get; set; } = null!;

        [Required]
        [MaxLength(20)]
        public string AttendanceStatus { get; set; } = "Present"; // Present / Absent / Late / Excused

        public string? Remarks { get; set; }

        [MaxLength(120)]
        public string? MarkedBy { get; set; }

        [MaxLength(60)]
        public string? MarkedByRole { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("sports_results")]
    public class SportsResult
    {
        [Key]
        public int ResultId { get; set; }

        [Required]
        [MaxLength(40)]
        public string ResultCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required]
        public int EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent Event { get; set; } = null!;

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        [MaxLength(40)]
        public string CompetitionLevel { get; set; } = "Intra-School";

        [MaxLength(80)]
        public string? CompetitionCategory { get; set; }

        [Required]
        [MaxLength(20)]
        public string ParticipantType { get; set; } = "Individual"; // Individual / Team

        public int? StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student? Student { get; set; }

        public int? TeamId { get; set; }
        [ForeignKey(nameof(TeamId))]
        public SportsTeam? Team { get; set; }

        [MaxLength(80)]
        public string? MatchRound { get; set; }

        [MaxLength(120)]
        public string? Score { get; set; }

        [Required]
        [MaxLength(30)]
        public string Position { get; set; } = "Participation"; // 1st / 2nd / 3rd / Participation

        [Required]
        [MaxLength(20)]
        public string MedalType { get; set; } = "None"; // Gold / Silver / Bronze / None

        [MaxLength(200)]
        public string? AchievementTitle { get; set; }

        public string? AchievementDescription { get; set; }

        public DateTime AchievementDate { get; set; } = DateTime.UtcNow;

        [MaxLength(80)]
        public string? CertificateNumber { get; set; }

        public string? CertificateFileUrl { get; set; }

        public string? Remarks { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("sports_achievements")]
    public class SportsAchievement
    {
        [Key]
        public int AchievementId { get; set; }

        public int? ResultId { get; set; }
        [ForeignKey(nameof(ResultId))]
        public SportsResult? Result { get; set; }

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        public int? EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent? Event { get; set; }

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        [Required]
        public int StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student Student { get; set; } = null!;

        public int? TeamId { get; set; }
        [ForeignKey(nameof(TeamId))]
        public SportsTeam? Team { get; set; }

        [MaxLength(40)]
        public string CompetitionLevel { get; set; } = "Intra-School";

        [MaxLength(30)]
        public string Position { get; set; } = "Participation";

        [MaxLength(20)]
        public string MedalType { get; set; } = "None";

        [Required]
        [MaxLength(200)]
        public string AchievementTitle { get; set; } = string.Empty;

        public string? AchievementDescription { get; set; }

        public DateTime AchievementDate { get; set; } = DateTime.UtcNow;

        [MaxLength(80)]
        public string? CertificateNumber { get; set; }

        public string? CertificateFileUrl { get; set; }

        public string? Remarks { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    [MultiTenant]
    [Table("sports_equipments")]
    public class SportsEquipment
    {
        [Key]
        public int EquipmentId { get; set; }

        [Required]
        [MaxLength(40)]
        public string EquipmentCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(150)]
        public string EquipmentName { get; set; } = string.Empty;

        public int? SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport? Sport { get; set; }

        [MaxLength(80)]
        public string? SportCategory { get; set; }

        [MaxLength(80)]
        public string? EquipmentType { get; set; }

        public int TotalQuantity { get; set; }
        public int AvailableQuantity { get; set; }
        public int DamagedQuantity { get; set; }
        public int LostQuantity { get; set; }

        public DateTime? PurchaseDate { get; set; }

        [Column(TypeName = "decimal(18,2)")]
        public decimal PurchaseCost { get; set; }

        [MaxLength(150)]
        public string? SupplierName { get; set; }

        [MaxLength(150)]
        public string? StorageLocation { get; set; }

        [Required]
        [MaxLength(30)]
        public string EquipmentCondition { get; set; } = "Good"; // Good / Damaged / Under Repair

        public int? AssignedCoachId { get; set; }
        [ForeignKey(nameof(AssignedCoachId))]
        public CoachAssignment? AssignedCoach { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Active"; // Active / Low Stock / Out of Stock / Inactive

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }

        public ICollection<SportsEquipmentTransaction> Transactions { get; set; } = new List<SportsEquipmentTransaction>();
    }

    [MultiTenant]
    [Table("sports_equipment_transactions")]
    public class SportsEquipmentTransaction
    {
        [Key]
        public int TransactionId { get; set; }

        [Required]
        [MaxLength(40)]
        public string TransactionCode { get; set; } = string.Empty;

        [Required]
        public int EquipmentId { get; set; }
        [ForeignKey(nameof(EquipmentId))]
        public SportsEquipment Equipment { get; set; } = null!;

        [Required]
        [MaxLength(30)]
        public string TransactionType { get; set; } = "Issue"; // Issue / Return / Damage / Repair

        public int Quantity { get; set; }

        public int? CoachId { get; set; }
        [ForeignKey(nameof(CoachId))]
        public CoachAssignment? Coach { get; set; }

        [MaxLength(150)]
        public string? IssuedToName { get; set; }

        public DateTime IssuedDate { get; set; } = DateTime.UtcNow;
        public DateTime? ExpectedReturnDate { get; set; }
        public DateTime? ReturnedDate { get; set; }

        [MaxLength(40)]
        public string? ConditionOnReturn { get; set; }

        public int ReturnedQuantity { get; set; }
        public int DamagedQuantity { get; set; }
        public int LostQuantity { get; set; }

        public string? Remarks { get; set; }

        [MaxLength(120)]
        public string? HandledBy { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Issued"; // Issued / Returned / Partially Returned / Damaged

        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    [MultiTenant]
    [Table("sports_competition_matches")]
    public class SportsCompetitionMatch
    {
        [Key]
        public int MatchId { get; set; }

        [Required]
        [MaxLength(40)]
        public string MatchCode { get; set; } = string.Empty;

        [Required]
        public int EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent Event { get; set; } = null!;

        [Required]
        [MaxLength(150)]
        public string MatchTitle { get; set; } = string.Empty;

        [MaxLength(80)]
        public string? MatchRound { get; set; }

        [MaxLength(150)]
        public string? OpponentSchool { get; set; }

        public string? OpponentDetails { get; set; }

        public int? TeamId { get; set; }
        [ForeignKey(nameof(TeamId))]
        public SportsTeam? Team { get; set; }

        public DateTime MatchDate { get; set; }

        [MaxLength(30)]
        public string? MatchTime { get; set; }

        [MaxLength(150)]
        public string? Venue { get; set; }

        [MaxLength(60)]
        public string? TeamScore { get; set; }

        [MaxLength(60)]
        public string? OpponentScore { get; set; }

        [MaxLength(150)]
        public string? WinnerName { get; set; }

        [MaxLength(150)]
        public string? RunnerUpName { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Scheduled"; // Scheduled / In Progress / Completed / Cancelled

        public string? Remarks { get; set; }

        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }
    }

    [MultiTenant]
    [Table("sports_incidents")]
    public class SportsIncident
    {
        [Key]
        public int IncidentId { get; set; }

        [Required]
        [MaxLength(40)]
        public string IncidentCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(40)]
        public string AcademicYear { get; set; } = string.Empty;

        [Required]
        public int StudentId { get; set; }
        [ForeignKey(nameof(StudentId))]
        public Student Student { get; set; } = null!;

        [Required]
        public int SportId { get; set; }
        [ForeignKey(nameof(SportId))]
        public Sport Sport { get; set; } = null!;

        public int? EventId { get; set; }
        [ForeignKey(nameof(EventId))]
        public SportsEvent? Event { get; set; }

        public int? TimetableId { get; set; }
        [ForeignKey(nameof(TimetableId))]
        public SportsTimetable? Timetable { get; set; }

        public DateTime IncidentDateTime { get; set; } = DateTime.UtcNow;

        [Required]
        public string InjuryDescription { get; set; } = string.Empty;

        [Required]
        [MaxLength(60)]
        public string InjuryType { get; set; } = "Sprain"; // Sprain / Fracture / Abrasion / Muscle Pull / Concussion / Heat Exhaustion / Other

        [Required]
        [MaxLength(30)]
        public string Severity { get; set; } = "Minor"; // Minor / Moderate / Severe / Critical

        public bool FirstAidProvided { get; set; }
        public string? FirstAidDetails { get; set; }

        public bool HospitalReferral { get; set; }
        public string? HospitalDetails { get; set; }

        public bool ParentNotified { get; set; }
        public DateTime? ParentNotifiedAt { get; set; }

        [Required]
        [MaxLength(40)]
        public string RecoveryStatus { get; set; } = "Under Observation"; // Under Observation / Resting / Recovering / Cleared to Play

        public string? FollowUpRemarks { get; set; }

        [MaxLength(120)]
        public string? ReportedBy { get; set; }

        public int? BranchId { get; set; }
        [MaxLength(120)]
        public string? BranchName { get; set; }

        public bool IsDeleted { get; set; }
        [MaxLength(120)]
        public string? CreatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        [MaxLength(120)]
        public string? UpdatedBy { get; set; }
        public DateTime? UpdatedAt { get; set; }
    }
}
