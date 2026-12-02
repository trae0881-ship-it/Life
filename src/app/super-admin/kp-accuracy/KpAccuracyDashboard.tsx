"use client";

import { useEffect, useState, type ChangeEvent } from "react";

type DashboardData = {
  statuses: Record<string, string>;
  referenceProfiles: { independentlyBenchmarked: string; importedProfiles: number; verifiedReferenceFixtures: number; minimumProfilesRequired: number };
  comparisons: {
    profileId: string;
    referenceSoftware: string;
    planetCount: number;
    cuspCount: number;
    planetSubLordAgreement: number;
    planetSubLordTotal: number;
    cuspSubLordAgreement: number;
    cuspSubLordTotal: number;
    dashaPeriodsMatched: number;
    dashaPeriodsTotal: number;
    birthBalanceWithinDatePrecision: boolean;
  }[];
  historicalEvents: {
    development: { total: number; verified: number; userReported: number; unverified: number; profilesWithVerifiedCoverage: number };
    validation: { total: number; verified: number; userReported: number; unverified: number; profilesWithVerifiedCoverage: number };
  };
  backtest: {
    status: string;
    sampleSize: number;
    profileCount: number;
    verifiedEventCount: number;
    candidatePeriodsEvaluated: number;
    candidateCalculationFailures: { profileId: string; detail: string }[];
    uncertainResults: number | null;
    incompatibleEventIds: string[];
    blockers: string[];
    performancePercentages: object | null;
  };
  outstandingDiscrepancies: { profileId: string; category: string; detail: string }[];
  discrepancyCount: number;
  questionEngine: {
    existingPromptSuiteSize: number;
    localPromptTests: string;
    independentChartRuns: number;
    questionResponsesTested: number;
    status: string;
    profiles: { profileId: string; promptCount: number; passed: number; failures: { prompt: string; reasons: string[] }[] }[];
    skippedProfileIds: string[];
  };
  limitations: string[];
};

type ImportPreview = {
  previewOnly: true;
  persisted: false;
  importedProfiles?: number;
  verifiedProfiles?: number;
  comparison?: { comparisons: unknown[]; outstandingDiscrepancies: unknown[] };
  summary?: { dataset: string; total: number; verified: number; userReported: number; unverified: number; profilesWithVerifiedCoverage: number };
  coverageRecords?: number;
  verifiedCoverageRecords?: number;
};

const statusLabels: Record<string, string> = {
  internalCalculationTesting: "Internal calculation tests",
  independentReferenceBenchmark: "Independent references",
  planetaryComparison: "Planetary comparison",
  cuspComparison: "Cusp comparison",
  subLordComparison: "Star/Sub/Sub-Sub Lord comparison",
  dashaComparison: "Dasha comparison",
  historicalBacktesting: "Historical backtesting",
  predictiveValidation: "Prediction validation",
  questionEngineIndependentValidation: "Question engine",
};

export default function KpAccuracyDashboard({ email }: { email: string }) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [collection, setCollection] = useState("reference");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/super-admin/kp-accuracy", { cache: "no-store" });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object" || !("statuses" in result)) {
        throw new Error("KP validation dashboard data could not be loaded.");
      }
      setDashboard(result as DashboardData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "KP validation dashboard data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadDashboard(); }, []);

  async function previewFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImporting(true);
    setError("");
    setPreview(null);
    try {
      if (file.size > 900_000) throw new Error("Choose a validation file no larger than 900 KB.");
      const format = file.name.toLowerCase().endsWith(".csv") ? "csv" : file.name.toLowerCase().endsWith(".json") ? "json" : null;
      if (!format) throw new Error("Choose a JSON or CSV file.");
      const response = await fetch("/api/super-admin/kp-accuracy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collection, format, content: await file.text() }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Validation preview failed.";
        throw new Error(message);
      }
      setPreview(result as ImportPreview);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Validation preview failed.");
    } finally {
      setImporting(false);
    }
  }

  const cards = dashboard ? [
    ["Imported reference profiles", dashboard.referenceProfiles.importedProfiles],
    ["Source-reviewed references", dashboard.referenceProfiles.verifiedReferenceFixtures],
    ["Verified validation events", dashboard.historicalEvents.validation.verified],
    ["Validation candidate periods", dashboard.backtest.candidatePeriodsEvaluated],
  ] as const : [];

  return (
    <main className="super-admin-shell">
      <aside className="super-admin-sidebar">
        <a className="super-admin-brand" href="/super-admin">LIFE Super Admin<small>LIFE · OPERATIONS</small></a>
        <p className="super-admin-identity"><span>Signed in as</span><b>{email}</b></p>
        <nav aria-label="Super Admin navigation" className="super-admin-nav">
          <a href="/super-admin">Overview</a>
          <a className="active" aria-current="page" href="/super-admin/kp-accuracy">KP Accuracy Audit</a>
          <a href="/super-admin/seo">SEO Management</a>
          <a href="/super-admin/database">Database Center</a>
        </nav>
        <div className="super-admin-sidebar-foot"><a href="/dashboard">User panel</a></div>
      </aside>
      <section className="super-admin-main">
        <header className="super-admin-topbar"><span>KP CALCULATION VALIDATION</span><span>SUPER ADMIN</span></header>
        <div className="super-admin-content">
          <p className="super-admin-eyebrow">LIFE · RESEARCH VALIDATION</p>
          <h1>KP Accuracy Audit</h1>
          <p className="super-admin-description">
            Independent calculation benchmarking, historical-event backtesting, and predictive validation are reported separately.
            Report generation and internal tests are not independent accuracy evidence.
          </p>
          {loading && <p className="super-admin-state" aria-live="polite">Loading validation status…</p>}
          {error && <div className="super-admin-error" role="alert"><p>{error}</p><button onClick={() => void loadDashboard()} type="button">Retry</button></div>}
          {dashboard && (
            <>
              <div className="super-admin-metrics kp-audit-metrics">
                {cards.map(([label, value]) => <article className="super-admin-card" key={label}><h2>{label}</h2><p>{value.toLocaleString()}</p></article>)}
              </div>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-status-heading">
                <h2 id="kp-audit-status-heading">Validation status</h2>
                <div className="super-admin-table-wrap">
                  <table className="super-admin-audit-table">
                    <thead><tr><th scope="col">Validation area</th><th scope="col">Status</th></tr></thead>
                    <tbody>{Object.entries(dashboard.statuses).map(([key, value]) => <tr key={key}><td>{statusLabels[key] ?? key}</td><td>{value.replaceAll("-", " ")}</td></tr>)}</tbody>
                  </table>
                </div>
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-import-heading">
                <h2 id="kp-audit-import-heading">Validate a manual import</h2>
                <p>JSON or CSV uploads are preview-only and are not saved to production or counted as reviewed evidence. Reference imports must provide all nine KP planets, 12 cusps, source settings, precision, and Dasha dates.</p>
                <div className="kp-audit-import-controls">
                  <label>Dataset
                    <select disabled={importing} onChange={(event) => { setCollection(event.target.value); setPreview(null); }} value={collection}>
                      <option value="reference">Independent reference calculations</option>
                      <option value="development-events">Development historical events</option>
                      <option value="validation-events">Validation historical events</option>
                    </select>
                  </label>
                  <label>JSON / CSV
                    <input accept=".json,.csv,application/json,text/csv" disabled={importing} onChange={(event) => void previewFile(event)} type="file" />
                  </label>
                </div>
                {importing && <p aria-live="polite" className="super-admin-state">Validating import…</p>}
                {preview && <div className="kp-audit-preview" role="status">
                  <strong>Preview valid · not persisted</strong>
                  {preview.importedProfiles !== undefined && <p>{preview.importedProfiles} reference profile(s) parsed; none are independently verified until their evidence is reviewed.</p>}
                  {preview.summary && <p>{preview.summary.dataset}: {preview.summary.total} event(s), {preview.summary.verified} verified, {preview.summary.userReported} user-reported, {preview.summary.unverified} unverified; {preview.coverageRecords} coverage record(s).</p>}
                  {preview.comparison && <details><summary>Comparison details (reference values are rounded to source precision)</summary><pre>{JSON.stringify(preview.comparison, null, 2)}</pre></details>}
                  <p>To retain the fixture, review its original source and add the normalized data to the versioned KP validation dataset; preview uploads are never stored.</p>
                </div>}
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-comparison-heading">
                <h2 id="kp-audit-comparison-heading">Reviewed reference comparisons</h2>
                {dashboard.comparisons.length === 0
                  ? <p className="super-admin-unavailable">No source-reviewed KP reference fixtures are available. No independent longitude differences or lord-agreement results are claimed.</p>
                  : <div className="super-admin-table-wrap"><table className="super-admin-audit-table">
                    <thead><tr><th scope="col">Profile ID</th><th scope="col">Reference</th><th scope="col">Planets</th><th scope="col">Cusps</th><th scope="col">Planet sub lords</th><th scope="col">Cusp sub lords</th><th scope="col">Dasha periods</th><th scope="col">Birth balance</th></tr></thead>
                    <tbody>{dashboard.comparisons.map((item) => <tr key={item.profileId}>
                      <td>{item.profileId}</td><td>{item.referenceSoftware}</td><td>{item.planetCount}</td><td>{item.cuspCount}</td>
                      <td>{item.planetSubLordAgreement}/{item.planetSubLordTotal}</td><td>{item.cuspSubLordAgreement}/{item.cuspSubLordTotal}</td>
                      <td>{item.dashaPeriodsMatched}/{item.dashaPeriodsTotal}</td><td>{item.birthBalanceWithinDatePrecision ? "within source precision" : "discrepancy"}</td>
                    </tr>)}</tbody>
                  </table></div>}
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-events-heading">
                <h2 id="kp-audit-events-heading">Historical datasets</h2>
                <p>Development: {dashboard.historicalEvents.development.total} events ({dashboard.historicalEvents.development.verified} source-verified). Validation: {dashboard.historicalEvents.validation.total} events ({dashboard.historicalEvents.validation.verified} source-verified) across {dashboard.historicalEvents.validation.profilesWithVerifiedCoverage} reviewed profiles.</p>
                <p>Backtest sample: {dashboard.backtest.sampleSize} eligible events across {dashboard.backtest.profileCount} profiles; {dashboard.backtest.candidatePeriodsEvaluated} candidate periods; {dashboard.backtest.uncertainResults ?? 0} uncertain results. Performance percentages: {dashboard.backtest.performancePercentages ? "available under the documented evaluation threshold" : "withheld pending adequate verified data"}.</p>
                {dashboard.backtest.candidateCalculationFailures.length > 0 && <ul>{dashboard.backtest.candidateCalculationFailures.map((failure) => <li key={`${failure.profileId}-${failure.detail}`}>{failure.profileId}: {failure.detail}</li>)}</ul>}
                {dashboard.backtest.incompatibleEventIds.length > 0 && <p>Excluded events with houses that differ from fixed category rules: {dashboard.backtest.incompatibleEventIds.join(", ")}.</p>}
                {dashboard.backtest.blockers.length > 0 && <ul>{dashboard.backtest.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-discrepancies-heading">
                <h2 id="kp-audit-discrepancies-heading">Outstanding discrepancies</h2>
                {dashboard.discrepancyCount
                  ? <ul>{dashboard.outstandingDiscrepancies.map((item, index) => <li key={`${item.profileId}-${item.category}-${index}`}><b>{item.profileId} · {item.category}:</b> {item.detail}</li>)}</ul>
                  : <p>No reviewed fixture comparisons exist, so discrepancy count is not evidence of agreement.</p>}
                <p>Existing question suite: {dashboard.questionEngine.existingPromptSuiteSize} prompts; {dashboard.questionEngine.questionResponsesTested} responses across {dashboard.questionEngine.independentChartRuns} independently benchmarked chart runs. Status: {dashboard.questionEngine.status.replaceAll("-", " ")}.</p>
                {dashboard.questionEngine.profiles.length > 0 && <ul>{dashboard.questionEngine.profiles.map((profile) => <li key={profile.profileId}>{profile.profileId}: {profile.passed}/{profile.promptCount} prompts passed.</li>)}</ul>}
                {dashboard.questionEngine.skippedProfileIds.length > 0 && <p>Question audit skipped profiles with reference discrepancies: {dashboard.questionEngine.skippedProfileIds.join(", ")}.</p>}
              </section>
              <ul className="kp-audit-limitations">{dashboard.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
