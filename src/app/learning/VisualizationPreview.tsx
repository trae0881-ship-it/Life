"use client";

import { useRef } from "react";
import type { VisualDisplaySettings } from "@/presentation/visual-learning";

type Props = {
  rendererKey: string;
  title: string;
  settings: VisualDisplaySettings;
  compact?: boolean;
};

const ink = "#30445a";
const gold = "#b4935c";

function Diagram({ rendererKey }: { rendererKey: string }) {
  if (rendererKey === "vedic-rashi-chart") return <svg viewBox="0 0 240 180" role="img" aria-label="Illustrative Vedic chart layout">
    <path d="M20 20h200v140H20zM20 20l200 140M220 20 20 160M120 20v140M20 90h200" fill="none" stroke={gold} strokeWidth="1.5" />
    <g fill={ink} fontSize="10" textAnchor="middle"><text x="70" y="48">1 · Lagna</text><text x="170" y="48">2</text><text x="70" y="137">3</text><text x="170" y="137">4</text><text x="120" y="91">Rashi</text></g>
  </svg>;
  if (rendererKey === "vedic-divisional-grid") return <svg viewBox="0 0 240 180" role="img" aria-label="Illustrative divisional chart grid">
    <g fill="none" stroke={gold}><rect x="22" y="20" width="196" height="140" /><path d="M87 20v140m66-140v140M22 66h196m-196 48h196" /></g>
    <g fill={ink} fontSize="10" textAnchor="middle">{["D1", "D2", "D3", "D9", "D10", "D12", "D16", "D20", "D60"].map((item, index) => <text key={item} x={54 + (index % 3) * 66} y={48 + Math.floor(index / 3) * 46}>{item}</text>)}</g>
  </svg>;
  if (rendererKey === "kp-lord-chain" || rendererKey === "kp-house-significators") return <svg viewBox="0 0 320 180" role="img" aria-label="Illustrative KP analysis graph">
    <g fill="none" stroke={gold} strokeWidth="2"><path d="M64 45h75m-75 0v90m75-90v90m0-45h80m-80 45h80" /></g>
    <g fill="#fff" stroke={gold} strokeWidth="2">{[[64,45],[139,45],[219,45],[64,135],[139,90],[139,135],[219,90],[219,135]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r="18" />)}</g>
    <g fill={ink} fontSize="9" textAnchor="middle"><text x="64" y="48">Planet</text><text x="139" y="48">Star</text><text x="219" y="48">Sub</text><text x="64" y="138">House</text><text x="139" y="93">Sign</text><text x="219" y="93">Lord</text><text x="139" y="138">Cusp</text><text x="219" y="138">Result</text></g>
  </svg>;
  if (rendererKey === "numerology-number-grid") return <svg viewBox="0 0 220 180" role="img" aria-label="Illustrative numerology grid">
    <g fill="#fff" stroke={gold} strokeWidth="1.5">{Array.from({ length: 9 }, (_, i) => <rect key={i} x={38 + (i % 3) * 48} y={24 + Math.floor(i / 3) * 44} width="42" height="38" rx="4" />)}</g>
    <g fill={ink} fontSize="16" textAnchor="middle">{Array.from({ length: 9 }, (_, i) => <text key={i} x={59 + (i % 3) * 48} y={49 + Math.floor(i / 3) * 44}>{i + 1}</text>)}</g>
  </svg>;
  if (rendererKey === "palmistry-line-map") return <svg viewBox="0 0 240 190" role="img" aria-label="Illustrative palm-line diagram">
    <path d="M79 164c-8-20-17-44-20-64-2-12 12-15 17-4l8 18-5-69c-1-12 15-13 17-1l6 51 3-66c1-12 17-11 17 1l1 64 8-53c2-12 17-9 16 3l-5 61 12-34c4-11 18-5 14 6l-17 63c-7 26-23 40-48 40-21 0-36-7-44-16z" fill="#faf7ef" stroke={gold} strokeWidth="2" />
    <path d="M72 105c30 7 52 3 82-13M82 130c24-14 48-17 74-11M107 67c1 31 0 56-3 80" fill="none" stroke={ink} strokeWidth="2" />
  </svg>;
  if (rendererKey === "tarot-three-card-spread") return <svg viewBox="0 0 300 180" role="img" aria-label="Illustrative three-card tarot spread">
    <g fill="#fbfaf7" stroke={gold} strokeWidth="1.5">{[32,118,204].map((x) => <rect key={x} x={x} y="25" width="64" height="112" rx="6" />)}</g>
    <g fill={ink} fontSize="10" textAnchor="middle"><text x="64" y="84">Past</text><text x="150" y="84">Present</text><text x="236" y="84">Next</text><text x="64" y="154">Reflection</text><text x="150" y="154">Awareness</text><text x="236" y="154">Possibility</text></g>
  </svg>;
  if (rendererKey === "learning-progress-graph") return <svg viewBox="0 0 320 180" role="img" aria-label="Illustrative learning progress chart">
    <path d="M42 25v120h250" fill="none" stroke={gold} strokeWidth="1.5" />
    <g fill="#d8c8a9">{[44,78,108,132,152].map((height,index)=><rect key={index} x={65+index*42} y={145-height} width="24" height={height} rx="3" />)}</g>
    <path d="M77 115l42-20 42 13 42-38 42-20" fill="none" stroke={ink} strokeWidth="2" />
  </svg>;
  return <svg viewBox="0 0 320 180" role="img" aria-label="Illustrative report visualization summary">
    <g fill="#fff" stroke={gold}><rect x="22" y="22" width="126" height="58" rx="4" /><rect x="166" y="22" width="132" height="58" rx="4" /><rect x="22" y="98" width="276" height="58" rx="4" /></g>
    <g fill={ink} fontSize="11"><text x="36" y="47">Chart summary</text><text x="180" y="47">Selected view</text><text x="36" y="125">Presentation-only annotations</text></g>
  </svg>;
}

export default function VisualizationPreview({ rendererKey, title, settings, compact = false }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const dark = settings.theme === "dark";

  function exportSvg() {
    const svg = frame.current?.querySelector("svg");
    if (!svg) return;
    const source = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${rendererKey}.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function printPreview() {
    const cleanup = () => {
      delete document.body.dataset.visualPrint;
      window.removeEventListener("afterprint", cleanup);
    };
    document.body.dataset.visualPrint = "active";
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  }

  return <figure className={`visual-learning-preview${dark ? " is-dark" : ""}${compact ? " is-compact" : ""}${settings.responsive ? "" : " is-fixed"}${settings.mobileLayout === "compact" ? " is-compact-mobile" : ""}${settings.animation === "subtle" ? " has-subtle-animation" : ""}`} ref={frame}>
    {settings.showLabels && <figcaption>{settings.labelText || title}</figcaption>}
    <div className="visual-learning-preview-canvas" title={settings.showTooltips ? title : undefined}><Diagram rendererKey={rendererKey} /></div>
    {settings.showLegend && <p className="visual-learning-preview-legend">{settings.legendText || "Illustrative layout · no calculation values"}</p>}
    {(settings.allowExport || settings.allowPrint) && <div className="visual-learning-preview-actions" data-no-print>
      {settings.allowExport && <button onClick={exportSvg} type="button">Export SVG</button>}
      {settings.allowPrint && <button onClick={printPreview} type="button">Print</button>}
    </div>}
  </figure>;
}
