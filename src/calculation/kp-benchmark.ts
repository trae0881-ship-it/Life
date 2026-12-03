import { InputError, resolveBirthInput } from "./time.ts";

export const KP_REFERENCE_PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"] as const;
export const KP_LORDS = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"] as const;

export type KpLongitudePrecision = {
  unit: "degree" | "minute" | "second";
  decimalPlaces: number;
};

export type KpReferenceFixture = {
  profileId: string;
  birth: {
    localDate: string;
    localTime: string;
    timeZone: string;
    selectedOffset?: string;
    latitude: number;
    longitude: number;
  };
  reference: {
    software: string;
    version: string;
    calculationDate: string;
    ayanamsa: { name: string; valueDegrees: number };
    houseSystem: string;
    nodeConfiguration: string;
    longitudePrecision: KpLongitudePrecision;
    datePrecision: "day" | "minute" | "second";
    sourceEvidence: { description: string; location: string; sha256?: string };
    verified: boolean;
    review?: { reviewer: string; reviewedAt: string; notes: string };
  };
  ascendantLongitude: number;
  planets: {
    name: (typeof KP_REFERENCE_PLANETS)[number];
    tropicalLongitude: number;
    siderealLongitude: number;
    sign: string;
    nakshatra: string;
    starLord: (typeof KP_LORDS)[number];
    subLord: (typeof KP_LORDS)[number];
    subSubLord: (typeof KP_LORDS)[number];
  }[];
  cusps: {
    house: number;
    longitude: number;
    signLord: string;
    starLord: (typeof KP_LORDS)[number];
    subLord: (typeof KP_LORDS)[number];
    subSubLord: (typeof KP_LORDS)[number];
  }[];
  moonNakshatra: { name: string; lord: (typeof KP_LORDS)[number] };
  birthDashaBalance: { mahadashaLord: (typeof KP_LORDS)[number]; remainingYears: number };
  dashaPeriods: {
    mahadasha: (typeof KP_LORDS)[number];
    bhukti: (typeof KP_LORDS)[number];
    antara: (typeof KP_LORDS)[number];
    mahadashaStart: string;
    mahadashaEnd: string;
    bhuktiStart: string;
    bhuktiEnd: string;
    antaraStart: string;
    antaraEnd: string;
  }[];
};

export type KpLifeChartForComparison = {
  input: KpReferenceFixture["birth"];
  kp: {
    ayanamsaValue: number;
    planets: {
      name: string;
      longitude: number;
      sign: string;
      nakshatra: { name: string; lord: string };
      sub: { lord: string };
      subSub: { lord: string };
    }[];
    cusps: {
      house: number;
      longitude: number;
      signLord: string;
      nakshatra: { lord: string };
      sub: { lord: string };
      subSub: { lord: string };
    }[];
  };
  planets: { name: string; tropicalLongitude: number }[];
  kpReport: {
    vimshottariDasha: {
      startingMahadasha: string;
      mahadashas: {
        lord: string;
        start: string;
        end: string;
        balanceAtBirthYears: number | null;
        antardashas: {
          lord: string;
          start: string;
          end: string;
          pratyantardashas: { lord: string; start: string; end: string }[];
        }[];
      }[];
    };
  };
};

export class KpValidationInputError extends InputError {
  constructor(message: string) {
    super(message, "INVALID_KP_VALIDATION_DATA");
    this.name = "KpValidationInputError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isAngle = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 360;
const isCalendarDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const isDate = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  if (isCalendarDate(value)) return true;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || !isCalendarDate(match[1])) return false;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second = match[4] === undefined ? 0 : Number(match[4]);
  if (hour > 23 || minute > 59 || second > 59 || !Number.isFinite(Date.parse(value))) return false;
  if (match[6] !== "Z") {
    const offsetHour = Number(match[6].slice(1, 3));
    const offsetMinute = Number(match[6].slice(4, 6));
    if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0)) return false;
  }
  return true;
};
const hasExactKeys = (value: Record<string, unknown>, keys: string[]) =>
  keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));

function assertLord(value: unknown, label: string): asserts value is (typeof KP_LORDS)[number] {
  if (!KP_LORDS.includes(value as (typeof KP_LORDS)[number])) throw new KpValidationInputError(`${label} must be a recognized Vimshottari lord.`);
}

function assertLongitudePrecision(value: unknown): asserts value is KpLongitudePrecision {
  if (!isRecord(value) || !["degree", "minute", "second"].includes(String(value.unit))
    || !Number.isInteger(value.decimalPlaces) || Number(value.decimalPlaces) < 0 || Number(value.decimalPlaces) > 6) {
    throw new KpValidationInputError("Reference longitude precision must specify degree, minute, or second and 0–6 decimal places.");
  }
}

function assertReferenceFixture(value: unknown, mode: "import" | "stored"): asserts value is KpReferenceFixture {
  if (!isRecord(value) || !isText(value.profileId) || !isRecord(value.birth) || !isRecord(value.reference)) {
    throw new KpValidationInputError("Every reference fixture needs a profile identifier, complete birth details, and reference metadata.");
  }
  const birth = value.birth;
  const { localDate, localTime, timeZone, selectedOffset, latitude, longitude } = birth;
  if (!isCalendarDate(localDate)
    || !isText(localTime) || !/^\d{2}:\d{2}:\d{2}$/.test(localTime)
    || !isText(timeZone)
    || (selectedOffset !== undefined && !isText(selectedOffset))
    || typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new KpValidationInputError(`${value.profileId}: birth date, local time with seconds, timezone, latitude, and longitude are required and must be valid.`);
  }
  try {
    resolveBirthInput({
      localDate,
      localTime,
      timeZone,
      selectedOffset: typeof selectedOffset === "string" ? selectedOffset : undefined,
      latitude,
      longitude,
    });
  } catch (error) {
    if (error instanceof InputError) throw new KpValidationInputError(`${value.profileId}: ${error.message}`);
    throw error;
  }

  const reference = value.reference;
  if (!isText(reference.software) || !isText(reference.version) || !isDate(reference.calculationDate)
    || !isRecord(reference.ayanamsa) || !isText(reference.ayanamsa.name)
    || !String(reference.ayanamsa.name).toLowerCase().includes("krishnamurti")
    || typeof reference.ayanamsa.valueDegrees !== "number" || !Number.isFinite(reference.ayanamsa.valueDegrees)
    || !isText(reference.houseSystem) || !String(reference.houseSystem).toLowerCase().includes("placidus")
    || !isText(reference.nodeConfiguration)
    || !String(reference.nodeConfiguration).toLowerCase().includes("true")
    || !String(reference.nodeConfiguration).toLowerCase().includes("ketu")
    || !String(reference.nodeConfiguration).toLowerCase().includes("opposite")
    || !isRecord(reference.sourceEvidence) || !isText(reference.sourceEvidence.description) || !isText(reference.sourceEvidence.location)
    || (reference.sourceEvidence.sha256 !== undefined
      && (typeof reference.sourceEvidence.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(reference.sourceEvidence.sha256)))
    || typeof reference.verified !== "boolean") {
    throw new KpValidationInputError(`${value.profileId}: reference software/version/date, settings, source evidence, and verified status are required.`);
  }
  assertLongitudePrecision(reference.longitudePrecision);
  if (!["day", "minute", "second"].includes(String(reference.datePrecision))) {
    throw new KpValidationInputError(`${value.profileId}: reference Dasha date precision must be day, minute, or second.`);
  }
  if (mode === "import" && reference.verified) {
    throw new KpValidationInputError(`${value.profileId}: imported fixtures cannot be marked verified before source evidence review.`);
  }
  if (reference.verified) {
    if (!isRecord(reference.review) || !isText(reference.review.reviewer) || !isDate(reference.review.reviewedAt) || !isText(reference.review.notes)) {
      throw new KpValidationInputError(`${value.profileId}: verified references require a reviewer, review date, and evidence-review notes.`);
    }
  } else if (reference.review !== undefined && reference.review !== null) {
    throw new KpValidationInputError(`${value.profileId}: unverified references cannot include review approval metadata.`);
  }

  if (!isAngle(value.ascendantLongitude) || !Array.isArray(value.planets) || value.planets.length !== KP_REFERENCE_PLANETS.length
    || !Array.isArray(value.cusps) || value.cusps.length !== 12 || !isRecord(value.moonNakshatra)
    || !isText(value.moonNakshatra.name) || !isRecord(value.birthDashaBalance)
    || typeof value.birthDashaBalance.remainingYears !== "number" || !Number.isFinite(value.birthDashaBalance.remainingYears)
    || value.birthDashaBalance.remainingYears < 0 || !Array.isArray(value.dashaPeriods) || value.dashaPeriods.length === 0) {
    throw new KpValidationInputError(`${value.profileId}: ascendant, nine planets, twelve cusps, Moon nakshatra, birth balance, and Dasha periods are required.`);
  }
  assertLord(value.moonNakshatra.lord, `${value.profileId} Moon nakshatra lord`);
  assertLord(value.birthDashaBalance.mahadashaLord, `${value.profileId} birth Mahadasha lord`);

  const planetNames = new Set<string>();
  for (const [index, rawPlanet] of value.planets.entries()) {
    if (!isRecord(rawPlanet) || !KP_REFERENCE_PLANETS.includes(rawPlanet.name as (typeof KP_REFERENCE_PLANETS)[number])
      || !isAngle(rawPlanet.tropicalLongitude) || !isAngle(rawPlanet.siderealLongitude)
      || !isText(rawPlanet.sign) || !isText(rawPlanet.nakshatra)) {
      throw new KpValidationInputError(`${value.profileId}: planet row ${index + 1} is incomplete.`);
    }
    if (planetNames.has(String(rawPlanet.name))) throw new KpValidationInputError(`${value.profileId}: duplicate planet ${String(rawPlanet.name)}.`);
    planetNames.add(String(rawPlanet.name));
    assertLord(rawPlanet.starLord, `${value.profileId} ${String(rawPlanet.name)} star lord`);
    assertLord(rawPlanet.subLord, `${value.profileId} ${String(rawPlanet.name)} sub lord`);
    assertLord(rawPlanet.subSubLord, `${value.profileId} ${String(rawPlanet.name)} sub-sub lord`);
  }
  if (KP_REFERENCE_PLANETS.some((name) => !planetNames.has(name))) {
    throw new KpValidationInputError(`${value.profileId}: all nine KP planets, including Rahu and Ketu, are required.`);
  }

  const cuspNumbers = new Set<number>();
  for (const [index, rawCusp] of value.cusps.entries()) {
    if (!isRecord(rawCusp) || !Number.isInteger(rawCusp.house) || Number(rawCusp.house) < 1 || Number(rawCusp.house) > 12
      || !isAngle(rawCusp.longitude) || !isText(rawCusp.signLord)) {
      throw new KpValidationInputError(`${value.profileId}: cusp row ${index + 1} is incomplete.`);
    }
    if (cuspNumbers.has(Number(rawCusp.house))) throw new KpValidationInputError(`${value.profileId}: duplicate cusp ${String(rawCusp.house)}.`);
    cuspNumbers.add(Number(rawCusp.house));
    assertLord(rawCusp.starLord, `${value.profileId} cusp ${String(rawCusp.house)} star lord`);
    assertLord(rawCusp.subLord, `${value.profileId} cusp ${String(rawCusp.house)} sub lord`);
    assertLord(rawCusp.subSubLord, `${value.profileId} cusp ${String(rawCusp.house)} sub-sub lord`);
  }
  if (Array.from({ length: 12 }, (_, index) => index + 1).some((house) => !cuspNumbers.has(house))) {
    throw new KpValidationInputError(`${value.profileId}: all twelve cusps are required.`);
  }

  for (const [index, period] of value.dashaPeriods.entries()) {
    const hasPrecision = (date: string, precision: KpReferenceFixture["reference"]["datePrecision"]) => {
      if (precision === "day") return true;
      const timestamp = /^.+T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(date);
      if (!timestamp) return false;
      return precision !== "second" || /^.+T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(date);
    };
    if (!isRecord(period)
      || !isDate(period.mahadashaStart) || !isDate(period.mahadashaEnd) || Date.parse(String(period.mahadashaStart)) >= Date.parse(String(period.mahadashaEnd))
      || !isDate(period.bhuktiStart) || !isDate(period.bhuktiEnd) || Date.parse(String(period.bhuktiStart)) >= Date.parse(String(period.bhuktiEnd))
      || !isDate(period.antaraStart) || !isDate(period.antaraEnd) || Date.parse(String(period.antaraStart)) >= Date.parse(String(period.antaraEnd))
      || !hasPrecision(String(period.mahadashaStart), reference.datePrecision as KpReferenceFixture["reference"]["datePrecision"])
      || !hasPrecision(String(period.mahadashaEnd), reference.datePrecision as KpReferenceFixture["reference"]["datePrecision"])
      || !hasPrecision(String(period.bhuktiStart), reference.datePrecision as KpReferenceFixture["reference"]["datePrecision"])
      || !hasPrecision(String(period.bhuktiEnd), reference.datePrecision as KpReferenceFixture["reference"]["datePrecision"])
      || !hasPrecision(String(period.antaraStart), reference.datePrecision as KpReferenceFixture["reference"]["datePrecision"])
      || !hasPrecision(String(period.antaraEnd), reference.datePrecision as KpReferenceFixture["reference"]["datePrecision"])) {
      throw new KpValidationInputError(`${value.profileId}: Dasha period ${index + 1} needs valid increasing Mahadasha, Bhukti, and Antara start/end dates.`);
    }
    assertLord(period.mahadasha, `${value.profileId} Dasha period ${index + 1} Mahadasha`);
    assertLord(period.bhukti, `${value.profileId} Dasha period ${index + 1} Bhukti`);
    assertLord(period.antara, `${value.profileId} Dasha period ${index + 1} Antara`);
  }
  const periods = value.dashaPeriods as KpReferenceFixture["dashaPeriods"];
  const parentGroups = new Map<string, { start: number; end: number; lord: string }[]>();
  const antaraGroups = new Map<string, { start: number; end: number; lord: string }[]>();
  const mahadashaRanges = new Map<string, { start: number; end: number; lord: string }>();
  for (const period of periods) {
    const mahaStart = Date.parse(period.mahadashaStart);
    const mahaEnd = Date.parse(period.mahadashaEnd);
    const bhuktiStart = Date.parse(period.bhuktiStart);
    const bhuktiEnd = Date.parse(period.bhuktiEnd);
    const antaraStart = Date.parse(period.antaraStart);
    const antaraEnd = Date.parse(period.antaraEnd);
    if (bhuktiStart < mahaStart || bhuktiEnd > mahaEnd || antaraStart < bhuktiStart || antaraEnd > bhuktiEnd) {
      throw new KpValidationInputError(`${value.profileId}: Dasha period ${period.mahadasha}/${period.bhukti}/${period.antara} must be nested within its parent periods.`);
    }
    const mahaKey = `${period.mahadasha}:${period.mahadashaStart}:${period.mahadashaEnd}`;
    const antaraKey = `${mahaKey}:${period.bhukti}`;
    mahadashaRanges.set(mahaKey, { start: mahaStart, end: mahaEnd, lord: period.mahadasha });
    const bhuktis = parentGroups.get(mahaKey) ?? [];
    bhuktis.push({ start: bhuktiStart, end: bhuktiEnd, lord: period.bhukti });
    parentGroups.set(mahaKey, bhuktis);
    const antaras = antaraGroups.get(antaraKey) ?? [];
    antaras.push({ start: antaraStart, end: antaraEnd, lord: period.antara });
    antaraGroups.set(antaraKey, antaras);
  }
  for (const ranges of [Array.from(mahadashaRanges.values()), ...parentGroups.values(), ...antaraGroups.values()]) {
    const distinctRanges = [...new Map(ranges.map((range) => [`${range.start}:${range.end}:${range.lord}`, range])).values()];
    const sorted = distinctRanges.sort((left, right) => left.start - right.start || left.end - right.end);
    for (let index = 1; index < sorted.length; index++) {
      if (sorted[index].start < sorted[index - 1].end) {
        throw new KpValidationInputError(`${value.profileId}: Dasha sibling periods cannot overlap.`);
      }
    }
  }
}

export function parseKpValidationCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < content.length; index++) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"') {
      if (cell.length) throw new KpValidationInputError("CSV quotes must begin at the start of a field.");
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && content[index + 1] === "\n") index++;
      row.push(cell);
      if (row.some((item) => item.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += character;
  }
  if (quoted) throw new KpValidationInputError("CSV contains an unterminated quoted field.");
  row.push(cell);
  if (row.some((item) => item.trim())) rows.push(row);
  return rows;
}

export function parseKpReferenceImport(content: string, format: "json" | "csv"): KpReferenceFixture[] {
  let fixtures: unknown[];
  try {
    if (format === "json") {
      const parsed: unknown = JSON.parse(content);
      fixtures = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.fixtures) ? parsed.fixtures : [];
      if (!fixtures.length) throw new KpValidationInputError("Reference import must contain at least one fixture.");
    } else {
      const [header, ...rows] = parseKpValidationCsv(content);
      if (!header || header.length !== 2 || header[0] !== "profileId" || header[1] !== "fixtureJson" || !rows.length) {
        throw new KpValidationInputError("Reference CSV must have profileId,fixtureJson columns and at least one data row.");
      }
      fixtures = rows.map(([profileId, fixtureJson]) => {
        if (!profileId || !fixtureJson) throw new KpValidationInputError("Reference CSV rows require both profileId and fixtureJson.");
        const fixture: unknown = JSON.parse(fixtureJson);
        if (!isRecord(fixture) || fixture.profileId !== profileId) {
          throw new KpValidationInputError("Reference CSV profileId must match the profileId inside fixtureJson.");
        }
        return fixture;
      });
    }
  } catch (error) {
    if (error instanceof KpValidationInputError) throw error;
    throw new KpValidationInputError(`Reference ${format.toUpperCase()} could not be parsed: ${error instanceof Error ? error.message : "invalid input"}`);
  }

  const ids = new Set<string>();
  for (const fixture of fixtures) {
    assertReferenceFixture(fixture, "import");
    if (ids.has(fixture.profileId)) throw new KpValidationInputError(`Duplicate profile identifier ${fixture.profileId}.`);
    ids.add(fixture.profileId);
  }
  return fixtures as KpReferenceFixture[];
}

export type KpReferenceImportProfilePreview = {
  profileId: string | null;
  complete: boolean;
  eligibleForReview: boolean;
  missingFields: string[];
  warnings: string[];
  validationErrors: string[];
  sourceEvidence: { description: string; location: string; sha256?: string } | null;
  referenceSoftware: string | null;
  referenceVersion: string | null;
  settings: { ayanamsa: string | null; houseSystem: string | null; nodeConfiguration: string | null };
  verified: boolean;
};

function isNonEmptyText(value: unknown): value is string {
  return isText(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function collectReferenceFixtureMissingFields(value: unknown) {
  const missing: string[] = [];
  const record = isRecord(value) ? value : {};
  const birth = isRecord(record.birth) ? record.birth : {};
  const reference = isRecord(record.reference) ? record.reference : {};
  const ayanamsa = isRecord(reference.ayanamsa) ? reference.ayanamsa : {};
  const precision = isRecord(reference.longitudePrecision) ? reference.longitudePrecision : {};
  const evidence = isRecord(reference.sourceEvidence) ? reference.sourceEvidence : {};
  const moonNakshatra = isRecord(record.moonNakshatra) ? record.moonNakshatra : {};
  const birthBalance = isRecord(record.birthDashaBalance) ? record.birthDashaBalance : {};

  const requiredText: [string, unknown][] = [
    ["profileId", record.profileId],
    ["birth.localDate", birth.localDate],
    ["birth.localTime (HH:mm:ss)", birth.localTime],
    ["birth.timeZone", birth.timeZone],
    ["reference.software", reference.software],
    ["reference.version", reference.version],
    ["reference.calculationDate", reference.calculationDate],
    ["reference.ayanamsa.name", ayanamsa.name],
    ["reference.houseSystem", reference.houseSystem],
    ["reference.nodeConfiguration", reference.nodeConfiguration],
    ["reference.datePrecision", reference.datePrecision],
    ["reference.sourceEvidence.description", evidence.description],
    ["reference.sourceEvidence.location", evidence.location],
    ["moonNakshatra.name", moonNakshatra.name],
    ["moonNakshatra.lord", moonNakshatra.lord],
    ["birthDashaBalance.mahadashaLord", birthBalance.mahadashaLord],
  ];
  for (const [label, item] of requiredText) if (!isNonEmptyText(item)) missing.push(label);
  if (evidence.sha256 !== undefined && (typeof evidence.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(evidence.sha256))) {
    missing.push("reference.sourceEvidence.sha256 (64-character SHA-256)");
  }

  const requiredNumbers: [string, unknown][] = [
    ["birth.latitude", birth.latitude],
    ["birth.longitude", birth.longitude],
    ["reference.ayanamsa.valueDegrees", ayanamsa.valueDegrees],
    ["reference.longitudePrecision.decimalPlaces", precision.decimalPlaces],
    ["ascendantLongitude", record.ascendantLongitude],
    ["birthDashaBalance.remainingYears", birthBalance.remainingYears],
  ];
  for (const [label, item] of requiredNumbers) if (!isFiniteNumber(item)) missing.push(label);
  if (!["degree", "minute", "second"].includes(String(precision.unit))) missing.push("reference.longitudePrecision.unit");
  if (!["day", "minute", "second"].includes(String(reference.datePrecision))) missing.push("reference.datePrecision");
  if (typeof reference.verified !== "boolean") missing.push("reference.verified");

  const planets = Array.isArray(record.planets) ? record.planets : [];
  for (const name of KP_REFERENCE_PLANETS) {
    const planet = planets.find((item) => isRecord(item) && item.name === name);
    if (!isRecord(planet)) {
      missing.push(`planets.${name}`);
      continue;
    }
    for (const field of ["tropicalLongitude", "siderealLongitude"]) {
      if (!isAngle(planet[field])) missing.push(`planets.${name}.${field}`);
    }
    for (const field of ["sign", "nakshatra", "starLord", "subLord", "subSubLord"]) {
      if (!isNonEmptyText(planet[field])) missing.push(`planets.${name}.${field}`);
    }
  }

  const cusps = Array.isArray(record.cusps) ? record.cusps : [];
  for (let house = 1; house <= 12; house++) {
    const cusp = cusps.find((item) => isRecord(item) && item.house === house);
    if (!isRecord(cusp)) {
      missing.push(`cusps.${house}`);
      continue;
    }
    if (!isAngle(cusp.longitude)) missing.push(`cusps.${house}.longitude`);
    for (const field of ["signLord", "starLord", "subLord", "subSubLord"]) {
      if (!isNonEmptyText(cusp[field])) missing.push(`cusps.${house}.${field}`);
    }
  }

  const periods = Array.isArray(record.dashaPeriods) ? record.dashaPeriods : [];
  if (!periods.length) missing.push("dashaPeriods (at least one Mahadasha/Bhukti/Antara period)");
  for (let index = 0; index < periods.length; index++) {
    const period = periods[index];
    if (!isRecord(period)) {
      missing.push(`dashaPeriods.${index + 1}`);
      continue;
    }
    for (const field of ["mahadasha", "bhukti", "antara", "mahadashaStart", "mahadashaEnd", "bhuktiStart", "bhuktiEnd", "antaraStart", "antaraEnd"]) {
      if (!isNonEmptyText(period[field])) missing.push(`dashaPeriods.${index + 1}.${field}`);
    }
  }

  return [...new Set(missing)];
}

function parseReferenceCandidatesForPreview(content: string, format: "json" | "csv"): unknown[] {
  try {
    if (format === "json") {
      const parsed: unknown = JSON.parse(content);
      const fixtures = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.fixtures) ? parsed.fixtures : [];
      if (!fixtures.length) throw new KpValidationInputError("Reference import must contain at least one fixture.");
      return fixtures;
    }
    const [header, ...rows] = parseKpValidationCsv(content);
    if (!header || header.length !== 2 || header[0] !== "profileId" || header[1] !== "fixtureJson" || !rows.length) {
      throw new KpValidationInputError("Reference CSV must have profileId,fixtureJson columns and at least one data row.");
    }
    return rows.map(([profileId, fixtureJson]) => {
      if (!profileId || !fixtureJson) throw new KpValidationInputError("Reference CSV rows require both profileId and fixtureJson.");
      const fixture: unknown = JSON.parse(fixtureJson);
      if (!isRecord(fixture) || fixture.profileId !== profileId) {
        throw new KpValidationInputError("Reference CSV profileId must match the profileId inside fixtureJson.");
      }
      return fixture;
    });
  } catch (error) {
    if (error instanceof KpValidationInputError) throw error;
    throw new KpValidationInputError(`Reference ${format.toUpperCase()} could not be parsed: ${error instanceof Error ? error.message : "invalid input"}`);
  }
}

export function previewKpReferenceImport(
  content: string,
  format: "json" | "csv",
  existingProfileIds: readonly string[] = [],
) {
  const candidates = parseReferenceCandidatesForPreview(content, format);
  if (candidates.length > 10) throw new KpValidationInputError("Preview at most 10 reference profiles per import.");

  const seen = new Set<string>();
  const existing = new Set(existingProfileIds);
  const profiles: KpReferenceImportProfilePreview[] = candidates.map((candidate) => {
    const record = isRecord(candidate) ? candidate : {};
    const profileId = isText(record.profileId) ? record.profileId : null;
    const reference = isRecord(record.reference) ? record.reference : {};
    const ayanamsa = isRecord(reference.ayanamsa) ? reference.ayanamsa : {};
    const evidence = isRecord(reference.sourceEvidence) ? reference.sourceEvidence : null;
    const warnings: string[] = [];
    const validationErrors: string[] = [];
    const missingFields = collectReferenceFixtureMissingFields(candidate);
    if (profileId && seen.has(profileId)) warnings.push("Duplicate profile identifier in this import.");
    if (profileId && existing.has(profileId)) warnings.push("Profile identifier already exists in the versioned reference dataset.");
    if (profileId) seen.add(profileId);
    if (reference.verified === true) warnings.push("Imported fixtures cannot claim verified status before reviewer approval.");
    if (isText(ayanamsa.name) && !ayanamsa.name.toLowerCase().includes("krishnamurti")) {
      warnings.push("Expected KP ayanamsa: Krishnamurti.");
    }
    if (isText(reference.houseSystem) && !reference.houseSystem.toLowerCase().includes("placidus")) {
      warnings.push("Expected KP house system: Placidus.");
    }
    if (isText(reference.nodeConfiguration)
      && (!reference.nodeConfiguration.toLowerCase().includes("true")
        || !reference.nodeConfiguration.toLowerCase().includes("ketu")
        || !reference.nodeConfiguration.toLowerCase().includes("opposite"))) {
      warnings.push("Expected node configuration: True Rahu with Ketu exactly opposite.");
    }
    if (!isText(evidence?.sha256) || !/^[a-f0-9]{64}$/i.test(evidence.sha256)) {
      warnings.push("A SHA-256 checksum of the cited source evidence is required before review submission.");
    }

    let fixture: KpReferenceFixture | null = null;
    if (!missingFields.length && reference.verified !== true) {
      try {
        fixture = parseKpReferenceImport(JSON.stringify([candidate]), "json")[0];
      } catch (error) {
        validationErrors.push(error instanceof Error ? error.message : "Reference fixture validation failed.");
      }
    }
    const complete = missingFields.length === 0 && validationErrors.length === 0 && fixture !== null;
    return {
      profileId,
      complete,
      eligibleForReview: complete && warnings.length === 0,
      missingFields,
      warnings,
      validationErrors,
      sourceEvidence: evidence && isText(evidence.description) && isText(evidence.location)
        ? { description: evidence.description, location: evidence.location, ...(isText(evidence.sha256) ? { sha256: evidence.sha256 } : {}) }
        : null,
      referenceSoftware: isText(reference.software) ? reference.software : null,
      referenceVersion: isText(reference.version) ? reference.version : null,
      settings: {
        ayanamsa: isText(ayanamsa.name) ? ayanamsa.name : null,
        houseSystem: isText(reference.houseSystem) ? reference.houseSystem : null,
        nodeConfiguration: isText(reference.nodeConfiguration) ? reference.nodeConfiguration : null,
      },
      verified: reference.verified === true,
    };
  });
  return { profiles };
}

export function validateStoredKpReferenceFixtures(value: unknown): KpReferenceFixture[] {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.fixtures)) {
    throw new KpValidationInputError("Stored KP reference fixture file must use schemaVersion 1 and a fixtures array.");
  }
  const ids = new Set<string>();
  for (const fixture of value.fixtures) {
    assertReferenceFixture(fixture, "stored");
    if (ids.has(fixture.profileId)) throw new KpValidationInputError(`Duplicate stored profile identifier ${fixture.profileId}.`);
    ids.add(fixture.profileId);
  }
  return value.fixtures as KpReferenceFixture[];
}

export function markKpReferenceVerified(
  fixture: KpReferenceFixture,
  review: { reviewer: string; reviewedAt: string; notes: string },
): KpReferenceFixture {
  assertReferenceFixture(fixture, "import");
  if (!isText(review.reviewer) || !isDate(review.reviewedAt) || !isText(review.notes)) {
    throw new KpValidationInputError("Reviewing a KP reference requires reviewer identity, a valid review date, and notes confirming source evidence was inspected.");
  }
  return { ...fixture, reference: { ...fixture.reference, verified: true, review: { ...review } } };
}

export function angularDifferenceDegrees(life: number, reference: number): number {
  if (!Number.isFinite(life) || !Number.isFinite(reference)) throw new KpValidationInputError("Angular differences require finite longitudes.");
  return ((life - reference + 540) % 360 + 360) % 360 - 180;
}

export function longitudeRoundingTolerance(precision: KpLongitudePrecision): number {
  assertLongitudePrecision(precision);
  const unitDegrees = precision.unit === "degree" ? 1 : precision.unit === "minute" ? 1 / 60 : 1 / 3600;
  return unitDegrees * 10 ** -precision.decimalPlaces / 2;
}

function longitudeComparison(life: number, reference: number, tolerance: number) {
  const difference = angularDifferenceDegrees(life, reference);
  return {
    life,
    reference,
    angularDifference: difference,
    tolerance,
    status: Math.abs(difference) <= tolerance ? "within-reference-rounding" as const : "outside-reference-rounding" as const,
  };
}

function tropicalPlanetName(name: string) {
  return name === "Rahu" ? "True node" : name === "Ketu" ? "True Ketu" : name;
}

function flattenDasha(chart: KpLifeChartForComparison) {
  return chart.kpReport.vimshottariDasha.mahadashas.flatMap((maha) =>
    maha.antardashas.flatMap((bhukti) =>
      bhukti.pratyantardashas.map((antara) => ({
        mahadasha: maha.lord,
        bhukti: bhukti.lord,
        antara: antara.lord,
        mahadashaStart: maha.start,
        mahadashaEnd: maha.end,
        bhuktiStart: bhukti.start,
        bhuktiEnd: bhukti.end,
        antaraStart: antara.start,
        antaraEnd: antara.end,
      })),
    ),
  );
}

export function compareKpReference(chart: KpLifeChartForComparison, fixture: KpReferenceFixture) {
  assertReferenceFixture(fixture, "stored");
  const tolerance = longitudeRoundingTolerance(fixture.reference.longitudePrecision);
  const kpPlanets = new Map(chart.kp.planets.map((planet) => [planet.name, planet]));
  const tropicalPlanets = new Map(chart.planets.map((planet) => [planet.name, planet]));
  const planets = fixture.planets.map((reference) => {
    const life = kpPlanets.get(reference.name);
    const tropical = tropicalPlanets.get(tropicalPlanetName(reference.name));
    if (!life || !tropical) throw new KpValidationInputError(`LIFE chart is missing ${reference.name} planetary data.`);
    return {
      planet: reference.name,
      tropicalLongitude: longitudeComparison(tropical.tropicalLongitude, reference.tropicalLongitude, tolerance),
      siderealLongitude: longitudeComparison(life.longitude, reference.siderealLongitude, tolerance),
      signAgreement: life.sign === reference.sign,
      nakshatraAgreement: life.nakshatra.name === reference.nakshatra,
      starLordAgreement: life.nakshatra.lord === reference.starLord,
      subLordAgreement: life.sub.lord === reference.subLord,
      subSubLordAgreement: life.subSub.lord === reference.subSubLord,
    };
  });
  const lifeCusps = new Map(chart.kp.cusps.map((cusp) => [cusp.house, cusp]));
  const cusps = fixture.cusps.map((reference) => {
    const life = lifeCusps.get(reference.house);
    if (!life) throw new KpValidationInputError(`LIFE chart is missing cusp ${reference.house}.`);
    return {
      house: reference.house,
      longitude: longitudeComparison(life.longitude, reference.longitude, tolerance),
      signLordAgreement: life.signLord === reference.signLord,
      starLordAgreement: life.nakshatra.lord === reference.starLord,
      subLordAgreement: life.sub.lord === reference.subLord,
      subSubLordAgreement: life.subSub.lord === reference.subSubLord,
    };
  });
  const moon = kpPlanets.get("Moon");
  const birthMaha = chart.kpReport.vimshottariDasha.mahadashas.find((period) => period.balanceAtBirthYears !== null);
  if (!moon || !birthMaha || birthMaha.balanceAtBirthYears === null) {
    throw new KpValidationInputError("LIFE chart is missing KP Moon nakshatra or birth Mahadasha balance.");
  }
  const lifePeriods = flattenDasha(chart);
  const dateToleranceMs = fixture.reference.datePrecision === "day"
    ? 12 * 60 * 60_000
    : fixture.reference.datePrecision === "minute" ? 30_000 : 500;
  const dasha = fixture.dashaPeriods.map((reference) => {
    const life = lifePeriods.find((period) => period.mahadasha === reference.mahadasha
      && period.bhukti === reference.bhukti && period.antara === reference.antara);
    const dateDifferences = life ? {
      mahadashaStartDifferenceMs: Date.parse(life.mahadashaStart) - Date.parse(reference.mahadashaStart),
      mahadashaEndDifferenceMs: Date.parse(life.mahadashaEnd) - Date.parse(reference.mahadashaEnd),
      bhuktiStartDifferenceMs: Date.parse(life.bhuktiStart) - Date.parse(reference.bhuktiStart),
      bhuktiEndDifferenceMs: Date.parse(life.bhuktiEnd) - Date.parse(reference.bhuktiEnd),
      antaraStartDifferenceMs: Date.parse(life.antaraStart) - Date.parse(reference.antaraStart),
      antaraEndDifferenceMs: Date.parse(life.antaraEnd) - Date.parse(reference.antaraEnd),
    } : null;
    return {
      ...reference,
      matched: Boolean(life),
      lifeDates: life ? {
        mahadashaStart: life.mahadashaStart,
        mahadashaEnd: life.mahadashaEnd,
        bhuktiStart: life.bhuktiStart,
        bhuktiEnd: life.bhuktiEnd,
        antaraStart: life.antaraStart,
        antaraEnd: life.antaraEnd,
      } : null,
      dateDifferences,
      withinReferencePrecision: dateDifferences !== null
        && Object.values(dateDifferences).every((difference) => Math.abs(difference) <= dateToleranceMs),
      dateToleranceMs,
    };
  });
  const ayanamsa = longitudeComparison(chart.kp.ayanamsaValue, fixture.reference.ayanamsa.valueDegrees, tolerance);
  const ascendant = longitudeComparison(chart.kp.cusps[0]?.longitude ?? Number.NaN, fixture.ascendantLongitude, tolerance);
  const balanceDifferenceYears = birthMaha.balanceAtBirthYears - fixture.birthDashaBalance.remainingYears;
  return {
    profileId: fixture.profileId,
    verifiedReference: fixture.reference.verified,
    referenceSoftware: fixture.reference.software,
    precisionNote: `Angular comparisons use ±${tolerance}° (half the reference's displayed increment); matching rounded output is not exact agreement. Dasha dates use ±${dateToleranceMs} ms.`,
    ayanamsa,
    ascendant,
    planets,
    cusps,
    moonNakshatra: {
      life: { name: moon.nakshatra.name, lord: moon.nakshatra.lord },
      reference: fixture.moonNakshatra,
      nameAgreement: moon.nakshatra.name === fixture.moonNakshatra.name,
      lordAgreement: moon.nakshatra.lord === fixture.moonNakshatra.lord,
    },
    birthDashaBalance: {
      lifeMahadashaLord: chart.kpReport.vimshottariDasha.startingMahadasha,
      referenceMahadashaLord: fixture.birthDashaBalance.mahadashaLord,
      mahadashaLordAgreement: chart.kpReport.vimshottariDasha.startingMahadasha === fixture.birthDashaBalance.mahadashaLord,
      lifeRemainingYears: birthMaha.balanceAtBirthYears,
      referenceRemainingYears: fixture.birthDashaBalance.remainingYears,
      differenceYears: balanceDifferenceYears,
      balanceWithinDatePrecision: Math.abs(balanceDifferenceYears) * 365.2425 * 24 * 60 * 60 * 1000 <= dateToleranceMs,
      dateToleranceMs,
    },
    dasha,
  };
}

export type KpReferenceDashboardStatus = {
  internallyTested: "tracked-separately";
  independentlyBenchmarked: "pending" | "incomplete" | "benchmarked";
  importedProfiles: number;
  verifiedReferenceFixtures: number;
  minimumProfilesRequired: 3;
};

export function getKpReferenceDashboardStatus(fixtures: readonly KpReferenceFixture[], completedComparisonCount = 0): KpReferenceDashboardStatus {
  const verifiedReferenceFixtures = fixtures.filter((fixture) => fixture.reference.verified).length;
  const independentlyBenchmarked = verifiedReferenceFixtures >= 3 && completedComparisonCount >= 3
    ? "benchmarked"
    : verifiedReferenceFixtures > 0 ? "incomplete" : "pending";
  return {
    internallyTested: "tracked-separately",
    independentlyBenchmarked,
    importedProfiles: fixtures.length,
    verifiedReferenceFixtures,
    minimumProfilesRequired: 3,
  };
}
