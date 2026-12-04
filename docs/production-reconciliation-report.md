# LIFE Production Database Reconciliation Audit

**Audit date:** 2026-12-04  
**Scope:** Repository, local build and test verification only  
**Production database connection:** Not made

## Executive status

| Area | Finding |
|---|---|
| Local build and checks | **SAFE** — test suite, TypeScript, Prisma schema validation and Next.js production build passed |
| Local migration sequence | **SAFE** — 27 migration directories match all 27 `REQUIRED_MIGRATIONS` entries in order |
| Production identity and read-only access | **NOT VERIFIED** — Railway project, service, environment, database identity and read-only permissions were not verified |
| Production schema and migration ledger | **NOT VERIFIED** — no live catalog or migration-ledger queries were run |
| Deployment readiness | **BLOCKER** — do not deploy until the production database is independently verified and reconciled |

No database connection or SQL query was made. No migration, `db push`, reset, seed, or deployment command was run. No credential values were displayed.

## 1. Repository status and code audit

At the start of the audit, the repository was clean on `main` and matched `origin/main`; staged, unstaged and untracked changes were absent. `git diff --check` reported no whitespace errors. The files inspected for the learning and calculation-audit implementation were present:

- `prisma/schema.prisma`
- `prisma/migrations/20261205130000_youtube_learning/migration.sql`
- `src/app/api/learning/route.ts`
- `src/app/api/admin/learning/route.ts`
- `src/app/api/super-admin/calculation-audit/route.ts`
- `src/server/calculation-audit.ts`
- `src/presentation/youtube-url.ts`
- `next.config.ts`

No missing implementation file or unintended source change was found. This report is the only persistent source/document file created by this audit; the requested build produced its normal ignored `.next` artifacts.

### Local schema and migration compatibility

The local Prisma schema contains **51 models**. The four learning models are:

| Model/table | Local shape and protections |
|---|---|
| `LearningCourse` | Course metadata and publication status; unique slug; creator/updater foreign keys to `User` use `RESTRICT`; status/update and actor indexes |
| `YouTubeChannel` | Channel ID or handle and display metadata; unique identifiers; SQL check requires exactly one valid identifier; creator foreign key uses `RESTRICT` |
| `LearningLesson` | Course/channel relations, video or playlist ID, objectives, topic, difficulty and order; duplicate-source unique indexes; SQL checks validate source/ID pairing and nonnegative position; course and actor foreign keys use `RESTRICT`, channel foreign key uses `SET NULL` |
| `LearningProgress` | Per-user lesson completion and last-viewed timestamps; unique `(userId, lessonId)`; user deletion uses `CASCADE`, lesson deletion uses `RESTRICT`; owner RLS policies are enabled and forced |

The migration creates three enum types (`LearningCourseStatus`, `LearningDifficulty`, `LearningLessonSource`), those four tables, their indexes and foreign keys, and owner RLS policies for `LearningProgress`. The local Prisma schema validates, and the migration’s declared columns, defaults, indexes and relations are consistent with these models on repository inspection.

The migration contains no `INSERT`, `UPDATE`, `DELETE`, `DROP` or `TRUNCATE` statements. Its `ALTER TABLE` statements add constraints or RLS to the newly created learning table. It has no explicit `BEGIN`/`COMMIT` statements; if an earlier application attempt failed, inspect for partially created objects before any retry.

### API authorization and RLS

- Student catalog and progress endpoints call server-side role authorization. Catalog reads are limited to published courses and enabled lessons.
- Progress operations run through `withUserScopedDatabase`, which sets transaction-local `life.user_id`; the `LearningProgress` policies compare that setting with the row owner.
- Admin content management is server-authorized for `ADMIN` and `SUPER_ADMIN`; writes also use same-origin checks and rate limiting. Removal is implemented as archive/disable, not deletion.
- The calculation-audit page and API require `SUPER_ADMIN`.
- `LearningCourse`, `YouTubeChannel` and `LearningLesson` do not have RLS in this migration; their access relies on the application authorization paths. Production role grants and direct database access remain unverified.
- `ON DELETE CASCADE` from `User` to `LearningProgress` will remove a user’s progress if that user row is deleted. This applies to the new progress data, not existing production records. Course and lesson deletion are restricted; channel deletion nulls its optional lesson reference.

### YouTube URL and CSP review

The shared parser permits only HTTPS YouTube hosts and supported video, playlist, handle and channel paths. It builds embed URLs only for the privacy-enhanced `youtube-nocookie.com` origin. The Content Security Policy allows that origin in `frame-src`; it does not allow arbitrary iframe hosts. Channel pages are linked externally rather than treated as embeddable playlists.

## 2. Migration sequence and ledger

The repository contains **27** migration directories and `REQUIRED_MIGRATIONS` contains **27** entries; the two ordered lists match with no local mismatch. The latest entries are:

1. `20261205115900_kp_hmac_backfill_audit_action`
2. `20261205120000_kp_historical_privacy_integrity`
3. `20261205130000_youtube_learning`

The audit date is **2026-12-04**, so these December 5, 2026 timestamps are future-dated relative to this audit. **WARNING:** confirm the intended deployment chronology and migration naming before release.

The repository list is not the production migration ledger. Applied, pending, failed, rolled-back, duplicate or unknown production migration records cannot be determined without a verified read-only production connection. In particular, previous project context indicates that some historical migrations include data backfills; deploying an unverified pending sequence could execute historical work as well as the new migration.

## 3. Production reconciliation status

**NOT VERIFIED.** The exact Railway project, service, environment, database identity and read-only permissions were not confirmed. Per the safety requirements, no connection was attempted.

Therefore, none of the following production facts are known:

- Actual table and enum inventory
- Whether any of the four learning tables or three enum types already exist
- Column types, nullability, defaults, keys, constraints or indexes
- Production RLS policies, grants or triggers
- `_prisma_migrations` applied/failed/pending history
- Schema drift or partially applied migration objects

### Existing-object conflict risk — BLOCKER

The new migration uses ordinary `CREATE TYPE`, `CREATE TABLE` and `CREATE INDEX` statements, not idempotent existence checks. If any learning table, enum, index or named constraint was manually created in production, migration execution may fail on a duplicate object. Because production state and any previous failed attempt are unknown, the additive nature of the SQL alone does not establish deployment safety.

## 4. Verification results

| Check | Result |
|---|---|
| `npm test` | **PASS** — 646 tests passed, 0 failed |
| `npx tsc --noEmit --incremental false` | **PASS** |
| Prisma schema validation | **PASS** — used a temporary config with a non-routable localhost URL; no database connection |
| Next.js standalone production build | **PASS** — built successfully; `DATABASE_URL` was set to a non-routable localhost address to prevent Railway access |
| Railway connection / SQL inspection | **NOT RUN** — identity and read-only access were not verified |
| Migration application / deployment | **NOT RUN** |

## 5. Findings by classification

### SAFE

- The local migration sequence and required-migration list are aligned.
- The local Prisma schema validates and matches the new migration’s declared objects.
- The new migration contains additive DDL and no data-manipulation or destructive statements.
- Tests, TypeScript verification and the isolated production build pass.
- The repository was clean before this report was created.

### WARNING

- The new migration and two preceding migrations are dated December 5, 2026, after the audit date.
- User deletion cascades to that user’s learning-progress rows.
- Only `LearningProgress` has database RLS; the other new tables depend on application authorization and correctly restricted database grants.
- The SQL file does not declare explicit transaction boundaries. A prior interrupted or failed attempt should be checked for partial DDL before retrying.

### BLOCKER

- Production database identity and read-only access have not been verified.
- Production may already contain manually created tables, enums or indexes that conflict with this migration.
- Production migration history is unknown; historical pending migrations may contain backfills or other behavior.
- Do not apply or deploy this migration until production objects and ledger have been reconciled.

### NOT VERIFIED

- Production table/column/constraint/index/enum inventory
- Production RLS policies, grants and triggers
- Production migration ledger and schema drift
- Presence or absence of the four learning tables and related database objects
- Any partial result from an earlier production migration attempt

## 6. Recommended next steps

1. Separately confirm the exact Railway project, service, environment and database identity, and obtain a read-only access path. Do not use production credentials in staging or vice versa.
2. After that confirmation, perform catalog-only `SELECT` queries for tables, columns, types, keys, indexes, RLS policies, triggers and `_prisma_migrations`; do not alter the ledger.
3. Compare the live state of `LearningCourse`, `YouTubeChannel`, `LearningLesson`, `LearningProgress` and their enums/indexes/constraints with the repository schema and migration.
4. Reconcile all historical ledger entries, especially any failed, incomplete, duplicate or unknown records, before considering deployment.
5. If any objects already exist or a migration is incomplete, stop and prepare a reviewed reconciliation plan. Do not use `db push`, reset, baseline, `migrate resolve` or migration deployment as a shortcut.
6. Request explicit deployment approval only after the production reconciliation report shows no unresolved conflicts and a verified recovery plan is available.
