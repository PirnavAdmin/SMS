# Phase 5 Optional Feature Proposals (`PROPOSALS.md`)

> [!NOTE]
> These features are **proposals only** and have **NOT** been implemented in the current release (`health/phase-0-hotfix` through `health/phase-4-safety`). They are scoped for future product planning and clinical review.

## 1. Infirmary Medicine Inventory, Batch/Lot & Expiry Tracking
- **Goal**: Prevent administration of expired or recalled stock in school infirmaries.
- **Proposed Scope**:
  - `health_medicine_inventory` and `health_medicine_batches` tables (batch number, expiry date, quantity on hand, reorder threshold, branch-scoped).
  - Automatic stock decrement when `InfirmaryMedicationRecord` is saved, with hard block on expired batches.
  - Scheduled expiry & low-stock alerts for Nurse and Admin roles.

## 2. Outbreak & Contagious Illness Cluster Alerts
- **Goal**: Early detection of fever, conjunctivitis, influenza, or GI clusters within a class, section, or branch.
- **Proposed Scope**:
  - Rolling 7-day SQL aggregation grouped by `branch_id`, `class_id`, and `complaint_category`.
  - Configurable threshold (e.g., `>= 3` similar cases in one class within 72 hours) raising an internal alert to Principal / School Doctor.
  - Zero student-identifying data shared outside authorized health/admin roles.

## 3. Emergency Quick-Action Screen
- **Goal**: Sub-10-second access to life-saving emergency protocols (anaphylaxis/EpiPen, asthma inhaler, seizure, severe trauma).
- **Proposed Scope**:
  - High-contrast tablet/kiosk emergency view surfacing `KnownAllergies`, `EmergencyContactPhone`, `BloodGroup`, and one-tap ambulance/parent call logging.
  - Automatic `INFIRMARY_EMERGENCY_ACCESS` high-priority audit event.

## 4. Printable PDF Health & Discharge Summaries
- **Goal**: Standardized offline/print handoff for parents, hospitals, and annual school medical dossiers.
- **Proposed Scope**:
  - Server-side or sanitized client-side PDF export for individual Infirmary Visit Discharge Notes, Hospital Referral Letters, and Annual Student Health Checkup Reports.
  - Watermarked with school branch header, attending medical staff name/reg. no., and confidentiality notice.
