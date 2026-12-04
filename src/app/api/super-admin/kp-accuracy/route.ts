import { NextRequest } from "next/server";
import { requireRole } from "@/server/auth";
import { jsonError, isSameOriginMutation, readJson, RequestBodyError } from "@/server/http";
import { checkRateLimit, requestRateLimitKey } from "@/server/rate-limit";
import {
  getKpAccuracyDashboardData,
  getKpEventIds,
  getKpReferenceProfileIds,
  loadKpAcquisitionDownload,
  previewKpReferenceImport,
} from "@/server/kp-accuracy-dashboard";
import { handleSuperAdminKpAccuracy } from "@/server/super-admin-kp-accuracy-handler";
import type { KpReferenceFixture } from "@/calculation/kp-benchmark";
import {
  kpReferenceSubmissionRepository,
} from "@/server/kp-reference-submissions";
import {
  kpEventSubmissionRepository,
} from "@/server/kp-event-submissions";
import type { KpEventDataset, KpHistoricalEvent } from "@/calculation/kp-backtest";
import {
  createKpReferenceSubmission,
  decideKpReferenceSubmission,
  type KpReferenceSubmissionAction,
} from "@/server/kp-reference-review";
import {
  createKpEventSubmission,
  decideKpEventSubmission,
  type KpEventReviewAction,
} from "@/server/kp-event-review";
import type { KpPageWindow } from "@/server/kp-dashboard-pagination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function dependencies() {
  return {
    authorize: requireRole,
    readBody: (request: Request) => readJson(request, 1_000_000),
    loadDashboard: async (window: KpPageWindow) =>
      getKpAccuracyDashboardData(await kpEventSubmissionRepository.listApproved(), window),
    loadAcquisitionDownload: loadKpAcquisitionDownload,
    previewReferenceImport: previewKpReferenceImport,
    existingReferenceProfileIds: getKpReferenceProfileIds,
    existingEventIds: async (dataset: "development" | "validation") => [
      ...getKpEventIds(dataset),
      ...await kpEventSubmissionRepository.listActiveEventIds(dataset),
    ],
    listPendingReferenceSubmissions: (window: KpPageWindow) => kpReferenceSubmissionRepository.listPendingPage(window),
    listRecentReferenceReviewAudit: (window: KpPageWindow) => kpReferenceSubmissionRepository.listRecentAuditPage(window),
    listPendingEventSubmissions: (window: KpPageWindow) => kpEventSubmissionRepository.listPendingPage(window),
    listRecentEventReviewAudit: (window: KpPageWindow) => kpEventSubmissionRepository.listRecentAuditPage(window),
    createReferenceSubmission: (fixture: KpReferenceFixture, submittedByUserId: string) =>
      createKpReferenceSubmission(kpReferenceSubmissionRepository, fixture, submittedByUserId),
    decideReferenceSubmission: (input: {
      submissionId: string;
      reviewerUserId: string;
      action: KpReferenceSubmissionAction;
      notes: string;
    }) =>
      decideKpReferenceSubmission(kpReferenceSubmissionRepository, input),
    createEventSubmission: (dataset: KpEventDataset, event: KpHistoricalEvent, submittedByUserId: string) =>
      createKpEventSubmission(kpEventSubmissionRepository, dataset, event, submittedByUserId),
    decideEventSubmission: (input: {
      submissionId: string;
      reviewerUserId: string;
      action: KpEventReviewAction;
      birthReviewNotes: string;
      eventReviewNotes: string;
    }) =>
      decideKpEventSubmission(kpEventSubmissionRepository, input),
  };
}

export async function GET(request: NextRequest) {
  try {
    return await handleSuperAdminKpAccuracy(request, dependencies());
  } catch (error) {
    console.error("KP accuracy dashboard read failed.", { errorType: error instanceof Error ? error.name : "UnknownError" });
    return jsonError("KP validation dashboard data is temporarily unavailable.", 503, "KP_VALIDATION_UNAVAILABLE");
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin is not allowed.", 403, "INVALID_ORIGIN");
  const rate = checkRateLimit(`kp-accuracy-import:${requestRateLimitKey(request)}`, 3, 60_000);
  if (!rate.allowed) return jsonError("Validation previews are limited to three per minute.", 429, "RATE_LIMITED");
  try {
    return await handleSuperAdminKpAccuracy(request, dependencies());
  } catch (error) {
    if (error instanceof RequestBodyError) return jsonError(error.message, error.status, error.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON");
    console.error("KP accuracy import preview failed.", { errorType: error instanceof Error ? error.name : "UnknownError" });
    return jsonError("KP validation preview could not be completed.", 503, "KP_VALIDATION_PREVIEW_FAILED");
  }
}
