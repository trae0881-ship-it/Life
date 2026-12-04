import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";
import { createKpHistoricalBirthDataHmacBackfillRepository } from "../src/server/kp-historical-hmac-backfill-database.ts";

const mode = process.argv[2];
if (mode !== "--dry-run" && mode !== "--apply") {
  throw new Error("Choose --dry-run or --apply.");
}

if (process.env.KP_HMAC_BACKFILL_TARGET !== "isolated-staging") {
  throw new Error("HMAC backfill is restricted to an explicitly identified isolated staging database.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const databaseUrl = new URL(process.env.DATABASE_URL);
const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\/+/, ""));
if (/railway|production|prod/i.test(`${databaseUrl.hostname}/${databaseName}`)
  || !/(?:^|[_-])(?:test|staging)(?:[_-]|$)/i.test(databaseName)) {
  throw new Error("Refusing HMAC backfill: the target must be an isolated non-production database.");
}
if (mode === "--apply" && process.env.KP_HMAC_BACKFILL_CONFIRM !== databaseName) {
  throw new Error("For --apply, set KP_HMAC_BACKFILL_CONFIRM to the exact isolated database name.");
}
if (mode === "--apply" && !process.env.KP_HMAC_BACKFILL_ACTOR_USER_ID) {
  throw new Error("For --apply, set KP_HMAC_BACKFILL_ACTOR_USER_ID to an existing Super Admin user ID for audit.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 5_000 }),
});
try {
  const result = await createKpHistoricalBirthDataHmacBackfillRepository(prisma, process.env, {
    batchSize: 100,
    dryRun: mode === "--dry-run",
    actorUserId: process.env.KP_HMAC_BACKFILL_ACTOR_USER_ID,
  });
  console.log(JSON.stringify({ target: databaseName, ...result }));
} finally {
  await prisma.$disconnect();
}
