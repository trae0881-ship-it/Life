"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Dataset = "PENDING_REVIEW" | "DEVELOPMENT" | "VALIDATION" | "REJECTED" | "WITHDRAWN";
type RecordSummary = {
  id: string;
  recordId: string | null;
  personReferenceId: string | null;
  dateOfBirth: string | null;
  exactBirthTime: string | null;
  birthCity: string | null;
  birthTimeAccuracy: string | null;
  dataset: Dataset;
  submittedByUserId: string;
  submittedAt: string;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  engineVersion: string | null;
  calculatedAt: string | null;
};
type PageResponse = {
  items: RecordSummary[];
  counts: Record<Dataset, number>;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

const datasetLabels: Record<Dataset, string> = {
  PENDING_REVIEW: "Pending review",
  DEVELOPMENT: "Development",
  VALIDATION: "Validation",
  REJECTED: "Rejected",
  WITHDRAWN: "Consent withdrawn",
};

const datasetValues: Dataset[] = ["PENDING_REVIEW", "DEVELOPMENT", "VALIDATION", "REJECTED", "WITHDRAWN"];
const navigation = [
  ["records", "Historical Kundali Records"],
  ["add", "Add New Kundali"],
  ["import", "Import Kundalis"],
  ["events", "Historical Events"],
  ["datasets", "Dataset Management"],
  ["verification", "Verification Queue"],
  ["readiness", "Training Readiness"],
] as const;

function responseMessage(body: unknown, status: number) {
  const result = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const message = typeof result.error === "string" ? result.error : "The request could not be completed.";
  const code = typeof result.code === "string" ? ` (${result.code})` : "";
  return `${message}${code} (HTTP ${status})`;
}

export default function KpLearningDashboard({ userId }: { userId: string }) {
  const [dashboard, setDashboard] = useState<PageResponse | null>(null);
  const [datasetFilter, setDatasetFilter] = useState<Dataset | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<unknown>(null);

  const loadRecords = useCallback(async (nextPage = 1, filter = datasetFilter) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(nextPage), pageSize: "25" });
      if (filter !== "ALL") params.set("dataset", filter);
      const response = await fetch(`/api/super-admin/kp-learning?${params}`, { cache: "no-store" });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body, response.status));
      if (!body || typeof body !== "object" || !("items" in body) || !("pagination" in body) || !("counts" in body)) {
        throw new Error(`Unexpected KP Learning response (HTTP ${response.status}).`);
      }
      const result = body as PageResponse;
      setDashboard(result);
      setPage(result.pagination.page);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Historical Kundali records could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [datasetFilter]);

  useEffect(() => {
    void loadRecords(1, datasetFilter);
  }, [datasetFilter, loadRecords]);

  async function submitJson(payload: Record<string, unknown>) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/super-admin/kp-learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body, response.status));
      const result = body && typeof body === "object" ? body as Record<string, unknown> : {};
      setNotice(typeof result.recordId === "string"
        ? `Record created in pending review. ID: ${result.recordId}`
        : "KP Learning request completed.");
      await loadRecords(1, datasetFilter);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "KP Learning request could not be completed.");
      return false;
    } finally {
      setWorking(false);
    }
  }

  async function submitManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const personReferenceId = form.get("personReferenceId");
    const successful = await submitJson({
      action: "create",
      record: {
        personReferenceId,
        dateOfBirth: form.get("dateOfBirth"),
        exactBirthTime: form.get("exactBirthTime"),
        birthCity: form.get("birthCity"),
        latitude: Number(form.get("latitude")),
        longitude: Number(form.get("longitude")),
        timeZone: form.get("timeZone"),
        birthTimeAccuracy: form.get("birthTimeAccuracy"),
        birthTimeSource: form.get("birthTimeSource"),
        gender: form.get("gender") || null,
        storageConsent: {
          affirmativeAction: form.get("consentStorage") === "on" ? "AFFIRMATIVE" : "NONE",
          disclosureVersion: "kp-storage-consent-v1",
          attestingPersonReferenceId: personReferenceId,
          evidenceSource: form.get("storageEvidenceSource"),
          evidenceReference: form.get("storageEvidenceReference"),
        },
        researchConsent: {
          affirmativeAction: form.get("consentResearch") === "on" ? "AFFIRMATIVE" : "NONE",
          disclosureVersion: "kp-research-consent-v2",
          attestingPersonReferenceId: personReferenceId,
          evidenceSource: form.get("researchEvidenceSource"),
          evidenceReference: form.get("researchEvidenceReference"),
        },
      },
    });
    if (successful) event.currentTarget.reset();
  }

  async function importCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("csvFile");
    if (!(file instanceof File) || !file.size) {
      setError("Choose a CSV file first.");
      return;
    }
    if (file.size > 900_000) {
      setError("CSV import must not exceed 900 KB.");
      return;
    }
    const successful = await submitJson({ action: "import", csv: await file.text() });
    if (successful) event.currentTarget.reset();
  }

  async function submitReview(
    formElement: HTMLFormElement,
    recordId: string,
    decision: "APPROVED" | "REJECTED",
  ) {
    const form = new FormData(formElement);
    const successful = await submitJson({
      action: "review",
      recordId,
      decision,
      consentEvidenceReviewed: form.get("consentEvidenceReviewed") === "on",
      targetDataset: form.get("targetDataset"),
      notes: form.get("notes"),
    });
    if (successful) await loadRecords(1, "PENDING_REVIEW");
  }

  function reviewRecord(event: FormEvent<HTMLFormElement>, recordId: string) {
    event.preventDefault();
    return submitReview(event.currentTarget, recordId, "APPROVED");
  }

  async function viewRecord(recordId: string) {
    setError("");
    try {
      const response = await fetch(`/api/super-admin/kp-learning?recordId=${encodeURIComponent(recordId)}`, { cache: "no-store" });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body, response.status));
      setSelectedRecord(body);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Record details could not be loaded.");
    }
  }

  async function withdrawRecord(recordId: string) {
    if (!window.confirm("Withdraw both consents and permanently purge birth details, chart output, and research identifiers for this record?")) return;
    const successful = await submitJson({ action: "withdraw", recordId });
    if (successful) {
      setSelectedRecord(null);
      await loadRecords(1, datasetFilter);
    }
  }

  return (
    <main className="super-admin-content kp-learning">
      <p className="super-admin-eyebrow">LIFE · KP LEARNING & RESEARCH</p>
      <h1>Historical Kundali Management</h1>
      <p className="super-admin-description">
        Manually entered, explicitly consented records only. Customer Kundalis are never imported automatically.
        KP charts are calculated on this server with LIFE&apos;s bundled Swiss Ephemeris engine.
      </p>
      <nav aria-label="KP Learning sections" className="kp-learning-nav">
        {navigation.map(([id, label]) => <a href={`#${id}`} key={id}>{label}</a>)}
      </nav>
      {error && <p className="kp-learning-message error" role="alert">{error}</p>}
      {notice && <p className="kp-learning-message success" role="status">{notice}</p>}

      <section className="kp-learning-section" id="records" aria-labelledby="records-heading">
        <h2 id="records-heading">Historical Kundali Records</h2>
        <p>Records stay pending until a different Super Admin verifies the birth evidence and approves a dataset.</p>
        <div className="kp-learning-counts" aria-label="Dataset counts">
          {datasetValues.map((value) => (
            <article className="super-admin-card" key={value}>
              <h3>{datasetLabels[value]}</h3>
              <p>{dashboard?.counts[value] ?? "—"}</p>
            </article>
          ))}
        </div>
        <div className="kp-learning-controls">
          <label>Dataset
            <select value={datasetFilter} onChange={(event) => {
              const next = event.target.value as Dataset | "ALL";
              setDatasetFilter(next);
              setPage(1);
            }}>
              <option value="ALL">All datasets</option>
              {datasetValues.map((value) => <option key={value} value={value}>{datasetLabels[value]}</option>)}
            </select>
          </label>
          <button disabled={loading} onClick={() => void loadRecords(page, datasetFilter)} type="button">Refresh records</button>
        </div>
        {loading && <p aria-live="polite">Loading historical Kundalis…</p>}
        {!loading && dashboard?.items.length === 0 && <p role="status">No historical Kundali records are in this dataset.</p>}
        {dashboard && dashboard.items.length > 0 && (
          <>
            <div className="super-admin-table-wrap">
              <table className="super-admin-user-table">
                <thead><tr><th>Record</th><th>Pseudonymous reference</th><th>Birth details</th><th>Accuracy</th><th>Dataset</th><th>Engine</th><th>Actions</th></tr></thead>
                <tbody>{dashboard.items.map((record) => (
                  <tr key={record.id}>
                    <td>{record.recordId ?? "Purged"}</td>
                    <td>{record.personReferenceId ?? "Purged"}</td>
                    <td>{record.dateOfBirth ?? "Purged"} {record.exactBirthTime ?? ""}<br />{record.birthCity ?? ""}</td>
                    <td>{record.birthTimeAccuracy ?? "Purged"}</td>
                    <td>{datasetLabels[record.dataset]}</td>
                    <td>{record.engineVersion ?? "Purged"}</td>
                    <td>
                      {record.recordId && <button onClick={() => void viewRecord(record.recordId!)} type="button">View chart</button>}
                      {record.recordId && record.dataset !== "WITHDRAWN" && <button onClick={() => void withdrawRecord(record.recordId!)} type="button">Withdraw / purge</button>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <nav aria-label="Historical Kundali pages" className="super-admin-pagination">
              <button disabled={loading || !dashboard.pagination.hasPreviousPage} onClick={() => void loadRecords(page - 1)} type="button">Previous</button>
              <span>Page {dashboard.pagination.page} of {dashboard.pagination.totalPages} · {dashboard.pagination.totalItems} records</span>
              <button disabled={loading || !dashboard.pagination.hasNextPage} onClick={() => void loadRecords(page + 1)} type="button">Next</button>
            </nav>
          </>
        )}
        {selectedRecord !== null && <section className="kp-learning-detail" aria-label="Historical Kundali chart">
          <div><h3>Calculated KP chart</h3><button onClick={() => setSelectedRecord(null)} type="button">Close</button></div>
          <pre>{JSON.stringify(selectedRecord, null, 2)}</pre>
        </section>}
      </section>

      <section className="kp-learning-section" id="add" aria-labelledby="add-heading">
        <h2 id="add-heading">Add New Kundali</h2>
        <p>Record ID is generated by the server. Do not enter a person&apos;s name, email, phone number, or customer account ID.</p>
        <form className="kp-learning-form" onSubmit={(event) => void submitManual(event)}>
          <label>Pseudonymous person reference<input name="personReferenceId" required minLength={3} maxLength={80} pattern="[A-Za-z][A-Za-z0-9._-]{2,79}" /></label>
          <label>Date of birth<input name="dateOfBirth" type="date" min="1800-01-01" max="2399-12-31" required /></label>
          <label>Exact recorded birth time<input name="exactBirthTime" type="time" step="1" required /></label>
          <label>Birth city<input name="birthCity" maxLength={160} required /></label>
          <label>Latitude<input name="latitude" type="number" min="-90" max="90" step="any" required /></label>
          <label>Longitude<input name="longitude" type="number" min="-180" max="180" step="any" required /></label>
          <label>IANA timezone<input name="timeZone" placeholder="e.g. Asia/Kolkata" maxLength={100} required /></label>
          <label>Birth-time accuracy<select name="birthTimeAccuracy" required defaultValue="">
            <option value="" disabled>Select accuracy</option>
            <option value="exact">Exact from source</option>
            <option value="within-5-minutes">Within 5 minutes</option>
            <option value="within-15-minutes">Within 15 minutes</option>
            <option value="within-1-hour">Within 1 hour</option>
            <option value="approximate">Approximate</option>
          </select></label>
          <label>Birth-time source<input name="birthTimeSource" minLength={4} maxLength={500} required /></label>
          <label>Optional gender<select name="gender" defaultValue="">
            <option value="">Not supplied</option><option value="female">Female</option><option value="male">Male</option>
            <option value="nonbinary">Non-binary</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option>
          </select></label>
          <label className="kp-learning-consent"><input name="consentStorage" type="checkbox" required />
            Confirm the person explicitly agreed to this storage disclosure: “I explicitly consent to LIFE storing my birth details and calculated KP chart for the historical research record identified to me. I understand this is optional and may be withdrawn.”</label>
          <label>Storage consent evidence source<select name="storageEvidenceSource" required defaultValue="SIGNED_DOCUMENT">
            <option value="SIGNED_DOCUMENT">Signed document</option><option value="RECORDED_VERBAL">Recorded verbal consent</option><option value="WITNESSED_WRITTEN">Witnessed written consent</option>
          </select></label>
          <label>Storage evidence reference (opaque ID only)<input name="storageEvidenceReference" required pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,254}" maxLength={255} /></label>
          <label className="kp-learning-consent"><input name="consentResearch" type="checkbox" required />
            Confirm the person separately agreed to this research disclosure: “I separately explicitly consent to my pseudonymized birth details, calculated KP chart, and verified historical events being used for LIFE KP research and validation. My identifiable customer records will not be added automatically or used to answer another customer&apos;s query. I understand this is optional and may be withdrawn.”</label>
          <label>Research consent evidence source<select name="researchEvidenceSource" required defaultValue="SIGNED_DOCUMENT">
            <option value="SIGNED_DOCUMENT">Signed document</option><option value="RECORDED_VERBAL">Recorded verbal consent</option><option value="WITNESSED_WRITTEN">Witnessed written consent</option>
          </select></label>
          <label>Research evidence reference (opaque ID only)<input name="researchEvidenceReference" required pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,254}" maxLength={255} /></label>
          <p className="kp-learning-consent-version">Consent evidence versions: kp-storage-consent-v1 and kp-research-consent-v2. Enter only non-identifying opaque evidence references; the server stores the exact immutable disclosure text and its SHA-256.</p>
          <button disabled={working} type="submit">{working ? "Calculating and saving…" : "Calculate KP chart and submit for review"}</button>
        </form>
      </section>

      <section className="kp-learning-section" id="import" aria-labelledby="import-heading">
        <h2 id="import-heading">Import Kundalis</h2>
        <p>CSV imports are limited to 25 records per request. Each row must cite separate affirmative consent, current disclosure versions, a pseudonymous attester, and non-identifying evidence references; boolean consent columns are rejected. Each chart is recalculated by the local engine.</p>
        <form className="kp-learning-form kp-learning-import" onSubmit={(event) => void importCsv(event)}>
          <label>CSV file<input accept=".csv,text/csv" name="csvFile" type="file" required /></label>
          <code>personReferenceId,dateOfBirth,exactBirthTime,birthCity,latitude,longitude,timeZone,birthTimeAccuracy,birthTimeSource,gender,storageConsentVersion,storageAffirmativeAction,storageAttestingPersonReferenceId,storageEvidenceSource,storageEvidenceReference,researchConsentVersion,researchAffirmativeAction,researchAttestingPersonReferenceId,researchEvidenceSource,researchEvidenceReference</code>
          <button disabled={working} type="submit">{working ? "Importing…" : "Import and calculate"}</button>
        </form>
      </section>

      <section className="kp-learning-section" id="events" aria-labelledby="events-heading">
        <h2 id="events-heading">Historical Events</h2>
        <p>Event submission, evidence review, two-person approval, and event audit use the existing KP historical event workflow; this module does not create a second review system.</p>
        <a className="kp-learning-link" href="/super-admin/kp-accuracy#kp-event-review-queue-heading">Open the existing Historical Event Review Queue</a>
      </section>

      <section className="kp-learning-section" id="datasets" aria-labelledby="datasets-heading">
        <h2 id="datasets-heading">Dataset Management</h2>
        <p>Records are assigned to one research dataset only after consent and second-person review. Validation records cannot be reassigned to development.</p>
        <div className="kp-learning-dataset-grid">{datasetValues.map((value) => (
          <button key={value} onClick={() => {
            setDatasetFilter(value);
            setPage(1);
            document.getElementById("records")?.scrollIntoView({ behavior: "smooth" });
          }} type="button">
            <span>{datasetLabels[value]}</span><b>{dashboard?.counts[value] ?? "—"}</b>
          </button>
        ))}</div>
      </section>

      <section className="kp-learning-section" id="verification" aria-labelledby="verification-heading">
        <h2 id="verification-heading">Verification Queue</h2>
        <p>Approvals require a different Super Admin from the submitter, verified separate consent evidence, explicit evidence review, and review notes. Approved records are immutable in their dataset classification.</p>
        {dashboard?.items.filter((record) => record.dataset === "PENDING_REVIEW").map((record) => (
          <form className="kp-learning-review" key={record.id} onSubmit={(event) => void reviewRecord(event, record.recordId ?? "")}>
            <h3>{record.recordId} · {record.personReferenceId}</h3>
            <p>{record.dateOfBirth} {record.exactBirthTime} · {record.birthCity} · {record.birthTimeAccuracy} · submitted by {record.submittedByUserId}</p>
            {record.recordId && <button onClick={() => void viewRecord(record.recordId!)} type="button">Inspect evidence and chart</button>}
            {record.submittedByUserId === userId
              ? <p role="alert">You submitted this record and cannot review it.</p>
              : <>
                <label>Approval dataset<select name="targetDataset" defaultValue="DEVELOPMENT">
                  <option value="DEVELOPMENT">Development</option><option value="VALIDATION">Validation</option>
                </select></label>
                <label className="kp-learning-consent"><input name="consentEvidenceReviewed" type="checkbox" required />
                  I inspected both immutable consent disclosures and the cited evidence references in the record details.</label>
                <label>Review notes<textarea name="notes" required minLength={1} maxLength={2000} /></label>
                <button disabled={working} type="submit">Approve and classify</button>
                <button disabled={working} onClick={(event) => {
                  const form = event.currentTarget.form;
                  if (form) void submitReview(form, record.recordId ?? "", "REJECTED");
                }} type="button">Reject</button>
              </>}
          </form>
        ))}
        {!loading && dashboard?.items.every((record) => record.dataset !== "PENDING_REVIEW") && <p role="status">No pending records on this page.</p>}
      </section>

      <section className="kp-learning-section" id="readiness" aria-labelledby="readiness-heading">
        <h2 id="readiness-heading">Training Readiness</h2>
        <p><strong>Training is not implemented.</strong> This page records consented research data and calculates charts; it does not train models or modify production astrology rules.</p>
        <ul>
          <li>Development records: {dashboard?.counts.DEVELOPMENT ?? "—"}</li>
          <li>Held-out validation records: {dashboard?.counts.VALIDATION ?? "—"}</li>
          <li>Pending second-person review: {dashboard?.counts.PENDING_REVIEW ?? "—"}</li>
          <li>Dataset leakage control: versioned keyed HMAC duplicate detection prevents duplicate birth data across datasets.</li>
        </ul>
      </section>
    </main>
  );
}
