import {
  KP_HISTORICAL_IMPORT_MAX_RECORDS,
  calculateKpHistoricalKundali,
  parseKpHistoricalKundaliCsv,
  safeKpHistoricalInputError,
  secureKpHmacEquals,
  type KpHistoricalKundaliCreate,
} from "./kp-historical-kundali.ts";

type Authorization = { status: 200 | 401 | 403; user: { id: string } | null };
type Dataset = "PENDING_REVIEW" | "DEVELOPMENT" | "VALIDATION" | "REJECTED" | "WITHDRAWN";
type RecordSummary = {
  id: string;
  recordId: string | null;
  personReferenceId: string | null;
  dateOfBirth: string | null;
  exactBirthTime: string | null;
  birthCity: string | null;
  birthTimeAccuracy: string | null;
  dataset: Dataset;
  submittedByUserId: string;
  submittedAt: Date;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  reviewNotes: string | null;
  engineVersion: string | null;
  calculatedAt: Date | null;
};
type PageRequest = { page: number; pageSize: number; skip: number };
type Dependencies = {
  authorize(request: Request, allowed: readonly ["SUPER_ADMIN"]): Promise<Authorization>;
  readBody(request: Request): Promise<Record<string, unknown> | null>;
  list(input: { skip: number; take: number; dataset?: Dataset }): Promise<{ items: RecordSummary[]; totalItems: number }>;
  get(recordId: string): Promise<unknown | null>;
  counts(): Promise<Record<Dataset, number>>;
  create(record: KpHistoricalKundaliCreate, submitterUserId: string): Promise<void>;
  createMany(records: KpHistoricalKundaliCreate[], submitterUserId: string): Promise<void>;
  review(input: {
    recordId: string;
    reviewerUserId: string;
    decision: "APPROVED" | "REJECTED";
    targetDataset?: "DEVELOPMENT" | "VALIDATION";
    notes: string;
    consentEvidenceReviewed: boolean;
  }): Promise<"NOT_FOUND" | "SUBMITTER_CANNOT_REVIEW" | "ALREADY_DECIDED" | "UPDATED">;
  withdraw(recordId: string, actorUserId: string): Promise<boolean>;
};

const DATASETS: readonly Dataset[] = ["PENDING_REVIEW", "DEVELOPMENT", "VALIDATION", "REJECTED", "WITHDRAWN"];
const MAX_PAGE_SIZE = 100;

function denied(status: 401 | 403) {
  return Response.json({
    error: status === 401 ? "Sign in is required." : "Super Admin access is required.",
    code: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
  }, { status, headers: { "Cache-Control": "no-store" } });
}

function pageRequest(search: URLSearchParams) {
  const pageSizeValue = search.get("pageSize") ?? "25";
  const pageValue = search.get("page") ?? "1";
  if (!/^[1-9]\d*$/.test(pageSizeValue) || !/^[1-9]\d*$/.test(pageValue)) return null;
  const pageSize = Number(pageSizeValue);
  const page = Number(pageValue);
  const skip = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(pageSize)
    || pageSize > MAX_PAGE_SIZE || !Number.isSafeInteger(skip)) return null;
  return { page, pageSize, skip };
}

function responseError(error: string, code: string, status: number) {
  return Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

function safeErrorType(error: unknown) {
  if (!(error instanceof Error)) return "UnknownError";
  const name = error.constructor.name;
  return new Set(["Error", "TypeError", "RangeError", "PrismaClientKnownRequestError"])
    .has(name) ? name : "Error";
}

function isUniqueConstraintFailure(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

function validateBatch(records: KpHistoricalKundaliCreate[]) {
  const references = new Set<string>();
  const hashes: Array<{ hash: string; keyVersion: string }> = [];
  const legacyHashes: string[] = [];
  for (const record of records) {
    if (references.has(record.personReferenceId)
      || record.birthDataHmacCandidates.some((candidate) => hashes.some((existing) =>
        existing.keyVersion === candidate.keyVersion && secureKpHmacEquals(existing.hash, candidate.hash)))
      || legacyHashes.some((hash) => secureKpHmacEquals(hash, record.legacyBirthDataSha256))) {
      return false;
    }
    references.add(record.personReferenceId);
    hashes.push(...record.birthDataHmacCandidates);
    legacyHashes.push(record.legacyBirthDataSha256);
  }
  return true;
}

export async function handleSuperAdminKpLearning(request: Request, dependencies: Dependencies) {
  const authorization = await dependencies.authorize(request, ["SUPER_ADMIN"]);
  if (authorization.status !== 200 || !authorization.user) {
    return denied(authorization.status === 401 ? 401 : 403);
  }

  if (request.method === "GET") {
    const search = new URL(request.url).searchParams;
    const recordId = search.get("recordId");
    try {
      if (recordId) {
        const record = await dependencies.get(recordId);
        return record
          ? Response.json(record, { headers: { "Cache-Control": "no-store" } })
          : responseError("Historical Kundali record was not found.", "NOT_FOUND", 404);
      }
      const requestPage = pageRequest(search);
      if (!requestPage) return responseError("Page must be positive and pageSize must be from 1 through 100.", "INVALID_PAGINATION", 400);
      const datasetValue = search.get("dataset");
      if (datasetValue && !DATASETS.includes(datasetValue as Dataset)) {
        return responseError("Choose a supported dataset.", "INVALID_DATASET", 400);
      }
      const [result, counts] = await Promise.all([
        dependencies.list({
          skip: requestPage.skip,
          take: requestPage.pageSize,
          ...(datasetValue ? { dataset: datasetValue as Dataset } : {}),
        }),
        dependencies.counts(),
      ]);
      const totalPages = Math.max(1, Math.ceil(result.totalItems / requestPage.pageSize));
      if (requestPage.page > totalPages) {
        return Response.json({
          error: "Requested page is past the last available page.",
          code: "PAGE_OUT_OF_RANGE",
          lastPage: totalPages,
        }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      return Response.json({
        items: result.items,
        counts,
        pagination: {
          page: requestPage.page,
          pageSize: requestPage.pageSize,
          totalItems: result.totalItems,
          totalPages,
          hasNextPage: requestPage.page < totalPages,
          hasPreviousPage: requestPage.page > 1,
        },
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      console.error("KP Learning records could not be loaded.", { errorType: safeErrorType(error) });
      return responseError("Historical Kundali records could not be loaded.", "KP_LEARNING_UNAVAILABLE", 503);
    }
  }

  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed.", code: "METHOD_NOT_ALLOWED" }, {
      status: 405,
      headers: { Allow: "GET, POST", "Cache-Control": "no-store" },
    });
  }

  let body: Record<string, unknown> | null;
  try {
    body = await dependencies.readBody(request);
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error && error.status === 413 ? 413 : 400;
    return responseError(
      status === 413 ? "Request body is too large." : "Provide a valid JSON request.",
      status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON",
      status,
    );
  }
  if (!body) return responseError("Provide a valid JSON request.", "INVALID_JSON", 400);

  try {
    if (body.action === "create") {
      const record = calculateKpHistoricalKundali(body.record);
      await dependencies.create(record, authorization.user.id);
      return Response.json({ recordId: record.recordId, dataset: "PENDING_REVIEW" }, {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (body.action === "import") {
      if (typeof body.csv !== "string") return responseError("Provide CSV content.", "INVALID_IMPORT", 422);
      const inputs = parseKpHistoricalKundaliCsv(body.csv);
      if (inputs.length > KP_HISTORICAL_IMPORT_MAX_RECORDS) {
        return responseError(`Import no more than ${KP_HISTORICAL_IMPORT_MAX_RECORDS} records at a time.`, "IMPORT_TOO_LARGE", 422);
      }
      const records = inputs.map((input) => calculateKpHistoricalKundali(input));
      if (!validateBatch(records)) return responseError("CSV contains duplicate person references or birth records.", "DUPLICATE_IMPORT_RECORD", 409);
      await dependencies.createMany(records, authorization.user.id);
      return Response.json({
        imported: records.length,
        recordIds: records.map((record) => record.recordId),
        dataset: "PENDING_REVIEW",
      }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "review") {
      if (typeof body.recordId !== "string"
        || (body.decision !== "APPROVED" && body.decision !== "REJECTED")
        || typeof body.notes !== "string" || body.notes.trim().length < 1 || body.notes.trim().length > 2000
        || (body.decision === "APPROVED" && body.consentEvidenceReviewed !== true)
        || (body.decision === "APPROVED" && body.targetDataset !== "DEVELOPMENT" && body.targetDataset !== "VALIDATION")) {
        return responseError("Review needs a record, decision, notes, confirmed consent-evidence review, and an approved dataset when accepting.", "INVALID_REVIEW", 422);
      }
      const result = await dependencies.review({
        recordId: body.recordId,
        reviewerUserId: authorization.user.id,
        decision: body.decision,
        targetDataset: body.decision === "APPROVED" ? body.targetDataset as "DEVELOPMENT" | "VALIDATION" : undefined,
        notes: body.notes.trim(),
        consentEvidenceReviewed: body.decision === "APPROVED" && body.consentEvidenceReviewed === true,
      });
      if (result === "NOT_FOUND") return responseError("Historical Kundali record was not found.", "NOT_FOUND", 404);
      if (result === "SUBMITTER_CANNOT_REVIEW") return responseError("A different Super Admin must review this record.", "SUBMITTER_CANNOT_REVIEW", 403);
      if (result === "ALREADY_DECIDED") return responseError("Historical Kundali record is no longer pending review.", "ALREADY_DECIDED", 409);
      return Response.json({ status: body.decision, dataset: body.decision === "APPROVED" ? body.targetDataset : "REJECTED" }, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (body.action === "withdraw") {
      if (typeof body.recordId !== "string" || !body.recordId) return responseError("Provide a record ID.", "INVALID_RECORD_ID", 422);
      const withdrawn = await dependencies.withdraw(body.recordId, authorization.user.id);
      return withdrawn
        ? Response.json({ status: "WITHDRAWN" }, { headers: { "Cache-Control": "no-store" } })
        : responseError("Historical Kundali record was not found or was already withdrawn.", "NOT_FOUND", 404);
    }

    return responseError("Choose create, import, review, or withdraw.", "INVALID_ACTION", 422);
  } catch (error) {
    if (isUniqueConstraintFailure(error)) {
      return responseError("A record with this pseudonymous reference or birth data already exists.", "DUPLICATE_RECORD", 409);
    }
    const inputError = safeKpHistoricalInputError(error);
    if (inputError.status === 422) {
      return responseError(inputError.message, inputError.code, inputError.status);
    }
    console.error("KP Learning mutation failed.", {
      code: inputError.code,
      errorType: safeErrorType(error),
    });
    return responseError("The historical Kundali operation could not be completed.", inputError.code, inputError.status);
  }
}
