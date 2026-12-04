import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { getPrisma } from "./db.ts";
import {
  readKpPageSnapshot,
  type KpPageResult,
  type KpPageWindow,
} from "./kp-dashboard-pagination.ts";
import type {
  KpReferenceSubmissionRepository,
} from "./kp-reference-review.ts";

export const kpReferenceSubmissionRepository: KpReferenceSubmissionRepository = {
  async createPending(input) {
    try {
      return await getPrisma().$transaction(async (transaction) => {
        const submission = await transaction.kpReferenceSubmission.create({
          data: {
            profileId: input.profileId,
            payload: input.payload as Prisma.InputJsonValue,
            payloadSha256: input.payloadSha256,
            sourceMetadata: input.sourceMetadata as Prisma.InputJsonValue,
            sourceEvidenceChecksum: input.sourceEvidenceChecksum,
            submittedByUserId: input.submittedByUserId,
            submittedAt: input.submittedAt,
            reviewRequestedAt: input.reviewRequestedAt,
          },
        });
        await transaction.kpReferenceReviewAudit.create({
          data: {
            submissionId: submission.id,
            actorUserId: input.submittedByUserId,
            action: "SUBMITTED",
            details: {
              profileId: input.profileId,
              payloadSha256: input.payloadSha256,
              sourceEvidenceChecksum: input.sourceEvidenceChecksum,
            },
            createdAt: input.submittedAt,
          },
        });
        return submission;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    }
  },
  async listPending() {
    return getPrisma().kpReferenceSubmission.findMany({
      where: { status: "PENDING" },
      orderBy: [{ reviewRequestedAt: "asc" }, { id: "asc" }],
    });
  },
  listPendingPage(window) {
    return listPendingKpReferenceSubmissionPage(window);
  },
  async listRecentAudit() {
    return getPrisma().kpReferenceReviewAudit.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });
  },
  listRecentAuditPage(window) {
    return listRecentKpReferenceReviewAuditPage(window);
  },
  async findSubmission(id) {
    return getPrisma().kpReferenceSubmission.findUnique({ where: { id } });
  },
  async transitionPending(input) {
    return getPrisma().$transaction(async (transaction) => {
      const transition = await transaction.kpReferenceSubmission.updateMany({
        where: {
          id: input.id,
          status: "PENDING",
          submittedByUserId: { not: input.reviewedByUserId },
        },
        data: {
          status: input.action,
          reviewedByUserId: input.reviewedByUserId,
          reviewedAt: input.reviewedAt,
          reviewNotes: input.reviewNotes,
          approvedFixture: input.approvedFixture
            ? input.approvedFixture as Prisma.InputJsonValue
            : Prisma.DbNull,
        },
      });
      if (transition.count !== 1) return false;
      await transaction.kpReferenceReviewAudit.create({
        data: {
          submissionId: input.id,
          actorUserId: input.reviewedByUserId,
          action: input.action,
          details: {
            payloadSha256: input.payloadSha256,
            sourceEvidenceChecksum: input.sourceEvidenceChecksum,
            notes: input.reviewNotes,
          },
          createdAt: input.reviewedAt,
        },
      });
      return true;
    });
  },
};

export function listPendingKpReferenceSubmissions() {
  return kpReferenceSubmissionRepository.listPending();
}

export async function listPendingKpReferenceSubmissionPage(
  window: KpPageWindow,
  prisma: PrismaClient = getPrisma(),
): Promise<KpPageResult<Awaited<ReturnType<typeof prisma.kpReferenceSubmission.findMany>>[number]>> {
  const where = { status: "PENDING" as const };
  return readKpPageSnapshot<Prisma.TransactionClient, Awaited<ReturnType<typeof prisma.kpReferenceSubmission.findMany>>[number]>(
    (operation, options) => prisma.$transaction(operation, options),
    window,
    {
      count: (transaction) => transaction.kpReferenceSubmission.count({ where }),
      findMany: (transaction, page) => transaction.kpReferenceSubmission.findMany({
        where,
        orderBy: [{ reviewRequestedAt: "asc" }, { id: "asc" }],
        skip: page.skip,
        take: page.take,
      }),
    },
  );
}

export async function listRecentKpReferenceReviewAuditPage(
  window: KpPageWindow,
  prisma: PrismaClient = getPrisma(),
): Promise<KpPageResult<Awaited<ReturnType<typeof prisma.kpReferenceReviewAudit.findMany>>[number]>> {
  return readKpPageSnapshot<Prisma.TransactionClient, Awaited<ReturnType<typeof prisma.kpReferenceReviewAudit.findMany>>[number]>(
    (operation, options) => prisma.$transaction(operation, options),
    window,
    {
      count: (transaction) => transaction.kpReferenceReviewAudit.count(),
      findMany: (transaction, page) => transaction.kpReferenceReviewAudit.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: page.skip,
        take: page.take,
      }),
    },
  );
}
