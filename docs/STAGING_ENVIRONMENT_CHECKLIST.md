# LIFE Staging Environment Checklist

Date prepared: 2026-11-30

Use this checklist for Phase 5.2.2. Do not mark an item complete from a plan, screenshot of a variable name, successful build, or mocked test. Never include connection strings, passwords, API keys, or digests in checklist evidence.

## Status key

- **COMPLETED** — verified from repository/configuration or command evidence in this preparation.
- **OPERATOR ACTION REQUIRED** — must be performed by an authorized Railway/database operator.
- **WAITING FOR CREDENTIALS** — requires an isolated staging connection supplied through a secure local environment.
- **NOT VERIFIED** — no actual database/browser/provider evidence exists.

## Setup and safety

| Status | Check | Evidence / action |
|---|---|---|
| COMPLETED | Railway build definition and health endpoint inspected | `railway.json` uses the repository Dockerfile and `/api/health`. |
| COMPLETED | Prisma datasource variable identified | `prisma.config.ts` reads `DATABASE_URL`; current app does not use a production URL fallback for staging. |
| COMPLETED | `.env.test` is Git-ignored | `git check-ignore -v .env.test` matched `.gitignore: .env.*`. File is absent locally. |
| COMPLETED | PostgreSQL integration runner safety inspected | `scripts/test-database-target.mjs` accepts loopback only, requires `_test`/`-test`, and rejects staging/production names. Keep this policy unchanged. |
| COMPLETED | Read-only staging identity/baseline script prepared | `scripts/verify-staging-database.mjs`; it requires a loopback Railway tunnel and expected DB/user/schema values, uses a read-only transaction, and runs no migration. |
| OPERATOR ACTION REQUIRED | Identify the actual production Railway project, app service, environment, database service and `DATABASE_URL` reference target | Record names/reference targets only in a restricted operator log. Do not disclose values. This workspace cannot access the Railway dashboard. |
| OPERATOR ACTION REQUIRED | Create separate `LIFE-STAGING` Railway project and empty `staging` environment | Do not duplicate or sync production services/variables. |
| OPERATOR ACTION REQUIRED | Create `Postgres-STAGING` in that staging project/environment | Keep Railway public TCP proxy disabled. Confirm the service is not shared with production. |
| OPERATOR ACTION REQUIRED | Create `LIFE-STAGING` app service in the same staging project/environment | Use reviewed source and repository Dockerfile. Review staged Railway changes before any operator-approved deployment. |
| OPERATOR ACTION REQUIRED | Set `LIFE-STAGING.DATABASE_URL` to `${{Postgres-STAGING.DATABASE_URL}}` | Verify variable reference target in the Railway UI without displaying the resolved value. |
| OPERATOR ACTION REQUIRED | Configure independent staging secrets and URLs | Generate unique staging `API_KEY_PEPPER`; disable real payment integrations; use a staging-only URL. Do not copy production secrets. |
| WAITING FOR CREDENTIALS | Provide a temporary authorized SSH tunnel to Postgres-STAGING | Use `railway connect Postgres-STAGING --environment staging --tunnel-only`; keep credential output private. |
| NOT VERIFIED | Staging database identity | Run `node scripts/verify-staging-database.mjs`; retain sanitized database/user/schema result. |
| NOT VERIFIED | Prisma migration status on staging | Run `npx prisma migrate status` only with the verified staging URL. Expected precondition: all predecessor migrations applied with matching checksums and target migration absent. |

## Backup, restore, and database evidence

| Status | Check | Evidence / action |
|---|---|---|
| COMPLETED | Existing backup history reviewed | `docs/DATABASE_CENTER.md` documents a private Phase 48 archive with historical checksum and archive-list verification (2026-10-27); this is not a restore test or current backup. |
| OPERATOR ACTION REQUIRED | Select an approved pre-migration baseline | Prefer sanitized/synthetic staging data. Any production-derived backup requires explicit database-owner/privacy approval and secure transfer; do not connect staging to production. |
| OPERATOR ACTION REQUIRED | Create a fresh staging backup and preserve its provenance | Use the staging PostgreSQL service's Backups tab or an approved logical backup process. Record source service, timestamp, archive hash, and tool version without recording credentials or row contents. |
| NOT VERIFIED | Restore backup to isolated staging | Restore to a disposable staging target and verify actual tables, ledger, representative counts, and relationships. A successful archive listing alone is insufficient. |
| NOT VERIFIED | Pre-migration API baseline | Run the read-only preflight script; preserve sanitized counts for products, grants, keys, usage windows, and audit rows plus orphan checks. |
| OPERATOR ACTION REQUIRED | Create a second untouched comparison copy | Preserve it as the pre-migration baseline; do not use it as the migration or rollback target. |
| OPERATOR ACTION REQUIRED | Create a separate rollback-test copy | Use a separate disposable PostgreSQL service/database, not production, the baseline, or the migration rehearsal target. |
| NOT VERIFIED | Staging migration application | Not authorized or performed in Phase 5.2.2. Apply only in a later, explicitly approved staging-verification phase after every precondition passes. |
| NOT VERIFIED | Staging rollback | Not performed. Test only on the separate rollback-test copy after a successful rehearsal. |

## Phase 5.2 release gate

Do not advance to migration execution until all of these are evidenced:

- [ ] Railway operator confirms isolated project, environment, services, and variable references.
- [ ] Production URL values remain undisclosed; staging references point only to Postgres-STAGING.
- [ ] Public TCP proxy is disabled unless an exception is separately reviewed.
- [ ] A pre-migration backup is recorded and has been restored successfully.
- [ ] Preflight reports the exact staging DB identity and expected baseline counts.
- [ ] Predecessor migration states/checksums are consistent; target migration is not present.
- [ ] No unexpected orphan relationships or changes to existing API data are found.
- [ ] A separate rollback-test copy exists and is protected from staging application traffic.
- [ ] Explicit approval for the next staging-migration phase is recorded.

## Evidence handling

Keep Railway logs, migration output, backup metadata, and database output in the approved restricted operations location. Redact personal data and connection data. Never paste `.env` files, Railway variable values, full tunnel output, database dumps, API secrets, or key digests into tickets or source control.
