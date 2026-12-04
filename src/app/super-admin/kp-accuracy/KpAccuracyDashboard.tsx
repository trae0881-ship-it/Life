"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";

type DashboardPageSection =
  | "pendingReferenceSubmissions"
  | "referenceReviewAudit"
  | "pendingEventSubmissions"
  | "eventReviewAudit"
  | "outstandingDiscrepancies";
type DashboardPagination = Record<DashboardPageSection, {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}>;
type DashboardPageState = Record<DashboardPageSection, number>;

const dashboardPageSections: readonly DashboardPageSection[] = [
  "pendingReferenceSubmissions",
  "referenceReviewAudit",
  "pendingEventSubmissions",
  "eventReviewAudit",
  "outstandingDiscrepancies",
];
const dashboardPageLabels: Record<DashboardPageSection, string> = {
  pendingReferenceSubmissions: "pending reference submissions",
  referenceReviewAudit: "reference review history",
  pendingEventSubmissions: "pending historical events",
  eventReviewAudit: "event review history",
  outstandingDiscrepancies: "calculation discrepancies",
};

type DashboardData = {
  statuses: Record<string, string>;
  pagination: DashboardPagination;
  evidenceStatuses: {
    comparison: "NO_COMPARISON_DATA" | "COMPARISON_COMPLETED_NO_DISCREPANCIES" | "COMPARISON_COMPLETED_WITH_DISCREPANCIES";
    benchmark: "BENCHMARK_PENDING" | "BENCHMARK_COMPLETED";
    predictiveValidation: "PREDICTIVE_VALIDATION_PENDING" | "PREDICTIVE_VALIDATION_COMPLETED";
  };
  pendingReferenceSubmissions: {
    id: string;
    profileId: string;
    payload: unknown;
    sourceMetadata: unknown;
    sourceEvidenceChecksum: string;
    payloadSha256: string;
    submittedByUserId: string;
    submittedAt: string;
    reviewRequestedAt: string;
  }[];
  referenceReviewAudit: {
    id: string;
    submissionId: string;
    actorUserId: string;
    action: "SUBMITTED" | "APPROVED" | "REJECTED";
    details: unknown;
    createdAt: string;
  }[];
  pendingEventSubmissions: {
    id: string;
    dataset: "development" | "validation";
    eventId: string;
    profileId: string;
    payload: unknown;
    payloadSha256: string;
    birthEvidenceMetadata: unknown;
    eventEvidenceMetadata: unknown;
    birthEvidenceChecksum: string;
    eventEvidenceChecksum: string;
    submittedByUserId: string;
    submittedAt: string;
    reviewRequestedAt: string;
  }[];
  eventReviewAudit: {
    id: string;
    submissionId: string;
    actorUserId: string;
    action: "SUBMITTED" | "APPROVED" | "REJECTED";
    details: unknown;
    createdAt: string;
  }[];
  referenceProfiles: { independentlyBenchmarked: string; importedProfiles: number; verifiedReferenceFixtures: number; minimumProfilesRequired: number };
  benchmarkReport: {
    importedProfiles: number;
    approvedProfiles: number;
    requiredProfiles: number;
    missingProfileSlots: number;
    planetaryReferencesAvailable: number;
    planetaryReferencesRequired: number;
    missingPlanetaryReferences: number;
    cuspReferencesAvailable: number;
    cuspReferencesRequired: number;
    missingCuspReferences: number;
    profilesMissingDashaReferences: number;
    calculationDiscrepancies: number;
    remainingRequirements: string[];
  };
  birthTimeReliability: {
    birth: { localDate: string; localTime: string; timeZone: string; source: string; uncertaintyMinutes: number | null };
    interpretation: string;
    ascendant: { movementAcrossSamplesDegrees: number };
    cusps: {
      house: number;
      minimumLongitude: number;
      maximumLongitude: number;
      observedSubLords: string[];
      observedSubSubLords: string[];
      samples: { localTime: string; longitude: number; starLord: string; subLord: string; subSubLord: string }[];
    }[];
    dasha: {
      moonNakshatraStable: boolean;
      moonNakshatras: string[];
      birthMahadashaStable: boolean;
      birthMahadashas: string[];
      minimumBirthBalanceYears: number;
      maximumBirthBalanceYears: number;
      balanceRangeDays: number;
    };
    potentiallyAffectedLifeTopics: {
      topic: string;
      relevantCusps: number[];
      changedCusps: number[];
      observedConclusions: string[];
      conclusionChangesAcrossSamples: boolean;
      reliabilityNote: string;
    }[];
    ruleEvaluationInstant: string;
    samples: {
      localTime: string;
      ascendantLongitude: number;
      moonLongitude: number;
      moonNakshatra: string;
      startingMahadasha: string;
      birthBalanceYears: number;
    }[];
  };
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
  comparisonDiscrepancyCount: number;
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
  profilePreviews?: {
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
  }[];
  expectedSettings?: { ayanamsa: string; houseSystem: string; nodeConfiguration: string } | null;
  comparison?: { comparisons: unknown[]; outstandingDiscrepancies: unknown[] } | null;
  summary?: { dataset: string; total: number; verified: number; userReported: number; unverified: number; profilesWithVerifiedCoverage: number };
  coverageRecords?: number;
  verifiedCoverageRecords?: number;
  events?: {
    eventId: string;
    profileId: string;
    category: string;
    verificationStatus: string;
    birthVerified: boolean;
    birthEvidenceChecksumPresent: boolean;
    eventEvidenceChecksumPresent: boolean;
  }[];
};

type SourceImport = { content: string; format: "json" | "csv"; collection: string };
type HistoricalEventForm = {
  eventId: string;
  profileId: string;
  birthDate: string;
  birthTime: string;
  timeZone: string;
  selectedOffset: string;
  latitude: string;
  longitude: string;
  birthTimeConfidence: string;
  birthSourceDescription: string;
  birthSourceLocation: string;
  category: string;
  eventStart: string;
  eventEnd: string;
  datePrecision: string;
  relevantHouses: string;
  mahadasha: string;
  bhukti: string;
  antara: string;
  eventSourceDescription: string;
  eventSourceLocation: string;
  birthEvidenceSha256: string;
  eventEvidenceSha256: string;
};

const evidenceStatusLabels: Record<string, string> = {
  NO_COMPARISON_DATA: "No comparison data",
  COMPARISON_COMPLETED_NO_DISCREPANCIES: "Comparison completed; no discrepancies found",
  COMPARISON_COMPLETED_WITH_DISCREPANCIES: "Comparison completed; discrepancies found",
  BENCHMARK_PENDING: "Independent benchmark pending",
  BENCHMARK_COMPLETED: "Independent benchmark completed",
  PREDICTIVE_VALIDATION_PENDING: "Predictive validation pending",
  PREDICTIVE_VALIDATION_COMPLETED: "Predictive validation completed",
};
const eventCategories = [
  ["education", "Education"],
  ["first-job", "First employment"],
  ["career-change", "Career change"],
  ["business-start", "Business start"],
  ["marriage", "Marriage"],
  ["property-purchase", "Property purchase"],
  ["foreign-travel", "Foreign travel"],
  ["major-relocation", "Major relocation"],
  ["financial-milestone", "Financial milestone"],
  ["other-important-event", "Other important event"],
] as const;
const eventHouses: Record<string, string> = {
  education: "4,5,9",
  "first-job": "2,6,10,11",
  "career-change": "2,6,10,11",
  "business-start": "2,7,10,11",
  marriage: "2,7,11",
  "property-purchase": "4,11,12",
  "foreign-travel": "3,9,12",
  "major-relocation": "",
  "financial-milestone": "2,11",
  "other-important-event": "",
};
const vimshottariLords = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
const emptyEventForm: HistoricalEventForm = {
  eventId: "",
  profileId: "",
  birthDate: "",
  birthTime: "",
  timeZone: "",
  selectedOffset: "",
  latitude: "",
  longitude: "",
  birthTimeConfidence: "unknown",
  birthSourceDescription: "",
  birthSourceLocation: "",
  category: "education",
  eventStart: "",
  eventEnd: "",
  datePrecision: "day",
  relevantHouses: eventHouses.education,
  mahadasha: "Ketu",
  bhukti: "Ketu",
  antara: "Ketu",
  eventSourceDescription: "",
  eventSourceLocation: "",
  birthEvidenceSha256: "",
  eventEvidenceSha256: "",
};

export default function KpAccuracyDashboard({ email, userId }: { email: string; userId: string }) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [pages, setPages] = useState<DashboardPageState>({
    pendingReferenceSubmissions: 1,
    referenceReviewAudit: 1,
    pendingEventSubmissions: 1,
    eventReviewAudit: 1,
    outstandingDiscrepancies: 1,
  });
  const [collection, setCollection] = useState("reference");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [sourceImport, setSourceImport] = useState<SourceImport | null>(null);
  const [reviewTargetId, setReviewTargetId] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [reviewNotes, setReviewNotes] = useState("");
  const [birthReviewNotes, setBirthReviewNotes] = useState("");
  const [eventReviewNotes, setEventReviewNotes] = useState("");
  const [approvalDownload, setApprovalDownload] = useState<{ filename: string; content: string } | null>(null);
  const [reviewNotice, setReviewNotice] = useState("");
  const [pendingReviewId, setPendingReviewId] = useState("");
  const [pendingEventReviewId, setPendingEventReviewId] = useState("");
  const [eventReviewNotice, setEventReviewNotice] = useState("");
  const [historicalEvent, setHistoricalEvent] = useState<HistoricalEventForm>(emptyEventForm);
  const [eventDataset, setEventDataset] = useState<"development-events" | "validation-events">("development-events");
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState("");

  async function loadDashboard(requestedPages = pages) {
    setLoading(true);
    setError("");
    try {
      const search = new URLSearchParams({ pageSize: "25" });
      for (const section of dashboardPageSections) {
        search.set(`${section}Page`, String(requestedPages[section]));
      }
      const response = await fetch(`/api/super-admin/kp-accuracy?${search.toString()}`, { cache: "no-store" });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const body = result && typeof result === "object" ? result as Record<string, unknown> : {};
        const details = body.details && typeof body.details === "object"
          ? body.details as Record<string, unknown>
          : {};
        const detailText = typeof details.message === "string" ? ` ${details.message}` : "";
        const code = typeof body.code === "string" ? ` [${body.code}]` : "";
        throw new Error(`${typeof body.error === "string" ? body.error : "KP validation dashboard data could not be loaded."}${code}${detailText} (HTTP ${response.status})`);
      }
      if (!result || typeof result !== "object" || !("statuses" in result) || !("pagination" in result)) {
        throw new Error("The KP validation API returned an invalid response.");
      }
      const loaded = result as DashboardData;
      setDashboard(loaded);
      setPages({
        pendingReferenceSubmissions: loaded.pagination.pendingReferenceSubmissions.page,
        referenceReviewAudit: loaded.pagination.referenceReviewAudit.page,
        pendingEventSubmissions: loaded.pagination.pendingEventSubmissions.page,
        eventReviewAudit: loaded.pagination.eventReviewAudit.page,
        outstandingDiscrepancies: loaded.pagination.outstandingDiscrepancies.page,
      });
      setPendingReviewId((current) => loaded.pendingReferenceSubmissions.some((item) => item.id === current)
        ? current : loaded.pendingReferenceSubmissions[0]?.id ?? "");
      setPendingEventReviewId((current) => loaded.pendingEventSubmissions.some((item) => item.id === current)
        ? current : loaded.pendingEventSubmissions[0]?.id ?? "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "KP validation dashboard data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadDashboard(); }, []);

  function renderPagination(section: DashboardPageSection) {
    const pagination = dashboard?.pagination[section];
    if (!pagination || pagination.totalPages <= 1) return null;
    return (
      <nav aria-label={`Pagination for ${dashboardPageLabels[section]}`} className="kp-audit-pagination">
        <button
          disabled={loading || !pagination.hasPreviousPage}
          onClick={() => void loadDashboard({ ...pages, [section]: pagination.page - 1 })}
          type="button"
        >
          Previous
        </button>
        <span>Page {pagination.page} of {pagination.totalPages} · {pagination.totalItems} items</span>
        <button
          disabled={loading || !pagination.hasNextPage}
          onClick={() => void loadDashboard({ ...pages, [section]: pagination.page + 1 })}
          type="button"
        >
          Next
        </button>
      </nav>
    );
  }

  async function previewContent(content: string, format: "json" | "csv", selectedCollection: string) {
    setImporting(true);
    setError("");
    setPreview(null);
    setSourceImport({ content, format, collection: selectedCollection });
    setApprovalDownload(null);
    setReviewConfirmed(false);
    setReviewNotes("");
    setBirthReviewNotes("");
    setEventReviewNotes("");
    setEventReviewNotice("");
    try {
      const response = await fetch("/api/super-admin/kp-accuracy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collection: selectedCollection, format, content }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Validation preview failed.";
        throw new Error(message);
      }
      setPreview(result as ImportPreview);
      const responsePreview = result as ImportPreview;
      const target = selectedCollection === "reference"
        ? responsePreview.profilePreviews?.find((profile) => profile.eligibleForReview)?.profileId
        : responsePreview.events?.find((item) => item.verificationStatus !== "verified")?.eventId;
      setReviewTargetId(target ?? "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Validation preview failed.");
    } finally {
      setImporting(false);
    }
  }

  async function previewFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 900_000) throw new Error("Choose a validation file no larger than 900 KB.");
      const format = file.name.toLowerCase().endsWith(".csv") ? "csv" : file.name.toLowerCase().endsWith(".json") ? "json" : null;
      if (!format) throw new Error("Choose a JSON or CSV file.");
      await previewContent(await file.text(), format, collection);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Validation preview failed.");
    }
  }

  async function submitEventForReview() {
    if (!sourceImport || sourceImport.collection === "reference" || !reviewTargetId) return;
    setReviewing(true);
    setError("");
    setEventReviewNotice("");
    try {
      const response = await fetch("/api/super-admin/kp-accuracy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit-event",
          collection: sourceImport.collection,
          format: sourceImport.format,
          content: sourceImport.content,
          eventId: reviewTargetId,
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object" || !("submission" in result)) {
        const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Historical event could not be submitted for review.";
        throw new Error(message);
      }
      const submission = result.submission as { submissionId: string; eventId: string };
      setEventReviewNotice(`Event ${submission.eventId} was submitted as ${submission.submissionId}. A different Super Admin must review it.`);
      setPreview(null);
      setSourceImport(null);
      await loadDashboard();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Historical event could not be submitted for review.");
    } finally {
      setReviewing(false);
    }
  }

  async function decideEventSubmission(decision: "APPROVED" | "REJECTED") {
    if (!dashboard || !pendingEventReviewId || !reviewConfirmed
      || !birthReviewNotes.trim() || !eventReviewNotes.trim()) return;
    setReviewing(true);
    setError("");
    setEventReviewNotice("");
    try {
      const response = await fetch("/api/super-admin/kp-accuracy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review-event",
          submissionId: pendingEventReviewId,
          decision,
          confirmSourceReviewed: reviewConfirmed,
          birthReviewNotes,
          eventReviewNotes,
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object") {
        const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Historical-event review could not be recorded.";
        throw new Error(message);
      }
      const status = "status" in result && typeof result.status === "string" ? result.status : decision;
      setEventReviewNotice(status === "APPROVED"
        ? "Event approval was recorded; approved evidence is available to its designated dataset only."
        : "Event rejection was recorded in the review audit trail.");
      setReviewConfirmed(false);
      setBirthReviewNotes("");
      setEventReviewNotes("");
      await loadDashboard();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Historical-event review could not be recorded.");
    } finally {
      setReviewing(false);
    }
  }

  async function submitReferenceForReview() {
    if (!sourceImport || sourceImport.collection !== "reference" || !reviewTargetId) return;
    setReviewing(true);
    setError("");
    setReviewNotice("");
    try {
      const response = await fetch("/api/super-admin/kp-accuracy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit-reference",
          collection: "reference",
          format: sourceImport.format,
          content: sourceImport.content,
          profileId: reviewTargetId,
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object" || !("submission" in result)) {
        const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Reference could not be submitted for independent review.";
        throw new Error(message);
      }
      const submission = result.submission as { submissionId: string; profileId: string };
      setReviewNotice(`Submission ${submission.submissionId} for ${submission.profileId} was recorded. A different Super Admin must review it.`);
      await loadDashboard();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Reference could not be submitted for independent review.");
    } finally {
      setReviewing(false);
    }
  }

  async function decideReferenceSubmission(decision: "APPROVED" | "REJECTED") {
    if (!dashboard || !pendingReviewId || !reviewConfirmed || !reviewNotes.trim()) return;
    setReviewing(true);
    setError("");
    setReviewNotice("");
    setApprovalDownload(null);
    try {
      const response = await fetch("/api/super-admin/kp-accuracy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review-reference",
          submissionId: pendingReviewId,
          decision,
          confirmSourceReviewed: reviewConfirmed,
          notes: reviewNotes,
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object") {
        const message = result && typeof result === "object" && "error" in result && typeof result.error === "string"
          ? result.error : "Reference review could not be recorded.";
        throw new Error(message);
      }
      if (decision === "APPROVED" && "verifiedFixture" in result) {
        setApprovalDownload({
          filename: `${pendingReviewId}-reviewed-reference.json`,
          content: JSON.stringify({ schemaVersion: 1, fixtures: [result.verifiedFixture] }, null, 2),
        });
      } else {
        setReviewNotice(`Reference submission ${pendingReviewId} was rejected and recorded in the audit trail.`);
      }
      setReviewConfirmed(false);
      setReviewNotes("");
      await loadDashboard();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Reference review could not be recorded.");
    } finally {
      setReviewing(false);
    }
  }

  async function previewHistoricalEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const houses = historicalEvent.relevantHouses.split(",").map((house) => house.trim()).filter(Boolean).map(Number).filter(Number.isInteger);
    const latitude = historicalEvent.latitude.trim() ? Number(historicalEvent.latitude) : Number.NaN;
    const longitude = historicalEvent.longitude.trim() ? Number(historicalEvent.longitude) : Number.NaN;
    const eventId = historicalEvent.eventId.trim()
      || `${historicalEvent.profileId.trim()}-${historicalEvent.category}-${historicalEvent.eventStart}`.replace(/[^a-zA-Z0-9-]/g, "-");
    const payload = {
      schemaVersion: 1,
      dataset: eventDataset === "development-events" ? "development" : "validation",
      coverage: [],
      events: [{
        eventId,
        profileId: historicalEvent.profileId.trim(),
        birth: {
          localDate: historicalEvent.birthDate,
          localTime: historicalEvent.birthTime,
          timeZone: historicalEvent.timeZone.trim(),
          ...(historicalEvent.selectedOffset.trim() ? { selectedOffset: historicalEvent.selectedOffset.trim() } : {}),
          latitude,
          longitude,
          verified: false,
          sourceEvidence: {
            description: historicalEvent.birthSourceDescription.trim(),
            location: historicalEvent.birthSourceLocation.trim(),
            ...(historicalEvent.birthEvidenceSha256.trim() ? { sha256: historicalEvent.birthEvidenceSha256.trim() } : {}),
          },
        },
        category: historicalEvent.category,
        actualDateRange: { start: historicalEvent.eventStart, end: historicalEvent.eventEnd || historicalEvent.eventStart },
        datePrecision: historicalEvent.datePrecision,
        birthTimeConfidence: historicalEvent.birthTimeConfidence,
        verificationStatus: "user-reported",
        sourceEvidence: {
          description: historicalEvent.eventSourceDescription.trim(),
          location: historicalEvent.eventSourceLocation.trim(),
          ...(historicalEvent.eventEvidenceSha256.trim() ? { sha256: historicalEvent.eventEvidenceSha256.trim() } : {}),
        },
        relevantHouses: houses,
        runningDasha: {
          mahadasha: historicalEvent.mahadasha,
          bhukti: historicalEvent.bhukti,
          antara: historicalEvent.antara,
        },
      }],
    };
    await previewContent(JSON.stringify(payload, null, 2), "json", eventDataset);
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
          <a href="/super-admin/kp-learning">KP Learning &amp; Research</a>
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
                    <tbody>
                      <tr><td>Internal calculation tests</td><td>Tracked by test suite; not runtime evidence</td></tr>
                      <tr><td>Planetary, cusp, Sub Lord, and Dasha comparison</td><td>{evidenceStatusLabels[dashboard.evidenceStatuses.comparison]}</td></tr>
                      <tr><td>Independent reference benchmark</td><td>{evidenceStatusLabels[dashboard.evidenceStatuses.benchmark]}</td></tr>
                      <tr><td>Predictive validation</td><td>{evidenceStatusLabels[dashboard.evidenceStatuses.predictiveValidation]}</td></tr>
                      <tr><td>Historical backtesting</td><td>{dashboard.statuses.historicalBacktesting.replaceAll("-", " ")}</td></tr>
                      <tr><td>Question engine independent validation</td><td>{dashboard.statuses.questionEngineIndependentValidation.replaceAll("-", " ")}</td></tr>
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-acquisition-heading">
                <h2 id="kp-acquisition-heading">Reference acquisition downloads</h2>
                <p>The three-profile template contains blank capture slots only. Rajpura files include LIFE-calculated baselines, not independent reference values; the reference fields remain empty and unverified.</p>
                <div className="kp-audit-downloads">
                  <a href="/api/super-admin/kp-accuracy?download=template-json">Three-profile JSON template</a>
                  <a href="/api/super-admin/kp-accuracy?download=template-csv">Three-profile CSV template</a>
                  <a href="/api/super-admin/kp-accuracy?download=rajpura-json">Rajpura nine-time JSON comparison package</a>
                  <a href="/api/super-admin/kp-accuracy?download=rajpura-csv">Rajpura nine-time CSV comparison package</a>
                  <a href="/api/super-admin/kp-accuracy?download=rajpura-reliability">Rajpura birth-time reliability data</a>
                </div>
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-benchmark-report-heading">
                <h2 id="kp-benchmark-report-heading">Benchmark report</h2>
                <p>{dashboard.benchmarkReport.importedProfiles} reference profiles imported; {dashboard.benchmarkReport.approvedProfiles} source-reviewed. Required profiles: {dashboard.benchmarkReport.requiredProfiles}; remaining profile slots: {dashboard.benchmarkReport.missingProfileSlots}.</p>
                <p>Planetary references: {dashboard.benchmarkReport.planetaryReferencesAvailable}/{dashboard.benchmarkReport.planetaryReferencesRequired}; missing {dashboard.benchmarkReport.missingPlanetaryReferences}. Cusp references: {dashboard.benchmarkReport.cuspReferencesAvailable}/{dashboard.benchmarkReport.cuspReferencesRequired}; missing {dashboard.benchmarkReport.missingCuspReferences}. Profiles missing Dasha references: {dashboard.benchmarkReport.profilesMissingDashaReferences}. Comparison discrepancies: {dashboard.evidenceStatuses.comparison === "NO_COMPARISON_DATA" ? "not evaluated (no comparison data)" : dashboard.comparisonDiscrepancyCount}.</p>
                <ul>{dashboard.benchmarkReport.remainingRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-birth-reliability-heading">
                <h2 id="kp-birth-reliability-heading">Birth Time Reliability · Rajpura</h2>
                <p>Declared time: {dashboard.birthTimeReliability.birth.localDate} {dashboard.birthTimeReliability.birth.localTime} ({dashboard.birthTimeReliability.birth.timeZone}). Source: {dashboard.birthTimeReliability.birth.source}. Estimated uncertainty: {dashboard.birthTimeReliability.birth.uncertaintyMinutes === null ? "not documented" : `${dashboard.birthTimeReliability.birth.uncertaintyMinutes} minutes`}.</p>
                <p>{dashboard.birthTimeReliability.interpretation} Across the requested samples, the Ascendant moves {dashboard.birthTimeReliability.ascendant.movementAcrossSamplesDegrees.toFixed(6)}°. Birth Mahadasha stable: {dashboard.birthTimeReliability.dasha.birthMahadashaStable ? dashboard.birthTimeReliability.dasha.birthMahadashas.join(", ") : `no (${dashboard.birthTimeReliability.dasha.birthMahadashas.join(", ")})`}; Moon Nakshatra stable: {dashboard.birthTimeReliability.dasha.moonNakshatraStable ? dashboard.birthTimeReliability.dasha.moonNakshatras.join(", ") : `no (${dashboard.birthTimeReliability.dasha.moonNakshatras.join(", ")})`}. Birth-balance spread: {dashboard.birthTimeReliability.dasha.balanceRangeDays.toFixed(1)} days.</p>
                <p>Affected life-topic calculations (LIFE rule outcomes at {dashboard.birthTimeReliability.ruleEvaluationInstant}; sensitivity only): {dashboard.birthTimeReliability.potentiallyAffectedLifeTopics.map((topic) => `${topic.topic} (cusps ${topic.changedCusps.join(", ")}; conclusion(s): ${topic.observedConclusions.join(", ") || "unavailable"}; ${topic.conclusionChangesAcrossSamples ? "conclusions vary" : "no conclusion change observed"})`).join("; ") || "none observed"}.</p>
                <div className="super-admin-table-wrap"><table className="super-admin-audit-table">
                  <thead><tr><th scope="col">Cusp</th><th scope="col">Longitude range</th><th scope="col">Observed Sub Lords</th><th scope="col">Observed Sub-Sub Lords</th></tr></thead>
                  <tbody>{dashboard.birthTimeReliability.cusps.map((cusp) => <tr key={cusp.house}>
                    <td>{cusp.house}</td><td>{cusp.minimumLongitude.toFixed(6)}°–{cusp.maximumLongitude.toFixed(6)}°</td>
                    <td>{cusp.observedSubLords.join(", ")}</td><td>{cusp.observedSubSubLords.join(", ")}</td>
                  </tr>)}</tbody>
                </table></div>
                <details>                <summary>All nine sensitivity samples and Dasha-at-birth results (not independent reference profiles)</summary>
                  <div className="super-admin-table-wrap"><table className="super-admin-audit-table">
                    <thead><tr><th scope="col">Local time</th><th scope="col">Ascendant</th><th scope="col">Moon Nakshatra</th><th scope="col">Birth Mahadasha</th><th scope="col">Balance (years)</th></tr></thead>
                    <tbody>{dashboard.birthTimeReliability.samples.map((sample) => <tr key={sample.localTime}>
                      <td>{sample.localTime}</td><td>{sample.ascendantLongitude.toFixed(6)}°</td><td>{sample.moonNakshatra}</td><td>{sample.startingMahadasha}</td><td>{sample.birthBalanceYears.toFixed(6)}</td>
                    </tr>)}</tbody>
                  </table></div>
                </details>
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-import-heading">
                <h2 id="kp-audit-import-heading">Validate a manual import</h2>
                <p>JSON or CSV uploads are preview-only and are not saved to production. Incomplete reference templates show missing fields. A complete unverified fixture can be compared for preview, but is not counted until a Super Admin reviews the cited source.</p>
                <div className="kp-audit-import-controls">
                  <label>Dataset
                    <select disabled={importing} onChange={(event) => { setCollection(event.target.value); setPreview(null); setSourceImport(null); setApprovalDownload(null); }} value={collection}>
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
                  <strong>Preview completed · not persisted</strong>
                  {preview.importedProfiles !== undefined && <p>{preview.importedProfiles} reference profile(s) parsed; none are independently verified until their evidence is reviewed.</p>}
                  {preview.summary && <p>{preview.summary.dataset}: {preview.summary.total} event(s), {preview.summary.verified} verified, {preview.summary.userReported} user-reported, {preview.summary.unverified} unverified; {preview.coverageRecords} coverage record(s).</p>}
                  {preview.expectedSettings && <p>Required settings: {preview.expectedSettings.ayanamsa} ayanamsa; {preview.expectedSettings.houseSystem}; {preview.expectedSettings.nodeConfiguration}.</p>}
                  {preview.profilePreviews?.map((profile, index) => <details key={`${profile.profileId ?? "unnamed"}-${index}`}>
                    <summary>{profile.profileId ?? `Profile ${index + 1}`}: {profile.complete ? "complete" : "incomplete"}{profile.eligibleForReview ? " · eligible for review" : ""}</summary>
                    <p>Reference source: {profile.referenceSoftware ?? "not provided"} {profile.referenceVersion ?? ""}. Status: {profile.verified ? "claimed verified (rejected for import)" : "unverified"}.</p>
                    <p>Reported settings: {profile.settings.ayanamsa ?? "ayanamsa missing"}; {profile.settings.houseSystem ?? "house system missing"}; {profile.settings.nodeConfiguration ?? "node configuration missing"}.</p>
                    {profile.sourceEvidence && <p>Source evidence: {profile.sourceEvidence.description} · {profile.sourceEvidence.location}{profile.sourceEvidence.sha256 ? ` · SHA-256 ${profile.sourceEvidence.sha256}` : ""}</p>}
                    {profile.missingFields.length > 0 && <p>Missing or invalid fields: {profile.missingFields.join(", ")}</p>}
                    {profile.warnings.map((warning) => <p key={warning}>{warning}</p>)}
                    {profile.validationErrors.map((validationError) => <p key={validationError}>{validationError}</p>)}
                  </details>)}
                  {preview.comparison && <details><summary>Comparison details (reference values are rounded to source precision)</summary><pre>{JSON.stringify(preview.comparison, null, 2)}</pre></details>}
                  {sourceImport && <a href={`data:application/json;charset=utf-8,${encodeURIComponent(sourceImport.content)}`} download={sourceImport.collection === "reference" ? "kp-reference-preview.json" : `${sourceImport.collection}.json`}>Download staged import</a>}
                  {sourceImport?.collection === "reference" && preview.profilePreviews?.some((profile) => profile.eligibleForReview) && (
                    <div className="kp-audit-review">
                      <h3>Submit for independent review</h3>
                      <p>Submission stores an immutable copy and source checksums in the protected audit queue. A different Super Admin must review it; this action does not approve the reference or add it to the benchmark.</p>
                      <label>Record to review
                        <select value={reviewTargetId} onChange={(event) => setReviewTargetId(event.target.value)}>
                          {preview.profilePreviews?.filter((profile) => profile.eligibleForReview).map((profile) => <option key={profile.profileId} value={profile.profileId ?? ""}>{profile.profileId}</option>)}
                        </select>
                      </label>
                      <button disabled={reviewing || !reviewTargetId} onClick={() => void submitReferenceForReview()} type="button">
                        {reviewing ? "Submitting…" : "Submit for independent review"}
                      </button>
                    </div>
                  )}
                  {sourceImport && sourceImport.collection !== "reference" && preview.events?.some((item) => item.verificationStatus !== "verified") && (
                    <div className="kp-audit-review">
                      <h3>Submit an event for independent review</h3>
                      <p>Submission records your authenticated identity and source checksums. A different Super Admin must review both sources. Pending events do not contribute to backtesting.</p>
                      <label>Record to review
                        <select value={reviewTargetId} onChange={(event) => setReviewTargetId(event.target.value)}>
                          {preview.events.filter((item) => item.verificationStatus !== "verified").map((item) => <option key={item.eventId} value={item.eventId}>
                            {item.eventId} · {item.profileId} · {item.category}
                            {item.birthEvidenceChecksumPresent && item.eventEvidenceChecksumPresent ? " · checksums present" : " · source checksum missing"}
                          </option>)}
                        </select>
                      </label>
                      {preview.events.find((item) => item.eventId === reviewTargetId
                        && (!item.birthEvidenceChecksumPresent || !item.eventEvidenceChecksumPresent))
                        && <p role="alert">Add valid SHA-256 checksums for both cited source files before submission.</p>}
                      <button disabled={reviewing || !reviewTargetId
                        || !preview.events.some((item) => item.eventId === reviewTargetId
                          && item.birthEvidenceChecksumPresent && item.eventEvidenceChecksumPresent)}
                      onClick={() => void submitEventForReview()} type="button">
                        {reviewing ? "Submitting…" : "Submit for independent review"}
                      </button>
                    </div>
                  )}
                  {eventReviewNotice && <p role="status">{eventReviewNotice}</p>}
                </div>}
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-reference-review-queue-heading">
                <h2 id="kp-reference-review-queue-heading">Independent reference review queue</h2>
                <p>Only submitted reference profiles appear here. Birth details and source evidence are available only in this Super Admin-protected view. Decisions are immutable and recorded in the review audit trail.</p>
                {renderPagination("pendingReferenceSubmissions")}
                {dashboard.pendingReferenceSubmissions.length === 0
                  ? <p className="super-admin-unavailable">No pending reference submissions.</p>
                  : <>
                    <label>Pending submission
                      <select value={pendingReviewId} onChange={(event) => setPendingReviewId(event.target.value)}>
                        {dashboard.pendingReferenceSubmissions.map((submission) => (
                          <option key={submission.id} value={submission.id}>{submission.profileId} · submitted by {submission.submittedByUserId}</option>
                        ))}
                      </select>
                    </label>
                    {dashboard.pendingReferenceSubmissions.filter((submission) => submission.id === pendingReviewId).map((submission) => (
                      <div className="kp-audit-review" key={submission.id}>
                        <p>Submitted: {submission.submittedAt}; review requested: {submission.reviewRequestedAt}.</p>
                        <p>Source evidence SHA-256: <code>{submission.sourceEvidenceChecksum}</code></p>
                        <p>Immutable submission SHA-256: <code>{submission.payloadSha256}</code></p>
                        <details><summary>Inspect preserved source metadata</summary><pre>{JSON.stringify(submission.sourceMetadata, null, 2)}</pre></details>
                        <details><summary>Inspect submitted profile and source metadata</summary><pre>{JSON.stringify(submission.payload, null, 2)}</pre></details>
                        {submission.submittedByUserId === userId
                          ? <p role="alert">You submitted this profile and cannot review it.</p>
                          : <>
                            <label>Review notes<textarea value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} rows={3} /></label>
                            <label className="kp-audit-confirm"><input checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} type="checkbox" />
                              I inspected the original source output, settings, and checksum.
                            </label>
                            <div className="kp-audit-review-actions">
                              <button disabled={reviewing || !reviewConfirmed || !reviewNotes.trim()} onClick={() => void decideReferenceSubmission("APPROVED")} type="button">
                                {reviewing ? "Recording review…" : "Approve reference"}
                              </button>
                              <button disabled={reviewing || !reviewConfirmed || !reviewNotes.trim()} onClick={() => void decideReferenceSubmission("REJECTED")} type="button">
                                {reviewing ? "Recording review…" : "Reject reference"}
                              </button>
                            </div>
                          </>}
                      </div>
                    ))}
                  </>}
                {reviewNotice && <p role="status">{reviewNotice}</p>}
                {approvalDownload && <p><a href={`data:application/json;charset=utf-8,${encodeURIComponent(approvalDownload.content)}`} download={approvalDownload.filename}>Download reviewed record</a>. Add it to the versioned KP dataset through code review.</p>}
                <details>
                  <summary>Recent reference review audit ({dashboard.referenceReviewAudit.length})</summary>
                  {renderPagination("referenceReviewAudit")}
                  {dashboard.referenceReviewAudit.length === 0
                    ? <p>No reference submission actions recorded.</p>
                    : <div className="super-admin-table-wrap"><table className="super-admin-audit-table">
                      <thead><tr><th scope="col">Time</th><th scope="col">Action</th><th scope="col">Submission</th><th scope="col">Actor</th><th scope="col">Audit details</th></tr></thead>
                      <tbody>{dashboard.referenceReviewAudit.map((entry) => (
                        <tr key={entry.id}>
                          <td>{entry.createdAt}</td><td>{entry.action}</td><td>{entry.submissionId}</td><td>{entry.actorUserId}</td>
                          <td><code>{JSON.stringify(entry.details)}</code></td>
                        </tr>
                      ))}</tbody>
                    </table></div>}
                </details>
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-event-review-queue-heading">
                <h2 id="kp-event-review-queue-heading">Historical-event independent review queue</h2>
                <p>Only persisted submissions appear here. Development and validation status is fixed at submission; pending and rejected events are excluded from backtesting.</p>
                {renderPagination("pendingEventSubmissions")}
                {dashboard.pendingEventSubmissions.length === 0
                  ? <p className="super-admin-unavailable">No pending historical-event submissions.</p>
                  : <>
                    <label>Pending event
                      <select value={pendingEventReviewId} onChange={(event) => setPendingEventReviewId(event.target.value)}>
                        {dashboard.pendingEventSubmissions.map((submission) => (
                          <option key={submission.id} value={submission.id}>
                            {submission.dataset} · {submission.eventId} · {submission.profileId} · submitted by {submission.submittedByUserId}
                          </option>
                        ))}
                      </select>
                    </label>
                    {dashboard.pendingEventSubmissions.filter((submission) => submission.id === pendingEventReviewId).map((submission) => (
                      <div className="kp-audit-review" key={submission.id}>
                        <p>Dataset: {submission.dataset}; submitted: {submission.submittedAt}; review requested: {submission.reviewRequestedAt}.</p>
                        <p>Birth-source SHA-256: <code>{submission.birthEvidenceChecksum}</code></p>
                        <p>Event-source SHA-256: <code>{submission.eventEvidenceChecksum}</code></p>
                        <p>Immutable submission SHA-256: <code>{submission.payloadSha256}</code></p>
                        <details><summary>Inspect preserved source metadata</summary>
                          <pre>{JSON.stringify({ birth: submission.birthEvidenceMetadata, event: submission.eventEvidenceMetadata }, null, 2)}</pre>
                        </details>
                        <details><summary>Inspect submitted event</summary><pre>{JSON.stringify(submission.payload, null, 2)}</pre></details>
                        {submission.submittedByUserId === userId
                          ? <p role="alert">You submitted this event and cannot review it.</p>
                          : <>
                            <label>Birth-data review notes<textarea value={birthReviewNotes} onChange={(event) => setBirthReviewNotes(event.target.value)} rows={3} /></label>
                            <label>Event-source review notes<textarea value={eventReviewNotes} onChange={(event) => setEventReviewNotes(event.target.value)} rows={3} /></label>
                            <label className="kp-audit-confirm"><input checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} type="checkbox" />
                              I inspected both original evidence sources and their checksums.
                            </label>
                            <div className="kp-audit-review-actions">
                              <button disabled={reviewing || !reviewConfirmed || !birthReviewNotes.trim() || !eventReviewNotes.trim()}
                                onClick={() => void decideEventSubmission("APPROVED")} type="button">
                                {reviewing ? "Recording review…" : "Approve event"}
                              </button>
                              <button disabled={reviewing || !reviewConfirmed || !birthReviewNotes.trim() || !eventReviewNotes.trim()}
                                onClick={() => void decideEventSubmission("REJECTED")} type="button">
                                {reviewing ? "Recording review…" : "Reject event"}
                              </button>
                            </div>
                          </>}
                      </div>
                    ))}
                  </>}
                {eventReviewNotice && <p role="status">{eventReviewNotice}</p>}
                <details>
                  <summary>Recent event review audit ({dashboard.eventReviewAudit.length})</summary>
                  {renderPagination("eventReviewAudit")}
                  {dashboard.eventReviewAudit.length === 0
                    ? <p>No historical-event submission actions recorded.</p>
                    : <div className="super-admin-table-wrap"><table className="super-admin-audit-table">
                      <thead><tr><th scope="col">Time</th><th scope="col">Action</th><th scope="col">Submission</th><th scope="col">Actor</th><th scope="col">Audit details</th></tr></thead>
                      <tbody>{dashboard.eventReviewAudit.map((entry) => (
                        <tr key={entry.id}>
                          <td>{entry.createdAt}</td><td>{entry.action}</td><td>{entry.submissionId}</td><td>{entry.actorUserId}</td>
                          <td><code>{JSON.stringify(entry.details)}</code></td>
                        </tr>
                      ))}</tbody>
                    </table></div>}
                </details>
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
                <p>Preview remains unpersisted. Explicit submission stores a pending event; only a separate authorized reviewer can approve it. Approved validation events enter backtesting only when covered by separately reviewed validation coverage. Never tune rules against validation events.</p>
                <form className="kp-audit-event-form" onSubmit={(event) => void previewHistoricalEvent(event)}>
                  <h3>Enter a historical event</h3>
                  <div className="kp-audit-form-grid">
                    <label>Dataset
                      <select value={eventDataset} onChange={(event) => setEventDataset(event.target.value as typeof eventDataset)}>
                        <option value="development-events">Development</option>
                        <option value="validation-events">Validation (frozen-rule evaluation only)</option>
                      </select>
                    </label>
                    <label>Profile ID<input required value={historicalEvent.profileId} onChange={(event) => setHistoricalEvent({ ...historicalEvent, profileId: event.target.value })} /></label>
                    <label>Event ID (optional)<input value={historicalEvent.eventId} onChange={(event) => setHistoricalEvent({ ...historicalEvent, eventId: event.target.value })} /></label>
                    <label>Event category
                      <select value={historicalEvent.category} onChange={(event) => setHistoricalEvent({ ...historicalEvent, category: event.target.value, relevantHouses: eventHouses[event.target.value] ?? "" })}>
                        {eventCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label>Birth date<input required type="date" value={historicalEvent.birthDate} onChange={(event) => setHistoricalEvent({ ...historicalEvent, birthDate: event.target.value })} /></label>
                    <label>Birth time (HH:mm:ss)<input required pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]" placeholder="05:45:00" value={historicalEvent.birthTime} onChange={(event) => setHistoricalEvent({ ...historicalEvent, birthTime: event.target.value })} /></label>
                    <label>Timezone (IANA)<input required placeholder="Asia/Kolkata" value={historicalEvent.timeZone} onChange={(event) => setHistoricalEvent({ ...historicalEvent, timeZone: event.target.value })} /></label>
                    <label>Selected UTC offset, if ambiguous<input placeholder="-04:00" value={historicalEvent.selectedOffset} onChange={(event) => setHistoricalEvent({ ...historicalEvent, selectedOffset: event.target.value })} /></label>
                    <label>Latitude<input required type="number" step="any" min="-90" max="90" value={historicalEvent.latitude} onChange={(event) => setHistoricalEvent({ ...historicalEvent, latitude: event.target.value })} /></label>
                    <label>Longitude<input required type="number" step="any" min="-180" max="180" value={historicalEvent.longitude} onChange={(event) => setHistoricalEvent({ ...historicalEvent, longitude: event.target.value })} /></label>
                    <label>Birth-time confidence
                      <select value={historicalEvent.birthTimeConfidence} onChange={(event) => setHistoricalEvent({ ...historicalEvent, birthTimeConfidence: event.target.value })}>
                        <option value="verified-exact">Verified exact (source still needs review)</option>
                        <option value="within-5-minutes">Within 5 minutes</option>
                        <option value="within-15-minutes">Within 15 minutes</option>
                        <option value="within-1-hour">Within 1 hour</option>
                        <option value="approximate">Approximate</option>
                        <option value="unknown">Unknown</option>
                      </select>
                    </label>
                    <label>Event date from<input required type="date" value={historicalEvent.eventStart} onChange={(event) => setHistoricalEvent({ ...historicalEvent, eventStart: event.target.value })} /></label>
                    <label>Event date to (optional)<input type="date" value={historicalEvent.eventEnd} onChange={(event) => setHistoricalEvent({ ...historicalEvent, eventEnd: event.target.value })} /></label>
                    <label>Date precision
                      <select value={historicalEvent.datePrecision} onChange={(event) => setHistoricalEvent({ ...historicalEvent, datePrecision: event.target.value })}>
                        <option value="day">Day</option><option value="month">Month</option><option value="year">Year</option>
                      </select>
                    </label>
                    <label>Relevant KP houses (comma-separated)<input required placeholder="4,5,9" value={historicalEvent.relevantHouses} onChange={(event) => setHistoricalEvent({ ...historicalEvent, relevantHouses: event.target.value })} /></label>
                    {(["mahadasha", "bhukti", "antara"] as const).map((level) => <label key={level}>Running {level}
                      <select value={historicalEvent[level]} onChange={(event) => setHistoricalEvent({ ...historicalEvent, [level]: event.target.value })}>
                        {vimshottariLords.map((lord) => <option key={lord} value={lord}>{lord}</option>)}
                      </select>
                    </label>)}
                    <label>Birth source evidence description<input required value={historicalEvent.birthSourceDescription} onChange={(event) => setHistoricalEvent({ ...historicalEvent, birthSourceDescription: event.target.value })} /></label>
                    <label>Birth source location or citation<input required value={historicalEvent.birthSourceLocation} onChange={(event) => setHistoricalEvent({ ...historicalEvent, birthSourceLocation: event.target.value })} /></label>
                    <label>Birth source file SHA-256<input pattern="[A-Fa-f0-9]{64}" value={historicalEvent.birthEvidenceSha256} onChange={(event) => setHistoricalEvent({ ...historicalEvent, birthEvidenceSha256: event.target.value })} /></label>
                    <label>Event source evidence description<input required value={historicalEvent.eventSourceDescription} onChange={(event) => setHistoricalEvent({ ...historicalEvent, eventSourceDescription: event.target.value })} /></label>
                    <label>Event source location or citation<input required value={historicalEvent.eventSourceLocation} onChange={(event) => setHistoricalEvent({ ...historicalEvent, eventSourceLocation: event.target.value })} /></label>
                    <label>Event source file SHA-256<input pattern="[A-Fa-f0-9]{64}" value={historicalEvent.eventEvidenceSha256} onChange={(event) => setHistoricalEvent({ ...historicalEvent, eventEvidenceSha256: event.target.value })} /></label>
                  </div>
                  <p>Status is fixed to user-reported. Event-category house defaults are prompts based on the documented backtest rules; review and correct the recorded houses to match the evidence.</p>
                  {eventDataset === "validation-events" && <p className="kp-audit-warning">Validation data must remain isolated from rule development. Use only after the method is frozen and a separate reviewer approves the sources.</p>}
                  <button disabled={importing} type="submit">{importing ? "Previewing event…" : "Preview user-reported event"}</button>
                </form>
                <p>Backtest sample: {dashboard.backtest.sampleSize} eligible events across {dashboard.backtest.profileCount} profiles; {dashboard.backtest.candidatePeriodsEvaluated} candidate periods; {dashboard.backtest.uncertainResults ?? 0} uncertain results. Performance percentages: {dashboard.backtest.performancePercentages ? "available under the documented evaluation threshold" : "withheld pending adequate verified data"}.</p>
                {dashboard.backtest.candidateCalculationFailures.length > 0 && <ul>{dashboard.backtest.candidateCalculationFailures.map((failure) => <li key={`${failure.profileId}-${failure.detail}`}>{failure.profileId}: {failure.detail}</li>)}</ul>}
                {dashboard.backtest.incompatibleEventIds.length > 0 && <p>Excluded events with houses that differ from fixed category rules: {dashboard.backtest.incompatibleEventIds.join(", ")}.</p>}
                {dashboard.backtest.blockers.length > 0 && <ul>{dashboard.backtest.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
              </section>
              <section className="kp-audit-panel" aria-labelledby="kp-audit-discrepancies-heading">
                <h2 id="kp-audit-discrepancies-heading">Outstanding discrepancies</h2>
                {renderPagination("outstandingDiscrepancies")}
                {dashboard.discrepancyCount
                  ? <ul>{dashboard.outstandingDiscrepancies.map((item, index) => <li key={`${item.profileId}-${item.category}-${index}`}><b>{item.profileId} · {item.category}:</b> {item.detail}</li>)}</ul>
                  : dashboard.evidenceStatuses.comparison === "NO_COMPARISON_DATA"
                    ? <p>No comparison data is available. Discrepancies have not been evaluated; zero is not agreement.</p>
                    : <p>Comparisons completed with no discrepancies within the imported reference precision.</p>}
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
