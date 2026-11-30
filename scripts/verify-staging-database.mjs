import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const migrationName = "20261129100000_api_ecosystem_phase_6_8";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsRoot = path.join(root, "prisma", "migrations");
const baselineTables = [
  "ApiProduct",
  "ApiAccountGrant",
  "ApiKey",
  "ApiKeyUsageWindow",
  "ApiAccountUsageWindow",
  "ApiKeyAuditLog",
  "ApiPlatformAuditLog",
];

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function decode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error("The staging connection URL contains invalid encoding.");
  }
}

function safeEqual(name, actual, expected) {
  if (actual !== expected) throw new Error(`${name} does not match the operator-provided staging identity.`);
}

function migrationDirectories() {
  return readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{14}_.+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

async function main() {
  if (required("LIFE_STAGING_CONFIRMATION") !== "STAGING-ONLY") {
    throw new Error("Set LIFE_STAGING_CONFIRMATION=STAGING-ONLY after selecting the Postgres-STAGING service and staging environment.");
  }

  const connectionString = required("LIFE_STAGING_DATABASE_URL");
  const expectedDatabase = required("LIFE_STAGING_EXPECTED_DATABASE");
  const expectedUser = required("LIFE_STAGING_EXPECTED_USER");
  const expectedSchema = required("LIFE_STAGING_EXPECTED_SCHEMA");

  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("LIFE_STAGING_DATABASE_URL is not a valid PostgreSQL URL.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("LIFE_STAGING_DATABASE_URL must use PostgreSQL.");
  }
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new Error("Refusing direct database access: use a local Railway SSH tunnel to Postgres-STAGING.");
  }
  safeEqual("Connection URL database", decode(url.pathname.replace(/^\/+/, "")), expectedDatabase);
  safeEqual("Connection URL user", decode(url.username), expectedUser);

  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5_000,
    query_timeout: 15_000,
  });
  let client;
  let transactionOpen = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN READ ONLY");
    transactionOpen = true;

    const identityResult = await client.query(`
      SELECT current_database() AS database_name,
        current_user AS database_user,
        current_schema() AS schema_name
    `);
    const identity = identityResult.rows[0];
    safeEqual("Connected database", identity.database_name, expectedDatabase);
    safeEqual("Connected database user", identity.database_user, expectedUser);
    safeEqual("Connected schema", identity.schema_name, expectedSchema);

    const tablesResult = await client.query(
      "SELECT table_name FROM unnest($1::text[]) AS t(table_name) WHERE to_regclass(format('public.%I', table_name)) IS NOT NULL",
      [baselineTables],
    );
    const presentTables = new Set(tablesResult.rows.map((row) => row.table_name));
    const missingTables = baselineTables.filter((table) => !presentTables.has(table));
    if (missingTables.length) {
      throw new Error(`Expected pre-migration API tables are missing: ${missingTables.join(", ")}.`);
    }

    const baselineCounts = {};
    for (const table of baselineTables) {
      const countResult = await client.query(`SELECT count(*)::text AS count FROM public."${table}"`);
      baselineCounts[table] = countResult.rows[0].count;
    }

    const orphanResult = await client.query(`
      SELECT
        (SELECT count(*) FROM "ApiAccountGrant" g
          LEFT JOIN "User" u ON u."id" = g."accountUserId"
          LEFT JOIN "User" gr ON gr."id" = g."grantedByUserId"
          LEFT JOIN "ApiProduct" p ON p."id" = g."productId"
          WHERE u."id" IS NULL OR gr."id" IS NULL OR p."id" IS NULL)::text AS grants,
        (SELECT count(*) FROM "ApiKey" k
          LEFT JOIN "User" u ON u."id" = k."ownerUserId"
          LEFT JOIN "User" c ON c."id" = k."createdByUserId"
          LEFT JOIN "ApiProduct" p ON p."id" = k."productId"
          LEFT JOIN "ApiAccountGrant" g ON g."id" = k."accountGrantId"
          WHERE u."id" IS NULL OR c."id" IS NULL OR p."id" IS NULL OR g."id" IS NULL
            OR g."accountUserId" <> k."ownerUserId" OR g."productId" <> k."productId")::text AS keys,
        (SELECT count(*) FROM "ApiKeyUsageWindow" w
          LEFT JOIN "ApiKey" k ON k."id" = w."apiKeyId"
          WHERE k."id" IS NULL)::text AS key_usage_windows,
        (SELECT count(*) FROM "ApiAccountUsageWindow" w
          LEFT JOIN "User" u ON u."id" = w."accountUserId"
          LEFT JOIN "ApiProduct" p ON p."id" = w."productId"
          WHERE u."id" IS NULL OR p."id" IS NULL)::text AS account_usage_windows,
        (SELECT count(*) FROM "ApiKeyAuditLog" a
          LEFT JOIN "ApiKey" k ON k."id" = a."apiKeyId"
          LEFT JOIN "User" u ON u."id" = a."actorUserId"
          WHERE k."id" IS NULL OR u."id" IS NULL)::text AS key_audit_logs,
        (SELECT count(*) FROM "ApiPlatformAuditLog" a
          LEFT JOIN "User" u ON u."id" = a."actorUserId"
          WHERE u."id" IS NULL)::text AS platform_audit_logs,
        (SELECT count(*) FROM "ApiProduct" p
          LEFT JOIN "User" u ON u."id" = p."developerUserId"
          WHERE p."developerUserId" IS NOT NULL AND u."id" IS NULL)::text AS product_owners
    `);
    const orphanCounts = Object.fromEntries(
      Object.entries(orphanResult.rows[0]).map(([key, value]) => [key, Number(value)]),
    );

    const ledgerTable = await client.query(`SELECT to_regclass('public."_prisma_migrations"') AS ledger`);
    if (!ledgerTable.rows[0].ledger) throw new Error("The staging database has no Prisma migration ledger.");
    const ledgerResult = await client.query(`
      SELECT migration_name, checksum, finished_at, rolled_back_at
      FROM public."_prisma_migrations"
      ORDER BY migration_name
    `);
    const ledgerByName = new Map();
    for (const row of ledgerResult.rows) {
      const rows = ledgerByName.get(row.migration_name) ?? [];
      rows.push(row);
      ledgerByName.set(row.migration_name, rows);
    }

    const predecessors = migrationDirectories().filter((name) => name < migrationName);
    const missingMigrations = [];
    const duplicateMigrations = [];
    const failedMigrations = [];
    const checksumMismatches = [];
    for (const name of predecessors) {
      const rows = ledgerByName.get(name) ?? [];
      if (rows.length === 0) {
        missingMigrations.push(name);
        continue;
      }
      if (rows.length !== 1) {
        duplicateMigrations.push(name);
        continue;
      }
      const row = rows[0];
      if (!row.finished_at || row.rolled_back_at) {
        failedMigrations.push(name);
        continue;
      }
      const sqlPath = path.join(migrationsRoot, name, "migration.sql");
      const expectedChecksum = createHash("sha256").update(readFileSync(sqlPath)).digest("hex");
      if (row.checksum !== expectedChecksum) checksumMismatches.push(name);
    }

    const targetRows = ledgerByName.get(migrationName) ?? [];
    const anyOrphans = Object.values(orphanCounts).some((count) => count !== 0);
    const ledgerReady = predecessors.length > 0
      && !missingMigrations.length
      && !duplicateMigrations.length
      && !failedMigrations.length
      && !checksumMismatches.length
      && targetRows.length === 0;

    console.log(JSON.stringify({
      result: anyOrphans || !ledgerReady ? "BLOCKED" : "READ_ONLY_PREFLIGHT_PASSED",
      database: identity.database_name,
      databaseUser: identity.database_user,
      schema: identity.schema_name,
      baselineCounts,
      orphanCounts,
      migrationLedger: {
        expectedPredecessors: predecessors.length,
        missing: missingMigrations,
        duplicates: duplicateMigrations,
        failedOrRolledBack: failedMigrations,
        checksumMismatches,
        targetMigrationRows: targetRows.length,
      },
      note: "Read-only preflight only. No migration or data mutation was performed.",
    }, null, 2));
    if (anyOrphans || !ledgerReady) process.exitCode = 2;
  } finally {
    if (client && transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch {
        process.exitCode = 1;
      }
    }
    client?.release();
    await pool.end();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "";
  const safePrefixes = [
    "LIFE_STAGING_",
    "Set LIFE_STAGING_CONFIRMATION",
    "Connection URL",
    "Connected ",
    "The staging database",
    "Expected pre-migration",
    "Refusing direct database",
  ];
  if (safePrefixes.some((prefix) => message.startsWith(prefix))) console.error(message);
  else console.error("Staging database preflight failed. Connection details are omitted; no migration or data mutation was performed.");
  process.exitCode = 1;
});
