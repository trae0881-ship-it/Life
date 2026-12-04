import type { PrismaClient } from "../../generated/prisma/client.ts";
import { backfillKpHistoricalBirthDataHmac } from "./kp-historical-hmac-backfill.ts";

export function createKpHistoricalBirthDataHmacBackfillRepository(
  prisma: PrismaClient,
  environment: NodeJS.ProcessEnv = process.env,
  options: { batchSize?: number; dryRun?: boolean; actorUserId?: string } = {},
) {
  const { batchSize = 100, dryRun = false, actorUserId } = options;
  return backfillKpHistoricalBirthDataHmac({
    async listEligible({ afterId, take }) {
      const records = await prisma.kpHistoricalKundaliRecord.findMany({
        where: {
          dataset: { not: "WITHDRAWN" },
          birthDataSha256: { not: null },
          dateOfBirth: { not: null },
          exactBirthTime: { not: null },
          timeZone: { not: null },
          latitude: { not: null },
          longitude: { not: null },
          ...(afterId ? { id: { gt: afterId } } : {}),
        },
        select: {
          id: true,
          dateOfBirth: true,
          exactBirthTime: true,
          timeZone: true,
          latitude: true,
          longitude: true,
        },
        orderBy: { id: "asc" },
        take,
      });
      return records.filter((record): record is typeof record & {
        dateOfBirth: string;
        exactBirthTime: string;
        timeZone: string;
        latitude: number;
        longitude: number;
      } => record.dateOfBirth !== null
        && record.exactBirthTime !== null
        && record.timeZone !== null
        && record.latitude !== null
        && record.longitude !== null);
    },
    async hasConflictingHmac({ recordId, candidates }) {
      const where = {
        OR: candidates.map(({ hash, keyVersion }) => ({ hash, keyVersion })),
      };
      const [alias, record] = await Promise.all([
        prisma.kpHistoricalKundaliBirthDataHmac.findFirst({
          where: { ...where, recordId: { not: recordId } },
          select: { id: true },
        }),
        prisma.kpHistoricalKundaliRecord.findFirst({
          where: {
            id: { not: recordId },
            OR: candidates.map(({ hash, keyVersion }) => ({
              birthDataHmac: hash,
              birthDataHmacKeyVersion: keyVersion,
            })),
          },
          select: { id: true },
        }),
      ]);
      return Boolean(alias || record);
    },
    async storeHmacs({ recordId, current, candidates, actorUserId: auditActorUserId }) {
      try {
        return await prisma.$transaction(async (transaction) => {
          const record = await transaction.kpHistoricalKundaliRecord.findUnique({
            where: { id: recordId },
            select: { dataset: true, birthDataHmac: true },
          });
          if (!record || record.dataset === "WITHDRAWN") return false;
          let changed = false;
          if (record.birthDataHmac === null) {
            const updated = await transaction.kpHistoricalKundaliRecord.updateMany({
              where: { id: recordId, dataset: { not: "WITHDRAWN" }, birthDataHmac: null },
              data: {
              birthDataHmac: current.hash,
              birthDataHmacKeyVersion: current.keyVersion,
              },
            });
            if (updated.count !== 1) return false;
            changed = true;
          }
          const existingAliases = await transaction.kpHistoricalKundaliBirthDataHmac.findMany({
            where: {
              recordId,
              OR: candidates.map(({ hash, keyVersion }) => ({ hash, keyVersion })),
            },
            select: { hash: true, keyVersion: true },
          });
          const existingKeys = new Set(existingAliases.map(({ hash, keyVersion }) => `${keyVersion}:${hash}`));
          const missingAliases = candidates.filter(({ hash, keyVersion }) => !existingKeys.has(`${keyVersion}:${hash}`));
          if (missingAliases.length) {
            await transaction.kpHistoricalKundaliBirthDataHmac.createMany({
              data: missingAliases.map(({ hash, keyVersion }) => ({
              recordId,
              hash,
              keyVersion,
              })),
            });
            changed = true;
          }
          if (changed) {
            await transaction.kpHistoricalKundaliAuditLog.create({
              data: {
                recordId,
                actorUserId: auditActorUserId,
                action: "HMAC_BACKFILLED",
                details: {
                  birthDataHmacBackfilled: true,
                  keyVersions: candidates.map(({ keyVersion }) => keyVersion),
                },
              },
            });
          }
          return changed;
        });
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "P2002") return false;
        throw error;
      }
    },
  }, environment, batchSize, dryRun, actorUserId);
}
