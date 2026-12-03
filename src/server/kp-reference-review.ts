import { createHash } from "node:crypto";
import {
  markKpReferenceVerified,
  parseKpReferenceImport,
  type KpReferenceFixture,
} from "../calculation/kp-benchmark.ts";

export type KpReferenceSubmissionStatus = "PENDING" | "APPROVED" | "REJECTED";
export type KpReferenceSubmissionAction = "APPROVED" | "REJECTED";

export type KpReferenceSubmissionRecord = {
  id: string;
  profileId: string;
  payload: unknown;
  payloadSha256: string;
  sourceMetadata: unknown;
  sourceEvidenceChecksum: string;
  status: KpReferenceSubmissionStatus;
  submittedByUserId: string;
  submittedAt: Date;
  reviewRequestedAt: Date;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  reviewNotes: string | null;
};

export type KpReferenceReviewAuditRecord = {
  id: string;
  submissionId: string;
  actorUserId: string;
  action: "SUBMITTED" | "APPROVED" | "REJECTED";
  details: unknown;
  createdAt: Date;
};

export type KpReferenceSubmissionRepository = {
  createPending(input: {
    profileId: string;
    payload: KpReferenceFixture;
    payloadSha256: string;
    sourceMetadata: Record<string, unknown>;
    sourceEvidenceChecksum: string;
    submittedByUserId: string;
    submittedAt: Date;
    reviewRequestedAt: Date;
  }): Promise<KpReferenceSubmissionRecord | null>;
  listPending(): Promise<KpReferenceSubmissionRecord[]>;
  listRecentAudit(): Promise<KpReferenceReviewAuditRecord[]>;
  findSubmission(id: string): Promise<KpReferenceSubmissionRecord | null>;
  transitionPending(input: {
    id: string;
    submittedByUserId: string;
    reviewedByUserId: string;
    action: KpReferenceSubmissionAction;
    reviewedAt: Date;
    reviewNotes: string;
    approvedFixture: KpReferenceFixture | null;
    payloadSha256: string;
    sourceEvidenceChecksum: string;
  }): Promise<boolean>;
};

export class KpReferenceSubmissionInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KpReferenceSubmissionInputError";
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, canonicalize(item)]));
  }
  return value;
}

export function kpReferencePayloadSha256(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex");
}

function sourceMetadata(fixture: KpReferenceFixture): Record<string, unknown> {
  return {
    software: fixture.reference.software,
    version: fixture.reference.version,
    calculationDate: fixture.reference.calculationDate,
    ayanamsa: fixture.reference.ayanamsa,
    houseSystem: fixture.reference.houseSystem,
    nodeConfiguration: fixture.reference.nodeConfiguration,
    longitudePrecision: fixture.reference.longitudePrecision,
    datePrecision: fixture.reference.datePrecision,
    sourceEvidence: fixture.reference.sourceEvidence,
  };
}

export function createKpReferenceSubmission(
  repository: KpReferenceSubmissionRepository,
  fixture: KpReferenceFixture,
  submittedByUserId: string,
  now = new Date(),
) {
  const checksum = fixture.reference.sourceEvidence.sha256;
  if (!checksum || !/^[a-f0-9]{64}$/i.test(checksum)) {
    throw new KpReferenceSubmissionInputError("A SHA-256 checksum of the cited source evidence is required before review submission.");
  }
  return repository.createPending({
    profileId: fixture.profileId,
    payload: fixture,
    payloadSha256: kpReferencePayloadSha256(fixture),
    sourceMetadata: sourceMetadata(fixture),
    sourceEvidenceChecksum: checksum.toLowerCase(),
    submittedByUserId,
    submittedAt: now,
    reviewRequestedAt: now,
  });
}

export async function decideKpReferenceSubmission(
  repository: KpReferenceSubmissionRepository,
  input: {
    submissionId: string;
    reviewerUserId: string;
    action: KpReferenceSubmissionAction;
    notes: string;
    now?: Date;
  },
) {
  const notes = input.notes.trim();
  if (!input.submissionId.trim() || !notes || notes.length > 2000) {
    throw new KpReferenceSubmissionInputError("A submission ID and review notes of 1–2,000 characters are required.");
  }
  const submission = await repository.findSubmission(input.submissionId);
  if (!submission) return { status: "NOT_FOUND" as const };
  if (submission.submittedByUserId === input.reviewerUserId) return { status: "SUBMITTER_CANNOT_REVIEW" as const };
  if (submission.status !== "PENDING") return { status: "ALREADY_DECIDED" as const };

  if (kpReferencePayloadSha256(submission.payload) !== submission.payloadSha256) {
    throw new KpReferenceSubmissionInputError("The submitted reference payload checksum does not match the stored payload.");
  }
  const fixture = parseKpReferenceImport(JSON.stringify([submission.payload]), "json")[0];
  if (fixture.reference.sourceEvidence.sha256?.toLowerCase() !== submission.sourceEvidenceChecksum) {
    throw new KpReferenceSubmissionInputError("The source-evidence checksum does not match the immutable submitted metadata.");
  }
  const reviewedAt = input.now ?? new Date();
  const approvedFixture = input.action === "APPROVED"
    ? markKpReferenceVerified(fixture, {
      reviewer: input.reviewerUserId,
      reviewedAt: reviewedAt.toISOString(),
      notes,
    })
    : null;
  const transitioned = await repository.transitionPending({
    id: submission.id,
    submittedByUserId: submission.submittedByUserId,
    reviewedByUserId: input.reviewerUserId,
    action: input.action,
    reviewedAt,
    reviewNotes: notes,
    approvedFixture,
    payloadSha256: submission.payloadSha256,
    sourceEvidenceChecksum: submission.sourceEvidenceChecksum,
  });
  if (!transitioned) return { status: "ALREADY_DECIDED" as const };
  return input.action === "APPROVED"
    ? {
      status: "APPROVED" as const,
      submission,
      verifiedFixture: approvedFixture!,
      reviewedByUserId: input.reviewerUserId,
      reviewedAt,
    }
    : {
      status: "REJECTED" as const,
      submission,
      reviewedByUserId: input.reviewerUserId,
      reviewedAt,
    };
}
