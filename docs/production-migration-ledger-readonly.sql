-- Run only if the catalog inventory confirms public."_prisma_migrations" exists.
-- Migration names below are copied from the repository's REQUIRED_MIGRATIONS.
-- No migration logs are selected; they are not needed for this status comparison.

WITH expected(migration_name) AS (
  VALUES
    ('20261016000000_init'),
    ('20261016000001_verification_checklist'),
    ('20261017063800_phase4_sessions_approvals'),
    ('20261019120000_legal_acceptance_question_history'),
    ('20261019153000_optional_birth_details'),
    ('20261019170000_super_admin_access_audit'),
    ('20261026120000_super_admin_role_audit'),
    ('20261026130000_user_full_name'),
    ('20261026140000_password_reset_tokens'),
    ('20261026150000_blog_cms'),
    ('20261027111700_admin_script_manager'),
    ('20261027120000_api_platform'),
    ('20261123140000_kundali_documents'),
    ('20261124140000_palmistry_records'),
    ('20261124150000_palmistry_hands_readings'),
    ('20261124160000_saved_astrology_readings'),
    ('20261126160000_seo_management'),
    ('20261127140000_kundali_report_management'),
    ('20261128120000_personal_dashboard_activity'),
    ('20261128150000_api_product_management'),
    ('20261129100000_api_ecosystem_phase_6_8'),
    ('20261203110000_kp_reference_review_workflow'),
    ('20261203112800_kp_historical_event_review'),
    ('20261204130000_kp_historical_kundali_foundation'),
    ('20261205115900_kp_hmac_backfill_audit_action'),
    ('20261205120000_kp_historical_privacy_integrity'),
    ('20261205130000_youtube_learning')
),
ledger_rows AS (
  SELECT
    migration.migration_name,
    migration.checksum,
    migration.started_at,
    migration.finished_at,
    migration.rolled_back_at,
    migration.applied_steps_count,
    count(*) OVER (PARTITION BY migration.migration_name) AS records_with_name
  FROM public."_prisma_migrations" AS migration
)
SELECT
  expected.migration_name,
  coalesce(ledger_rows.records_with_name, 0) AS records_with_name,
  ledger_rows.checksum,
  ledger_rows.started_at,
  ledger_rows.finished_at,
  ledger_rows.rolled_back_at,
  ledger_rows.applied_steps_count,
  CASE
    WHEN ledger_rows.migration_name IS NULL THEN 'NOT_RECORDED'
    WHEN ledger_rows.rolled_back_at IS NOT NULL THEN 'ROLLED_BACK'
    WHEN ledger_rows.finished_at IS NULL THEN 'UNFINISHED_OR_FAILED'
    ELSE 'APPLIED'
  END AS ledger_status
FROM expected
LEFT JOIN ledger_rows USING (migration_name)
ORDER BY expected.migration_name, ledger_rows.started_at;

SELECT
  migration.migration_name,
  count(*) AS duplicate_record_count
FROM public."_prisma_migrations" AS migration
GROUP BY migration.migration_name
HAVING count(*) > 1
ORDER BY migration.migration_name;

WITH expected(migration_name) AS (
  VALUES
    ('20261016000000_init'),
    ('20261016000001_verification_checklist'),
    ('20261017063800_phase4_sessions_approvals'),
    ('20261019120000_legal_acceptance_question_history'),
    ('20261019153000_optional_birth_details'),
    ('20261019170000_super_admin_access_audit'),
    ('20261026120000_super_admin_role_audit'),
    ('20261026130000_user_full_name'),
    ('20261026140000_password_reset_tokens'),
    ('20261026150000_blog_cms'),
    ('20261027111700_admin_script_manager'),
    ('20261027120000_api_platform'),
    ('20261123140000_kundali_documents'),
    ('20261124140000_palmistry_records'),
    ('20261124150000_palmistry_hands_readings'),
    ('20261124160000_saved_astrology_readings'),
    ('20261126160000_seo_management'),
    ('20261127140000_kundali_report_management'),
    ('20261128120000_personal_dashboard_activity'),
    ('20261128150000_api_product_management'),
    ('20261129100000_api_ecosystem_phase_6_8'),
    ('20261203110000_kp_reference_review_workflow'),
    ('20261203112800_kp_historical_event_review'),
    ('20261204130000_kp_historical_kundali_foundation'),
    ('20261205115900_kp_hmac_backfill_audit_action'),
    ('20261205120000_kp_historical_privacy_integrity'),
    ('20261205130000_youtube_learning')
)
SELECT
  migration.migration_name,
  migration.started_at,
  migration.finished_at,
  migration.rolled_back_at,
  migration.applied_steps_count
FROM public."_prisma_migrations" AS migration
LEFT JOIN expected USING (migration_name)
WHERE expected.migration_name IS NULL
ORDER BY migration.migration_name, migration.started_at;
