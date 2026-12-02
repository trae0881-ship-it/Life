import test from "node:test";
import assert from "node:assert/strict";
import { calculateBirthChart, calculateKpBirthTimeSensitivity, calculateKpSensitivityProfiles } from "../src/calculation/chart.ts";
import { generateKpReport } from "../src/calculation/kp-report.ts";
import { answerKundliQuestion } from "../src/presentation/kundli-assistant.ts";

const rajpura = {
  fullName: "AMRENDRA KUMAR PAAL",
  birthPlace: "Rajpura",
  localDate: "1997-04-27",
  localTime: "05:45:00",
  timeZone: "Asia/Kolkata",
  latitude: 30.483997,
  longitude: 76.593948,
  birthTimeAccuracy: "exact",
};
const rajpuraTimes = ["05:30:00", "05:35:00", "05:40:00", "05:43:00", "05:44:00", "05:45:00", "05:46:00", "05:47:00", "05:50:00", "05:55:00", "06:00:00"];

test("Rajpura KP sensitivity report includes the requested 11 local-time profiles and all 12 Placidus cusps", () => {
  const profiles = calculateKpSensitivityProfiles(rajpura, rajpuraTimes);
  assert.deepEqual(profiles.map((profile) => profile.localTime), rajpuraTimes);
  assert.ok(profiles.every((profile) => profile.cusps.length === 12));
  assert.ok(profiles.every((profile) => profile.cusps[0].longitude === profile.ascendantLongitude));
  assert.equal(new Set(profiles.map((profile) => profile.startingMahadasha)).size, 1);
  assert.ok(profiles[0].ascendantLongitude !== profiles.at(-1).ascendantLongitude);
  assert.ok(profiles.some((profile) => profile.cusps.some((cusp) => cusp.subLord !== profiles[5].cusps[cusp.house - 1].subLord)));
  assert.ok(profiles.every((profile) => profile.moonNakshatra === "Mula"));
  for (let house = 0; house < 12; house++) {
    assert.ok(new Set(profiles.map((profile) => profile.cusps[house].subLord)).size > 1, `H${house + 1} sub lord changes`);
    assert.ok(new Set(profiles.map((profile) => profile.cusps[house].subSubLord)).size > 1, `H${house + 1} sub-sub lord changes`);
  }
  assert.ok(Math.abs((profiles.at(-1).ascendantLongitude - profiles[0].ascendantLongitude) - 9.87570357) < 1e-5);
  assert.ok(Math.abs((profiles[0].birthBalanceYears - profiles.at(-1).birthBalanceYears) - 0.14789783) < 1e-5);
});

test("Rajpura no-period conclusions identify cusp and three-lord gates separately", () => {
  const chart = calculateBirthChart({
    ...rajpura,
    ayanamsa: "Krishnamurti",
    houseSystem: "Placidus",
    nodeMode: "true",
  });
  const report = generateKpReport({
    input: chart.input,
    kp: chart.kp,
    vimshottariDasha: chart.kpReport.vimshottariDasha,
    birthTimeSensitivity: chart.kpReport.birthTimeSensitivity,
  }, new Date("2026-03-01T00:00:00.000Z"));
  const sections = new Map(report.lifeSections.map((section) => [section.key, section]));
  assert.equal(sections.get("career").evidenceReasonCode, "three-lord-rule-not-met");
  assert.equal(sections.get("finance").evidenceReasonCode, "three-lord-rule-not-met");
  assert.equal(sections.get("marriage").evidenceReasonCode, "three-lord-rule-not-met");
  assert.equal(sections.get("business").evidenceReasonCode, "key-cusp-rule-not-met");
  assert.equal(sections.get("business").relevantCusps.find((cusp) => cusp.house === 10).subLord, "Rahu");
  assert.equal(sections.get("business").periods.length, 0);
});

test("declared birth-time intervals report cusp sub-lord sensitivity and Dasha balance range", () => {
  const result = calculateKpBirthTimeSensitivity({ ...rajpura, birthTimeAccuracy: "within-5-minutes" });
  assert.equal(result.status, "sensitive");
  assert.equal(result.windowMinutes, 5);
  assert.equal(result.sampleCount, 21);
  assert.ok(result.sensitiveCusps.length > 0);
  assert.ok(result.cusps.every((cusp) => cusp.subLordChanges.length > 0 || cusp.subSubLordChanges.length > 0 || result.stableCusps.includes(cusp.house)));
  assert.equal(result.dasha.startingMahadashaStable, true);
  assert.ok(result.dasha.balanceRangeDays > 0);
  assert.match(result.explanation, /sampled every 30 seconds/i);
});

test("KP report and saved-chart question expose relevant cusp sensitivity", () => {
  const chart = calculateBirthChart({
    ...rajpura,
    birthTimeAccuracy: "within-5-minutes",
    ayanamsa: "Krishnamurti",
    houseSystem: "Placidus",
    nodeMode: "true",
  });
  const career = chart.kpReport.lifeSections.find((section) => section.key === "career");
  assert.ok(career.birthTimeSensitivity.changedCusps.length > 0);
  assert.match(career.birthTimeSensitivity.explanation, /sub-lord changes/i);
  const answer = answerKundliQuestion(chart, "KP career change prospects", "en", new Date("2026-03-01T00:00:00.000Z"));
  assert.ok(answer.evidence.some((item) => item.includes("Birth-time sensitivity warning: sub lord changes at relevant cusps")));
});

test("exact, approximate, and unspecified birth-time confidence are not conflated with measured stability", () => {
  const exact = calculateKpBirthTimeSensitivity(rajpura);
  const approximate = calculateKpBirthTimeSensitivity({ ...rajpura, birthTimeAccuracy: "approximate" });
  const unspecified = calculateKpBirthTimeSensitivity({ ...rajpura, birthTimeAccuracy: undefined });
  assert.equal(exact.status, "declared-exact");
  assert.equal(approximate.status, "not-assessed");
  assert.equal(unspecified.status, "not-assessed");
  assert.match(approximate.explanation, /without a numeric uncertainty interval/i);
  assert.match(unspecified.explanation, /No numeric birth-time uncertainty interval/i);
});
