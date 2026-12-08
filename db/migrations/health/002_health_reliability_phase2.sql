-- ============================================================================
-- Phase 2 Reliability & Performance Migration (Review BEFORE applying)
-- Run 002_check_duplicates.sql first. Fails safely if duplicates exist.
-- ============================================================================

DELIMITER $$
DROP PROCEDURE IF EXISTS sp_phase2_verify_no_duplicates $$
CREATE PROCEDURE sp_phase2_verify_no_duplicates()
BEGIN
    DECLARE dup_count INT DEFAULT 0;

    SELECT COUNT(*) INTO dup_count FROM (
        SELECT 1 FROM infirmary_visits GROUP BY TenantId, visit_code HAVING COUNT(*) > 1
    ) t;
    IF dup_count > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration aborted: duplicate (TenantId, visit_code) rows exist in infirmary_visits.';
    END IF;

    SELECT COUNT(*) INTO dup_count FROM (
        SELECT 1 FROM medical_prescriptions GROUP BY TenantId, prescription_code HAVING COUNT(*) > 1
    ) t;
    IF dup_count > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration aborted: duplicate (TenantId, prescription_code) rows exist in medical_prescriptions.';
    END IF;

    SELECT COUNT(*) INTO dup_count FROM (
        SELECT 1 FROM student_health_profiles GROUP BY TenantId, student_id HAVING COUNT(*) > 1
    ) t;
    IF dup_count > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration aborted: duplicate (TenantId, student_id) rows exist in student_health_profiles.';
    END IF;

    SELECT COUNT(*) INTO dup_count FROM (
        SELECT 1 FROM staff_health_profiles GROUP BY TenantId, staff_id HAVING COUNT(*) > 1
    ) t;
    IF dup_count > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Migration aborted: duplicate (TenantId, staff_id) rows exist in staff_health_profiles.';
    END IF;
END $$
CALL sp_phase2_verify_no_duplicates() $$
DROP PROCEDURE IF EXISTS sp_phase2_verify_no_duplicates $$
DELIMITER ;

-- 1. Unique constraints per tenant
ALTER TABLE `infirmary_visits`
    ADD UNIQUE INDEX `ux_iv_tenant_visit_code` (`TenantId`, `visit_code`);

ALTER TABLE `medical_prescriptions`
    ADD UNIQUE INDEX `ux_mp_tenant_rx_code` (`TenantId`, `prescription_code`);

ALTER TABLE `student_health_profiles`
    ADD UNIQUE INDEX `ux_shp_tenant_student` (`TenantId`, `student_id`);

ALTER TABLE `staff_health_profiles`
    ADD UNIQUE INDEX `ux_sthp_tenant_staff` (`TenantId`, `staff_id`);

-- 2. Dashboard date-range & paging performance indexes
ALTER TABLE `infirmary_visits`
    ADD INDEX `idx_iv_tenant_branch_date` (`TenantId`, `branch_id`, `visit_date_time`),
    ADD INDEX `idx_iv_tenant_category` (`TenantId`, `complaint_category`);

ALTER TABLE `health_checkup_schedules`
    ADD INDEX `idx_hcs_tenant_branch_date` (`TenantId`, `branch_id`, `scheduled_date`, `status`);

ALTER TABLE `health_checkup_results`
    ADD INDEX `idx_hcr_tenant_branch_status` (`TenantId`, `branch_id`, `status`, `examination_date`);

-- 3. Numeric vitals columns (old text columns preserved for backward compatibility)
ALTER TABLE `infirmary_visits`
    ADD COLUMN `temperature_c` DECIMAL(4,1) NULL AFTER `temperature`,
    ADD COLUMN `systolic` INT NULL AFTER `blood_pressure`,
    ADD COLUMN `diastolic` INT NULL AFTER `systolic`,
    ADD COLUMN `pulse_bpm` INT NULL AFTER `pulse`,
    ADD COLUMN `spo2` INT NULL AFTER `oxygen_saturation`;
