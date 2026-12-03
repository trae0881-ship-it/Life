# LIFE KP — Staging Restore Preparation

**Status: PREPARATION ONLY.** No database connection, backup inspection, restore, SQL, migration, PostgreSQL integration test, deployment, or environment-variable change was performed. Production remains **NOT DEPLOYED**.

## Backup assumptions

The authorized operator reports that a backup of the existing Railway PostgreSQL database has been taken. No backup identifier, source service/environment, timestamp, PostgreSQL/tool version, archive hash, archive listing, privacy approval, or restore evidence was supplied for inspection. Therefore the backup is **reported, not independently verified**, and is not yet a safe migration baseline.

The existing production database was not contacted. Before a production-derived copy is used for testing:

1. Record provenance and integrity metadata in the restricted operations store. Do not record credentials, URLs, row contents, or private birth details.
2. Obtain data-owner/privacy approval for copying production data. Prefer an approved sanitized snapshot or synthetic data; restrict access and retention if any sensitive data remains.
3. Restore the backup to a newly provisioned, isolated staging target, never over the production service.
4. Verify a successful restore, target identity, migration ledger, and sanitized baseline counts. An archive checksum or `pg_restore --list` alone is not a restore test.
5. Preserve an untouched restored baseline and use a separate restored clone for migration rehearsal. Do not overwrite the baseline.

`docs/STAGING_DATABASE_SAFETY.md` records an older archive whose checksum and archive listing were checked in 2026-10. It does not establish that the operator-reported backup is current, approved, or restorable.

## Staging architecture and URL isolation

The task identifies `generous-emotion` / `production` as the existing Railway production project/environment. This is operator-provided information and was not independently verified through Railway. `railway.json` is generic build/health-check configuration and does not select a project, environment, or database. The application reads `DATABASE_URL`; the repository does not enforce that a URL belongs to staging.

The existing staging documentation recommends a separate `LIFE-STAGING` project with a separate `Postgres-STAGING` service and `LIFE-STAGING` app service. Use a distinct environment/service boundary with private networking and no copied production variables or references. The Railway variable reference must be inspected in the control plane and confirmed to reference the staging database; the marker-only script cannot prove that mapping.

**Placeholder-only configuration template — documentation only; not an active `.env` file and not applied to any environment:**

Local operator process for a future, staging-only private tunnel:

```text
LIFE_STAGING_PROJECT=LIFE-STAGING
LIFE_STAGING_ENVIRONMENT=staging
LIFE_STAGING_POSTGRES_SERVICE=Postgres-STAGING
LIFE_STAGING_CONFIRMATION=STAGING-ONLY
LIFE_STAGING_EXPECTED_DATABASE=<verified-staging-database-name>
LIFE_STAGING_EXPECTED_USER=<verified-staging-database-user>
LIFE_STAGING_EXPECTED_SCHEMA=public
LIFE_STAGING_DATABASE_URL=<staging-only-tunnel-endpoint-from-approved-secret-store>
```

Staging app service variables in Railway:

```text
DATABASE_URL=${{Postgres-STAGING.DATABASE_URL}}
LIFE_PUBLIC_APP_URL=<staging-app-https-origin>
API_KEY_PEPPER=<unique-staging-only-secret>
API_PAYMENT_MODE=disabled
LIFE_DATABASE_TRANSFER_IMPORT_ENABLED=false
```

Use the Railway variable-reference picker for `DATABASE_URL`; never paste or copy a resolved URL. Do not set production values for `DATABASE_URL`, `DIRECT_URL`, `POSTGRES_URL`, payment integrations, API peppers, or auth-related secrets in staging. Generate independent staging-only secrets in the approved secret manager. Keep the staging app private during verification if public access is unnecessary.

`.gitignore` excludes `.env.*` except the two checked-in example files. The template is embedded here to avoid creating or editing a local environment file. Nothing in the template was exported to the current process or written to Railway.

### Can production and staging URLs be confused?

They are **not technically distinguished by the application**: the app consumes the configured `DATABASE_URL` for its process. Separation must be provided by distinct Railway projects/services and verified variable references. The staging preflight script checks non-secret labels and URL-variable presence only; it deliberately does not inspect URL values and cannot prove that a URL points to the marked service. A human control-plane check is mandatory before any future connection.

The existing [`scripts/preflight-railway-staging.ps1`](../../scripts/preflight-railway-staging.ps1) fails closed when staging markers are missing, generic URL variables are present, or a required staging-scoped URL is absent. Its prior run returned **BLOCKED** without a connection or environment change.

## Non-destructive database identity verification

This procedure is for a future separately authorized operation; it was not run:

1. In Railway, verify the project, environment, app service, PostgreSQL service, and `DATABASE_URL` reference target by name/ID. Do not display or copy the resolved value. Confirm they are all in the isolated staging boundary and that none references `generous-emotion` / `production`.
2. Verify backup/restore approval and the restored target's identity before connecting.
3. Use a private Railway SSH tunnel to the explicitly selected staging service; keep tunnel output private. Do not enable a public TCP proxy just for verification.
4. On that tunnel only, run a read-only identity query such as:

   ```sql
   SELECT current_database(), current_user, current_schema(),
          inet_server_addr(), inet_server_port();
   ```

   Compare the result to the independently recorded staging database/user/schema and Railway service identity. Stop on any mismatch. Do not run any writes.
5. Run a read-only migration status check only after the staging identity is confirmed. `npx prisma migrate status` requires a database connection but does not apply migrations.

`scripts/verify-staging-database.mjs` also connects and runs read-only SQL, so it must not be used in this preparation. Its migration target is hard-coded to `20261129100000_api_ecosystem_phase_6_8`; it does not verify the current KP migrations as the target and is incomplete for this rehearsal.

## Migration inventory and history assumptions

The repository contains **23** local timestamped migration directories, in this order:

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

`prisma/migrations/migration_lock.toml` specifies PostgreSQL. `src/server/database-initialization.ts` lists these required migration names and reads `_prisma_migrations` completion/rollback state. It does not itself compare checksums or reliably distinguish duplicate ledger rows. The migration inventory test uses a mock repository plus a local directory-name comparison; it does not verify Railway.

The existing sequence is not purely schema-additive. Source inspection found:

- Backfills/updates to existing records in `20261128150000_api_product_management`, `20261127140000_kundali_report_management`, and `20261128120000_personal_dashboard_activity`.
- An insert/backfill of developer-profile records from existing `User` rows in `20261129100000_api_ecosystem_phase_6_8`.
- Nullability relaxations and foreign-key actions in other migrations.
- No migration-issued `DROP TABLE`, `DROP COLUMN`, `DROP TYPE`, `DROP INDEX`, or `DELETE FROM` was found in the inspected SQL. This does not establish runtime duration or safety on a populated database.

If a restored ledger is missing, inconsistent, duplicated, failed, rolled back, or has checksum mismatches, **stop**. Do not treat all migrations as pending, run them against a populated schema, or use `migrate resolve`/manual SQL to create a presumed baseline. The restored database's actual `_prisma_migrations` history was not queried. A prior repository note about a missing ledger referred to a Supabase catalog audit and is not proof of the current Railway database's state.

## Migration execution plan — future approval required

No migration command was run or authorized in this task. After backup/restore, identity verification, and separate approval:

1. Preserve the restored baseline and create a second isolated clone for migration rehearsal.
2. Use a reviewed read-only ledger/checksum verifier that covers the complete current sequence through `20261203112800_kp_historical_event_review`. Update or replace the existing stale verifier in a separate approved task before relying on it.
3. Run `npx prisma migrate status` against only the verified clone. Proceed only if all predecessor migrations are complete with consistent history/checksums and the only expected pending migrations are the two KP migrations, in order. If not, stop.
4. In a separate staging-only process, set Prisma's `DATABASE_URL` from the already verified staging tunnel variable without displaying its value, then run `npx prisma migrate deploy`. This is a future instruction only; do not run it during restore preparation. Never use `prisma migrate reset` or `prisma db push`.
5. Record status before/after, exact migrations applied, SQL errors/warnings, duration, observed locks, unchanged baseline table counts/relationships, and PostgreSQL metadata for created checks, foreign keys, indexes, and triggers.
6. Keep the original production database, untouched staging baseline, and migration rehearsal clone distinct. Do not roll back by dropping migration-created objects or use production as a recovery target.

The early migrations contain data updates/inserts. Therefore, a missing or inconsistent migration ledger is a blocker even if the current schema appears compatible.

## Integration-test plan — future approval required

`scripts/test-postgres.mjs` is not a Railway staging runner. Its guard accepts loopback only, requires a fresh `_test`/`-test` database, explicitly rejects staging/production names, and then runs `prisma migrate deploy` before tests. Do not weaken it or point it at Railway.

For the restored staging clone, prepare a separately reviewed staging integration harness before use. It must:

- Reconfirm staging identity independently and fail closed on production/mismatched markers.
- Use only clearly identified synthetic test records; never count them as evidence.
- Verify reference/event submissions, separate authorized review, same-person and unauthorized rejection, duplicate/replay/concurrent rejection, immutable evidence/audit metadata, checksum handling, dataset separation, approved-only backtest input, and exclusion of development events from validation.
- Avoid automatic deletes/truncation of KP audit records. Use a pre-approved disposable clone and documented restore/recreation cleanup procedure.
- Keep all logs free of credentials, connection strings, private birth data, and row payloads.

No PostgreSQL integration test or migration was run in this task.

## Blockers and status

| Item | Status |
|---|---|
| Operator-reported backup independently identified and integrity-checked | **BLOCKED** — no backup metadata/artifact was supplied. |
| Successful restore to an isolated non-production target | **BLOCKED** — no staging target or restore evidence supplied. |
| Separate staging project/service confirmed in Railway | **BLOCKED** — local config is generic; no Railway control-plane access used. |
| Production/staging variable reference confirmed | **BLOCKED** — no connection URLs were read and no Railway reference was inspected. |
| Live migration ledger/checksums reconciled | **BLOCKED** — no database connection permitted. |
| Complete current read-only migration verifier available | **BLOCKED** — existing verifier targets an earlier migration. |
| Staging integration harness available | **BLOCKED** — current PostgreSQL runner intentionally refuses remote staging targets. |
| Migration, restore, integration, or deployment | **NOT RUN / NOT DEPLOYED** |

## Worktree preservation and actual checks

No existing migration, environment variable, code, dataset, report, or worktree change was modified. Only this preparation report was added.

Read-only inspection covered `railway.json`, `prisma.config.ts`, `src/server/db.ts`, all 23 migration directories and their SQL operation patterns, `REQUIRED_MIGRATIONS`, the database initialization logic, the existing target guard and PostgreSQL test runner, staging safety/setup documentation, the prior Phase 10 preflight report, and the Phase 6 report diff.

The marker-only preflight was **not rerun** in this task; its prior blocked result is documented above. No PostgreSQL test, migration status query, backup inspection, restore, Railway CLI/API call, or database operation was performed.
