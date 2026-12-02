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
import { getKpAccuracyDashboardData, loadKpAcquisitionDownload } from "../src/server/kp-accuracy-dashboard.ts";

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
      sourceEvidence: { description: "Synthetic fixture to test parsing and comparison only.", location: "tests/kp-validation.test.mjs" },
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

test("dashboard keeps internal, independent, historical, and predictive statuses separate with no fixtures", () => {
  const dashboard = getKpAccuracyDashboardData();
  assert.equal(dashboard.referenceProfiles.importedProfiles, 0);
  assert.equal(dashboard.referenceProfiles.verifiedReferenceFixtures, 0);
  assert.equal(dashboard.statuses.internalCalculationTesting, "tracked-by-test-suite-not-runtime");
  assert.equal(dashboard.statuses.independentReferenceBenchmark, "pending");
  assert.equal(dashboard.statuses.historicalBacktesting, "pending");
  assert.equal(dashboard.statuses.predictiveValidation, "pending");
  assert.equal(dashboard.questionEngine.independentChartRuns, 0);
  assert.equal(dashboard.questionEngine.questionResponsesTested, 0);
  assert.equal(dashboard.questionEngine.status, "pending-independent-reference-profiles");
  assert.equal(dashboard.backtest.performancePercentages, null);
  assert.equal(dashboard.benchmarkReport.requiredProfiles, 3);
  assert.equal(dashboard.benchmarkReport.missingPlanetaryReferences, 27);
  assert.equal(dashboard.benchmarkReport.missingCuspReferences, 36);
  assert.equal(dashboard.birthTimeReliability.samples.length, 9);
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

test("reference reviewer approval requires explicit confirmation and returns an unpersisted reviewed fixture", async () => {
  const fixture = referenceFixture();
  const dependencies = {
    authorize: async () => ({ status: 200, user: { id: "super-admin-42" } }),
    readBody: async (request) => request.json(),
    loadDashboard: async () => ({}),
    existingReferenceProfileIds: () => [],
  };
  const submit = (confirmSourceReviewed) => handleSuperAdminKpAccuracy(new Request("https://life.example/api/super-admin/kp-accuracy", {
    method: "POST",
    body: JSON.stringify({
      action: "approve-reference",
      collection: "reference",
      format: "json",
      content: JSON.stringify([fixture]),
      profileId: fixture.profileId,
      confirmSourceReviewed,
      notes: "Reviewed the cited reference output and settings.",
    }),
  }), dependencies);
  assert.equal((await submit(false)).status, 422);
  const response = await submit(true);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.persisted, false);
  assert.equal(body.verifiedFixture.reference.verified, true);
  assert.equal(body.verifiedFixture.reference.review.reviewer, "super-admin-42");
  assert.equal(body.verifiedFixture.reference.review.notes, "Reviewed the cited reference output and settings.");
});

test("historical-event reviewer approval independently marks birth and event evidence in an export only", async () => {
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
  assert.equal(response.status, 200);
  assert.equal(body.persisted, false);
  assert.equal(body.verifiedDataset.dataset, "development");
  assert.equal(body.verifiedDataset.events[0].birth.verified, true);
  assert.equal(body.verifiedDataset.events[0].verificationStatus, "verified");
  assert.equal(body.verifiedDataset.events[0].birth.review.notes, "Reviewed the birth-record source.");
  assert.equal(body.verifiedDataset.events[0].review.notes, "Reviewed the event source.");
  assert.equal(body.verifiedDataset.events[0].review.reviewer, "super-admin-42");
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
