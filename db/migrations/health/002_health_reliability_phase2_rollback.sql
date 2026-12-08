-- ============================================================================
-- Rollback for Phase 2 Reliability Migration (002_health_reliability_phase2.sql)
-- ============================================================================

ALTER TABLE `infirmary_visits`
    DROP COLUMN `spo2`,
    DROP COLUMN `pulse_bpm`,
    DROP COLUMN `diastolic`,
    DROP COLUMN `systolic`,
    DROP COLUMN `temperature_c`,
    DROP INDEX `idx_iv_tenant_category`,
    DROP INDEX `idx_iv_tenant_branch_date`,
    DROP INDEX `ux_iv_tenant_visit_code`;

ALTER TABLE `medical_prescriptions`
    DROP INDEX `ux_mp_tenant_rx_code`;

ALTER TABLE `student_health_profiles`
    DROP INDEX `ux_shp_tenant_student`;

ALTER TABLE `staff_health_profiles`
    DROP INDEX `ux_sthp_tenant_staff`;

ALTER TABLE `health_checkup_schedules`
    DROP INDEX `idx_hcs_tenant_branch_date`;

ALTER TABLE `health_checkup_results`
    DROP INDEX `idx_hcr_tenant_branch_status`;
