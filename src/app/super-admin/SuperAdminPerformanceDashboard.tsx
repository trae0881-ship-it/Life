"use client";

import { useEffect, useState } from "react";
import { translate, type Language } from "@/presentation/language";

type RuntimeSample = {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  externalBytes: number;
  cpuUserMicroseconds: number;
  cpuSystemMicroseconds: number;
  uptimeSeconds: number;
  requestDurationMs: number;
};

type PerformanceReading = {
  sampledAt: string;
  server: RuntimeSample;
  roundTripMs: number;
};

type PageTiming = {
  domContentLoadedMs: number;
  loadEventMs: number;
} | null;

type PerformanceCopy = {
  description: string;
  refresh: string;
  loading: string;
  error: string;
  sampled: string;
  rss: string;
  heap: string;
  external: string;
  cpu: string;
  cpuUser: string;
  cpuSystem: string;
  uptime: string;
  apiResponse: string;
  serverRequest: string;
  pageLoad: string;
  domContentLoaded: string;
  loadEvent: string;
  unavailable: string;
  notCollected: string;
  noHistory: string;
  notCollectedMetrics: string[];
};

const performanceCopy: Record<Language, PerformanceCopy> = {
  en: {
    description: "Live Node.js worker readings. Only current values are shown; no history or database-query metrics are collected.",
    refresh: "Refresh",
    loading: "Loading live measurements…",
    error: "Live measurements could not be loaded.",
    sampled: "Sampled",
    rss: "Resident memory (RSS)",
    heap: "Node.js heap (used / allocated)",
    external: "External memory",
    cpu: "Process CPU time since start",
    cpuUser: "User",
    cpuSystem: "System",
    uptime: "Worker uptime",
    apiResponse: "API request round-trip",
    serverRequest: "Server request",
    pageLoad: "Page load timing",
    domContentLoaded: "DOMContentLoaded",
    loadEvent: "Load event",
    unavailable: "Not available",
    notCollected: "Not collected",
    noHistory: "Only a live snapshot is displayed. Historical samples are not stored.",
    notCollectedMetrics: [
      "Database query latency",
      "Slow endpoint sampling",
      "Cache hit/miss rates",
      "Application error rates",
      "Background task status",
      "Historical performance data",
    ],
  },
  hi: {
    description: "Node.js वर्कर की लाइव रीडिंग। केवल वर्तमान मान दिखते हैं; इतिहास या डेटाबेस-क्वेरी मेट्रिक्स एकत्र नहीं किए जाते।",
    refresh: "रीफ़्रेश करें",
    loading: "लाइव माप लोड हो रहे हैं…",
    error: "लाइव माप लोड नहीं हो सके।",
    sampled: "मापा गया",
    rss: "रेज़िडेंट मेमोरी (RSS)",
    heap: "Node.js हीप (उपयोग / आवंटित)",
    external: "बाहरी मेमोरी",
    cpu: "प्रोसेस शुरू होने से CPU समय",
    cpuUser: "यूज़र",
    cpuSystem: "सिस्टम",
    uptime: "वर्कर अपटाइम",
    apiResponse: "API अनुरोध राउंड-ट्रिप",
    serverRequest: "सर्वर अनुरोध",
    pageLoad: "पेज लोड समय",
    domContentLoaded: "DOMContentLoaded",
    loadEvent: "लोड इवेंट",
    unavailable: "उपलब्ध नहीं",
    notCollected: "एकत्र नहीं किया जाता",
    noHistory: "केवल लाइव स्नैपशॉट दिखता है। ऐतिहासिक नमूने संग्रहीत नहीं होते।",
    notCollectedMetrics: [
      "डेटाबेस क्वेरी लेटेंसी",
      "धीमे एंडपॉइंट मापन",
      "कैश हिट/मिस दर",
      "एप्लिकेशन त्रुटि दर",
      "बैकग्राउंड टास्क स्थिति",
      "ऐतिहासिक प्रदर्शन डेटा",
    ],
  },
  hinglish: {
    description: "Live Node.js worker readings. Sirf current values dikhte hain; history ya database-query metrics collect nahi hote.",
    refresh: "Refresh",
    loading: "Live measurements load ho rahe hain…",
    error: "Live measurements load nahi ho sake.",
    sampled: "Sampled",
    rss: "Resident memory (RSS)",
    heap: "Node.js heap (used / allocated)",
    external: "External memory",
    cpu: "Process start se CPU time",
    cpuUser: "User",
    cpuSystem: "System",
    uptime: "Worker uptime",
    apiResponse: "API request round-trip",
    serverRequest: "Server request",
    pageLoad: "Page load timing",
    domContentLoaded: "DOMContentLoaded",
    loadEvent: "Load event",
    unavailable: "Available nahi",
    notCollected: "Collect nahi hota",
    noHistory: "Sirf live snapshot dikhaya jata hai. Historical samples store nahi hote.",
    notCollectedMetrics: [
      "Database query latency",
      "Slow endpoint sampling",
      "Cache hit/miss rates",
      "Application error rates",
      "Background task status",
      "Historical performance data",
    ],
  },
};

function isPerformanceReading(value: unknown): value is Omit<PerformanceReading, "roundTripMs"> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const response = value as Record<string, unknown>;
  if (typeof response.sampledAt !== "string" || !Number.isFinite(Date.parse(response.sampledAt))
    || !response.server || typeof response.server !== "object" || Array.isArray(response.server)) return false;
  const server = response.server as Record<string, unknown>;
  return [
    "rssBytes",
    "heapUsedBytes",
    "heapTotalBytes",
    "externalBytes",
    "cpuUserMicroseconds",
    "cpuSystemMicroseconds",
    "uptimeSeconds",
    "requestDurationMs",
  ].every((key) => typeof server[key] === "number" && Number.isFinite(server[key]) && (server[key] as number) >= 0);
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[unitIndex]}`;
}

function formatMilliseconds(milliseconds: number) {
  return `${milliseconds.toLocaleString(undefined, { maximumFractionDigits: 1 })} ms`;
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export default function SuperAdminPerformanceDashboard({ language }: { language: Language }) {
  const [reading, setReading] = useState<PerformanceReading | null>(null);
  const [pageTiming, setPageTiming] = useState<PageTiming>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [denied, setDenied] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const copy = performanceCopy[language];
  const sectionLabel = translate(language, "superAdmin.performance");

  useEffect(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation && navigation.loadEventEnd > 0) {
      setPageTiming({
        domContentLoadedMs: navigation.domContentLoadedEventEnd,
        loadEventMs: navigation.loadEventEnd,
      });
    }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | null = null;
    let stopped = false;
    let pollingAllowed = true;

    const schedule = () => {
      if (!stopped && pollingAllowed && document.visibilityState === "visible") {
        timer = setTimeout(() => void refresh(), 15_000);
      }
    };

    const refresh = async () => {
      controller?.abort();
      const activeController = new AbortController();
      controller = activeController;
      const startedAt = performance.now();
      try {
        const response = await fetch("/api/super-admin/performance", {
          cache: "no-store",
          signal: activeController.signal,
        });
        if (response.status === 401 || response.status === 403) {
          pollingAllowed = false;
          setDenied(true);
          setError(false);
          return;
        }
        if (!response.ok) throw new Error("Performance request failed.");
        const body: unknown = await response.json();
        if (!isPerformanceReading(body)) throw new Error("Performance response was invalid.");
        setReading({
          sampledAt: body.sampledAt,
          server: body.server,
          roundTripMs: performance.now() - startedAt,
        });
        setDenied(false);
        setError(false);
      } catch {
        if (!activeController.signal.aborted) setError(true);
      } finally {
        if (controller === activeController) {
          controller = null;
          if (!stopped) {
            setLoading(false);
            schedule();
          }
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        void refresh();
      } else {
        if (timer) clearTimeout(timer);
        controller?.abort();
        controller = null;
      }
    };

    void refresh();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshVersion]);

  return (
    <section aria-label={sectionLabel} className="super-admin-performance">
      <div className="super-admin-performance-heading">
        <p className="super-admin-description">{copy.description}</p>
        <button
          className="super-admin-health-retry"
          onClick={() => {
            setLoading(true);
            setRefreshVersion((version) => version + 1);
          }}
          type="button"
        >
          {copy.refresh}
        </button>
      </div>
      {loading && !reading ? <p aria-live="polite" className="super-admin-state">{copy.loading}</p> : null}
      {error ? <p className="super-admin-error" role="alert">{copy.error}</p> : null}
      {denied ? <p className="super-admin-error" role="alert">{translate(language, "superAdmin.permissionDenied")}</p> : null}
      {reading ? (
        <>
          <p className="super-admin-performance-sampled" role="status">
            {copy.sampled}: {new Date(reading.sampledAt).toLocaleString(language === "hi" ? "hi-IN" : "en-US")}
          </p>
          <div className="super-admin-health-grid">
            <article className="super-admin-card">
              <h2>{copy.rss}</h2>
              <p>{formatBytes(reading.server.rssBytes)}</p>
            </article>
            <article className="super-admin-card">
              <h2>{copy.heap}</h2>
              <p>{formatBytes(reading.server.heapUsedBytes)} / {formatBytes(reading.server.heapTotalBytes)}</p>
            </article>
            <article className="super-admin-card">
              <h2>{copy.external}</h2>
              <p>{formatBytes(reading.server.externalBytes)}</p>
            </article>
            <article className="super-admin-card">
              <h2>{copy.cpu}</h2>
              <p>{copy.cpuUser}: {formatMilliseconds(reading.server.cpuUserMicroseconds / 1000)}</p>
              <p>{copy.cpuSystem}: {formatMilliseconds(reading.server.cpuSystemMicroseconds / 1000)}</p>
            </article>
            <article className="super-admin-card">
              <h2>{copy.uptime}</h2>
              <p>{formatUptime(reading.server.uptimeSeconds)}</p>
            </article>
            <article className="super-admin-card">
              <h2>{copy.apiResponse}</h2>
              <p>{formatMilliseconds(reading.roundTripMs)}</p>
              <p>{copy.serverRequest}: {formatMilliseconds(reading.server.requestDurationMs)}</p>
            </article>
            <article className="super-admin-card">
              <h2>{copy.pageLoad}</h2>
              <p>{pageTiming ? `${copy.domContentLoaded}: ${formatMilliseconds(pageTiming.domContentLoadedMs)}` : copy.unavailable}</p>
              <p>{pageTiming ? `${copy.loadEvent}: ${formatMilliseconds(pageTiming.loadEventMs)}` : copy.unavailable}</p>
            </article>
          </div>
        </>
      ) : null}
      <h2 className="super-admin-database-heading">{copy.notCollected}</h2>
      <p className="super-admin-performance-note">{copy.noHistory}</p>
      <dl className="super-admin-performance-uncollected">
        {copy.notCollectedMetrics.map((metric) => (
          <div key={metric}>
            <dt>{metric}</dt>
            <dd>{copy.notCollected}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
