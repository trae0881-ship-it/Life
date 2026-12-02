import test from "node:test";
import assert from "node:assert/strict";
import { calculateBirthChart } from "../src/calculation/chart.ts";
import { answerKundliQuestion } from "../src/presentation/kundli-assistant.ts";
import { auditKpQuestionAnswers, KP_AUDIT_QUESTION_PROMPTS } from "../src/server/kp-question-benchmark.ts";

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

test("34 KP questions use this saved chart and return cusp, significator, Dasha, and uncertainty evidence", () => {
  const questions = KP_AUDIT_QUESTION_PROMPTS;
  assert.equal(questions.length, 34);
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

test("the 34-prompt audit checks chart identity, cusp, significator, Dasha and sensitivity evidence", () => {
  const result = auditKpQuestionAnswers(chart, at);
  assert.equal(result.tested, 34);
  assert.equal(result.passed, 34);
  assert.deepEqual(result.failures, []);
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
