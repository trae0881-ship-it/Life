import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { calculateBirthChart } from "../calculation/chart.ts";
import { InputError } from "../calculation/time.ts";
import { validateChartInput } from "./birth-validation.ts";

export const KP_STORAGE_CONSENT_VERSION = "kp-storage-consent-v1";
export const KP_RESEARCH_CONSENT_VERSION = "kp-research-consent-v2";
export const KP_HISTORICAL_IMPORT_MAX_RECORDS = 25;

export const KP_CONSENT_DISCLOSURES = {
  STORAGE: {
    version: KP_STORAGE_CONSENT_VERSION,
    text: "I explicitly consent to LIFE storing my birth details and calculated KP chart for the historical research record identified to me. I understand this is optional and may be withdrawn.",
  },
  RESEARCH: {
    version: KP_RESEARCH_CONSENT_VERSION,
    text: "I separately explicitly consent to my pseudonymized birth details, calculated KP chart, and verified historical events being used for LIFE KP research and validation. My identifiable customer records will not be added automatically or used to answer another customer's query. I understand this is optional and may be withdrawn.",
  },
} as const;

const accuracies = new Set([
  "exact",
  "within-5-minutes",
  "within-15-minutes",
  "within-1-hour",
  "approximate",
]);
const genders = new Set(["female", "male", "nonbinary", "other", "prefer-not-to-say"]);

export class KpHistoricalKundaliInputError extends Error {
  readonly code: string;
  constructor(message: string, code = "INVALID_HISTORICAL_KUNDALI") {
    super(message);
    this.name = "KpHistoricalKundaliInputError";
    this.code = code;
  }
}

export class KpBirthHmacConfigurationError extends KpHistoricalKundaliInputError {
  constructor() {
    super("The secure duplicate-detection key is not configured.", "HMAC_CONFIGURATION_UNAVAILABLE");
    this.name = "KpBirthHmacConfigurationError";
  }
}

type HmacKey = { version: string; key: Buffer };
type ConsentEvidenceInput = {
  affirmativeAction: "AFFIRMATIVE";
  disclosureVersion: string;
  attestingPersonReferenceId: string;
  evidenceSource: "SIGNED_DOCUMENT" | "RECORDED_VERBAL" | "WITNESSED_WRITTEN";
  evidenceReference: string;
};
type PreparedConsentEvidence = ConsentEvidenceInput & {
  consentType: "STORAGE" | "RESEARCH";
  disclosureText: string;
  disclosureSha256: string;
  consentedAt: Date;
  status: "GRANTED";
  withdrawnAt: null;
};

export type KpHistoricalKundaliCreate = {
  recordId: string;
  personReferenceId: string;
  birthDataHmac: string;
  birthDataHmacKeyVersion: string;
  birthDataHmacCandidates: Array<{ hash: string; keyVersion: string }>;
  legacyBirthDataSha256: string;
  dateOfBirth: string;
  exactBirthTime: string;
  birthCity: string;
  latitude: number;
  longitude: number;
  timeZone: string;
  birthTimeAccuracy: string;
  birthTimeSource: string;
  gender: string | null;
  ayanamsa: "Krishnamurti";
  calculatedChart: {
    ascendant: unknown;
    planetaryPositions: unknown[];
    cuspalPositions: unknown[];
    moonNakshatra: string;
    vimshottariDasha: unknown;
  };
  engineVersion: string;
  calculatedAt: Date;
  consentEvidence: PreparedConsentEvidence[];
  consentStorage: true;
  consentResearch: true;
  consentVersion: string;
  consentedAt: Date;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, field: string, maxLength: number, minLength = 1): string {
  if (typeof value !== "string") throw new KpHistoricalKundaliInputError(`Enter ${field}.`);
  const normalized = value.trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    throw new KpHistoricalKundaliInputError(`Enter ${field} using ${minLength}–${maxLength} characters.`);
  }
  return normalized;
}

function finiteNumber(value: unknown, field: string): number {
  const number = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(number)) throw new KpHistoricalKundaliInputError(`Enter valid ${field}.`);
  return number;
}

function canonicalBirthData(input: {
  dateOfBirth: string;
  exactBirthTime: string;
  timeZone: string;
  latitude: number;
  longitude: number;
}) {
  return JSON.stringify({
    dateOfBirth: input.dateOfBirth,
    exactBirthTime: input.exactBirthTime,
    timeZone: input.timeZone,
    latitude: input.latitude,
    longitude: input.longitude,
  });
}

function decodeHmacKey(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const key = Buffer.from(value, "base64url");
  return key.length >= 32 && key.toString("base64url") === value ? key : null;
}

export function getKpBirthHmacKeyring(environment: NodeJS.ProcessEnv = process.env) {
  const currentVersion = environment.KP_BIRTH_HMAC_KEY_VERSION;
  if (!currentVersion || !/^V[1-9]\d*$/.test(currentVersion)) throw new KpBirthHmacConfigurationError();
  const keys: HmacKey[] = [];
  for (const [name, value] of Object.entries(environment)) {
    const match = /^KP_BIRTH_HMAC_KEY_(V[1-9]\d*)$/.exec(name);
    if (!match) continue;
    const key = decodeHmacKey(value);
    if (!key) throw new KpBirthHmacConfigurationError();
    keys.push({ version: match[1], key });
  }
  if (!keys.some(({ version }) => version === currentVersion)) throw new KpBirthHmacConfigurationError();
  return { currentVersion, keys: keys.sort((left, right) => left.version.localeCompare(right.version)) };
}

export function computeKpBirthDataHmac(
  input: { dateOfBirth: string; exactBirthTime: string; timeZone: string; latitude: number; longitude: number },
  key: Buffer,
  keyVersion: string,
) {
  const message = `LIFE_KP_HISTORICAL_BIRTHDATA:${keyVersion}\0${canonicalBirthData(input)}`;
  return createHmac("sha256", key).update(message, "utf8").digest("hex");
}

export function secureKpHmacEquals(left: string, right: string) {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function prepareConsentEvidence(
  type: "STORAGE" | "RESEARCH",
  input: unknown,
  personReferenceId: string,
  now: Date,
): PreparedConsentEvidence {
  const disclosure = KP_CONSENT_DISCLOSURES[type];
  if (!isRecord(input)
    || input.affirmativeAction !== "AFFIRMATIVE"
    || input.disclosureVersion !== disclosure.version
    || input.attestingPersonReferenceId !== personReferenceId
    || (input.evidenceSource !== "SIGNED_DOCUMENT" && input.evidenceSource !== "RECORDED_VERBAL" && input.evidenceSource !== "WITNESSED_WRITTEN")
    || typeof input.evidenceReference !== "string"
    || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,254}$/.test(input.evidenceReference)) {
    throw new KpHistoricalKundaliInputError(
      `Verifiable ${type.toLowerCase()} consent evidence is required.`,
      "CONSENT_EVIDENCE_REQUIRED",
    );
  }
  return {
    consentType: type,
    disclosureVersion: disclosure.version,
    disclosureText: disclosure.text,
    disclosureSha256: createHash("sha256").update(disclosure.text, "utf8").digest("hex"),
    affirmativeAction: "AFFIRMATIVE",
    consentedAt: now,
    attestingPersonReferenceId: personReferenceId,
    evidenceSource: input.evidenceSource,
    evidenceReference: input.evidenceReference,
    status: "GRANTED",
    withdrawnAt: null,
  };
}

export function verifyKpHistoricalConsentEvidence(
  evidence: {
    consentType: "STORAGE" | "RESEARCH";
    disclosureVersion: string;
    disclosureText: string;
    disclosureSha256: string;
    affirmativeAction: string;
    attestingPersonReferenceId: string | null;
    evidenceSource: string;
    evidenceReference: string | null;
    status: string;
    withdrawnAt: Date | null;
  },
  personReferenceId: string,
) {
  const disclosure = KP_CONSENT_DISCLOSURES[evidence.consentType];
  const expectedHash = createHash("sha256").update(disclosure.text, "utf8").digest("hex");
  return evidence.disclosureVersion === disclosure.version
    && evidence.disclosureText === disclosure.text
    && secureKpHmacEquals(evidence.disclosureSha256, expectedHash)
    && evidence.affirmativeAction === "AFFIRMATIVE"
    && evidence.attestingPersonReferenceId === personReferenceId
    && (evidence.evidenceSource === "SIGNED_DOCUMENT"
      || evidence.evidenceSource === "RECORDED_VERBAL"
      || evidence.evidenceSource === "WITNESSED_WRITTEN")
    && typeof evidence.evidenceReference === "string"
    && /^[A-Za-z0-9][A-Za-z0-9._-]{2,254}$/.test(evidence.evidenceReference)
    && evidence.status === "GRANTED"
    && evidence.withdrawnAt === null;
}

export function calculateKpHistoricalKundali(
  value: unknown,
  calculate: typeof calculateBirthChart = calculateBirthChart,
  now = new Date(),
  environment: NodeJS.ProcessEnv = process.env,
): KpHistoricalKundaliCreate {
  if (!isRecord(value)) throw new KpHistoricalKundaliInputError("Provide a historical Kundali record.");
  if ("consentStorage" in value || "consentResearch" in value) {
    throw new KpHistoricalKundaliInputError("Boolean consent fields are not accepted; verifiable consent evidence is required.", "CONSENT_EVIDENCE_REQUIRED");
  }

  const personReferenceId = text(value.personReferenceId, "a pseudonymous person reference", 80, 3);
  if (!/^[A-Za-z][A-Za-z0-9._-]{2,79}$/.test(personReferenceId)) {
    throw new KpHistoricalKundaliInputError("Use a non-identifying reference with letters, numbers, dots, underscores, or hyphens.");
  }
  const dateOfBirth = text(value.dateOfBirth, "a date of birth", 10);
  const exactBirthTime = text(value.exactBirthTime, "an exact birth time", 8);
  const birthCity = text(value.birthCity, "a birth city", 160);
  const timeZone = text(value.timeZone, "an IANA timezone", 100);
  const birthTimeAccuracy = text(value.birthTimeAccuracy, "birth-time accuracy", 32);
  const birthTimeSource = text(value.birthTimeSource, "the birth-time source", 500, 4);
  if (!accuracies.has(birthTimeAccuracy)) {
    throw new KpHistoricalKundaliInputError("Choose a supported birth-time accuracy. Unknown birth times cannot be recorded as exact.");
  }
  const gender = value.gender === undefined || value.gender === null || value.gender === ""
    ? null
    : text(value.gender, "a supported gender value", 32);
  if (gender !== null && !genders.has(gender)) {
    throw new KpHistoricalKundaliInputError("Choose a supported optional gender value.");
  }
  const latitude = finiteNumber(value.latitude, "latitude");
  const longitude = finiteNumber(value.longitude, "longitude");
  const chartInput = validateChartInput({
    localDate: dateOfBirth,
    localTime: exactBirthTime,
    timeZone,
    latitude,
    longitude,
    birthPlace: birthCity,
    birthTimeAccuracy,
    coordinateSource: "birth-record",
    ayanamsa: "Krishnamurti",
    houseSystem: "Placidus",
    nodeMode: "true",
  });
  const chart = calculate(chartInput);
  if (!chart.kp || chart.kp.cusps.length !== 12 || !chart.provenance.engineVersion) {
    throw new KpHistoricalKundaliInputError("The local KP calculation could not produce all 12 Placidus cusps.", "KP_CALCULATION_UNAVAILABLE");
  }
  const moon = chart.kp.planets.find((planet) => planet.name === "Moon");
  const dasha = chart.kpReport?.vimshottariDasha;
  if (!moon || !dasha) {
    throw new KpHistoricalKundaliInputError("The local KP calculation could not produce Moon and Vimshottari Dasha data.", "KP_CALCULATION_UNAVAILABLE");
  }

  const normalizedTime = exactBirthTime.length === 5 ? `${exactBirthTime}:00` : exactBirthTime;
  const normalizedBirthData = {
    dateOfBirth,
    exactBirthTime: normalizedTime,
    timeZone,
    latitude,
    longitude,
  };
  const legacyBirthDataSha256 = createHash("sha256").update(canonicalBirthData(normalizedBirthData)).digest("hex");
  const keyring = getKpBirthHmacKeyring(environment);
  const birthDataHmacCandidates = keyring.keys.map(({ version, key }) => ({
    keyVersion: version,
    hash: computeKpBirthDataHmac(normalizedBirthData, key, version),
  }));
  const currentHmac = birthDataHmacCandidates.find(({ keyVersion }) => keyVersion === keyring.currentVersion);
  if (!currentHmac) throw new KpBirthHmacConfigurationError();
  const consentEvidence = [
    prepareConsentEvidence("STORAGE", value.storageConsent, personReferenceId, now),
    prepareConsentEvidence("RESEARCH", value.researchConsent, personReferenceId, now),
  ];
  return {
    recordId: randomUUID(),
    personReferenceId,
    birthDataHmac: currentHmac.hash,
    birthDataHmacKeyVersion: currentHmac.keyVersion,
    birthDataHmacCandidates,
    legacyBirthDataSha256,
    dateOfBirth,
    exactBirthTime: normalizedTime,
    birthCity,
    latitude,
    longitude,
    timeZone,
    birthTimeAccuracy,
    birthTimeSource,
    gender,
    ayanamsa: "Krishnamurti",
    calculatedChart: {
      ascendant: chart.kp.cusps[0],
      planetaryPositions: chart.kp.planets,
      cuspalPositions: chart.kp.cusps,
      moonNakshatra: moon.nakshatra.name,
      vimshottariDasha: dasha,
    },
    engineVersion: chart.provenance.engineVersion,
    calculatedAt: new Date(chart.provenance.calculatedAt),
    consentEvidence,
    consentStorage: true,
    consentResearch: true,
    consentVersion: "kp-historical-consent-v2",
    consentedAt: now,
  };
}

export function parseKpHistoricalKundaliCsv(content: string): Record<string, unknown>[] {
  if (content.length > 900_000) {
    throw new KpHistoricalKundaliInputError("CSV import must not exceed 900 KB.", "IMPORT_TOO_LARGE");
  }
  const rows = parseCsv(content);
  const headers = [
    "personReferenceId",
    "dateOfBirth",
    "exactBirthTime",
    "birthCity",
    "latitude",
    "longitude",
    "timeZone",
    "birthTimeAccuracy",
    "birthTimeSource",
    "gender",
    "storageConsentVersion",
    "storageAffirmativeAction",
    "storageAttestingPersonReferenceId",
    "storageEvidenceSource",
    "storageEvidenceReference",
    "researchConsentVersion",
    "researchAffirmativeAction",
    "researchAttestingPersonReferenceId",
    "researchEvidenceSource",
    "researchEvidenceReference",
  ];
  if (rows.length < 2 || rows[0].length !== headers.length
    || rows[0].some((header, index) => header.trim() !== headers[index])) {
    throw new KpHistoricalKundaliInputError(`CSV must include this exact header: ${headers.join(",")}.`);
  }
  if (rows.length - 1 > KP_HISTORICAL_IMPORT_MAX_RECORDS) {
    throw new KpHistoricalKundaliInputError(`Import no more than ${KP_HISTORICAL_IMPORT_MAX_RECORDS} records at a time.`);
  }
  return rows.slice(1).map((row, index) => {
    if (row.length !== headers.length) {
      throw new KpHistoricalKundaliInputError(`CSV row ${index + 2} has an unexpected number of columns.`);
    }
    const record = Object.fromEntries(headers.map((header, column) => [header, row[column].trim()]));
    const storageConsent = {
      disclosureVersion: record.storageConsentVersion,
      affirmativeAction: record.storageAffirmativeAction,
      attestingPersonReferenceId: record.storageAttestingPersonReferenceId,
      evidenceSource: record.storageEvidenceSource,
      evidenceReference: record.storageEvidenceReference,
    };
    const researchConsent = {
      disclosureVersion: record.researchConsentVersion,
      affirmativeAction: record.researchAffirmativeAction,
      attestingPersonReferenceId: record.researchAttestingPersonReferenceId,
      evidenceSource: record.researchEvidenceSource,
      evidenceReference: record.researchEvidenceReference,
    };
    const personReferenceId = typeof record.personReferenceId === "string" ? record.personReferenceId : "";
    prepareConsentEvidence("STORAGE", storageConsent, personReferenceId, new Date());
    prepareConsentEvidence("RESEARCH", researchConsent, personReferenceId, new Date());
    return {
      ...record,
      latitude: Number(record.latitude),
      longitude: Number(record.longitude),
      storageConsent,
      researchConsent,
    };
  });
}

function parseCsv(content: string): string[][] {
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
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      if (cell.length) throw new KpHistoricalKundaliInputError("CSV quotes must begin at the start of a field.");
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
    } else {
      cell += character;
    }
  }
  if (quoted) throw new KpHistoricalKundaliInputError("CSV contains an unterminated quoted field.");
  row.push(cell);
  if (row.some((item) => item.trim())) rows.push(row);
  return rows;
}

export function safeKpHistoricalInputError(error: unknown) {
  if (error instanceof KpBirthHmacConfigurationError) return { code: error.code, message: error.message, status: 503 };
  if (error instanceof KpHistoricalKundaliInputError) return { code: error.code, message: error.message, status: 422 };
  if (error instanceof InputError) return { code: error.code, message: error.message, status: 422 };
  return { code: "KP_CALCULATION_UNAVAILABLE", message: "Local KP calculation could not be completed.", status: 503 };
}
