# Phase 5.2.2 - Staging Environment Setup

Date: 2026-11-30

## Status

**WAITING FOR OPERATOR ACTION**

Preparation is documented and the read-only preflight tool is ready. No Railway project/service, deployment, database connection, backup, restore, or migration was performed. Staging credentials and dashboard access are not available in this workspace.

## Repository findings

- [railway.json](../railway.json) selects the Dockerfile builder, `Dockerfile`, and `/api/health`.
- [Dockerfile](../Dockerfile) builds and starts the standalone LIFE web app. It does not run Prisma migrations at startup.
- [prisma.config.ts](../prisma.config.ts) obtains the Prisma datasource from `DATABASE_URL`.
- The existing local environment defines `DATABASE_URL` and `DIRECT_URL`; the Prisma config uses `DATABASE_URL`. Local values do not prove which database is configured in the live Railway project.
- Repository deployment notes describe Railway hosting and a production Supabase database, but the live Railway project, service IDs, environment, and variable references cannot be inspected here. Do not infer the live values from local `.env`.
- `DIRECT_URL` is not used by the checked-in Prisma config. Do not set it to production for staging.
- `.env.test` is ignored by `.gitignore` (`git check-ignore -v .env.test` passed), and is absent in this workspace.
- The guarded `npm run test:postgres` runner requires `LIFE_TEST_DATABASE_URL`, accepts loopback hosts only, requires a fresh database name ending in `_test` or `-test`, and explicitly rejects staging/production names. It must remain that way; it is not the Railway staging migration runner.

## Operator dashboard procedure

These are instructions only. No dashboard action has been performed.

### A. Identify the existing production setup without revealing values

1. In Railway, open the workspace and the project currently serving LIFE.
2. Record the project and environment names, the LIFE app service name, and the PostgreSQL service/provider name in a restricted operations record.
3. On the app service, inspect **Settings → Source/Build** and confirm the repo/branch, Dockerfile builder, and health check. In **Variables**, record variable *names and reference targets only*. Do not reveal, copy, export, or paste variable values.
4. Confirm which database service the production app's `DATABASE_URL` references. If the value is sealed or its reference target cannot be confirmed without displaying the value, ask the project/database owner to attest the target by service name. Do not use a local `.env` value as proof.
5. Do not duplicate the production environment: Railway environment duplication copies services/configuration and can stage production references. Do not use **Sync** to import production services into staging.

### B. Create isolated Railway staging resources

1. In Railway, use **New Project → Empty Project** and name it `LIFE-STAGING`. A separate project is preferred for a distinct project-level service/network boundary.
2. Create an **Empty Environment** named `staging` in that project. Do not duplicate production. If Railway has created an unused default environment, leave it empty.
3. In the `staging` environment, select **+ New → Database → PostgreSQL**. Name the service `Postgres-STAGING`. Keep it in the staging project and environment.
4. Keep database **Public Networking/TCP Proxy disabled**. LIFE and staging tools should reach PostgreSQL over Railway private networking.
5. Add the LIFE repository as a separate app service in the same project/environment; name it `LIFE-STAGING`. Use the reviewed branch/commit only. Confirm the Dockerfile builder and `/api/health` health check match the repository configuration.
6. Do not enable automatic production deployment or automatic migration execution. Keep migration execution as an explicit, reviewed staging operation.
7. In **LIFE-STAGING → Variables**, add service-scoped variables:

   | Variable | Staging value |
   |---|---|
   | `DATABASE_URL` | Reference `Postgres-STAGING.DATABASE_URL`, e.g. `${{Postgres-STAGING.DATABASE_URL}}`. Use Railway's reference picker and verify the referenced service is in this staging environment. |
   | `LIFE_PUBLIC_APP_URL` | The HTTPS origin assigned to LIFE-STAGING, with no path/query. |
   | `API_KEY_PEPPER` | A newly generated staging-only secret; never reuse production's value. |
   | `API_PAYMENT_MODE` | `disabled` unless sandbox payment tests have a separately approved need. Never configure a live provider for staging verification. |
   | `API_PAYMENT_WEBHOOK_SECRET` | Omit unless mock checkout tests are explicitly needed; then use a new staging-only value. |
   | `LIFE_DATABASE_TRANSFER_IMPORT_ENABLED` | `false` or unset. |
   | `NODE_ENV` / `PORT` | Leave to Railway/container defaults unless deployment requirements specify otherwise. |

8. Do not set staging variables by copying the production Raw Editor. Do not add production database references, `DIRECT_URL`, API peppers, webhook secrets, or authentication values to staging.
9. Keep the staging app private during verification if public access is unnecessary. If a browser check later needs a domain, use a staging-only domain and test identity, not production users.
10. Before any deployment, inspect Railway's staged changes. Confirm every service and variable reference is confined to `LIFE-STAGING`/`staging` and `Postgres-STAGING`. Abort if any service references production.

Railway supports service-to-service variable references such as `${{ServiceName.VARIABLE}}`; its private network is scoped to the project environment. Official references: [Environments](https://docs.railway.com/environments), [Variables](https://docs.railway.com/variables), [PostgreSQL](https://docs.railway.com/databases/postgresql), and [Private Networking](https://docs.railway.com/networking/private-networking).

## Safe database identity and migration-status procedure

The staging preflight script is [verify-staging-database.mjs](../scripts/verify-staging-database.mjs). It:

- Requires an explicitly named staging connection and confirmation.
- Accepts only loopback connections, intended for a Railway SSH tunnel.
- Confirms the URL's database and user against operator-provided expected values.
- Executes `BEGIN READ ONLY`, queries `current_database()`, `current_user`, and `current_schema()`, and then rolls back the read-only transaction.
- Checks the baseline API table counts, pre-migration orphan relationships, every predecessor migration's ledger state/checksum, and that the target migration is not already in the ledger.
- Never prints the connection URL, password, host, or key material. It performs no DDL or data writes.

Use the Railway CLI against the explicitly selected staging project, database service, and environment. Railway documents `connect --tunnel-only` as an SSH tunnel that does not require enabling a public TCP proxy. The tunnel command prints connection details locally; keep that terminal private and never paste/capture its output.

PowerShell terminal A:

```powershell
railway connect Postgres-STAGING --environment staging --tunnel-only
```

Leave the tunnel running. In PowerShell terminal B, populate a local-process URL from the tunnel's local port and the staging-only database credentials. Do not put credentials in the command history or source files:

```powershell
$dbName = Read-Host "Postgres-STAGING database name"
$dbUser = Read-Host "Postgres-STAGING database user"
$dbPort = [int](Read-Host "Local SSH tunnel port")
$securePassword = Read-Host "Postgres-STAGING password" -AsSecureString
$plainPassword = [System.Net.NetworkCredential]::new("", $securePassword).Password
$encodedUser = [Uri]::EscapeDataString($dbUser)
$encodedPassword = [Uri]::EscapeDataString($plainPassword)
$env:LIFE_STAGING_DATABASE_URL = "postgresql://${encodedUser}:${encodedPassword}@127.0.0.1:${dbPort}/${dbName}?schema=public"
$env:LIFE_STAGING_EXPECTED_DATABASE = $dbName
$env:LIFE_STAGING_EXPECTED_USER = $dbUser
$env:LIFE_STAGING_EXPECTED_SCHEMA = "public"
$env:LIFE_STAGING_CONFIRMATION = "STAGING-ONLY"

node scripts/verify-staging-database.mjs
if ($LASTEXITCODE -ne 0) { throw "Staging identity/baseline preflight failed. Stop; do not migrate." }

$env:DATABASE_URL = $env:LIFE_STAGING_DATABASE_URL
npx prisma migrate status
if ($LASTEXITCODE -ne 0) { throw "Read-only Prisma migration status failed. Stop and investigate." }

Remove-Item Env:DATABASE_URL
Remove-Item Env:LIFE_STAGING_DATABASE_URL
Remove-Item Env:LIFE_STAGING_EXPECTED_DATABASE
Remove-Item Env:LIFE_STAGING_EXPECTED_USER
Remove-Item Env:LIFE_STAGING_EXPECTED_SCHEMA
Remove-Item Env:LIFE_STAGING_CONFIRMATION
$plainPassword = $null
$securePassword = $null
```

`npx prisma migrate status` is read-only. The runner must report all preceding repository migrations as successfully applied with matching checksums and the Phase 6-8 migration absent before the migration rehearsal is considered ready. Do not run `npm run db:deploy`, `prisma migrate deploy`, `prisma db push`, or `prisma migrate reset` as part of this preparation.

The `railway connect` command is documented at [Railway CLI connect](https://docs.railway.com/cli/connect). Its `--tunnel-only` mode holds a local SSH tunnel open; it does not make the PostgreSQL service public. If the selected environment/service cannot be positively confirmed, stop and request an operator/database-owner confirmation.

## Backup, restore, and rollback preparation

- The historical [Database Center record](./DATABASE_CENTER.md) documents a private Phase 48 archive whose checksum and `pg_restore --list` were verified on 2026-10-27. That proves archive identity/listability only. It is not a successful restore, is not a fresh backup, and its suitability for this target migration has not been established.
- Railway volume backups can be manually or periodically created from a PostgreSQL service's **Backups** tab. Railway documents that restoring creates a replacement volume and stages the change for review; a volume backup can be restored only within the same Railway project and environment. Do this only on a disposable staging service, never on production.
- For a cross-service or separate-project staging clone, use a fresh, authorized logical PostgreSQL backup and `pg_restore` into a new disposable PostgreSQL service. The backup must represent the intended pre-migration state and be approved for staging data handling. Prefer sanitized/synthetic records; do not copy production personal data without explicit data-owner/privacy approval.
- Restore and verify before any migration. Keep a second untouched disposable clone as a comparison baseline. Use a third disposable clone for rollback testing.
- See [STAGING_DATABASE_SAFETY.md](./STAGING_DATABASE_SAFETY.md) for controlled PowerShell backup, restore, baseline, and rollback instructions.

## Completion boundary

**Completed:** repository/configuration review; `.env.test` ignore verification; guarded-runner behavior confirmed; read-only preflight script prepared; safe operator steps documented.

**Operator action required / waiting:** provision `LIFE-STAGING` and `Postgres-STAGING`, configure isolated references/secrets, provide an approved backup or sanitized baseline, and run identity/status checks.

**Not verified:** Railway service isolation in the live dashboard, staging connectivity, actual backup/restore, migration ledger, migration execution, integrity, or rollback.

No staging access or deployment is claimed.
