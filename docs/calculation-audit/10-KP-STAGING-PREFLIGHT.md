# LIFE KP — Safe Railway Database Preflight

**Result: BLOCKED.** This is an inspection-only preflight. No Railway API/CLI call, database connection, SQL, migration, backup, restore, integration test, deployment, or environment-variable change was performed. The user-provided production project/environment were not independently inspected.

## Findings

### Railway and application configuration

- The task identifies the existing Railway project as `generous-emotion`, environment `production`, with a PostgreSQL database containing existing data. This information is treated as operator-provided context, not independently verified.
- `railway.json` only specifies the Dockerfile builder, Dockerfile path, `/api/health` check, and restart policy. It does not name a Railway project, environment, service, or database.
- `prisma.config.ts` and `src/server/db.ts` use `DATABASE_URL`. The application has no repository-level staging/production target selector or guard that can establish which Railway service a URL references.
- Local environment inspection found no database URL variables or staging marker variables in the current process and no local `.env`, `.env.local`, `.env.staging`, or `.env.production`. Only `.env.example`, `.env.test.example`, and `railway.json` were found by filename; example-file contents were not read.
- `docs/PHASE_5_2_2_STAGING_SETUP.md` recommends a separate `LIFE-STAGING` Railway project with a separate `Postgres-STAGING` service, private networking, and no copied production variables. That is a documented plan, not evidence that these resources exist.
- Railway can be configured per project/environment, while the application consumes the endpoint configured for its process. Therefore a distinct staging deployment is technically possible, but no isolated staging target is configured or verified here. A staging label alone cannot prove that a database variable references the staging service.

### Existing PostgreSQL data and backup safety

The existing production database was not contacted or modified. No backup or restore was performed.

`docs/STAGING_DATABASE_SAFETY.md` records an older private archive whose checksum and archive listing were checked in 2026-10. It explicitly does not establish that the archive is current, approved for this use, or successfully restorable. It is not sufficient backup/restore evidence for these migrations.

Safest future path:

1. Have the authorized Railway/database owner verify the production and proposed staging project/service identities in Railway without exposing variable values.
2. Provision an isolated **non-production** staging target, preferably the separately named `LIFE-STAGING` project and `Postgres-STAGING` service described in the existing setup documentation. Do not duplicate/sync production services or variables, and do not create or alter a production database.
3. If production-derived data is necessary for compatibility testing, require explicit data-owner/privacy approval for a provider-managed backup or approved logical backup. Restore it to a **different, isolated staging target**, never over production. Sanitize personal data before access by the staging application or reviewers. Keep an untouched baseline copy.
4. Verify backup provenance, integrity, actual restore success, database identity, and sanitized row counts before any migration rehearsal. A backup archive checksum/list is not a restore test.
5. Keep the migration rehearsal and recovery copy separate. The KP audit tables have immutable/append-only and truncate guards, so synthetic review rows cannot be removed with ordinary `DELETE` or `TRUNCATE`; pre-approve a disposable-target restore/recreation procedure instead.

No action in this task authorizes a Railway resource change, backup, or restore.

## Migration inventory and history assumptions

There are **23** local timestamped migration directories. `src/server/database-initialization.ts` lists the same required sequence. The local migration lock specifies PostgreSQL. This is repository inventory only and says nothing about a live database ledger.

1. `20261016000000_init`
2. `20261016000001_verification_checklist`
3. `20261017063800_phase4_sessions_approvals`
4. `20261019120000_legal_acceptance_question_history`
5. `20261019153000_optional_birth_details`
6. `20261019170000_super_admin_access_audit`
7. `20261026120000_super_admin_role_audit`
8. `20261026130000_user_full_name`
9. `20261026140000_password_reset_tokens`
10. `20261026150000_blog_cms`
11. `20261027111700_admin_script_manager`
12. `20261027120000_api_platform`
13. `20261123140000_kundali_documents`
14. `20261124140000_palmistry_records`
15. `20261124150000_palmistry_hands_readings`
16. `20261124160000_saved_astrology_readings`
17. `20261126160000_seo_management`
18. `20261127140000_kundali_report_management`
19. `20261128120000_personal_dashboard_activity`
20. `20261128150000_api_product_management`
21. `20261129100000_api_ecosystem_phase_6_8`
22. `20261203110000_kp_reference_review_workflow`
23. `20261203112800_kp_historical_event_review`

The two KP migrations are last and ordered Phase 7 reference review, then Phase 9 historical-event review. Neither was executed here.

Migration-history findings:

- The application migration inventory checks `_prisma_migrations` for required names, completion, and rollback status. It is application logic, not evidence of the current production/staging ledger.
- `tests/super-admin-database.test.mjs` uses a mocked migration repository for its state tests; it does not inspect Railway.
- `scripts/verify-staging-database.mjs` opens a PostgreSQL connection and runs read-only SQL, so it was not run. Its migration target is hard-coded to `20261129100000_api_ecosystem_phase_6_8`; it does not verify the two later KP migrations as the target and is not a complete Phase 10 migration preflight.
- `npx prisma migrate status` can inspect a live migration ledger without applying migrations, but it still requires a database connection. It was not run because no confirmed staging target is configured and this task forbids database connections.
- Local migration directories, checksums in source, and schema validation cannot establish which migrations have actually run on Railway.

## Marker-only PowerShell preflight

The requested script is [scripts/preflight-railway-staging.ps1](../../scripts/preflight-railway-staging.ps1). It does not connect, invoke Railway, execute SQL, inspect a URL value, or change environment variables. It checks endpoint-variable presence only and requires explicit non-secret markers for:

- Project: `LIFE-STAGING`
- Environment: `staging`
- PostgreSQL service: `Postgres-STAGING`
- Database schema: `public`
- Confirmation: `STAGING-ONLY`
- Expected database and database user: present, but not printed

It blocks missing/mismatched markers, production-like identity markers, a missing staging-scoped URL variable, or presence of generic connection URL variables. The marker check is deliberately **not** proof that a URL points to the marked service. Before any later connection, an authorized operator must verify the Railway project/environment, PostgreSQL service, and variable reference in Railway's control plane without revealing resolved values.

Executed safely in the current shell:

```powershell
.\scripts\preflight-railway-staging.ps1
```

Result: **BLOCKED**, exit code 2, because the staging URL and required markers are absent. Output showed variable presence only. No connection or SQL was attempted, and the script did not change environment variables.

## Exact next safe commands and operator actions

### Safe local-only checks

These inspect repository state and do not connect:

```powershell
Get-ChildItem prisma\migrations -Directory | Sort-Object Name | Select-Object -ExpandProperty Name
.\scripts\preflight-railway-staging.ps1
```

The marker-only preflight will remain blocked until an authorized staging process provides its explicit non-secret markers and staging-scoped endpoint. Do not set or replace environment variables in the current production-oriented environment to make it pass.

### Required before any future database status check

1. An authorized operator must verify an isolated staging project, environment, PostgreSQL service, and connection-variable reference. The existing project `generous-emotion` / `production` is not an allowed migration or integration target.
2. Establish and verify the backup/restore baseline described above.
3. Provide a secure, staging-only connection in a separate approved operator session and positively verify its host/service/database identity.
4. Only after those gates and separate authorization, use a read-only status command such as `npx prisma migrate status`. Do not run it in this task. Stop on unknown history, failed/rolled-back entries, checksum mismatches, drift, or unexpected pending migrations. Reconcile against a restored isolated copy; do not repair production history.
5. Update or replace the existing preflight verifier so it checks the full current migration sequence through `20261203112800_kp_historical_event_review` before any migration rehearsal. Its present hard-coded target is stale for Phase 10.

No migration application command is authorized by this report. Do not run `prisma migrate deploy`, `npm run db:deploy`, `prisma db push`, `prisma migrate reset`, or destructive SQL as part of this preflight.

## Git worktree hygiene

The Phase 6 report still has only the previously identified newline-at-EOF diff. It was inspected and left untouched. Existing Phase 7/9 worktree changes were not staged, reverted, or otherwise changed. This task adds only the preflight report and the marker-only script.

## Files and checks inspected

- `railway.json`
- `prisma.config.ts`
- `src/server/db.ts`
- `prisma/migrations/migration_lock.toml`
- All 23 local migration directories
- `src/server/database-initialization.ts`
- `tests/super-admin-database.test.mjs`
- `scripts/test-database-target.mjs`
- `scripts/test-postgres.mjs`
- `scripts/verify-staging-database.mjs`
- `docs/DEPLOYMENT_RAILWAY.md`
- `docs/PHASE_5_2_2_STAGING_SETUP.md`
- `docs/STAGING_ENVIRONMENT_CHECKLIST.md`
- `docs/STAGING_DATABASE_SAFETY.md`
- `docs/calculation-audit/10-KP-PHASE8-MIGRATION-PRIVACY-READINESS.md`
- `docs/calculation-audit/12-KP-PHASE10-STAGING-MIGRATION-VERIFICATION.md`
- `docs/calculation-audit/08-KP-PHASE6-READONLY-AUDIT.md` (diff only)

No migration status query, SQL, Railway CLI/API call, backup, restore, integration test, deployment, or production/staging connection was performed.

**Staging isolation: NOT VERIFIED. Migration history: NOT VERIFIED. Phase 10 migration/integration: BLOCKED. Production: NOT DEPLOYED.**
