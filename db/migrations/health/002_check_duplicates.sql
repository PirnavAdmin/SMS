-- ============================================================================
-- Phase 2 Pre-Migration Duplicate Check Query (Read-Only)
-- Run and review output BEFORE applying 002_health_reliability_phase2.sql
-- ============================================================================

-- 1. Duplicate visit_code per tenant
SELECT TenantId, visit_code, COUNT(*) AS dup_count
FROM infirmary_visits
GROUP BY TenantId, visit_code
HAVING COUNT(*) > 1;

-- 2. Duplicate prescription_code per tenant
SELECT TenantId, prescription_code, COUNT(*) AS dup_count
FROM medical_prescriptions
GROUP BY TenantId, prescription_code
HAVING COUNT(*) > 1;

-- 3. Duplicate StudentHealthProfile per student per tenant
SELECT TenantId, student_id, COUNT(*) AS dup_count
FROM student_health_profiles
GROUP BY TenantId, student_id
HAVING COUNT(*) > 1;

-- 4. Duplicate StaffHealthProfile per staff member per tenant
SELECT TenantId, staff_id, COUNT(*) AS dup_count
FROM staff_health_profiles
GROUP BY TenantId, staff_id
HAVING COUNT(*) > 1;
