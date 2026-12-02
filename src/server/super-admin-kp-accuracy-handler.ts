import { KpValidationInputError, markKpReferenceVerified, parseKpReferenceImport } from "../calculation/kp-benchmark.ts";
import {
  markKpBirthDataVerified,
  markKpEventVerified,
  parseKpEventImport,
  summarizeKpEvents,
  type KpEventDataset,
} from "../calculation/kp-backtest.ts";

type Authorization = { status: 200 | 401 | 403; user: { id: string } | null };
type Dependencies = {
  authorize(request: Request, allowed: readonly ["SUPER_ADMIN"]): Promise<Authorization>;
  readBody(request: Request): Promise<Record<string, unknown> | null>;
  loadDashboard(): unknown | Promise<unknown>;
  loadAcquisitionDownload?(key: string): { filename: string; contentType: string; content: string } | null;
  previewReferences?(fixtures: ReturnType<typeof parseKpReferenceImport>): unknown;
  previewReferenceImport?(content: string, format: "json" | "csv"): unknown;
  existingReferenceProfileIds?(): readonly string[];
  existingEventIds?(dataset: KpEventDataset): readonly string[];
};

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
    const data = await dependencies.loadDashboard();
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  }
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" }, { status: 405, headers: { Allow: "GET, POST", "Cache-Control": "no-store" } });
  }

  try {
    const body = await dependencies.readBody(request);
    if (!body || typeof body.content !== "string" || body.content.length > 900_000
      || (body.format !== "json" && body.format !== "csv")) {
      return Response.json({ error: "Provide a JSON or CSV validation file no larger than 900 KB.", code: "INVALID_IMPORT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    if (body.action === "approve-reference") {
      if (body.collection !== "reference" || body.confirmSourceReviewed !== true
        || typeof body.notes !== "string" || !body.notes.trim() || typeof body.profileId !== "string") {
        return Response.json({ error: "Select one reference, confirm its source was reviewed, and provide review notes.", code: "REVIEW_REQUIRED" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const fixtures = parseKpReferenceImport(body.content, body.format);
      if (fixtures.length > 10) {
        return Response.json({ error: "Review at most 10 reference profiles per import.", code: "IMPORT_LIMIT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const fixture = fixtures.find((item) => item.profileId === body.profileId);
      if (!fixture) {
        return Response.json({ error: "The selected profile is not present in the submitted import.", code: "PROFILE_NOT_FOUND" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      if (dependencies.existingReferenceProfileIds?.().includes(fixture.profileId)) {
        return Response.json({ error: "That profile ID already exists in the versioned reference dataset; use a new reviewed profile ID.", code: "DUPLICATE_PROFILE" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      const verifiedFixture = markKpReferenceVerified(fixture, {
        reviewer: authorization.user.id,
        reviewedAt: new Date().toISOString(),
        notes: body.notes.trim(),
      });
      return Response.json({
        previewOnly: true,
        persisted: false,
        verifiedFixture,
        reviewer: authorization.user.id,
        notice: "Approval is included only in this download. It is not persisted; commit it to the versioned validation dataset after review.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "approve-event") {
      const dataset: KpEventDataset | null = body.collection === "development-events"
        ? "development"
        : body.collection === "validation-events" ? "validation" : null;
      if (!dataset || body.confirmSourceReviewed !== true
        || typeof body.birthReviewNotes !== "string" || !body.birthReviewNotes.trim()
        || typeof body.eventReviewNotes !== "string" || !body.eventReviewNotes.trim()
        || typeof body.eventId !== "string") {
        return Response.json({ error: "Select one event dataset and event, confirm both sources were reviewed, and provide separate birth-data and event-source review notes.", code: "REVIEW_REQUIRED" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const imported = parseKpEventImport(body.content, body.format, dataset);
      if (dependencies.existingEventIds?.(dataset).includes(body.eventId)) {
        return Response.json({ error: "That event ID already exists in the versioned dataset.", code: "DUPLICATE_EVENT" }, { status: 409, headers: { "Cache-Control": "no-store" } });
      }
      const event = imported.events.find((item) => item.eventId === body.eventId);
      if (!event) {
        return Response.json({ error: "The selected event is not present in the submitted import.", code: "EVENT_NOT_FOUND" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const reviewer = authorization.user.id;
      const reviewedAt = new Date().toISOString();
      const birthReview = {
        reviewer,
        reviewedAt,
        notes: body.birthReviewNotes.trim(),
      };
      const eventReview = {
        reviewer,
        reviewedAt,
        notes: body.eventReviewNotes.trim(),
      };
      const birthReviewed = markKpBirthDataVerified(event, birthReview);
      const verifiedEvent = markKpEventVerified(birthReviewed, eventReview);
      const verifiedDataset = {
        schemaVersion: 1 as const,
        dataset,
        coverage: imported.coverage,
        events: imported.events.map((item) => item.eventId === verifiedEvent.eventId ? verifiedEvent : item),
      };
      return Response.json({
        previewOnly: true,
        persisted: false,
        verifiedDataset,
        reviewer: authorization.user.id,
        notice: "Approval is included only in this download. It is not persisted; keep development and validation datasets separate.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.collection === "reference") {
      if (dependencies.previewReferenceImport) {
        const preview = dependencies.previewReferenceImport(body.content, body.format);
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
      const fixtures = parseKpReferenceImport(body.content, body.format);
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
      const dataset: KpEventDataset = body.collection === "development-events" ? "development" : "validation";
      const imported = parseKpEventImport(body.content, body.format, dataset);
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
        })),
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ error: "Choose reference, development-events, or validation-events.", code: "INVALID_COLLECTION" }, { status: 422, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof KpValidationInputError) {
      return Response.json({ error: error.message, code: error.code }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }
    throw error;
  }
}
