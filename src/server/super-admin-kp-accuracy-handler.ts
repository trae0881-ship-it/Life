import { KpValidationInputError, parseKpReferenceImport } from "../calculation/kp-benchmark.ts";
import {
  parseKpEventImport,
  summarizeKpEvents,
  type KpEventDataset,
} from "../calculation/kp-backtest.ts";
import {
  KpReferenceSubmissionInputError,
  type KpReferenceSubmissionAction,
  type KpReferenceReviewAuditRecord,
  type KpReferenceSubmissionRecord,
} from "./kp-reference-review.ts";
import {
  KpEventSubmissionInputError,
  type KpEventReviewAction,
  type KpEventReviewAuditRecord,
  type KpEventSubmissionRecord,
} from "./kp-event-review.ts";
import {
  getKpPageMetadata,
  paginateKpItems,
  parseKpPageRequest,
  type KpPageMetadata,
  type KpPageRequest,
  type KpPageResult,
  type KpPageWindow,
} from "./kp-dashboard-pagination.ts";

type Authorization = { status: 200 | 401 | 403; user: { id: string } | null };
type KpPageSection =
  | "pendingReferenceSubmissions"
  | "referenceReviewAudit"
  | "pendingEventSubmissions"
  | "eventReviewAudit"
  | "outstandingDiscrepancies";
type KpPageSource<T> = KpPageResult<T> | T[];
type Dependencies = {
  authorize(request: Request, allowed: readonly ["SUPER_ADMIN"]): Promise<Authorization>;
  readBody(request: Request): Promise<Record<string, unknown> | null>;
  loadDashboard(window: KpPageWindow): unknown | Promise<unknown>;
  loadAcquisitionDownload?(key: string): { filename: string; contentType: string; content: string } | null;
  previewReferences?(fixtures: ReturnType<typeof parseKpReferenceImport>): unknown;
  previewReferenceImport?(content: string, format: "json" | "csv"): unknown;
  existingReferenceProfileIds?(): readonly string[];
  existingEventIds?(dataset: KpEventDataset): readonly string[] | Promise<readonly string[]>;
  listPendingReferenceSubmissions?(window: KpPageWindow): Promise<KpPageSource<KpReferenceSubmissionRecord>>;
  listRecentReferenceReviewAudit?(window: KpPageWindow): Promise<KpPageSource<KpReferenceReviewAuditRecord>>;
  listPendingEventSubmissions?(window: KpPageWindow): Promise<KpPageSource<KpEventSubmissionRecord>>;
  listRecentEventReviewAudit?(window: KpPageWindow): Promise<KpPageSource<KpEventReviewAuditRecord>>;
  createReferenceSubmission?(fixture: ReturnType<typeof parseKpReferenceImport>[number], submittedByUserId: string): Promise<KpReferenceSubmissionRecord | null>;
  createEventSubmission?(dataset: KpEventDataset, event: ReturnType<typeof parseKpEventImport>["events"][number], submittedByUserId: string): Promise<KpEventSubmissionRecord | null>;
  decideReferenceSubmission?(input: {
    submissionId: string;
    reviewerUserId: string;
    action: KpReferenceSubmissionAction;
    notes: string;
  }): Promise<
    | { status: "NOT_FOUND" }
    | { status: "SUBMITTER_CANNOT_REVIEW" }
    | { status: "ALREADY_DECIDED" }
    | {
      status: "APPROVED";
      submission: KpReferenceSubmissionRecord;
      verifiedFixture: ReturnType<typeof parseKpReferenceImport>[number];
      reviewedByUserId: string;
      reviewedAt: Date;
    }
    | { status: "REJECTED"; submission: KpReferenceSubmissionRecord; reviewedByUserId: string; reviewedAt: Date }
  >;
  decideEventSubmission?(input: {
    submissionId: string;
    reviewerUserId: string;
    action: KpEventReviewAction;
    birthReviewNotes: string;
    eventReviewNotes: string;
  }): Promise<
    | { status: "NOT_FOUND" }
    | { status: "SUBMITTER_CANNOT_REVIEW" }
    | { status: "ALREADY_DECIDED" }
    | {
      status: "APPROVED";
      submission: KpEventSubmissionRecord;
      approvedEvent: ReturnType<typeof parseKpEventImport>["events"][number];
      reviewedByUserId: string;
      reviewedAt: Date;
    }
    | { status: "REJECTED"; submission: KpEventSubmissionRecord; reviewedByUserId: string; reviewedAt: Date }
  >;
};

const KP_PAGE_SECTIONS: readonly KpPageSection[] = [
  "pendingReferenceSubmissions",
  "referenceReviewAudit",
  "pendingEventSubmissions",
  "eventReviewAudit",
  "outstandingDiscrepancies",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function pageResult<T>(source: KpPageSource<T>, request: KpPageRequest): KpPageResult<T> {
  if (Array.isArray(source)) return paginateKpItems(source, request);
  if (!source || !Array.isArray(source.items)
    || !Number.isSafeInteger(source.totalItems)
    || source.totalItems < 0
    || source.totalItems < source.items.length
    || source.items.length > request.pageSize) {
    throw new Error("The KP pagination provider returned an invalid result.");
  }
  return source;
}

const DATABASE_FAILURE_CODES = new Set(["P1001", "P1002", "P1017"]);
const SCHEMA_FAILURE_CODES = new Set(["P2021", "P2022"]);
const STORED_DATA_FAILURE_CODES = new Set(["P2000", "P2003", "P2023"]);

function prismaFailureCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error) || typeof error.code !== "string") return null;
  return /^P\d{4}$/.test(error.code) ? error.code : null;
}

function classifyDashboardFailure(error: unknown) {
  const prismaCode = prismaFailureCode(error);
  if (prismaCode && DATABASE_FAILURE_CODES.has(prismaCode)) {
    return {
      code: "KP_DATABASE_UNAVAILABLE",
      description: "KP validation storage is temporarily unavailable.",
      diagnosticCode: prismaCode,
    };
  }
  if (prismaCode && SCHEMA_FAILURE_CODES.has(prismaCode)) {
    return {
      code: "KP_SCHEMA_NOT_READY",
      description: "KP validation storage is missing a required schema object.",
      diagnosticCode: prismaCode,
    };
  }
  if (prismaCode && STORED_DATA_FAILURE_CODES.has(prismaCode)) {
    return {
      code: "KP_STORED_DATA_INVALID",
      description: "Stored KP validation data could not be processed.",
      diagnosticCode: prismaCode,
    };
  }
  return {
    code: "KP_VALIDATION_UNAVAILABLE",
    description: "KP validation dashboard data could not be loaded.",
    diagnosticCode: "UNCLASSIFIED",
  };
}

function safeErrorType(error: unknown) {
  if (!(error instanceof Error)) return "UnknownError";
  const type = error.constructor.name;
  return new Set([
    "Error",
    "TypeError",
    "RangeError",
    "ReferenceError",
    "PrismaClientKnownRequestError",
    "PrismaClientUnknownRequestError",
    "PrismaClientInitializationError",
  ]).has(type) ? type : "Error";
}

function getImportInput(body: Record<string, unknown> | null): { content: string; format: "json" | "csv" } | null {
  if (!body || typeof body.content !== "string" || body.content.length > 900_000
    || (body.format !== "json" && body.format !== "csv")) return null;
  return { content: body.content, format: body.format };
}

function invalidImportResponse() {
  return Response.json({ error: "Provide a JSON or CSV validation file no larger than 900 KB.", code: "INVALID_IMPORT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
}

function denied(status: 401 | 403) {
  return Response.json({
    error: status === 401 ? "Sign in is required." : "Super Admin access is required.",
    code: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
  }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handleSuperAdminKpAccuracy(request: Request, dependencies: Dependencies) {
  const authorization = await dependencies.authorize(request, ["SUPER_ADMIN"]);
  if (authorization.status !== 200 || !authorization.user) return denied(authorization.status === 401 ? 401 : 403);

  if (request.method === "GET") {
    const downloadKey = new URL(request.url).searchParams.get("download");
    if (downloadKey) {
      const file = dependencies.loadAcquisitionDownload?.(downloadKey);
      if (!file) return Response.json({ error: "KP acquisition download not found.", code: "DOWNLOAD_NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
      return new Response(file.content, {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": file.contentType,
          "Content-Disposition": `attachment; filename="${file.filename}"`,
        },
      });
    }
    const search = new URL(request.url).searchParams;
    const pageRequests = {} as Record<KpPageSection, KpPageRequest>;
    for (const section of KP_PAGE_SECTIONS) {
      const parsed = parseKpPageRequest(search, `${section}Page`);
      if (!parsed.ok) {
        const pageSizeError = parsed.code === "INVALID_PAGE_SIZE";
        return Response.json({
          error: pageSizeError
            ? "Page size must be an integer from 1 through 100."
            : "Page number must be a positive safe integer.",
          code: parsed.code,
        }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      pageRequests[section] = parsed.value;
    }
    try {
      const [data, pendingReferenceSubmissions, referenceReviewAudit, pendingEventSubmissions, eventReviewAudit] = await Promise.all([
        dependencies.loadDashboard(pageRequests.outstandingDiscrepancies),
        dependencies.listPendingReferenceSubmissions?.(pageRequests.pendingReferenceSubmissions) ?? Promise.resolve([]),
        dependencies.listRecentReferenceReviewAudit?.(pageRequests.referenceReviewAudit) ?? Promise.resolve([]),
        dependencies.listPendingEventSubmissions?.(pageRequests.pendingEventSubmissions) ?? Promise.resolve([]),
        dependencies.listRecentEventReviewAudit?.(pageRequests.eventReviewAudit) ?? Promise.resolve([]),
      ]);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("The KP dashboard data provider returned an invalid response shape.");
      }
      const dashboard = data as Record<string, unknown>;
      const discrepancySource = dashboard.outstandingDiscrepancies;
      const discrepancies = Array.isArray(discrepancySource)
        && Number.isSafeInteger(dashboard.discrepancyCount)
        && (dashboard.discrepancyCount as number) >= discrepancySource.length
        ? { items: discrepancySource, totalItems: dashboard.discrepancyCount as number }
        : pageResult(
          Array.isArray(discrepancySource) ? discrepancySource : [],
          pageRequests.outstandingDiscrepancies,
        );
      const results: Record<KpPageSection, KpPageResult<unknown>> = {
        pendingReferenceSubmissions: pageResult(pendingReferenceSubmissions, pageRequests.pendingReferenceSubmissions),
        referenceReviewAudit: pageResult(referenceReviewAudit, pageRequests.referenceReviewAudit),
        pendingEventSubmissions: pageResult(pendingEventSubmissions, pageRequests.pendingEventSubmissions),
        eventReviewAudit: pageResult(eventReviewAudit, pageRequests.eventReviewAudit),
        outstandingDiscrepancies: discrepancies,
      };
      const pagination = {} as Record<KpPageSection, KpPageMetadata>;
      for (const section of KP_PAGE_SECTIONS) {
        pagination[section] = getKpPageMetadata(pageRequests[section], results[section].totalItems);
      }
      const outOfRangeSections = KP_PAGE_SECTIONS.filter(
        (section) => pageRequests[section].page > pagination[section].totalPages,
      );
      if (outOfRangeSections.length > 0) {
        return Response.json({
          error: "One or more requested pages are past the last available page.",
          code: "PAGE_OUT_OF_RANGE",
          sections: outOfRangeSections.map((section) => ({
            section,
            lastPage: pagination[section].totalPages,
          })),
        }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      const paged = Object.fromEntries(KP_PAGE_SECTIONS.map((section) => [section, results[section].items]));
      return Response.json(
        { ...dashboard, ...paged, pagination },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      const diagnostic = classifyDashboardFailure(error);
      console.error("KP accuracy dashboard data loading failed.", {
        code: diagnostic.diagnosticCode,
        errorType: safeErrorType(error),
      });
      return Response.json({
        error: diagnostic.description,
        code: diagnostic.code,
      }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" }, { status: 405, headers: { Allow: "GET, POST", "Cache-Control": "no-store" } });
  }

  try {
    const body = await dependencies.readBody(request);
    const importInput = getImportInput(body);
    const isReviewAction = body?.action === "review-reference" || body?.action === "review-event";
    if (!body || (!isReviewAction && !importInput)) {
      return invalidImportResponse();
    }
    if (body.action === "submit-reference") {
      if (body.collection !== "reference" || typeof body.profileId !== "string") {
        return Response.json({ error: "Select one complete reference profile for independent review.", code: "SUBMISSION_REQUIRED" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (!importInput) return invalidImportResponse();
      const fixtures = parseKpReferenceImport(importInput.content, importInput.format);
      if (fixtures.length > 10) {
        return Response.json({ error: "Submit at most 10 reference profiles per import.", code: "IMPORT_LIMIT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const fixture = fixtures.find((item) => item.profileId === body.profileId);
      if (!fixture) {
        return Response.json({ error: "The selected profile is not present in the submitted import.", code: "PROFILE_NOT_FOUND" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (dependencies.existingReferenceProfileIds?.().includes(fixture.profileId)) {
        return Response.json({ error: "That profile ID already exists in the versioned reference dataset; use a new reviewed profile ID.", code: "DUPLICATE_PROFILE" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      if (!dependencies.createReferenceSubmission) throw new Error("KP reference submission storage is unavailable.");
      const submission = await dependencies.createReferenceSubmission(fixture, authorization.user.id);
      if (!submission) {
        return Response.json({ error: "An identical reference profile has already been submitted.", code: "DUPLICATE_SUBMISSION" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      return Response.json({
        previewOnly: false,
        persisted: true,
        submission: {
          submissionId: submission.id,
          profileId: submission.profileId,
          submittedByUserId: submission.submittedByUserId,
          submittedAt: submission.submittedAt,
          reviewRequestedAt: submission.reviewRequestedAt,
          sourceEvidenceChecksum: submission.sourceEvidenceChecksum,
          payloadSha256: submission.payloadSha256,
        },
        notice: "Submission recorded for independent review. Preview data was not persisted; the review queue stores an immutable submitted copy.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "submit-event") {
      const dataset: KpEventDataset | null = body.collection === "development-events"
        ? "development"
        : body.collection === "validation-events" ? "validation" : null;
      if (!dataset || typeof body.eventId !== "string" || !body.eventId.trim()) {
        return Response.json({ error: "Select a development or validation dataset and one event to submit for independent review.", code: "SUBMISSION_REQUIRED" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (!importInput) return invalidImportResponse();
      const imported = parseKpEventImport(importInput.content, importInput.format, dataset);
      if (imported.events.length > 500 || imported.coverage.length > 100) {
        return Response.json({ error: "Event submissions are limited to 500 events and 100 coverage records per import.", code: "IMPORT_LIMIT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if ((await dependencies.existingEventIds?.(dataset) ?? []).includes(body.eventId)) {
        return Response.json({ error: "That event ID is already present or awaiting review in this dataset.", code: "DUPLICATE_EVENT" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      const event = imported.events.find((item) => item.eventId === body.eventId);
      if (!event) {
        return Response.json({ error: "The selected event is not present in the submitted import.", code: "EVENT_NOT_FOUND" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (!dependencies.createEventSubmission) throw new Error("KP historical-event submission storage is unavailable.");
      const submission = await dependencies.createEventSubmission(dataset, event, authorization.user.id);
      if (!submission) {
        return Response.json({ error: "This event ID has already been submitted for this dataset.", code: "DUPLICATE_EVENT" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      return Response.json({
        previewOnly: false,
        persisted: true,
        submission: {
          submissionId: submission.id,
          dataset: submission.dataset,
          eventId: submission.eventId,
          profileId: submission.profileId,
          submittedByUserId: submission.submittedByUserId,
          submittedAt: submission.submittedAt,
          reviewRequestedAt: submission.reviewRequestedAt,
          birthEvidenceChecksum: submission.birthEvidenceChecksum,
          eventEvidenceChecksum: submission.eventEvidenceChecksum,
          payloadSha256: submission.payloadSha256,
        },
        notice: "The immutable event submission is pending review by a different Super Admin. It is not included in backtesting until approved.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "review-reference") {
      if (body.confirmSourceReviewed !== true || typeof body.notes !== "string"
        || !body.notes.trim() || typeof body.submissionId !== "string"
        || (body.decision !== "APPROVED" && body.decision !== "REJECTED")) {
        return Response.json({ error: "Select a pending submission, choose approve or reject, confirm source review, and provide review notes.", code: "REVIEW_REQUIRED" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (!dependencies.decideReferenceSubmission) throw new Error("KP reference review storage is unavailable.");
      const result = await dependencies.decideReferenceSubmission({
        submissionId: body.submissionId,
        reviewerUserId: authorization.user.id,
        action: body.decision,
        notes: body.notes.trim(),
      });
      if (result.status === "NOT_FOUND") {
        return Response.json({ error: "Reference submission was not found.", code: "SUBMISSION_NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
      }
      if (result.status === "SUBMITTER_CANNOT_REVIEW") {
        return Response.json({ error: "The submitter cannot review their own reference submission.", code: "SEPARATION_OF_DUTIES" }, { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      if (result.status === "ALREADY_DECIDED") {
        return Response.json({ error: "This submission has already been decided; duplicate and replayed reviews are rejected.", code: "SUBMISSION_ALREADY_DECIDED" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      return Response.json({
        persisted: true,
        submissionId: result.submission.id,
        status: result.status,
        reviewedByUserId: result.reviewedByUserId,
        reviewedAt: result.reviewedAt.toISOString(),
        ...(result.status === "APPROVED" ? {
          verifiedFixture: result.verifiedFixture,
          notice: "The reviewed fixture is recorded in the protected audit workflow. Add it to the versioned benchmark dataset through code review.",
        } : {
          notice: "The rejection and review notes are recorded in the protected audit trail.",
        }),
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "review-event") {
      if (body.confirmSourceReviewed !== true || typeof body.birthReviewNotes !== "string"
        || !body.birthReviewNotes.trim() || typeof body.eventReviewNotes !== "string"
        || !body.eventReviewNotes.trim() || typeof body.submissionId !== "string"
        || (body.decision !== "APPROVED" && body.decision !== "REJECTED")) {
        return Response.json({ error: "Select a pending event, choose approve or reject, confirm both sources were reviewed, and provide separate review notes.", code: "REVIEW_REQUIRED" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (!dependencies.decideEventSubmission) throw new Error("KP historical-event review storage is unavailable.");
      const result = await dependencies.decideEventSubmission({
        submissionId: body.submissionId,
        reviewerUserId: authorization.user.id,
        action: body.decision,
        birthReviewNotes: body.birthReviewNotes.trim(),
        eventReviewNotes: body.eventReviewNotes.trim(),
      });
      if (result.status === "NOT_FOUND") {
        return Response.json({ error: "Historical-event submission was not found.", code: "SUBMISSION_NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
      }
      if (result.status === "SUBMITTER_CANNOT_REVIEW") {
        return Response.json({ error: "The submitter cannot review their own historical-event submission.", code: "SEPARATION_OF_DUTIES" }, { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      if (result.status === "ALREADY_DECIDED") {
        return Response.json({ error: "This event submission has already been decided; duplicate and replayed reviews are rejected.", code: "SUBMISSION_ALREADY_DECIDED" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      return Response.json({
        persisted: true,
        submissionId: result.submission.id,
        dataset: result.submission.dataset,
        eventId: result.submission.eventId,
        status: result.status,
        reviewedByUserId: result.reviewedByUserId,
        reviewedAt: result.reviewedAt.toISOString(),
        ...(result.status === "APPROVED" ? {
          approvedEvent: result.approvedEvent,
          notice: result.submission.dataset === "validation"
            ? "The approved validation event is included in validation backtesting when covered by separately reviewed validation coverage."
            : "The approved event is available only in the development dataset and is excluded from validation backtesting.",
        } : {
          notice: "The rejection and separate birth/event review notes are recorded in the audit trail.",
        }),
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "approve-event") {
      return Response.json({ error: "Direct event approval is disabled. Submit the event and have a different Super Admin review the persisted submission.", code: "INDEPENDENT_REVIEW_REQUIRED" }, { status: 410, headers: { "Cache-Control": "no-store" } });
    }

    if (body.collection === "reference") {
      if (!importInput) return invalidImportResponse();
      if (dependencies.previewReferenceImport) {
        const preview = dependencies.previewReferenceImport(importInput.content, importInput.format);
        const profiles = preview && typeof preview === "object" && "profiles" in preview && Array.isArray(preview.profiles)
          ? preview.profiles.length : 0;
        const comparison = preview && typeof preview === "object" && "comparison" in preview ? preview.comparison : null;
        return Response.json({
          previewOnly: true,
          persisted: false,
          importedProfiles: profiles,
          verifiedProfiles: 0,
          profilePreviews: preview && typeof preview === "object" && "profiles" in preview ? preview.profiles : [],
          expectedSettings: preview && typeof preview === "object" && "expectedSettings" in preview ? preview.expectedSettings : null,
          comparison,
        }, { headers: { "Cache-Control": "no-store" } });
      }
      const fixtures = parseKpReferenceImport(importInput.content, importInput.format);
      if (fixtures.length > 10) {
        return Response.json({ error: "Preview at most 10 reference profiles per import.", code: "IMPORT_LIMIT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const comparison = dependencies.previewReferences?.(fixtures) ?? null;
      return Response.json({
        previewOnly: true,
        persisted: false,
        importedProfiles: fixtures.length,
        verifiedProfiles: 0,
        comparison,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.collection === "development-events" || body.collection === "validation-events") {
      if (!importInput) return invalidImportResponse();
      const dataset: KpEventDataset = body.collection === "development-events" ? "development" : "validation";
      const imported = parseKpEventImport(importInput.content, importInput.format, dataset);
      if (imported.events.length > 500 || imported.coverage.length > 100) {
        return Response.json({ error: "Event previews are limited to 500 events and 100 coverage records.", code: "IMPORT_LIMIT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      return Response.json({
        previewOnly: true,
        persisted: false,
        summary: summarizeKpEvents(imported),
        coverageRecords: imported.coverage.length,
        verifiedCoverageRecords: imported.coverage.filter((coverage) => coverage.verified).length,
        events: imported.events.map((event) => ({
          eventId: event.eventId,
          profileId: event.profileId,
          category: event.category,
          verificationStatus: event.verificationStatus,
          birthVerified: event.birth.verified,
          birthEvidenceChecksumPresent: typeof event.birth.sourceEvidence.sha256 === "string",
          eventEvidenceChecksumPresent: typeof event.sourceEvidence.sha256 === "string",
        })),
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ error: "Choose reference, development-events, or validation-events.", code: "INVALID_COLLECTION" }, { status: 422, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof KpValidationInputError) {
      return Response.json({ error: error.message, code: error.code }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    if (error instanceof KpReferenceSubmissionInputError) {
      return Response.json({ error: error.message, code: "INVALID_REFERENCE_REVIEW" }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    if (error instanceof KpEventSubmissionInputError) {
      return Response.json({ error: error.message, code: "INVALID_EVENT_REVIEW" }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    throw error;
  }
}
