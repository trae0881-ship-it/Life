import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluateKpBacktest,
  parseKpEventImport,
} from "../src/calculation/kp-backtest.ts";
import {
  createKpEventSubmission,
  decideKpEventSubmission,
  includeApprovedKpEventSubmissions,
} from "../src/server/kp-event-review.ts";
import { handleSuperAdminKpAccuracy } from "../src/server/super-admin-kp-accuracy-handler.ts";

const evidenceHash = "a".repeat(64);

function event(eventId = "event-one") {
  return {
    eventId,
    profileId: "profile-one",
    birth: {
      localDate: "1990-01-01",
      localTime: "12:00:00",
      timeZone: "UTC",
      latitude: 0,
      longitude: 0,
      verified: false,
      sourceEvidence: { description: "Birth record", location: "private test fixture", sha256: evidenceHash },
    },
    category: "first-job",
    actualDateRange: { start: "2020-06-01", end: "2020-06-01" },
    datePrecision: "day",
    birthTimeConfidence: "verified-exact",
    verificationStatus: "user-reported",
    sourceEvidence: { description: "Employment record", location: "private test fixture", sha256: evidenceHash },
    relevantHouses: [2, 6, 10, 11],
    runningDasha: { mahadasha: "Ketu", bhukti: "Venus", antara: "Sun" },
  };
}

function memoryEventRepository() {
  const submissions = new Map();
  const audit = [];
  let nextId = 0;
  return {
    submissions,
    audit,
    repository: {
      async createPending(input) {
        if ([...submissions.values()].some((record) =>
          record.dataset === input.dataset && record.eventId === input.event.eventId)) return null;
        const record = {
          id: `event-submission-${++nextId}`,
          dataset: input.dataset,
          eventId: input.event.eventId,
          profileId: input.event.profileId,
          payload: structuredClone(input.event),
          payloadSha256: input.payloadSha256,
          birthEvidenceMetadata: structuredClone(input.birthEvidenceMetadata),
          eventEvidenceMetadata: structuredClone(input.eventEvidenceMetadata),
          birthEvidenceChecksum: input.birthEvidenceChecksum,
          eventEvidenceChecksum: input.eventEvidenceChecksum,
          status: "PENDING",
          submittedByUserId: input.submittedByUserId,
          submittedAt: input.submittedAt,
          reviewRequestedAt: input.reviewRequestedAt,
          reviewedByUserId: null,
          reviewedAt: null,
          birthReviewNotes: null,
          eventReviewNotes: null,
          approvedEvent: null,
        };
        submissions.set(record.id, record);
        audit.push({
          id: `audit-${audit.length + 1}`,
          submissionId: record.id,
          actorUserId: input.submittedByUserId,
          action: "SUBMITTED",
          details: {
            payloadSha256: record.payloadSha256,
            birthEvidenceChecksum: record.birthEvidenceChecksum,
            eventEvidenceChecksum: record.eventEvidenceChecksum,
          },
          createdAt: input.submittedAt,
        });
        return record;
      },
      async findSubmission(id) {
        return submissions.get(id) ?? null;
      },
      async transitionPending(input) {
        const record = submissions.get(input.id);
        if (!record || record.status !== "PENDING"
          || record.submittedByUserId === input.reviewedByUserId) return false;
        Object.assign(record, {
          status: input.action,
          reviewedByUserId: input.reviewedByUserId,
          reviewedAt: input.reviewedAt,
          birthReviewNotes: input.birthReviewNotes,
          eventReviewNotes: input.eventReviewNotes,
          approvedEvent: input.approvedEvent,
        });
        audit.push({
          id: `audit-${audit.length + 1}`,
          submissionId: record.id,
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
        });
        return true;
      },
    },
  };
}

async function submit(repository, inputEvent = event(), dataset = "validation") {
  return createKpEventSubmission(repository, dataset, inputEvent, "submitter", new Date("2026-01-01T00:00:00.000Z"));
}

test("event review rejects the submitter and permits a different reviewer", async () => {
  const memory = memoryEventRepository();
  const submission = await submit(memory.repository);
  const samePerson = await decideKpEventSubmission(memory.repository, {
    submissionId: submission.id,
    reviewerUserId: "submitter",
    action: "APPROVED",
    birthReviewNotes: "Birth source checked.",
    eventReviewNotes: "Employment source checked.",
  });
  assert.equal(samePerson.status, "SUBMITTER_CANNOT_REVIEW");

  const result = await decideKpEventSubmission(memory.repository, {
    submissionId: submission.id,
    reviewerUserId: "independent-reviewer",
    action: "APPROVED",
    birthReviewNotes: "Birth source checked.",
    eventReviewNotes: "Employment source checked.",
    now: new Date("2026-01-02T00:00:00.000Z"),
  });
  assert.equal(result.status, "APPROVED");
  assert.equal(result.reviewedByUserId, "independent-reviewer");
  assert.equal(result.approvedEvent.birth.verified, true);
  assert.equal(result.approvedEvent.verificationStatus, "verified");
});

test("event review rejects duplicate, concurrent, and replayed decisions", async () => {
  const memory = memoryEventRepository();
  const submission = await submit(memory.repository);
  const decision = (reviewerUserId) => decideKpEventSubmission(memory.repository, {
    submissionId: submission.id,
    reviewerUserId,
    action: "APPROVED",
    birthReviewNotes: "Birth source checked.",
    eventReviewNotes: "Employment source checked.",
  });
  const concurrent = await Promise.all([decision("reviewer-a"), decision("reviewer-b")]);
  assert.equal(concurrent.filter((item) => item.status === "APPROVED").length, 1);
  assert.equal(concurrent.filter((item) => item.status === "ALREADY_DECIDED").length, 1);
  assert.equal((await decision("reviewer-c")).status, "ALREADY_DECIDED");
  assert.equal(memory.audit.filter((entry) => entry.action === "APPROVED").length, 1);
});

test("event submission preserves immutable evidence metadata and append-only review history", async () => {
  const memory = memoryEventRepository();
  const submittedEvent = event();
  const submission = await submit(memory.repository, submittedEvent);
  const originalPayloadHash = submission.payloadSha256;
  submittedEvent.sourceEvidence.description = "mutated after submission";
  assert.equal(submission.payload.sourceEvidence.description, "Employment record");
  assert.equal(submission.eventEvidenceMetadata.description, "Employment record");

  await decideKpEventSubmission(memory.repository, {
    submissionId: submission.id,
    reviewerUserId: "independent-reviewer",
    action: "REJECTED",
    birthReviewNotes: "Birth source checked.",
    eventReviewNotes: "Event evidence insufficient.",
  });
  assert.equal(submission.payloadSha256, originalPayloadHash);
  assert.deepEqual(memory.audit.map((entry) => entry.action), ["SUBMITTED", "REJECTED"]);
  assert.equal(memory.audit[0].details.payloadSha256, originalPayloadHash);

  const migration = readFileSync(
    "prisma/migrations/20261203112800_kp_historical_event_review/migration.sql",
    "utf8",
  );
  assert.match(migration, /BEFORE UPDATE OR DELETE ON "KpEventSubmission"/);
  assert.match(migration, /BEFORE UPDATE OR DELETE ON "KpEventReviewAudit"/);
  assert.match(migration, /allow only one pending-to-final review transition/);
});

test("event API derives submitter and reviewer identities from authenticated sessions", async () => {
  const memory = memoryEventRepository();
  const submittedPayload = JSON.stringify({
    schemaVersion: 1,
    dataset: "validation",
    coverage: [],
    events: [event()],
  });
  const auth = async () => ({ status: 200, user: { id: "authenticated-user" } });
  const submitResponse = await handleSuperAdminKpAccuracy(
    new Request("https://example.test/api", {
      method: "POST",
      body: JSON.stringify({
        action: "submit-event",
        collection: "validation-events",
        format: "json",
        content: submittedPayload,
        eventId: "event-one",
        submittedByUserId: "spoofed-submitter",
      }),
    }),
    {
      authorize: auth,
      readBody: async (request) => request.json(),
      loadDashboard: () => ({}),
      existingEventIds: () => [],
      createEventSubmission: (dataset, submittedEvent, userId) =>
        createKpEventSubmission(memory.repository, dataset, submittedEvent, userId),
    },
  );
  assert.equal(submitResponse.status, 200);
  const record = [...memory.submissions.values()][0];
  assert.equal(record.submittedByUserId, "authenticated-user");

  const reviewResponse = await handleSuperAdminKpAccuracy(
    new Request("https://example.test/api", {
      method: "POST",
      body: JSON.stringify({
        action: "review-event",
        submissionId: record.id,
        decision: "APPROVED",
        confirmSourceReviewed: true,
        birthReviewNotes: "Birth source checked.",
        eventReviewNotes: "Employment source checked.",
        reviewerUserId: "spoofed-reviewer",
      }),
    }),
    {
      authorize: async () => ({ status: 200, user: { id: "authenticated-reviewer" } }),
      readBody: async (request) => request.json(),
      loadDashboard: () => ({}),
      decideEventSubmission: (input) => decideKpEventSubmission(memory.repository, input),
    },
  );
  assert.equal(reviewResponse.status, 200);
  assert.equal(record.reviewedByUserId, "authenticated-reviewer");

  let decisionCalled = false;
  const unauthorizedResponse = await handleSuperAdminKpAccuracy(
    new Request("https://example.test/api", { method: "POST", body: "{}" }),
    {
      authorize: async (_request, roles) => {
        assert.deepEqual(roles, ["SUPER_ADMIN"]);
        return { status: 403, user: null };
      },
      readBody: async () => { decisionCalled = true; return {}; },
      loadDashboard: () => ({}),
    },
  );
  assert.equal(unauthorizedResponse.status, 403);
  assert.equal(decisionCalled, false);
});

test("event submissions enforce dataset separation and only approved events reach validation backtests", async () => {
  const memory = memoryEventRepository();
  const development = await submit(memory.repository, event("development-event"), "development");
  const validation = await submit(memory.repository, event("validation-event"), "validation");
  await decideKpEventSubmission(memory.repository, {
    submissionId: development.id,
    reviewerUserId: "reviewer",
    action: "APPROVED",
    birthReviewNotes: "Birth source checked.",
    eventReviewNotes: "Event source checked.",
  });
  await decideKpEventSubmission(memory.repository, {
    submissionId: validation.id,
    reviewerUserId: "reviewer",
    action: "APPROVED",
    birthReviewNotes: "Birth source checked.",
    eventReviewNotes: "Event source checked.",
  });

  const source = (dataset) => ({
    schemaVersion: 1,
    dataset,
    coverage: [],
    events: [],
  });
  const validationDataset = source("validation");
  const mergedValidation = includeApprovedKpEventSubmissions(validationDataset, [...memory.submissions.values()]);
  assert.deepEqual(mergedValidation.events.map((item) => item.eventId), ["validation-event"]);
  const backtest = evaluateKpBacktest(mergedValidation, []);
  assert.equal(backtest.verifiedEventCount, 1);
  assert.equal(backtest.sampleSize, 0);

  const developmentDataset = source("development");
  const mergedDevelopment = includeApprovedKpEventSubmissions(developmentDataset, [...memory.submissions.values()]);
  assert.deepEqual(mergedDevelopment.events.map((item) => item.eventId), ["development-event"]);
  assert.throws(() => parseKpEventImport(JSON.stringify({
    ...source("development"),
    events: [event("wrong-dataset-event")],
  }), "json", "validation"), /dataset "validation"/i);
});
