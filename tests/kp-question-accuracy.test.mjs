import test from "node:test";
import assert from "node:assert/strict";
import { calculateBirthChart } from "../src/calculation/chart.ts";
import { answerKundliQuestion } from "../src/presentation/kundli-assistant.ts";

const chart = calculateBirthChart({
  fullName: "AMRENDRA KUMAR PAAL",
  birthPlace: "Rajpura",
  localDate: "1997-04-27",
  localTime: "05:45",
  timeZone: "Asia/Kolkata",
  latitude: 30.483997,
  longitude: 76.593948,
  ayanamsa: "Lahiri",
  houseSystem: "WholeSign",
  nodeMode: "both",
  birthTimeAccuracy: "exact",
});
const at = new Date("2026-03-01T00:00:00.000Z");

test("30 KP questions use this saved chart and return cusp, significator, Dasha, and uncertainty evidence", () => {
  const questions = [
    "KP career change prospects",
    "KP business prospects",
    "KP financial development",
    "KP marriage indicators",
    "KP education indicators",
    "KP foreign travel indicators",
    "KP property prospects",
    "Current KP Mahadasha",
    "Upcoming KP Bhukti",
    "10th cusp sub lord in KP",
    "7th cusp sub lord in KP",
    "KP significators of house 10",
    "KP supportive career periods",
    "KP challenging periods",
    "KP houses for marriage",
    "KP business partnership",
    "KP financial timing",
    "KP study and education",
    "KP foreign settlement",
    "KP property timing",
    "KP money houses",
    "Current KP running Dasha Bhukti Antara",
    "Next KP Bhukti after now",
    "KP sub lord of 4th cusp",
    "KP sub lord of 9th cusp",
    "KP sub lord of 12th cusp",
    "KP career houses 2 6 10 11",
    "KP marriage houses 2 7 11",
    "KP evidence for health houses",
    "KP में करियर परिवर्तन के संकेत?",
    "Hamare KP chart me business ka yog?",
    "KP वित्तीय विकास",
    "KP mein shaadi ke yog?",
    "KP mein videsh yatra ke sanket?",
  ];

  assert.ok(questions.length >= 30);
  for (const question of questions) {
    const answer = answerKundliQuestion(chart, question, "en", at);
    assert.equal(answer.topic, "kp", question);
    assert.equal(answer.status, "limited", question);
    assert.equal(answer.provenance.chartId, chart.provenance.resultHash, question);
    assert.ok(answer.evidence.some((item) => item.startsWith("House ")), question);
    assert.ok(answer.evidence.some((item) => item.includes("Current KP Vimshottari period:")), question);
    assert.ok(answer.evidence.some((item) => item.startsWith("Planets signifying these houses:")), question);
    assert.ok(answer.limitations.length > 0, question);
  }
});

test("direct 7th and 10th cusp questions answer from their own saved cusp data", () => {
  for (const [question, house] of [["7th cusp sub lord in KP", 7], ["10th cusp sub lord in KP", 10]]) {
    const cusp = chart.kp.cusps.find((item) => item.house === house);
    const answer = answerKundliQuestion(chart, question, "en", at);
    assert.ok(answer.explanation.includes(`The ${house}${house === 7 ? "th" : "th"} cusp sub lord is ${cusp.sub.lord}.`));
    assert.ok(answer.evidence.some((item) => item.startsWith(`House ${house}:`)));
  }
});

test("legacy saved KP reports derive Dasha from saved KP Moon rather than selected-chart Moon", () => {
  const legacy = structuredClone(chart);
  delete legacy.kpReport.vimshottariDasha;
  const answer = answerKundliQuestion(legacy, "Current KP Mahadasha", "en", at);
  assert.equal(answer.status, "limited");
  assert.ok(answer.evidence.some((item) => item.includes("Current KP Vimshottari period:")));
  assert.ok(answer.evidence.some((item) => item.includes("Planets signifying these houses:")));
});

test("KP questions do not substitute missing cusp data or claim health outcomes", () => {
  const noCuspSeven = {
    ...chart,
    kp: { ...chart.kp, cusps: chart.kp.cusps.filter((cusp) => cusp.house !== 7) },
  };
  const missing = answerKundliQuestion(noCuspSeven, "7th cusp sub lord in KP", "en", at);
  assert.equal(missing.status, "unavailable");
  assert.ok(missing.explanation.includes("missing"));
  assert.deepEqual(missing.evidence, ["Missing KP cusp data for house 7."]);

  const health = answerKundliQuestion(chart, "KP evidence for health houses", "en", at);
  assert.equal(health.topic, "kp");
  assert.ok(health.limitations.some((item) => item.includes("not medical advice or a diagnosis")));
  assert.doesNotMatch(health.explanation, /diagnos|disease|illness/i);

  const noMoon = {
    ...chart,
    kp: { ...chart.kp, planets: chart.kp.planets.filter((planet) => planet.name !== "Moon") },
    kpReport: { ...chart.kpReport, vimshottariDasha: undefined },
  };
  const missingDasha = answerKundliQuestion(noMoon, "Current KP Mahadasha", "en", at);
  assert.equal(missingDasha.status, "unavailable");
  assert.ok(missingDasha.limitations.some((item) => item.includes("was not substituted")));
});
