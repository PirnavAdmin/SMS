-- Rollback for Phase 4 Clinical Safety Migration
-- Review carefully BEFORE applying.

DROP TABLE IF EXISTS `health_infirmary_requests`;

ALTER TABLE `infirmary_parent_notifications`
  DROP COLUMN `delivered_at`,
  DROP COLUMN `last_error`,
  DROP COLUMN `retry_count`,
  DROP COLUMN `delivery_channel`;

ALTER TABLE `health_module_settings`
  DROP COLUMN `thresholds_reviewed_at`,
  DROP COLUMN `thresholds_reviewed_by_doctor`,
  DROP COLUMN `vital_thresholds_json`,
  DROP COLUMN `use_official_growth_tables`,
  DROP COLUMN `abnormal_vitals_check_enabled`,
  DROP COLUMN `allergy_check_enabled`;

ALTER TABLE `medical_prescriptions`
  DROP COLUMN `allergy_override_by`,
  DROP COLUMN `allergy_override_reason`,
  DROP COLUMN `allergy_warning_shown`;

ALTER TABLE `infirmary_medication_records`
  DROP COLUMN `allergy_override_by`,
  DROP COLUMN `allergy_override_reason`,
  DROP COLUMN `allergy_warning_shown`;
