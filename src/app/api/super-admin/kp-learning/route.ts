import { Prisma } from "../../../../../generated/prisma/client.ts";
import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { getPrisma } from "@/server/db";
import { isSameOriginMutation, jsonError, readJson } from "@/server/http";
import { checkRateLimit, requestRateLimitKey } from "@/server/rate-limit";
import {
  handleSuperAdminKpLearning,
} from "@/server/super-admin-kp-learning-handler";
import {
  verifyKpHistoricalConsentEvidence,
  type KpHistoricalKundaliCreate,
} from "@/server/kp-historical-kundali";
import { withdrawKpHistoricalKundali } from "@/server/kp-historical-withdrawal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const recordSummarySelect = {
  id: true,
  recordId: true,
  personReferenceId: true,
  dateOfBirth: true,
  exactBirthTime: true,
  birthCity: true,
  birthTimeAccuracy: true,
  dataset: true,
  submittedByUserId: true,
  submittedAt: true,
  reviewedByUserId: true,
  reviewedAt: true,
  reviewNotes: true,
  engineVersion: true,
  calculatedAt: true,
} as const;

async function persistRecords(records: KpHistoricalKundaliCreate[], submitterUserId: string) {
  const prisma = getPrisma();
  await prisma.$transaction(async (transaction) => {
    for (const record of records) {
      const [duplicateAlias, duplicateLegacy] = await Promise.all([
        transaction.kpHistoricalKundaliBirthDataHmac.findFirst({
          where: {
            OR: record.birthDataHmacCandidates.map(({ hash, keyVersion }) => ({
              hash,
              keyVersion,
            })),
          },
          select: { id: true },
        }),
        transaction.kpHistoricalKundaliRecord.findFirst({
          where: {
            birthDataSha256: record.legacyBirthDataSha256,
          },
          select: { id: true },
        }),
      ]);
      if (duplicateAlias || duplicateLegacy) {
        const error = new Error("Duplicate historical birth data.");
        Object.assign(error, { code: "P2002" });
        throw error;
      }

      const {
        birthDataHmacCandidates: _birthDataHmacCandidates,
        legacyBirthDataSha256: _legacyBirthDataSha256,
        consentEvidence: _consentEvidence,
        ...recordData
      } = record;
      const created = await transaction.kpHistoricalKundaliRecord.create({
        data: {
          ...recordData,
          dataset: "PENDING_REVIEW",
          submittedByUserId: submitterUserId,
          submittedAt: record.consentedAt,
          consentEvidenceReviewed: false,
          calculatedChart: record.calculatedChart as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      await transaction.kpHistoricalKundaliBirthDataHmac.createMany({
        data: record.birthDataHmacCandidates.map(({ hash, keyVersion }) => ({
          recordId: created.id,
          hash,
          keyVersion,
        })),
      });
      for (const consent of record.consentEvidence) {
        await transaction.kpHistoricalKundaliConsentEvidence.create({
          data: { ...consent, recordId: created.id },
        });
      }
      await transaction.kpHistoricalKundaliAuditLog.create({
        data: {
          recordId: created.id,
          actorUserId: submitterUserId,
          action: "CREATED",
          details: {
            dataset: "PENDING_REVIEW",
            consentVersion: record.consentVersion,
          },
        },
      });
    }
  });
}

const dependencies = () => {
  return {
    authorize: requireRole,
    readBody: (request: Request) => readJson(request, 1_000_000),
    async list({ skip, take, dataset }: { skip: number; take: number; dataset?: "PENDING_REVIEW" | "DEVELOPMENT" | "VALIDATION" | "REJECTED" | "WITHDRAWN" }) {
      const prisma = getPrisma();
      const where = dataset ? { dataset } : {};
      return prisma.$transaction(async (transaction) => {
        const totalItems = await transaction.kpHistoricalKundaliRecord.count({ where });
        const items = skip >= totalItems
          ? []
          : await transaction.kpHistoricalKundaliRecord.findMany({
            where,
            select: recordSummarySelect,
            orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
            skip,
            take,
          });
        return { items, totalItems };
      }, { isolationLevel: "RepeatableRead" });
    },
    async get(recordId: string) {
      const prisma = getPrisma();
      const record = await prisma.kpHistoricalKundaliRecord.findUnique({
        where: { recordId },
        include: {
          consents: {
            select: {
              id: true,
              consentType: true,
              disclosureVersion: true,
              disclosureText: true,
              disclosureSha256: true,
              affirmativeAction: true,
              consentedAt: true,
              attestingPersonReferenceId: true,
              evidenceSource: true,
              evidenceReference: true,
              status: true,
              withdrawnAt: true,
            },
            orderBy: { consentType: "asc" },
          },
        },
      });
      if (!record) return null;
      const {
        birthDataSha256: _birthDataSha256,
        birthDataHmac: _birthDataHmac,
        birthDataHmacKeyVersion: _birthDataHmacKeyVersion,
        ...visibleRecord
      } = record;
      const audit = await prisma.kpHistoricalKundaliAuditLog.findMany({
        where: { recordId: record.id },
        select: { action: true, actorUserId: true, createdAt: true, details: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      return { ...visibleRecord, audit };
    },
    async counts() {
      const prisma = getPrisma();
      const groups = await prisma.kpHistoricalKundaliRecord.groupBy({
        by: ["dataset"],
        _count: { _all: true },
      });
      return {
        PENDING_REVIEW: 0,
        DEVELOPMENT: 0,
        VALIDATION: 0,
        REJECTED: 0,
        WITHDRAWN: 0,
        ...Object.fromEntries(groups.map((group) => [group.dataset, group._count._all])),
      };
    },
    async create(record: KpHistoricalKundaliCreate, submitterUserId: string) {
      await persistRecords([record], submitterUserId);
    },
    async createMany(records: KpHistoricalKundaliCreate[], submitterUserId: string) {
      await persistRecords(records, submitterUserId);
    },
    async review(input: {
      recordId: string;
      reviewerUserId: string;
      decision: "APPROVED" | "REJECTED";
      targetDataset?: "DEVELOPMENT" | "VALIDATION";
      notes: string;
      consentEvidenceReviewed: boolean;
    }) {
      const prisma = getPrisma();
      return prisma.$transaction(async (transaction) => {
        const record = await transaction.kpHistoricalKundaliRecord.findUnique({
          where: { recordId: input.recordId },
          select: {
            id: true,
            dataset: true,
            submittedByUserId: true,
            personReferenceId: true,
            consentStorage: true,
            consentResearch: true,
            consents: {
              select: {
                consentType: true,
                disclosureVersion: true,
                disclosureText: true,
                disclosureSha256: true,
                affirmativeAction: true,
                attestingPersonReferenceId: true,
                evidenceSource: true,
                evidenceReference: true,
                status: true,
                withdrawnAt: true,
              },
            },
          },
        });
        if (!record) return "NOT_FOUND" as const;
        if (record.submittedByUserId === input.reviewerUserId) return "SUBMITTER_CANNOT_REVIEW" as const;
        if (record.dataset !== "PENDING_REVIEW") return "ALREADY_DECIDED" as const;
        const personReferenceId = record.personReferenceId;
        const hasValidConsentEvidence = record.consentStorage
          && record.consentResearch
          && record.consents.length === 2
          && personReferenceId !== null
          && record.consents.every((consent) => personReferenceId !== null
            && verifyKpHistoricalConsentEvidence(consent, personReferenceId))
          && new Set(record.consents.map((consent) => consent.consentType)).size === 2;
        if (input.decision === "APPROVED" && (!hasValidConsentEvidence || !input.consentEvidenceReviewed)) {
          return "ALREADY_DECIDED" as const;
        }
        const updated = await transaction.kpHistoricalKundaliRecord.updateMany({
          where: {
            id: record.id,
            dataset: "PENDING_REVIEW",
            submittedByUserId: { not: input.reviewerUserId },
            consentStorage: true,
            consentResearch: true,
          },
          data: {
            dataset: input.decision === "APPROVED" ? input.targetDataset! : "REJECTED",
            reviewedByUserId: input.reviewerUserId,
            reviewedAt: new Date(),
            reviewNotes: input.notes,
            consentEvidenceReviewed: input.consentEvidenceReviewed,
          },
        });
        if (updated.count !== 1) return "ALREADY_DECIDED" as const;
        await transaction.kpHistoricalKundaliAuditLog.create({
          data: {
            recordId: record.id,
            actorUserId: input.reviewerUserId,
            action: input.decision,
            details: { dataset: input.decision === "APPROVED" ? input.targetDataset : "REJECTED" },
          },
        });
        return "UPDATED" as const;
      });
    },
    async withdraw(recordId: string, actorUserId: string) {
      const prisma = getPrisma();
      return prisma.$transaction((transaction) => withdrawKpHistoricalKundali({
        async findRecord(id) {
          return transaction.kpHistoricalKundaliRecord.findUnique({
            where: { recordId: id },
            select: { id: true, consentVersion: true, dataset: true },
          });
        },
        async withdrawConsents(id, withdrawnAt) {
          await transaction.kpHistoricalKundaliConsentEvidence.updateMany({
            where: { recordId: id, status: "GRANTED" },
            data: {
              status: "WITHDRAWN",
              withdrawnAt,
              attestingPersonReferenceId: null,
              evidenceReference: null,
            },
          });
        },
        async purgeRecord(id, withdrawnAt) {
          const updated = await transaction.kpHistoricalKundaliRecord.updateMany({
            where: { id, dataset: { not: "WITHDRAWN" } },
            data: {
              recordId: null,
              personReferenceId: null,
              birthDataSha256: null,
              birthDataHmac: null,
              birthDataHmacKeyVersion: null,
              dateOfBirth: null,
              exactBirthTime: null,
              birthCity: null,
              latitude: null,
              longitude: null,
              timeZone: null,
              birthTimeAccuracy: null,
              birthTimeSource: null,
              gender: null,
              ayanamsa: null,
              calculatedChart: Prisma.DbNull,
              engineVersion: null,
              calculatedAt: null,
              reviewNotes: null,
              consentStorage: false,
              consentResearch: false,
              consentEvidenceReviewed: false,
              consentWithdrawnAt: withdrawnAt,
              dataset: "WITHDRAWN",
            },
          });
          return updated.count;
        },
        async purgeHmacAliases(id) {
          await transaction.kpHistoricalKundaliBirthDataHmac.deleteMany({ where: { recordId: id } });
        },
        async createAudit(id, actorUserId, consentVersion) {
          await transaction.kpHistoricalKundaliAuditLog.create({
            data: {
              recordId: id,
              actorUserId,
              action: "CONSENT_WITHDRAWN",
              details: { consentVersion, birthDataAndChartPurged: true },
            },
          });
        },
      }, recordId, actorUserId));
    },
  };
};

async function handle(request: NextRequest) {
  try {
    return await handleSuperAdminKpLearning(request, dependencies());
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error && error.code === "P2002"
      ? "DUPLICATE_RECORD"
      : "KP_LEARNING_UNAVAILABLE";
    if (code === "KP_LEARNING_UNAVAILABLE") {
      console.error("KP Learning API failed.", {
        errorType: error instanceof Error ? error.constructor.name : "UnknownError",
      });
    }
    return jsonError(
      code === "DUPLICATE_RECORD"
        ? "A record with this pseudonymous reference or birth data already exists."
        : "The historical Kundali operation could not be completed.",
      code === "DUPLICATE_RECORD" ? 409 : 503,
      code,
    );
  }
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin is not allowed.", 403, "INVALID_ORIGIN");
  const rate = checkRateLimit(`kp-learning:${requestRateLimitKey(request)}`, 10, 60_000);
  if (!rate.allowed) return jsonError("KP Learning changes are limited to ten requests per minute.", 429, "RATE_LIMITED");
  return handle(request);
}
