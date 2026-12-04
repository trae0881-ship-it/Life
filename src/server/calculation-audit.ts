import { readFileSync } from "node:fs";
import path from "node:path";
import { calculateBirthChart } from "../calculation/chart.ts";
import type { BirthInput } from "../calculation/time.ts";

type NatalCase = {
  id: string;
  input: BirthInput;
  expectedUtc: string;
  expectedOffset: string;
  referenceEpoch: string;
  ephemeris: { referenceFixture: string };
  retrogradeBody?: string;
};
type NatalManifest = { cases: NatalCase[] };
type JplBody = { name: string; longitudeDegrees: number; latitudeDegrees: number };
type JplReference = {
  epoch: string;
  comparison: { toleranceArcseconds: number; rateToleranceDegreesPerDay?: number };
  bodies?: JplBody[];
  body?: { name: string; samples: { longitudeDegrees: number; latitudeDegrees: number }[] };
};
type PyJhoraPlacement = { signIndex: number; longitudeDegrees?: number };
type PyJhoraCase = {
  id: string;
  charts: Record<string, Record<string, PyJhoraPlacement>>;
  houses: { ascendantLongitude: number; cusps: number[] };
};
type PyJhoraManifest = { cases: PyJhoraCase[] };

const numericToleranceDegrees = 4 * Number.EPSILON * 360;
const wrapDifference = (left: number, right: number) => ((left - right + 540) % 360) - 180;

function readData<T>(filename: string): T {
  return JSON.parse(readFileSync(path.join(process.cwd(), "data", "reference", filename), "utf8")) as T;
}

function placementFor(chart: ReturnType<typeof calculateBirthChart>, division: number, name: string) {
  if (division === 1) {
    if (name === "Lagna") return { signIndex: Math.floor(chart.ascendant.longitude / 30), longitude: chart.ascendant.longitude };
    const planet = chart.planets.find((item) => item.name === (name === "Rahu" ? "True node" : name));
    return planet && { signIndex: Math.floor(planet.siderealLongitude / 30), longitude: planet.siderealLongitude };
  }
  const placement = chart.divisionalCharts[`D${division}`].find((item) => item.name === (name === "Rahu" ? "True node" : name));
  return placement && { signIndex: placement.signIndex, longitude: placement.longitude };
}

export function getCalculationAuditReport(now = new Date()) {
  const natalManifest = readData<NatalManifest>("natal-chart-jpl-cases.json");
  const pyjhoraManifest = readData<PyJhoraManifest>("pyjhora-natal-cases.json");
  const pyjhoraById = new Map(pyjhoraManifest.cases.map((fixture) => [fixture.id, fixture]));
  const jplCache = new Map<string, JplReference>();
  const jplComparisons: {
    caseId: string;
    epoch: string;
    planet: string;
    longitudeDifferenceArcseconds: number;
    latitudeDifferenceArcseconds: number;
    withinReferenceTolerance: boolean;
  }[] = [];
  const divisionalComparisons: { caseId: string; division: number; name: string; signMatches: boolean }[] = [];
  const d1LongitudeComparisons: { caseId: string; name: string; differenceDegrees: number; withinNumericTolerance: boolean }[] = [];
  const houseComparisons: { caseId: string; house: number; differenceDegrees: number; withinNumericTolerance: boolean }[] = [];
  const failedChecks: { caseId: string; category: string; detail: string }[] = [];
  const engineVersions = new Set<string>();

  for (const fixtureCase of natalManifest.cases) {
    try {
      const chart = calculateBirthChart(fixtureCase.input);
      engineVersions.add(chart.provenance.engineVersion);
      if (chart.input.utc !== fixtureCase.expectedUtc || chart.input.resolvedOffset !== fixtureCase.expectedOffset) {
        failedChecks.push({ caseId: fixtureCase.id, category: "timezone-resolution", detail: "Resolved UTC instant or offset differs from the checked-in expected value." });
      }

      let reference = jplCache.get(fixtureCase.ephemeris.referenceFixture);
      if (!reference) {
        reference = readData<JplReference>(fixtureCase.ephemeris.referenceFixture);
        jplCache.set(fixtureCase.ephemeris.referenceFixture, reference);
      }
      if (reference.epoch !== fixtureCase.referenceEpoch) {
        failedChecks.push({ caseId: fixtureCase.id, category: "jpl-fixture", detail: "Reference epoch does not match the case manifest." });
      }
      const expectedBodies = reference.bodies ?? (reference.body?.samples.length
        ? [{ name: reference.body.name, ...reference.body.samples[0] }]
        : []);
      for (const expected of expectedBodies) {
        const actual = chart.planets.find((planet) => planet.name === expected.name);
        if (!actual) {
          failedChecks.push({ caseId: fixtureCase.id, category: "jpl-planetary-position", detail: `${expected.name} is absent from the calculated chart.` });
          continue;
        }
        const longitudeDifferenceArcseconds = wrapDifference(actual.tropicalLongitude, expected.longitudeDegrees) * 3600;
        const latitudeDifferenceArcseconds = (actual.latitude - expected.latitudeDegrees) * 3600;
        const withinReferenceTolerance = Math.abs(longitudeDifferenceArcseconds) <= reference.comparison.toleranceArcseconds
          && Math.abs(latitudeDifferenceArcseconds) <= reference.comparison.toleranceArcseconds;
        jplComparisons.push({
          caseId: fixtureCase.id,
          epoch: reference.epoch,
          planet: expected.name,
          longitudeDifferenceArcseconds,
          latitudeDifferenceArcseconds,
          withinReferenceTolerance,
        });
        if (!withinReferenceTolerance) {
          failedChecks.push({ caseId: fixtureCase.id, category: "jpl-planetary-position", detail: `${expected.name} exceeds the checked-in DE441 tolerance.` });
        }
        if (fixtureCase.retrogradeBody === expected.name && reference.body?.samples.length === 2) {
          const jplRate = (reference.body.samples[1].longitudeDegrees - reference.body.samples[0].longitudeDegrees) * 1440;
          const rateTolerance = reference.comparison.rateToleranceDegreesPerDay;
          if (actual.motion !== "Retrograde" || rateTolerance === undefined || Math.abs(actual.longitudeSpeed - jplRate) > rateTolerance) {
            failedChecks.push({ caseId: fixtureCase.id, category: "retrograde-rate", detail: `${expected.name} direction or rate differs from the checked-in adjacent-epoch comparison.` });
          }
        }
      }

      const pyjhora = pyjhoraById.get(fixtureCase.id);
      if (!pyjhora) {
        failedChecks.push({ caseId: fixtureCase.id, category: "pyjhora-fixture", detail: "No fixed PyJHora comparison record exists for this case." });
        continue;
      }
      for (let division = 1; division <= 60; division++) {
        const expectedChart = pyjhora.charts[`D${division}`];
        if (!expectedChart) {
          failedChecks.push({ caseId: fixtureCase.id, category: "divisional-chart", detail: `The reference has no D${division} record.` });
          continue;
        }
        for (const [name, expected] of Object.entries(expectedChart)) {
          if (name === "Ketu") continue;
          const actual = placementFor(chart, division, name);
          const signMatches = Boolean(actual && actual.signIndex === expected.signIndex);
          divisionalComparisons.push({ caseId: fixtureCase.id, division, name, signMatches });
          if (!signMatches) {
            failedChecks.push({ caseId: fixtureCase.id, category: `D${division}-sign`, detail: `${name} sign differs from the fixed PyJHora fixture.` });
          }
          if (division === 1 && actual && typeof expected.longitudeDegrees === "number") {
            const differenceDegrees = actual.longitude - expected.longitudeDegrees;
            const withinNumericTolerance = Math.abs(differenceDegrees) <= numericToleranceDegrees;
            d1LongitudeComparisons.push({ caseId: fixtureCase.id, name, differenceDegrees, withinNumericTolerance });
            if (!withinNumericTolerance) {
              failedChecks.push({ caseId: fixtureCase.id, category: "D1-longitude", detail: `${name} longitude differs from the fixed PyJHora fixture.` });
            }
          }
        }
      }

      const ascendantDifference = chart.ascendant.longitude - pyjhora.houses.ascendantLongitude;
      if (Math.abs(ascendantDifference) > numericToleranceDegrees) {
        failedChecks.push({ caseId: fixtureCase.id, category: "ascendant", detail: "Ascendant differs from the fixed PyJHora fixture." });
      }
      houseComparisons.push({
        caseId: fixtureCase.id,
        house: 1,
        differenceDegrees: ascendantDifference,
        withinNumericTolerance: Math.abs(ascendantDifference) <= numericToleranceDegrees,
      });
      for (let index = 0; index < 12; index++) {
        const differenceDegrees = chart.houses[index].cuspLongitude - pyjhora.houses.cusps[index];
        const withinNumericTolerance = Math.abs(differenceDegrees) <= numericToleranceDegrees;
        houseComparisons.push({ caseId: fixtureCase.id, house: index + 1, differenceDegrees, withinNumericTolerance });
        if (!withinNumericTolerance) {
          failedChecks.push({ caseId: fixtureCase.id, category: "house-cusp", detail: `House ${index + 1} cusp differs from the fixed PyJHora fixture.` });
        }
      }
    } catch (error) {
      failedChecks.push({
        caseId: fixtureCase.id,
        category: "calculation-unavailable",
        detail: error instanceof Error ? error.message : "The fixed calculation case could not be evaluated.",
      });
    }
  }

  const allComparisonsPassed = failedChecks.length === 0;
  return {
    generatedAt: now.toISOString(),
    status: allComparisonsPassed ? "PARTIAL" as const : "FAIL" as const,
    engineVersions: [...engineVersions],
    caseCount: natalManifest.cases.length,
    jpl: {
      source: "NASA/JPL Horizons DE441 fixed offline fixtures",
      toleranceArcseconds: 0.5,
      comparisons: jplComparisons,
      passed: jplComparisons.filter((item) => item.withinReferenceTolerance).length,
      total: jplComparisons.length,
    },
    pyjhora: {
      source: "PyJHora 4.8.7 fixed offline fixtures; shared Swiss Ephemeris core caveat applies",
      numericToleranceDegrees,
      divisionalSigns: {
        passed: divisionalComparisons.filter((item) => item.signMatches).length,
        total: divisionalComparisons.length,
      },
      d1Longitudes: {
        passed: d1LongitudeComparisons.filter((item) => item.withinNumericTolerance).length,
        total: d1LongitudeComparisons.length,
      },
      ascendantAndCusps: {
        passed: houseComparisons.filter((item) => item.withinNumericTolerance).length,
        total: houseComparisons.length,
      },
    },
    unsupportedValidation: [
      "No independent numeric ayanamsa reference is stored.",
      "KP lords, significators, event timing, and Dasha/Bhukti/Antara require the separate KP validation dashboard and reviewed reference records.",
      "Vimshottari periods, Panchanga event times, Yogas, Doshas, planetary state, and transit predictions lack complete independent fixture coverage.",
      "JPL fixtures validate selected tropical planetary positions only; they do not establish the entire chart's accuracy.",
    ],
    failedChecks,
  };
}
