# LIFE KP Phase 9 — Historical Event Review Integrity

**Status:** Implemented locally; migration not applied; **NOT DEPLOYED**  
**Evidence status:** No genuine historical events or approvals were added. Predictive validation remains **PENDING**.

## Implementation summary

Historical-event intake now has a distinct unpersisted preview and explicit persisted submission. Submission records are assigned server-generated IDs and capture the authenticated submitter, dataset, event payload, source metadata, payload checksum, source checksums, submission time, and review-request time. Submitter and reviewer identities come from the server-side Super Admin session; client identity fields are ignored.

Only an authorized Super Admin can approve or reject a pending submission. The submitter cannot review their own submission. Review decisions require separate birth-source and event-source notes and record the reviewer and timestamp. A pending-only conditional transition and a transaction that writes the review audit record make concurrent, duplicate, and replayed decisions terminal. Database constraints also reject self-review, and database triggers protect captured evidence and audit rows from update/delete/truncate.

Event submissions are permanently assigned to either the development or validation dataset. The dashboard loads only approved submissions into their matching dataset. The backtest continues to evaluate the validation dataset only and still requires its existing separately reviewed coverage and eligibility thresholds. Development submissions cannot enter validation backtesting.

The UI asks operators to provide SHA-256 values for both source files; the server validates their format and preserves them with the submission. Source files themselves are not uploaded or independently hashed by the application, so the reviewer must verify the cited sources and their checksums outside the app.

No calculation algorithm, prediction rule, customer report, evidence dataset, or production data was changed. Test-only sample records are synthetic and are not validation evidence.

## Security and workflow checks

| Requirement | Result | Implementation/evidence |
|---|---|---|
| Durable event submission metadata | **PASS** | `KpEventSubmission` stores immutable payload, dataset, submitter, timestamps, evidence metadata, checksums, and status. |
| Session-derived identity | **PASS** | `POST /api/super-admin/kp-accuracy` passes the authenticated `requireRole` user ID to submission/review services; client identity values are not used. |
| Authorized independent reviewer | **PASS** | Route authorization requires `SUPER_ADMIN`; service, conditional database update, and database check reject self-review. |
| Duplicate/replayed decisions | **PASS** | The transition is conditional on `PENDING`; audit insertion and state change share one transaction. |
| Immutable review history | **PASS, migration untested against a database** | Review actions append audit rows; SQL triggers reject row update/delete and table truncate. |
| Preview remains unpersisted | **PASS** | Import preview and explicit `submit-event` are separate actions. |
| Dataset separation | **PASS** | Dataset is selected by the server action, checked against the imported package, stored as an enum, and cannot be changed after submission. |
| Approved-only event contribution | **PASS** | Only `APPROVED` records are merged into their dataset; the existing backtest filters verified events and evaluates validation data only. |
| Public Rajpura assets/routes | **PASS for inspected paths** | No Rajpura marker or matching asset was found under `public/`. Acquisition downloads remain behind the Super Admin API authorization. |
| Rajpura Git privacy | **FAIL — remediation pending** | The tracked files below are present in the fetched `origin/main` snapshot/history. No files or Git history were changed. |

### Known workflow limitations

- The database migration has not been applied or exercised against PostgreSQL. Prisma schema validation and in-memory service tests do not prove trigger, transaction, locking, or migration-engine behavior.
- A rejected `eventId` remains reserved by the dataset/event unique constraint. A corrected submission needs a new event ID and a cross-reference in its evidence notes; semantic duplicate detection is not implemented.
- Approved validation events do not establish profile coverage. Backtest metrics remain withheld unless separately reviewed validation coverage exists and the pre-existing event/profile thresholds are met.
- Source SHA-256 values are operator-provided metadata. Reviewers must independently inspect the evidence and verify that each value corresponds to the cited source.
- No genuine historical events were submitted, and no reviewer approval was created.

## Migration reconciliation and safety

Phase 7's migration, `prisma/migrations/20261203110000_kp_reference_review_workflow/migration.sql`, is already tracked and was not rewritten. Phase 9 uses the separate additive migration:

`prisma/migrations/20261203112800_kp_historical_event_review/migration.sql`

The Phase 9 migration adds:

- **Three enum types:** event dataset, submission status, and review action.
- **Two tables:** `KpEventSubmission` (19 columns) and `KpEventReviewAudit` (6 columns).
- **Seven indexes:** one unique `(dataset, eventId)` index and six query/audit indexes.
- **Constraints:** two primary keys, three submission checks (checksum shape, reviewer distinctness, and review-state consistency), and four foreign keys using restrictive deletes.
- **Three trigger functions and four triggers:** immutable evidence/one terminal transition, append-only audit entries, and truncate guards.
- Prisma relations for submitters, reviewers, and audit actors; these add no columns to the existing `User` table.

The SQL creates new types/tables/indexes and adds foreign keys to those new tables. It contains no drop, truncate, delete, update, backfill, or rewrite of existing application records. The migration is additive, but it has no automatic down migration. Before evidence is stored, a controlled manual rollback could remove the new objects; after submissions exist, rollback would destroy audit evidence and must not be used as a routine recovery path. New-table indexes should be small initially, though foreign-key DDL can briefly lock referenced tables. No migration timing or lock test was performed.

The migration is added to `REQUIRED_MIGRATIONS`; the KP dashboard/API now queries the new models. The migration is therefore required before deploying the application version that enables these paths. Its actual staging/production status is unknown because no database connection or migration command was used.

## Rajpura privacy findings and remediation plan

These tracked paths contain private birth-profile/sensitivity information. Values are intentionally not reproduced:

- `data/kp-validation/acquisition/rajpura-birth-time-reliability.json`
- `data/kp-validation/acquisition/rajpura-reference-comparison.csv`
- `data/kp-validation/acquisition/rajpura-reference-comparison.json`

The paths were found in the local fetched `origin/main` tree and path-specific history. This verifies exposure in that fetched snapshot, not the current live remote, forks, clones, backups, caches, or CI artifacts. No matching Rajpura asset was found under `public/`, and no live remote query was made.

**Remediation has not been performed.** Before any changes:

1. Obtain explicit authorization from the data subject/owner and repository/security administrators.
2. Review repository access and identify all remotes, forks, clones, backups, CI artifacts, and cached copies.
3. Preserve a restricted, access-controlled evidence copy with documented purpose, access list, retention, and integrity checksums. Verify it before considering any source-tree change.
4. Decide whether future source snapshots should exclude the private packages while retaining required evidence in approved storage.
5. Require explicit approval before any Git history rewrite. Coordinate remote cleanup, force-push, collaborator notification/re-clone, backup retention, and post-remediation verification with repository administrators.

No private file was deleted, moved, rewritten, or copied during this work.

## Files changed for Phase 9

- `prisma/schema.prisma`
- `prisma/migrations/20261203112800_kp_historical_event_review/migration.sql`
- `src/server/database-initialization.ts`
- `src/server/kp-evidence-hash.ts`
- `src/server/kp-event-review.ts`
- `src/server/kp-event-submissions.ts`
- `src/server/kp-reference-review.ts` (uses the shared canonical evidence hash helper)
- `src/server/super-admin-kp-accuracy-handler.ts`
- `src/server/kp-accuracy-dashboard.ts`
- `src/app/api/super-admin/kp-accuracy/route.ts`
- `src/app/super-admin/kp-accuracy/KpAccuracyDashboard.tsx`
- `src/calculation/kp-backtest.ts` (optional source-checksum metadata validation only)
- `tests/kp-event-review.test.mjs`
- `tests/kp-validation.test.mjs`
- `docs/calculation-audit/11-KP-PHASE9-HISTORICAL-EVENT-INTEGRITY.md`

## Validation performed

| Command | Result |
|---|---|
| `npm run db:generate` | Passed; regenerated Prisma Client without connecting to a database. |
| `node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --test --test-reporter=tap tests/kp-validation.test.mjs tests/kp-event-review.test.mjs` | **32 passed, 0 failed.** |
| `npx prisma validate` | Passed. |
| `npx tsc --noEmit` | Passed. |
| `npm test` | **620 passed, 0 failed.** The first run exposed an empty obsolete migration directory left during local migration renaming; that empty directory was removed, and the complete suite then passed. |
| `npm run build` | Passed; production build completed. No deployment was performed. |
| `git diff --check` | Passed. |

No database migration, production query, production data change, or deployment was performed. The migration itself has not been tested against a database.

## Remaining blockers and next steps

1. Collect genuine event evidence with consent and source documentation; do not use synthetic test records.
2. Obtain an independent Super Admin review for each submission; the importer must not review their own records.
3. Verify source evidence and operator-provided checksums independently.
4. Establish and independently review validation coverage before expecting backtest metrics.
5. Preserve and freeze validation data/rules before predictive evaluation; never tune rules against validation events.
6. Resolve Rajpura repository access and retention decisions with explicit authorization; do not rewrite history without approval.
7. Test this exact migration on a restored, isolated staging database, inspect Prisma migration status, exercise submit/review/replay flows, and verify database constraints/triggers before production release.

**Benchmarking: PENDING. Predictive validation: PENDING. Deployment: NOT DEPLOYED.**
