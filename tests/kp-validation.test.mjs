import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  KP_REFERENCE_PLANETS,
  angularDifferenceDegrees,
  compareKpReference,
  getKpReferenceDashboardStatus,
  longitudeRoundingTolerance,
  markKpReferenceVerified,
  parseKpReferenceImport,
  previewKpReferenceImport,
  validateStoredKpReferenceFixtures,
} from "../src/calculation/kp-benchmark.ts";
import {
  evaluateKpBacktest,
  generateKpCandidatePeriodsForCoverage,
  markKpBirthDataVerified,
  markKpCoverageVerified,
  markKpEventVerified,
  parseKpEventImport,
  validateStoredKpEventDataset,
} from "../src/calculation/kp-backtest.ts";
import { handleSuperAdminKpAccuracy } from "../src/server/super-admin-kp-accuracy-handler.ts";
import { getKpAccuracyDashboardData, getKpComparisonEvidenceStatus, loadKpAcquisitionDownload } from "../src/server/kp-accuracy-dashboard.ts";
import { createKpReferenceSubmission, decideKpReferenceSubmission } from "../src/server/kp-reference-review.ts";
import { readKpPageSnapshot } from "../src/server/kp-dashboard-pagination.ts";

const lordCycle = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];

function referenceFixture() {
  return {
    profileId: "synthetic-schema-test",
    birth: { localDate: "2000-01-01", localTime: "12:00:00", timeZone: "UTC", latitude: 0, longitude: 0 },
    reference: {
      software: "Synthetic unit-test values, not an external reference",
      version: "test-only",
      calculationDate: "2026-01-01",
      ayanamsa: { name: "Krishnamurti", valueDegrees: 23.7 },
      houseSystem: "Placidus",
      nodeConfiguration: "True Rahu; Ketu exactly opposite",
      longitudePrecision: { unit: "second", decimalPlaces: 0 },
      datePrecision: "day",
      sourceEvidence: {
        description: "Synthetic fixture to test parsing and comparison only.",
        location: "tests/kp-validation.test.mjs",
        sha256: "a".repeat(64),
      },
      verified: false,
    },
    ascendantLongitude: 0,
    planets: KP_REFERENCE_PLANETS.map((name, index) => ({
      name,
      tropicalLongitude: index * 30,
      siderealLongitude: index === 0 ? 359.999 : index * 30,
      sign: ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"][Math.floor((index * 30) / 30)],
      nakshatra: "Ashwini",
      starLord: lordCycle[index % 9],
      subLord: lordCycle[index % 9],
      subSubLord: lordCycle[index % 9],
    })),
    cusps: Array.from({ length: 12 }, (_, index) => ({
      house: index + 1,
      longitude: index * 30,
      signLord: lordCycle[index % 9],
      starLord: lordCycle[index % 9],
      subLord: lordCycle[index % 9],
      subSubLord: lordCycle[index % 9],
    })),
    moonNakshatra: { name: "Ashwini", lord: "Ketu" },
    birthDashaBalance: { mahadashaLord: "Ketu", remainingYears: 7 },
    dashaPeriods: [{
      mahadasha: "Ketu",
      bhukti: "Ketu",
      antara: "Ketu",
      mahadashaStart: "2000-01-01T00:00:00.000Z",
      mahadashaEnd: "2007-01-01T00:00:00.000Z",
      bhuktiStart: "2000-01-01T00:00:00.000Z",
      bhuktiEnd: "2000-05-27T00:00:00.000Z",
      antaraStart: "2000-01-01T00:00:00.000Z",
      antaraEnd: "2000-01-11T00:00:00.000Z",
    }],
  };
}

function memoryReferenceReviewRepository() {
  const submissions = new Map();
  const audit = [];
  let nextId = 0;
  const repository = {
    async createPending(input) {
      if ([...submissions.values()].some((item) => item.profileId === input.profileId && item.payloadSha256 === input.payloadSha256)) return null;
      const record = {
        ...input,
        id: `kp-submission-${++nextId}`,
        status: "PENDING",
        reviewedByUserId: null,
        reviewedAt: null,
        reviewNotes: null,
      };
      submissions.set(record.id, record);
      audit.push({ action: "SUBMITTED", actorUserId: input.submittedByUserId, submissionId: record.id });
      return record;
    },
    async listPending() {
      return [...submissions.values()].filter((item) => item.status === "PENDING");
    },
    async listRecentAudit() {
      return [...audit].reverse();
    },
    async findSubmission(id) {
      return submissions.get(id) ?? null;
    },
    async transitionPending(input) {
      const record = submissions.get(input.id);
      if (!record || record.status !== "PENDING" || record.submittedByUserId === input.reviewedByUserId) return false;
      Object.assign(record, {
        status: input.action,
        reviewedByUserId: input.reviewedByUserId,
        reviewedAt: input.reviewedAt,
        reviewNotes: input.reviewNotes,
        approvedFixture: input.approvedFixture,
      });
      audit.push({ action: input.action, actorUserId: input.reviewedByUserId, submissionId: input.id });
      return true;
    },
  };
  return { repository, submissions, audit };
}

function quoteCsv(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

test("reference import rejects incomplete profiles and unreviewed claims of verification", () => {
  const missing = referenceFixture();
  missing.cusps.pop();
  assert.throws(() => parseKpReferenceImport(JSON.stringify([missing]), "json"), /twelve cusps/i);

  const claimed = referenceFixture();
  claimed.reference.verified = true;
  assert.throws(() => parseKpReferenceImport(JSON.stringify([claimed]), "json"), /cannot be marked verified/i);
});

test("acquisition templates preview missing reference data without fabricating or verifying values", () => {
  const jsonTemplate = readFileSync(new URL("../public/kp-validation/reference-acquisition-template.json", import.meta.url), "utf8");
  const csvTemplate = readFileSync(new URL("../public/kp-validation/reference-acquisition-template.csv", import.meta.url), "utf8");
  const jsonPreview = previewKpReferenceImport(jsonTemplate, "json");
  const csvPreview = previewKpReferenceImport(csvTemplate, "csv");
  assert.equal(jsonPreview.profiles.length, 3);
  assert.equal(csvPreview.profiles.length, 3);
  for (const profile of jsonPreview.profiles) {
    assert.equal(profile.complete, false);
    assert.equal(profile.eligibleForReview, false);
    assert.equal(profile.verified, false);
    assert.ok(profile.missingFields.includes("birth.localDate"));
    assert.ok(profile.missingFields.includes("dashaPeriods.1.mahadashaStart"));
    assert.ok(profile.missingFields.some((field) => field.startsWith("planets.Sun.")));
  }
});

test("Rajpura comparison exports keep LIFE baselines distinct from private reference fields", () => {
  const packageData = JSON.parse(readFileSync(new URL("../data/kp-validation/acquisition/rajpura-reference-comparison.json", import.meta.url), "utf8"));
  const reliability = JSON.parse(readFileSync(new URL("../data/kp-validation/acquisition/rajpura-birth-time-reliability.json", import.meta.url), "utf8"));
  const downloadablePackage = loadKpAcquisitionDownload("rajpura-json");
  assert.equal(JSON.parse(downloadablePackage.content).fixtures.length, 9);
  assert.equal(loadKpAcquisitionDownload("unknown"), null);
  assert.equal(packageData.fixtures.length, 9);
  assert.deepEqual(packageData.fixtures.map((fixture) => fixture.birth.localTime), [
    "05:30:00", "05:40:00", "05:43:00", "05:44:00", "05:45:00", "05:46:00", "05:47:00", "05:50:00", "06:00:00",
  ]);
  for (const fixture of packageData.fixtures) {
    assert.equal(fixture.reference.verified, false);
    assert.equal(fixture.reference.software, "");
    assert.equal(fixture.planets[0].siderealLongitude, null);
    assert.match(fixture.lifeBaseline.provenance, /not an independent reference/i);
    assert.equal(fixture.lifeBaseline.planets.length, 9);
    assert.equal(fixture.lifeBaseline.cusps.length, 12);
  }
  assert.equal(reliability.birth.localTime, "05:45:00");
  assert.equal(reliability.birth.source, "Not documented in the supplied profile");
  assert.equal(reliability.birth.uncertaintyMinutes, null);
  assert.equal(reliability.samples.length, 9);
  assert.equal(reliability.dasha.birthMahadashaStable, true);
  assert.equal(reliability.dasha.moonNakshatraStable, true);
  assert.ok(reliability.potentiallyAffectedLifeTopics.some((topic) => topic.topic === "career"));
  assert.equal(getKpAccuracyDashboardData().referenceProfiles.importedProfiles, 0);
});

test("reference preview reports stored-ID duplicates and blocks reviewer approval eligibility", () => {
  const fixture = referenceFixture();
  const preview = previewKpReferenceImport(JSON.stringify([fixture]), "json", [fixture.profileId]);
  assert.equal(preview.profiles[0].complete, true);
  assert.equal(preview.profiles[0].eligibleForReview, false);
  assert.ok(preview.profiles[0].warnings.some((warning) => /already exists/i.test(warning)));
  assert.equal(preview.profiles[0].settings.ayanamsa, "Krishnamurti");
});

test("reference import accepts complete unverified JSON and CSV without counting a benchmark", () => {
  const fixture = referenceFixture();
  const json = parseKpReferenceImport(JSON.stringify({ fixtures: [fixture] }), "json");
  assert.equal(json.length, 1);
  assert.equal(json[0].reference.verified, false);
  assert.equal(getKpReferenceDashboardStatus([...json, { ...json[0], profileId: "other" }, { ...json[0], profileId: "third" }]).independentlyBenchmarked, "pending");
  const reviewedButNotCompared = [fixture, { ...fixture, profileId: "other" }, { ...fixture, profileId: "third" }].map((item) =>
    markKpReferenceVerified(item, { reviewer: "reviewer", reviewedAt: "2026-01-02T00:00:00.000Z", notes: "Source reviewed." }));
  assert.equal(getKpReferenceDashboardStatus(reviewedButNotCompared).independentlyBenchmarked, "incomplete");

  const csv = `profileId,fixtureJson\r\n${fixture.profileId},${quoteCsv(JSON.stringify(fixture))}`;
  assert.equal(parseKpReferenceImport(csv, "csv")[0].profileId, fixture.profileId);
});

test("reference calculation and Dasha dates use strict calendar and timezone validation", () => {
  for (const invalidDate of ["2026-02-31", "2025-02-29", "2026-13-01", "2026-01-00", "not-a-date"]) {
    const invalidReferenceDate = referenceFixture();
    invalidReferenceDate.reference.calculationDate = invalidDate;
    assert.throws(() => parseKpReferenceImport(JSON.stringify([invalidReferenceDate]), "json"), /reference software\/version\/date/i);

    const invalidDashaDate = referenceFixture();
    invalidDashaDate.dashaPeriods[0].antaraEnd = invalidDate;
    assert.throws(() => parseKpReferenceImport(JSON.stringify([invalidDashaDate]), "json"), /Dasha period/i);
  }

  const leapDate = referenceFixture();
  leapDate.reference.calculationDate = "2024-02-29";
  leapDate.dashaPeriods[0] = {
    mahadasha: "Ketu",
    bhukti: "Ketu",
    antara: "Ketu",
    mahadashaStart: "2024-02-29T00:00:00.000Z",
    mahadashaEnd: "2031-02-28T00:00:00.000Z",
    bhuktiStart: "2024-02-29T00:00:00.000Z",
    bhuktiEnd: "2024-07-01T00:00:00.000Z",
    antaraStart: "2024-02-29T00:00:00.000Z",
    antaraEnd: "2024-03-10T00:00:00.000Z",
  };
  assert.equal(parseKpReferenceImport(JSON.stringify([leapDate]), "json")[0].reference.calculationDate, "2024-02-29");

  const missingTimezone = referenceFixture();
  missingTimezone.reference.calculationDate = "2026-01-01T12:00:00";
  assert.throws(() => parseKpReferenceImport(JSON.stringify([missingTimezone]), "json"), /reference software\/version\/date/i);

  const missingSecondPrecision = referenceFixture();
  missingSecondPrecision.reference.datePrecision = "second";
  missingSecondPrecision.dashaPeriods[0].antaraEnd = "2000-01-11T00:00Z";
  assert.throws(() => parseKpReferenceImport(JSON.stringify([missingSecondPrecision]), "json"), /Dasha period/i);
});

test("Dasha reference periods reject non-nested boundaries and sibling overlaps", () => {
  const outsideParent = referenceFixture();
  outsideParent.dashaPeriods[0].bhuktiEnd = "2008-01-01T00:00:00.000Z";
  assert.throws(() => parseKpReferenceImport(JSON.stringify([outsideParent]), "json"), /Dasha period .*nested/i);

  const overlappingSiblings = referenceFixture();
  overlappingSiblings.dashaPeriods.push({
    ...overlappingSiblings.dashaPeriods[0],
    bhukti: "Venus",
    bhuktiStart: "2000-05-01T00:00:00.000Z",
    bhuktiEnd: "2000-07-01T00:00:00.000Z",
    antaraStart: "2000-05-01T00:00:00.000Z",
    antaraEnd: "2000-05-11T00:00:00.000Z",
  });
  assert.throws(() => parseKpReferenceImport(JSON.stringify([overlappingSiblings]), "json"), /sibling periods cannot overlap/i);

  const adjacentAntaras = referenceFixture();
  adjacentAntaras.dashaPeriods.push({
    ...adjacentAntaras.dashaPeriods[0],
    antara: "Venus",
    antaraStart: "2000-01-11T00:00:00.000Z",
    antaraEnd: "2000-01-21T00:00:00.000Z",
  });
  assert.equal(parseKpReferenceImport(JSON.stringify([adjacentAntaras]), "json").length, 1);
});

test("reference birth times require an explicit offset for daylight-saving overlaps", () => {
  const fixture = referenceFixture();
  fixture.birth.localDate = "2021-11-07";
  fixture.birth.localTime = "01:30:00";
  fixture.birth.timeZone = "America/New_York";
  assert.throws(() => parseKpReferenceImport(JSON.stringify([fixture]), "json"), /occurs twice.*choose which UTC offset/i);
  fixture.birth.selectedOffset = "-04:00";
  assert.equal(parseKpReferenceImport(JSON.stringify([fixture]), "json")[0].birth.selectedOffset, "-04:00");
});

test("review metadata is mandatory before a stored reference can be verified", () => {
  const fixture = parseKpReferenceImport(JSON.stringify([referenceFixture()]), "json")[0];
  assert.throws(() => markKpReferenceVerified(fixture, { reviewer: "", reviewedAt: "", notes: "" }), /reviewing a KP reference requires/i);
  const verified = markKpReferenceVerified(fixture, {
    reviewer: "reviewer",
    reviewedAt: "2026-01-02T00:00:00.000Z",
    notes: "Source display and calculation settings inspected.",
  });
  assert.equal(validateStoredKpReferenceFixtures({ schemaVersion: 1, fixtures: [verified] })[0].reference.verified, true);
});

test("angular difference wraps across 0/360 and tolerances honor displayed precision", () => {
  assert.ok(Math.abs(angularDifferenceDegrees(359.999, 0.001) + 0.002) < 1e-10);
  assert.ok(Math.abs(angularDifferenceDegrees(0.001, 359.999) - 0.002) < 1e-10);
  assert.equal(longitudeRoundingTolerance({ unit: "degree", decimalPlaces: 0 }), 0.5);
  assert.equal(longitudeRoundingTolerance({ unit: "minute", decimalPlaces: 0 }), 1 / 120);
  assert.equal(longitudeRoundingTolerance({ unit: "second", decimalPlaces: 0 }), 1 / 7200);
});

test("comparison reports signed wrapped differences and source-precision, not exact, agreement", () => {
  const fixture = referenceFixture();
  const planets = fixture.planets.map((planet) => ({
    name: planet.name,
    longitude: planet.siderealLongitude,
    sign: planet.sign,
    nakshatra: { name: planet.nakshatra, lord: planet.starLord },
    sub: { lord: planet.subLord },
    subSub: { lord: planet.subSubLord },
  }));
  planets[0].longitude = 0.001;
  const tropical = fixture.planets.map((planet) => ({
    name: planet.name === "Rahu" ? "True node" : planet.name === "Ketu" ? "True Ketu" : planet.name,
    tropicalLongitude: planet.tropicalLongitude,
  }));
  const chart = {
    input: fixture.birth,
    kp: {
      ayanamsaValue: fixture.reference.ayanamsa.valueDegrees,
      planets,
      cusps: fixture.cusps.map((cusp) => ({
        house: cusp.house,
        longitude: cusp.longitude,
        signLord: cusp.signLord,
        nakshatra: { lord: cusp.starLord },
        sub: { lord: cusp.subLord },
        subSub: { lord: cusp.subSubLord },
      })),
    },
    planets: tropical,
    kpReport: {
      vimshottariDasha: {
        startingMahadasha: "Ketu",
        mahadashas: [{
          lord: "Ketu",
          start: "2000-01-01T00:00:00.000Z",
          end: "2007-01-01T00:00:00.000Z",
          balanceAtBirthYears: 7,
          antardashas: [{
            lord: "Ketu",
            start: "2000-01-01T00:00:00.000Z",
            end: "2000-05-27T00:00:00.000Z",
            pratyantardashas: [{ lord: "Ketu", start: "2000-01-01T00:00:00.000Z", end: "2000-01-11T00:00:00.000Z" }],
          }],
        }],
      },
    },
  };
  const result = compareKpReference(chart, fixture);
  assert.ok(Math.abs(result.planets[0].siderealLongitude.angularDifference - 0.002) < 1e-10);
  assert.equal(result.planets[0].siderealLongitude.status, "outside-reference-rounding");
  assert.match(result.precisionNote, /not exact agreement/);
  assert.equal(result.cusps.length, 12);
  assert.equal(result.dasha[0].withinReferencePrecision, true);
  assert.equal(result.birthDashaBalance.balanceWithinDatePrecision, true);
});

function event(profileId, index) {
  const day = String(index + 1).padStart(2, "0");
  return {
    eventId: `event-${profileId}-${index}`,
    profileId,
    birth: {
      localDate: "1980-01-01",
      localTime: "05:45:00",
      timeZone: "Asia/Kolkata",
      latitude: 30,
      longitude: 76,
      verified: false,
      sourceEvidence: { description: "Synthetic birth data for importer tests.", location: "test-only" },
    },
    category: "first-job",
    actualDateRange: { start: `2020-06-${day}`, end: `2020-06-${day}` },
    datePrecision: "day",
    birthTimeConfidence: "verified-exact",
    verificationStatus: "user-reported",
    sourceEvidence: { description: "Example event record for importer tests.", location: "test-only" },
    relevantHouses: [2, 6, 10, 11],
    runningDasha: { mahadasha: "Ketu", bhukti: "Venus", antara: "Sun" },
  };
}

test("event import separates development/validation data and does not accept unreviewed verified events", () => {
  const sample = event("profile-a", 0);
  const observationCoverage = { profileId: "profile-a", start: "2020-01-01", end: "2021-12-31", categories: ["first-job"], verified: false };
  const parsed = parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset: "development",
    coverage: [observationCoverage],
    events: [sample],
  }), "json", "development");
  assert.equal(parsed.events[0].verificationStatus, "user-reported");
  assert.deepEqual(parsed.coverage[0].categories, ["first-job"]);
  assert.throws(() => parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset: "development",
    coverage: [{ ...observationCoverage, verified: true }],
    events: [sample],
  }), "json", "development"), /cannot be marked verified/i);
  assert.throws(() => parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset: "validation",
    coverage: [],
    events: [{ ...sample, verificationStatus: "verified" }],
  }), "json", "validation"), /cannot be marked verified/i);

  const csv = `recordType,payloadJson\r\nevent,${quoteCsv(JSON.stringify(sample))}`;
  assert.equal(parseKpEventImport(csv, "csv", "development").events[0].eventId, sample.eventId);
  const ambiguous = {
    ...sample,
    birth: { ...sample.birth, localDate: "2021-11-07", localTime: "01:30:00", timeZone: "America/New_York" },
  };
  assert.throws(() => parseKpEventImport(JSON.stringify({
    schemaVersion: 1, dataset: "development", coverage: [], events: [ambiguous],
  }), "json", "development"), /occurs twice.*choose which UTC offset/i);
  ambiguous.birth.selectedOffset = "-04:00";
  assert.equal(parseKpEventImport(JSON.stringify({
    schemaVersion: 1, dataset: "development", coverage: [], events: [ambiguous],
  }), "json", "development").events[0].birth.selectedOffset, "-04:00");
  assert.throws(() => parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset: "development",
    coverage: [],
    events: [sample],
  }), "json", "validation"), /dataset "validation"/i);
  const { birth, ...withoutBirth } = sample;
  assert.throws(() => parseKpEventImport(JSON.stringify({
    schemaVersion: 1,
    dataset: "development",
    coverage: [],
    events: [withoutBirth],
  }), "json", "development"), /historical event requires.*birth/i);
});

test("event verification requires separate source review for birth data and event facts", () => {
  const review = { reviewer: "reviewer", reviewedAt: "2026-01-02T00:00:00.000Z", notes: "Birth record and event source inspected." };
  const sample = event("profile-a", 0);
  assert.throws(() => markKpEventVerified(sample, review), /cannot be verified before.*birth data/i);
  const birthReviewed = markKpBirthDataVerified(sample, review);
  assert.equal(birthReviewed.birth.verified, true);
  assert.equal(markKpEventVerified(birthReviewed, review).verificationStatus, "verified");
});

test("backtest suppresses percentages without verified events and reviewed coverage", () => {
  const dataset = validateStoredKpEventDataset({
    schemaVersion: 1,
    dataset: "validation",
    coverage: [],
    events: [],
  }, "validation");
  const result = evaluateKpBacktest(dataset, []);
  assert.equal(result.status, "pending");
  assert.equal(result.performancePercentages, null);
  assert.equal(result.sampleSize, 0);
});

test("backtest candidates use the prediction rule and stay partial for sensitive cusps", () => {
  const chart = {
    kp: {
      planets: KP_REFERENCE_PLANETS.map((name) => ({ name, significations: { houses: [2, 6, 10, 11] } })),
      cusps: Array.from({ length: 12 }, (_, index) => ({ house: index + 1, sub: { lord: "Ketu" } })),
    },
    vimshottariDasha: {
      mahadashas: [{
        lord: "Ketu", start: "2000-01-01T00:00:00.000Z", end: "2007-01-01T00:00:00.000Z",
        antardashas: [{
          lord: "Venus", start: "2000-01-01T00:00:00.000Z", end: "2000-05-01T00:00:00.000Z",
          pratyantardashas: [{ lord: "Sun", start: "2000-01-11T00:00:00.000Z", end: "2000-01-21T00:00:00.000Z" }],
        }],
      }],
    },
    birthTimeSensitivity: { status: "declared-exact", sensitiveCusps: [] },
  };
  const coverage = { start: "2000-01-01", end: "2000-12-31" };
  const periods = generateKpCandidatePeriodsForCoverage(chart, "profile-a", "first-job", coverage);
  assert.equal(periods.length, 1);
  assert.equal(periods[0].evidenceQuality, "sufficient");
  assert.equal(periods[0].mahadasha, "Ketu");
  assert.equal(periods[0].bhukti, "Venus");
  assert.equal(periods[0].antara, "Sun");
  assert.deepEqual(generateKpCandidatePeriodsForCoverage(chart, "profile-a", "major-relocation", coverage), []);

  const sensitiveChart = { ...chart, birthTimeSensitivity: { status: "sensitive", sensitiveCusps: [6] } };
  assert.equal(generateKpCandidatePeriodsForCoverage(sensitiveChart, "profile-a", "first-job", coverage)[0].evidenceQuality, "partial");
  assert.equal(generateKpCandidatePeriodsForCoverage({ ...chart, birthTimeSensitivity: undefined }, "profile-a", "first-job", coverage)[0].evidenceQuality, "partial");
});

test("backtest only reports rates after predefined profile, event, and reviewed-coverage thresholds", () => {
  const review = { reviewer: "reviewer", reviewedAt: "2026-01-02T00:00:00.000Z", notes: "Reviewed source records and coverage." };
  const coverage = ["profile-a", "profile-b", "profile-c"].map((profileId) =>
    markKpCoverageVerified({ profileId, start: "2020-01-01", end: "2021-12-31", categories: ["first-job"], verified: false }, review));
  const events = Array.from({ length: 10 }, (_, index) => {
    const profileId = ["profile-a", "profile-b", "profile-c"][index % 3];
    return markKpEventVerified(markKpBirthDataVerified(event(profileId, index), review), review);
  });
  const dataset = validateStoredKpEventDataset({ schemaVersion: 1, dataset: "validation", coverage, events }, "validation");
  const candidates = events.map((item) => ({
    profileId: item.profileId,
    category: item.category,
    start: `${item.actualDateRange.start}T00:00:00.000Z`,
    end: `${item.actualDateRange.end}T23:59:59.999Z`,
    mahadasha: item.runningDasha.mahadasha,
    bhukti: item.runningDasha.bhukti,
    antara: item.runningDasha.antara,
    evidenceQuality: "sufficient",
  }));
  const result = evaluateKpBacktest(dataset, candidates);
  assert.equal(result.status, "ready");
  assert.equal(result.sampleSize, 10);
  assert.equal(result.correctlyIdentifiedPeriods, 10);
  assert.equal(result.correctlyIdentifiedDashaWindows, 10);
  assert.equal(result.missedEvents, 0);
  assert.equal(result.falsePositivePeriods, 0);
  assert.equal(result.performancePercentages.eventDetection, 100);

  const wrongDashaCandidates = candidates.map((candidate, index) =>
    index === 0 ? { ...candidate, mahadasha: "Mars" } : candidate);
  const wrongDashaResult = evaluateKpBacktest(dataset, wrongDashaCandidates);
  assert.equal(wrongDashaResult.correctlyIdentifiedPeriods, 10);
  assert.equal(wrongDashaResult.correctlyIdentifiedDashaWindows, 9);
  assert.equal(wrongDashaResult.missedEvents, 0);

  const boundaryCandidates = events.flatMap((item) => {
    const date = item.actualDateRange.start;
    const midnight = Date.parse(`${date}T00:00:00Z`);
    const previousDate = new Date(midnight - 86_400_000).toISOString().slice(0, 10);
    const nextDate = new Date(midnight + 86_400_000).toISOString().slice(0, 10);
    const dasha = {
      profileId: item.profileId,
      category: item.category,
      mahadasha: item.runningDasha.mahadasha,
      bhukti: item.runningDasha.bhukti,
      antara: item.runningDasha.antara,
      evidenceQuality: "sufficient",
    };
    return [
      { ...dasha, start: `${previousDate}T00:00:00.000Z`, end: `${date}T00:00:00.000Z` },
      { ...dasha, start: `${date}T23:59:59.999Z`, end: `${nextDate}T00:00:00.000Z` },
    ];
  });
  const boundaryResult = evaluateKpBacktest(dataset, boundaryCandidates);
  assert.equal(boundaryResult.correctlyIdentifiedPeriods, 0);
  assert.equal(boundaryResult.falsePositivePeriods, 20);

  const noCandidates = evaluateKpBacktest(dataset, []);
  assert.equal(noCandidates.status, "insufficient-dataset");
  assert.equal(noCandidates.performancePercentages, null);
  assert.ok(noCandidates.blockers.some((item) => item.includes("false-positive rates cannot be calculated")));
  const approximateDataset = validateStoredKpEventDataset({
    schemaVersion: 1,
    dataset: "validation",
    coverage,
    events: events.map((item) => ({ ...item, birthTimeConfidence: "within-5-minutes" })),
  }, "validation");
  const uncertain = evaluateKpBacktest(approximateDataset, candidates);
  assert.equal(uncertain.sampleSize, 0);
  assert.equal(uncertain.uncertainResults, 10);
  assert.equal(uncertain.performancePercentages, null);
  const incompatibleDataset = validateStoredKpEventDataset({
    schemaVersion: 1,
    dataset: "validation",
    coverage,
    events: events.map((item) => ({ ...item, relevantHouses: [2, 7] })),
  }, "validation");
  const incompatible = evaluateKpBacktest(incompatibleDataset, candidates);
  assert.equal(incompatible.sampleSize, 0);
  assert.equal(incompatible.incompatibleEventIds.length, 10);
  assert.equal(incompatible.performancePercentages, null);
});

test("Super Admin endpoint checks authorization before exposing or previewing KP validation data", async () => {
  let loads = 0;
  let reads = 0;
  const dependencies = {
    authorize: async (_request, allowed) => {
      assert.deepEqual(allowed, ["SUPER_ADMIN"]);
      return { status: 403, user: { id: "ordinary-admin" } };
    },
    readBody: async () => { reads++; return {}; },
    loadDashboard: async () => { loads++; return {}; },
    previewReferences: () => ({}),
  };
  const getResponse = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy"), dependencies);
  assert.equal(getResponse.status, 403);
  const postResponse = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", { method: "POST" }), dependencies);
  assert.equal(postResponse.status, 403);
  assert.equal(loads, 0);
  assert.equal(reads, 0);
});

test("KP dashboard errors return only allowlisted diagnostics without sensitive error content", async () => {
  const sensitiveValues = [
    "postgresql://account:db-password@private-db.example/life",
    "SQL_PARAM=private-query-value",
    "research.person@example.test",
    "+1-202-555-0148",
    "1986-07-14",
    "Error: sensitive stack trace",
    "C:\\internal\\life\\private-module.ts",
  ];
  const failure = new Error(sensitiveValues.join("\n"));
  failure.stack = `Error: ${sensitiveValues[0]}\n    at ${sensitiveValues[6]}`;
  failure.code = "P1001";
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: "super-admin" } }),
    readBody: async () => null,
    loadDashboard: async () => { throw failure; },
  };
  const response = await handleSuperAdminKpAccuracy(
    new Request("https://life.example/api/super-admin/kp-accuracy"),
    dependencies,
  );
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.deepEqual(body, {
    error: "KP validation storage is temporarily unavailable.",
    code: "KP_DATABASE_UNAVAILABLE",
  });
  for (const sensitiveValue of sensitiveValues) {
    assert.equal(JSON.stringify(body).includes(sensitiveValue), false);
  }
});

test("KP dashboard pages empty, default, boundary, maximum, and over-100 datasets with exact metadata", async () => {
  const dependenciesFor = (count) => {
    const records = Array.from({ length: count }, (_, index) => ({ id: `record-${index}` }));
    const slice = ({ skip, take }) => records.slice(skip, skip + take);
    const pageSource = async (window) => ({ items: slice(window), totalItems: count });
    return {
      authorize: async () => ({ status: 200, user: { id: "super-admin" } }),
      readBody: async () => null,
      loadDashboard: async (window) => ({
        statuses: {},
        outstandingDiscrepancies: slice(window),
        discrepancyCount: count,
      }),
      listPendingReferenceSubmissions: pageSource,
      listRecentReferenceReviewAudit: pageSource,
      listPendingEventSubmissions: pageSource,
      listRecentEventReviewAudit: pageSource,
    };
  };
  const getPage = (dependencies, query = "") =>
    handleSuperAdminKpAccuracy(
      new Request(`https://life.example/api/super-admin/kp-accuracy${query}`),
      dependencies,
    );

  const empty = await (await getPage(dependenciesFor(0))).json();
  assert.deepEqual(empty.pendingReferenceSubmissions, []);
  assert.deepEqual(empty.pagination.pendingReferenceSubmissions, {
    page: 1, pageSize: 25, totalItems: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false,
  });

  for (const count of [1, 25]) {
    const body = await (await getPage(dependenciesFor(count))).json();
    assert.equal(body.pendingReferenceSubmissions.length, count);
    assert.equal(body.pagination.pendingReferenceSubmissions.totalItems, count);
  }

  const pageAtMaximum = await (await getPage(dependenciesFor(100), "?pageSize=100")).json();
  assert.equal(pageAtMaximum.pendingReferenceSubmissions.length, 100);
  assert.equal(pageAtMaximum.pagination.pendingReferenceSubmissions.pageSize, 100);
  assert.equal(pageAtMaximum.pagination.pendingReferenceSubmissions.hasNextPage, false);

  const over100 = dependenciesFor(250);
  const firstPage = await (await getPage(over100, "?pageSize=100")).json();
  assert.equal(firstPage.pendingReferenceSubmissions.length, 100);
  assert.equal(firstPage.pagination.pendingReferenceSubmissions.totalItems, 250);
  assert.equal(firstPage.pagination.pendingReferenceSubmissions.hasNextPage, true);
  const lastPage = await (await getPage(over100, "?pageSize=100&pendingReferenceSubmissionsPage=3&outstandingDiscrepanciesPage=3")).json();
  assert.equal(lastPage.pendingReferenceSubmissions.length, 50);
  assert.equal(lastPage.pendingReferenceSubmissions[0].id, "record-200");
  assert.deepEqual(lastPage.pagination.pendingReferenceSubmissions, {
    page: 3, pageSize: 100, totalItems: 250, totalPages: 3, hasNextPage: false, hasPreviousPage: true,
  });
  assert.equal(lastPage.outstandingDiscrepancies.length, 50);
  assert.equal(lastPage.pagination.outstandingDiscrepancies.totalItems, 250);

  const beyondLast = await getPage(over100, "?pageSize=100&pendingReferenceSubmissionsPage=4");
  assert.equal(beyondLast.status, 400);
  assert.equal((await beyondLast.json()).code, "PAGE_OUT_OF_RANGE");

  for (const query of [
    "?page=0",
    "?page=-1",
    "?page=1.5",
    "?page=9007199254740992",
    "?pageSize=0",
    "?pageSize=101",
    "?pageSize=not-a-number",
  ]) {
    const invalid = await getPage(over100, query);
    assert.equal(invalid.status, 400, query);
  }
});

test("KP database pagination uses one repeatable-read snapshot during concurrent inserts", async () => {
  const rows = [{ id: "original" }];
  let insertedDuringRead = false;
  const transactionOptions = [];
  const calls = [];
  const firstRead = await readKpPageSnapshot(
    async (operation, options) => {
      transactionOptions.push(options);
      const snapshot = [...rows];
      return operation(snapshot);
    },
    { skip: 0, take: 25 },
    {
      count: async (snapshot) => {
        calls.push(["count", snapshot.length]);
        return snapshot.length;
      },
      findMany: async (snapshot, window) => {
        calls.push(["findMany", window]);
        if (!insertedDuringRead) {
          rows.push({ id: "concurrent-insert" });
          insertedDuringRead = true;
        }
        return snapshot.slice(window.skip, window.skip + window.take);
      },
    },
  );
  assert.deepEqual(firstRead, { items: [{ id: "original" }], totalItems: 1 });
  assert.deepEqual(transactionOptions, [{ isolationLevel: "RepeatableRead" }]);
  assert.equal(calls.filter(([kind]) => kind === "count").length, 1);
  assert.equal(calls.filter(([kind]) => kind === "findMany").length, 1);

  const nextRead = await readKpPageSnapshot(
    async (operation) => operation([...rows]),
    { skip: 0, take: 25 },
    {
      count: async (snapshot) => snapshot.length,
      findMany: async (snapshot, window) => snapshot.slice(window.skip, window.skip + window.take),
    },
  );
  assert.equal(nextRead.totalItems, 2);
});

test("dashboard keeps internal, independent, historical, and predictive statuses separate with no fixtures", () => {
  const dashboard = getKpAccuracyDashboardData();
  assert.equal(dashboard.referenceProfiles.importedProfiles, 0);
  assert.equal(dashboard.referenceProfiles.verifiedReferenceFixtures, 0);
  assert.equal(dashboard.statuses.internalCalculationTesting, "tracked-by-test-suite-not-runtime");
  assert.equal(dashboard.statuses.independentReferenceBenchmark, "BENCHMARK_PENDING");
  assert.equal(dashboard.statuses.historicalBacktesting, "pending");
  assert.equal(dashboard.statuses.predictiveValidation, "PREDICTIVE_VALIDATION_PENDING");
  assert.equal(dashboard.evidenceStatuses.comparison, "NO_COMPARISON_DATA");
  assert.equal(dashboard.evidenceStatuses.benchmark, "BENCHMARK_PENDING");
  assert.equal(dashboard.evidenceStatuses.predictiveValidation, "PREDICTIVE_VALIDATION_PENDING");
  assert.equal(dashboard.comparisonDiscrepancyCount, 0);
  assert.equal(dashboard.questionEngine.independentChartRuns, 0);
  assert.equal(dashboard.questionEngine.questionResponsesTested, 0);
  assert.equal(dashboard.questionEngine.status, "pending-independent-reference-profiles");
  assert.equal(dashboard.backtest.performancePercentages, null);
  assert.equal(dashboard.benchmarkReport.requiredProfiles, 3);
  assert.equal(dashboard.benchmarkReport.missingPlanetaryReferences, 27);
  assert.equal(dashboard.benchmarkReport.missingCuspReferences, 36);
  assert.equal(dashboard.birthTimeReliability.samples.length, 9);
});

test("comparison dashboard status separates missing comparisons from completed zero-discrepancy results", () => {
  assert.equal(getKpComparisonEvidenceStatus(0, 0), "NO_COMPARISON_DATA");
  assert.equal(getKpComparisonEvidenceStatus(1, 0), "COMPARISON_COMPLETED_NO_DISCREPANCIES");
  assert.equal(getKpComparisonEvidenceStatus(1, 2), "COMPARISON_COMPLETED_WITH_DISCREPANCIES");
});

test("Super Admin import previews are explicit and never persist or verify uploaded profiles", async () => {
  const fixture = referenceFixture();
  let dashboardLoads = 0;
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: "super-admin" } }),
    readBody: async (request) => request.json(),
    loadDashboard: async () => { dashboardLoads++; return {}; },
    previewReferences: (fixtures) => ({ comparisons: fixtures.map((item) => item.profileId), outstandingDiscrepancies: [] }),
  };
  const response = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({ collection: "reference", format: "json", content: JSON.stringify([fixture]) }),
  }), dependencies);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.previewOnly, true);
  assert.equal(body.persisted, false);
  assert.equal(body.verifiedProfiles, 0);
  assert.equal(dashboardLoads, 0);
});

test("reference submission identity comes from the session and self-review is rejected", async () => {
  const fixture = referenceFixture();
  const { repository, submissions, audit } = memoryReferenceReviewRepository();
  let actorId = "submitter-user";
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: actorId } }),
    readBody: async (request) => request.json(),
    loadDashboard: async () => ({}),
    existingReferenceProfileIds: () => [],
    createReferenceSubmission: (item, submitter) =>
      createKpReferenceSubmission(repository, item, submitter),
    decideReferenceSubmission: (input) =>
      decideKpReferenceSubmission(repository, input),
  };
  const submit = () => handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "submit-reference",
      collection: "reference",
      format: "json",
      content: JSON.stringify([fixture]),
      profileId: fixture.profileId,
      submittedByUserId: "spoofed-submitter",
      reviewerUserId: "spoofed-reviewer",
      submittedAt: "1900-01-01T00:00:00.000Z",
    }),
  }), dependencies);
  const response = await submit();
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.persisted, true);
  assert.equal(body.submission.submittedByUserId, "submitter-user");
  assert.notEqual(body.submission.submittedAt, "1900-01-01T00:00:00.000Z");
  assert.equal(submissions.size, 1);
  assert.equal(audit[0].action, "SUBMITTED");
  assert.equal(submissions.get(body.submission.submissionId).sourceEvidenceChecksum, fixture.reference.sourceEvidence.sha256);
  assert.equal(submissions.get(body.submission.submissionId).sourceMetadata.software, fixture.reference.software);
  const duplicateSubmission = await submit();
  assert.equal(duplicateSubmission.status, 409);
  assert.equal((await duplicateSubmission.json()).code, "DUPLICATE_SUBMISSION");
  assert.equal(submissions.size, 1);

  actorId = "different-authorized-reviewer";
  const selfReview = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "review-reference",
      submissionId: body.submission.submissionId,
      decision: "APPROVED",
      confirmSourceReviewed: true,
      notes: "Source evidence reviewed.",
    }),
  }), { ...dependencies, authorize: async () => ({ status: 200, user: { id: "submitter-user" } }) });
  assert.equal(selfReview.status, 403);
  assert.equal((await selfReview.json()).code, "SEPARATION_OF_DUTIES");
  assert.equal(submissions.get(body.submission.submissionId).status, "PENDING");
});

test("separate Super Admin can approve once; duplicate approval replay is rejected", async () => {
  const fixture = referenceFixture();
  const { repository, audit } = memoryReferenceReviewRepository();
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: "kp-reviewer" } }),
    readBody: async (request) => request.json(),
    loadDashboard: async () => ({}),
    existingReferenceProfileIds: () => [],
    createReferenceSubmission: (item, submitter) =>
      createKpReferenceSubmission(repository, item, submitter),
    decideReferenceSubmission: (input) =>
      decideKpReferenceSubmission(repository, input),
  };
  const submissionResponse = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "submit-reference",
      collection: "reference",
      format: "json",
      content: JSON.stringify([fixture]),
      profileId: fixture.profileId,
    }),
  }), { ...dependencies, authorize: async () => ({ status: 200, user: { id: "kp-submitter" } }) });
  const submitted = await submissionResponse.json();
  const reviewRequest = () => handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "review-reference",
      submissionId: submitted.submission.submissionId,
      decision: "APPROVED",
      confirmSourceReviewed: true,
      notes: "Original output, settings, and SHA-256 checksum inspected.",
      reviewerUserId: "forged-reviewer",
    }),
  }), dependencies);

  const concurrentReviews = await Promise.all([reviewRequest(), reviewRequest()]);
  const outcomes = await Promise.all(concurrentReviews.map(async (response) => ({ status: response.status, body: await response.json() })));
  const approved = outcomes.find((outcome) => outcome.status === 200);
  const replayed = outcomes.find((outcome) => outcome.status === 409);
  assert.ok(approved);
  assert.ok(replayed);
  const body = approved.body;
  assert.equal(body.persisted, true);
  assert.equal(body.status, "APPROVED");
  assert.equal(body.reviewedByUserId, "kp-reviewer");
  assert.equal(body.verifiedFixture.reference.verified, true);
  assert.equal(body.verifiedFixture.reference.review.reviewer, "kp-reviewer");
  assert.equal(body.verifiedFixture.reference.sourceEvidence.sha256, fixture.reference.sourceEvidence.sha256);
  assert.equal(audit.at(-1).action, "APPROVED");
  assert.equal(audit.at(-1).actorUserId, "kp-reviewer");

  const replay = await reviewRequest();
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).code, "SUBMISSION_ALREADY_DECIDED");
  assert.equal(audit.filter((entry) => entry.action === "APPROVED").length, 1);
});

test("non-Super-Admin cannot review a pending reference submission", async () => {
  const { repository } = memoryReferenceReviewRepository();
  const fixture = referenceFixture();
  const submission = await createKpReferenceSubmission(repository, fixture, "submitter");
  const response = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "review-reference",
      submissionId: submission.id,
      decision: "APPROVED",
      confirmSourceReviewed: true,
      notes: "Reviewed.",
    }),
  }), {
    authorize: async () => ({ status: 403, user: { id: "ordinary-admin" } }),
    readBody: async (request) => request.json(),
    loadDashboard: async () => ({}),
    decideReferenceSubmission: (input) => decideKpReferenceSubmission(repository, input),
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "FORBIDDEN");
  assert.equal((await repository.findSubmission(submission.id)).status, "PENDING");
});

test("rejection is a terminal review decision recorded with reviewer identity", async () => {
  const { repository, audit } = memoryReferenceReviewRepository();
  const fixture = referenceFixture();
  const submission = await createKpReferenceSubmission(repository, fixture, "submitter");
  const result = await decideKpReferenceSubmission(repository, {
    submissionId: submission.id,
    reviewerUserId: "independent-reviewer",
    action: "REJECTED",
    notes: "Source evidence was not verifiable.",
    now: new Date("2026-12-03T00:00:00.000Z"),
  });
  assert.equal(result.status, "REJECTED");
  assert.equal((await repository.findSubmission(submission.id)).status, "REJECTED");
  assert.equal(audit.at(-1).action, "REJECTED");
  assert.equal(audit.at(-1).actorUserId, "independent-reviewer");
});

test("reference submissions require a source checksum and detect changes to the immutable payload", async () => {
  const missingChecksum = referenceFixture();
  delete missingChecksum.reference.sourceEvidence.sha256;
  assert.throws(
    () => createKpReferenceSubmission(memoryReferenceReviewRepository().repository, missingChecksum, "submitter"),
    /SHA-256 checksum/i,
  );
  const preview = previewKpReferenceImport(JSON.stringify([missingChecksum]), "json");
  assert.equal(preview.profiles[0].eligibleForReview, false);
  assert.ok(preview.profiles[0].warnings.some((warning) => /SHA-256 checksum/i.test(warning)));

  const { repository, submissions } = memoryReferenceReviewRepository();
  const fixture = referenceFixture();
  const submission = await createKpReferenceSubmission(repository, fixture, "submitter");
  submissions.get(submission.id).payload.planets[0].siderealLongitude = 120;
  await assert.rejects(
    () => decideKpReferenceSubmission(repository, {
      submissionId: submission.id,
      reviewerUserId: "reviewer",
      action: "APPROVED",
      notes: "Inspect immutable evidence.",
    }),
    /payload checksum does not match/i,
  );
  assert.equal((await repository.findSubmission(submission.id)).status, "PENDING");
});

test("legacy direct historical-event approval is disabled", async () => {
  const sample = event("profile-review", 0);
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: "super-admin-42" } }),
    readBody: async (request) => request.json(),
    loadDashboard: async () => ({}),
    existingEventIds: () => [],
  };
  const response = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "approve-event",
      collection: "development-events",
      format: "json",
      content: JSON.stringify({ schemaVersion: 1, dataset: "development", coverage: [], events: [sample] }),
      eventId: sample.eventId,
      confirmSourceReviewed: true,
      birthReviewNotes: "Reviewed the birth-record source.",
      eventReviewNotes: "Reviewed the event source.",
    }),
  }), dependencies);
  const body = await response.json();
  assert.equal(response.status, 410);
  assert.equal(body.code, "INDEPENDENT_REVIEW_REQUIRED");
});

test("Rajpura acquisition downloads require authorization and use a fixed allow-list", async () => {
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: "super-admin" } }),
    readBody: async () => null,
    loadDashboard: async () => ({ statuses: {} }),
    loadAcquisitionDownload: (key) => key === "rajpura-json"
      ? { filename: "rajpura-reference-comparison.json", contentType: "application/json; charset=utf-8", content: "{\"fixtures\":[]}" }
      : null,
  };
  const response = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy?download=rajpura-json"), dependencies);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Disposition"), /attachment/);
  assert.equal(await response.text(), "{\"fixtures\":[]}");
  const rejected = await handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy?download=../../secret"), dependencies);
  assert.equal(rejected.status, 404);
});
