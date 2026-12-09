using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace SMS.Api.Dtos.Health;

public class StudentHealthProfileUpsertDto
{
    public int StudentId { get; set; }
    public string? BloodGroup { get; set; }
    public string? BloodGroupStatus { get; set; } // Unknown | Not Verified | Verified
    public string? KnownAllergies { get; set; }
    public string? ExistingMedicalConditions { get; set; }
    public string? ChronicConditions { get; set; }
    public string? DietaryRestrictions { get; set; }
    public string? EmergencyContactName { get; set; }
    public string? EmergencyContactPhone { get; set; }
    public string? EmergencyContactRelation { get; set; }
    public string? ClassroomSafetyAlert { get; set; }
    public bool ShareSafetyAlertWithTeachers { get; set; }
    public bool ParentConsentRequired { get; set; } = true;
}

public class StaffHealthProfileUpsertDto
{
    public int StaffId { get; set; }
    public string? BloodGroup { get; set; }
    public string? BloodGroupStatus { get; set; }
    public decimal? HeightCm { get; set; }
    public decimal? WeightKg { get; set; }
    public string? KnownAllergies { get; set; }
    public string? ExistingMedicalInfo { get; set; }
    public string? EmergencyContactName { get; set; }
    public string? EmergencyContactPhone { get; set; }
}

public class HealthMeasurementCreateDto
{
    public string PersonType { get; set; } = "Student"; // Student | Staff
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public decimal HeightCm { get; set; }
    public decimal WeightKg { get; set; }
    public DateTime? MeasurementDate { get; set; }
    public string? Source { get; set; }
    public string? Notes { get; set; }
}

public class InfirmaryVisitCreateDto
{
    public string PersonType { get; set; } = "Student"; // Student | Staff
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public DateTime? VisitDateTime { get; set; }
    public string ComplaintCategory { get; set; } = "General";
    public string? Symptoms { get; set; }
    public string? InjuryDetails { get; set; }
    public string? Temperature { get; set; }
    [Range(30.0, 45.0)]
    public decimal? TemperatureC { get; set; }
    public string? BloodPressure { get; set; }
    [Range(50, 250)]
    public int? Systolic { get; set; }
    [Range(30, 160)]
    public int? Diastolic { get; set; }
    public string? Pulse { get; set; }
    [Range(30, 240)]
    public int? PulseBpm { get; set; }
    public string? OxygenSaturation { get; set; }
    [Range(50, 100)]
    public int? Spo2 { get; set; }
    public decimal? HeightCm { get; set; }
    public decimal? WeightKg { get; set; }
    public string? AssessmentNotes { get; set; }
    public string? Treatment { get; set; }
    public string? FirstAid { get; set; }
    public string? MedicineAdministered { get; set; }
    public bool ParentContacted { get; set; }
    public string? ParentContactStatus { get; set; }
    public bool DoctorReferralRequired { get; set; }
    public string? VisitOutcome { get; set; }
    public DateTime? DischargeTime { get; set; }
    public bool AutoNotifyParent { get; set; } = true;
    public bool OverrideAllergyWarning { get; set; } = false;
    public string? AllergyOverrideReason { get; set; }
    public List<MedicationAdminCreateDto>? Medications { get; set; }
}

public class MedicationAdminCreateDto
{
    public int VisitId { get; set; }
    public string MedicineName { get; set; } = string.Empty;
    public string? Dosage { get; set; }
    public string? Route { get; set; }
    public string? Frequency { get; set; }
    public string? Notes { get; set; }
    public bool OverrideAllergyWarning { get; set; } = false;
    public string? AllergyOverrideReason { get; set; }
}

public class InfirmaryReferralCreateDto
{
    public int? VisitId { get; set; }
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public string ReferredToHospital { get; set; } = string.Empty;
    public string? DoctorName { get; set; }
    public string? Reason { get; set; }
    public string Urgency { get; set; } = "Routine";
    public DateTime? ReferralDate { get; set; }
    public string? Status { get; set; }
    public string? FollowUpNotes { get; set; }
}

public class PrescriptionItemDto
{
    public string MedicineName { get; set; } = string.Empty;
    public string? Dosage { get; set; }
    public string? Route { get; set; }
    public string? Frequency { get; set; }
    public string? Duration { get; set; }
    public string? Instructions { get; set; }
}

public class PrescriptionCreateDto
{
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public int? RelatedVisitId { get; set; }
    public string DoctorName { get; set; } = string.Empty;
    public string? DoctorRegistrationNo { get; set; }
    public DateTime? PrescriptionDate { get; set; }
    public string? Diagnosis { get; set; }
    public string? DocumentUrl { get; set; }
    public string? DocumentName { get; set; }
    public int? ParentPrescriptionId { get; set; }
    public DateTime? FollowUpDate { get; set; }
    public bool OverrideAllergyWarning { get; set; } = false;
    public string? AllergyOverrideReason { get; set; }
    public List<PrescriptionItemDto> Items { get; set; } = new();
}

public class CheckupScheduleCreateDto
{
    public string ExaminationName { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string ExaminationType { get; set; } = "General Physical Examination";
    public string? TargetClasses { get; set; }
    public string TargetAudience { get; set; } = "Student";
    public string FrequencyType { get; set; } = "OneTime"; // OneTime | Quarterly | SemiAnnual | Annual | CustomDays
    public int? CustomIntervalDays { get; set; }
    public DateTime ScheduledDate { get; set; }
    public DateTime? StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public string? AssignedMedicalStaff { get; set; }
    public string? Location { get; set; }
    public bool RequiresParentConsent { get; set; }
    public bool NotifyParents { get; set; } = true;
}

public class CheckupConsentSubmitDto
{
    public int ScheduleId { get; set; }
    public int StudentId { get; set; }
    public string ConsentStatus { get; set; } = "Approved"; // Approved | Declined
    public string? Remarks { get; set; }
}

public class CheckupResultCreateDto
{
    public int ScheduleId { get; set; }
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public DateTime? ExaminationDate { get; set; }
    public decimal? HeightCm { get; set; }
    public decimal? WeightKg { get; set; }
    public string? BloodPressure { get; set; }
    public string? VisionResult { get; set; }
    public string? DentalResult { get; set; }
    public string? HearingResult { get; set; }
    public string? GeneralObservations { get; set; }
    public string? DoctorsFindings { get; set; }
    public string? Recommendations { get; set; }
    public bool FollowUpRequired { get; set; }
    public DateTime? NextCheckupDate { get; set; }
    public string? Status { get; set; }
}

public class FollowUpAppointmentCreateDto
{
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public int? RelatedVisitId { get; set; }
    public int? RelatedCheckupResultId { get; set; }
    public int? RelatedPrescriptionId { get; set; }
    public DateTime ScheduledDate { get; set; }
    public string? Reason { get; set; }
    public string? AssignedDoctor { get; set; }
    public string? Status { get; set; }
    public string? Notes { get; set; }
}

public class VisitCommunicationDto
{
    public string? Message { get; set; }
    public string? CallType { get; set; } // audio | video
    public string? AttachmentUrl { get; set; }
    public string? AttachmentName { get; set; }
    public string? Channel { get; set; } // InApp | SMS | WhatsApp | Push
}

public class HealthSettingsUpdateDto
{
    public bool NotifyParentOnInfirmaryVisit { get; set; } = true;
    public bool ShowTreatmentToParent { get; set; } = true;
    public bool ShowMedicinesToParent { get; set; } = true;
    public bool AllowTeacherHealthAlerts { get; set; } = true;
    public bool RequireConsentForCheckups { get; set; } = false;
    public int DefaultCheckupReminderDays { get; set; } = 7;
    public bool AutoGenerateRecurringCheckups { get; set; } = true;
    public bool AllergyCheckEnabled { get; set; } = false;
    public bool AbnormalVitalsCheckEnabled { get; set; } = false;
    public bool UseOfficialGrowthTables { get; set; } = false;
    public string? VitalThresholdsJson { get; set; }
    public string? ThresholdsReviewedByDoctor { get; set; }
}

public class TeacherInfirmaryRequestCreateDto
{
    public int StudentId { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string Urgency { get; set; } = "Normal"; // Normal | Urgent
    public DateTime? LeftClassAt { get; set; }
}

public class BookDoctorAppointmentDto
{
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public int? MeasurementId { get; set; }
    public int? DoctorUserId { get; set; }
    public string DoctorName { get; set; } = string.Empty;
    public string? DoctorEmail { get; set; }
    public DateTime ScheduledDate { get; set; }
    public string? Reason { get; set; }
    public string? Notes { get; set; }
    public string? AppointmentMode { get; set; } = "Virtual"; // Virtual | In-Person
}

public class AppointmentStatusUpdateDto
{
    public string Status { get; set; } = "Completed";
    public string? Notes { get; set; }
}

public class PagedResultDto<T>
{
    public List<T> Items { get; set; } = new();
    public int Total { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
}

public class MedicalDocumentResponseDto
{
    public int Id { get; set; }
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public int? RelatedVisitId { get; set; }
    public int? RelatedPrescriptionId { get; set; }
    public string DocumentType { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string FileUrl { get; set; } = string.Empty;
    public string? FileName { get; set; }
    public string? ContentType { get; set; }
    public long FileSizeBytes { get; set; }
    public bool IsConfidential { get; set; }
    public string? UploadedByName { get; set; }
    public int? BranchId { get; set; }
    public DateTime UploadedAt { get; set; }
}

public class InfirmaryVisitResponseDto
{
    public int Id { get; set; }
    public string VisitCode { get; set; } = string.Empty;
    public string PersonType { get; set; } = "Student";
    public int? StudentId { get; set; }
    public int? StaffId { get; set; }
    public string? PersonName { get; set; }
    public DateTime VisitDateTime { get; set; }
    public string ComplaintCategory { get; set; } = string.Empty;
    public string? Symptoms { get; set; }
    public string? InjuryDetails { get; set; }
    public string? Temperature { get; set; }
    public decimal? TemperatureC { get; set; }
    public string? BloodPressure { get; set; }
    public int? Systolic { get; set; }
    public int? Diastolic { get; set; }
    public string? Pulse { get; set; }
    public int? PulseBpm { get; set; }
    public string? OxygenSaturation { get; set; }
    public int? Spo2 { get; set; }
    public decimal? HeightCm { get; set; }
    public decimal? WeightKg { get; set; }
    public string? AssessmentNotes { get; set; }
    public string? Treatment { get; set; }
    public string? FirstAid { get; set; }
    public string? MedicineAdministered { get; set; }
    public bool ParentContacted { get; set; }
    public string? ParentContactStatus { get; set; }
    public bool DoctorReferralRequired { get; set; }
    public string? VisitOutcome { get; set; }
    public DateTime? DischargeTime { get; set; }
    public string? AttendingMedicalStaff { get; set; }
    public List<string> AbnormalVitalsAlerts { get; set; } = new();
    public bool PromptReferToDoctor { get; set; }
}
