import { KpValidationInputError, KP_LORDS, parseKpValidationCsv } from "./kp-benchmark.ts";
import { kpDashaPeriodQualifies, type KpReportChart } from "./kp-report.ts";
import { InputError, resolveBirthInput } from "./time.ts";

export const KP_EVENT_CATEGORIES = [
  "education",
  "first-job",
  "career-change",
  "business-start",
  "marriage",
  "property-purchase",
  "foreign-travel",
  "major-relocation",
  "financial-milestone",
  "other-important-event",
] as const;
export const KP_EVENT_BIRTH_TIME_CONFIDENCE = ["verified-exact", "within-5-minutes", "within-15-minutes", "within-1-hour", "approximate", "unknown"] as const;
export const KP_BACKTEST_MINIMUM_EVENTS = 10;
export const KP_BACKTEST_MINIMUM_PROFILES = 3;

export const KP_EVENT_TOPIC_RULES: Partial<Record<(typeof KP_EVENT_CATEGORIES)[number], { topicHouses: number[]; keyCusps: number[] }>> = {
  education: { topicHouses: [4, 5, 9], keyCusps: [4, 5] },
  "first-job": { topicHouses: [2, 6, 10, 11], keyCusps: [6, 10] },
  "career-change": { topicHouses: [2, 6, 10, 11], keyCusps: [6, 10] },
  "business-start": { topicHouses: [2, 7, 10, 11], keyCusps: [7, 10] },
  marriage: { topicHouses: [2, 7, 11], keyCusps: [7] },
  "property-purchase": { topicHouses: [4, 11, 12], keyCusps: [4] },
  "foreign-travel": { topicHouses: [3, 9, 12], keyCusps: [9, 12] },
  "financial-milestone": { topicHouses: [2, 11], keyCusps: [2, 11] },
};

export type KpEventDataset = "development" | "validation";
export type KpHistoricalEvent = {
  eventId: string;
  profileId: string;
  birth: {
    localDate: string;
    localTime: string;
    timeZone: string;
    selectedOffset?: string;
    latitude: number;
    longitude: number;
    verified: boolean;
    sourceEvidence: { description: string; location: string; sha256?: string };
    review?: { reviewer: string; reviewedAt: string; notes: string };
  };
  category: (typeof KP_EVENT_CATEGORIES)[number];
  actualDateRange: { start: string; end: string };
  datePrecision: "day" | "month" | "year";
  birthTimeConfidence: (typeof KP_EVENT_BIRTH_TIME_CONFIDENCE)[number];
  verificationStatus: "verified" | "user-reported" | "unverified";
  sourceEvidence: { description: string; location: string; sha256?: string };
  relevantHouses: number[];
  runningDasha: { mahadasha: string; bhukti: string; antara: string };
  review?: { reviewer: string; reviewedAt: string; notes: string };
};
export type KpEventCoverage = {
  profileId: string;
  start: string;
  end: string;
  categories: KpHistoricalEvent["category"][];
  verified: boolean;
  review?: { reviewer: string; reviewedAt: string; notes: string };
};
export type KpHistoricalEventDataset = {
  schemaVersion: 1;
  dataset: KpEventDataset;
  coverage: KpEventCoverage[];
  events: KpHistoricalEvent[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const isDateTime = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const hasValidReview = (value: unknown) => isRecord(value)
  && isText(value.reviewer) && isDateTime(value.reviewedAt) && isText(value.notes);

function assertEvent(event: unknown, mode: "import" | "stored"): asserts event is KpHistoricalEvent {
  if (!isRecord(event) || !isText(event.eventId) || !isText(event.profileId) || !isRecord(event.birth)
    || !isDate(event.birth.localDate) || !isText(event.birth.localTime) || !/^\d{2}:\d{2}:\d{2}$/.test(event.birth.localTime)
    || !isText(event.birth.timeZone)
    || (event.birth.selectedOffset !== undefined && !isText(event.birth.selectedOffset))
    || typeof event.birth.latitude !== "number" || !Number.isFinite(event.birth.latitude) || event.birth.latitude < -90 || event.birth.latitude > 90
    || typeof event.birth.longitude !== "number" || !Number.isFinite(event.birth.longitude) || event.birth.longitude < -180 || event.birth.longitude > 180
    || typeof event.birth.verified !== "boolean"
    || !isRecord(event.birth.sourceEvidence) || !isText(event.birth.sourceEvidence.description) || !isText(event.birth.sourceEvidence.location)
    || (event.birth.sourceEvidence.sha256 !== undefined
      && (typeof event.birth.sourceEvidence.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(event.birth.sourceEvidence.sha256)))
    || !KP_EVENT_CATEGORIES.includes(event.category as (typeof KP_EVENT_CATEGORIES)[number])
    || !isRecord(event.actualDateRange) || !isDate(event.actualDateRange.start) || !isDate(event.actualDateRange.end)
    || event.actualDateRange.start > event.actualDateRange.end
    || !["day", "month", "year"].includes(String(event.datePrecision))
    || !KP_EVENT_BIRTH_TIME_CONFIDENCE.includes(event.birthTimeConfidence as (typeof KP_EVENT_BIRTH_TIME_CONFIDENCE)[number])
    || !["verified", "user-reported", "unverified"].includes(String(event.verificationStatus))
    || !isRecord(event.sourceEvidence) || !isText(event.sourceEvidence.description) || !isText(event.sourceEvidence.location)
    || (event.sourceEvidence.sha256 !== undefined
      && (typeof event.sourceEvidence.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(event.sourceEvidence.sha256)))
    || !Array.isArray(event.relevantHouses) || event.relevantHouses.length === 0
    || event.relevantHouses.some((house) => !Number.isInteger(house) || Number(house) < 1 || Number(house) > 12)
    || !isRecord(event.runningDasha)
    || ![event.runningDasha.mahadasha, event.runningDasha.bhukti, event.runningDasha.antara].every((lord) => typeof lord === "string" && KP_LORDS.includes(lord as (typeof KP_LORDS)[number]))) {
    throw new KpValidationInputError("Each historical event requires its profile, category, actual date range and precision, birth-time confidence, verification status, evidence, relevant houses, and running Dasha/Bhukti/Antara.");
  }
  try {
    resolveBirthInput({
      localDate: event.birth.localDate,
      localTime: event.birth.localTime,
      timeZone: event.birth.timeZone,
      selectedOffset: event.birth.selectedOffset,
      latitude: event.birth.latitude,
      longitude: event.birth.longitude,
    });
  } catch (error) {
    if (error instanceof InputError) throw new KpValidationInputError(`${event.eventId}: ${error.message}`);
    throw error;
  }
  if (mode === "import" && event.birth.verified) {
    throw new KpValidationInputError(`${event.eventId}: imported birth data cannot be marked verified before source review.`);
  }
  if (event.birth.verified && !hasValidReview(event.birth.review)) {
    throw new KpValidationInputError(`${event.eventId}: verified birth data needs a reviewer, review date, and source-verification notes.`);
  }
  if (!event.birth.verified && event.birth.review !== undefined && event.birth.review !== null) {
    throw new KpValidationInputError(`${event.eventId}: unverified birth data cannot include review approval metadata.`);
  }
  if (new Set(event.relevantHouses).size !== event.relevantHouses.length) throw new KpValidationInputError(`${event.eventId}: relevant houses must be unique.`);
  if (mode === "import" && event.verificationStatus === "verified") {
    throw new KpValidationInputError(`${event.eventId}: imported events cannot be marked verified before source review.`);
  }
  if (event.verificationStatus === "verified" && (!event.birth.verified || !hasValidReview(event.review))) {
    throw new KpValidationInputError(`${event.eventId}: a verified historical event needs verified birth data and a reviewer, review date, and event-source notes.`);
  }
  if (event.verificationStatus !== "verified" && event.review !== undefined && event.review !== null) {
    throw new KpValidationInputError(`${event.eventId}: unverified events cannot include review approval metadata.`);
  }
}

function assertCoverage(coverage: unknown, mode: "import" | "stored" = "stored") {
  if (!isRecord(coverage) || !isText(coverage.profileId) || !isDate(coverage.start) || !isDate(coverage.end)
    || coverage.start > coverage.end || typeof coverage.verified !== "boolean"
    || !Array.isArray(coverage.categories) || coverage.categories.length === 0
    || coverage.categories.some((category) => !KP_EVENT_CATEGORIES.includes(category as (typeof KP_EVENT_CATEGORIES)[number]))) {
    throw new KpValidationInputError("Event coverage needs a profile identifier, valid start/end dates, covered event categories, and a verified status.");
  }
  if (new Set(coverage.categories).size !== coverage.categories.length) {
    throw new KpValidationInputError(`${coverage.profileId}: covered event categories must be unique.`);
  }
  if (mode === "import" && coverage.verified) {
    throw new KpValidationInputError(`${coverage.profileId}: imported event coverage cannot be marked verified before source review.`);
  }
  if (coverage.verified && !hasValidReview(coverage.review)) {
    throw new KpValidationInputError(`${coverage.profileId}: verified event coverage needs a reviewer, review date, and notes.`);
  }
  if (!coverage.verified && coverage.review !== undefined && coverage.review !== null) {
    throw new KpValidationInputError(`${coverage.profileId}: unverified event coverage cannot include review approval metadata.`);
  }
}

function parseEventContent(content: string, format: "json" | "csv") {
  if (format === "json") {
    const parsed: unknown = JSON.parse(content);
    if (isRecord(parsed)) return [parsed];
    throw new KpValidationInputError("Historical event JSON imports must contain a dataset object.");
  }
  const [header, ...rows] = parseKpValidationCsv(content);
  if (!header || header.length !== 2 || header[0] !== "recordType" || header[1] !== "payloadJson" || !rows.length) {
    throw new KpValidationInputError("Historical event CSV must have recordType,payloadJson columns and at least one data row.");
  }
  return rows.map(([recordType, payloadJson]) => {
    if (!payloadJson || (recordType !== "event" && recordType !== "coverage")) {
      throw new KpValidationInputError("Historical event CSV rows must use recordType event or coverage and include payloadJson.");
    }
    return { recordType, payload: JSON.parse(payloadJson) };
  });
}

export function parseKpEventImport(
  content: string,
  format: "json" | "csv",
  dataset: KpEventDataset,
): KpHistoricalEventDataset {
  let parsed: unknown;
  try {
    parsed = parseEventContent(content, format);
  } catch (error) {
    if (error instanceof KpValidationInputError) throw error;
    throw new KpValidationInputError(`Historical event ${format.toUpperCase()} could not be parsed: ${error instanceof Error ? error.message : "invalid input"}`);
  }
  const events: unknown[] = [];
  const coverage: unknown[] = [];
  for (const row of parsed as unknown[]) {
    if (format === "json") {
      if (!isRecord(row) || row.schemaVersion !== 1 || row.dataset !== dataset || !Array.isArray(row.events) || !Array.isArray(row.coverage)) {
        throw new KpValidationInputError(`Historical event JSON must use dataset "${dataset}" and contain events and coverage arrays.`);
      }
      events.push(...row.events);
      coverage.push(...row.coverage);
    } else {
      if (!isRecord(row) || !isRecord(row.payload)) throw new KpValidationInputError("Historical event CSV payloadJson must contain an object.");
      if (row.recordType === "event") events.push(row.payload);
      else coverage.push(row.payload);
    }
  }
  if (!events.length && !coverage.length) throw new KpValidationInputError("Historical event import contains no event or coverage records.");
  const eventIds = new Set<string>();
  for (const event of events) {
    assertEvent(event, "import");
    const eventId = (event as KpHistoricalEvent).eventId;
    if (eventIds.has(eventId)) throw new KpValidationInputError(`Duplicate historical event identifier ${eventId}.`);
    eventIds.add(eventId);
  }
  const coverageIds = new Set<string>();
  for (const item of coverage) {
    assertCoverage(item, "import");
    const typed = item as KpEventCoverage;
    const key = `${typed.profileId}:${typed.start}:${typed.end}`;
    if (coverageIds.has(key)) throw new KpValidationInputError(`Duplicate event coverage ${key}.`);
    coverageIds.add(key);
  }
  return { schemaVersion: 1, dataset, coverage: coverage as KpEventCoverage[], events: events as KpHistoricalEvent[] };
}

export function validateStoredKpEventDataset(value: unknown, expectedDataset: KpEventDataset): KpHistoricalEventDataset {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.dataset !== expectedDataset
    || !Array.isArray(value.coverage) || !Array.isArray(value.events)) {
    throw new KpValidationInputError(`Stored ${expectedDataset} event dataset must use schemaVersion 1 and matching events/coverage arrays.`);
  }
  const eventIds = new Set<string>();
  for (const event of value.events) {
    assertEvent(event, "stored");
    const eventId = (event as KpHistoricalEvent).eventId;
    if (eventIds.has(eventId)) throw new KpValidationInputError(`Duplicate historical event identifier ${eventId}.`);
    eventIds.add(eventId);
  }
  for (const coverage of value.coverage) assertCoverage(coverage, "stored");
  return value as unknown as KpHistoricalEventDataset;
}

export function markKpEventVerified(
  event: KpHistoricalEvent,
  review: { reviewer: string; reviewedAt: string; notes: string },
): KpHistoricalEvent {
  assertEvent(event, "stored");
  if (!event.birth.verified) {
    throw new KpValidationInputError(`${event.eventId}: event facts cannot be verified before the linked birth data is independently reviewed.`);
  }
  if (!hasValidReview(review)) throw new KpValidationInputError(`${event.eventId}: review requires reviewer identity, a valid date, and notes confirming source inspection.`);
  return { ...event, verificationStatus: "verified", review: { ...review } };
}

export function markKpBirthDataVerified(
  event: KpHistoricalEvent,
  review: { reviewer: string; reviewedAt: string; notes: string },
): KpHistoricalEvent {
  assertEvent(event, "import");
  if (!hasValidReview(review)) throw new KpValidationInputError(`${event.eventId}: birth-data review requires reviewer identity, a valid date, and source-inspection notes.`);
  return { ...event, birth: { ...event.birth, verified: true, review: { ...review } } };
}

export function markKpCoverageVerified(
  coverage: KpEventCoverage,
  review: { reviewer: string; reviewedAt: string; notes: string },
): KpEventCoverage {
  assertCoverage(coverage);
  if (!hasValidReview(review)) throw new KpValidationInputError(`${coverage.profileId}: review requires reviewer identity, a valid date, and notes confirming event-coverage evidence inspection.`);
  return { ...coverage, verified: true, review: { ...review } };
}

export type KpCandidatePeriod = {
  profileId: string;
  category: KpHistoricalEvent["category"];
  start: string;
  end: string;
  mahadasha: string;
  bhukti: string;
  antara: string;
  evidenceQuality: "sufficient" | "partial" | "insufficient";
};

export type KpBacktestResult = {
  status: "pending" | "insufficient-dataset" | "ready";
  evaluationMethod: string;
  sampleSize: number;
  profileCount: number;
  verifiedEventCount: number;
  predictionCoverage: number | null;
  correctlyIdentifiedPeriods: number | null;
  correctlyIdentifiedDashaWindows: number | null;
  missedEvents: number | null;
  falsePositivePeriods: number | null;
  uncertainResults: number | null;
  unsupportedEventCategories: string[];
  incompatibleEventIds: string[];
  performancePercentages: null | {
    eventDetection: number;
    dashaWindowIdentification: number;
    falsePositivePeriodRate: number;
  };
  blockers: string[];
};

export function generateKpCandidatePeriodsForCoverage(
  chart: KpReportChart,
  profileId: string,
  category: KpHistoricalEvent["category"],
  coverage: Pick<KpEventCoverage, "start" | "end">,
): KpCandidatePeriod[] {
  const rule = KP_EVENT_TOPIC_RULES[category];
  if (!rule) return [];
  const coveredFrom = Date.parse(`${coverage.start}T00:00:00.000Z`);
  const coveredTo = Date.parse(`${coverage.end}T23:59:59.999Z`);
  if (!Number.isFinite(coveredFrom) || !Number.isFinite(coveredTo) || coveredFrom > coveredTo) {
    throw new KpValidationInputError("Candidate generation requires a valid, ordered coverage date range.");
  }
  const firstDashaStart = Date.parse(chart.vimshottariDasha.mahadashas[0]?.start ?? "");
  const lastDashaEnd = Date.parse(chart.vimshottariDasha.mahadashas.at(-1)?.end ?? "");
  if (!Number.isFinite(firstDashaStart) || !Number.isFinite(lastDashaEnd) || coveredFrom < firstDashaStart || coveredTo > lastDashaEnd) {
    throw new KpValidationInputError(`${profileId}: reviewed coverage extends outside the calculated KP Dasha timeline.`);
  }
  const sensitiveCusps = chart.birthTimeSensitivity?.sensitiveCusps ?? [];
  const incompleteSensitivity = !chart.birthTimeSensitivity
    || chart.birthTimeSensitivity.status === "not-assessed"
    || chart.birthTimeSensitivity.status === "inconclusive";
  const evidenceQuality = incompleteSensitivity || rule.keyCusps.some((house) => sensitiveCusps.includes(house)) ? "partial" : "sufficient";
  const candidates: KpCandidatePeriod[] = [];
  for (const maha of chart.vimshottariDasha.mahadashas) {
    for (const bhukti of maha.antardashas) {
      for (const antara of bhukti.pratyantardashas) {
        const start = Date.parse(antara.start);
        const end = Date.parse(antara.end);
        if (end <= coveredFrom || start > coveredTo) continue;
        if (start < coveredFrom || end > coveredTo) continue;
        if (!kpDashaPeriodQualifies(chart, rule.topicHouses, rule.keyCusps, {
          mahadasha: maha.lord,
          bhukti: bhukti.lord,
          antara: antara.lord,
        })) continue;
        candidates.push({
          profileId,
          category,
          start: antara.start,
          end: antara.end,
          mahadasha: maha.lord,
          bhukti: bhukti.lord,
          antara: antara.lord,
          evidenceQuality,
        });
      }
    }
  }
  return candidates;
}

type ScopedValues<T> = Map<string, Map<string, T[]>>;
type TimeInterval = { start: number; end: number };
type IntervalOverlapLookup = (start: number, end: number) => boolean;

function addScopedValue<T>(index: ScopedValues<T>, profileId: string, category: string, value: T) {
  let categories = index.get(profileId);
  if (!categories) {
    categories = new Map();
    index.set(profileId, categories);
  }
  const values = categories.get(category);
  if (values) values.push(value);
  else categories.set(category, [value]);
}

function scopedValues<T>(index: ScopedValues<T>, profileId: string, category: string) {
  return index.get(profileId)?.get(category) ?? [];
}

function createIntervalOverlapLookup(intervals: readonly TimeInterval[]): IntervalOverlapLookup {
  const ordered = intervals
    .filter((interval) => Number.isFinite(interval.start) && Number.isFinite(interval.end) && interval.start < interval.end)
    .slice()
    .sort((left, right) => left.start - right.start);
  const maximumEnds: number[] = [];
  for (const [index, interval] of ordered.entries()) {
    maximumEnds.push(index === 0 ? interval.end : Math.max(maximumEnds[index - 1], interval.end));
  }

  return (start, end) => {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return false;
    let low = 0;
    let high = ordered.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (ordered[middle].start < end) low = middle + 1;
      else high = middle;
    }
    return low > 0 && maximumEnds[low - 1] > start;
  };
}

function createScopedIntervalLookups(intervals: ScopedValues<TimeInterval>) {
  const lookups = new Map<string, Map<string, IntervalOverlapLookup>>();
  for (const [profileId, categories] of intervals) {
    const categoryLookups = new Map<string, IntervalOverlapLookup>();
    for (const [category, values] of categories) categoryLookups.set(category, createIntervalOverlapLookup(values));
    lookups.set(profileId, categoryLookups);
  }
  return lookups;
}

export function evaluateKpBacktest(
  dataset: KpHistoricalEventDataset,
  candidatePeriods: readonly KpCandidatePeriod[],
): KpBacktestResult {
  if (dataset.dataset !== "validation") {
    throw new KpValidationInputError("Predictive metrics may only be calculated from the separate validation dataset.");
  }
  const verifiedEvents = dataset.events.filter((event) => event.verificationStatus === "verified");
  const verifiedCoverage = dataset.coverage.filter((item) => item.verified);
  const coverageByScope: ScopedValues<KpEventCoverage> = new Map();
  for (const coverage of verifiedCoverage) {
    for (const category of coverage.categories) addScopedValue(coverageByScope, coverage.profileId, category, coverage);
  }
  const hasCoverageFor = (profileId: string, category: KpHistoricalEvent["category"]) =>
    scopedValues(coverageByScope, profileId, category).length > 0;
  const coverageFor = (profileId: string, start: string, end: string, category: KpHistoricalEvent["category"]) =>
    scopedValues(coverageByScope, profileId, category).some((coverage) => coverage.start <= start && coverage.end >= end);
  const coveredEvents = verifiedEvents.filter((event) => coverageFor(event.profileId, event.actualDateRange.start, event.actualDateRange.end, event.category));
  const eligibleCandidates: Array<{ period: KpCandidatePeriod; start: number; end: number }> = [];
  for (const period of candidatePeriods) {
    if (period.evidenceQuality !== "sufficient" || !isDateTime(period.start) || !isDateTime(period.end)) continue;
    const start = Date.parse(period.start);
    const end = Date.parse(period.end);
    if (!(start < end) || !coverageFor(period.profileId, period.start.slice(0, 10), period.end.slice(0, 10), period.category)) continue;
    eligibleCandidates.push({ period, start, end });
  }
  const unsupportedEventCategories = [...new Set(verifiedCoverage
    .flatMap((coverage) => coverage.categories)
    .filter((category) => !KP_EVENT_TOPIC_RULES[category]))];
  const incompatibleEventIds = coveredEvents.filter((event) => {
    const rule = KP_EVENT_TOPIC_RULES[event.category];
    if (!rule) return false;
    const recordedHouses = [...event.relevantHouses].sort((a, b) => a - b);
    const requiredHouses = [...rule.topicHouses].sort((a, b) => a - b);
    return recordedHouses.length !== requiredHouses.length || recordedHouses.some((house, index) => house !== requiredHouses[index]);
  }).map((event) => event.eventId);
  const incompatibleEventIdSet = new Set(incompatibleEventIds);
  const uncertainEvents = coveredEvents.filter((event) => event.birthTimeConfidence !== "verified-exact" || event.datePrecision !== "day");
  const uncertainEventIds = new Set([...uncertainEvents.map((event) => event.eventId), ...incompatibleEventIds]);
  const partialCandidateCount = candidatePeriods.filter((candidate) =>
    candidate.evidenceQuality === "partial" && hasCoverageFor(candidate.profileId, candidate.category)).length;
  const uncertainResultCount = uncertainEventIds.size + partialCandidateCount;
  const performanceEvents = coveredEvents.filter((event) =>
    event.birthTimeConfidence === "verified-exact" && event.datePrecision === "day" && !incompatibleEventIdSet.has(event.eventId));
  const profileCount = new Set(performanceEvents.map((event) => event.profileId)).size;
  const blockers: string[] = [];
  if (performanceEvents.length < KP_BACKTEST_MINIMUM_EVENTS) blockers.push(`At least ${KP_BACKTEST_MINIMUM_EVENTS} day-precision events with independently verified exact birth times are required; ${performanceEvents.length} qualify.`);
  if (profileCount < KP_BACKTEST_MINIMUM_PROFILES) blockers.push(`At least ${KP_BACKTEST_MINIMUM_PROFILES} profiles with verified event coverage are required; ${profileCount} are present.`);
  if (coveredEvents.length !== verifiedEvents.length) blockers.push(`${verifiedEvents.length - coveredEvents.length} verified events are outside reviewed validation coverage.`);
  if (unsupportedEventCategories.length) blockers.push(`The current rule set has no backtest candidate mapping for: ${unsupportedEventCategories.join(", ")}.`);
  if (incompatibleEventIds.length) blockers.push(`${incompatibleEventIds.length} verified events record houses that do not match their fixed category rule; these events are excluded.`);
  if (!eligibleCandidates.length) blockers.push("No evidence-sufficient candidate periods fall inside reviewed validation coverage; false-positive rates cannot be calculated.");

  const ready = blockers.length === 0 && performanceEvents.length >= KP_BACKTEST_MINIMUM_EVENTS
    && profileCount >= KP_BACKTEST_MINIMUM_PROFILES;
  if (!ready) {
    return {
      status: verifiedEvents.length || candidatePeriods.length ? "insufficient-dataset" : "pending",
      evaluationMethod: "A verified event is detected only when an evidence-sufficient candidate window overlaps its documented date range and all three Dasha lords match the recorded running Dasha. False-positive windows are counted only inside independently reviewed profile coverage.",
      sampleSize: performanceEvents.length,
      profileCount,
      verifiedEventCount: verifiedEvents.length,
      predictionCoverage: null,
      correctlyIdentifiedPeriods: null,
      correctlyIdentifiedDashaWindows: null,
      missedEvents: null,
      falsePositivePeriods: null,
      uncertainResults: uncertainResultCount,
      unsupportedEventCategories,
      incompatibleEventIds,
      performancePercentages: null,
      blockers: blockers.length ? blockers : ["No verified validation events or candidate periods are available."],
    };
  }

  const candidateIntervalsByScope: ScopedValues<TimeInterval> = new Map();
  const candidateIntervalsByDasha = new Map<string, Map<string, Map<string, TimeInterval[]>>>();
  for (const candidate of eligibleCandidates) {
    const interval = { start: candidate.start, end: candidate.end };
    addScopedValue(candidateIntervalsByScope, candidate.period.profileId, candidate.period.category, interval);
    let categories = candidateIntervalsByDasha.get(candidate.period.profileId);
    if (!categories) {
      categories = new Map();
      candidateIntervalsByDasha.set(candidate.period.profileId, categories);
    }
    let dashas = categories.get(candidate.period.category);
    if (!dashas) {
      dashas = new Map();
      categories.set(candidate.period.category, dashas);
    }
    const dashaKey = JSON.stringify([candidate.period.mahadasha, candidate.period.bhukti, candidate.period.antara]);
    const dashaIntervals = dashas.get(dashaKey);
    if (dashaIntervals) dashaIntervals.push(interval);
    else dashas.set(dashaKey, [interval]);
  }
  const candidateOverlapLookups = createScopedIntervalLookups(candidateIntervalsByScope);
  const candidateDashaOverlapLookups = new Map<string, Map<string, Map<string, IntervalOverlapLookup>>>();
  for (const [profileId, categories] of candidateIntervalsByDasha) {
    const categoryLookups = new Map<string, Map<string, IntervalOverlapLookup>>();
    for (const [category, dashas] of categories) {
      categoryLookups.set(category, new Map([...dashas].map(([dasha, intervals]) => [dasha, createIntervalOverlapLookup(intervals)])));
    }
    candidateDashaOverlapLookups.set(profileId, categoryLookups);
  }

  const eventIntervalsByScope: ScopedValues<TimeInterval> = new Map();
  for (const event of performanceEvents) {
    const start = Date.parse(`${event.actualDateRange.start}T00:00:00Z`);
    const end = Date.parse(`${event.actualDateRange.end}T23:59:59.999Z`);
    if (Number.isFinite(start) && Number.isFinite(end) && start < end) {
      addScopedValue(eventIntervalsByScope, event.profileId, event.category, { start, end });
    }
  }
  const eventOverlapLookups = createScopedIntervalLookups(eventIntervalsByScope);
  const detectedEventIds = new Set<string>();
  let correctlyIdentifiedDashaWindows = 0;
  const uncertainResults = uncertainResultCount;
  for (const event of performanceEvents) {
    const start = Date.parse(`${event.actualDateRange.start}T00:00:00Z`);
    const end = Date.parse(`${event.actualDateRange.end}T23:59:59.999Z`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) continue;
    const categoryCandidates = candidateOverlapLookups.get(event.profileId)?.get(event.category);
    if (categoryCandidates?.(start, end)) detectedEventIds.add(event.eventId);
    const dashaKey = JSON.stringify([event.runningDasha.mahadasha, event.runningDasha.bhukti, event.runningDasha.antara]);
    const dashaMatch = candidateDashaOverlapLookups.get(event.profileId)?.get(event.category)?.get(dashaKey);
    if (dashaMatch?.(start, end)) {
      detectedEventIds.add(event.eventId);
      correctlyIdentifiedDashaWindows++;
    }
  }
  const falsePositivePeriods = eligibleCandidates.filter((candidate) =>
    !eventOverlapLookups.get(candidate.period.profileId)?.get(candidate.period.category)?.(candidate.start, candidate.end)).length;
  const correctlyIdentifiedPeriods = detectedEventIds.size;
  const missedEvents = performanceEvents.length - correctlyIdentifiedPeriods;
  const performancePercentages = {
    eventDetection: correctlyIdentifiedPeriods / performanceEvents.length * 100,
    dashaWindowIdentification: correctlyIdentifiedDashaWindows / performanceEvents.length * 100,
    falsePositivePeriodRate: eligibleCandidates.length ? falsePositivePeriods / eligibleCandidates.length * 100 : 0,
  };
  return {
    status: "ready",
    evaluationMethod: "A verified event is detected only when an evidence-sufficient candidate window overlaps its documented date range and all three Dasha lords match the recorded running Dasha. False-positive windows are counted only inside independently reviewed profile coverage.",
    sampleSize: performanceEvents.length,
    profileCount,
    verifiedEventCount: verifiedEvents.length,
    predictionCoverage: performanceEvents.length / verifiedEvents.length,
    correctlyIdentifiedPeriods,
    correctlyIdentifiedDashaWindows,
    missedEvents,
    falsePositivePeriods,
    uncertainResults,
    unsupportedEventCategories,
    incompatibleEventIds,
    performancePercentages,
    blockers: [],
  };
}

export function summarizeKpEvents(dataset: KpHistoricalEventDataset) {
  return {
    dataset: dataset.dataset,
    total: dataset.events.length,
    verified: dataset.events.filter((event) => event.verificationStatus === "verified").length,
    userReported: dataset.events.filter((event) => event.verificationStatus === "user-reported").length,
    unverified: dataset.events.filter((event) => event.verificationStatus === "unverified").length,
    profilesWithVerifiedCoverage: new Set(dataset.coverage.filter((coverage) => coverage.verified).map((coverage) => coverage.profileId)).size,
  };
}
