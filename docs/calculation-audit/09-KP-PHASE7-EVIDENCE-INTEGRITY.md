# LIFE KP Phase 7 — Evidence Integrity and Review Workflow

**Status:** Implemented; database migration not applied; **NOT DEPLOYED**  
**Independent benchmark:** **PENDING**  
**Historical backtesting:** **PENDING**  
**Predictive validation:** **PENDING**

## Scope and outcome

This change hardens the Super Admin KP reference-fixture workflow. It does not change KP calculation algorithms, prediction rules, customer-facing reports, other astrology modules, or production data. No reference fixture, historical event, reviewer decision, or validation result was fabricated.

The reference preview remains unpersisted. Explicit submission creates a pending review record. Only an authenticated Super Admin can review it, and the submitter cannot review their own submission. Approval/rejection is a single terminal transition with an append-only audit record. The submitted fixture and its source metadata are immutable; the stored fixture payload is protected by a canonical SHA-256, and the cited source file's SHA-256 is retained for reviewer comparison.

The source-evidence checksum is supplied with the citation; the application does not possess or independently authenticate the external source file. Reviewers must compare the original evidence file against the cited source and checksum. The checksum alone does not establish that the source is genuine.

Historical-event intake remains a staged, unpersisted workflow with separate development and validation datasets. Its export-review process does **not** have durable submitter identity or database-backed two-person separation. Do not treat an event marked verified in a staged export as persisted or as a completed backtest. A separate event-submission/review design is required before that workflow can technically enforce importer/reviewer separation.

## Security and integrity design

- The `/api/super-admin/kp-accuracy` route authorizes `SUPER_ADMIN` before loading protected audit data. Submission and review identities are taken from the authenticated server session; client-provided identity values are not accepted as authority.
- Submission captures immutable ID, submitter ID, submission time, review-request time, fixture payload/hash, source metadata, and source-evidence SHA-256.
- Review requires an explicit approve/reject decision, confirmation that the source was checked, and notes. Self-review is blocked in server logic and by a database constraint.
- A conditional `PENDING`-only update makes decisions single-use. Duplicate submissions, repeated decisions, and replayed decisions are rejected. Submission and decision actions are written transactionally to the append-only audit table.
- The additive PostgreSQL migration adds immutable-evidence and append-only-audit triggers, distinct-reviewer and review-state constraints, indexes, and foreign keys. These database guarantees have been schema-validated but not exercised against a live database in this task.
- The browser dashboard shows separate comparison states for no data, completed comparisons with no discrepancies, and completed comparisons with discrepancies. Benchmark and predictive validation retain their own pending/completed states. No-data is never rendered as a zero-discrepancy success.
- Date-only inputs are checked against the actual calendar. Date-times require an explicit timezone; Dasha values must match declared precision, have increasing boundaries, be contained by their parent periods, and not overlap sibling periods. Dates are validated without rewriting the submitted value.

## Privacy and evidence inventory

Rajpura acquisition files under `data/kp-validation/acquisition/` are tracked in Git and contain a private birth profile/sensitivity package. They are outside `public/` and are served only through the Super Admin route's fixed download allow-list. The two tracked files under `public/kp-validation/` are blank acquisition templates and contain no Rajpura birth data.

No Rajpura acquisition file was deleted, moved, or modified as part of this phase. Before a future privacy cleanup, approve a retention/access plan, replace public/workspace distribution with access-controlled storage, and separately assess repository-history remediation. The fact that the files are behind an authenticated download route does not remove their exposure to repository users or Git history.

Rajpura's nine-time sweep remains one profile's sensitivity analysis and is not included in independent-profile counts. Development and validation event datasets remain separate and unchanged. No source-reviewed reference fixture or verified historical event is present; independent benchmarking and predictive validation remain pending.

## Files changed

- `src/server/kp-reference-review.ts`, `src/server/kp-reference-submissions.ts`: review domain logic, canonical hashes, persistence adapter, and one-time decisions.
- `src/server/super-admin-kp-accuracy-handler.ts`, `src/app/api/super-admin/kp-accuracy/route.ts`: authenticated submit/review actions and protected review queue reads.
- `src/app/super-admin/kp-accuracy/KpAccuracyDashboard.tsx`, `src/app/super-admin/kp-accuracy/page.tsx`, `src/app/super-admin/super-admin.css`: administrator review queue and explicit evidence statuses.
- `src/calculation/kp-benchmark.ts`: strict reference date and Dasha hierarchy validation; optional evidence checksum validation, required at persisted submission.
- `src/server/kp-accuracy-dashboard.ts`, `src/server/database-initialization.ts`: explicit comparison statuses and additive migration registration.
- `prisma/schema.prisma`, `prisma/migrations/20261203110000_kp_reference_review_workflow/migration.sql`: additive submission/audit schema and database safeguards.
- `tests/kp-validation.test.mjs`: reviewer separation, authorization, spoofing, replay, checksum, date, Dasha, dashboard, and Rajpura safeguards.
- `scripts/generate-kp-acquisition-package.mjs`, `public/kp-validation/reference-acquisition-template.json`, `public/kp-validation/reference-acquisition-template.csv`: blank reference-evidence checksum field.
- `docs/calculation-audit/06-KP-REFERENCE-ACQUISITION.md`, `docs/calculation-audit/07-KP-PHASE5-EVIDENCE-COLLECTION.md`: import and two-person reference review instructions.

The existing Phase 6 report `08-KP-PHASE6-READONLY-AUDIT.md` was present as an untracked file and was preserved; it was not edited by this phase.

## Validation results

| Validation | Command | Result |
|---|---|---|
| Focused KP validation workflow | `node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types --test --test-reporter=tap tests/kp-validation.test.mjs` | **27 passed, 0 failed** |
| Full test suite | `npm test` | **615 passed, 0 failed** |
| TypeScript | `npx tsc --noEmit --incremental false` | **Passed** |
| Prisma schema | `npx prisma validate --schema prisma/schema.prisma` | **Passed** |
| Production build | `npm run build` | **Passed** |
| Whitespace check | `git diff --check` | **Passed** |

No database migration or deployment was run. No production data was modified. The migration is additive, but the new persistent reference queue is unavailable until it is reviewed and applied through the approved migration process.

## Remaining operator and implementation work

1. Apply the migration only through the normal approved release process; verify its PostgreSQL constraints/triggers in a controlled environment before production use.
2. Obtain consent or public-source permission for each profile, collect original independent KP outputs and source files, calculate and review source checksums, and have a different Super Admin review each fixture.
3. Keep all comparison results tied to imported, reviewed reference data; do not promote pending submissions into the versioned benchmark dataset.
4. Collect independently evidenced historical events, preserving the development/validation split. Build a durable event submission/review workflow with authenticated submitter identity before claiming event-level two-person review enforcement.
5. Decide and document the access-controlled retention and Git-history remediation plan for tracked Rajpura acquisition files.
6. Keep independent benchmarking, historical backtesting, and predictive validation **PENDING** until the corresponding genuine evidence and evaluation thresholds are met.
