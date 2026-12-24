import { useMemo, useState } from "react";
import { Clock, Landmark, Repeat, Users, X } from "lucide-react";
import { shortAddr, type WalletAnalysis } from "../lib/scoring";

interface MirrorReportProps {
  analysis: WalletAnalysis;
  onClear: () => void;
  onJumpToAction: () => void;
}

function getSignalIcon(id: WalletAnalysis["signals"][number]["id"]) {
  switch (id) {
    case "recurring":
      return <Repeat size={16} strokeWidth={2} />;
    case "counterparties":
      return <Users size={16} strokeWidth={2} />;
    case "funding":
      return <Landmark size={16} strokeWidth={2} />;
    case "hours":
      return <Clock size={16} strokeWidth={2} />;
  }
}

function getPeakWindowHours(buckets: number[]): Set<number> {
  let bestStart = 0;
  let bestCount = 0;
  for (let start = 0; start < 24; start++) {
    let sum = 0;
    for (let offset = 0; offset < 8; offset++) {
      sum += buckets[(start + offset) % 24] || 0;
    }
    if (sum > bestCount) {
      bestCount = sum;
      bestStart = start;
    }
  }
  const set = new Set<number>();
  if (bestCount > 0) {
    for (let offset = 0; offset < 8; offset++) {
      set.add((bestStart + offset) % 24);
    }
  }
  return set;
}

function getPeakRangeLabel(buckets: number[]): string {
  let bestStart = 0;
  let bestCount = 0;
  for (let start = 0; start < 24; start++) {
    let sum = 0;
    for (let offset = 0; offset < 8; offset++) {
      sum += buckets[(start + offset) % 24] || 0;
    }
    if (sum > bestCount) {
      bestCount = sum;
      bestStart = start;
    }
  }
  if (bestCount === 0) return "No activity recorded";
  const end = (bestStart + 8) % 24;
  return `${String(bestStart).padStart(2, "0")}:00 to ${String(end).padStart(2, "0")}:00 UTC`;
}

export function MirrorReport({
  analysis,
  onClear,
  onJumpToAction,
}: MirrorReportProps) {
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  const maxBucket = Math.max(1, ...analysis.hourlyBuckets);
  const peakHours = useMemo(
    () => getPeakWindowHours(analysis.hourlyBuckets),
    [analysis.hourlyBuckets]
  );
  const peakLabel = useMemo(
    () => getPeakRangeLabel(analysis.hourlyBuckets),
    [analysis.hourlyBuckets]
  );

  const riskClass = analysis.riskLevel.toLowerCase();
  const filledTicks = Math.round(analysis.exposureScore / 10);

  return (
    <section id="mirror-report" className="report-section" aria-label="Wallet exposure report">
      <div className="section-bar">
        <div>
          <p className="eyebrow">01 / The Mirror</p>
          <p className="section-meta-inline">
            Memory-only report. Nothing is logged, saved, or turned into a shareable URL.
          </p>
        </div>
        <button type="button" className="btn-quiet" onClick={onClear}>
          <X size={14} />
          Clear report
        </button>
      </div>

      <article className="verdict-sheet">
        <div className="verdict-score-col">
          <div className="score-headline">
            <span className="score-figure">{analysis.exposureScore}</span>
            <span className="score-max">/100</span>
          </div>

          <div
            className="tick-meter"
            role="meter"
            aria-label="Exposure score"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={analysis.exposureScore}
          >
            {Array.from({ length: 10 }, (_, idx) => (
              <span
                key={idx}
                className={`tick ${idx < filledTicks ? `filled ${riskClass}` : ""}`}
              />
            ))}
          </div>

          <div className="verdict-badges">
            <span className={`risk-pill ${riskClass}`}>
              {analysis.riskLevel} exposure
            </span>
            <span className="source-pill">
              {analysis.source === "demo"
                ? `Sample: ${analysis.label}`
                : "Live BSC Mainnet"}
            </span>
          </div>
        </div>

        <div className="verdict-copy-col">
          <div className="verdict-meta-row">
            <span className="mono">{shortAddr(analysis.address)}</span>
            <span className="meta-sep">/</span>
            <span>{analysis.txSampled} transfers sampled</span>
          </div>
          <h2 className="verdict-label">What BscScan shows a stranger</h2>
          <p className="verdict-sentence">{analysis.strangerVerdict}</p>
          <div className="verdict-footer-action">
            <button type="button" className="btn-dark" onClick={onJumpToAction}>
              Send the next payment privately
            </button>
          </div>
        </div>
      </article>

      <div className="signals-grid">
        {analysis.signals.map((sig, idx) => {
          const pct = Math.min(100, Math.round((sig.score / sig.maxScore) * 100));
          const statusLabel =
            sig.status === "exposed"
              ? "Exposed"
              : sig.status === "partial"
                ? "Partial"
                : "Low";

          return (
            <article key={sig.id} className={`signal-card status-${sig.status}`}>
              <div className="signal-top">
                <div className="signal-heading">
                  <span className="signal-index">0{idx + 1}</span>
                  <span className="signal-icon">{getSignalIcon(sig.id)}</span>
                  <h3>{sig.title}</h3>
                </div>
                <div className="signal-score-box">
                  <span className="mono signal-num">
                    {sig.score}/{sig.maxScore}
                  </span>
                  <span className={`status-word ${sig.status}`}>{statusLabel}</span>
                </div>
              </div>

              <div className="signal-bar-track" aria-hidden="true">
                <div
                  className={`signal-bar-fill ${sig.status}`}
                  style={{ width: `${Math.max(sig.score > 0 ? 6 : 0, pct)}%` }}
                />
              </div>

              <p className="signal-summary">{sig.summary}</p>

              {sig.evidence.length > 0 && (
                <ul className="evidence-list">
                  {sig.evidence.map((line, i) => (
                    <li key={i} className="mono">
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>

      <article className="footprint-card">
        <div className="footprint-head">
          <div>
            <h3>24-hour UTC activity footprint</h3>
            <p className="footprint-sub">
              Peak 8-hour cluster: <span className="mono">{peakLabel}</span>
            </p>
          </div>
          <div className="footprint-legend">
            <span className="legend-swatch peak" />
            <span>Peak 8h window</span>
            <span className="legend-swatch normal" />
            <span>Other hours</span>
          </div>
        </div>

        <div className="footprint-chart" role="img" aria-label={`24-hour UTC transaction distribution. Peak window: ${peakLabel}.`}>
          {analysis.hourlyBuckets.map((count, hour) => {
            const isPeak = peakHours.has(hour) && count > 0;
            const heightPct = count > 0 ? Math.max(12, (count / maxBucket) * 100) : 4;
            const hourStr = String(hour).padStart(2, "0");
            const isHovered = hoveredHour === hour;

            return (
              <div
                key={hour}
                className="footprint-col"
                onMouseEnter={() => setHoveredHour(hour)}
                onMouseLeave={() => setHoveredHour(null)}
                onFocus={() => setHoveredHour(hour)}
                onBlur={() => setHoveredHour(null)}
                tabIndex={0}
                aria-label={`${hourStr}:00 UTC, ${count} transaction${count === 1 ? "" : "s"}`}
              >
                {isHovered && (
                  <div className="hour-tooltip mono">
                    {hourStr}:00 UTC ({count})
                  </div>
                )}
                <div className="footprint-bar-slot">
                  <div
                    className={`footprint-bar ${count === 0 ? "empty" : isPeak ? "peak" : "normal"}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className={`footprint-tick mono ${hour % 3 === 0 ? "visible" : ""}`}>
                  {hour % 3 === 0 ? hourStr : ""}
                </span>
              </div>
            );
          })}
        </div>
      </article>
    </section>
  );
}
