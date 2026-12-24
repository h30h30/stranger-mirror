import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Gift,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  generateLocalPayAddress,
  inspectPayAddress,
  type GeneratedPayIdentity,
  type PayAddressInspection,
  type PayAddressInvalid,
} from "../lib/anoma";
import {
  buildTelegramGiftMessage,
  renderGiftEnvelopeCanvas,
  type GiftEnvelopeData,
} from "../lib/giftCard";

interface ActionSectionProps {
  sdkState: "loading" | "ready" | "error";
  sdkError: string | null;
  onRetrySdk: () => void;
}

type ActionTab = "payment" | "gift";

export function ActionSection({
  sdkState,
  sdkError,
  onRetrySdk,
}: ActionSectionProps) {
  const [tab, setTab] = useState<ActionTab>("payment");

  // Direct payment tab state.
  const [recipientInput, setRecipientInput] = useState("");
  const [inspection, setInspection] = useState<
    PayAddressInspection | PayAddressInvalid | null
  >(null);
  const [checking, setChecking] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const [generated, setGenerated] = useState<GeneratedPayIdentity | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Gift envelope tab state.
  const [giftRecipient, setGiftRecipient] = useState("");
  const [giftAmount, setGiftAmount] = useState("50");
  const [giftToken, setGiftToken] = useState<"USDT" | "USDC">("USDT");
  const [giftNote, setGiftNote] = useState("Dinner is on me this week.");
  const [giftPayAddress, setGiftPayAddress] = useState("");
  const [giftAddrValid, setGiftAddrValid] = useState<boolean | null>(null);
  const [giftAddrError, setGiftAddrError] = useState<string | null>(null);
  const [giftGenerating, setGiftGenerating] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  function markCopied(id: string) {
    setCopiedKey(id);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === id ? null : prev));
    }, 1800);
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      markCopied(id);
    } catch {
      // Clipboard API may be blocked in non-HTTPS contexts.
    }
  }

  async function handleCheckRecipient(override?: string) {
    const target = override ?? recipientInput;
    if (!target.trim()) {
      setInspection({ valid: false, reason: "Paste an AnomaPay Pay Address first." });
      return;
    }
    setChecking(true);
    try {
      const result = await inspectPayAddress(target);
      setInspection(result);
    } catch (err) {
      setInspection({
        valid: false,
        reason: err instanceof Error ? err.message : "Could not initialize AnomaPay SDK.",
      });
    } finally {
      setChecking(false);
    }
  }

  async function handleGenerateLocal() {
    setGenerating(true);
    setGenError(null);
    try {
      const identity = await generateLocalPayAddress();
      setGenerated(identity);
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : "Failed to generate local Pay Address."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateForGift() {
    setGiftGenerating(true);
    setGiftAddrError(null);
    try {
      const identity = await generateLocalPayAddress();
      setGiftPayAddress(identity.payAddress);
      setGiftAddrValid(true);
    } catch (err) {
      setGiftAddrError(
        err instanceof Error ? err.message : "Failed to generate test address."
      );
    } finally {
      setGiftGenerating(false);
    }
  }

  // Live validation of the gift Pay Address via SDK v2.0.1.
  useEffect(() => {
    const trimmed = giftPayAddress.trim();
    if (!trimmed || sdkState !== "ready") return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await inspectPayAddress(trimmed);
        if (cancelled) return;
        if (res.valid) {
          setGiftAddrValid(true);
          setGiftAddrError(null);
        } else {
          setGiftAddrValid(false);
          setGiftAddrError(res.reason);
        }
      } catch {
        if (!cancelled) {
          setGiftAddrValid(false);
          setGiftAddrError("SDK could not validate this address.");
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [giftPayAddress, sdkState]);

  const effectiveGiftValid = giftPayAddress.trim() ? giftAddrValid : null;
  const effectiveGiftError = giftPayAddress.trim() ? giftAddrError : null;

  const giftData: GiftEnvelopeData = {
    recipientName: giftRecipient,
    amount: giftAmount,
    token: giftToken,
    note: giftNote,
    payAddress: giftPayAddress,
    isValidAddress: effectiveGiftValid === true,
  };

  const telegramMessage = buildTelegramGiftMessage(giftData);

  // Re-render the HTML Canvas card preview whenever fields change or tab becomes active.
  useEffect(() => {
    if (tab !== "gift" || !canvasRef.current) return;
    renderGiftEnvelopeCanvas(canvasRef.current, giftData);
    // Re-draw once web fonts finish loading so Archivo renders on the PNG.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (canvasRef.current) {
          renderGiftEnvelopeCanvas(canvasRef.current, giftData);
        }
      });
    }
  });

  function handleDownloadPng() {
    if (!canvasRef.current) return;
    renderGiftEnvelopeCanvas(canvasRef.current, giftData);
    const dataUrl = canvasRef.current.toDataURL("image/png");
    const slug = (giftRecipient.trim() || "friend")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const link = document.createElement("a");
    link.download = `anomapay-gift-${slug || "envelope"}.png`;
    link.href = dataUrl;
    link.click();
  }

  function handleUseGeneratedInGift() {
    if (!generated) return;
    setGiftPayAddress(generated.payAddress);
    setGiftAddrValid(true);
    setGiftAddrError(null);
    setTab("gift");
  }

  return (
    <section id="take-action" className="step-section">
      <div className="step-header">
        <div>
          <p className="eyebrow">02 / Take Action</p>
          <h2>Prepare a private payment or gift</h2>
          <p className="step-lead">
            Check a recipient&apos;s AnomaPay Pay Address or wrap a private gift card right in
            your browser.
          </p>
        </div>

        <div className="segmented-tabs" role="tablist" aria-label="Action mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "payment"}
            className={`seg-tab ${tab === "payment" ? "active" : ""}`}
            onClick={() => setTab("payment")}
          >
            <ShieldCheck size={15} />
            Private Payment
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "gift"}
            className={`seg-tab ${tab === "gift" ? "active" : ""}`}
            onClick={() => setTab("gift")}
          >
            <Gift size={15} />
            Private Gift Envelope
          </button>
        </div>
      </div>

      {sdkState === "error" && (
        <div className="alert-banner warn">
          <AlertTriangle size={16} />
          <span>
            AnomaPay SDK WASM failed to initialize{sdkError ? `: ${sdkError}` : "."} The rest
            of Stranger Mirror still works normally.
          </span>
          <button type="button" className="btn-quiet" onClick={onRetrySdk}>
            <RefreshCw size={13} />
            Retry
          </button>
        </div>
      )}

      {tab === "payment" ? (
        <div className="action-stack">
          <div className="two-col-grid">
            <article className="panel-card">
              <div className="panel-head">
                <div>
                  <h3>Check a Pay Address</h3>
                  <p className="panel-sub">
                    Verify that a recipient&apos;s AnomaPay address is valid before sending
                    funds.
                  </p>
                </div>
              </div>

              <label className="field-label" htmlFor="pay-addr-input">
                Recipient AnomaPay Pay Address
              </label>
              <textarea
                id="pay-addr-input"
                className="text-well mono"
                rows={4}
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="Paste an AnomaPay Pay Address..."
              />

              <div className="btn-row">
                <button
                  type="button"
                  className="btn-dark"
                  onClick={() => handleCheckRecipient()}
                  disabled={checking || sdkState === "loading"}
                >
                  {checking ? "Checking..." : "Verify address"}
                </button>
                {generated && (
                  <button
                    type="button"
                    className="btn-quiet"
                    onClick={() => {
                      setRecipientInput(generated.payAddress);
                      handleCheckRecipient(generated.payAddress);
                    }}
                  >
                    Use generated address
                  </button>
                )}
              </div>

              {inspection && !inspection.valid && (
                <div className="inline-feedback error">
                  <AlertTriangle size={15} />
                  <span>{inspection.reason}</span>
                </div>
              )}

              {inspection && inspection.valid && (
                <div className="decoded-box">
                  <div className="decoded-head">
                    <span className="badge-sage">
                      <Check size={13} />
                      Valid Pay Address
                    </span>
                    <span className="mono decoded-meta">
                      {inspection.charLength} chars / {inspection.totalBytes} bytes (
                      {inspection.encoding})
                    </span>
                  </div>

                  <div className="key-fields-list">
                    {inspection.fields.map((field) => {
                      const isExpanded = expandedKey === field.key;
                      return (
                        <div key={field.key} className="key-field-row">
                          <div className="key-field-top">
                            <span className="key-field-label">{field.label}</span>
                            <span className="mono key-field-size">
                              {field.byteLength}B
                            </span>
                          </div>
                          <button
                            type="button"
                            className="key-hex-btn mono"
                            onClick={() =>
                              setExpandedKey(isExpanded ? null : field.key)
                            }
                            title="Click to toggle full hex"
                          >
                            {isExpanded ? field.fullHex : field.hexPreview}
                          </button>
                          <p className="key-field-role">{field.role}</p>
                        </div>
                      );
                    })}
                    <div className="key-field-row compact">
                      <span className="key-field-label">CRC32 Checksum</span>
                      <span className="mono key-field-size">
                        {inspection.checksumBytes}B verified
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </article>

            <article className="panel-card">
              <div className="panel-head">
                <div>
                  <h3>Create a test Pay Address</h3>
                  <p className="panel-sub">
                    Generate a temporary Pay Address locally in your browser to test the format
                    or preview a gift envelope.
                  </p>
                </div>
              </div>

              <div className="ephemeral-warning">
                <AlertTriangle size={15} />
                <p>
                  Temporary test address only. Keys live in this tab and disappear on refresh.
                  Do not send real funds here. Create your permanent account inside AnomaPay.
                </p>
              </div>

              <button
                type="button"
                className="btn-lime"
                onClick={handleGenerateLocal}
                disabled={generating || sdkState === "loading"}
              >
                <KeyRound size={15} />
                {generating ? "Generating..." : "Generate test Pay Address"}
              </button>

              {genError && (
                <div className="inline-feedback error">
                  <AlertTriangle size={15} />
                  <span>{genError}</span>
                </div>
              )}

              {generated && (
                <div className="generated-box">
                  <div className="generated-head">
                    <span className="mono label-micro">Session Pay Address</span>
                    <span className="mono label-micro">
                      {generated.inspection.totalBytes}B raw
                    </span>
                  </div>
                  <p className="generated-addr mono">{generated.payAddress}</p>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-quiet"
                      onClick={() => copyText("gen-addr", generated.payAddress)}
                    >
                      {copiedKey === "gen-addr" ? (
                        <>
                          <Check size={13} />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          Copy address
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn-dark"
                      onClick={handleUseGeneratedInGift}
                    >
                      Use in Gift Envelope
                    </button>
                  </div>
                </div>
              )}

              <details className="spec-note">
                <summary className="spec-toggle">Technical details (SDK v2.0.1)</summary>
                <div className="spec-body">
                  <p className="label-micro">How v2.0.1 encodes a Pay Address</p>
                  <p className="spec-text">
                    Authority (33B) + Discovery (33B) + Encryption (33B) + Nullifier Commitment
                    (32B) + CRC32 checksum (4B) = 135 bytes, Base58-encoded.
                  </p>
                  <p className="spec-text">
                    Verification (<span className="mono">isValidPayAddress</span>,{" "}
                    <span className="mono">decodePayAddress</span>) and test address generation
                    (<span className="mono">createUserKeyring</span>,{" "}
                    <span className="mono">getPayAddressFromKeyring</span>) run locally via{" "}
                    <span className="mono">@anomaorg/anoma-app-sdk</span> v2.0.1.
                  </p>
                </div>
              </details>
            </article>
          </div>

          <div className="handoff-strip">
            <div>
              <p className="eyebrow light">Next step</p>
              <h3>Send USDT or USDC privately on BNB Smart Chain</h3>
              <p className="handoff-copy">
                Once the Pay Address checks out, open AnomaPay to shield your tokens and
                complete the transfer.
              </p>
            </div>
            <a
              href="https://anomapay.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-lime btn-link"
            >
              Open AnomaPay
              <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      ) : (
        <div className="gift-layout">
          <article className="panel-card">
            <div className="panel-head">
              <div>
                <h3>Gift Envelope details</h3>
                <p className="panel-sub">
                  Create a gift card and ready-to-send message without putting your wallet
                  address on the card.
                </p>
              </div>
            </div>

            <div className="form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="gift-recipient">
                  Recipient nickname
                </label>
                <input
                  id="gift-recipient"
                  type="text"
                  className="input-well"
                  value={giftRecipient}
                  onChange={(e) => setGiftRecipient(e.target.value)}
                  placeholder="e.g. Mina"
                  maxLength={32}
                />
              </div>

              <div className="field-group amount-group">
                <label className="field-label" htmlFor="gift-amount">
                  Amount (optional)
                </label>
                <div className="amount-row">
                  <input
                    id="gift-amount"
                    type="text"
                    inputMode="decimal"
                    className="input-well mono"
                    value={giftAmount}
                    onChange={(e) =>
                      setGiftAmount(e.target.value.replace(/[^0-9.]/g, "").slice(0, 12))
                    }
                    placeholder="50"
                  />
                  <select
                    aria-label="Token"
                    className="select-well"
                    value={giftToken}
                    onChange={(e) => setGiftToken(e.target.value as "USDT" | "USDC")}
                  >
                    <option value="USDT">USDT</option>
                    <option value="USDC">USDC</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="field-group">
              <div className="label-between">
                <label className="field-label" htmlFor="gift-note">
                  Short personal note
                </label>
                <span className="mono char-count">{giftNote.length}/140</span>
              </div>
              <textarea
                id="gift-note"
                className="text-well"
                rows={2}
                maxLength={140}
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="Write a short note..."
              />
            </div>

            <div className="field-group">
              <div className="label-between">
                <label className="field-label" htmlFor="gift-addr">
                  AnomaPay Pay Address
                </label>
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={handleGenerateForGift}
                  disabled={giftGenerating || sdkState === "loading"}
                >
                  {giftGenerating ? "Generating..." : "Generate test address"}
                </button>
              </div>
              <textarea
                id="gift-addr"
                className="text-well mono"
                rows={4}
                value={giftPayAddress}
                onChange={(e) => setGiftPayAddress(e.target.value)}
                placeholder="Paste recipient Pay Address or generate a test one..."
              />
              {effectiveGiftValid === true && (
                <p className="inline-hint ok">
                  <Check size={13} />
                  CRC32 checksum valid (AnomaPay SDK v2.0.1)
                </p>
              )}
              {effectiveGiftValid === false && effectiveGiftError && (
                <p className="inline-hint err">
                  <AlertTriangle size={13} />
                  {effectiveGiftError}
                </p>
              )}
            </div>

            <div className="telegram-box">
              <div className="label-between">
                <span className="label-micro">Telegram message</span>
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => copyText("tg-msg", telegramMessage)}
                >
                  {copiedKey === "tg-msg" ? (
                    <>
                      <Check size={13} />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      Copy Telegram Message
                    </>
                  )}
                </button>
              </div>
              <pre className="telegram-preview">{telegramMessage}</pre>
            </div>
          </article>

          <div className="gift-preview-col">
            <div className="canvas-frame">
              <canvas
                ref={canvasRef}
                className="gift-canvas"
                aria-label="Live preview of the downloadable Private Gift Envelope card"
              />
            </div>
            <div className="gift-preview-actions">
              <button
                type="button"
                className="btn-lime"
                onClick={handleDownloadPng}
              >
                <Download size={15} />
                Download PNG card
              </button>
              <a
                href="https://anomapay.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-quiet btn-link"
              >
                Open AnomaPay
                <ArrowUpRight size={14} />
              </a>
            </div>
            <p className="preview-caption">
              Created locally in your browser. Nothing is uploaded, and your wallet address
              stays off the card.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
