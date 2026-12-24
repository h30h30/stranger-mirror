import { useState, type FormEvent } from "react";
import { AlertTriangle, Eye, EyeOff, Search } from "lucide-react";
import type { BscTxInspection } from "../lib/bscTx";
import { fetchJsonSafe } from "../lib/http";
import { shortAddr } from "../lib/scoring";

const SAMPLE_SHIELDED_TX = {
  blockNumber: "Sample preview",
  status: "success" as const,
  contractRole: "Anoma Protocol Adapter / Forwarder contract",
  visible: [
    "Transaction exists on BNB Smart Chain in a specific block",
    "Gas fee paid and target contract address",
    "Shield / unshield ERC-20 transfers at pool boundaries (if entering or exiting)",
  ],
  shielded: [
    "Internal sender address",
    "Internal recipient Pay Address",
    "Internal transfer amount (stored as encrypted resource commitment)",
    "Spending link (hidden behind ZK proof and fresh nullifier)",
  ],
};

export function CompareSection() {
  const [txInput, setTxInput] = useState("");
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [liveTx, setLiveTx] = useState<BscTxInspection | null>(null);
  const [mode, setMode] = useState<"sample" | "live">("sample");

  async function handleInspectTx(e: FormEvent) {
    e.preventDefault();
    const trimmed = txInput.trim();
    if (!/^0x[a-fA-F0-9]{64}$/.test(trimmed)) {
      setTxError("Enter a valid 66-character 0x BSC transaction hash.");
      return;
    }

    setTxLoading(true);
    setTxError(null);
    try {
      const data = await fetchJsonSafe<BscTxInspection>(
        `/api/tx?hash=${encodeURIComponent(trimmed)}`,
        "Could not inspect this transaction"
      );
      setLiveTx(data);
      setMode("live");
    } catch (err) {
      setTxError(err instanceof Error ? err.message : "Failed to inspect transaction.");
    } finally {
      setTxLoading(false);
    }
  }

  return (
    <section id="compare" className="step-section">
      <div className="step-header">
        <div>
          <p className="eyebrow">03 / Next Payment Comparison</p>
          <h2>Your past stays public. Your next payment doesn&apos;t have to.</h2>
          <p className="step-lead">
            Privacy tools cannot erase old BscScan history. They stop your next USDT or USDC
            transfer from adding new public links.
          </p>
        </div>
      </div>

      <div className="compare-grid">
        <article className="compare-card public-side">
          <div className="compare-head">
            <span className="badge-vermilion">
              <Eye size={13} />
              Public on BscScan
            </span>
            <h3>Standard Public BNB Transfer</h3>
            <p className="panel-sub">
              Every direct transfer leaves four permanent clues:
            </p>
          </div>

          <dl className="ledger-list">
            <div className="ledger-row">
              <dt>Sender</dt>
              <dd className="mono">Your 0x wallet</dd>
            </div>
            <div className="ledger-row">
              <dt>Recipient</dt>
              <dd className="mono">Recipient&apos;s 0x wallet</dd>
            </div>
            <div className="ledger-row">
              <dt>Amount & token</dt>
              <dd className="mono">Exact USDT or USDC amount</dd>
            </div>
            <div className="ledger-row">
              <dt>Timestamp</dt>
              <dd>Adds to your active-hours footprint</dd>
            </div>
            <div className="ledger-row">
              <dt>Public trace</dt>
              <dd className="text-vermilion">
                Permanently links both wallets on BscScan
              </dd>
            </div>
          </dl>
        </article>

        <article className="compare-card private-side">
          <div className="compare-head">
            <div className="compare-head-row">
              <span className="badge-sage">
                <EyeOff size={13} />
                With AnomaPay
              </span>
              <button
                type="button"
                className="text-link-btn"
                onClick={() => {
                  setTxError(null);
                  setMode("sample");
                }}
              >
                {mode === "live" ? "Back to sample preview" : "Showing sample preview"}
              </button>
            </div>
            <h3>Check a real BSC transaction</h3>
            <p className="panel-sub">
              Paste any BNB Smart Chain tx hash to see what stays public and what gets
              shielded. Nothing is stored.
            </p>
          </div>

          <form className="tx-search-row" onSubmit={handleInspectTx}>
            <div className="tx-input-wrap">
              <Search size={15} className="tx-search-icon" />
              <input
                type="text"
                className="mono"
                value={txInput}
                onChange={(e) => setTxInput(e.target.value)}
                placeholder="Paste a 0x BSC transaction hash..."
                aria-label="BSC transaction hash"
              />
            </div>
            <button type="submit" className="btn-dark" disabled={txLoading}>
              {txLoading ? "Checking..." : "Inspect Tx"}
            </button>
          </form>

          {txError && (
            <div className="inline-feedback error">
              <AlertTriangle size={15} />
              <span>{txError}</span>
            </div>
          )}

          {mode === "live" && liveTx ? (
            <div className="tx-result-box">
              <div className="tx-result-top">
                <span className={`tx-status-pill ${liveTx.status}`}>
                  {liveTx.status}
                </span>
                <span className="mono decoded-meta">
                  Block {liveTx.blockNumber ? liveTx.blockNumber.toLocaleString("en-US") : "pending"}
                </span>
                <span
                  className={
                    liveTx.classification === "public-transfer"
                      ? "badge-vermilion"
                      : "badge-sage"
                  }
                >
                  {liveTx.classification === "public-transfer"
                    ? "Direct public transfer"
                    : "Contract call"}
                </span>
              </div>

              <p className="tx-summary">{liveTx.summary}</p>

              <dl className="ledger-list compact">
                <div className="ledger-row">
                  <dt>From</dt>
                  <dd className="mono">{shortAddr(liveTx.from)}</dd>
                </div>
                <div className="ledger-row">
                  <dt>{liveTx.isContractCall ? "Contract called" : "To"}</dt>
                  <dd className="mono">
                    {liveTx.to ? shortAddr(liveTx.to) : "Contract creation"}
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt>Method / calldata</dt>
                  <dd className="mono">
                    {liveTx.methodSelector || "plain transfer"} ({liveTx.calldataBytes}B)
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt>Value / gas used</dt>
                  <dd className="mono">
                    {liveTx.bnbValue} / {liveTx.gasUsed || "pending"}
                  </dd>
                </div>
                <div className="ledger-row">
                  <dt>Emitted logs</dt>
                  <dd className="mono">
                    {liveTx.logCount} total ({liveTx.erc20Transfers.length} ERC-20 Transfer)
                  </dd>
                </div>
              </dl>

              {liveTx.erc20Transfers.length > 0 && (
                <div className="erc20-logs">
                  <p className="label-micro">Public ERC-20 Transfer logs decoded</p>
                  {liveTx.erc20Transfers.map((tr, i) => (
                    <div
                      key={`${tr.tokenAddress}-${i}`}
                      className="erc20-row mono"
                      title={`Token contract: ${tr.tokenAddress}`}
                    >
                      <strong>{tr.formattedAmount}</strong>
                      <span>
                        {shortAddr(tr.from)} to {shortAddr(tr.to)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="tx-result-box sample">
              <div className="tx-result-top">
                <span className="sample-label-pill">Sample preview</span>
                <span className="mono decoded-meta">{SAMPLE_SHIELDED_TX.contractRole}</span>
              </div>

              <div className="sample-split">
                <div>
                  <p className="label-micro">Visible onchain</p>
                  <ul className="honesty-mini-list">
                    {SAMPLE_SHIELDED_TX.visible.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="label-micro sage-text">Hidden in internal transfer</p>
                  <ul className="honesty-mini-list shielded">
                    {SAMPLE_SHIELDED_TX.shielded.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </article>
      </div>

      <article className="honesty-panel">
        <div className="honesty-head">
          <p className="eyebrow">Limits & visibility</p>
          <h3>What stays visible when you use a shielded pool</h3>
        </div>

        <div className="honesty-grid">
          <div className="honesty-col">
            <div className="honesty-stage-top">
              <span className="stage-num mono">01</span>
              <span className="badge-vermilion">Public on entry</span>
            </div>
            <h4>Deposit (Shield)</h4>
            <p>
              Visible on BscScan: your wallet sends tokens to the Anoma Protocol Adapter or
              forwarder contract, and the deposit amount is public. Total pool balance is also
              public.
            </p>
          </div>

          <div className="honesty-col highlighted">
            <div className="honesty-stage-top">
              <span className="stage-num mono">02</span>
              <span className="badge-sage">Private</span>
            </div>
            <h4>Private Transfer</h4>
            <p>
              Sender, recipient, and amount stay hidden behind zero-knowledge proofs and
              encrypted resources. Observers only see that a valid shielded update happened.
            </p>
          </div>

          <div className="honesty-col">
            <div className="honesty-stage-top">
              <span className="stage-num mono">03</span>
              <span className="badge-amber">Public on exit</span>
            </div>
            <h4>Withdraw (Unshield)</h4>
            <p>
              When funds return to a regular wallet, the destination address and amount appear
              on BscScan again. Avoid withdrawing the exact same amount right after depositing.
            </p>
          </div>
        </div>
      </article>
    </section>
  );
}
