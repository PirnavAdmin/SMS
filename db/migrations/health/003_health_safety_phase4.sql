-- Phase 4 Clinical Safety, Feature Flags, Notification Channels & Teacher Infirmary Requests
-- Review carefully BEFORE applying. Do NOT run automatically.

ALTER TABLE `infirmary_medication_records`
  ADD COLUMN `allergy_warning_shown` TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN `allergy_override_reason` VARCHAR(500) NULL,
  ADD COLUMN `allergy_override_by` VARCHAR(150) NULL;

ALTER TABLE `medical_prescriptions`
  ADD COLUMN `allergy_warning_shown` TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN `allergy_override_reason` VARCHAR(500) NULL,
  ADD COLUMN `allergy_override_by` VARCHAR(150) NULL;

ALTER TABLE `health_module_settings`
  ADD COLUMN `allergy_check_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN `abnormal_vitals_check_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN `use_official_growth_tables` TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN `vital_thresholds_json` TEXT NULL,
  ADD COLUMN `thresholds_reviewed_by_doctor` VARCHAR(150) NULL,
  ADD COLUMN `thresholds_reviewed_at` DATETIME(6) NULL;

ALTER TABLE `infirmary_parent_notifications`
  ADD COLUMN `delivery_channel` VARCHAR(30) NOT NULL DEFAULT 'InApp',
  ADD COLUMN `retry_count` INT NOT NULL DEFAULT 0,
  ADD COLUMN `last_error` VARCHAR(500) NULL,
  ADD COLUMN `delivered_at` DATETIME(6) NULL;

CREATE TABLE IF NOT EXISTS `health_infirmary_requests` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `TenantId` VARCHAR(64) NOT NULL,
  `branch_id` INT NULL,
  `student_id` INT NOT NULL,
  `requested_by_user_id` INT NOT NULL,
  `requested_by_name` VARCHAR(150) NOT NULL,
  `reason` VARCHAR(300) NOT NULL,
  `urgency` VARCHAR(30) NOT NULL DEFAULT 'Normal',
  `status` VARCHAR(30) NOT NULL DEFAULT 'Requested',
  `left_class_at` DATETIME(6) NOT NULL,
  `returned_to_class_at` DATETIME(6) NULL,
  `visit_id` INT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  INDEX `ix_hir_tenant_branch_status` (`TenantId`, `branch_id`, `status`),
  INDEX `ix_hir_student` (`TenantId`, `student_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
