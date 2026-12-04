import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getCalculationAuditReport } from "../src/server/calculation-audit.ts";
import { handleCalculationAudit } from "../src/server/calculation-audit-handler.ts";

test("calculation audit compares the exact checked-in fixture coverage without claiming full verification", () => {
  const report = getCalculationAuditReport(new Date("2026-01-02T03:04:05.000Z"));
  assert.equal(report.generatedAt, "2026-01-02T03:04:05.000Z");
  assert.equal(report.status, "PARTIAL");
  assert.equal(report.caseCount, 3);
  assert.equal(report.jpl.passed, 14);
  assert.equal(report.jpl.total, 14);
  assert.equal(report.pyjhora.divisionalSigns.passed, 2160);
  assert.equal(report.pyjhora.divisionalSigns.total, 2160);
  assert.equal(report.pyjhora.d1Longitudes.passed, 36);
  assert.equal(report.pyjhora.d1Longitudes.total, 36);
  assert.equal(report.pyjhora.ascendantAndCusps.passed, 39);
  assert.equal(report.pyjhora.ascendantAndCusps.total, 39);
  assert.deepEqual(report.failedChecks, []);
  assert.ok(report.unsupportedValidation.some((item) => /numeric ayanamsa reference/i.test(item)));
  assert.ok(report.unsupportedValidation.some((item) => /KP lords/i.test(item)));
});

test("standalone build traces offline fixtures and permits only the privacy-enhanced YouTube player frame", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /\.\/data\/reference\/\*\*\/\*/);
  assert.match(config, /frame-src https:\/\/www\.youtube-nocookie\.com/);
});

test("calculation audit handler runs only for Super Admin and reports failures without details", async () => {
  let runs = 0;
  const denied = await handleCalculationAudit(new Request("https://life.example/api/audit"), {
    async authorize() { return { status: 401, user: null }; },
    async loadReport() { runs++; return {}; },
  });
  assert.equal(denied.status, 401);
  assert.equal(runs, 0);

  const success = await handleCalculationAudit(new Request("https://life.example/api/audit"), {
    async authorize() { return { status: 200, user: { id: "super-admin" } }; },
    async loadReport() { runs++; return { status: "PARTIAL" }; },
  });
  assert.equal(success.status, 200);
  assert.equal(runs, 1);

  const failed = await handleCalculationAudit(new Request("https://life.example/api/audit"), {
    async authorize() { return { status: 200, user: { id: "super-admin" } }; },
    async loadReport() { throw new Error("sensitive underlying failure"); },
  });
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /sensitive underlying failure/);
});
