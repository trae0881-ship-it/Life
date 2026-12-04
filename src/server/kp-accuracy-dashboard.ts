import { readFileSync } from "node:fs";
import path from "node:path";
import { calculateBirthChart } from "../calculation/chart.ts";
import {
  compareKpReference,
  getKpReferenceDashboardStatus,
  parseKpReferenceImport,
  previewKpReferenceImport as previewReferencePayload,
  validateStoredKpReferenceFixtures,
  type KpReferenceFixture,
} from "../calculation/kp-benchmark.ts";
import {
  evaluateKpBacktest,
  generateKpCandidatePeriodsForCoverage,
  summarizeKpEvents,
  validateStoredKpEventDataset,
  type KpCandidatePeriod,
  type KpEventDataset,
  type KpHistoricalEvent,
} from "../calculation/kp-backtest.ts";
import type { BirthInput } from "../calculation/time.ts";
import { auditKpQuestionAnswers, KP_AUDIT_QUESTION_PROMPTS } from "./kp-question-benchmark.ts";
import {
  includeApprovedKpEventSubmissions,
  type KpEventSubmissionRecord,
} from "./kp-event-review.ts";
import type { KpPageWindow } from "./kp-dashboard-pagination.ts";

function readDataset(name: string) {
  const file = path.join(process.cwd(), "data", "kp-validation", name);
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

function referenceFixtures() {
  return validateStoredKpReferenceFixtures(readDataset("reference-fixtures.json"));
}

function eventDataset(dataset: KpEventDataset) {
  const filename = dataset === "development" ? "events-development.json" : "events-validation.json";
  return validateStoredKpEventDataset(readDataset(filename), dataset);
}

export function getKpReferenceProfileIds() {
  return referenceFixtures().map((fixture) => fixture.profileId);
}

export function getKpEventIds(dataset: KpEventDataset) {
  return eventDataset(dataset).events.map((event) => event.eventId);
}

export function loadKpAcquisitionDownload(key: string) {
  if (key === "template-json") return {
    filename: "reference-acquisition-template.json",
    contentType: "application/json; charset=utf-8",
    content: readFileSync(path.join(process.cwd(), "public", "kp-validation", "reference-acquisition-template.json"), "utf8"),
  };
  if (key === "template-csv") return {
    filename: "reference-acquisition-template.csv",
    contentType: "text/csv; charset=utf-8",
    content: readFileSync(path.join(process.cwd(), "public", "kp-validation", "reference-acquisition-template.csv"), "utf8"),
  };
  if (key === "rajpura-json") return {
    filename: "rajpura-reference-comparison.json",
    contentType: "application/json; charset=utf-8",
    content: readFileSync(path.join(process.cwd(), "data", "kp-validation", "acquisition", "rajpura-reference-comparison.json"), "utf8"),
  };
  if (key === "rajpura-csv") return {
    filename: "rajpura-reference-comparison.csv",
    contentType: "text/csv; charset=utf-8",
    content: readFileSync(path.join(process.cwd(), "data", "kp-validation", "acquisition", "rajpura-reference-comparison.csv"), "utf8"),
  };
  if (key === "rajpura-reliability") return {
    filename: "rajpura-birth-time-reliability.json",
    contentType: "application/json; charset=utf-8",
    content: readFileSync(path.join(process.cwd(), "data", "kp-validation", "acquisition", "rajpura-birth-time-reliability.json"), "utf8"),
  };
  return null;
}

function calculateReferenceComparisons(fixtures: readonly KpReferenceFixture[], includeUnverified = false) {
  const comparisons: ReturnType<typeof compareKpReference>[] = [];
  const outstandingDiscrepancies: { profileId: string; category: string; detail: string }[] = [];
  for (const fixture of fixtures.filter((item) => includeUnverified || item.reference.verified)) {
    try {
      const chart = calculateBirthChart({
        ...fixture.birth,
        ayanamsa: "Krishnamurti",
        houseSystem: "Placidus",
        nodeMode: "true",
      });
      const kp = chart.kp;
      const kpReport = chart.kpReport;
      if (kp === null || kpReport === null) throw new Error("The LIFE KP chart or KP Dasha report is unavailable.");
      const comparison = compareKpReference({
        input: chart.input,
        kp,
        kpReport,
        planets: chart.planets,
      }, fixture);
      comparisons.push(comparison);
      for (const planet of comparison.planets) {
        if (planet.tropicalLongitude.status === "outside-reference-rounding") {
          outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "planetary-tropical", detail: `${planet.planet}: ${planet.tropicalLongitude.angularDifference}° signed difference exceeds displayed-precision tolerance.` });
        }
        if (planet.siderealLongitude.status === "outside-reference-rounding") {
          outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "planetary-sidereal", detail: `${planet.planet}: ${planet.siderealLongitude.angularDifference}° signed difference exceeds displayed-precision tolerance.` });
        }
        for (const [field, matches] of Object.entries({
          sign: planet.signAgreement,
          nakshatra: planet.nakshatraAgreement,
          starLord: planet.starLordAgreement,
          subLord: planet.subLordAgreement,
          subSubLord: planet.subSubLordAgreement,
        })) {
          if (!matches) outstandingDiscrepancies.push({ profileId: fixture.profileId, category: `planetary-${field}`, detail: `${planet.planet}: ${field} differs from the reference.` });
        }
      }
      for (const cusp of comparison.cusps) {
        if (cusp.longitude.status === "outside-reference-rounding") {
          outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "cusp-longitude", detail: `Cusp ${cusp.house}: ${cusp.longitude.angularDifference}° signed difference exceeds displayed-precision tolerance.` });
        }
        for (const [field, matches] of Object.entries({
          signLord: cusp.signLordAgreement,
          starLord: cusp.starLordAgreement,
          subLord: cusp.subLordAgreement,
          subSubLord: cusp.subSubLordAgreement,
        })) {
          if (!matches) outstandingDiscrepancies.push({ profileId: fixture.profileId, category: `cusp-${field}`, detail: `Cusp ${cusp.house}: ${field} differs from the reference.` });
        }
      }
      if (comparison.ayanamsa.status === "outside-reference-rounding") {
        outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "ayanamsa", detail: `KP ayanamsa difference ${comparison.ayanamsa.angularDifference}° exceeds displayed-precision tolerance.` });
      }
      if (comparison.ascendant.status === "outside-reference-rounding") {
        outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "ascendant", detail: `Ascendant difference ${comparison.ascendant.angularDifference}° exceeds displayed-precision tolerance.` });
      }
      if (!comparison.birthDashaBalance.mahadashaLordAgreement) {
        outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "birth-dasha-lord", detail: "Mahadasha lord at birth differs from the reference." });
      }
      if (!comparison.birthDashaBalance.balanceWithinDatePrecision) {
        outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "birth-dasha-balance", detail: `Birth balance differs by ${comparison.birthDashaBalance.differenceYears} years, beyond the source date precision.` });
      }
      if (!comparison.moonNakshatra.nameAgreement || !comparison.moonNakshatra.lordAgreement) {
        outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "moon-nakshatra", detail: "KP Moon nakshatra name or lord differs from the reference." });
      }
      for (const period of comparison.dasha) {
        if (!period.matched || !period.withinReferencePrecision) {
          outstandingDiscrepancies.push({ profileId: fixture.profileId, category: "dasha-dates", detail: `${period.mahadasha}/${period.bhukti}/${period.antara}: missing or outside reference date precision.` });
        }
      }
    } catch (error) {
      outstandingDiscrepancies.push({
        profileId: fixture.profileId,
        category: "calculation-unavailable",
        detail: error instanceof Error ? error.message : "The LIFE chart could not be calculated for comparison.",
      });
    }
  }
  return { comparisons, outstandingDiscrepancies };
}

function calculateReferenceQuestionAudit(fixtures: readonly KpReferenceFixture[], comparableProfileIds: ReadonlySet<string>) {
  const profiles: { profileId: string; promptCount: number; passed: number; failures: { prompt: string; reasons: string[] }[] }[] = [];
  const failures: { profileId: string; category: string; detail: string }[] = [];
  const skippedProfileIds: string[] = [];
  for (const fixture of fixtures.filter((item) => item.reference.verified)) {
    if (!comparableProfileIds.has(fixture.profileId)) {
      skippedProfileIds.push(fixture.profileId);
      continue;
    }
    try {
      const chart = calculateBirthChart({
        ...fixture.birth,
        ayanamsa: "Krishnamurti",
        houseSystem: "Placidus",
        nodeMode: "true",
      });
      const result = auditKpQuestionAnswers(chart);
      profiles.push({ profileId: fixture.profileId, promptCount: result.tested, passed: result.passed, failures: result.failures });
      for (const failure of result.failures) {
        failures.push({
          profileId: fixture.profileId,
          category: "question-engine",
          detail: `${failure.prompt}: ${failure.reasons.join("; ")}`,
        });
      }
    } catch (error) {
      failures.push({
        profileId: fixture.profileId,
        category: "question-engine-calculation-unavailable",
        detail: error instanceof Error ? error.message : "The benchmark-linked KP question run failed.",
      });
    }
  }
  return { profiles, failures, skippedProfileIds };
}

function calculateValidationCandidates(dataset: ReturnType<typeof eventDataset>) {
  const candidates: KpCandidatePeriod[] = [];
  const failures: { profileId: string; detail: string }[] = [];
  const verifiedBirths = new Map<string, KpHistoricalEvent["birth"]>();
  const verifiedConfidences = new Map<string, KpHistoricalEvent["birthTimeConfidence"]>();
  const invalidProfiles = new Set<string>();
  for (const event of dataset.events.filter((item) => item.verificationStatus === "verified" && item.birth.verified)) {
    const previous = verifiedBirths.get(event.profileId);
    if (previous && (previous.localDate !== event.birth.localDate || previous.localTime !== event.birth.localTime
      || previous.timeZone !== event.birth.timeZone || previous.selectedOffset !== event.birth.selectedOffset
      || previous.latitude !== event.birth.latitude || previous.longitude !== event.birth.longitude)) {
      failures.push({ profileId: event.profileId, detail: "Verified historical events disagree on the profile's independently reviewed birth data." });
      invalidProfiles.add(event.profileId);
      continue;
    }
    const previousConfidence = verifiedConfidences.get(event.profileId);
    if (previousConfidence && previousConfidence !== event.birthTimeConfidence) {
      failures.push({ profileId: event.profileId, detail: "Verified historical events disagree on the profile's declared birth-time confidence." });
      invalidProfiles.add(event.profileId);
      continue;
    }
    verifiedBirths.set(event.profileId, event.birth);
    verifiedConfidences.set(event.profileId, event.birthTimeConfidence);
  }

  for (const coverage of dataset.coverage.filter((item) => item.verified)) {
    if (invalidProfiles.has(coverage.profileId)) continue;
    const birth = verifiedBirths.get(coverage.profileId);
    if (!birth) {
      failures.push({ profileId: coverage.profileId, detail: "Reviewed event coverage has no linked independently reviewed birth record for KP candidate calculation." });
      continue;
    }
    try {
      const event = dataset.events.find((item) => item.profileId === coverage.profileId
        && item.verificationStatus === "verified" && item.birth.verified);
      const accuracyByConfidence: Record<KpHistoricalEvent["birthTimeConfidence"], NonNullable<BirthInput["birthTimeAccuracy"]>> = {
        "verified-exact": "exact",
        "within-5-minutes": "within-5-minutes",
        "within-15-minutes": "within-15-minutes",
        "within-1-hour": "within-1-hour",
        approximate: "approximate",
        unknown: "approximate",
      };
      const accuracy = accuracyByConfidence[event?.birthTimeConfidence ?? "unknown"];
      const chart = calculateBirthChart({
        localDate: birth.localDate,
        localTime: birth.localTime,
        timeZone: birth.timeZone,
        selectedOffset: birth.selectedOffset,
        latitude: birth.latitude,
        longitude: birth.longitude,
        birthTimeAccuracy: accuracy,
        ayanamsa: "Krishnamurti",
        houseSystem: "Placidus",
        nodeMode: "true",
      });
      if (!chart.kp || !chart.kpReport) throw new Error("The KP chart or Dasha hierarchy is unavailable.");
      const reportChart = {
        input: chart.input,
        kp: chart.kp,
        vimshottariDasha: chart.kpReport.vimshottariDasha,
        birthTimeSensitivity: chart.kpReport.birthTimeSensitivity,
      };
      for (const category of coverage.categories) {
        candidates.push(...generateKpCandidatePeriodsForCoverage(reportChart, coverage.profileId, category, coverage));
      }
    } catch (error) {
      failures.push({
        profileId: coverage.profileId,
        detail: error instanceof Error ? error.message : "The KP chart could not be calculated from reviewed birth data.",
      });
    }
  }
  const unique = new Map<string, KpCandidatePeriod>();
  for (const candidate of candidates) {
    const key = [candidate.profileId, candidate.category, candidate.start, candidate.end, candidate.mahadasha, candidate.bhukti, candidate.antara].join("|");
    unique.set(key, candidate);
  }
  return { candidates: [...unique.values()], failures };
}

export function getKpComparisonEvidenceStatus(completedComparisons: number, comparisonDiscrepancies: number) {
  if (completedComparisons <= 0) return "NO_COMPARISON_DATA" as const;
  return comparisonDiscrepancies > 0
    ? "COMPARISON_COMPLETED_WITH_DISCREPANCIES" as const
    : "COMPARISON_COMPLETED_NO_DISCREPANCIES" as const;
}

export function getKpAccuracyDashboardData(
  approvedEventSubmissions: readonly KpEventSubmissionRecord[] = [],
  discrepancyWindow: KpPageWindow = { skip: 0, take: 25 },
) {
  const fixtures = referenceFixtures();
  const development = includeApprovedKpEventSubmissions(eventDataset("development"), approvedEventSubmissions);
  const validation = includeApprovedKpEventSubmissions(eventDataset("validation"), approvedEventSubmissions);
  const { comparisons, outstandingDiscrepancies } = calculateReferenceComparisons(fixtures);
  const independentlyComparedProfiles = comparisons.length;
  const benchmarkStatus = getKpReferenceDashboardStatus(fixtures, independentlyComparedProfiles);
  const independentStatus = benchmarkStatus.independentlyBenchmarked;
  const discrepantProfileIds = new Set(outstandingDiscrepancies.map((item) => item.profileId));
  const comparableProfileIds = new Set(comparisons.filter((comparison) => !discrepantProfileIds.has(comparison.profileId)).map((comparison) => comparison.profileId));
  const questionAudit = calculateReferenceQuestionAudit(fixtures, comparableProfileIds);
  const allDiscrepancies = [...outstandingDiscrepancies, ...questionAudit.failures];
  const { candidates, failures: candidateCalculationFailures } = calculateValidationCandidates(validation);
  const evaluatedBacktest = evaluateKpBacktest(validation, candidates);
  const backtest = candidateCalculationFailures.length ? {
    ...evaluatedBacktest,
    status: "insufficient-dataset" as const,
    predictionCoverage: null,
    correctlyIdentifiedPeriods: null,
    correctlyIdentifiedDashaWindows: null,
    missedEvents: null,
    falsePositivePeriods: null,
    uncertainResults: null,
    performancePercentages: null,
    blockers: [...evaluatedBacktest.blockers, `${candidateCalculationFailures.length} profile candidate calculation(s) failed; metrics are withheld.`],
  } : evaluatedBacktest;
  const verifiedCount = fixtures.filter((fixture) => fixture.reference.verified).length;
  const requiredReferenceProfiles = 3;
  const missingProfileSlots = Math.max(0, requiredReferenceProfiles - fixtures.length);
  const availablePlanetRows = fixtures.reduce((sum, fixture) => sum + fixture.planets.length, 0);
  const availableCuspRows = fixtures.reduce((sum, fixture) => sum + fixture.cusps.length, 0);
  const profilesMissingDashaReferences = fixtures.filter((fixture) => fixture.dashaPeriods.length === 0).length + missingProfileSlots;
  const birthTimeReliability = JSON.parse(readFileSync(
    path.join(process.cwd(), "data", "kp-validation", "acquisition", "rajpura-birth-time-reliability.json"),
    "utf8",
  )) as unknown;
  const comparisonStatus = getKpComparisonEvidenceStatus(comparisons.length, outstandingDiscrepancies.length);
  const questionStatus = questionAudit.profiles.length === 0
    ? "pending-independent-reference-profiles" as const
    : questionAudit.failures.length ? "discrepancies-found" as const : "tested-on-benchmarked-charts" as const;
  return {
    statuses: {
      internalCalculationTesting: "tracked-by-test-suite-not-runtime" as const,
      independentReferenceBenchmark: independentStatus === "benchmarked" ? "BENCHMARK_COMPLETED" as const : "BENCHMARK_PENDING" as const,
      planetaryComparison: comparisonStatus,
      cuspComparison: comparisonStatus,
      subLordComparison: comparisonStatus,
      dashaComparison: comparisonStatus,
      historicalBacktesting: backtest.status,
      predictiveValidation: backtest.status === "ready" ? "PREDICTIVE_VALIDATION_COMPLETED" as const : "PREDICTIVE_VALIDATION_PENDING" as const,
      questionEngineIndependentValidation: questionStatus,
    },
    evidenceStatuses: {
      comparison: comparisonStatus,
      benchmark: independentStatus === "benchmarked" ? "BENCHMARK_COMPLETED" as const : "BENCHMARK_PENDING" as const,
      predictiveValidation: backtest.status === "ready" ? "PREDICTIVE_VALIDATION_COMPLETED" as const : "PREDICTIVE_VALIDATION_PENDING" as const,
    },
    referenceProfiles: benchmarkStatus,
    benchmarkReport: {
      importedProfiles: fixtures.length,
      approvedProfiles: verifiedCount,
      requiredProfiles: requiredReferenceProfiles,
      missingProfileSlots,
      planetaryReferencesAvailable: availablePlanetRows,
      planetaryReferencesRequired: requiredReferenceProfiles * 9,
      missingPlanetaryReferences: Math.max(0, requiredReferenceProfiles * 9 - availablePlanetRows),
      cuspReferencesAvailable: availableCuspRows,
      cuspReferencesRequired: requiredReferenceProfiles * 12,
      missingCuspReferences: Math.max(0, requiredReferenceProfiles * 12 - availableCuspRows),
      profilesMissingDashaReferences,
      calculationDiscrepancies: outstandingDiscrepancies.length,
      remainingRequirements: [
        "Acquire and review independent reference calculations for at least three birth profiles.",
        "Provide all nine planetary rows, 12 Placidus cusps, lord chains, Moon nakshatra and birth Dasha balance for each profile.",
        "Provide reference Mahadasha, Bhukti and Antara start/end values with source precision.",
        "Keep independent reference evidence separate from LIFE-generated baseline values.",
      ],
    },
    birthTimeReliability,
    comparisons: comparisons.map((comparison) => ({
      profileId: comparison.profileId,
      referenceSoftware: comparison.referenceSoftware,
      planetCount: comparison.planets.length,
      cuspCount: comparison.cusps.length,
      planetSubLordAgreement: comparison.planets.filter((planet) => planet.subLordAgreement).length,
      planetSubLordTotal: comparison.planets.length,
      cuspSubLordAgreement: comparison.cusps.filter((cusp) => cusp.subLordAgreement).length,
      cuspSubLordTotal: comparison.cusps.length,
      dashaPeriodsMatched: comparison.dasha.filter((period) => period.matched && period.withinReferencePrecision).length,
      dashaPeriodsTotal: comparison.dasha.length,
      birthBalanceWithinDatePrecision: comparison.birthDashaBalance.balanceWithinDatePrecision,
    })),
    historicalEvents: {
      development: summarizeKpEvents(development),
      validation: summarizeKpEvents(validation),
    },
    backtest: {
      ...backtest,
      candidatePeriodsEvaluated: candidates.length,
      candidateCalculationFailures,
    },
    outstandingDiscrepancies: allDiscrepancies.slice(
      discrepancyWindow.skip,
      discrepancyWindow.skip + discrepancyWindow.take,
    ),
    discrepancyCount: allDiscrepancies.length,
    comparisonDiscrepancyCount: outstandingDiscrepancies.length,
    questionEngine: {
      existingPromptSuiteSize: KP_AUDIT_QUESTION_PROMPTS.length,
      localPromptTests: "covered-by-tests-not-runtime",
      independentChartRuns: questionAudit.profiles.length,
      questionResponsesTested: questionAudit.profiles.reduce((sum, profile) => sum + profile.promptCount, 0),
      status: questionStatus,
      profiles: questionAudit.profiles,
      skippedProfileIds: questionAudit.skippedProfileIds,
    },
    limitations: [
      "No reference outputs are bundled. Import previews do not persist data and are not counted as reviewed fixtures.",
      "A verified reference fixture requires recorded source evidence and explicit review metadata.",
      "Validation metrics remain suppressed until at least 10 verified events across 3 profiles and reviewed observation coverage are available.",
      "Backtest rates also require day-precision events, independently verified exact birth times, supported event-category rules, and successful candidate calculation across reviewed coverage.",
      "Question-engine testing on local charts is not independent benchmark validation.",
    ],
  };
}

export function previewKpReferenceImport(content: string, format: "json" | "csv") {
  const stored = referenceFixtures();
  const profilePreview = previewReferencePayload(content, format, stored.map((fixture) => fixture.profileId));
  const profileIds = profilePreview.profiles.map((profile) => profile.profileId).filter((id): id is string => id !== null);
  let comparison: ReturnType<typeof calculateReferenceComparisons> | null = null;
  if (profilePreview.profiles.length > 0
    && profilePreview.profiles.every((profile) => profile.complete)
    && new Set(profileIds).size === profileIds.length) {
    const fixtures = parseKpReferenceImport(content, format);
    comparison = calculateReferenceComparisons(fixtures, true);
  }
  return {
    ...profilePreview,
    expectedSettings: {
      ayanamsa: "Krishnamurti",
      houseSystem: "Placidus",
      nodeConfiguration: "True Rahu; Ketu exactly opposite",
    },
    comparison,
  };
}
