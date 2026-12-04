import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  calculateKpHistoricalKundali,
  computeKpBirthDataHmac,
  getKpBirthHmacKeyring,
  KpHistoricalKundaliInputError,
  parseKpHistoricalKundaliCsv,
  secureKpHmacEquals,
} from "../src/server/kp-historical-kundali.ts";
import { backfillKpHistoricalBirthDataHmac } from "../src/server/kp-historical-hmac-backfill.ts";
import { withdrawKpHistoricalKundali } from "../src/server/kp-historical-withdrawal.ts";
import {
  handleSuperAdminKpLearning,
} from "../src/server/super-admin-kp-learning-handler.ts";

const testHmacKeyV1 = Buffer.alloc(32, 7).toString("base64url");
const testHmacKeyV2 = Buffer.alloc(32, 8).toString("base64url");
const testHmacEnvironment = {
  KP_BIRTH_HMAC_KEY_VERSION: "V1",
  KP_BIRTH_HMAC_KEY_V1: testHmacKeyV1,
};

function consentEvidence(personReferenceId, type) {
  return {
    affirmativeAction: "AFFIRMATIVE",
    disclosureVersion: type === "storage" ? "kp-storage-consent-v1" : "kp-research-consent-v2",
    attestingPersonReferenceId: personReferenceId,
    evidenceSource: "SIGNED_DOCUMENT",
    evidenceReference: `${type}-evidence-001`,
  };
}

function baseRecord(overrides = {}) {
  const personReferenceId = overrides.personReferenceId ?? "PSEUDO-TEST-001";
  return {
    personReferenceId,
    dateOfBirth: "1990-05-15",
    exactBirthTime: "10:30:00",
    birthCity: "Mumbai",
    latitude: 19.076,
    longitude: 72.8777,
    timeZone: "Asia/Kolkata",
    birthTimeAccuracy: "exact",
    birthTimeSource: "Time recorded on an original municipal birth certificate",
    gender: null,
    storageConsent: consentEvidence(personReferenceId, "storage"),
    researchConsent: consentEvidence(personReferenceId, "research"),
    ...overrides,
  };
}

function fakeCalculateChart(input) {
  return {
    kp: {
      planets: [{ name: "Moon", longitude: 120, nakshatra: { name: "Magha" } }],
      cusps: Array.from({ length: 12 }, (_, index) => ({ house: index + 1, longitude: index * 30 })),
    },
    kpReport: { vimshottariDasha: { startingMahadasha: "Venus", mahadashas: [] } },
    provenance: { engineVersion: "@swisseph/node test-fixture", calculatedAt: "2026-12-04T12:00:00.000Z" },
  };
}

test("historical Kundali manual entry uses local calculation output and requires verifiable separate consent", () => {
  const record = calculateKpHistoricalKundali(baseRecord(), fakeCalculateChart, new Date(), testHmacEnvironment);
  assert.equal(record.personReferenceId, "PSEUDO-TEST-001");
  assert.equal(record.ayanamsa, "Krishnamurti");
  assert.equal(record.calculatedChart.planetaryPositions.length, 1);
  assert.equal(record.calculatedChart.cuspalPositions.length, 12);
  assert.equal(record.calculatedChart.moonNakshatra, "Magha");
  assert.equal(record.engineVersion, "@swisseph/node test-fixture");
  assert.match(record.birthDataHmac, /^[a-f0-9]{64}$/);
  assert.equal(record.birthDataHmacKeyVersion, "V1");
  assert.equal(record.consentEvidence.length, 2);
  assert.match(record.consentEvidence[0].disclosureSha256, /^[a-f0-9]{64}$/);
  assert.equal(record.legacyBirthDataSha256.length, 64);

  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ researchConsent: null }), fakeCalculateChart, new Date(), testHmacEnvironment),
    (error) => error instanceof KpHistoricalKundaliInputError && error.code === "CONSENT_EVIDENCE_REQUIRED",
  );
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ consentStorage: true, consentResearch: true }), fakeCalculateChart, new Date(), testHmacEnvironment),
    (error) => error instanceof KpHistoricalKundaliInputError && error.code === "CONSENT_EVIDENCE_REQUIRED",
  );
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ storageConsent: consentEvidence("OTHER-PSEUDO", "storage") }), fakeCalculateChart, new Date(), testHmacEnvironment),
    (error) => error instanceof KpHistoricalKundaliInputError && error.code === "CONSENT_EVIDENCE_REQUIRED",
  );
});

test("historical Kundali integrates with the existing local Swiss Ephemeris chart engine", () => {
  const record = calculateKpHistoricalKundali(baseRecord(), undefined, new Date(), testHmacEnvironment);
  assert.equal(record.calculatedChart.cuspalPositions.length, 12);
  assert.equal(record.calculatedChart.planetaryPositions.length, 9);
  assert.equal(record.calculatedChart.moonNakshatra.length > 0, true);
  assert.match(record.engineVersion, /swisseph/i);
  assert.ok(record.calculatedChart.vimshottariDasha);
});

test("historical Kundali rejects unknown or invalid birth values", () => {
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ birthTimeAccuracy: "unknown" }), fakeCalculateChart, new Date(), testHmacEnvironment),
    /supported birth-time accuracy/,
  );
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ dateOfBirth: "1990-02-30" }), fakeCalculateChart, new Date(), testHmacEnvironment),
    /invalid birth|valid birth|date/,
  );
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ latitude: 91 }), fakeCalculateChart, new Date(), testHmacEnvironment),
    /Latitude/,
  );
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord({ personReferenceId: "customer@example.com" }), fakeCalculateChart, new Date(), testHmacEnvironment),
    /non-identifying/,
  );
});

test("historical Kundali CSV import validates header, consents, limits, and duplicate records", () => {
  const headers = [
    "personReferenceId", "dateOfBirth", "exactBirthTime", "birthCity", "latitude", "longitude",
    "timeZone", "birthTimeAccuracy", "birthTimeSource", "gender", "storageConsentVersion",
    "storageAffirmativeAction", "storageAttestingPersonReferenceId", "storageEvidenceSource",
    "storageEvidenceReference", "researchConsentVersion", "researchAffirmativeAction",
    "researchAttestingPersonReferenceId", "researchEvidenceSource", "researchEvidenceReference",
  ];
  const header = headers.join(",");
  const rowFor = (reference = "PSEUDO-CSV-001") => [
    reference, "1990-05-15", "10:30:00", "Mumbai", "19.076", "72.8777", "Asia/Kolkata", "exact",
    "Original certificate", "", "kp-storage-consent-v1", "AFFIRMATIVE", reference, "SIGNED_DOCUMENT",
    "storage-evidence-001", "kp-research-consent-v2", "AFFIRMATIVE", reference, "SIGNED_DOCUMENT",
    "research-evidence-001",
  ].join(",");
  const row = rowFor();
  const inputs = parseKpHistoricalKundaliCsv(`${header}\n${row}\n`);
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].storageConsent.affirmativeAction, "AFFIRMATIVE");
  assert.equal(inputs[0].researchConsent.evidenceReference, "research-evidence-001");

  assert.throws(
    () => parseKpHistoricalKundaliCsv(`${header}\n${row.replace("AFFIRMATIVE", "NONE")}\n`),
    /consent evidence/,
  );
  assert.throws(
    () => parseKpHistoricalKundaliCsv("wrong,header\nvalue,row"),
    /exact header/,
  );
  assert.throws(
    () => parseKpHistoricalKundaliCsv(`${header}\n${Array.from({ length: 26 }, (_, index) => rowFor(`PSEUDO-CSV-${String(index).padStart(3, "0")}`)).join("\n")}`),
    /25/,
  );

  const records = [baseRecord(), baseRecord({ personReferenceId: "PSEUDO-TEST-002" })]
    .map((record) => calculateKpHistoricalKundali(record, fakeCalculateChart, new Date(), testHmacEnvironment));
  assert.equal(records[0].birthDataHmac, records[1].birthDataHmac);
  assert.equal(records[0].legacyBirthDataSha256, records[1].legacyBirthDataSha256);
});

test("birth-data HMAC is deterministic, versioned, rotation-compatible, and fails closed without a secret", () => {
  const birthData = {
    dateOfBirth: "1990-05-15",
    exactBirthTime: "10:30:00",
    timeZone: "Asia/Kolkata",
    latitude: 19.076,
    longitude: 72.8777,
  };
  const keyV1 = Buffer.from(testHmacKeyV1, "base64url");
  const keyV2 = Buffer.from(testHmacKeyV2, "base64url");
  const first = computeKpBirthDataHmac(birthData, keyV1, "V1");
  assert.equal(first, computeKpBirthDataHmac(birthData, keyV1, "V1"));
  assert.notEqual(first, computeKpBirthDataHmac({ ...birthData, longitude: 72.8778 }, keyV1, "V1"));
  assert.notEqual(first, computeKpBirthDataHmac(birthData, keyV2, "V2"));
  assert.equal(secureKpHmacEquals(first, first), true);
  assert.equal(secureKpHmacEquals(first, "0".repeat(64)), false);
  assert.throws(() => getKpBirthHmacKeyring({}), (error) => error.code === "HMAC_CONFIGURATION_UNAVAILABLE");
  assert.throws(
    () => calculateKpHistoricalKundali(baseRecord(), fakeCalculateChart, new Date(), {}),
    (error) => error.code === "HMAC_CONFIGURATION_UNAVAILABLE",
  );

  const rotatingEnvironment = {
    KP_BIRTH_HMAC_KEY_VERSION: "V2",
    KP_BIRTH_HMAC_KEY_V1: testHmacKeyV1,
    KP_BIRTH_HMAC_KEY_V2: testHmacKeyV2,
  };
  const previous = calculateKpHistoricalKundali(baseRecord(), fakeCalculateChart, new Date(), testHmacEnvironment);
  const rotated = calculateKpHistoricalKundali(baseRecord(), fakeCalculateChart, new Date(), rotatingEnvironment);
  assert.equal(rotated.birthDataHmacKeyVersion, "V2");
  assert.ok(rotated.birthDataHmacCandidates.some((candidate) =>
    candidate.keyVersion === "V1" && candidate.hash === previous.birthDataHmac));
});

test("controlled HMAC backfill creates version aliases without returning birth data", async () => {
  const record = {
    id: "db-record-001",
    dateOfBirth: "1990-05-15",
    exactBirthTime: "10:30",
    timeZone: "Asia/Kolkata",
    latitude: 19.076,
    longitude: 72.8777,
  };
  let stored = null;
  const repository = {
    async listEligible({ afterId }) {
      return afterId === null ? [record] : [];
    },
    async hasConflictingHmac() {
      return false;
    },
    async storeHmacs(input) {
      stored = input;
      return true;
    },
  };
  const environment = {
    KP_BIRTH_HMAC_KEY_VERSION: "V2",
    KP_BIRTH_HMAC_KEY_V1: testHmacKeyV1,
    KP_BIRTH_HMAC_KEY_V2: testHmacKeyV2,
  };
  await assert.rejects(
    () => backfillKpHistoricalBirthDataHmac(repository, environment, 10),
    /Super Admin audit actor/,
  );
  const result = await backfillKpHistoricalBirthDataHmac(repository, environment, 10, false, "super-admin");
  assert.deepEqual(result, { scanned: 1, ready: 1, updated: 1, conflicts: 0, dryRun: false });
  assert.equal(stored.current.keyVersion, "V2");
  assert.equal(stored.actorUserId, "super-admin");
  assert.deepEqual(stored.candidates.map((candidate) => candidate.keyVersion), ["V1", "V2"]);
  assert.equal(JSON.stringify(result).includes(record.dateOfBirth), false);

  let writes = 0;
  const preview = await backfillKpHistoricalBirthDataHmac(repository, environment, 10, true);
  assert.deepEqual(preview, { scanned: 1, ready: 1, updated: 0, conflicts: 0, dryRun: true });
  assert.equal(writes, 0);

  const conflicting = await backfillKpHistoricalBirthDataHmac({
    ...repository,
    async hasConflictingHmac() { return true; },
    async storeHmacs() { writes++; return true; },
  }, environment, 10, false, "super-admin");
  assert.deepEqual(conflicting, { scanned: 1, ready: 0, updated: 0, conflicts: 1, dryRun: false });
  assert.equal(writes, 0);
});

test("consent withdrawal purges birth, chart, review, hash, and attestation data but preserves append-only audit", async () => {
  const state = {
    record: {
      id: "db-record-withdrawal",
      consentVersion: "kp-historical-consent-v2",
      dataset: "VALIDATION",
      recordId: "PSEUDO-RECORD",
      personReferenceId: "PSEUDO-PERSON",
      dateOfBirth: "1990-05-15",
      exactBirthTime: "10:30:00",
      birthCity: "Mumbai",
      latitude: 19.076,
      longitude: 72.8777,
      timeZone: "Asia/Kolkata",
      birthTimeAccuracy: "exact",
      birthTimeSource: "Original certificate",
      gender: "female",
      ayanamsa: "Krishnamurti",
      calculatedChart: { planets: [{ longitude: 120 }] },
      engineVersion: "Swiss Ephemeris test version",
      calculatedAt: new Date("2026-01-01T00:00:00Z"),
      birthDataSha256: "a".repeat(64),
      birthDataHmac: "b".repeat(64),
      birthDataHmacKeyVersion: "V1",
      reviewNotes: "Review note includes person@example.test and private birth information",
    },
    consents: [
      { status: "GRANTED", attestingPersonReferenceId: "PSEUDO-PERSON", evidenceReference: "storage-evidence-001" },
      { status: "GRANTED", attestingPersonReferenceId: "PSEUDO-PERSON", evidenceReference: "research-evidence-001" },
    ],
    aliases: [{ keyVersion: "V1", hash: "b".repeat(64) }],
    audit: [{ action: "CREATED", details: { dataset: "PENDING_REVIEW" } }],
  };
  const transactionalRepository = {
    async findRecord() {
      return { id: state.record.id, consentVersion: state.record.consentVersion, dataset: state.record.dataset };
    },
    async withdrawConsents(_recordId, withdrawnAt) {
      for (const consent of state.consents) {
        consent.status = "WITHDRAWN";
        consent.withdrawnAt = withdrawnAt;
        consent.attestingPersonReferenceId = null;
        consent.evidenceReference = null;
      }
    },
    async purgeRecord(_recordId, withdrawnAt) {
      Object.assign(state.record, {
        dataset: "WITHDRAWN",
        recordId: null,
        personReferenceId: null,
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
        calculatedChart: null,
        engineVersion: null,
        calculatedAt: null,
        birthDataSha256: null,
        birthDataHmac: null,
        birthDataHmacKeyVersion: null,
        reviewNotes: null,
        consentWithdrawnAt: withdrawnAt,
      });
      return 1;
    },
    async purgeHmacAliases() {
      state.aliases = [];
    },
    async createAudit(_id, actorUserId, consentVersion) {
      state.audit.push({
        action: "CONSENT_WITHDRAWN",
        actorUserId,
        details: { consentVersion, birthDataAndChartPurged: true },
      });
    },
  };
  const result = await withdrawKpHistoricalKundali(
    transactionalRepository,
    "PSEUDO-RECORD",
    "super-admin",
    new Date("2026-01-02T00:00:00Z"),
  );
  assert.equal(result, true);
  for (const field of [
    "recordId", "personReferenceId", "dateOfBirth", "exactBirthTime", "birthCity", "latitude",
    "longitude", "timeZone", "birthTimeAccuracy", "birthTimeSource", "gender", "ayanamsa",
    "calculatedChart", "engineVersion", "calculatedAt", "birthDataSha256", "birthDataHmac",
    "birthDataHmacKeyVersion", "reviewNotes",
  ]) assert.equal(state.record[field], null, `${field} must be purged`);
  assert.equal(state.consents.every((consent) => consent.status === "WITHDRAWN"
    && consent.attestingPersonReferenceId === null && consent.evidenceReference === null), true);
  assert.equal(state.aliases.length, 0);
  assert.equal(state.audit[0].action, "CREATED");
  assert.equal(state.audit[1].actorUserId, "super-admin");
  assert.equal(JSON.stringify(state.audit).includes("person@example.test"), false);
});

test("withdrawal errors propagate so the surrounding database transaction can roll back", async () => {
  const calls = [];
  const state = { consentStatus: "GRANTED", dataset: "PENDING_REVIEW" };
  const repository = {
    async findRecord() { return { id: "db-record", consentVersion: "kp-historical-consent-v2", dataset: "PENDING_REVIEW" }; },
    async withdrawConsents() { state.consentStatus = "WITHDRAWN"; calls.push("consent-withdrawal"); },
    async purgeRecord() { state.dataset = "WITHDRAWN"; calls.push("record-purge"); throw new Error("synthetic transaction failure"); },
    async purgeHmacAliases() { calls.push("alias-purge"); },
    async createAudit() { calls.push("audit"); },
  };
  const transaction = async (operation) => {
    const snapshot = { ...state };
    try {
      return await operation(repository);
    } catch (error) {
      Object.assign(state, snapshot);
      throw error;
    }
  };
  await assert.rejects(
    () => transaction((repo) => withdrawKpHistoricalKundali(repo, "record", "admin")),
    /synthetic transaction failure/,
  );
  assert.deepEqual(calls, ["consent-withdrawal", "record-purge"]);
  assert.deepEqual(state, { consentStatus: "GRANTED", dataset: "PENDING_REVIEW" });
});

test("privacy migration is additive and defines lifecycle, foreign-key, consent, and append-only guards", async () => {
  const migration = await readFile(
    new URL("../prisma/migrations/20261205120000_kp_historical_privacy_integrity/migration.sql", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(migration, /\bDROP\s+(?:TABLE|COLUMN)\b/i);
  assert.match(migration, /ALTER COLUMN "recordId" TYPE TEXT/);
  assert.match(migration, /REFERENCES "KpHistoricalKundaliRecord"\("id"\)\s+ON DELETE RESTRICT/i);
  assert.match(migration, /"guardKpHistoricalKundaliRecordMutation"/);
  assert.match(migration, /"guardKpHistoricalKundaliConsentMutation"/);
  assert.match(migration, /"guardKpHistoricalKundaliAuditInsert"/);
  assert.match(migration, /"KpHistoricalKundaliAuditLog_no_truncate_trigger"/);
  assert.match(migration, /I explicitly consent to LIFE storing my birth details/);
  assert.match(migration, /I separately explicitly consent to my pseudonymized birth details/);
  assert.match(migration, /KpHistoricalKundaliRecord_consent_state_trigger/);
});

test("Super Admin historical Kundali endpoint rejects unauthorized users before record reads", async () => {
  let reads = 0;
  const request = new Request("http://life.test/api/super-admin/kp-learning");
  const response = await handleSuperAdminKpLearning(request, {
    authorize: async () => ({ status: 403, user: { id: "normal-user" } }),
    readBody: async () => null,
    list: async () => { reads++; return { items: [], totalItems: 0 }; },
    get: async () => { reads++; return null; },
    counts: async () => ({ PENDING_REVIEW: 0, DEVELOPMENT: 0, VALIDATION: 0, REJECTED: 0, WITHDRAWN: 0 }),
    create: async () => {},
    createMany: async () => {},
    review: async () => "UPDATED",
    withdraw: async () => true,
  });
  assert.equal(response.status, 403);
  assert.equal(reads, 0);
  assert.match(await response.text(), /FORBIDDEN/);
});

test("historical Kundali pagination and two-person review preserve dataset separation", async () => {
  let reviewInput = null;
  const authorized = {
    authorize: async () => ({ status: 200, user: { id: "super-admin-two" } }),
    readBody: async () => null,
    list: async () => ({
      items: [{ id: "db-id", recordId: "PSEUDO-001", dataset: "PENDING_REVIEW", submittedByUserId: "super-admin-one" }],
      totalItems: 1,
    }),
    get: async () => null,
    counts: async () => ({ PENDING_REVIEW: 1, DEVELOPMENT: 0, VALIDATION: 0, REJECTED: 0, WITHDRAWN: 0 }),
    create: async () => {},
    createMany: async () => {},
    review: async (input) => { reviewInput = input; return "UPDATED"; },
    withdraw: async () => true,
  };
  const get = await handleSuperAdminKpLearning(
    new Request("http://life.test/api/super-admin/kp-learning?dataset=PENDING_REVIEW&page=1&pageSize=25"),
    authorized,
  );
  assert.equal(get.status, 200);
  const body = await get.json();
  assert.equal(body.pagination.totalItems, 1);
  assert.equal(body.pagination.totalPages, 1);
  assert.equal(body.items[0].dataset, "PENDING_REVIEW");

  const review = await handleSuperAdminKpLearning(
    new Request("http://life.test/api/super-admin/kp-learning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "review",
        recordId: "PSEUDO-001",
        decision: "APPROVED",
        targetDataset: "VALIDATION",
        notes: "Independent source and chart reviewed.",
        consentEvidenceReviewed: true,
      }),
    }),
    { ...authorized, readBody: async () => ({
      action: "review",
      recordId: "PSEUDO-001",
      decision: "APPROVED",
      targetDataset: "VALIDATION",
      notes: "Independent source and chart reviewed.",
      consentEvidenceReviewed: true,
    }) },
  );
  assert.equal(review.status, 200);
  assert.equal(reviewInput.reviewerUserId, "super-admin-two");
  assert.equal(reviewInput.targetDataset, "VALIDATION");
  assert.equal(reviewInput.consentEvidenceReviewed, true);
});

test("historical Kundali out-of-range and invalid pagination are rejected", async () => {
  const deps = {
    authorize: async () => ({ status: 200, user: { id: "super-admin" } }),
    readBody: async () => null,
    list: async () => ({ items: [], totalItems: 0 }),
    get: async () => null,
    counts: async () => ({ PENDING_REVIEW: 0, DEVELOPMENT: 0, VALIDATION: 0, REJECTED: 0, WITHDRAWN: 0 }),
    create: async () => {},
    createMany: async () => {},
    review: async () => "UPDATED",
    withdraw: async () => true,
  };
  const invalidSize = await handleSuperAdminKpLearning(
    new Request("http://life.test/api/super-admin/kp-learning?pageSize=101"),
    deps,
  );
  assert.equal(invalidSize.status, 400);
  assert.match(await invalidSize.text(), /INVALID_PAGINATION/);

  const outOfRange = await handleSuperAdminKpLearning(
    new Request("http://life.test/api/super-admin/kp-learning?page=2&pageSize=25"),
    deps,
  );
  assert.equal(outOfRange.status, 400);
  assert.match(await outOfRange.text(), /PAGE_OUT_OF_RANGE/);
});
