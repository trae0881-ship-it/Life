import {
  computeKpBirthDataHmac,
  getKpBirthHmacKeyring,
} from "./kp-historical-kundali.ts";

type BackfillRecord = {
  id: string;
  dateOfBirth: string;
  exactBirthTime: string;
  timeZone: string;
  latitude: number;
  longitude: number;
};

type BackfillRepository = {
  listEligible(input: { afterId: string | null; take: number }): Promise<BackfillRecord[]>;
  hasConflictingHmac(input: {
    recordId: string;
    candidates: Array<{ hash: string; keyVersion: string }>;
  }): Promise<boolean>;
  storeHmacs(input: {
    recordId: string;
    current: { hash: string; keyVersion: string };
    candidates: Array<{ hash: string; keyVersion: string }>;
    actorUserId: string;
  }): Promise<boolean>;
};

export async function backfillKpHistoricalBirthDataHmac(
  repository: BackfillRepository,
  environment: NodeJS.ProcessEnv = process.env,
  batchSize = 100,
  dryRun = false,
  actorUserId?: string,
) {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) {
    throw new RangeError("HMAC backfill batch size must be from 1 through 500.");
  }
  if (!dryRun && !actorUserId) throw new Error("HMAC backfill requires a Super Admin audit actor.");
  const keyring = getKpBirthHmacKeyring(environment);
  let afterId: string | null = null;
  let scanned = 0;
  let ready = 0;
  let updated = 0;
  let conflicts = 0;

  while (true) {
    const records = await repository.listEligible({ afterId, take: batchSize });
    if (records.length === 0) break;
    for (const record of records) {
      scanned++;
      const exactBirthTime = record.exactBirthTime.length === 5
        ? `${record.exactBirthTime}:00`
        : record.exactBirthTime;
      const birthData = {
        dateOfBirth: record.dateOfBirth,
        exactBirthTime,
        timeZone: record.timeZone,
        latitude: record.latitude,
        longitude: record.longitude,
      };
      const candidates = keyring.keys.map(({ version, key }) => ({
        keyVersion: version,
        hash: computeKpBirthDataHmac(birthData, key, version),
      }));
      const current = candidates.find(({ keyVersion }) => keyVersion === keyring.currentVersion);
      if (!current) throw new Error("HMAC keyring lost its current version.");
      if (await repository.hasConflictingHmac({ recordId: record.id, candidates })) {
        conflicts++;
        continue;
      }
      ready++;
      if (!dryRun && actorUserId
        && await repository.storeHmacs({ recordId: record.id, current, candidates, actorUserId })) updated++;
    }
    afterId = records[records.length - 1].id;
    if (records.length < batchSize) break;
  }

  return { scanned, ready, updated, conflicts, dryRun };
}
