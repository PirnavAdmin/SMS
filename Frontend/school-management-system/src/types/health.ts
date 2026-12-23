export type BloodGroupStatus = 'Unknown' | 'Not Verified' | 'Verified';

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StudentHealthSummary {
  studentId: number;
  studentName: string;
  admissionNumber: string;
  rollNumber: string;
  className: string;
  sectionName: string;
  dateOfBirth?: string;
  gender?: string;
  parentName: string;
  parentPhone: string;
  hasProfile: boolean;
  bloodGroup: string;
  bloodGroupStatus: BloodGroupStatus;
  knownAllergies?: string;
  existingMedicalConditions?: string;
  chronicConditions?: string;
  dietaryRestrictions?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
  classroomSafetyAlert?: string;
  shareSafetyAlertWithTeachers?: boolean;
  latestHeightCm?: number;
  latestWeightKg?: number;
  latestBmi?: number;
  growthReferenceCategory?: string;
  lastMeasuredAt?: string;
  branchId?: number;
}

export interface StaffHealthSummary {
  staffId: number;
  employeeId?: string;
  fullName: string;
  designation?: string;
  department?: string;
  employeeCategory?: string;
  email?: string;
  phone?: string;
  bloodGroup: string;
  bloodGroupStatus: BloodGroupStatus;
  heightCm?: number;
  weightKg?: number;
  bmi?: number;
  knownAllergies?: string;
  existingMedicalInfo?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  hasProfile: boolean;
}

export interface HealthMeasurement {
  id: number;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  personName?: string;
  heightCm: number;
  weightKg: number;
  bmi: number;
  growthReferenceCategory?: string;
  measurementDate: string;
  recordedBy?: string;
  source: string;
  notes?: string;
}

export interface InfirmaryMedicationRecord {
  id: number;
  visitId: number;
  medicineName: string;
  dosage?: string;
  route?: string;
  frequency?: string;
  administeredAt: string;
  administeredBy?: string;
  notes?: string;
}

export interface InfirmaryVisit {
  id: number;
  visitCode: string;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  admissionNumber?: string;
  rollNumber?: string;
  employeeId?: string;
  patientName?: string;
  patientMeta?: string;
  visitDateTime: string;
  complaintCategory: string;
  symptoms?: string;
  injuryDetails?: string;
  temperature?: string;
  bloodPressure?: string;
  pulse?: string;
  oxygenSaturation?: string;
  temperatureC?: number;
  systolic?: number;
  diastolic?: number;
  pulseBpm?: number;
  spo2?: number;
  heightCm?: number;
  weightKg?: number;
  assessmentNotes?: string;
  treatment?: string;
  firstAid?: string;
  medicineAdministered?: string;
  parentContacted: boolean;
  parentContactStatus: string;
  doctorReferralRequired: boolean;
  visitOutcome: string;
  dischargeTime?: string;
  attendingMedicalStaff?: string;
  medications?: InfirmaryMedicationRecord[];
  abnormalVitalsAlerts?: string[];
  promptReferToDoctor?: boolean;
}

export interface MedicalPrescriptionItem {
  id?: number;
  prescriptionId?: number;
  medicineName: string;
  dosage?: string;
  route?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
}

export interface MedicalPrescription {
  id: number;
  prescriptionCode: string;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  relatedVisitId?: number;
  doctorName: string;
  doctorRegistrationNo?: string;
  prescriptionDate: string;
  diagnosis?: string;
  documentUrl?: string;
  documentName?: string;
  version: number;
  parentPrescriptionId?: number;
  followUpDate?: string;
  createdByName?: string;
  createdByRole?: string;
  items: MedicalPrescriptionItem[];
}

export interface MedicalDocument {
  id: number;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  relatedVisitId?: number;
  relatedPrescriptionId?: number;
  documentType: string;
  title: string;
  fileUrl: string;
  fileName?: string;
  contentType?: string;
  fileSizeBytes: number;
  isConfidential: boolean;
  uploadedByName?: string;
  uploadedAt: string;
}

export interface InfirmaryReferral {
  id: number;
  visitId?: number;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  referredToHospital: string;
  doctorName?: string;
  reason?: string;
  urgency: string;
  referralDate: string;
  status: string;
  followUpNotes?: string;
}

export interface HealthCheckupSchedule {
  id: number;
  examinationName: string;
  description?: string;
  examinationType: string;
  targetClasses?: string;
  targetAudience: string;
  frequencyType: 'OneTime' | 'Quarterly' | 'SemiAnnual' | 'Annual' | 'CustomDays';
  customIntervalDays?: number;
  scheduledDate: string;
  startDate?: string;
  endDate?: string;
  assignedMedicalStaff?: string;
  location?: string;
  requiresParentConsent: boolean;
  notifyParents: boolean;
  status: string;
  nextAutoGenerateDate?: string;
  totalApplicable?: number;
  completedCount?: number;
  missedCount?: number;
  pendingConsentCount?: number;
  dueCount?: number;
  isOverdue?: boolean;
}

export interface HealthCheckupResult {
  id: number;
  scheduleId: number;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  examinationDate: string;
  heightCm?: number;
  weightKg?: number;
  bmi?: number;
  bloodPressure?: string;
  visionResult?: string;
  dentalResult?: string;
  hearingResult?: string;
  generalObservations?: string;
  doctorsFindings?: string;
  recommendations?: string;
  followUpRequired: boolean;
  nextCheckupDate?: string;
  examinerName?: string;
  examinerRole?: string;
  status: string;
}

export interface HealthFollowUpAppointment {
  id: number;
  personType: 'Student' | 'Staff';
  studentId?: number;
  staffId?: number;
  relatedVisitId?: number;
  relatedCheckupResultId?: number;
  relatedPrescriptionId?: number;
  scheduledDate: string;
  reason?: string;
  assignedDoctor?: string;
  status: string;
  notes?: string;
}

export interface HealthNotification {
  id: number;
  studentId?: number;
  staffId?: number;
  parentUserId?: number;
  relatedVisitId?: number;
  relatedCheckupId?: number;
  relatedPrescriptionId?: number;
  notificationType: string;
  channel: string;
  title: string;
  message: string;
  deliveryStatus: string;
  isRead: boolean;
  sentAt: string;
}

export interface HealthModuleSettings {
  id: number;
  branchId?: number;
  notifyParentOnInfirmaryVisit: boolean;
  showTreatmentToParent: boolean;
  showMedicinesToParent: boolean;
  allowTeacherHealthAlerts: boolean;
  requireConsentForCheckups: boolean;
  defaultCheckupReminderDays: number;
  autoGenerateRecurringCheckups: boolean;
  allergyCheckEnabled?: boolean;
  abnormalVitalsCheckEnabled?: boolean;
  useOfficialGrowthTables?: boolean;
  vitalThresholdsJson?: string;
  thresholdsReviewedByDoctor?: string;
  thresholdsReviewedAt?: string;
}

export interface TeacherInfirmaryRequest {
  id: number;
  studentId: number;
  studentName: string;
  classroomSafetyAlert?: string;
  requestedByName: string;
  reason: string;
  urgency: string;
  status: string;
  leftClassAt: string;
  returnedToClassAt?: string;
  visitId?: number;
  createdAt: string;
}

export interface HealthDashboardResponse {
  kpis: {
    totalInfirmaryVisits: number;
    todaysVisits: number;
    totalStudentsWithProfiles: number;
    studentsDueForCheckups: number;
    overdueExaminations: number;
    completedExaminations: number;
    pendingParentConsent: number;
    hospitalReferrals: number;
  };
  charts: {
    monthlyVisits: { label: string; count: number }[];
    commonComplaints: { category: string; count: number }[];
    firstAidCases: { category: string; count: number }[];
    referralTrends: { urgency: string; count: number }[];
  };
}

export interface StudentHealthDetailResponse {
  student: {
    studentId: number;
    studentName: string;
    admissionNumber: string;
    rollNumber: string;
    className: string;
    sectionName: string;
    dateOfBirth?: string;
    gender?: string;
    fatherName?: string;
    fatherMobile?: string;
    motherName?: string;
    motherMobile?: string;
    email?: string;
    mobileNumber?: string;
  };
  profile: {
    id?: number;
    studentId: number;
    bloodGroup: string;
    bloodGroupStatus: BloodGroupStatus;
    knownAllergies?: string;
    existingMedicalConditions?: string;
    chronicConditions?: string;
    dietaryRestrictions?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    emergencyContactRelation?: string;
    classroomSafetyAlert?: string;
    shareSafetyAlertWithTeachers?: boolean;
    parentConsentRequired?: boolean;
  };
  measurements: HealthMeasurement[];
  visits: InfirmaryVisit[];
  prescriptions: MedicalPrescription[];
  checkupResults: HealthCheckupResult[];
  referrals: InfirmaryReferral[];
  documents: MedicalDocument[];
  followUps: HealthFollowUpAppointment[];
}
