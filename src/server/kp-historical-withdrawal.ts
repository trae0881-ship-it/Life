type WithdrawalRecord = { id: string; consentVersion: string; dataset: string };
type WithdrawalRepository = {
  findRecord(recordId: string): Promise<WithdrawalRecord | null>;
  withdrawConsents(recordId: string, withdrawnAt: Date): Promise<void>;
  purgeRecord(recordId: string, withdrawnAt: Date): Promise<number>;
  purgeHmacAliases(recordId: string): Promise<void>;
  createAudit(recordId: string, actorUserId: string, consentVersion: string): Promise<void>;
};

export async function withdrawKpHistoricalKundali(
  repository: WithdrawalRepository,
  recordId: string,
  actorUserId: string,
  now = new Date(),
) {
  const record = await repository.findRecord(recordId);
  if (!record || record.dataset === "WITHDRAWN") return false;

  await repository.withdrawConsents(record.id, now);
  const updated = await repository.purgeRecord(record.id, now);
  if (updated !== 1) throw new Error("Historical Kundali withdrawal lost its pending update.");
  await repository.purgeHmacAliases(record.id);
  await repository.createAudit(record.id, actorUserId, record.consentVersion);
  return true;
}
