import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { getPrisma } from "./db.ts";
import {
  readKpPageSnapshot,
  type KpPageResult,
  type KpPageWindow,
} from "./kp-dashboard-pagination.ts";
import type {
  KpEventSubmissionRepository,
  KpEventSubmissionRecord,
} from "./kp-event-review.ts";

function mapDataset(dataset: "DEVELOPMENT" | "VALIDATION") {
  return dataset === "DEVELOPMENT" ? "development" as const : "validation" as const;
}

export const kpEventSubmissionRepository: KpEventSubmissionRepository = {
  async createPending(input) {
    try {
      return await getPrisma().$transaction(async (transaction) => {
        const submission = await transaction.kpEventSubmission.create({
          data: {
            dataset: input.dataset === "development" ? "DEVELOPMENT" : "VALIDATION",
            eventId: input.event.eventId,
            profileId: input.event.profileId,
            payload: input.event as Prisma.InputJsonValue,
            payloadSha256: input.payloadSha256,
            birthEvidenceMetadata: input.birthEvidenceMetadata as Prisma.InputJsonValue,
            eventEvidenceMetadata: input.eventEvidenceMetadata as Prisma.InputJsonValue,
            birthEvidenceChecksum: input.birthEvidenceChecksum,
            eventEvidenceChecksum: input.eventEvidenceChecksum,
            submittedByUserId: input.submittedByUserId,
            submittedAt: input.submittedAt,
            reviewRequestedAt: input.reviewRequestedAt,
          },
        });
        await transaction.kpEventReviewAudit.create({
          data: {
            submissionId: submission.id,
            actorUserId: input.submittedByUserId,
            action: "SUBMITTED",
            details: {
              dataset: input.dataset,
              eventId: input.event.eventId,
              profileId: input.event.profileId,
              payloadSha256: input.payloadSha256,
              birthEvidenceChecksum: input.birthEvidenceChecksum,
              eventEvidenceChecksum: input.eventEvidenceChecksum,
            },
            createdAt: input.submittedAt,
          },
        });
        return {
          ...submission,
          dataset: mapDataset(submission.dataset),
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    }
  },
  async listPending() {
    const records = await getPrisma().kpEventSubmission.findMany({
      where: { status: "PENDING" },
      orderBy: [{ reviewRequestedAt: "asc" }, { id: "asc" }],
    });
    return records.map((record) => ({ ...record, dataset: mapDataset(record.dataset) }));
  },
  listPendingPage(window) {
    return listPendingKpEventSubmissionPage(window);
  },
  async listRecentAudit() {
    return getPrisma().kpEventReviewAudit.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });
  },
  listRecentAuditPage(window) {
    return listRecentKpEventReviewAuditPage(window);
  },
  async listApproved() {
    const records = await getPrisma().kpEventSubmission.findMany({
      where: { status: "APPROVED" },
      orderBy: [{ dataset: "asc" }, { submittedAt: "asc" }, { id: "asc" }],
    });
    return records.map((record) => ({ ...record, dataset: mapDataset(record.dataset) }));
  },
  async listActiveEventIds(dataset) {
    const records = await getPrisma().kpEventSubmission.findMany({
      where: {
        dataset: dataset === "development" ? "DEVELOPMENT" : "VALIDATION",
        status: { in: ["PENDING", "APPROVED"] },
      },
      select: { eventId: true },
    });
    return records.map((record) => record.eventId);
  },
  async findSubmission(id) {
    const record = await getPrisma().kpEventSubmission.findUnique({ where: { id } });
    return record ? { ...record, dataset: mapDataset(record.dataset) } : null;
  },
  async transitionPending(input) {
    return getPrisma().$transaction(async (transaction) => {
      const transition = await transaction.kpEventSubmission.updateMany({
        where: {
          id: input.id,
          status: "PENDING",
          submittedByUserId: { not: input.reviewedByUserId },
        },
        data: {
          status: input.action,
          reviewedByUserId: input.reviewedByUserId,
          reviewedAt: input.reviewedAt,
          birthReviewNotes: input.birthReviewNotes,
          eventReviewNotes: input.eventReviewNotes,
          approvedEvent: input.approvedEvent
            ? input.approvedEvent as Prisma.InputJsonValue
            : Prisma.DbNull,
        },
      });
      if (transition.count !== 1) return false;
      await transaction.kpEventReviewAudit.create({
        data: {
          submissionId: input.id,
          actorUserId: input.reviewedByUserId,
          action: input.action,
          details: {
            payloadSha256: input.payloadSha256,
            birthEvidenceChecksum: input.birthEvidenceChecksum,
            eventEvidenceChecksum: input.eventEvidenceChecksum,
            birthReviewNotes: input.birthReviewNotes,
            eventReviewNotes: input.eventReviewNotes,
          },
          createdAt: input.reviewedAt,
        },
      });
      return true;
    });
  },
};

export async function listPendingKpEventSubmissions(): Promise<KpEventSubmissionRecord[]> {
  return kpEventSubmissionRepository.listPending();
}

export async function listPendingKpEventSubmissionPage(
  window: KpPageWindow,
  prisma: PrismaClient = getPrisma(),
): Promise<KpPageResult<KpEventSubmissionRecord>> {
  const where = { status: "PENDING" as const };
  const result = await readKpPageSnapshot<Prisma.TransactionClient, Awaited<ReturnType<typeof prisma.kpEventSubmission.findMany>>[number]>(
    (operation, options) => prisma.$transaction(operation, options),
    window,
    {
      count: (transaction) => transaction.kpEventSubmission.count({ where }),
      findMany: (transaction, page) => transaction.kpEventSubmission.findMany({
        where,
        orderBy: [{ reviewRequestedAt: "asc" }, { id: "asc" }],
        skip: page.skip,
        take: page.take,
      }),
    },
  );
  return {
    ...result,
    items: result.items.map((record) => ({ ...record, dataset: mapDataset(record.dataset) })),
  };
}

export async function listRecentKpEventReviewAuditPage(
  window: KpPageWindow,
  prisma: PrismaClient = getPrisma(),
): Promise<KpPageResult<Awaited<ReturnType<typeof prisma.kpEventReviewAudit.findMany>>[number]>> {
  return readKpPageSnapshot<Prisma.TransactionClient, Awaited<ReturnType<typeof prisma.kpEventReviewAudit.findMany>>[number]>(
    (operation, options) => prisma.$transaction(operation, options),
    window,
    {
      count: (transaction) => transaction.kpEventReviewAudit.count(),
      findMany: (transaction, page) => transaction.kpEventReviewAudit.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: page.skip,
        take: page.take,
      }),
    },
  );
}
