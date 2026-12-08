-- ============================================================================
-- Phase 1 Security Migration Script (Review BEFORE applying to database)
-- Target: Tenant Databases (and Master DB if running in shared-DB mode)
-- ============================================================================

-- 1. Add stored_file_name column to medical_documents for exact file lookup
ALTER TABLE `medical_documents`
    ADD COLUMN `stored_file_name` VARCHAR(255) NULL AFTER `file_name`,
    ADD INDEX `idx_md_stored_file_name` (`stored_file_name`);

-- 2. Add composite index on audit_logs for fast Health read/write audit queries & retention cleanup
ALTER TABLE `audit_logs`
    ADD INDEX `IX_audit_logs_action_timestamp` (`Action`, `Timestamp`),
    ADD INDEX `IX_audit_logs_userid_timestamp` (`UserId`, `Timestamp`);

-- 3. Inspection Query: Count existing Health rows using 'tenant-default'
SELECT 'student_health_profiles' AS tbl, COUNT(*) AS default_tenant_rows FROM `student_health_profiles` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'staff_health_profiles', COUNT(*) FROM `staff_health_profiles` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'health_measurements', COUNT(*) FROM `health_measurements` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'infirmary_visits', COUNT(*) FROM `infirmary_visits` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'infirmary_medication_records', COUNT(*) FROM `infirmary_medication_records` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'infirmary_referrals', COUNT(*) FROM `infirmary_referrals` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'medical_prescriptions', COUNT(*) FROM `medical_prescriptions` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'medical_prescription_items', COUNT(*) FROM `medical_prescription_items` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'medical_documents', COUNT(*) FROM `medical_documents` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'health_checkup_schedules', COUNT(*) FROM `health_checkup_schedules` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'health_checkup_consents', COUNT(*) FROM `health_checkup_consents` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'health_checkup_results', COUNT(*) FROM `health_checkup_results` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'health_follow_up_appointments', COUNT(*) FROM `health_follow_up_appointments` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'infirmary_parent_notifications', COUNT(*) FROM `infirmary_parent_notifications` WHERE `TenantId` = 'tenant-default'
UNION ALL SELECT 'health_module_settings', COUNT(*) FROM `health_module_settings` WHERE `TenantId` = 'tenant-default';
