# LIFE Staging Database Safety

Date prepared: 2026-11-30

## Non-negotiable boundaries

- Production is not a staging source for direct connections in this preparation.
- Do not use production Railway variable references, URLs, credentials, or backups without explicit data-owner/privacy approval.
- Do not run `prisma migrate deploy`, `prisma db push`, `prisma migrate reset`, arbitrary DDL, or destructive SQL during setup.
- Do not point `npm run test:postgres` at Railway staging. Its target parser intentionally rejects remote hosts and staging database names.
- Use only synthetic or explicitly approved sanitized data in staging.
- Keep Railway public TCP proxy disabled. Prefer Railway's SSH tunnel for local operator checks.
- Never copy passwords, full connection URLs, API secrets, or key digests into files, command history, reports, or chat.

## Backup evidence boundary

`docs/DATABASE_CENTER.md` records that a private Phase 48 archive was historically verified by SHA-256 and `pg_restore --list` on 2026-10-27. The archive listing is not a restore test, and it does not prove that the archive is current, contains the required pre-migration ledger/data, or is approved for staging use.

The previous Phase 5.2 reports overstated this as “no verified backup artifact.” Correction: historical archive-integrity evidence is documented; a fresh relevant backup and successful restore remain unverified. No archive was accessed or revalidated for this preparation.

Railway's native volume backups are created/restored from the service's **Backups** tab. Railway documents that restores stage a replacement volume for review and that volume backups can only be restored within the same Railway project and environment. Use that feature only on the staging service, never to restore or replace production. For a separate disposable clone, use an approved logical backup/restore workflow.

Official provider guidance: [Railway Backups](https://docs.railway.com/volumes/backups), [Railway PostgreSQL](https://docs.railway.com/databases/postgresql), [Railway CLI connect](https://docs.railway.com/cli/connect).

## Private access for operator commands

The staging database should be reached through Railway private networking. For local `psql`/`pg_dump`/Prisma commands, Railway documents the SSH tunnel option:

```powershell
railway connect Postgres-STAGING --environment staging --tunnel-only
```

Keep the command running in a private terminal. It prints connection information locally; do not capture or share that output. Use the local tunnel port with a process-scoped URL in another terminal. Do not enable a public proxy just to run these checks.

For example, prompt securely for the password instead of typing it into a command:

```powershell
$dbName = Read-Host "Staging database name"
$dbUser = Read-Host "Staging database user"
$dbPort = [int](Read-Host "Local SSH tunnel port")
$securePassword = Read-Host "Staging database password" -AsSecureString
$plainPassword = [System.Net.NetworkCredential]::new("", $securePassword).Password
$encodedUser = [Uri]::EscapeDataString($dbUser)
$encodedPassword = [Uri]::EscapeDataString($plainPassword)
$env:LIFE_STAGING_DATABASE_URL = "postgresql://${encodedUser}:${encodedPassword}@127.0.0.1:${dbPort}/${dbName}?schema=public"
$env:LIFE_STAGING_EXPECTED_DATABASE = $dbName
$env:LIFE_STAGING_EXPECTED_USER = $dbUser
$env:LIFE_STAGING_EXPECTED_SCHEMA = "public"
$env:LIFE_STAGING_CONFIRMATION = "STAGING-ONLY"
```

The string exists only in the current PowerShell process environment. Do not print it. Clear these variables after the operation as shown in the setup guide. The verifier requires the loopback host, exact expected database/user/schema, and explicit staging confirmation.

## Identity and pre-migration baseline

From the repository root, run:

```powershell
node scripts/verify-staging-database.mjs
```

This script is read-only. It checks the current database, user, and schema; verifies the connection URL's database and user against the expected values; then records counts for:

- `ApiProduct`
- `ApiAccountGrant`
- `ApiKey`
- `ApiKeyUsageWindow`
- `ApiAccountUsageWindow`
- `ApiKeyAuditLog`
- `ApiPlatformAuditLog`

It also checks pre-existing owner/grant/key/window/audit relationships for orphan records and validates all predecessor migration ledger entries and checksums against repository SQL. The expected pre-migration state is:

- Every repository migration before `20261129100000_api_ecosystem_phase_6_8` appears exactly once as applied, with a matching checksum and no rolled-back state.
- The target migration is absent from `_prisma_migrations`.
- Required API base tables exist.
- Orphan relationship counts are zero.
- The connected database/user/schema match operator-supplied staging identity.

Any mismatch returns a nonzero exit code. Stop and investigate; do not repair the ledger, data, or schema as part of this preparation.

The script does not check API secret values and does not print the connection URL. It does not prove isolation by itself: the operator must first select the exact `Postgres-STAGING` service and `staging` environment in Railway and confirm the variable reference target.

## Read-only Prisma migration status

The Prisma config reads `DATABASE_URL`. After the preflight passes, temporarily direct the CLI to the staging-only tunnel:

```powershell
$env:DATABASE_URL = $env:LIFE_STAGING_DATABASE_URL
npx prisma migrate status
if ($LASTEXITCODE -ne 0) { throw "Migration status check failed; stop." }
Remove-Item Env:DATABASE_URL
```

`migrate status` is a read-only status check. Do not substitute `npm run db:deploy`, `prisma migrate deploy`, `prisma db push`, or `prisma migrate reset`. If status reports drift, missing history, a failed migration, a checksum mismatch, or unexpected pending migrations, stop and have the database owner reconcile the staging copy before further action.

## Fresh backup and restore rehearsal

The assistant did not make, copy, or restore a database backup. An authorized operator should:

1. Select the approved staging baseline and verify the service/database identity before exporting.
2. Record source project/environment/service, backup time, PostgreSQL version, tool version, and archive hash in the restricted evidence store. Do not record credentials or personal row contents.
3. Use a fresh logical backup of the staging baseline (or an approved sanitized backup) and restore it to a new disposable PostgreSQL service/database. Never overwrite the original baseline.
4. Verify the destination identity with `current_database()`, `current_user`, and `current_schema()` and compare table counts and migration ledger to the source before proceeding.
5. Keep the original untouched as a comparison baseline. Use a second restored disposable copy as the migration rehearsal target.

If `pg_dump` and `pg_restore` are installed locally and the two private SSH tunnels are open, process-scoped variables can be used without placing credentials in source files:

```powershell
$dumpPath = Join-Path $env:TEMP ("life-staging-baseline-" + [guid]::NewGuid().ToString("N") + ".dump")
pg_dump --format=custom --no-owner --no-acl --file $dumpPath --dbname $env:LIFE_STAGING_DATABASE_URL
if ($LASTEXITCODE -ne 0) { throw "Staging backup failed." }
pg_restore --list $dumpPath | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Backup archive could not be listed; do not restore it." }
Get-FileHash -Algorithm SHA256 $dumpPath
```

Create a separate `Postgres-STAGING-ROLLBACK` service/database in the isolated staging project/environment. Open a second Railway SSH tunnel and set `LIFE_ROLLBACK_DATABASE_URL` only in the current process. Verify the rollback database is a fresh, empty target before restore. Do not use `--clean` or `--if-exists`.

```powershell
pg_restore --exit-on-error --no-owner --no-acl --dbname $env:LIFE_ROLLBACK_DATABASE_URL $dumpPath
if ($LASTEXITCODE -ne 0) { throw "Restore failed; preserve the disposable target for diagnosis." }
```

An archive-list check is not a restore verification. Restore passes only after `pg_restore` exits successfully and the destination schema, ledger, and sanitized row counts match the source baseline. Keep the backup private because it may contain user data.

## Rollback rehearsal separation

Do not roll back by issuing ad hoc `DROP` statements. The target migration has no checked-in rollback file; dropping its tables/enums would delete any new ecosystem data. For recovery practice:

1. Keep one untouched restored baseline.
2. Apply the migration only to a second disposable staging copy in a later explicitly authorized phase.
3. Preserve the migrated copy and logs.
4. Restore the pre-migration backup into a third disposable target/service or use Railway's staging-only volume restore workflow after confirming the service/environment in the dashboard.
5. Compare the restored target's prior tables, migration ledger, and baseline counts with the untouched baseline.
6. Document losses limited to post-migration tables/data; do not delete any copy until an operator verifies its identity and approves cleanup.

No rollback was executed or verified during Phase 5.2.2.

## Clear local process variables

After each operator command sequence:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:LIFE_STAGING_DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:LIFE_STAGING_EXPECTED_DATABASE -ErrorAction SilentlyContinue
Remove-Item Env:LIFE_STAGING_EXPECTED_USER -ErrorAction SilentlyContinue
Remove-Item Env:LIFE_STAGING_EXPECTED_SCHEMA -ErrorAction SilentlyContinue
Remove-Item Env:LIFE_STAGING_CONFIRMATION -ErrorAction SilentlyContinue
Remove-Item Env:LIFE_ROLLBACK_DATABASE_URL -ErrorAction SilentlyContinue
$plainPassword = $null
$securePassword = $null
```

Close the Railway SSH tunnel with `Ctrl+C`. Do not claim a backup, restore, staging connection, migration, integrity check, or rollback passed until the corresponding command/provider evidence exists.
