using Finbuckle.MultiTenant;
using Finbuckle.MultiTenant.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using SMS.Api.Models;
using SMS.Api.Models.AcademicManagement;
using SMS.Api.Models.Ai;
using SMS.Api.Models.Examination;
using SMS.Api.Models.Sports;
using SMS.Api.Models.Canteen;
using SMS.Api.Models.Health;
using SMS.Api.Models.Rbac;

namespace SMS.Api.Data
{
    public class AppDbContext : MultiTenantDbContext
    {
        public static readonly AppTenantInfo FallbackTenant = new AppTenantInfo
        {
            Id = "tenant-default",
            Identifier = "default",
            Name = "Pirnav Educational Institutions",
            CompanyName = "Pirnav Educational Institutions"
        };

        public AppDbContext(IMultiTenantContextAccessor multiTenantContextAccessor, DbContextOptions<AppDbContext> options)
            : base(multiTenantContextAccessor.MultiTenantContext?.TenantInfo ?? FallbackTenant, options)
        {
            TenantNotSetMode = TenantNotSetMode.Overwrite;
            TenantMismatchMode = TenantMismatchMode.Ignore;
        }

        public AppDbContext(DbContextOptions<AppDbContext> options)
            : base((ITenantInfo?)FallbackTenant, options)
        {
            TenantNotSetMode = TenantNotSetMode.Overwrite;
            TenantMismatchMode = TenantMismatchMode.Ignore;
        }

        public AppDbContext(AppTenantInfo tenantInfo, DbContextOptions<AppDbContext> options)
            : base((ITenantInfo?)tenantInfo, options)
        {
            TenantNotSetMode = TenantNotSetMode.Overwrite;
            TenantMismatchMode = TenantMismatchMode.Ignore;
        }

        protected AppDbContext(AppTenantInfo tenantInfo, DbContextOptions options)
            : base((ITenantInfo?)tenantInfo, options)
        {
            TenantNotSetMode = TenantNotSetMode.Overwrite;
            TenantMismatchMode = TenantMismatchMode.Ignore;
        }

        protected virtual bool IncludeRbacInModel => true;

        public override int SaveChanges(bool acceptAllChangesOnSuccess)
        {
            ApplyTenantId();
            return base.SaveChanges(acceptAllChangesOnSuccess);
        }

        public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
        {
            ApplyTenantId();
            return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
        }

        private void ApplyTenantId()
        {
            var tenantId = TenantInfo?.Id ?? FallbackTenant.Id;
            foreach (var entry in ChangeTracker.Entries().Where(e => e.State == EntityState.Added))
            {
                var tenantProp = entry.Metadata.FindProperty("TenantId");
                if (tenantProp != null)
                {
                    var currentVal = entry.Property("TenantId").CurrentValue;
                    if (currentVal == null || string.IsNullOrWhiteSpace(currentVal.ToString()))
                    {
                        entry.Property("TenantId").CurrentValue = tenantId;
                    }
                }
            }
        }

        // =====================================================
        // Authentication and User Module
        // =====================================================

        public DbSet<User> Users { get; set; } = null!;
        public DbSet<Admin> Admins { get; set; } = null!;
        public DbSet<School> Schools { get; set; } = null!;
        public DbSet<SchoolSettings> SchoolSettings { get; set; } = null!;
        public DbSet<PlatformCompanyProfile> PlatformCompanyProfiles { get; set; } = null!;
        public DbSet<SubscriptionPackage> SubscriptionPackages { get; set; } = null!;
        public DbSet<AutomatedIdFormat> AutomatedIdFormats { get; set; } = null!;
        public DbSet<AuditLog> AuditLogs { get; set; } = null!;
        public DbSet<SystemNotification> SystemNotifications { get; set; } = null!;

        public DbSet<Role> Roles { get; set; } = null!;

        public DbSet<OtpVerification> OtpVerifications { get; set; } = null!;


        // =====================================================
        // Academic, Staff and Admission Modules
        // =====================================================

        public DbSet<Branch> Branches { get; set; } = null!;

        public DbSet<Department> Departments { get; set; } = null!;

        public DbSet<Subject> Subjects { get; set; } = null!;

        public DbSet<Staff> Staff { get; set; } = null!;
        public DbSet<StaffDocument> StaffDocuments { get; set; } = null!;
        public DbSet<StaffLetter> StaffLetters { get; set; } = null!;
        public DbSet<StaffLetterRequest> StaffLetterRequests { get; set; } = null!;
        public DbSet<GlobalLetterSetting> GlobalLetterSettings { get; set; } = null!;
        public DbSet<StaffAttendance> StaffAttendances { get; set; } = null!;
        public DbSet<StaffQualification> StaffQualifications { get; set; } = null!;
        public DbSet<StaffExperience> StaffExperiences { get; set; } = null!;
        public DbSet<TeacherAttendanceCorrection> TeacherAttendanceCorrections { get; set; } = null!;
        public DbSet<LibraryBook> LibraryBooks { get; set; } = null!;
        public DbSet<LibraryIssueRecord> LibraryIssueRecords { get; set; } = null!;
        public DbSet<LibrarianAttendance> LibrarianAttendances { get; set; } = null!;
        public DbSet<LibraryTimetableSlot> LibraryTimetableSlots { get; set; } = null!;
        public DbSet<LeaveTypeConfig> LeaveTypeConfigs { get; set; } = null!;
        public DbSet<LeaveApplication> LeaveApplications { get; set; } = null!;
        public DbSet<HolidayCalendar> HolidayCalendars { get; set; } = null!;

        public DbSet<ClassGrade> Classes { get; set; } = null!;
        public DbSet<ClassSection> ClassSections { get; set; } = null!;
        public DbSet<ClassSubjectMapping> ClassSubjectMappings { get; set; } = null!;
        public DbSet<TeacherAssignment> TeacherAssignments { get; set; } = null!;
        public DbSet<SubjectTeacherAllocation> SubjectTeacherAllocations { get; set; } = null!;
        public DbSet<AdmissionApplication> AdmissionApplications { get; set; } = null!;
        public DbSet<ApplicationDraft> ApplicationDrafts { get; set; } = null!;
        public DbSet<Admission> Admissions { get; set; } = null!;
        public DbSet<SMS.Api.Models.AcademicManagement.DesignationMaster> DesignationMasters { get; set; } = null!;
        public DbSet<CurriculumSyllabus> CurriculumSyllabi { get; set; } = null!;
        public DbSet<CurriculumUnit> CurriculumUnits { get; set; } = null!;

        // Homework Module
        public DbSet<Homework> Homeworks { get; set; } = null!;
        public DbSet<HomeworkSubmission> HomeworkSubmissions { get; set; } = null!;

        // Communications Module
        public DbSet<Circular> Circulars { get; set; } = null!;
        public DbSet<Meeting> Meetings { get; set; } = null!;
        public DbSet<DirectChatMessage> DirectChatMessages { get; set; } = null!;
        public DbSet<NotificationReadState> NotificationReadStates { get; set; } = null!;

        // AI Assistant Chat History
        public DbSet<AiConversation> AiConversations { get; set; } = null!;
        public DbSet<AiChatMessage> AiChatMessages { get; set; } = null!;

        // Academic Calendar & Events Module
        public DbSet<SchoolEvent> SchoolEvents { get; set; } = null!;

        // HR & Payroll Module
        public DbSet<PayrollConfig> PayrollConfigs { get; set; } = null!;
        public DbSet<SalaryComponent> SalaryComponents { get; set; } = null!;
        public DbSet<SalaryStructure> SalaryStructures { get; set; } = null!;
        public DbSet<SalaryStructureItem> SalaryStructureItems { get; set; } = null!;
        public DbSet<EmployeeSalaryAssignment> EmployeeSalaryAssignments { get; set; } = null!;
        public DbSet<Payslip> Payslips { get; set; } = null!;
        public DbSet<PayrollRun> PayrollRuns { get; set; } = null!;

        // Examination Module
        public DbSet<NewExamination> NewExaminations { get; set; } = null!;
        public DbSet<NewExamSubjectConfig> NewExamSubjectConfigs { get; set; } = null!;
        public DbSet<NewExamTimetableSlot> NewExamTimetableSlots { get; set; } = null!;
        public DbSet<NewStudentExamResult> NewStudentExamResults { get; set; } = null!;
        public DbSet<NewGradingScaleRule> NewGradingScaleRules { get; set; } = null!;
        public DbSet<NewStudentMarksEntry> NewStudentMarksEntries { get; set; } = null!;

        // Uniform Module
        public DbSet<UniformType> UniformTypes { get; set; } = null!;
        public DbSet<UniformCategory> UniformCategories { get; set; } = null!;

        // Faculty Development & Staff Training Module
        public DbSet<FacultyWorkshop> FacultyWorkshops { get; set; } = null!;
        public DbSet<EmployeeCompetencyAssessment> EmployeeCompetencyAssessments { get; set; } = null!;
        public DbSet<FacultyTrainingParticipation> FacultyTrainingParticipations { get; set; } = null!;
        public DbSet<EmployeeAssessmentCandidate> EmployeeAssessmentCandidates { get; set; } = null!;
        public DbSet<UniformSize> UniformSizes { get; set; } = null!;
        public DbSet<UniformSupplier> UniformSuppliers { get; set; } = null!;

        // Dynamic RBAC Tables
        public DbSet<RbacPrincipal> RbacPrincipals { get; set; } = null!;
        public DbSet<RbacPrincipalAccount> RbacPrincipalAccounts { get; set; } = null!;
        public DbSet<RbacPrincipalLink> RbacPrincipalLinks { get; set; } = null!;
        public DbSet<RbacPrincipalMergeCandidate> RbacPrincipalMergeCandidates { get; set; } = null!;
        public DbSet<RbacPermission> RbacPermissions { get; set; } = null!;
        public DbSet<RbacCatalogSyncState> RbacCatalogSyncStates { get; set; } = null!;
        public DbSet<RbacRole> RbacRoles { get; set; } = null!;
        public DbSet<RbacRolePermission> RbacRolePermissions { get; set; } = null!;
        public DbSet<RbacUserRole> RbacUserRoles { get; set; } = null!;
        public DbSet<RbacUserPermissionOverride> RbacUserPermissionOverrides { get; set; } = null!;
        public DbSet<RbacUserDataScope> RbacUserDataScopes { get; set; } = null!;
        public DbSet<RbacAuditLog> RbacAuditLogs { get; set; } = null!;
        public DbSet<StudentUniformDistribution> StudentUniformDistributions { get; set; } = null!;
        public DbSet<UniformFeeConfig> UniformFeeConfigs { get; set; } = null!;
        public DbSet<StudentPromotionHistory> StudentPromotionHistories { get; set; } = null!;

        // Inventory & Attendants
        public DbSet<TransportAttendant> TransportAttendants { get; set; } = null!;
        public DbSet<InventoryItem> InventoryItems { get; set; } = null!;

        // =====================================================
        // Transport Module
        // =====================================================

        public DbSet<TransportRoute> TransportRoutes => Set<TransportRoute>();

        public DbSet<PickupPoint> PickupPoints => Set<PickupPoint>();

        public DbSet<TransportVehicle> TransportVehicles => Set<TransportVehicle>();

        public DbSet<TransportDriver> TransportDrivers { get; set; } = null!;
        public DbSet<TransportDriverDocument> TransportDriverDocuments { get; set; } = null!;

        public DbSet<TransportVehicleAssignment> TransportVehicleAssignments { get; set; } = null!;

        public DbSet<StudentTransportAssignment> StudentTransportAssignments { get; set; } = null!;

        public DbSet<VehicleMaintenance> VehicleMaintenances { get; set; } = null!;

        // =====================================================
        // Hostel ERP Module
        // =====================================================

        public DbSet<HostelBlock> HostelBlocks { get; set; } = null!;
        public DbSet<RoomTypeConfig> RoomTypeConfigs { get; set; } = null!;
        public DbSet<RoomMaster> RoomMasters { get; set; } = null!;
        public DbSet<HostelWarden> HostelWardens { get; set; } = null!;
        public DbSet<StudentBedAllocation> StudentBedAllocations { get; set; } = null!;
        public DbSet<HostelAttendance> HostelAttendances { get; set; } = null!;
        public DbSet<HostelOutpass> HostelOutpasses { get; set; } = null!;
        public DbSet<HostelTransferVacate> HostelTransferVacates { get; set; } = null!;


        // =====================================================
        // Timetable Module
        // =====================================================

        public DbSet<PeriodSetting> PeriodSettings { get; set; } = null!;
        public DbSet<TeacherSubjectAssignment> TeacherSubjectAssignments { get; set; } = null!;
        public DbSet<TimetableHeader> TimetableHeaders { get; set; } = null!;
        public DbSet<TimetableSlot> TimetableSlots { get; set; } = null!;
        public DbSet<TeacherSubstitution> TeacherSubstitutions { get; set; } = null!;
        
        // =====================================================
        // Finance Management Module
        // =====================================================
        public DbSet<SMS.Api.Models.FinanceManagement.FeeHead> FeeHeads { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.DynamicFeeStructure> DynamicFeeStructures { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.StudentFeeAssignment> StudentFeeAssignments { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FeePayment> FeePayments { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FeeSchedule> FeeSchedules { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FeeScheduleTerm> FeeScheduleTerms { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FeeScheduleMonthlyDate> FeeScheduleMonthlyDates { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.Scholarship> Scholarships { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.StudentScholarship> StudentScholarships { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.DiscountRule> Discounts { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.StudentDiscount> StudentDiscounts { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FeeCharge> FeeCharges { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.PaymentAllocation> PaymentAllocations { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.ConcessionRule> ConcessionRules { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.StudentConcession> StudentConcessions { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FinancialAccount> FinancialAccounts { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.LedgerEntry> LedgerEntries { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.Expense> Expenses { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FinancialBudget> FinancialBudgets { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.HostelFeeConfig> HostelFeeConfigs { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FinancialCategory> FinancialCategories { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FineRule> FineRules { get; set; } = null!;
        public DbSet<SMS.Api.Models.FinanceManagement.FeeRefundRequest> FeeRefundRequests { get; set; } = null!;

        //student
        public DbSet<Student> Students { get; set; } = null!;
        public DbSet<AcademicYear> AcademicYears { get; set; } = null!;
        public DbSet<StudentAttendanceSession> StudentAttendanceSessions { get; set; } = null!;
        public DbSet<StudentAttendance> StudentAttendances { get; set; } = null!;
        public DbSet<ParentStudentMapping> ParentStudentMappings { get; set; } = null!;

        // =====================================================
        // Sports Management Module
        // =====================================================
        public DbSet<Sport> Sports { get; set; } = null!;
        public DbSet<CoachAssignment> CoachAssignments { get; set; } = null!;
        public DbSet<SportsRegistration> SportsRegistrations { get; set; } = null!;
        public DbSet<SportsTeam> SportsTeams { get; set; } = null!;
        public DbSet<SportsTeamMember> SportsTeamMembers { get; set; } = null!;
        public DbSet<SportsEvent> SportsEvents { get; set; } = null!;
        public DbSet<SportsEventParticipant> SportsEventParticipants { get; set; } = null!;
        public DbSet<SportsTimetable> SportsTimetables { get; set; } = null!;
        public DbSet<SportsAttendance> SportsAttendances { get; set; } = null!;
        public DbSet<SportsResult> SportsResults { get; set; } = null!;
        public DbSet<SportsAchievement> SportsAchievements { get; set; } = null!;
        public DbSet<SportsEquipment> SportsEquipments { get; set; } = null!;
        public DbSet<SportsEquipmentTransaction> SportsEquipmentTransactions { get; set; } = null!;
        public DbSet<SportsCompetitionMatch> SportsCompetitionMatches { get; set; } = null!;
        public DbSet<SportsIncident> SportsIncidents { get; set; } = null!;

        // =====================================================
        // Canteen Management Module
        // =====================================================
        public DbSet<CanteenOutlet> CanteenOutlets { get; set; } = null!;
        public DbSet<CanteenCategory> CanteenCategories { get; set; } = null!;
        public DbSet<CanteenMenuItem> CanteenMenuItems { get; set; } = null!;
        public DbSet<CanteenOrder> CanteenOrders { get; set; } = null!;
        public DbSet<CanteenOrderItem> CanteenOrderItems { get; set; } = null!;
        public DbSet<CanteenOrderTimeline> CanteenOrderTimelines { get; set; } = null!;
        public DbSet<CanteenInventoryItem> CanteenInventoryItems { get; set; } = null!;
        public DbSet<CanteenStockMovement> CanteenStockMovements { get; set; } = null!;
        public DbSet<CanteenStockRequest> CanteenStockRequests { get; set; } = null!;
        public DbSet<CanteenFeedback> CanteenFeedbacks { get; set; } = null!;
        public DbSet<CanteenSetting> CanteenSettings { get; set; } = null!;

        // =====================================================
        // School Health & Infirmary Management Module
        // =====================================================
        public DbSet<StudentHealthProfile> StudentHealthProfiles { get; set; } = null!;
        public DbSet<StaffHealthProfile> StaffHealthProfiles { get; set; } = null!;
        public DbSet<HealthMeasurement> HealthMeasurements { get; set; } = null!;
        public DbSet<InfirmaryVisit> InfirmaryVisits { get; set; } = null!;
        public DbSet<InfirmaryMedicationRecord> InfirmaryMedicationRecords { get; set; } = null!;
        public DbSet<InfirmaryReferral> InfirmaryReferrals { get; set; } = null!;
        public DbSet<MedicalPrescription> MedicalPrescriptions { get; set; } = null!;
        public DbSet<MedicalPrescriptionItem> MedicalPrescriptionItems { get; set; } = null!;
        public DbSet<MedicalDocument> MedicalDocuments { get; set; } = null!;
        public DbSet<HealthCheckupSchedule> HealthCheckupSchedules { get; set; } = null!;
        public DbSet<HealthCheckupConsent> HealthCheckupConsents { get; set; } = null!;
        public DbSet<HealthCheckupResult> HealthCheckupResults { get; set; } = null!;
        public DbSet<HealthFollowUpAppointment> HealthFollowUpAppointments { get; set; } = null!;
        public DbSet<InfirmaryParentNotification> InfirmaryParentNotifications { get; set; } = null!;
        public DbSet<HealthModuleSettings> HealthModuleSettings { get; set; } = null!;
        public DbSet<HealthInfirmaryRequest> HealthInfirmaryRequests { get; set; } = null!;
        //public DbSet<AdmissionApplication> AdmissionApplications { get; set; } = null!;

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            ConfigureUser(modelBuilder);
            ConfigureAdmin(modelBuilder);
            ConfigureRole(modelBuilder);
            ConfigureUserRoles(modelBuilder);
            ConfigureAdminRoles(modelBuilder);
            ConfigureOtpVerification(modelBuilder);

            ConfigureDepartment(modelBuilder);
            ConfigureSubject(modelBuilder);
            ConfigureClassGrade(modelBuilder);
            ConfigureClassSubjectMapping(modelBuilder);
            ConfigureTeacherAssignment(modelBuilder);
            ConfigureClassSection(modelBuilder);
            ConfigureAdmissionApplication(modelBuilder);
            ConfigureApplicationDraft(modelBuilder);

            ConfigureTransportRoute(modelBuilder);
            ConfigurePickupPoint(modelBuilder);
            ConfigureTransportVehicle(modelBuilder);
            ConfigureTransportDriver(modelBuilder);
            ConfigureTransportAttendant(modelBuilder);
            ConfigureTransportVehicleAssignment(modelBuilder);
            ConfigureStudentTransportAssignment(modelBuilder);
            ConfigureVehicleMaintenance(modelBuilder);

            ConfigurePeriodSetting(modelBuilder);
            ConfigureTeacherSubjectAssignment(modelBuilder);
            ConfigureTimetableHeader(modelBuilder);
            ConfigureTimetableSlot(modelBuilder);
            ConfigureTeacherSubstitution(modelBuilder);
            ConfigureStudentBedAllocation(modelBuilder);
            ConfigureTeacherAttendanceCorrection(modelBuilder);
            ConfigureAdmission(modelBuilder);
            ConfigureDesignationMaster(modelBuilder);
            ConfigureCurriculumEntities(modelBuilder);
            ConfigureStaffRelations(modelBuilder);

            ConfigureStandardTableNames(modelBuilder);
            ConfigureAcademicYear(modelBuilder);
            ConfigureStudent(modelBuilder);
            ConfigureStudentAttendanceSession(modelBuilder);
            ConfigureStudentAttendance(modelBuilder);
            ConfigureNewExamination(modelBuilder);
            ConfigureNewExamSubjectConfig(modelBuilder);
            ConfigureNewExamTimetableSlot(modelBuilder);
            ConfigureNewGradingScaleRule(modelBuilder);
            ConfigureNewStudentExamResult(modelBuilder);
            ConfigureNewStudentMarksEntry(modelBuilder);

            ConfigureFacultyWorkshop(modelBuilder);
            ConfigureEmployeeCompetencyAssessment(modelBuilder);
            ConfigureFacultyTrainingParticipation(modelBuilder);
            ConfigureEmployeeAssessmentCandidate(modelBuilder);
            ConfigureParentStudentMapping(modelBuilder);
            ConfigureSchoolSettings(modelBuilder);
            ConfigurePlatformCompanyProfile(modelBuilder);
            ConfigureSubscriptionPackage(modelBuilder);
            ConfigureAiEntities(modelBuilder);
            ConfigureSportsEntities(modelBuilder);
            ConfigureCanteenEntities(modelBuilder);
            ConfigureHealthEntities(modelBuilder);

            if (IncludeRbacInModel)
            {
                modelBuilder.ConfigureRbac();
            }
        }

        private void ConfigureHealthEntities(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<SMS.Api.Models.Health.StudentHealthProfile>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.StaffHealthProfile>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthMeasurement>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.InfirmaryVisit>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.InfirmaryMedicationRecord>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.InfirmaryReferral>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.MedicalPrescription>(entity =>
            {
                entity.HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
                entity.HasMany(p => p.Items)
                    .WithOne()
                    .HasForeignKey(i => i.PrescriptionId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
            modelBuilder.Entity<SMS.Api.Models.Health.MedicalPrescriptionItem>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.MedicalDocument>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthCheckupSchedule>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthCheckupConsent>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthCheckupResult>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthFollowUpAppointment>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.InfirmaryParentNotification>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthModuleSettings>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
            modelBuilder.Entity<SMS.Api.Models.Health.HealthInfirmaryRequest>().HasQueryFilter(x => TenantInfo != null && !string.IsNullOrEmpty(TenantInfo.Id) && EF.Property<string>(x, "TenantId") == TenantInfo.Id);
        }

        private static void ConfigureSubscriptionPackage(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<SubscriptionPackage>(entity =>
            {
                entity.ToTable("subscription_packages");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.MonthlyPrice).HasPrecision(18, 2);
                entity.Property(x => x.YearlyPrice).HasPrecision(18, 2);
            });
        }

        private static void ConfigurePlatformCompanyProfile(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<PlatformCompanyProfile>(entity =>
            {
                entity.ToTable("platform_company_profile");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.Id).ValueGeneratedOnAdd();
            });
        }

        private static void ConfigureSchoolSettings(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<SchoolSettings>(entity =>
            {
                entity.ToTable("SchoolSettings");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.Id).ValueGeneratedOnAdd();
            });
        }

        private static void ConfigureParentStudentMapping(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<ParentStudentMapping>(entity =>
            {
                entity.ToTable("parent_student_mappings");

                entity.HasKey(x => x.Id);

                entity.Property(x => x.Id)
                    .HasColumnName("Id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ParentUserId)
                    .HasColumnName("ParentUserId")
                    .IsRequired();

                entity.Property(x => x.StudentId)
                    .HasColumnName("StudentId")
                    .IsRequired();

                entity.Property(x => x.RelationshipType)
                    .HasColumnName("RelationshipType")
                    .HasMaxLength(50);

                entity.Property(x => x.IsPrimaryContact)
                    .HasColumnName("IsPrimaryContact");

                entity.Property(x => x.Status)
                    .HasColumnName("Status")
                    .HasMaxLength(20);

                entity.Property(x => x.BranchId)
                    .HasColumnName("BranchId");

                entity.Property(x => x.AcademicYearId)
                    .HasColumnName("AcademicYearId");

                entity.Property(x => x.OnboardingStatus)
                    .HasColumnName("OnboardingStatus")
                    .HasMaxLength(50);

                entity.Property(x => x.WelcomeEmailSentAt)
                    .HasColumnName("WelcomeEmailSentAt");

                entity.Property(x => x.EmailFailureReason)
                    .HasColumnName("EmailFailureReason")
                    .HasMaxLength(500);

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("CreatedAt");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("UpdatedAt");

                entity.HasOne(x => x.ParentUser)
                    .WithMany()
                    .HasForeignKey(x => x.ParentUserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasQueryFilter(x => !x.Student!.IsDeleted);

                entity.HasIndex(x => new { x.ParentUserId, x.StudentId })
                    .IsUnique()
                    .HasDatabaseName("UQ_parent_student_mappings_Parent_Student");

                entity.HasIndex(x => x.ParentUserId)
                    .HasDatabaseName("IX_parent_student_mappings_ParentUserId");

                entity.HasIndex(x => x.StudentId)
                    .HasDatabaseName("IX_parent_student_mappings_StudentId");
            });
        }

        private static void ConfigureTeacherAttendanceCorrection(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TeacherAttendanceCorrection>(entity =>
            {
                entity.ToTable("teacher_attendance_corrections");

                entity.HasKey(x => x.CorrectionId);

                entity.Property(x => x.AttendanceDate)
                    .HasColumnType("date")
                    .IsRequired();

                entity.Property(x => x.CurrentInTime)
                    .HasMaxLength(20);

                entity.Property(x => x.CurrentOutTime)
                    .HasMaxLength(20);

                entity.Property(x => x.RequestedInTime)
                    .HasMaxLength(20);

                entity.Property(x => x.RequestedOutTime)
                    .HasMaxLength(20);

                entity.Property(x => x.Reason)
                    .HasMaxLength(500)
                    .IsRequired();

                entity.Property(x => x.Status)
                    .HasMaxLength(20)
                    .HasDefaultValue("Pending")
                    .IsRequired();

                entity.Property(x => x.ApprovedRemarks)
                    .HasMaxLength(500);

                entity.Property(x => x.CreatedAt)
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnType("datetime");

                entity.HasIndex(x => new { x.StaffId, x.AttendanceDate })
                    .HasDatabaseName("ix_teacher_attendance_corrections_staff_date");

                entity.HasOne(x => x.Staff)
                    .WithMany()
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        private static void ConfigurePeriodSetting(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<PeriodSetting>(entity =>
            {
                entity.ToTable("period_settings");
                entity.HasKey(x => x.PeriodId);
                entity.Property(x => x.PeriodName).HasMaxLength(100).IsRequired();
                entity.Property(x => x.PeriodType).HasMaxLength(50).IsRequired();
            });
        }

        private static void ConfigureTeacherSubjectAssignment(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TeacherSubjectAssignment>(entity =>
            {
                entity.ToTable("teacher_subject_assignments");
                entity.HasKey(x => x.AssignmentId);
                entity.HasIndex(x => new { x.ClassId, x.SectionId, x.SubjectId }).IsUnique();
                entity.HasOne(x => x.Staff)
                    .WithMany()
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        private static void ConfigureTimetableHeader(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TimetableHeader>(entity =>
            {
                entity.ToTable("timetable_headers");
                entity.HasKey(x => x.HeaderId);
                entity.HasIndex(x => new { x.ClassId, x.SectionId, x.AcademicYear }).IsUnique();
            });
        }

        private static void ConfigureTimetableSlot(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TimetableSlot>(entity =>
            {
                entity.ToTable("timetable_slots");
                entity.HasKey(x => x.SlotId);
                entity.HasIndex(x => new { x.HeaderId, x.DayOfWeek });
                entity.HasIndex(x => new { x.TeacherId, x.DayOfWeek, x.StartTime, x.EndTime });
                entity.HasIndex(x => new { x.RoomNo, x.DayOfWeek, x.StartTime, x.EndTime });
            });
        }

        private static void ConfigureTeacherSubstitution(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TeacherSubstitution>(entity =>
            {
                entity.ToTable("teacher_substitutions");
                entity.HasKey(x => x.SubstitutionId);
                entity.HasIndex(x => new { x.Date, x.SubstituteTeacherId });
                entity.HasIndex(x => new { x.Date, x.OriginalTeacherId });
                entity.HasIndex(x => new { x.Date, x.Status });
            });
        }

        private static void ConfigureStudentBedAllocation(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<StudentBedAllocation>(entity =>
            {
                entity.ToTable("student_bed_allocations");
                entity.HasKey(x => x.AllocationId);
                entity.Property(x => x.RegistrationNo).HasMaxLength(100).IsRequired(false);
                entity.Property(x => x.StudentName).HasMaxLength(150).IsRequired(false);
                entity.HasIndex(x => new { x.RegistrationNo, x.Status });
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .IsRequired(false)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Hostel)
                    .WithMany(x => x.Allocations)
                    .HasForeignKey(x => x.HostelId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Room)
                    .WithMany(x => x.Allocations)
                    .HasForeignKey(x => x.RoomId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        // =====================================================
        // User Configuration
        // =====================================================

        private static void ConfigureUser(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<User>(entity =>
            {
                entity.HasKey(x => x.UserId);

                entity.HasIndex(x => x.MobileNumber)
                    .IsUnique();

                entity.Property(x => x.TenantId)
                    .IsRequired(false);
            });
        }

        // =====================================================
        // Role Configuration
        // =====================================================

        private static void ConfigureRole(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Role>(entity =>
            {
                entity.HasKey(x => x.RoleId);
            });
        }

        // =====================================================
        // User Roles Configuration
        // =====================================================

        private static void ConfigureUserRoles(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<User>()
                .HasMany(user => user.Roles)
                .WithMany(role => role.Users)
                .UsingEntity<Dictionary<string, object>>(
                    "user_roles",

                    role => role
                        .HasOne<Role>()
                        .WithMany()
                        .HasForeignKey("RoleId"),

                    user => user
                        .HasOne<User>()
                        .WithMany()
                         .HasForeignKey("UserId"));
        }

        // =====================================================
        // Admin Configuration
        // =====================================================

        private static void ConfigureAdmin(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Admin>(entity =>
            {
                entity.HasKey(x => x.AdminId);

                entity.HasIndex(x => x.MobileNumber)
                    .IsUnique();

                entity.Property(x => x.TenantId)
                    .IsRequired(false);
            });
        }

        // =====================================================
        // Admin Roles Configuration
        // =====================================================

        private static void ConfigureAdminRoles(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Admin>()
                .HasMany(admin => admin.Roles)
                .WithMany(role => role.Admins)
                .UsingEntity<Dictionary<string, object>>(
                    "admin_roles_junction",

                    role => role
                        .HasOne<Role>()
                        .WithMany()
                        .HasForeignKey("RoleId"),

                    admin => admin
                        .HasOne<Admin>()
                        .WithMany()
                        .HasForeignKey("AdminId"));
        }

        // =====================================================
        // OTP Verification Configuration
        // =====================================================

        private static void ConfigureOtpVerification(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<OtpVerification>(entity =>
            {
                entity.HasKey(x => x.OtpId);

                entity.HasOne(x => x.User)
                    .WithMany(user => user.OtpVerifications)
                    .HasForeignKey(x => x.UserId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(x => x.Admin)
                    .WithMany(admin => admin.OtpVerifications)
                    .HasForeignKey(x => x.AdminId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        // =====================================================
        // Department Configuration
        // =====================================================

        private static void ConfigureDepartment(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Department>(entity =>
            {
                entity.ToTable("departments");

                entity.HasKey(x => x.DepartmentId);

                entity.Property(x => x.DepartmentId)
                    .HasColumnName("DepartmentId")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.DepartmentName)
                    .IsRequired()
                    .HasMaxLength(150);

                entity.Property(x => x.DepartmentCode)
                    .IsRequired()
                    .HasMaxLength(50);

                entity.Property(x => x.Description)
                    .HasMaxLength(500);

                entity.Property(x => x.Status)
                    .IsRequired()
                    .HasMaxLength(20)
                    .HasDefaultValue("Active");

                entity.Property(x => x.HeadOfDepartment)
                    .HasColumnName("HeadOfDepartment")
                    .HasMaxLength(150);

                entity.Property(x => x.Category)
                    .HasColumnName("category")
                    .HasMaxLength(50)
                    .HasDefaultValue("Teaching");

                entity.HasIndex(x => x.DepartmentCode)
                    .IsUnique();
            });
        }

        // =====================================================
        // Subject Configuration
        // =====================================================

        private static void ConfigureSubject(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Subject>(entity =>
            {
                entity.ToTable("subjects");

                entity.HasKey(x => x.SubjectId);

                entity.Property(x => x.SubjectId)
                    .HasColumnName("SubjectId")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.SubjectCode)
                    .IsRequired()
                    .HasMaxLength(50);

                entity.Property(x => x.SubjectName)
                    .IsRequired()
                    .HasMaxLength(150);

                entity.Property(x => x.CourseCode)
                    .HasMaxLength(50);

                entity.Property(x => x.DepartmentId)
                    .HasColumnName("DepartmentId")
                    .IsRequired();

                entity.HasIndex(x => x.SubjectCode)
                    .IsUnique();

                entity.HasOne(x => x.Department)
                    .WithMany(x => x.Subjects)
                    .HasForeignKey(x => x.DepartmentId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        // =====================================================
        // Class Grade Configuration
        // =====================================================

        private static void ConfigureClassGrade(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<ClassGrade>(entity =>
            {
                entity.ToTable("classes");

                entity.HasKey(x => x.ClassId);

                entity.Property(x => x.ClassId)
                    .HasColumnName("id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ClassName)
                    .HasColumnName("ClassName")
                    .HasMaxLength(100);

                entity.Property(x => x.CampusLocation)
                    .HasColumnName("CampusLocation")
                    .HasMaxLength(100);

                entity.Property(x => x.AcademicYear)
                    .HasColumnName("AcademicYear")
                    .HasMaxLength(20)
                    .HasDefaultValue("2026-2027");

                entity.Property(x => x.DisplayOrder)
                    .HasColumnName("DisplayOrder");

                entity.Property(x => x.Status)
                    .HasColumnName("status")
                    .HasMaxLength(20)
                    .HasDefaultValue("Active");

                entity.Property(x => x.Remarks)
                    .HasColumnName("remarks");

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("CreatedAt")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP(6)");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("updated_at");
            });
        }

        // =====================================================
        // Class Subject Mapping Configuration
        // =====================================================

        private static void ConfigureClassSubjectMapping(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<ClassSubjectMapping>(entity =>
            {
                entity.ToTable("class_subject_mappings");
                entity.HasKey(x => x.Id);

                entity.Property(x => x.Id).HasColumnName("id");
                entity.Property(x => x.ClassId).HasColumnName("class_id");
                entity.Property(x => x.SubjectId).HasColumnName("subject_id");
                entity.Property(x => x.WeeklyPeriods).HasColumnName("weekly_periods").HasDefaultValue(5);

                entity.HasIndex(x => new { x.ClassId, x.SubjectId }).IsUnique();

                entity.HasOne(x => x.ClassGrade)
                    .WithMany(c => c.SubjectMappings)
                    .HasForeignKey(x => x.ClassId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(x => x.Subject)
                    .WithMany(s => s.SubjectMappings)
                    .HasForeignKey(x => x.SubjectId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        // =====================================================
        // Teacher Assignment Configuration
        // =====================================================

        private static void ConfigureTeacherAssignment(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TeacherAssignment>(entity =>
            {
                entity.ToTable("teacher_assignments");
                entity.HasKey(x => x.Id);

                entity.Property(x => x.Id).HasColumnName("id");
                entity.Property(x => x.ClassId).HasColumnName("class_id");
                entity.Property(x => x.SectionLetter).HasColumnName("section_letter").IsRequired().HasMaxLength(50);
                entity.Property(x => x.SubjectId).HasColumnName("subject_id");
                entity.Property(x => x.TeacherId).HasColumnName("teacher_id");
                entity.Property(x => x.Role).HasColumnName("role").IsRequired().HasMaxLength(50);
                entity.Property(x => x.Status).HasColumnName("status").IsRequired().HasMaxLength(50).HasDefaultValue("Active");

                entity.HasIndex(x => new { x.ClassId, x.SectionLetter, x.SubjectId, x.Role })
                    .HasDatabaseName("ux_teacher_assignments_class_sec_subj_role")
                    .IsUnique();

                entity.HasOne(x => x.ClassGrade)
                    .WithMany(c => c.TeacherAssignments)
                    .HasForeignKey(x => x.ClassId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(x => x.Subject)
                    .WithMany()
                    .HasForeignKey(x => x.SubjectId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(x => x.Teacher)
                    .WithMany()
                    .HasForeignKey(x => x.TeacherId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        // =====================================================
        // Class Section Configuration
        // =====================================================

        private static void ConfigureClassSection(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<ClassSection>(entity =>
            {
                entity.ToTable("class_sections");
                entity.HasKey(x => x.SectionId);

                entity.Property(x => x.SectionId).HasColumnName("id");
                entity.Property(x => x.ClassId).HasColumnName("class_id");
                entity.Property(x => x.SectionName).HasColumnName("section_letter").IsRequired().HasMaxLength(50);
                entity.Property(x => x.Capacity).HasColumnName("capacity").HasDefaultValue(40);
                entity.Property(x => x.Status).HasColumnName("status").IsRequired().HasMaxLength(20).HasDefaultValue("Active");
                entity.Property(x => x.Remarks).HasColumnName("remarks");
                entity.Property(x => x.RoomNo).HasColumnName("room_no").IsRequired(false).HasMaxLength(100);

                entity.HasIndex(x => new { x.ClassId, x.SectionName }).IsUnique();

                entity.HasOne(x => x.ClassGrade)
                    .WithMany(x => x.Sections)
                    .HasForeignKey(x => x.ClassId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        // =====================================================
        // Admission Application Configuration
        // =====================================================

        private void ConfigureAdmissionApplication(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<AdmissionApplication>(entity =>
            {
                entity.ToTable("admission_applications");
                entity.HasQueryFilter(x => !x.IsDeleted && (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
                entity.HasOne(x => x.AppliedClass)
                    .WithMany(classGrade =>
                        classGrade.AdmissionApplications)
                    .HasForeignKey(x => x.AppliedClassId)
                    .OnDelete(DeleteBehavior.Restrict);
            });
        }

        private void ConfigureApplicationDraft(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<ApplicationDraft>(entity =>
            {
                entity.ToTable("application_drafts");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
                entity.HasIndex(x => new { x.FormType, x.DraftKey, x.UserId });
            });
        }

        // =====================================================
        // Transport Route Configuration
        // =====================================================

        private static void ConfigureTransportRoute(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TransportRoute>(entity =>
            {
                entity.ToTable("transport_routes");

                entity.HasKey(x => x.RouteId);

                entity.Property(x => x.RouteCode)
                    .HasMaxLength(30)
                    .IsRequired();

                entity.Property(x => x.RouteName)
                    .HasMaxLength(150)
                    .IsRequired();

                entity.Property(x => x.StartLocation)
                    .HasMaxLength(150);

                entity.Property(x => x.EndLocation)
                    .HasMaxLength(150);

                entity.Property(x => x.DistanceKm)
                    .HasPrecision(10, 2);

                entity.Property(x => x.Description)
                    .HasMaxLength(500);

                entity.Property(x => x.Status)
                    .HasDefaultValue(true);

                entity.Property(x => x.IsDeleted)
                    .HasDefaultValue(false);

                entity.HasIndex(x => x.RouteCode)
                    .IsUnique()
                    .HasDatabaseName("ux_transport_routes_route_code");
            });
        }

        // =====================================================
        // Pickup Point Configuration
        // =====================================================

        private static void ConfigurePickupPoint(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<PickupPoint>(entity =>
            {
                entity.ToTable("transport_pickup_points");

                entity.HasKey(x => x.PickupPointId);

                entity.Property(x => x.PickupPointName)
                    .HasMaxLength(150)
                    .IsRequired();

                entity.Property(x => x.Landmark)
                    .HasMaxLength(250);

                entity.Property(x => x.DistanceFromStart)
                    .HasPrecision(10, 2);

                entity.HasOne(x => x.TransportRoute)
                    .WithMany()
                    .HasForeignKey(x => x.RouteId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasIndex(x => new
                {
                    x.RouteId,
                    x.SequenceNo
                });

                entity.HasIndex(x => new
                {
                    x.RouteId,
                    x.PickupPointName
                });
            });
        }

        // =====================================================
        // Transport Vehicle Configuration
        // =====================================================

        private static void ConfigureTransportVehicle(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TransportVehicle>(entity =>
            {
                entity.ToTable("transport_vehicles");

                entity.HasKey(x => x.VehicleId);

                entity.HasIndex(x => x.VehicleNumber)
                    .IsUnique();

                entity.HasIndex(x => x.RegistrationNumber)
                    .IsUnique();

                entity.Property(x => x.VehicleNumber)
                    .IsRequired()
                    .HasMaxLength(50);

                entity.Property(x => x.RegistrationNumber)
                    .IsRequired()
                    .HasMaxLength(50);

                entity.Property(x => x.VehicleName)
                    .HasMaxLength(100);

                entity.Property(x => x.VehicleType)
                    .HasMaxLength(50);

                entity.Property(x => x.Manufacturer)
                    .HasMaxLength(100);

                entity.Property(x => x.Model)
                    .HasMaxLength(100);

                entity.Property(x => x.InsuranceNumber)
                    .HasMaxLength(100);

                entity.Property(x => x.Status)
                    .HasDefaultValue(true);

                entity.Property(x => x.IsDeleted)
                    .HasDefaultValue(false);
            });
        }

        // =====================================================
        // Transport Driver Configuration
        // =====================================================

        private static void ConfigureTransportDriver(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TransportDriver>(entity =>
            {
                entity.ToTable("transport_drivers");

                entity.HasKey(x => x.DriverId);

                entity.Property(x => x.DriverName)
                    .IsRequired(false)
                    .HasMaxLength(255);

                entity.Property(x => x.MobileNumber)
                    .IsRequired(false)
                    .HasMaxLength(100);

                entity.Property(x => x.LicenceNumber)
                    .IsRequired(false)
                    .HasMaxLength(100);

                entity.Property(x => x.EmployeeId)
                    .IsRequired(false)
                    .HasMaxLength(100);

                entity.Property(x => x.AlternateMobileNumber)
                    .IsRequired(false)
                    .HasMaxLength(100);

                entity.Property(x => x.Email)
                    .IsRequired(false)
                    .HasMaxLength(150);

                entity.Property(x => x.Address)
                    .IsRequired(false);

                entity.Property(x => x.BloodGroup)
                    .IsRequired(false)
                    .HasMaxLength(20);

                entity.Property(x => x.EmergencyContactName)
                    .IsRequired(false)
                    .HasMaxLength(255);

                entity.Property(x => x.EmergencyContactNumber)
                    .IsRequired(false)
                    .HasMaxLength(100);

                entity.Property(x => x.Status)
                    .HasDefaultValue(true);

                entity.Property(x => x.IsDeleted)
                    .HasDefaultValue(false);
            });
        }

        private static void ConfigureTransportAttendant(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TransportAttendant>(entity =>
            {
                entity.ToTable("transport_attendants");
                entity.HasKey(x => x.AttendantId);
                entity.Property(x => x.AttendantName).HasMaxLength(255);
                entity.Property(x => x.MobileNumber).HasMaxLength(100);
                entity.Property(x => x.EmployeeId).HasMaxLength(100);
                entity.Property(x => x.Gender).HasMaxLength(50);
                entity.Property(x => x.BranchName).HasMaxLength(255);
                entity.Property(x => x.AlternateMobileNumber).HasMaxLength(100);
                entity.Property(x => x.BloodGroup).HasMaxLength(20);
                entity.Property(x => x.EmergencyContactName).HasMaxLength(255);
                entity.Property(x => x.EmergencyContactNumber).HasMaxLength(100);
                entity.Property(x => x.Status).HasDefaultValue(true);
                entity.Property(x => x.IsDeleted).HasDefaultValue(false);
            });
        }

        // =====================================================
        // Transport Vehicle Assignment Configuration
        // =====================================================

        private static void ConfigureTransportVehicleAssignment(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<TransportVehicleAssignment>(
                entity =>
                {
                    entity.ToTable("transport_vehicle_assignments");

                    entity.HasKey(x => x.AssignmentId);

                    entity.HasOne(x => x.Route)
                        .WithMany()
                        .HasForeignKey(x => x.RouteId)
                        .OnDelete(DeleteBehavior.Restrict);

                    entity.HasOne(x => x.Vehicle)
                        .WithMany()
                        .HasForeignKey(x => x.VehicleId)
                        .OnDelete(DeleteBehavior.Restrict);

                    entity.HasOne(x => x.Driver)
                        .WithMany()
                        .HasForeignKey(x => x.DriverId)
                        .OnDelete(DeleteBehavior.Restrict);

                    entity.HasOne(x => x.Attendant)
                        .WithMany()
                        .HasForeignKey(x => x.AttendantId)
                        .OnDelete(DeleteBehavior.Restrict)
                        .IsRequired(false);

                    entity.HasIndex(x => new
                    {
                        x.RouteId,
                        x.VehicleId,
                        x.DriverId,
                        x.EffectiveFrom
                    });

                    entity.HasIndex(x => x.VehicleId);

                    entity.HasIndex(x => x.DriverId);

                    entity.HasIndex(x => x.RouteId);

                    entity.HasIndex(x => new
                    {
                        x.VehicleId,
                        x.DriverId,
                        x.RouteId,
                        x.Status,
                        x.IsDeleted
                    })
                        .HasDatabaseName("IX_TVA_Vehicle_Driver_Route");

                    entity.Property(x => x.Status)
                        .HasDefaultValue(true);

                    entity.Property(x => x.IsDeleted)
                        .HasDefaultValue(false);
                });
        }

        // =====================================================
        // Student Transport Assignment Configuration
        // =====================================================

        private static void ConfigureStudentTransportAssignment(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<StudentTransportAssignment>(
                entity =>
                {
                    entity.ToTable("student_transport_assignments");

                    entity.HasKey(
                        x => x.StudentTransportAssignmentId);

                    entity.HasOne(x => x.Route)
                        .WithMany()
                        .HasForeignKey(x => x.RouteId)
                        .OnDelete(DeleteBehavior.Restrict);

                    entity.HasOne(x => x.PickupPoint)
                        .WithMany()
                        .HasForeignKey(x => x.PickupPointId)
                        .OnDelete(DeleteBehavior.Restrict);

                    entity.HasOne(x => x.VehicleAssignment)
                        .WithMany()
                        .HasForeignKey(
                            x => x.VehicleAssignmentId)
                        .OnDelete(DeleteBehavior.Restrict);

                    entity.Property(x => x.AdmissionNo)
                        .HasMaxLength(50)
                        .IsRequired();

                    entity.HasIndex(x => x.AdmissionNo);

                    entity.HasIndex(x => x.RouteId);

                    entity.HasIndex(x => x.PickupPointId);

                    entity.HasIndex(x => x.VehicleAssignmentId);

                    entity.HasIndex(x => new
                    {
                        x.AdmissionNo,
                        x.EffectiveFrom,
                        x.EffectiveTo
                    });

                    entity.HasIndex(x => new
                    {
                        x.RouteId,
                        x.PickupPointId,
                        x.VehicleAssignmentId,
                        x.Status,
                        x.IsDeleted
                    })
                        .HasDatabaseName("IX_STA_Route_Pickup_Vehicle");

                    entity.Property(x => x.TransportType)
                        .IsRequired()
                        .HasMaxLength(20);

                    entity.Property(x => x.Status)
                        .HasDefaultValue(true);

                    entity.Property(x => x.IsDeleted)
                        .HasDefaultValue(false);
                });
        }

        // =====================================================
        // Vehicle Maintenance Configuration
        // =====================================================

        private static void ConfigureVehicleMaintenance(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<VehicleMaintenance>(entity =>
            {
                entity.ToTable(
                    "transport_vehicle_maintenances");

                entity.HasKey(x => x.MaintenanceId);

                entity.Property(x => x.MaintenanceId)
                    .HasColumnName("maintenance_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.VehicleId)
                    .HasColumnName("vehicle_id")
                    .IsRequired();

                entity.Property(x => x.ServiceType)
                    .HasColumnName("service_type")
                    .HasMaxLength(150)
                    .IsRequired();

                entity.Property(x => x.ServiceDate)
                    .HasColumnName("service_date")
                    .HasColumnType("date")
                    .IsRequired();

                entity.Property(x => x.Cost)
                    .HasColumnName("cost")
                    .HasPrecision(12, 2)
                    .HasDefaultValue(0m);

                entity.Property(x => x.VendorCenter)
                    .HasColumnName("vendor_center")
                    .HasMaxLength(150);

                entity.Property(x => x.NextServiceDue)
                    .HasColumnName("next_service_due")
                    .HasColumnType("date");

                entity.Property(x => x.Remarks)
                    .HasColumnName("remarks")
                    .HasMaxLength(500);

                entity.Property(x => x.Status)
                    .HasColumnName("status")
                    .HasDefaultValue(true);

                entity.Property(x => x.IsDeleted)
                    .HasColumnName("is_deleted")
                    .HasDefaultValue(false);

                entity.Property(x => x.CreatedBy)
                    .HasColumnName("created_by");

                entity.Property(x => x.UpdatedBy)
                    .HasColumnName("updated_by");

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("created_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("updated_at")
                    .HasColumnType("datetime");

                entity.HasOne(x => x.Vehicle)
                    .WithMany()
                    .HasForeignKey(x => x.VehicleId)
                    .OnDelete(DeleteBehavior.Restrict);

                // Existing foreign-key index
                entity.HasIndex(x => x.VehicleId)
                    .HasDatabaseName("IX_transport_vehicle_maintenance_vehicle_id");

                // Transport report performance index
                entity.HasIndex(x => new
                {
                    x.VehicleId,
                    x.ServiceDate,
                    x.IsDeleted
                })
                    .HasDatabaseName("IX_VehMaint_Vehicle_ServiceDate_Deleted");
            });
        }

        private void ConfigureStandardTableNames(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Branch>().ToTable("branches");
            modelBuilder.Entity<Staff>().ToTable("staff");
            modelBuilder.Entity<StaffDocument>().ToTable("staff_documents");
            modelBuilder.Entity<StaffAttendance>().ToTable("staff_attendances");
            modelBuilder.Entity<StaffQualification>().ToTable("staff_qualifications");
            modelBuilder.Entity<StaffExperience>().ToTable("staff_experiences");
            modelBuilder.Entity<LeaveTypeConfig>().ToTable("leave_type_configs");
            modelBuilder.Entity<LeaveApplication>().ToTable("leave_applications");
            modelBuilder.Entity<HolidayCalendar>().ToTable("holiday_calendars");
            modelBuilder.Entity<Homework>().ToTable("homeworks");
            modelBuilder.Entity<HomeworkSubmission>().ToTable("homework_submissions");
            modelBuilder.Entity<Circular>().ToTable("circulars");
            modelBuilder.Entity<Meeting>().ToTable("meetings");
            modelBuilder.Entity<DirectChatMessage>().ToTable("direct_chat_messages");
            modelBuilder.Entity<NotificationReadState>().ToTable("notification_read_states");
            modelBuilder.Entity<AiConversation>().ToTable("ai_conversations");
            modelBuilder.Entity<AiChatMessage>().ToTable("ai_chat_messages");
            modelBuilder.Entity<SchoolEvent>().ToTable("school_events");
            modelBuilder.Entity<PayrollConfig>().ToTable("payroll_configs");
            modelBuilder.Entity<SalaryComponent>().ToTable("salary_components");
            modelBuilder.Entity<SalaryStructure>().ToTable("salary_structures");
            modelBuilder.Entity<SalaryStructureItem>().ToTable("salary_structure_items");
            modelBuilder.Entity<EmployeeSalaryAssignment>().ToTable("employee_salary_assignments");
            modelBuilder.Entity<Payslip>().ToTable("payslips");
            modelBuilder.Entity<PayrollRun>().ToTable("payroll_runs");
            modelBuilder.Entity<HostelWarden>().ToTable("hostel_wardens");
            modelBuilder.Entity<HostelAttendance>().ToTable("hostel_attendances");
            modelBuilder.Entity<School>().ToTable("schools");
            modelBuilder.Entity<AuditLog>().ToTable("audit_logs");
            modelBuilder.Entity<SystemNotification>().ToTable("system_notifications");
            modelBuilder.Entity<Role>().ToTable("roles");
            modelBuilder.Entity<User>().ToTable("users");
            modelBuilder.Entity<Admin>().ToTable("admins");
            modelBuilder.Entity<OtpVerification>().ToTable("otp_verifications");
            modelBuilder.Entity<HostelBlock>().ToTable("hostel_blocks");
            modelBuilder.Entity<RoomTypeConfig>().ToTable("room_type_configs");
            modelBuilder.Entity<RoomMaster>().ToTable("room_masters");
            modelBuilder.Entity<TransportAttendant>().ToTable("transport_attendants");

            // Finance Management mappings
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeeHead>(entity =>
            {
                entity.ToTable("feeheads");
                entity.Property(x => x.HostelConfigJson).HasColumnName("hostel_config_json");
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.DynamicFeeStructure>(entity =>
            {
                entity.ToTable("dynamicfeestructures");
                entity.Property(x => x.ItemsJson).HasColumnName("items_json");
                entity.Property(x => x.PaymentRequirement).HasColumnName("PaymentRequirement").HasDefaultValue("Pay After Enrollment");
                entity.Property(x => x.PreEnrollmentAmount).HasColumnName("PreEnrollmentAmount").HasPrecision(18, 2).HasDefaultValue(0.00m);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.StudentFeeAssignment>(entity =>
            {
                entity.ToTable("studentfeeassignments");
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeePayment>(entity =>
            {
                entity.ToTable("feepayments");
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeeCharge>(entity =>
            {
                entity.ToTable("feecharges");
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.PaymentAllocation>(entity =>
            {
                entity.ToTable("paymentallocations");
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeeSchedule>(entity =>
            {
                entity.ToTable("fee_schedules");
                entity.HasKey(x => x.Id);
                entity.HasIndex(x => x.AcademicYear).IsUnique();
                entity.Property(x => x.TermsJson).HasColumnName("terms_json");
                entity.Property(x => x.MonthlyConfigJson).HasColumnName("monthly_config_json");
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
                entity.HasMany(x => x.Terms)
                    .WithOne(t => t.FeeSchedule)
                    .HasForeignKey(t => t.FeeScheduleId)
                    .IsRequired(false)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasMany(x => x.MonthlyDates)
                    .WithOne(m => m.FeeSchedule)
                    .HasForeignKey(m => m.FeeScheduleId)
                    .IsRequired(false)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeeScheduleTerm>(entity =>
            {
                entity.ToTable("fee_schedule_terms");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });

            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeeScheduleMonthlyDate>(entity =>
            {
                entity.ToTable("fee_schedule_monthly_dates");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.Scholarship>(entity =>
            {
                entity.ToTable("scholarships");
                entity.HasKey(x => x.Id);
                entity.HasIndex(x => x.Code).IsUnique();
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.StudentScholarship>(entity =>
            {
                entity.ToTable("student_scholarships");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.DiscountRule>(entity =>
            {
                entity.ToTable("discounts");
                entity.HasKey(x => x.Id);
                entity.HasIndex(x => x.Code).IsUnique();
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.StudentDiscount>(entity =>
            {
                entity.ToTable("student_discounts");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FinancialAccount>(entity =>
            {
                entity.ToTable("financialaccounts");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.Expense>(entity =>
            {
                entity.ToTable("expenses");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.LedgerEntry>(entity =>
            {
                entity.ToTable("ledgerentries");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FinancialBudget>(entity =>
            {
                entity.ToTable("financial_budgets");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FinancialCategory>(entity =>
            {
                entity.ToTable("financial_categories");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FineRule>(entity =>
            {
                entity.ToTable("fine_rules");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.FeeRefundRequest>(entity =>
            {
                entity.ToTable("fee_refund_requests");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.HostelFeeConfig>(entity =>
            {
                entity.ToTable("hostel_fee_configs");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
            modelBuilder.Entity<SMS.Api.Models.FinanceManagement.ConcessionRule>(entity =>
            {
                entity.ToTable("concessionrules");
                entity.HasKey(x => x.Id);
                entity.Property<string>("TenantId").HasDefaultValue("tenant-default");
                entity.HasQueryFilter(x => (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
        }
        private void ConfigureAcademicYear(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<AcademicYear>(entity =>
            {
                entity.ToTable("academic_years");

                entity.HasKey(x => x.AcademicYearId);

                entity.Property(x => x.AcademicYearName)
                    .HasColumnName("academic_year_name")
                    .HasMaxLength(20)
                    .IsRequired();

                entity.Property(x => x.StartDate)
                    .HasColumnName("start_date")
                    .HasColumnType("date");

                entity.Property(x => x.EndDate)
                    .HasColumnName("end_date")
                    .HasColumnType("date");

                entity.Property(x => x.IsCurrent)
                    .HasColumnName("is_current");

                entity.Property(x => x.IsActive)
                    .HasColumnName("is_active")
                    .HasDefaultValue(true);

                entity.Property(x => x.IsDeleted)
                    .HasColumnName("is_deleted")
                    .HasDefaultValue(false);

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("created_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("updated_at")
                    .HasColumnType("datetime");

                entity.HasIndex(x => x.AcademicYearName)
                    .IsUnique();

                entity.HasQueryFilter(x => !x.IsDeleted && (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
        }

        private void ConfigureStudent(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Student>(entity =>
            {
                entity.ToTable("students");

                entity.Ignore("AcademicClassId");
                entity.Ignore("SectionTempId");

                entity.HasKey(x => x.StudentId);

                entity.Property(x => x.StudentId)
                    .HasColumnName("student_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.AdmissionNumber)
                    .HasColumnName("admission_number")
                    .HasMaxLength(50)
                    .IsRequired();

                entity.Property(x => x.RollNumber)
                    .HasColumnName("roll_number")
                    .HasMaxLength(30)
                    .IsRequired();

                entity.Property(x => x.StudentName)
                    .HasColumnName("student_name")
                    .HasMaxLength(150)
                    .IsRequired();

                entity.Property(x => x.DateOfBirth)
                    .HasColumnName("date_of_birth")
                    .HasColumnType("date");

                entity.Property(x => x.Gender)
                    .HasColumnName("gender")
                    .HasMaxLength(20);

                entity.Property(x => x.FatherName)
                    .HasColumnName("father_name")
                    .HasMaxLength(150);

                entity.Property(x => x.FatherMobile)
                    .HasColumnName("father_mobile")
                    .HasMaxLength(20);

                entity.Property(x => x.MotherName)
                    .HasColumnName("mother_name")
                    .HasMaxLength(150);

                entity.Property(x => x.MotherMobile)
                    .HasColumnName("mother_mobile")
                    .HasMaxLength(20);

                entity.Property(x => x.Email)
                    .HasColumnName("email")
                    .HasMaxLength(150);

                entity.Property(x => x.MobileNumber)
                    .HasColumnName("mobile_number")
                    .HasMaxLength(20);

                entity.Property(x => x.Address)
                    .HasColumnName("address")
                    .HasMaxLength(500);

                entity.Property(x => x.BranchId)
                    .HasColumnName("branch_id")
                    .IsRequired();

                entity.Property(x => x.AcademicYearId)
                    .HasColumnName("academic_year_id")
                    .IsRequired();

                entity.Property(x => x.ClassId)
                    .HasColumnName("class_id")
                    .IsRequired();

                entity.Property(x => x.SectionId)
                    .HasColumnName("section_id")
                    .IsRequired();

                entity.Property(x => x.Status)
                    .HasColumnName("status")
                    .HasMaxLength(20)
                    .HasDefaultValue("Active")
                    .IsRequired();

                entity.Property(x => x.IsDeleted)
                    .HasColumnName("is_deleted")
                    .HasDefaultValue(false);

                entity.Property(x => x.CreatedBy)
                    .HasColumnName("created_by");

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("created_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");

                entity.Property(x => x.UpdatedBy)
                    .HasColumnName("updated_by");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("updated_at")
                    .HasColumnType("datetime");

                entity.HasIndex(x => x.AdmissionNumber)
                    .IsUnique()
                    .HasDatabaseName("ux_students_admission_number");

                entity.HasIndex(x => new
                {
                    x.AcademicYearId,
                    x.ClassId,
                    x.SectionId,
                    x.RollNumber
                })
                    .IsUnique()
                    .HasDatabaseName("ux_students_year_class_section_roll");

                entity.HasIndex(x => new
                {
                    x.BranchId,
                    x.AcademicYearId,
                    x.ClassId,
                    x.SectionId,
                    x.Status
                })
                    .HasDatabaseName("ix_students_management_filter");

                entity.HasOne(x => x.Branch)
                    .WithMany(x => x.Students)
                    .HasForeignKey(x => x.BranchId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(x => x.AcademicYear)
                    .WithMany(x => x.Students)
                    .HasForeignKey(x => x.AcademicYearId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(x => x.ClassGrade)
                    .WithMany(x => x.Students)
                    .HasForeignKey(x => x.ClassId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(x => x.ClassSection)
                    .WithMany(x => x.Students)
                    .HasForeignKey(x => x.SectionId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasQueryFilter(x => !x.IsDeleted && (TenantInfo == null || EF.Property<string>(x, "TenantId") == TenantInfo.Id));
            });
        }
        private static void ConfigureStudentAttendanceSession(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<StudentAttendanceSession>(entity =>
            {
                entity.ToTable("student_attendance_sessions");
                entity.HasKey(x => x.AttendanceSessionId);

                entity.Property(x => x.AttendanceDate)
                    .HasColumnType("date")
                    .IsRequired();

                entity.Property(x => x.IsLocked)
                    .HasDefaultValue(false);

                entity.Property(x => x.CreatedAt)
                    .HasColumnType("datetime(6)")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP(6)");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnType("datetime(6)");

                entity.HasIndex(x => new
                {
                    x.AttendanceDate,
                    x.BranchId,
                    x.AcademicYearId,
                    x.ClassId,
                    x.SectionId,
                    x.SubjectId,
                    x.PeriodId
                })
                    .IsUnique()
                    .HasDatabaseName("UX_StudentAttendanceSession_Sheet");

                entity.HasIndex(x => x.BranchId);
                entity.HasIndex(x => x.AcademicYearId);
                entity.HasIndex(x => x.ClassId);
                entity.HasIndex(x => x.SectionId);
                entity.HasIndex(x => x.SubjectId);
                entity.HasIndex(x => x.PeriodId);
                entity.HasIndex(x => x.MarkedByStaffId);
            });
        }

        private static void ConfigureStudentAttendance(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<StudentAttendance>(entity =>
            {
                entity.ToTable("student_attendances");
                entity.HasKey(x => x.Id);

                entity.Property(x => x.Status)
                    .HasMaxLength(20)
                    .IsRequired();

                entity.Property(x => x.Remarks)
                    .HasMaxLength(500);

                entity.Property(x => x.CreatedAt)
                    .HasColumnType("datetime(6)")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP(6)");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnType("datetime(6)");

                entity.HasIndex(x => new
                {
                    x.AttendanceSessionId,
                    x.StudentId
                })
                    .IsUnique()
                    .HasDatabaseName("UX_StudentAttendance_SessionStudent");

                entity.HasIndex(x => x.StudentId);

                entity.HasOne(x => x.AttendanceSession)
                    .WithMany(x => x.AttendanceRecords)
                    .HasForeignKey(x => x.AttendanceSessionId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        private static void ConfigureAdmission(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Admission>(entity =>
            {
                entity.HasOne<ClassGrade>()
                    .WithMany()
                    .HasForeignKey(x => x.ClassId)
                    .OnDelete(DeleteBehavior.SetNull);
            });
        }

        private static void ConfigureDesignationMaster(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<SMS.Api.Models.AcademicManagement.DesignationMaster>(entity =>
            {
                entity.ToTable("designation_masters");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.DesignationName).HasMaxLength(150).IsRequired();
                entity.Property(x => x.EmployeeCategory).HasMaxLength(50).IsRequired();
                entity.Property(x => x.Status).HasMaxLength(20).IsRequired();
            });
        }

        private static void ConfigureStaffRelations(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<StaffQualification>(entity =>
            {
                entity.HasKey(x => x.Id);
                entity.HasOne(x => x.Staff)
                    .WithMany(s => s.Qualifications)
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<StaffExperience>(entity =>
            {
                entity.HasKey(x => x.Id);
                entity.HasOne(x => x.Staff)
                    .WithMany(s => s.ExperienceRecords)
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        private static void ConfigureNewExamination(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<NewExamination>(entity =>
            {
                entity.ToTable("new_examinations");
                entity.HasKey(x => x.ExamId);

                entity.Property(x => x.ExamId)
                    .HasColumnName("exam_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ExamName)
                    .HasColumnName("exam_name")
                    .HasMaxLength(200)
                    .IsRequired();

                entity.Property(x => x.AssessmentType)
                    .HasColumnName("assessment_type")
                    .HasMaxLength(100);

                entity.Property(x => x.AcademicTerm)
                    .HasColumnName("academic_term")
                    .HasMaxLength(100);

                entity.Property(x => x.StartDate)
                    .HasColumnName("start_date")
                    .HasColumnType("date");

                entity.Property(x => x.EndDate)
                    .HasColumnName("end_date")
                    .HasColumnType("date");

                entity.Property(x => x.ApplicableClasses)
                    .HasColumnName("applicable_classes")
                    .HasMaxLength(500);

                entity.Property(x => x.Status)
                    .HasColumnName("status")
                    .HasMaxLength(30)
                    .HasDefaultValue("Draft");

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("created_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");
            });
        }

        private static void ConfigureNewExamSubjectConfig(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<NewExamSubjectConfig>(entity =>
            {
                entity.ToTable("new_exam_subject_configs");
                entity.HasKey(x => x.ConfigId);

                entity.Property(x => x.ConfigId)
                    .HasColumnName("config_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ExamId)
                    .HasColumnName("exam_id");

                entity.Property(x => x.ClassName)
                    .HasColumnName("class_name")
                    .HasMaxLength(100);

                entity.Property(x => x.SubjectCode)
                    .HasColumnName("subject_code")
                    .HasMaxLength(50);

                entity.Property(x => x.SubjectName)
                    .HasColumnName("subject_name")
                    .HasMaxLength(150);

                entity.Property(x => x.IsActive)
                    .HasColumnName("is_active")
                    .HasDefaultValue(true);

                entity.Property(x => x.MaxMarks)
                    .HasColumnName("max_marks")
                    .HasPrecision(10, 2)
                    .HasDefaultValue(100m);

                entity.Property(x => x.PassMarks)
                    .HasColumnName("pass_marks")
                    .HasPrecision(10, 2)
                    .HasDefaultValue(35m);

                entity.HasOne<NewExamination>()
                    .WithMany(e => e.SubjectConfigs)
                    .HasForeignKey(x => x.ExamId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasIndex(x => new { x.ExamId, x.ClassName, x.SubjectCode })
                    .HasDatabaseName("ix_new_exam_subject_configs_exam_class_subject");
            });
        }

        private static void ConfigureNewExamTimetableSlot(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<NewExamTimetableSlot>(entity =>
            {
                entity.ToTable("new_exam_timetable_slots");
                entity.HasKey(x => x.SlotId);

                entity.Property(x => x.SlotId)
                    .HasColumnName("slot_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ExamId)
                    .HasColumnName("exam_id");

                entity.Property(x => x.ClassName)
                    .HasColumnName("class_name")
                    .HasMaxLength(100);

                entity.Property(x => x.SectionName)
                    .HasColumnName("section_name")
                    .HasMaxLength(100);

                entity.Property(x => x.SubjectCode)
                    .HasColumnName("subject_code")
                    .HasMaxLength(50);

                entity.Property(x => x.SubjectName)
                    .HasColumnName("subject_name")
                    .HasMaxLength(150);

                entity.Property(x => x.TotalMarks)
                    .HasColumnName("total_marks");

                entity.Property(x => x.ExamDate)
                    .HasColumnName("exam_date")
                    .HasColumnType("date");

                entity.Property(x => x.TimeSlot)
                    .HasColumnName("time_slot")
                    .HasMaxLength(100);

                entity.Property(x => x.Duration)
                    .HasColumnName("duration")
                    .HasMaxLength(50);

                entity.Property(x => x.RoomHall)
                    .HasColumnName("room_hall")
                    .HasMaxLength(100);

                entity.Property(x => x.InvigilatorFaculty)
                    .HasColumnName("invigilator_faculty")
                    .HasMaxLength(150);

                entity.Property(x => x.CreatedAt)
                    .HasColumnName("created_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");
            });
        }

        private static void ConfigureNewGradingScaleRule(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<NewGradingScaleRule>(entity =>
            {
                entity.ToTable("new_grading_scale_rules");
                entity.HasKey(x => x.RuleId);

                entity.Property(x => x.RuleId)
                    .HasColumnName("rule_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ExamType)
                    .HasColumnName("exam_type")
                    .HasMaxLength(100)
                    .HasDefaultValue("All");

                entity.Property(x => x.Grade)
                    .HasColumnName("grade")
                    .HasMaxLength(10);

                entity.Property(x => x.MinMarks)
                    .HasColumnName("min_marks")
                    .HasPrecision(10, 2);

                entity.Property(x => x.MaxMarks)
                    .HasColumnName("max_marks")
                    .HasPrecision(10, 2);

                entity.Property(x => x.Gpa)
                    .HasColumnName("gpa")
                    .HasPrecision(4, 2);

                entity.Property(x => x.PassFail)
                    .HasColumnName("pass_fail")
                    .HasMaxLength(10)
                    .HasDefaultValue("PASS");

                entity.Property(x => x.Remarks)
                    .HasColumnName("remarks")
                    .HasMaxLength(200);

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("updated_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");
            });
        }

        private static void ConfigureNewStudentExamResult(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<NewStudentExamResult>(entity =>
            {
                entity.ToTable("new_student_exam_results");
                entity.HasKey(x => x.ResultId);

                entity.Property(x => x.ResultId)
                    .HasColumnName("result_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ExamId).HasColumnName("exam_id");
                entity.Property(x => x.StudentId).HasColumnName("student_id");
                entity.Property(x => x.ClassName).HasColumnName("class_name").HasMaxLength(100);
                entity.Property(x => x.SectionName).HasColumnName("section_name").HasMaxLength(100);
                entity.Property(x => x.RollNo).HasColumnName("roll_no").HasMaxLength(50);
                entity.Property(x => x.AdmissionNo).HasColumnName("admission_no").HasMaxLength(50);
                entity.Property(x => x.StudentName).HasColumnName("student_name").HasMaxLength(200);

                entity.Property(x => x.TotalMarksObtained)
                    .HasColumnName("total_marks_obtained")
                    .HasPrecision(10, 2);

                entity.Property(x => x.TotalMaxMarks)
                    .HasColumnName("total_max_marks")
                    .HasPrecision(10, 2);

                entity.Property(x => x.Percentage)
                    .HasColumnName("percentage")
                    .HasPrecision(6, 2);

                entity.Property(x => x.Grade).HasColumnName("grade").HasMaxLength(10);
                entity.Property(x => x.Rank).HasColumnName("rank");
                entity.Property(x => x.ResultStatus).HasColumnName("result_status").HasMaxLength(20);

                entity.Property(x => x.CalculatedAt)
                    .HasColumnName("calculated_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");
            });
        }

        private static void ConfigureNewStudentMarksEntry(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<NewStudentMarksEntry>(entity =>
            {
                entity.ToTable("new_student_marks_entries");
                entity.HasKey(x => x.EntryId);

                entity.Property(x => x.EntryId)
                    .HasColumnName("entry_id")
                    .ValueGeneratedOnAdd();

                entity.Property(x => x.ExamId).HasColumnName("exam_id");
                entity.Property(x => x.SubjectCode).HasColumnName("subject_code").HasMaxLength(50);
                entity.Property(x => x.SubjectName).HasColumnName("subject_name").HasMaxLength(150);
                entity.Property(x => x.ClassName).HasColumnName("class_name").HasMaxLength(100);
                entity.Property(x => x.SectionName).HasColumnName("section_name").HasMaxLength(100);
                entity.Property(x => x.RollNo).HasColumnName("roll_no").HasMaxLength(50);
                entity.Property(x => x.AdmissionNo).HasColumnName("admission_no").HasMaxLength(50);
                entity.Property(x => x.StudentName).HasColumnName("student_name").HasMaxLength(200);

                entity.Property(x => x.AttendanceStatus)
                    .HasColumnName("attendance_status")
                    .HasMaxLength(20)
                    .HasDefaultValue("Present");

                entity.Property(x => x.MarksObtained)
                    .HasColumnName("marks_obtained")
                    .HasPrecision(10, 2);

                entity.Property(x => x.MaxMarks)
                    .HasColumnName("max_marks")
                    .HasPrecision(10, 2);

                entity.Property(x => x.Grade).HasColumnName("grade").HasMaxLength(10);

                entity.Property(x => x.EvaluatorRemarks)
                    .HasColumnName("evaluator_remarks")
                    .HasMaxLength(300);

                entity.Property(x => x.Status)
                    .HasColumnName("status")
                    .HasMaxLength(20)
                    .HasDefaultValue("Draft");

                entity.Property(x => x.UpdatedAt)
                    .HasColumnName("updated_at")
                    .HasColumnType("datetime")
                    .HasDefaultValueSql("CURRENT_TIMESTAMP");
            });
        }

        private static void ConfigureFacultyWorkshop(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<FacultyWorkshop>(entity =>
            {
                entity.ToTable("faculty_workshops");
                entity.HasKey(x => x.WorkshopId);
                entity.Property(x => x.WorkshopId).HasColumnName("id");
                entity.Property(x => x.Title).HasColumnName("title").IsRequired().HasMaxLength(200);
                entity.Property(x => x.Description).HasColumnName("description");
                entity.Property(x => x.TrainerName).HasColumnName("trainer_name").HasMaxLength(100);
                entity.Property(x => x.Organization).HasColumnName("organization").HasMaxLength(150);
                entity.Property(x => x.Venue).HasColumnName("venue").HasMaxLength(100);
                entity.Property(x => x.StartDate).HasColumnName("start_date");
                entity.Property(x => x.EndDate).HasColumnName("end_date");
                entity.Property(x => x.StartTime).HasColumnName("start_time").HasMaxLength(20);
                entity.Property(x => x.EndTime).HasColumnName("end_time").HasMaxLength(20);
                entity.Property(x => x.Category).HasColumnName("category").IsRequired().HasMaxLength(50);
                entity.Property(x => x.TargetRoleType).HasColumnName("target_role_type").HasMaxLength(100);
                entity.Property(x => x.Branch).HasColumnName("branch").HasMaxLength(100);
                entity.Property(x => x.Status).HasColumnName("status").IsRequired().HasMaxLength(20);
                entity.Property(x => x.CreatedAt).HasColumnName("created_at");
            });
        }

        private static void ConfigureEmployeeCompetencyAssessment(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<EmployeeCompetencyAssessment>(entity =>
            {
                entity.ToTable("employee_competency_assessments");
                entity.HasKey(x => x.AssessmentId);
                entity.Property(x => x.AssessmentId).HasColumnName("id");
                entity.Property(x => x.AssessmentName).HasColumnName("assessment_name").IsRequired().HasMaxLength(200);
                entity.Property(x => x.AssessmentType).HasColumnName("assessment_type").IsRequired().HasMaxLength(100);
                entity.Property(x => x.AssessmentCategory).HasColumnName("assessment_category").IsRequired().HasMaxLength(100);
                entity.Property(x => x.TotalMarks).HasColumnName("total_marks").IsRequired();
                entity.Property(x => x.PassingMarks).HasColumnName("passing_marks").IsRequired();
                entity.Property(x => x.GradingScheme).HasColumnName("grading_scheme").IsRequired().HasMaxLength(100);
                entity.Property(x => x.Description).HasColumnName("description");
                entity.Property(x => x.AssessmentInstructions).HasColumnName("assessment_instructions");
                entity.Property(x => x.ScheduledDate).HasColumnName("scheduled_date");
                entity.Property(x => x.StartTime).HasColumnName("start_time").HasMaxLength(20);
                entity.Property(x => x.EmployeeTypeFilter).HasColumnName("employee_type_filter").HasMaxLength(100);
                entity.Property(x => x.BranchFilter).HasColumnName("branch_filter").HasMaxLength(100);
                entity.Property(x => x.DepartmentFilter).HasColumnName("department_filter").HasMaxLength(100);
                entity.Property(x => x.DesignationFilter).HasColumnName("designation_filter").HasMaxLength(100);
                entity.Property(x => x.EndTime).HasColumnName("end_time").HasMaxLength(20);
                entity.Property(x => x.AssessmentMode).HasColumnName("assessment_mode").HasMaxLength(100);
                entity.Property(x => x.Venue).HasColumnName("venue").HasMaxLength(250);
                entity.Property(x => x.MainEvaluator).HasColumnName("main_evaluator").HasMaxLength(150);
                entity.Property(x => x.CoEvaluator).HasColumnName("co_evaluator").HasMaxLength(150);
                entity.Property(x => x.NotifyParticipants).HasColumnName("notify_participants").HasDefaultValue(true);
                entity.Property(x => x.AutoCertificates).HasColumnName("auto_certificates").HasDefaultValue(true);
                entity.Property(x => x.AddToCalendar).HasColumnName("add_to_calendar").HasDefaultValue(true);
                entity.Property(x => x.PublishImmediately).HasColumnName("publish_immediately").HasDefaultValue(true);
                entity.Property(x => x.CandidatesCount).HasColumnName("candidates_count");
                entity.Property(x => x.Status).HasColumnName("status").IsRequired().HasMaxLength(20);
                entity.Property(x => x.CreatedAt).HasColumnName("created_at");
            });
        }

        private static void ConfigureFacultyTrainingParticipation(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<FacultyTrainingParticipation>(entity =>
            {
                entity.ToTable("faculty_training_participations");
                entity.HasKey(x => x.ParticipationId);
                entity.Property(x => x.ParticipationId).HasColumnName("id");
                entity.Property(x => x.WorkshopId).HasColumnName("workshop_id").IsRequired();
                entity.Property(x => x.StaffId).HasColumnName("staff_id").IsRequired();
                entity.Property(x => x.RegistrationStatus).HasColumnName("registration_status").IsRequired().HasMaxLength(20);
                entity.Property(x => x.AssessmentScore).HasColumnName("assessment_score").HasPrecision(5, 2);
                entity.Property(x => x.CertificateIssued).HasColumnName("certificate_issued").IsRequired();
                entity.Property(x => x.CertificateNumber).HasColumnName("certificate_number").HasMaxLength(100);
                entity.Property(x => x.IssuedDate).HasColumnName("issued_date");

                entity.HasOne(x => x.Workshop)
                    .WithMany(x => x.Participants)
                    .HasForeignKey(x => x.WorkshopId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(x => x.Staff)
                    .WithMany()
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        private static void ConfigureEmployeeAssessmentCandidate(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<EmployeeAssessmentCandidate>(entity =>
            {
                entity.ToTable("employee_assessment_candidates");
                entity.HasKey(x => x.CandidateId);
                entity.Property(x => x.CandidateId).HasColumnName("id");
                entity.Property(x => x.AssessmentId).HasColumnName("assessment_id").IsRequired();
                entity.Property(x => x.StaffId).HasColumnName("staff_id").IsRequired();
                entity.Property(x => x.Status).HasColumnName("status").IsRequired().HasMaxLength(20);
                entity.Property(x => x.Score).HasColumnName("score").HasPrecision(5, 2);
                entity.Property(x => x.Grade).HasColumnName("grade").HasMaxLength(10);
                entity.Property(x => x.Remarks).HasColumnName("remarks");
                entity.Property(x => x.CertificateIssued).HasColumnName("certificate_issued").IsRequired();
                entity.Property(x => x.CertificateNumber).HasColumnName("certificate_number").HasMaxLength(100);
                entity.Property(x => x.IssuedDate).HasColumnName("issued_date");

                entity.HasOne(x => x.Assessment)
                    .WithMany(x => x.Candidates)
                    .HasForeignKey(x => x.AssessmentId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(x => x.Staff)
                    .WithMany()
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        private static void ConfigureAiEntities(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<AiConversation>(entity =>
            {
                entity.ToTable("ai_conversations");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.Id).HasColumnName("id").HasMaxLength(64);
                entity.Property(x => x.TenantId).HasColumnName("TenantId").HasMaxLength(64);
                entity.Property(x => x.UserId).HasColumnName("user_id").IsRequired();
                entity.Property(x => x.UserRole).HasColumnName("user_role").HasMaxLength(50).IsRequired();
                entity.Property(x => x.Title).HasColumnName("title").HasMaxLength(255).IsRequired();
                entity.Property(x => x.SchoolId).HasColumnName("school_id");
                entity.Property(x => x.BranchId).HasColumnName("branch_id");
                entity.Property(x => x.AcademicYearId).HasColumnName("academic_year_id");
                entity.Property(x => x.IsPinned).HasColumnName("is_pinned");
                entity.Property(x => x.IsDeleted).HasColumnName("is_deleted");
                entity.Property(x => x.CreatedAt).HasColumnName("created_at");
                entity.Property(x => x.UpdatedAt).HasColumnName("updated_at");

                entity.HasMany(x => x.Messages)
                    .WithOne(m => m.Conversation)
                    .HasForeignKey(m => m.ConversationId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<AiChatMessage>(entity =>
            {
                entity.ToTable("ai_chat_messages");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.Id).HasColumnName("id").HasMaxLength(64);
                entity.Property(x => x.TenantId).HasColumnName("TenantId").HasMaxLength(64);
                entity.Property(x => x.ConversationId).HasColumnName("conversation_id").HasMaxLength(64).IsRequired();
                entity.Property(x => x.Sender).HasColumnName("sender").HasMaxLength(20).IsRequired();
                entity.Property(x => x.Content).HasColumnName("content").IsRequired();
                entity.Property(x => x.ToolCallsJson).HasColumnName("tool_calls_json");
                entity.Property(x => x.VisualType).HasColumnName("visual_type").HasMaxLength(50);
                entity.Property(x => x.VisualDataJson).HasColumnName("visual_data_json");
                entity.Property(x => x.PendingActionJson).HasColumnName("pending_action_json");
                entity.Property(x => x.IsActionExecuted).HasColumnName("is_action_executed");
                entity.Property(x => x.CreatedAt).HasColumnName("created_at");
            });
        }

        private void ConfigureCurriculumEntities(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<CurriculumSyllabus>(entity =>
            {
                entity.ToTable("curriculum_syllabi");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.Title).HasMaxLength(200).IsRequired();
                entity.Property(x => x.ClassName).HasMaxLength(60).IsRequired();
                entity.Property(x => x.SectionName).HasMaxLength(40);
                entity.Property(x => x.SubjectName).HasMaxLength(120).IsRequired();
                entity.Property(x => x.AcademicYear).HasMaxLength(40).IsRequired();
                entity.Property(x => x.BranchName).HasMaxLength(100);
                entity.Property(x => x.Board).HasMaxLength(60);
                entity.Property(x => x.Term).HasMaxLength(60);
                entity.Property(x => x.Status).HasMaxLength(30).IsRequired();
                entity.Property(x => x.CreatedByName).HasMaxLength(120);
                entity.Property(x => x.CreatedByRole).HasMaxLength(60);
                entity.Property(x => x.CreatedByUserId).HasMaxLength(120);

                entity.HasMany(x => x.Units)
                    .WithOne(u => u.Syllabus)
                    .HasForeignKey(u => u.SyllabusId)
                    .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<CurriculumUnit>(entity =>
            {
                entity.ToTable("curriculum_units");
                entity.HasKey(x => x.Id);
                entity.Property(x => x.UnitTitle).HasMaxLength(200).IsRequired();
                entity.Property(x => x.TargetMonth).HasMaxLength(40);
                entity.Property(x => x.CompletionStatus).HasMaxLength(30).IsRequired();
            });
        }

        private static void ConfigureSportsEntities(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Sport>(entity =>
            {
                entity.ToTable("sports_master");
                entity.HasKey(x => x.SportId);
                entity.HasIndex(x => x.SportCode);
                entity.HasIndex(x => x.Status);
            });

            modelBuilder.Entity<CoachAssignment>(entity =>
            {
                entity.ToTable("sports_coaches");
                entity.HasKey(x => x.CoachId);
                entity.HasOne(x => x.Staff)
                    .WithMany()
                    .HasForeignKey(x => x.StaffId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.CoachCode);
                entity.HasIndex(x => x.StaffId);
            });

            modelBuilder.Entity<SportsRegistration>(entity =>
            {
                entity.ToTable("sports_registrations");
                entity.HasKey(x => x.RegistrationId);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Sport)
                    .WithMany(s => s.Registrations)
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.AssignedCoach)
                    .WithMany()
                    .HasForeignKey(x => x.AssignedCoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.AcademicYearRef)
                    .WithMany()
                    .HasForeignKey(x => x.AcademicYearId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Event)
                    .WithMany()
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => new { x.StudentId, x.SportId, x.AcademicYear });
                entity.HasIndex(x => x.EventId);
                entity.HasIndex(x => x.RegistrationStatus);
            });

            modelBuilder.Entity<SportsTeam>(entity =>
            {
                entity.ToTable("sports_teams");
                entity.HasKey(x => x.TeamId);
                entity.HasOne(x => x.Sport)
                    .WithMany(s => s.Teams)
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.CaptainStudent)
                    .WithMany()
                    .HasForeignKey(x => x.CaptainStudentId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.ViceCaptainStudent)
                    .WithMany()
                    .HasForeignKey(x => x.ViceCaptainStudentId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.AssignedCoach)
                    .WithMany()
                    .HasForeignKey(x => x.AssignedCoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.SportId);
                entity.HasIndex(x => x.AcademicYear);
            });

            modelBuilder.Entity<SportsTeamMember>(entity =>
            {
                entity.ToTable("sports_team_members");
                entity.HasKey(x => x.TeamMemberId);
                entity.HasOne(x => x.Team)
                    .WithMany(t => t.Members)
                    .HasForeignKey(x => x.TeamId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasIndex(x => new { x.TeamId, x.StudentId });
            });

            modelBuilder.Entity<SportsEvent>(entity =>
            {
                entity.ToTable("sports_events");
                entity.HasKey(x => x.EventId);
                entity.HasOne(x => x.Sport)
                    .WithMany(s => s.Events)
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.AssignedCoach)
                    .WithMany()
                    .HasForeignKey(x => x.AssignedCoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.EventDate);
                entity.HasIndex(x => x.EventStatus);
            });

            modelBuilder.Entity<SportsEventParticipant>(entity =>
            {
                entity.ToTable("sports_event_participants");
                entity.HasKey(x => x.ParticipantId);
                entity.HasOne(x => x.Event)
                    .WithMany(e => e.Participants)
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Team)
                    .WithMany()
                    .HasForeignKey(x => x.TeamId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasIndex(x => x.EventId);
            });

            modelBuilder.Entity<SportsTimetable>(entity =>
            {
                entity.ToTable("sports_timetables");
                entity.HasKey(x => x.TimetableId);
                entity.HasOne(x => x.Sport)
                    .WithMany(s => s.Timetables)
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Coach)
                    .WithMany()
                    .HasForeignKey(x => x.CoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => new { x.AcademicYear, x.DayOfWeek });
            });

            modelBuilder.Entity<SportsAttendance>(entity =>
            {
                entity.ToTable("sports_attendances");
                entity.HasKey(x => x.AttendanceId);
                entity.HasOne(x => x.Sport)
                    .WithMany()
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Timetable)
                    .WithMany()
                    .HasForeignKey(x => x.TimetableId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Event)
                    .WithMany()
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Coach)
                    .WithMany()
                    .HasForeignKey(x => x.CoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => new { x.AttendanceDate, x.SportId, x.StudentId });
            });

            modelBuilder.Entity<SportsResult>(entity =>
            {
                entity.ToTable("sports_results");
                entity.HasKey(x => x.ResultId);
                entity.HasOne(x => x.Event)
                    .WithMany()
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Sport)
                    .WithMany()
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Team)
                    .WithMany()
                    .HasForeignKey(x => x.TeamId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.EventId);
            });

            modelBuilder.Entity<SportsAchievement>(entity =>
            {
                entity.ToTable("sports_achievements");
                entity.HasKey(x => x.AchievementId);
                entity.HasOne(x => x.Result)
                    .WithMany()
                    .HasForeignKey(x => x.ResultId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Event)
                    .WithMany()
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Sport)
                    .WithMany()
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Team)
                    .WithMany()
                    .HasForeignKey(x => x.TeamId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.StudentId);
            });

            modelBuilder.Entity<SportsEquipment>(entity =>
            {
                entity.ToTable("sports_equipments");
                entity.HasKey(x => x.EquipmentId);
                entity.HasOne(x => x.Sport)
                    .WithMany()
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.AssignedCoach)
                    .WithMany()
                    .HasForeignKey(x => x.AssignedCoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.EquipmentCode);
            });

            modelBuilder.Entity<SportsEquipmentTransaction>(entity =>
            {
                entity.ToTable("sports_equipment_transactions");
                entity.HasKey(x => x.TransactionId);
                entity.HasOne(x => x.Equipment)
                    .WithMany(e => e.Transactions)
                    .HasForeignKey(x => x.EquipmentId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasOne(x => x.Coach)
                    .WithMany()
                    .HasForeignKey(x => x.CoachId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.EquipmentId);
            });

            modelBuilder.Entity<SportsCompetitionMatch>(entity =>
            {
                entity.ToTable("sports_competition_matches");
                entity.HasKey(x => x.MatchId);
                entity.HasOne(x => x.Event)
                    .WithMany(e => e.Matches)
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasOne(x => x.Team)
                    .WithMany()
                    .HasForeignKey(x => x.TeamId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.EventId);
            });

            modelBuilder.Entity<SportsIncident>(entity =>
            {
                entity.ToTable("sports_incidents");
                entity.HasKey(x => x.IncidentId);
                entity.HasOne(x => x.Student)
                    .WithMany()
                    .HasForeignKey(x => x.StudentId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Sport)
                    .WithMany()
                    .HasForeignKey(x => x.SportId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Event)
                    .WithMany()
                    .HasForeignKey(x => x.EventId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasOne(x => x.Timetable)
                    .WithMany()
                    .HasForeignKey(x => x.TimetableId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.StudentId);
                entity.HasIndex(x => x.IncidentDateTime);
            });
        }

        private static void ConfigureCanteenEntities(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<CanteenOutlet>(entity =>
            {
                entity.ToTable("canteen_outlets");
                entity.HasKey(x => x.OutletId);
                entity.HasIndex(x => x.Code);
                entity.HasIndex(x => x.Status);
            });

            modelBuilder.Entity<CanteenCategory>(entity =>
            {
                entity.ToTable("canteen_categories");
                entity.HasKey(x => x.CategoryId);
                entity.HasIndex(x => x.DisplayOrder);
            });

            modelBuilder.Entity<CanteenMenuItem>(entity =>
            {
                entity.ToTable("canteen_menu_items");
                entity.HasKey(x => x.MenuItemId);
                entity.Property(x => x.Price).HasPrecision(18, 2);
                entity.HasOne(x => x.Outlet)
                    .WithMany(o => o.MenuItems)
                    .HasForeignKey(x => x.OutletId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasOne(x => x.Category)
                    .WithMany(c => c.MenuItems)
                    .HasForeignKey(x => x.CategoryId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasIndex(x => x.Code);
                entity.HasIndex(x => x.OutletId);
                entity.HasIndex(x => x.CategoryId);
            });

            modelBuilder.Entity<CanteenOrder>(entity =>
            {
                entity.ToTable("canteen_orders");
                entity.HasKey(x => x.OrderId);
                entity.Property(x => x.Subtotal).HasPrecision(18, 2);
                entity.Property(x => x.TaxAmount).HasPrecision(18, 2);
                entity.Property(x => x.PackagingFee).HasPrecision(18, 2);
                entity.Property(x => x.TotalAmount).HasPrecision(18, 2);
                entity.HasOne(x => x.Outlet)
                    .WithMany(o => o.Orders)
                    .HasForeignKey(x => x.OutletId)
                    .OnDelete(DeleteBehavior.Restrict);
                entity.HasIndex(x => x.OrderCode);
                entity.HasIndex(x => x.Token);
                entity.HasIndex(x => x.Status);
                entity.HasIndex(x => x.OrderDate);
            });

            modelBuilder.Entity<CanteenOrderItem>(entity =>
            {
                entity.ToTable("canteen_order_items");
                entity.HasKey(x => x.OrderItemId);
                entity.Property(x => x.UnitPrice).HasPrecision(18, 2);
                entity.Property(x => x.TotalPrice).HasPrecision(18, 2);
                entity.HasOne(x => x.Order)
                    .WithMany(o => o.Items)
                    .HasForeignKey(x => x.OrderId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasIndex(x => x.OrderId);
            });

            modelBuilder.Entity<CanteenOrderTimeline>(entity =>
            {
                entity.ToTable("canteen_order_timelines");
                entity.HasKey(x => x.TimelineId);
                entity.HasOne(x => x.Order)
                    .WithMany(o => o.Timeline)
                    .HasForeignKey(x => x.OrderId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasIndex(x => x.OrderId);
            });

            modelBuilder.Entity<CanteenInventoryItem>(entity =>
            {
                entity.ToTable("canteen_inventory_items");
                entity.HasKey(x => x.ItemId);
                entity.Property(x => x.AvailableQuantity).HasPrecision(18, 2);
                entity.Property(x => x.ReorderLevel).HasPrecision(18, 2);
                entity.Property(x => x.CostPerUnit).HasPrecision(18, 2);
                entity.HasOne(x => x.Outlet)
                    .WithMany(o => o.InventoryItems)
                    .HasForeignKey(x => x.OutletId)
                    .OnDelete(DeleteBehavior.SetNull);
                entity.HasIndex(x => x.OutletId);
                entity.HasIndex(x => x.Status);
            });

            modelBuilder.Entity<CanteenStockMovement>(entity =>
            {
                entity.ToTable("canteen_stock_movements");
                entity.HasKey(x => x.MovementId);
                entity.Property(x => x.Quantity).HasPrecision(18, 2);
                entity.Property(x => x.BalanceAfter).HasPrecision(18, 2);
                entity.HasOne(x => x.Item)
                    .WithMany(i => i.Movements)
                    .HasForeignKey(x => x.ItemId)
                    .OnDelete(DeleteBehavior.Cascade);
                entity.HasIndex(x => x.ItemId);
                entity.HasIndex(x => x.DateTime);
            });

            modelBuilder.Entity<CanteenStockRequest>(entity =>
            {
                entity.ToTable("canteen_stock_requests");
                entity.HasKey(x => x.RequestId);
                entity.Property(x => x.RequestedQuantity).HasPrecision(18, 2);
                entity.Property(x => x.IssuedQuantity).HasPrecision(18, 2);
                entity.HasIndex(x => x.OutletId);
                entity.HasIndex(x => x.Status);
            });

            modelBuilder.Entity<CanteenFeedback>(entity =>
            {
                entity.ToTable("canteen_feedback");
                entity.HasKey(x => x.FeedbackId);
                entity.HasIndex(x => x.Status);
            });

            modelBuilder.Entity<CanteenSetting>(entity =>
            {
                entity.ToTable("canteen_settings");
                entity.HasKey(x => x.SettingId);
                entity.Property(x => x.GstPercentage).HasPrecision(10, 2);
                entity.Property(x => x.PackagingFee).HasPrecision(18, 2);
            });
        }
    }
}
