import {
  markKpBirthDataVerified,
  markKpEventVerified,
  parseKpEventImport,
  validateStoredKpEventDataset,
  type KpEventDataset,
  type KpHistoricalEvent,
  type KpHistoricalEventDataset,
} from "../calculation/kp-backtest.ts";
import { sha256CanonicalJson } from "./kp-evidence-hash.ts";
import type { KpPageResult, KpPageWindow } from "./kp-dashboard-pagination.ts";

export type KpEventSubmissionStatus = "PENDING" | "APPROVED" | "REJECTED";
export type KpEventReviewAction = "APPROVED" | "REJECTED";

export type KpEventSubmissionRecord = {
  id: string;
  dataset: KpEventDataset;
  eventId: string;
  profileId: string;
  payload: unknown;
  payloadSha256: string;
  birthEvidenceMetadata: unknown;
  eventEvidenceMetadata: unknown;
  birthEvidenceChecksum: string;
  eventEvidenceChecksum: string;
  status: KpEventSubmissionStatus;
  submittedByUserId: string;
  submittedAt: Date;
  reviewRequestedAt: Date;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  birthReviewNotes: string | null;
  eventReviewNotes: string | null;
  approvedEvent: unknown | null;
};

export type KpEventReviewAuditRecord = {
  id: string;
  submissionId: string;
  actorUserId: string;
  action: "SUBMITTED" | "APPROVED" | "REJECTED";
  details: unknown;
  createdAt: Date;
};

export type KpEventSubmissionRepository = {
  createPending(input: {
    dataset: KpEventDataset;
    event: KpHistoricalEvent;
    payloadSha256: string;
    birthEvidenceMetadata: Record<string, unknown>;
    eventEvidenceMetadata: Record<string, unknown>;
    birthEvidenceChecksum: string;
    eventEvidenceChecksum: string;
    submittedByUserId: string;
    submittedAt: Date;
    reviewRequestedAt: Date;
  }): Promise<KpEventSubmissionRecord | null>;
  listPending(): Promise<KpEventSubmissionRecord[]>;
  listPendingPage(window: KpPageWindow): Promise<KpPageResult<KpEventSubmissionRecord>>;
  listRecentAudit(): Promise<KpEventReviewAuditRecord[]>;
  listRecentAuditPage(window: KpPageWindow): Promise<KpPageResult<KpEventReviewAuditRecord>>;
  listApproved(): Promise<KpEventSubmissionRecord[]>;
  listActiveEventIds(dataset: KpEventDataset): Promise<string[]>;
  findSubmission(id: string): Promise<KpEventSubmissionRecord | null>;
  transitionPending(input: {
    id: string;
    reviewedByUserId: string;
    action: KpEventReviewAction;
    reviewedAt: Date;
    birthReviewNotes: string;
    eventReviewNotes: string;
    approvedEvent: KpHistoricalEvent | null;
    payloadSha256: string;
    birthEvidenceChecksum: string;
    eventEvidenceChecksum: string;
  }): Promise<boolean>;
};

export class KpEventSubmissionInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KpEventSubmissionInputError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sourceChecksum(value: unknown, label: string): string {
  if (!isRecord(value) || typeof value.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(value.sha256)) {
    throw new KpEventSubmissionInputError(`${label} source evidence requires a 64-character SHA-256 checksum.`);
  }
  return value.sha256.toLowerCase();
}

function eventCore(value: KpHistoricalEvent) {
  const { review: _review, verificationStatus: _verificationStatus, ...event } = value;
  const { review: _birthReview, verified: _birthVerified, ...birth } = event.birth;
  return { ...event, birth };
}

export function createKpEventSubmission(
  repository: KpEventSubmissionRepository,
  dataset: KpEventDataset,
  event: KpHistoricalEvent,
  submittedByUserId: string,
  now = new Date(),
) {
  if (!submittedByUserId.trim()) throw new KpEventSubmissionInputError("An authenticated submitter is required.");
  if (event.verificationStatus === "verified" || event.birth.verified) {
    throw new KpEventSubmissionInputError("Only unverified historical events can be submitted for independent review.");
  }
  const parsed = parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset,
    coverage: [],
    events: [event],
  }), "json", dataset).events[0];
  const birthEvidenceChecksum = sourceChecksum(parsed.birth.sourceEvidence, "Birth");
  const eventEvidenceChecksum = sourceChecksum(parsed.sourceEvidence, "Event");
  return repository.createPending({
    dataset,
    event: parsed,
    payloadSha256: sha256CanonicalJson(parsed),
    birthEvidenceMetadata: { ...parsed.birth.sourceEvidence },
    eventEvidenceMetadata: { ...parsed.sourceEvidence },
    birthEvidenceChecksum,
    eventEvidenceChecksum,
    submittedByUserId,
    submittedAt: now,
    reviewRequestedAt: now,
  });
}

export async function decideKpEventSubmission(
  repository: KpEventSubmissionRepository,
  input: {
    submissionId: string;
    reviewerUserId: string;
    action: KpEventReviewAction;
    birthReviewNotes: string;
    eventReviewNotes: string;
    now?: Date;
  },
) {
  const birthReviewNotes = input.birthReviewNotes.trim();
  const eventReviewNotes = input.eventReviewNotes.trim();
  if (!input.submissionId.trim() || !input.reviewerUserId.trim()
    || !birthReviewNotes || birthReviewNotes.length > 2000
    || !eventReviewNotes || eventReviewNotes.length > 2000) {
    throw new KpEventSubmissionInputError("A submission ID and separate birth/event review notes of 1–2,000 characters are required.");
  }
  const submission = await repository.findSubmission(input.submissionId);
  if (!submission) return { status: "NOT_FOUND" as const };
  if (submission.submittedByUserId === input.reviewerUserId) return { status: "SUBMITTER_CANNOT_REVIEW" as const };
  if (submission.status !== "PENDING") return { status: "ALREADY_DECIDED" as const };
  if (sha256CanonicalJson(submission.payload) !== submission.payloadSha256) {
    throw new KpEventSubmissionInputError("The submitted event payload checksum does not match the stored payload.");
  }

  const original = parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset: submission.dataset,
    coverage: [],
    events: [submission.payload],
  }), "json", submission.dataset).events[0];
  if (sourceChecksum(original.birth.sourceEvidence, "Birth") !== submission.birthEvidenceChecksum
    || sourceChecksum(original.sourceEvidence, "Event") !== submission.eventEvidenceChecksum
    || sha256CanonicalJson(submission.birthEvidenceMetadata) !== sha256CanonicalJson(original.birth.sourceEvidence)
    || sha256CanonicalJson(submission.eventEvidenceMetadata) !== sha256CanonicalJson(original.sourceEvidence)
    || original.eventId !== submission.eventId || original.profileId !== submission.profileId) {
    throw new KpEventSubmissionInputError("The event source metadata does not match the immutable submitted evidence.");
  }

  const reviewedAt = input.now ?? new Date();
  const approvedEvent = input.action === "APPROVED"
    ? markKpEventVerified(
      markKpBirthDataVerified(original, {
        reviewer: input.reviewerUserId,
        reviewedAt: reviewedAt.toISOString(),
        notes: birthReviewNotes,
      }),
      {
        reviewer: input.reviewerUserId,
        reviewedAt: reviewedAt.toISOString(),
        notes: eventReviewNotes,
      },
    )
    : null;
  const transitioned = await repository.transitionPending({
    id: submission.id,
    reviewedByUserId: input.reviewerUserId,
    action: input.action,
    reviewedAt,
    birthReviewNotes,
    eventReviewNotes,
    approvedEvent,
    payloadSha256: submission.payloadSha256,
    birthEvidenceChecksum: submission.birthEvidenceChecksum,
    eventEvidenceChecksum: submission.eventEvidenceChecksum,
  });
  if (!transitioned) return { status: "ALREADY_DECIDED" as const };
  if (input.action === "APPROVED") {
    if (!approvedEvent) throw new KpEventSubmissionInputError("An approved event must include reviewed event evidence.");
    return {
      status: "APPROVED" as const,
      submission,
      approvedEvent,
      reviewedByUserId: input.reviewerUserId,
      reviewedAt,
    };
  }
  return {
    status: "REJECTED" as const,
    submission,
    reviewedByUserId: input.reviewerUserId,
    reviewedAt,
  };
}

export function includeApprovedKpEventSubmissions(
  dataset: KpHistoricalEventDataset,
  submissions: readonly KpEventSubmissionRecord[],
): KpHistoricalEventDataset {
  const approvedRows = submissions.filter((submission) =>
    submission.dataset === dataset.dataset && submission.status === "APPROVED");
  const approvedEvents: KpHistoricalEvent[] = approvedRows.map((submission) => {
    if (sha256CanonicalJson(submission.payload) !== submission.payloadSha256) {
      throw new KpEventSubmissionInputError("A stored event payload checksum does not match its submission record.");
    }
    const original = parseKpEventImport(JSON.stringify({
      schemaVersion: 1,
      dataset: submission.dataset,
      coverage: [],
      events: [submission.payload],
    }), "json", submission.dataset).events[0];
    if (sourceChecksum(original.birth.sourceEvidence, "Birth") !== submission.birthEvidenceChecksum
      || sourceChecksum(original.sourceEvidence, "Event") !== submission.eventEvidenceChecksum
      || sha256CanonicalJson(submission.birthEvidenceMetadata) !== sha256CanonicalJson(original.birth.sourceEvidence)
      || sha256CanonicalJson(submission.eventEvidenceMetadata) !== sha256CanonicalJson(original.sourceEvidence)
      || original.eventId !== submission.eventId || original.profileId !== submission.profileId
      || !isRecord(submission.approvedEvent)) {
      throw new KpEventSubmissionInputError("A stored approved event does not match its immutable submission evidence.");
    }
    const approvedDataset = validateStoredKpEventDataset({
      schemaVersion: 1,
      dataset: submission.dataset,
      coverage: [],
      events: [submission.approvedEvent],
    }, submission.dataset);
    const approvedEvent = approvedDataset.events[0];
    if (approvedEvent.eventId !== submission.eventId || approvedEvent.profileId !== submission.profileId
      || approvedEvent.verificationStatus !== "verified" || !approvedEvent.birth.verified
      || approvedEvent.review?.reviewer !== submission.reviewedByUserId
      || approvedEvent.review?.notes !== submission.eventReviewNotes
      || approvedEvent.birth.review?.reviewer !== submission.reviewedByUserId
      || approvedEvent.birth.review?.notes !== submission.birthReviewNotes) {
      throw new KpEventSubmissionInputError("A stored event is not approved by its recorded reviewer.");
    }
    if (sha256CanonicalJson(eventCore(original)) !== sha256CanonicalJson(eventCore(approvedEvent))) {
      throw new KpEventSubmissionInputError("A stored approved event differs from its submitted event facts.");
    }
    return approvedEvent;
  });
  return validateStoredKpEventDataset({
    ...dataset,
    events: [...dataset.events, ...approvedEvents],
  }, dataset.dataset);
}
