# LIFE KP Phase 10 — Staging Migration & Integration Verification

**Result: BLOCKED — no explicitly designated isolated staging database is configured in this environment.**  
**Database operations:** None. No connection was attempted; no migration, backup, restore, integration test, or cleanup was run.  
**Production deployment:** **NOT DEPLOYED**.

## Decision and environment preflight

Stopped before database operations as required. The current PowerShell process had no `DATABASE_URL`, `DIRECT_URL`, `POSTGRES_URL`, `STAGING_DATABASE_URL`, `RAILWAY_DATABASE_URL`, or `LIFE_TEST_DATABASE_URL`. No `.env`, `.env.local`, `.env.staging`, or `.env.production` file was present. Only `.env.example`, `.env.test.example`, and `railway.json` were found by name; their contents were not used to identify a database target.

`prisma.config.ts` reads `DATABASE_URL`; `src/server/db.ts` also requires it for database operations. There is no non-secret environment marker identifying a staging project/service, and no configured endpoint from which to verify host or database identity. Consequently, production cannot be ruled out for any externally supplied endpoint, and none was selected or contacted. **No database credentials or connection strings were printed or used.**

| Environment check | Status | Finding |
|---|---|---|
| Configured database target identified | **BLOCKED** | No database URL variable is present in the current process or local environment files. |
| Target explicitly designated staging | **BLOCKED** | No staging environment marker, service identity, or approved endpoint was available. |
| Host/service/database identity verified | **BLOCKED** | This requires a specifically approved target; none was available. |
| Production ruled out before connection | **BLOCKED** | No connection was attempted. Without a target identity, a future target cannot be cleared as non-production. |
| Production credentials used | **PASS** | No credentials were available in this process, and no database connection was made. This does not describe credentials in external provider environments. |
| Secrets printed | **PASS** | Only variable names and presence/absence were checked; values were withheld. |

### PostgreSQL test harness boundary

The repository's `scripts/test-postgres.mjs` is not a Railway staging verifier. It reads `LIFE_TEST_DATABASE_URL`, restricts the host to loopback, requires a database name ending in `_test` or `-test`, rejects names containing `stage`/`staging`/`prod`/`production`, verifies the database is empty, and then runs `prisma migrate deploy`. It was not run. Do not point it at staging or a database containing existing data.

## Backup, restore, and recovery

| Check | Status | Finding |
|---|---|---|
| Verified pre-migration backup | **BLOCKED** | No staging target or backup evidence was provided or accessed. |
| Restore test on a separate database | **BLOCKED** | No backup or isolated restore target was available. |
| Existing staging data/records inventoried | **BLOCKED** | No database was queried. |
| Recovery procedure validated | **BLOCKED** | No backup restore was performed. No rollback or database cleanup was attempted. |

For an existing staging dataset, obtain an approved backup and restore it to a **different**, isolated database before testing. Do not overwrite the source staging database. An empty disposable database can test fresh application but cannot demonstrate compatibility with existing records; that requires a separately restored, approved sanitized snapshot.

## Migration verification

The local migration directory order and provider were inspected. Both migrations are present in order, and `migration_lock.toml` identifies PostgreSQL:

1. `20261203110000_kp_reference_review_workflow`
2. `20261203112800_kp_historical_event_review`

| Check | Status | Finding |
|---|---|---|
| Local migration order | **PASS** | Phase 7 reference workflow precedes Phase 9 historical-event review. |
| PostgreSQL provider in local migration lock | **PASS** | Static local file inspection only. |
| Prisma migration status before | **BLOCKED** | Not queried; no database connection was made. |
| Exact migrations applied | **BLOCKED** | Neither migration was applied in this task. |
| Prisma migration status after | **BLOCKED** | No migrations were applied and no database was queried. |
| SQL errors/warnings and migration duration | **BLOCKED** | SQL was not executed. |
| Triggers, checks, foreign keys, and indexes verified in PostgreSQL | **BLOCKED** | Their presence was not checked in a database catalog. |
| Existing-record compatibility | **BLOCKED** | No existing records were tested against the migrations. |
| Locking/downtime behavior | **BLOCKED** | No staging migration or timing measurement was performed. |

Static inspection, Prisma schema validation from prior work, and migration-directory presence do **not** establish that either migration was applied successfully or is operationally safe on a database.

## Database integration tests

All requested database-level checks are **BLOCKED / NOT RUN**: reference and event submissions, independent approvals, self-review and unauthorized-review rejection, duplicate/replay/concurrent decisions, database-enforced evidence/audit immutability, checksum persistence, dataset isolation, approved-only event inclusion, and exclusion of development events from validation backtesting.

No synthetic database records were created. The existing unit-test results (Phase 9: focused 32/32 and full 620/620) are prior application-level results, not Phase 10 database integration evidence.

Before any database integration run, document and approve the synthetic record identifiers and cleanup method. The evidence tables have immutability and truncate guards, so ordinary row deletion or `TRUNCATE` is not an acceptable cleanup plan. Prefer a dedicated disposable database and an explicitly approved provider-level lifecycle or restore procedure; never remove records from a database containing genuine evidence.

## Git worktree hygiene

Inspected the Phase 6 report diff as requested. It is a newline-at-EOF-only change in `docs/calculation-audit/08-KP-PHASE6-READONLY-AUDIT.md`. It was **not staged, reverted, or otherwise modified**. Existing Phase 9 worktree changes were also left untouched; no code or calculation files were changed for this Phase 10 preflight.

## Safe setup instructions for the next attempt

1. Have the authorized infrastructure owner identify a dedicated, explicitly named non-production staging project, service, environment, host, and database. Record these non-secret identifiers and obtain written approval for the test window. Do not infer staging from a generic URL or a local variable name.
2. Provide the database endpoint only through the approved secret manager or an ephemeral protected process environment. Do not put credentials in the repository, report, shell transcript, or chat. The application uses `DATABASE_URL`; the operator must separately verify that its host/service/database match the approved staging identifiers before connecting. A staging label alone is insufficient.
3. If staging already contains data, verify and record a pre-migration backup, then restore it to a separate isolated target for compatibility testing. Do not overwrite the source staging database. Use an approved sanitized snapshot if policy requires it.
4. On the confirmed isolated target, perform a read-only identity check first (database name and server/service identity) and stop if any identifier differs from the approval record or could refer to production. Record the migration status before applying anything.
5. Apply only the two listed migrations, in order, with the approved staging procedure; never use `prisma migrate reset`. Record the migration output, duration, and any lock/warning. Confirm migration status afterward and inspect the created tables, checks, foreign keys, indexes, and triggers from PostgreSQL metadata.
6. Exercise the review workflow with clearly marked synthetic records only on the approved isolated target. Verify all specified identity, concurrency, integrity, and dataset assertions. Keep validation-rule evaluation separate from development data.
7. Verify recovery by restoring the pre-migration backup to a separate database. Do not roll back or drop migration-created objects on a database containing genuine review evidence.

Until these prerequisites are supplied and independently confirmed, do not connect or run migration/integration commands.

## Files and commands inspected

Files inspected:

- `prisma.config.ts`
- `src/server/db.ts`
- `scripts/test-postgres.mjs`
- `scripts/test-database-target.mjs`
- `prisma/migrations/migration_lock.toml`
- The two migration directories listed above
- `docs/calculation-audit/08-KP-PHASE6-READONLY-AUDIT.md` (diff only)

Commands/checks executed:

- Checked presence/absence of database-related environment variable **names only**, withholding all values.
- Checked presence/absence of local `.env*` file names only; no environment-file contents were read.
- Inspected local migration directory names and `migration_lock.toml`.
- `git --no-pager diff -- docs/calculation-audit/08-KP-PHASE6-READONLY-AUDIT.md`
- Inspected database configuration and PostgreSQL test-target guard code.

Not executed: `prisma migrate status`, `prisma migrate deploy`, `npm run test:postgres`, any SQL, backup/restore, or any database connection.

**Staging migration: BLOCKED. Database integration: BLOCKED. Production deployment: NOT DEPLOYED.**
