using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Finbuckle.MultiTenant.EntityFrameworkCore;

namespace SMS.Api.Models.Health;

[MultiTenant]
[Table("student_health_profiles")]
public class StudentHealthProfile
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("student_id")]
    public int StudentId { get; set; }

    [MaxLength(15)]
    [Column("blood_group")]
    public string BloodGroup { get; set; } = "Unknown";

    [MaxLength(30)]
    [Column("blood_group_status")]
    public string BloodGroupStatus { get; set; } = "Unknown"; // Unknown | Not Verified | Verified

    [MaxLength(1000)]
    [Column("known_allergies")]
    public string? KnownAllergies { get; set; }

    [MaxLength(1500)]
    [Column("existing_medical_conditions")]
    public string? ExistingMedicalConditions { get; set; }

    [MaxLength(1000)]
    [Column("chronic_conditions")]
    public string? ChronicConditions { get; set; }

    [MaxLength(500)]
    [Column("dietary_restrictions")]
    public string? DietaryRestrictions { get; set; }

    [MaxLength(150)]
    [Column("emergency_contact_name")]
    public string? EmergencyContactName { get; set; }

    [MaxLength(30)]
    [Column("emergency_contact_phone")]
    public string? EmergencyContactPhone { get; set; }

    [MaxLength(60)]
    [Column("emergency_contact_relation")]
    public string? EmergencyContactRelation { get; set; }

    [MaxLength(500)]
    [Column("classroom_safety_alert")]
    public string? ClassroomSafetyAlert { get; set; }

    [Column("share_safety_alert_with_teachers")]
    public bool ShareSafetyAlertWithTeachers { get; set; } = false;

    [Column("parent_consent_required")]
    public bool ParentConsentRequired { get; set; } = true;

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [MaxLength(150)]
    [Column("created_by")]
    public string? CreatedBy { get; set; }

    [MaxLength(150)]
    [Column("updated_by")]
    public string? UpdatedBy { get; set; }
}

[MultiTenant]
[Table("staff_health_profiles")]
public class StaffHealthProfile
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("staff_id")]
    public int StaffId { get; set; }

    [MaxLength(15)]
    [Column("blood_group")]
    public string BloodGroup { get; set; } = "Unknown";

    [MaxLength(30)]
    [Column("blood_group_status")]
    public string BloodGroupStatus { get; set; } = "Unknown"; // Unknown | Not Verified | Verified

    [Column("height_cm", TypeName = "decimal(6,2)")]
    public decimal? HeightCm { get; set; }

    [Column("weight_kg", TypeName = "decimal(6,2)")]
    public decimal? WeightKg { get; set; }

    [Column("bmi", TypeName = "decimal(5,2)")]
    public decimal? Bmi { get; set; }

    [MaxLength(1000)]
    [Column("known_allergies")]
    public string? KnownAllergies { get; set; }

    [MaxLength(1500)]
    [Column("existing_medical_info")]
    public string? ExistingMedicalInfo { get; set; }

    [MaxLength(150)]
    [Column("emergency_contact_name")]
    public string? EmergencyContactName { get; set; }

    [MaxLength(30)]
    [Column("emergency_contact_phone")]
    public string? EmergencyContactPhone { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [MaxLength(150)]
    [Column("created_by")]
    public string? CreatedBy { get; set; }

    [MaxLength(150)]
    [Column("updated_by")]
    public string? UpdatedBy { get; set; }
}

[MultiTenant]
[Table("health_measurements")]
public class HealthMeasurement
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student"; // Student | Staff

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("height_cm", TypeName = "decimal(6,2)")]
    public decimal HeightCm { get; set; }

    [Column("weight_kg", TypeName = "decimal(6,2)")]
    public decimal WeightKg { get; set; }

    [Column("bmi", TypeName = "decimal(5,2)")]
    public decimal Bmi { get; set; }

    [MaxLength(80)]
    [Column("growth_reference_category")]
    public string? GrowthReferenceCategory { get; set; }

    [Column("measurement_date")]
    public DateTime MeasurementDate { get; set; } = DateTime.UtcNow;

    [MaxLength(150)]
    [Column("recorded_by")]
    public string? RecordedBy { get; set; }

    [MaxLength(40)]
    [Column("source")]
    public string Source { get; set; } = "Manual"; // Manual | Checkup | Infirmary

    [MaxLength(500)]
    [Column("notes")]
    public string? Notes { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("academic_year_id")]
    public int? AcademicYearId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("infirmary_visits")]
public class InfirmaryVisit
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(40)]
    [Column("visit_code")]
    public string VisitCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student"; // Student | Staff

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("visit_date_time")]
    public DateTime VisitDateTime { get; set; } = DateTime.UtcNow;

    [Required]
    [MaxLength(100)]
    [Column("complaint_category")]
    public string ComplaintCategory { get; set; } = "General";

    [MaxLength(1500)]
    [Column("symptoms")]
    public string? Symptoms { get; set; }

    [MaxLength(1000)]
    [Column("injury_details")]
    public string? InjuryDetails { get; set; }

    [MaxLength(30)]
    [Column("temperature")]
    public string? Temperature { get; set; }

    [Column("temperature_c", TypeName = "decimal(4,1)")]
    public decimal? TemperatureC { get; set; }

    [MaxLength(30)]
    [Column("blood_pressure")]
    public string? BloodPressure { get; set; }

    [Column("systolic")]
    public int? Systolic { get; set; }

    [Column("diastolic")]
    public int? Diastolic { get; set; }

    [MaxLength(30)]
    [Column("pulse")]
    public string? Pulse { get; set; }

    [Column("pulse_bpm")]
    public int? PulseBpm { get; set; }

    [MaxLength(30)]
    [Column("oxygen_saturation")]
    public string? OxygenSaturation { get; set; }

    [Column("spo2")]
    public int? Spo2 { get; set; }

    [Column("height_cm", TypeName = "decimal(6,2)")]
    public decimal? HeightCm { get; set; }

    [Column("weight_kg", TypeName = "decimal(6,2)")]
    public decimal? WeightKg { get; set; }

    [MaxLength(1500)]
    [Column("assessment_notes")]
    public string? AssessmentNotes { get; set; }

    [MaxLength(1500)]
    [Column("treatment")]
    public string? Treatment { get; set; }

    [MaxLength(1000)]
    [Column("first_aid")]
    public string? FirstAid { get; set; }

    [MaxLength(1000)]
    [Column("medicine_administered")]
    public string? MedicineAdministered { get; set; }

    [Column("parent_contacted")]
    public bool ParentContacted { get; set; } = false;

    [MaxLength(60)]
    [Column("parent_contact_status")]
    public string ParentContactStatus { get; set; } = "Not Required"; // Not Required | Pending | Contacted | Unable to Reach

    [Column("doctor_referral_required")]
    public bool DoctorReferralRequired { get; set; } = false;

    [MaxLength(120)]
    [Column("visit_outcome")]
    public string VisitOutcome { get; set; } = "Returned to Class"; // Returned to Class | Rest in Infirmary | Sent Home | Hospital Referral | Under Observation

    [Column("discharge_time")]
    public DateTime? DischargeTime { get; set; }

    [MaxLength(150)]
    [Column("attending_medical_staff")]
    public string? AttendingMedicalStaff { get; set; }

    [Column("attending_user_id")]
    public int? AttendingUserId { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("academic_year_id")]
    public int? AcademicYearId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("infirmary_medication_records")]
public class InfirmaryMedicationRecord
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("visit_id")]
    public int VisitId { get; set; }

    [Required]
    [MaxLength(180)]
    [Column("medicine_name")]
    public string MedicineName { get; set; } = string.Empty;

    [MaxLength(80)]
    [Column("dosage")]
    public string? Dosage { get; set; }

    [MaxLength(60)]
    [Column("route")]
    public string? Route { get; set; }

    [MaxLength(80)]
    [Column("frequency")]
    public string? Frequency { get; set; }

    [Column("administered_at")]
    public DateTime AdministeredAt { get; set; } = DateTime.UtcNow;

    [MaxLength(150)]
    [Column("administered_by")]
    public string? AdministeredBy { get; set; }

    [MaxLength(500)]
    [Column("notes")]
    public string? Notes { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("allergy_warning_shown")]
    public bool AllergyWarningShown { get; set; } = false;

    [MaxLength(500)]
    [Column("allergy_override_reason")]
    public string? AllergyOverrideReason { get; set; }

    [MaxLength(150)]
    [Column("allergy_override_by")]
    public string? AllergyOverrideBy { get; set; }
}

[MultiTenant]
[Table("infirmary_referrals")]
public class InfirmaryReferral
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("visit_id")]
    public int? VisitId { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student";

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Required]
    [MaxLength(200)]
    [Column("referred_to_hospital")]
    public string ReferredToHospital { get; set; } = string.Empty;

    [MaxLength(150)]
    [Column("doctor_name")]
    public string? DoctorName { get; set; }

    [MaxLength(1000)]
    [Column("reason")]
    public string? Reason { get; set; }

    [MaxLength(30)]
    [Column("urgency")]
    public string Urgency { get; set; } = "Routine"; // Routine | Urgent | Emergency

    [Column("referral_date")]
    public DateTime ReferralDate { get; set; } = DateTime.UtcNow;

    [MaxLength(40)]
    [Column("status")]
    public string Status { get; set; } = "Pending"; // Pending | Completed | Cancelled

    [MaxLength(1000)]
    [Column("follow_up_notes")]
    public string? FollowUpNotes { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("academic_year_id")]
    public int? AcademicYearId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("medical_prescriptions")]
public class MedicalPrescription
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(40)]
    [Column("prescription_code")]
    public string PrescriptionCode { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student"; // Student | Staff

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("related_visit_id")]
    public int? RelatedVisitId { get; set; }

    [Required]
    [MaxLength(150)]
    [Column("doctor_name")]
    public string DoctorName { get; set; } = string.Empty;

    [MaxLength(100)]
    [Column("doctor_registration_no")]
    public string? DoctorRegistrationNo { get; set; }

    [Column("prescription_date")]
    public DateTime PrescriptionDate { get; set; } = DateTime.UtcNow;

    [MaxLength(1500)]
    [Column("diagnosis")]
    public string? Diagnosis { get; set; }

    [MaxLength(500)]
    [Column("document_url")]
    public string? DocumentUrl { get; set; }

    [MaxLength(255)]
    [Column("document_name")]
    public string? DocumentName { get; set; }

    [Column("version")]
    public int Version { get; set; } = 1;

    [Column("parent_prescription_id")]
    public int? ParentPrescriptionId { get; set; }

    [Column("follow_up_date")]
    public DateTime? FollowUpDate { get; set; }

    [Column("created_by_user_id")]
    public int? CreatedByUserId { get; set; }

    [MaxLength(150)]
    [Column("created_by_name")]
    public string? CreatedByName { get; set; }

    [MaxLength(60)]
    [Column("created_by_role")]
    public string? CreatedByRole { get; set; }

    [Column("modified_by_user_id")]
    public int? ModifiedByUserId { get; set; }

    [MaxLength(150)]
    [Column("modified_by_name")]
    public string? ModifiedByName { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("academic_year_id")]
    public int? AcademicYearId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [Column("allergy_warning_shown")]
    public bool AllergyWarningShown { get; set; } = false;

    [MaxLength(500)]
    [Column("allergy_override_reason")]
    public string? AllergyOverrideReason { get; set; }

    [MaxLength(150)]
    [Column("allergy_override_by")]
    public string? AllergyOverrideBy { get; set; }

    public List<MedicalPrescriptionItem> Items { get; set; } = new();
}

[MultiTenant]
[Table("medical_prescription_items")]
public class MedicalPrescriptionItem
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("prescription_id")]
    public int PrescriptionId { get; set; }

    [Required]
    [MaxLength(180)]
    [Column("medicine_name")]
    public string MedicineName { get; set; } = string.Empty;

    [MaxLength(80)]
    [Column("dosage")]
    public string? Dosage { get; set; }

    [MaxLength(60)]
    [Column("route")]
    public string? Route { get; set; }

    [MaxLength(80)]
    [Column("frequency")]
    public string? Frequency { get; set; }

    [MaxLength(80)]
    [Column("duration")]
    public string? Duration { get; set; }

    [MaxLength(500)]
    [Column("instructions")]
    public string? Instructions { get; set; }
}

[MultiTenant]
[Table("medical_documents")]
public class MedicalDocument
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student";

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("related_visit_id")]
    public int? RelatedVisitId { get; set; }

    [Column("related_prescription_id")]
    public int? RelatedPrescriptionId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("document_type")]
    public string DocumentType { get; set; } = "Medical Report"; // Prescription | Lab Report | Medical Report | Vaccination | Consent Form | Referral Letter

    [Required]
    [MaxLength(200)]
    [Column("title")]
    public string Title { get; set; } = string.Empty;

    [Required]
    [MaxLength(500)]
    [Column("file_url")]
    public string FileUrl { get; set; } = string.Empty;

    [MaxLength(255)]
    [Column("file_name")]
    public string? FileName { get; set; }

    [MaxLength(255)]
    [Column("stored_file_name")]
    public string? StoredFileName { get; set; }

    [MaxLength(100)]
    [Column("content_type")]
    public string? ContentType { get; set; }

    [Column("file_size_bytes")]
    public long FileSizeBytes { get; set; }

    [Column("is_confidential")]
    public bool IsConfidential { get; set; } = true;

    [Column("uploaded_by_user_id")]
    public int? UploadedByUserId { get; set; }

    [MaxLength(150)]
    [Column("uploaded_by_name")]
    public string? UploadedByName { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("uploaded_at")]
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("health_checkup_schedules")]
public class HealthCheckupSchedule
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(180)]
    [Column("examination_name")]
    public string ExaminationName { get; set; } = string.Empty;

    [MaxLength(1000)]
    [Column("description")]
    public string? Description { get; set; }

    [Required]
    [MaxLength(80)]
    [Column("examination_type")]
    public string ExaminationType { get; set; } = "General Physical Examination";

    [MaxLength(500)]
    [Column("target_classes")]
    public string? TargetClasses { get; set; } // Comma-separated class names/IDs or "ALL"

    [MaxLength(20)]
    [Column("target_audience")]
    public string TargetAudience { get; set; } = "Student"; // Student | Staff | All

    [Required]
    [MaxLength(30)]
    [Column("frequency_type")]
    public string FrequencyType { get; set; } = "OneTime"; // OneTime | Quarterly | SemiAnnual | Annual | CustomDays

    [Column("custom_interval_days")]
    public int? CustomIntervalDays { get; set; }

    [Column("scheduled_date")]
    public DateTime ScheduledDate { get; set; }

    [Column("start_date")]
    public DateTime? StartDate { get; set; }

    [Column("end_date")]
    public DateTime? EndDate { get; set; }

    [MaxLength(150)]
    [Column("assigned_medical_staff")]
    public string? AssignedMedicalStaff { get; set; }

    [MaxLength(150)]
    [Column("location")]
    public string? Location { get; set; }

    [Column("requires_parent_consent")]
    public bool RequiresParentConsent { get; set; } = false;

    [Column("notify_parents")]
    public bool NotifyParents { get; set; } = true;

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Scheduled"; // Scheduled | InProgress | Completed | Cancelled

    [Column("next_auto_generate_date")]
    public DateTime? NextAutoGenerateDate { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("academic_year_id")]
    public int? AcademicYearId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("health_checkup_consents")]
public class HealthCheckupConsent
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("schedule_id")]
    public int ScheduleId { get; set; }

    [Column("student_id")]
    public int StudentId { get; set; }

    [Column("parent_user_id")]
    public int? ParentUserId { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("consent_status")]
    public string ConsentStatus { get; set; } = "Pending"; // Pending | Approved | Declined

    [Column("responded_at")]
    public DateTime? RespondedAt { get; set; }

    [MaxLength(500)]
    [Column("remarks")]
    public string? Remarks { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }
}

[MultiTenant]
[Table("health_checkup_results")]
public class HealthCheckupResult
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("schedule_id")]
    public int ScheduleId { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student";

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("examination_date")]
    public DateTime ExaminationDate { get; set; } = DateTime.UtcNow;

    [Column("height_cm", TypeName = "decimal(6,2)")]
    public decimal? HeightCm { get; set; }

    [Column("weight_kg", TypeName = "decimal(6,2)")]
    public decimal? WeightKg { get; set; }

    [Column("bmi", TypeName = "decimal(5,2)")]
    public decimal? Bmi { get; set; }

    [MaxLength(30)]
    [Column("blood_pressure")]
    public string? BloodPressure { get; set; }

    [MaxLength(300)]
    [Column("vision_result")]
    public string? VisionResult { get; set; }

    [MaxLength(300)]
    [Column("dental_result")]
    public string? DentalResult { get; set; }

    [MaxLength(300)]
    [Column("hearing_result")]
    public string? HearingResult { get; set; }

    [MaxLength(1000)]
    [Column("general_observations")]
    public string? GeneralObservations { get; set; }

    [MaxLength(1500)]
    [Column("doctors_findings")]
    public string? DoctorsFindings { get; set; }

    [MaxLength(1500)]
    [Column("recommendations")]
    public string? Recommendations { get; set; }

    [Column("follow_up_required")]
    public bool FollowUpRequired { get; set; } = false;

    [Column("next_checkup_date")]
    public DateTime? NextCheckupDate { get; set; }

    [MaxLength(150)]
    [Column("examiner_name")]
    public string? ExaminerName { get; set; }

    [MaxLength(60)]
    [Column("examiner_role")]
    public string? ExaminerRole { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Completed"; // Completed | Missed | FollowUpPending

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("academic_year_id")]
    public int? AcademicYearId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("health_follow_up_appointments")]
public class HealthFollowUpAppointment
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Required]
    [MaxLength(20)]
    [Column("person_type")]
    public string PersonType { get; set; } = "Student";

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("related_visit_id")]
    public int? RelatedVisitId { get; set; }

    [Column("related_checkup_result_id")]
    public int? RelatedCheckupResultId { get; set; }

    [Column("related_prescription_id")]
    public int? RelatedPrescriptionId { get; set; }

    [Column("scheduled_date")]
    public DateTime ScheduledDate { get; set; }

    [MaxLength(500)]
    [Column("reason")]
    public string? Reason { get; set; }

    [MaxLength(150)]
    [Column("assigned_doctor")]
    public string? AssignedDoctor { get; set; }

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Scheduled"; // Scheduled | Completed | Missed | Cancelled

    [MaxLength(1000)]
    [Column("notes")]
    public string? Notes { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("infirmary_parent_notifications")]
public class InfirmaryParentNotification
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("student_id")]
    public int? StudentId { get; set; }

    [Column("staff_id")]
    public int? StaffId { get; set; }

    [Column("parent_user_id")]
    public int? ParentUserId { get; set; }

    [Column("related_visit_id")]
    public int? RelatedVisitId { get; set; }

    [Column("related_checkup_id")]
    public int? RelatedCheckupId { get; set; }

    [Column("related_prescription_id")]
    public int? RelatedPrescriptionId { get; set; }

    [Required]
    [MaxLength(60)]
    [Column("notification_type")]
    public string NotificationType { get; set; } = "InfirmaryVisit";

    [Required]
    [MaxLength(30)]
    [Column("channel")]
    public string Channel { get; set; } = "InApp"; // InApp | Chat | Email | SMS

    [Required]
    [MaxLength(200)]
    [Column("title")]
    public string Title { get; set; } = string.Empty;

    [Required]
    [MaxLength(2000)]
    [Column("message")]
    public string Message { get; set; } = string.Empty;

    [Required]
    [MaxLength(30)]
    [Column("delivery_status")]
    public string DeliveryStatus { get; set; } = "Sent"; // Pending | Sent | Delivered | Failed

    [MaxLength(160)]
    [Column("dedup_key")]
    public string? DedupKey { get; set; }

    [Column("sent_by_user_id")]
    public int? SentByUserId { get; set; }

    [Column("is_read")]
    public bool IsRead { get; set; } = false;

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("sent_at")]
    public DateTime SentAt { get; set; } = DateTime.UtcNow;

    [MaxLength(30)]
    [Column("delivery_channel")]
    public string DeliveryChannel { get; set; } = "InApp";

    [Column("retry_count")]
    public int RetryCount { get; set; } = 0;

    [MaxLength(500)]
    [Column("last_error")]
    public string? LastError { get; set; }

    [Column("delivered_at")]
    public DateTime? DeliveredAt { get; set; }
}

[MultiTenant]
[Table("health_module_settings")]
public class HealthModuleSettings
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("notify_parent_on_infirmary_visit")]
    public bool NotifyParentOnInfirmaryVisit { get; set; } = true;

    [Column("show_treatment_to_parent")]
    public bool ShowTreatmentToParent { get; set; } = true;

    [Column("show_medicines_to_parent")]
    public bool ShowMedicinesToParent { get; set; } = true;

    [Column("allow_teacher_health_alerts")]
    public bool AllowTeacherHealthAlerts { get; set; } = true;

    [Column("require_consent_for_checkups")]
    public bool RequireConsentForCheckups { get; set; } = false;

    [Column("default_checkup_reminder_days")]
    public int DefaultCheckupReminderDays { get; set; } = 7;

    [Column("auto_generate_recurring_checkups")]
    public bool AutoGenerateRecurringCheckups { get; set; } = true;

    [Column("allergy_check_enabled")]
    public bool AllergyCheckEnabled { get; set; } = false;

    [Column("abnormal_vitals_check_enabled")]
    public bool AbnormalVitalsCheckEnabled { get; set; } = false;

    [Column("use_official_growth_tables")]
    public bool UseOfficialGrowthTables { get; set; } = false;

    [Column("vital_thresholds_json")]
    public string? VitalThresholdsJson { get; set; }

    [MaxLength(150)]
    [Column("thresholds_reviewed_by_doctor")]
    public string? ThresholdsReviewedByDoctor { get; set; }

    [Column("thresholds_reviewed_at")]
    public DateTime? ThresholdsReviewedAt { get; set; }

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[MultiTenant]
[Table("health_infirmary_requests")]
public class HealthInfirmaryRequest
{
    [Key]
    [Column("id")]
    public int Id { get; set; }

    [Column("branch_id")]
    public int? BranchId { get; set; }

    [Column("student_id")]
    public int StudentId { get; set; }

    [Column("requested_by_user_id")]
    public int RequestedByUserId { get; set; }

    [Required]
    [MaxLength(150)]
    [Column("requested_by_name")]
    public string RequestedByName { get; set; } = string.Empty;

    [Required]
    [MaxLength(300)]
    [Column("reason")]
    public string Reason { get; set; } = string.Empty;

    [Required]
    [MaxLength(30)]
    [Column("urgency")]
    public string Urgency { get; set; } = "Normal"; // Normal | Urgent

    [Required]
    [MaxLength(30)]
    [Column("status")]
    public string Status { get; set; } = "Requested"; // Requested | InInfirmary | ReturnedToClass

    [Column("left_class_at")]
    public DateTime LeftClassAt { get; set; } = DateTime.UtcNow;

    [Column("returned_to_class_at")]
    public DateTime? ReturnedToClassAt { get; set; }

    [Column("visit_id")]
    public int? VisitId { get; set; }

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [Column("updated_at")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
