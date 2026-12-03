# LIFE KP Phase 8 — Migration and Privacy Readiness Audit

**Audit date:** 2026-12-03
**Mode:** Read-only pre-deployment audit
**Migration applied:** No
**Deployment performed:** No
**Production database accessed:** No

## Summary

The Phase 7 migration is additive in its SQL: it creates two enum types, two new tables, their indexes/constraints/foreign keys, and four trigger functions/triggers. It contains no `DROP`, `TRUNCATE`, `DELETE`, `UPDATE`, or `ALTER` of existing application data or existing tables. Existing rows are not rewritten.

The migration must run before deploying the Phase 7 application code unless the new route queries are gated. The KP audit GET path unconditionally queries the new submission and audit tables; without them, that dashboard request fails. The local migration directory and application-required list agree, and the migration is present in the local `origin/main` tracking snapshot. The actual database migration ledger was not queried, so production/staging migration state remains unknown.

**Deployment readiness: BLOCKED.** A staging migration, backup/restore test, post-migration status check, and explicit privacy remediation decision are still required. Historical-event reviewer separation also remains unimplemented.

## A. Migration safety

### Schema objects added

`prisma/migrations/20261203110000_kp_reference_review_workflow/migration.sql` adds:

- **Enum types (2):**
  - `KpReferenceSubmissionStatus`: `PENDING`, `APPROVED`, `REJECTED`.
  - `KpReferenceReviewAction`: `SUBMITTED`, `APPROVED`, `REJECTED`.
- **Tables (2):**
  - `KpReferenceSubmission` — 14 columns: `id`, `profileId`, `payload`, `payloadSha256`, `sourceMetadata`, `sourceEvidenceChecksum`, `status`, `submittedByUserId`, `submittedAt`, `reviewRequestedAt`, `reviewedByUserId`, `reviewedAt`, `reviewNotes`, `approvedFixture`.
  - `KpReferenceReviewAudit` — 6 columns: `id`, `submissionId`, `actorUserId`, `action`, `details`, `createdAt`.
- **Indexes (6):**
  - Unique `(profileId, payloadSha256)`.
  - `(status, reviewRequestedAt)`, `(submittedByUserId, submittedAt)`, `(reviewedByUserId, reviewedAt)`.
  - `(submissionId, createdAt)`, `(actorUserId, createdAt)`.
- **Constraints:**
  - Two primary keys.
  - Three checks on `KpReferenceSubmission`: checksum shape, distinct submitter/reviewer, and status/review-field consistency.
  - Four foreign keys: submission submitter/reviewer to `User`; audit submission to `KpReferenceSubmission`; audit actor to `User`. They use `ON DELETE RESTRICT ON UPDATE CASCADE`.
- **Triggers and functions (2 pairs):**
  - Submission trigger rejects row deletion and changes to captured evidence fields, and permits only a single pending-to-terminal status transition.
  - Audit trigger rejects row-level update and delete.
- **Prisma-only relation additions:** three back-relations on `User` for submitted records, reviewed records, and audit actions.

No existing columns, enum values, tables, indexes, or constraints are altered by this migration.

### Check-by-check findings

| Check | Status | Finding |
|---|---|---|
| Existing-row compatibility | **PASS** | No existing records are copied, updated, or rewritten. New foreign keys only constrain rows inserted into the new tables. |
| Destructive or overwrite operation in SQL | **PASS** | The migration contains no `DROP`, `TRUNCATE`, `DELETE`, `UPDATE`, or alteration of existing tables/data. |
| Additive schema shape | **PASS** | All declared table and type operations create new objects; the three `User` changes are Prisma relation fields, not new `User` columns. |
| Reversible without evidence loss | **FAIL** | There is no down migration. A hand-written rollback could drop the new objects before use, but after submissions/audit rows exist it would destroy evidence. Normal row deletion is explicitly blocked by triggers; preserve/export records and obtain approval before any rollback. Prefer a forward fix after evidence collection. |
| Local Prisma migration inventory | **PASS** | The migration directory set matches `REQUIRED_MIGRATIONS`; `tests/super-admin-database.test.mjs` passed 7/7. The provider lock file specifies PostgreSQL. |
| Actual database migration history | **BLOCKED** | `__prisma_migrations` and `prisma migrate status` were not queried because no database connection was needed for this audit. Actual staging/production application state is unknown. |
| Application deployment without migration | **FAIL** | The new route wires `listPendingKpReferenceSubmissions` and audit reads on dashboard GET, and submission/review actions query the new models. Without the tables, these paths fail. Apply the migration in staging first, or gate the new feature before deploying application code. |
| Large-table rewrite risk | **PASS** | No existing large-table rewrite or index build is defined. The indexes are on the newly created tables. |
| DDL lock and downtime risk | **BLOCKED** | Creating the new tables/indexes should be small, but adding foreign keys referencing `User` requires PostgreSQL DDL locks. Exact lock duration, Prisma transaction behavior, and Railway deployment impact were not tested. Run the exact migration against a representative staging database and measure it. |
| Partial-failure/retry handling | **BLOCKED** | The SQL file has no explicit `BEGIN`/`COMMIT` boundaries and uses non-idempotent `CREATE` statements. Do not manually rerun after an error; inspect migration state and follow the approved Prisma recovery procedure. Transaction wrapping by the migration engine was not tested here. |

The submission trigger does not protect against privileged `TRUNCATE`, trigger removal, or table drops. The audit trigger blocks row-level `UPDATE` and `DELETE`, but it also does not define a `TRUNCATE` trigger. These are normally privileged database operations, but the migration itself does not make the records tamper-proof against a database owner or sufficiently privileged role. Confirm that the application role has no DDL/TRUNCATE privileges and decide whether an explicit truncate guard and external audit retention are required.

The database checks enforce the format of stored SHA-256 strings and distinct reviewer IDs, but the SQL does not recompute the fixture hash or verify that `sourceMetadata.sourceEvidence.sha256` equals `sourceEvidenceChecksum`. The application service performs these checks; direct database writes by a privileged actor can bypass application validation.

### Migration history

The current working tree is clean on `main`; `HEAD` and the fetched `origin/main` tracking ref both resolve to `a46b44e`. The migration file is present in both trees. The migration-directory consistency test passed. This verifies repository state only; it does not prove that any database has applied the migration.

## B. Historical-event review gap

### Current behavior

Historical-event preview and approval are not durable submissions:

- The dashboard creates a staged `user-reported` event and previews it without persistence.
- `approve-event` imports the submitted file, records the currently authenticated Super Admin as reviewer, marks birth and event evidence verified in an export, and returns `persisted: false`.
- There is no persisted submitter identity or submission timestamp to compare with the reviewer. The submitter can therefore be the same person who obtains a verified export.
- Review metadata lives in the returned dataset; there is no append-only event-review audit table or server-side terminal state.
- Existing event-ID checks prevent collision with IDs already in a versioned dataset. They do not prevent replay of a prior export or repeated approval of the same unpersisted intake.
- The `development` and `validation` dataset identifiers and files are separate. Preserve this distinction in any future event workflow.

### Required changes before claiming event-level separation of duties

1. Keep preview unpersisted, but add an explicit submit action that stores an immutable event payload and authenticated `submittedByUserId`, `submittedAt`, dataset, source metadata, and hashes for the birth-data and event evidence.
2. Use a typed dataset field constrained to `development` or `validation`; do not allow review or export to change it.
3. Add a pending/approved/rejected event-submission state and a separate authorized review action. Derive reviewer identity from the authenticated server session.
4. Enforce `reviewedByUserId != submittedByUserId` in the service and database; require review notes for both birth evidence and event evidence.
5. Add a conditional pending-only transition and unique submission identity so concurrent duplicate approvals, retries, and replayed decisions cannot create multiple approvals.
6. Store submission and approval/rejection actions in an append-only audit table, retaining original payload, source metadata, checksums, actor, time, decision, and notes. Define retention and database-role controls against `TRUNCATE`/DDL.
7. Keep approved development data and validation data in separate destinations and permissions. Do not use validation records to tune prediction rules; do not make a reviewed export count as a committed dataset until its controlled promotion is complete.
8. Add tests for self-review rejection, unauthorized reviewers, spoofed client identities, duplicate/replayed/concurrent review, audit immutability, and dataset isolation.

No historical-event code was changed in this audit.

## C. Privacy and Git history

### Tracked Rajpura files

These tracked files contain a private birth profile/sensitivity data. Their contents are not reproduced here:

- `data/kp-validation/acquisition/rajpura-birth-time-reliability.json`
- `data/kp-validation/acquisition/rajpura-reference-comparison.csv`
- `data/kp-validation/acquisition/rajpura-reference-comparison.json`

The JSON packages contain populated birth-profile fields; the CSV is a nine-row comparison sweep for the profile. No reference chart or independent reference result is inferred by this finding.

### Public assets and remote history

| Check | Status | Finding |
|---|---|---|
| Rajpura information in public assets | **PASS** | The tracked `public/kp-validation/` files are generic JSON/CSV templates with three blank profile slots. A public-tree search found no Rajpura marker; the templates contain no populated birth record or matching private-value markers. |
| Rajpura files tracked in Git | **FAIL** | All three paths above exist in `HEAD`. |
| Remote-history exposure | **FAIL** | All three paths exist in the local fetched `origin/main` tracking tree, and path-specific history is present. This verifies exposure in that fetched remote-tracking snapshot. No live remote query was made, so the current server state beyond that snapshot is unverified. |
| Unauthorized public route exposure | **PASS, limited to inspected paths** | The acquisition files are under `data/`, not `public/`; the application uses the Super Admin download allow-list. This does not mitigate Git-history access. |

### Safe remediation plan — not performed

1. Obtain explicit authorization from the data subject/owner and repository/security administrators before changing retention or history.
2. Preserve a restricted, access-controlled evidence copy with documented purpose, access list, retention period, and integrity checksum. Do not move or delete the only required audit copy.
3. Remove the private packages from future source snapshots only after that preserved copy is verified; keep blank templates and non-sensitive tooling.
4. Assess every remote, fork, clone, backup, CI artifact, and cached package that may contain the history. Coordinate any approved history rewrite with repository administrators and affected collaborators; rewriting history requires an agreed force-push and re-clone plan.
5. Confirm the rewritten remote and retention/backup purge policy after approval. Do not represent a source-tree deletion alone as history remediation.

## D. Deployment readiness checklist

All checklist items are currently **BLOCKED** unless explicitly marked otherwise.

| Checklist item | Status | Evidence required to unblock |
|---|---|---|
| Verified Railway PostgreSQL backup | **BLOCKED** | Record backup identifier/time, scope, and successful integrity/availability check. No Railway access or backup operation was attempted. |
| Restore test on a separate database | **BLOCKED** | Restore the selected backup to an isolated non-production database and verify application/schema access. |
| Staging migration test | **BLOCKED** | Apply this exact migration to staging, inspect resulting objects/triggers, and measure lock duration and migration completion. |
| Post-migration Prisma status | **BLOCKED** | Run Prisma status against staging and confirm no pending/failed migrations; do not infer database state from local files. |
| Phase 7 reference workflow verification | **BLOCKED** | Against staging, exercise submit, separate reviewer approval/rejection, self-review rejection, replay rejection, audit entries, and route authorization. |
| Historical-event workflow readiness | **FAIL** | Durable submitter identity and technical reviewer separation are absent; resolve the design gap before treating event approvals as independently reviewed. |
| Privacy remediation approval | **BLOCKED** | Approve the restricted evidence-retention and Git-history plan before modifying tracked packages or history. |
| Production deployment prerequisites | **BLOCKED** | Complete backup/restore, staging migration, workflow verification, privacy decision, review of role privileges and rollback plan, and explicit release approval. |

No migration, production query, data modification, or deployment was performed.

## Exact files and routes inspected

- `prisma/migrations/20261203110000_kp_reference_review_workflow/migration.sql`
- `prisma/migrations/migration_lock.toml`
- Existing migration directories, including `prisma/migrations/20261129100000_api_ecosystem_phase_6_8/`
- `prisma/schema.prisma`
- `src/server/kp-reference-review.ts`
- `src/server/kp-reference-submissions.ts`
- `src/server/super-admin-kp-accuracy-handler.ts`
- `src/app/api/super-admin/kp-accuracy/route.ts`
- `src/app/super-admin/kp-accuracy/KpAccuracyDashboard.tsx`
- `src/calculation/kp-backtest.ts`
- `src/server/database-initialization.ts`
- `tests/super-admin-database.test.mjs`
- The three tracked `data/kp-validation/acquisition/rajpura-*` files listed above (metadata/field-presence inspection only; values not printed)
- `public/kp-validation/reference-acquisition-template.json`
- `public/kp-validation/reference-acquisition-template.csv`
- Routes: `GET/POST /api/super-admin/kp-accuracy`; administrator UI `/super-admin/kp-accuracy`

## Commands executed and results

- `node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --test --test-reporter=tap tests/super-admin-database.test.mjs` — **7 passed, 0 failed**.
- `npx prisma validate --schema prisma/schema.prisma` — **passed**; local schema validation only, no database connection.
- `git --no-pager diff --check` — **passed**.
- `git ls-files data/kp-validation` and `git ls-files public/kp-validation` — confirmed tracked paths listed above.
- Local `git cat-file`/`git log` checks against `HEAD` and `origin/main` — confirmed path presence in local and fetched remote-tracking trees; no remote query.
- Local JSON/CSV metadata checks and `rg` over `public/` — confirmed private-field presence in the data packages without printing their values and no Rajpura marker in public assets.
- `Get-ChildItem prisma\migrations -Directory`, `Get-Content prisma\migrations\migration_lock.toml`, and the migration inventory test — confirmed local migration sequence and PostgreSQL provider.

`prisma migrate status`, any Railway command, full test suite, and production build were **not** run in this read-only audit. The Phase 7 full-suite/build results remain prior reported results, not fresh Phase 8 executions.
