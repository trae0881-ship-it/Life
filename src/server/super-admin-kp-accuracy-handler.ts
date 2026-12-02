import { KpValidationInputError, parseKpReferenceImport } from "../calculation/kp-benchmark.ts";
import { parseKpEventImport, summarizeKpEvents } from "../calculation/kp-backtest.ts";
import type { KpEventDataset } from "../calculation/kp-backtest.ts";

type Authorization = { status: 200 | 401 | 403; user: { id: string } | null };
type Dependencies = {
  authorize(request: Request, allowed: readonly ["SUPER_ADMIN"]): Promise<Authorization>;
  readBody(request: Request): Promise<Record<string, unknown> | null>;
  loadDashboard(): unknown | Promise<unknown>;
  previewReferences(fixtures: ReturnType<typeof parseKpReferenceImport>): unknown;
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
    if (body.collection === "reference") {
      const fixtures = parseKpReferenceImport(body.content, body.format);
      if (fixtures.length > 10) {
        return Response.json({ error: "Preview at most 10 reference profiles per import.", code: "IMPORT_LIMIT" }, { status: 422, headers: { "Cache-Control": "no-store" } });
      }
      const comparison = dependencies.previewReferences(fixtures);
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
