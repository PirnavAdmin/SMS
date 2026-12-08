-- ============================================================================
-- Rollback for Phase 1 Security Migration (001_health_security_phase1.sql)
-- ============================================================================

ALTER TABLE `medical_documents`
    DROP INDEX `idx_md_stored_file_name`,
    DROP COLUMN `stored_file_name`;

ALTER TABLE `audit_logs`
    DROP INDEX `IX_audit_logs_action_timestamp`,
    DROP INDEX `IX_audit_logs_userid_timestamp`;
