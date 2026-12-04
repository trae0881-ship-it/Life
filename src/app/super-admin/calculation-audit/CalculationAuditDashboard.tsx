"use client";

import { useEffect, useState } from "react";

type AuditReport = {
  generatedAt: string;
  status: "PARTIAL" | "FAIL";
  engineVersions: string[];
  caseCount: number;
  jpl: {
    source: string;
    toleranceArcseconds: number;
    comparisons: {
      caseId: string;
      epoch: string;
      planet: string;
      longitudeDifferenceArcseconds: number;
      latitudeDifferenceArcseconds: number;
      withinReferenceTolerance: boolean;
    }[];
    passed: number;
    total: number;
  };
  pyjhora: {
    source: string;
    numericToleranceDegrees: number;
    divisionalSigns: { passed: number; total: number };
    d1Longitudes: { passed: number; total: number };
    ascendantAndCusps: { passed: number; total: number };
  };
  unsupportedValidation: string[];
  failedChecks: { caseId: string; category: string; detail: string }[];
};

function resultText(passed: number, total: number) {
  return total ? `${passed} / ${total} reference comparisons passed` : "NOT ENOUGH DATA";
}

export default function CalculationAuditDashboard() {
  const [report, setReport] = useState<AuditReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/super-admin/calculation-audit", { cache: "no-store" })
      .then(async (response) => {
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
            ? body.error : "Calculation audit could not be loaded.";
          throw new Error(message);
        }
        if (!body || typeof body !== "object" || !("jpl" in body) || !("pyjhora" in body)
          || !("failedChecks" in body) || !Array.isArray(body.failedChecks)) {
          throw new Error("Calculation audit response was invalid.");
        }
        if (active) setReport(body as AuditReport);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Calculation audit could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <main className="super-admin-shell">
      <aside className="super-admin-sidebar">
        <a className="super-admin-brand" href="/super-admin">LIFE Super Admin<small>LIFE · OPERATIONS</small></a>
        <nav aria-label="Super Admin navigation" className="super-admin-nav">
          <a href="/super-admin">Overview</a>
          <a href="/super-admin/kp-accuracy">KP validation</a>
          <a aria-current="page" className="active" href="/super-admin/calculation-audit">Calculation audit</a>
        </nav>
      </aside>
      <section className="super-admin-main">
        <header className="super-admin-topbar"><span>CALCULATION AUDIT</span><span>Super Admin</span></header>
        <div className="super-admin-content">
          <p className="super-admin-eyebrow">LIFE · ENGINE VALIDATION</p>
          <h1>Calculation audit</h1>
          <p className="super-admin-description">
            This on-demand run recalculates checked-in, non-user reference fixtures. It reports comparisons and gaps, not an overall accuracy score.
          </p>
          {loading && <p aria-live="polite" className="super-admin-state">Running offline reference comparisons…</p>}
          {error && <p className="super-admin-error" role="alert">{error}</p>}
          {report && <>
            <section aria-label="Audit run summary" className="super-admin-metrics">
              <article className="super-admin-card"><h2>Run status</h2><p>{report.status === "PARTIAL" ? "PARTIAL" : "FAIL"}</p></article>
              <article className="super-admin-card"><h2>Reference cases</h2><p>{report.caseCount}</p></article>
              <article className="super-admin-card"><h2>Calculation engine</h2><p>{report.engineVersions.join(", ") || "Unknown"}</p></article>
              <article className="super-admin-card"><h2>Run time</h2><p>{new Date(report.generatedAt).toLocaleString()}</p></article>
            </section>
            <section className="super-admin-readiness">
              <h2 className="super-admin-database-heading">Reference comparisons</h2>
              <p className="super-admin-audit-note">{report.jpl.source}. Fixed tolerance: {report.jpl.toleranceArcseconds} arcseconds.</p>
              <p className={report.jpl.total === report.jpl.passed ? "super-admin-audit-note" : "super-admin-unavailable"}>
                JPL planetary longitudes and latitudes: {resultText(report.jpl.passed, report.jpl.total)}
              </p>
              <p className="super-admin-audit-note">{report.pyjhora.source}</p>
              <p className="super-admin-audit-note">D1–D60 sign placements: {resultText(report.pyjhora.divisionalSigns.passed, report.pyjhora.divisionalSigns.total)}</p>
              <p className="super-admin-audit-note">D1 longitudes: {resultText(report.pyjhora.d1Longitudes.passed, report.pyjhora.d1Longitudes.total)}</p>
              <p className="super-admin-audit-note">Ascendant and house cusps: {resultText(report.pyjhora.ascendantAndCusps.passed, report.pyjhora.ascendantAndCusps.total)}</p>
              <p className="super-admin-audit-note">Numeric tolerance: {report.pyjhora.numericToleranceDegrees.toExponential(3)} degrees.</p>
              <p className="super-admin-audit-note">Ayanamsa numeric validation: NOT ENOUGH DATA. KP, Dasha, Panchanga, Yogas, Doshas and transit validation remain bounded by the evidence listed below.</p>
              <div className="super-admin-table-wrap">
                <table className="super-admin-audit-table">
                  <thead><tr><th>Fixture</th><th>Epoch</th><th>Body</th><th>Longitude delta (arcsec)</th><th>Latitude delta (arcsec)</th><th>Result</th></tr></thead>
                  <tbody>{report.jpl.comparisons.map((item, index) => (
                    <tr key={`${item.caseId}-${item.planet}-${index}`}>
                      <td>{item.caseId}</td><td>{item.epoch}</td><td>{item.planet}</td>
                      <td>{item.longitudeDifferenceArcseconds.toFixed(5)}</td>
                      <td>{item.latitudeDifferenceArcseconds.toFixed(5)}</td>
                      <td>{item.withinReferenceTolerance ? "PASS" : "FAIL"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
            <section className="super-admin-readiness">
              <h2 className="super-admin-database-heading">Failed checks</h2>
              {report.failedChecks.length
                ? <ul>{report.failedChecks.map((failure, index) => <li key={`${failure.caseId}-${failure.category}-${index}`}><b>{failure.caseId} · {failure.category}:</b> {failure.detail}</li>)}</ul>
                : <p className="super-admin-audit-note">No mismatches were found in the supported reference comparisons for this run.</p>}
            </section>
            <section className="super-admin-readiness">
              <h2 className="super-admin-database-heading">Validation limits</h2>
              <ul>{report.unsupportedValidation.map((item) => <li key={item}>{item}</li>)}</ul>
              <p className="super-admin-audit-note">KP validation, including reviewed historical-reference and event datasets, is available in the <a href="/super-admin/kp-accuracy">KP validation dashboard</a>.</p>
            </section>
          </>}
        </div>
      </section>
    </main>
  );
}
