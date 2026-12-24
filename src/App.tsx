import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  ClipboardPaste,
  LogOut,
  Moon,
  Search,
  Sun,
  Wallet,
} from "lucide-react";
import { BrandMark } from "./components/BrandMark";
import { MirrorReport } from "./components/MirrorReport";
import { ActionSection } from "./components/ActionSection";
import { CompareSection } from "./components/CompareSection";
import { ensureAnomaSdk } from "./lib/anoma";
import { fetchJsonSafe } from "./lib/http";
import {
  DEMO_PRESETS,
  analyzeTransfers,
  shortAddr,
  type DemoPreset,
  type WalletAnalysis,
} from "./lib/scoring";

const NO_WALLET_MESSAGE =
  "No browser wallet detected. Paste any 0x BNB address above, or try one of the sample wallets.";

function formatWalletError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const code =
    err && typeof err === "object" && "code" in err
      ? (err as { code?: unknown }).code
      : undefined;

  if (
    code === 4001 ||
    /user rejected|rejected the request|user denied|cancelled|canceled/i.test(raw)
  ) {
    return "Connection canceled in your wallet.";
  }
  if (code === -32002 || /already pending/i.test(raw)) {
    return "Check your wallet app to finish the pending connection request.";
  }
  if (/provider not found|no provider|@wagmi\/core/i.test(raw)) {
    return NO_WALLET_MESSAGE;
  }
  return "Could not connect to a wallet. Paste a 0x address above instead.";
}

export default function App() {
  const [inputAddress, setInputAddress] = useState("");
  const [analysis, setAnalysis] = useState<WalletAnalysis | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sdkState, setSdkState] = useState<"loading" | "ready" | "error">("loading");
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#101110" : "#f5eeee");
    }
  }, [theme]);

  const { address: connectedAddress, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();

  const bootSdk = useCallback(() => {
    setSdkState("loading");
    setSdkError(null);
    ensureAnomaSdk()
      .then(() => setSdkState("ready"))
      .catch((err) => {
        setSdkState("error");
        setSdkError(err instanceof Error ? err.message : "WASM initialization failed");
      });
  }, []);

  useEffect(() => {
    let active = true;
    ensureAnomaSdk()
      .then(() => {
        if (active) setSdkState("ready");
      })
      .catch((err) => {
        if (active) {
          setSdkState("error");
          setSdkError(err instanceof Error ? err.message : "WASM initialization failed");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function scrollToId(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function runLiveAnalysis(addr: string) {
    const trimmed = addr.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
      setError("Enter a valid 0x wallet address.");
      return;
    }

    setLoading(true);
    setError(null);
    setActivePresetId(null);

    try {
      const data = await fetchJsonSafe<WalletAnalysis>(
        `/api/analyze?address=${encodeURIComponent(trimmed)}`,
        "Could not analyze this wallet"
      );
      setAnalysis(data);
      window.setTimeout(() => scrollToId("mirror-report"), 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyze this wallet.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    runLiveAnalysis(inputAddress);
  }

  function handleDemoSelect(preset: DemoPreset) {
    setError(null);
    setActivePresetId(preset.id);
    setInputAddress(preset.address);
    const result = analyzeTransfers(
      preset.address,
      preset.transfers,
      "demo",
      preset.label
    );
    setAnalysis(result);
    window.setTimeout(() => scrollToId("mirror-report"), 60);
  }

  function handleWalletClick() {
    setError(null);

    if (isConnected && connectedAddress) {
      setInputAddress(connectedAddress);
      runLiveAnalysis(connectedAddress);
      return;
    }

    const hasWindowEthereum =
      typeof window !== "undefined" &&
      Boolean((window as Window & { ethereum?: unknown }).ethereum);

    // EIP-6963 wallets register with type "injected" and a custom RDNS id (not "injected").
    const eip6963Connector = connectors.find(
      (c) => c.type === "injected" && c.id !== "injected"
    );
    const defaultInjected = connectors.find((c) => c.id === "injected");
    const wcConnector = connectors.find((c) => c.id === "walletConnect");

    const injectedTarget = eip6963Connector ?? (hasWindowEthereum ? defaultInjected : undefined);
    const target = injectedTarget ?? wcConnector;

    if (!target) {
      setError(NO_WALLET_MESSAGE);
      return;
    }

    connect(
      { connector: target },
      {
        onSuccess(data) {
          const addr = data.accounts[0];
          if (addr) {
            setInputAddress(addr);
            runLiveAnalysis(addr);
          }
        },
        onError(err) {
          setError(formatWalletError(err));
        },
      }
    );
  }

  async function handlePasteClick() {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
      setError("Clipboard access is unavailable. Long-press the input box to paste.");
      return;
    }
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setError("Your clipboard is empty. Copy a 0x address first.");
        return;
      }
      setInputAddress(text);
    } catch {
      setError("Clipboard access was blocked. Long-press the input box to paste.");
    }
  }

  function handleClearReport() {
    setAnalysis(null);
    setActivePresetId(null);
    setError(null);
  }

  return (
    <div className="site-shell">
      <header className="site-header">
        <div className="shell-inner header-inner">
          <a href="#top" className="brand-link">
            <BrandMark size={26} />
            <span className="brand-name">Stranger Mirror</span>
          </a>

          <nav className="header-nav" aria-label="Page sections">
            <a href="#top">01 Mirror</a>
            <a href="#take-action">02 Action</a>
            <a href="#compare">03 Compare</a>
          </nav>

          <div className="header-right">
            <span className={`sdk-pill ${sdkState}`}>
              <span className="sdk-dot" aria-hidden="true" />
              {sdkState === "ready"
                ? "SDK v2 ready"
                : sdkState === "loading"
                  ? "Loading WASM"
                  : "SDK offline"}
            </span>
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
              aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
              title={theme === "light" ? "Dark theme" : "Light theme"}
            >
              {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            {isConnected && connectedAddress && (
              <button
                type="button"
                className="btn-quiet wallet-chip mono"
                onClick={() => disconnect()}
                title="Disconnect wallet"
              >
                {shortAddr(connectedAddress)}
                <LogOut size={13} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="shell-inner main-content">
        <section className="hero-grid" aria-label="Wallet inspection">
          <div className="hero-copy">
            <p className="eyebrow">BNB Smart Chain · Privacy Check</p>
            <h1>
              See what a stranger learns from your wallet, then send your next payment
              privately.
            </h1>
            <p className="hero-sub">
              Scan any public address to see what a chain explorer reveals about your habits.
              Then prepare a private USDT or USDC payment with AnomaPay.
            </p>
          </div>

          <div className="inspect-plate">
            <div className="inspect-plate-head">
              <span className="inspect-title">Inspect wallet</span>
              <span className="mono inspect-net">BSC Mainnet</span>
            </div>

            <form className="inspect-form" onSubmit={handleSubmit}>
              <div className="inspect-well">
                <label className="sr-only" htmlFor="bsc-address-input">
                  Wallet address
                </label>
                <Search size={17} className="inspect-icon" />
                <input
                  id="bsc-address-input"
                  type="text"
                  className="mono has-paste"
                  value={inputAddress}
                  onChange={(e) => setInputAddress(e.target.value)}
                  placeholder="Paste a 0x wallet address"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="paste-btn"
                  onClick={handlePasteClick}
                  aria-label="Paste address from clipboard"
                  title="Paste address"
                >
                  <ClipboardPaste size={15} />
                  <span>Paste</span>
                </button>
              </div>

              <div className="inspect-actions">
                <button type="submit" className="btn-lime inspect-submit" disabled={loading}>
                  <span>{loading ? "Scanning..." : "Inspect"}</span>
                  <span className="btn-circle-arrow" aria-hidden="true">
                    <ArrowRight size={14} />
                  </span>
                </button>

                <button
                  type="button"
                  className="btn-dark wallet-btn"
                  onClick={handleWalletClick}
                  disabled={loading}
                >
                  <Wallet size={15} />
                  {isConnected ? "Scan My Wallet" : "Connect Wallet"}
                </button>
              </div>
            </form>

            <div className="preset-block">
              <span className="preset-label">Try a sample wallet:</span>
              <div className="preset-chips">
                {DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`preset-chip ${activePresetId === preset.id ? "active" : ""}`}
                    onClick={() => handleDemoSelect(preset)}
                    title={preset.tagline}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="inline-feedback error" role="alert">
                <AlertTriangle size={15} />
                <span>{error}</span>
              </div>
            )}
          </div>
        </section>

        {analysis && (
          <MirrorReport
            analysis={analysis}
            onClear={handleClearReport}
            onJumpToAction={() => scrollToId("take-action")}
          />
        )}

        <ActionSection
          sdkState={sdkState}
          sdkError={sdkError}
          onRetrySdk={bootSdk}
        />

        <CompareSection />
      </main>

      <footer className="site-footer">
        <div className="shell-inner footer-inner">
          <div className="footer-links">
            <a href="#top">Mirror</a>
            <a href="#take-action">Action</a>
            <a href="#compare">Compare</a>
            <a href="https://anomapay.app/" target="_blank" rel="noopener noreferrer">
              AnomaPay
              <ArrowUpRight size={13} />
            </a>
            <a
              href="https://github.com/h30h30/stranger-mirror"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
              <ArrowUpRight size={13} />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
