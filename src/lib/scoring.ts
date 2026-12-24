export interface NormalizedTransfer {
  hash: string;
  from: string;
  to: string;
  value: number;
  asset: string;
  category: string;
  timestampMs: number;
}

export interface SignalResult {
  id: "recurring" | "counterparties" | "funding" | "hours";
  title: string;
  score: number;
  maxScore: number;
  status: "exposed" | "partial" | "low";
  summary: string;
  evidence: string[];
}

export interface WalletAnalysis {
  address: string;
  source: "live" | "demo";
  label?: string;
  txSampled: number;
  exposureScore: number;
  riskLevel: "Low" | "Moderate" | "High" | "Critical";
  strangerVerdict: string;
  signals: SignalResult[];
  hourlyBuckets: number[];
}

export interface DemoPreset {
  id: string;
  label: string;
  tagline: string;
  address: string;
  transfers: NormalizedTransfer[];
}

const KNOWN_EXCHANGES: Record<string, string> = {
  "0x8894e0a0c962cb723c1976a4421c95949be2d4e3": "Binance Hot Wallet",
  "0xe2fc31f816a9b94326492132018c3aecc4a93ae1": "Binance Hot Wallet",
  "0xf977814e90da44bfa03b6295a0616a897441acec": "Binance Exchange Wallet",
  "0x28c6c06298d514db089934071355e5743bf21d60": "Binance Exchange Wallet",
  "0x0d0707963952f2fba59dd06f2b425ace40b492fe": "Gate.io Hot Wallet",
  "0x6cc5f688a315f3dc28a7781717a9a798a59fda7b": "OKX Hot Wallet",
  "0xf89d7b9c864f589bbf53a82105107622b35eaa40": "Bybit Hot Wallet",
};

const KNOWN_CONTRACTS: Record<string, string> = {
  "0x10ed43c718714eb63d5aa57b78b54704e256024e": "PancakeSwap Router",
};

function labelAddress(addr: string): string {
  return KNOWN_EXCHANGES[addr] || KNOWN_CONTRACTS[addr] || shortAddr(addr);
}

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatUtcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatHour(h: number): string {
  return `${String((h + 24) % 24).padStart(2, "0")}:00`;
}

export function analyzeTransfers(
  rawAddress: string,
  transfers: NormalizedTransfer[],
  source: "live" | "demo",
  label?: string
): WalletAnalysis {
  const address = rawAddress.toLowerCase();
  const valid = transfers
    .filter((t) => t.timestampMs > 0)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  const incoming = valid.filter((t) => t.to === address && t.from !== address && t.from !== ZERO_ADDR);
  const outgoing = valid.filter((t) => t.from === address && t.to !== address && t.to !== ZERO_ADDR);

  // 1. Recurring inflows (payroll-like) - up to 30 pts
  const inflowGroups = new Map<string, NormalizedTransfer[]>();
  for (const tx of incoming) {
    if (tx.value <= 0) continue;
    const key = `${tx.from}|${tx.asset}`;
    const list = inflowGroups.get(key) || [];
    list.push(tx);
    inflowGroups.set(key, list);
  }

  let bestRecurring: {
    sender: string;
    asset: string;
    count: number;
    avgDays: number;
    avgAmount: number;
  } | null = null;

  for (const [key, list] of inflowGroups.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.timestampMs - b.timestampMs);
    const dayGaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const gap = (sorted[i].timestampMs - sorted[i - 1].timestampMs) / (1000 * 60 * 60 * 24);
      if (gap >= 4 && gap <= 38) dayGaps.push(gap);
    }
    if (dayGaps.length === 0) continue;

    const amounts = sorted.map((t) => t.value);
    const maxAmt = Math.max(...amounts);
    const minAmt = Math.min(...amounts);
    const similarAmount = maxAmt > 0 && minAmt / maxAmt >= 0.55;

    if (similarAmount || dayGaps.length >= 2) {
      const [sender, asset] = key.split("|");
      const avgDays = Math.round(dayGaps.reduce((a, b) => a + b, 0) / dayGaps.length);
      const avgAmount = amounts.reduce((a, b) => a + b, 0) / amounts.length;
      if (!bestRecurring || sorted.length > bestRecurring.count) {
        bestRecurring = { sender, asset, count: sorted.length, avgDays, avgAmount };
      }
    }
  }

  let recurringScore = 0;
  let recurringSummary = "No recurring deposit schedule found in recent transfers.";
  const recurringEvidence: string[] = [];

  if (bestRecurring) {
    recurringScore = bestRecurring.count >= 4 ? 30 : bestRecurring.count === 3 ? 24 : 16;
    const amtText = bestRecurring.avgAmount >= 1
      ? bestRecurring.avgAmount.toLocaleString("en-US", { maximumFractionDigits: 2 })
      : bestRecurring.avgAmount.toFixed(4);
    recurringSummary = `Received ~${amtText} ${bestRecurring.asset} ${bestRecurring.count} times roughly every ${bestRecurring.avgDays} days from one sender.`;
    recurringEvidence.push(
      `Sender: ${labelAddress(bestRecurring.sender)}`,
      `Cadence: ~${bestRecurring.avgDays} days (${bestRecurring.count} matching inflows)`
    );
  }

  const recurringSignal: SignalResult = {
    id: "recurring",
    title: "Recurring Inflows (Payroll Pattern)",
    score: recurringScore,
    maxScore: 30,
    status: recurringScore >= 20 ? "exposed" : recurringScore > 0 ? "partial" : "low",
    summary: recurringSummary,
    evidence: recurringEvidence,
  };

  // 2. Repeated counterparties - up to 25 pts
  const peerCounts = new Map<string, number>();
  for (const tx of valid) {
    const peer = tx.from === address ? tx.to : tx.from;
    if (!peer || peer === address || peer === ZERO_ADDR) continue;
    peerCounts.set(peer, (peerCounts.get(peer) || 0) + 1);
  }

  const topPeers = [...peerCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const topCount = topPeers[0]?.[1] || 0;
  const top3Sum = topPeers.reduce((acc, [, c]) => acc + c, 0);
  const peerShare = valid.length > 0 ? Math.round((top3Sum / valid.length) * 100) : 0;

  let peerScore = 0;
  if (topCount >= 6 || (topCount >= 4 && peerShare >= 45)) peerScore = 25;
  else if (topCount >= 3) peerScore = 17;
  else if (topCount >= 2) peerScore = 10;

  const peerSignal: SignalResult = {
    id: "counterparties",
    title: "Repeated Counterparties",
    score: peerScore,
    maxScore: 25,
    status: peerScore >= 17 ? "exposed" : peerScore > 0 ? "partial" : "low",
    summary:
      topCount >= 2
        ? `Your top ${topPeers.length} counterparties account for ${peerShare}% of sampled transactions, making it easy to map who and what you interact with most.`
        : "Low address reuse across sampled counterparties.",
    evidence: topPeers.map(
      ([peer, count]) => `${labelAddress(peer)} (${count} tx)`
    ),
  };

  // 3. First funding source - up to 25 pts
  const firstIn = incoming[0];
  let fundingScore = 0;
  let fundingSummary = "No incoming funding transaction found in sampled history.";
  const fundingEvidence: string[] = [];

  if (firstIn) {
    const knownName = KNOWN_EXCHANGES[firstIn.from];
    if (knownName) {
      fundingScore = 25;
      fundingSummary = `First funded from ${knownName}, linking this wallet to a centralized exchange.`;
    } else {
      fundingScore = 16;
      fundingSummary = `First funded by ${labelAddress(firstIn.from)}, tying this wallet to its parent funding address.`;
    }
    fundingEvidence.push(
      `Source: ${labelAddress(firstIn.from)}`,
      `Initial transfer: ${firstIn.value.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${firstIn.asset} on ${formatUtcDate(firstIn.timestampMs)}`
    );
  }

  const fundingSignal: SignalResult = {
    id: "funding",
    title: "First Funding Origin",
    score: fundingScore,
    maxScore: 25,
    status: fundingScore >= 20 ? "exposed" : fundingScore > 0 ? "partial" : "low",
    summary: fundingSummary,
    evidence: fundingEvidence,
  };

  // 4. Active hours / timezone fingerprint - up to 20 pts
  const hourSource = outgoing.length >= 4 ? outgoing : valid;
  const hourlyBuckets = Array.from({ length: 24 }, () => 0);
  for (const tx of hourSource) {
    const h = new Date(tx.timestampMs).getUTCHours();
    hourlyBuckets[h] += 1;
  }

  let bestWindowStart = 0;
  let bestWindowCount = 0;
  for (let start = 0; start < 24; start++) {
    let sum = 0;
    for (let offset = 0; offset < 8; offset++) {
      sum += hourlyBuckets[(start + offset) % 24];
    }
    if (sum > bestWindowCount) {
      bestWindowCount = sum;
      bestWindowStart = start;
    }
  }

  const windowShare = hourSource.length > 0 ? bestWindowCount / hourSource.length : 0;
  let hoursScore = 0;
  if (hourSource.length < 4) {
    hoursScore = hourSource.length > 0 ? 5 : 0;
  } else if (windowShare >= 0.75) {
    hoursScore = 20;
  } else if (windowShare >= 0.6) {
    hoursScore = 15;
  } else if (windowShare >= 0.45) {
    hoursScore = 10;
  } else {
    hoursScore = 4;
  }

  const windowLabel = `${formatHour(bestWindowStart)} - ${formatHour(bestWindowStart + 8)} UTC`;
  const hoursSignal: SignalResult = {
    id: "hours",
    title: "Active Hours Fingerprint",
    score: hoursScore,
    maxScore: 20,
    status: hoursScore >= 15 ? "exposed" : hoursScore >= 8 ? "partial" : "low",
    summary:
      hourSource.length >= 4
        ? `${Math.round(windowShare * 100)}% of sampled activity falls between ${windowLabel}, narrowing down your likely timezone.`
        : "Not enough transactions yet to pinpoint a clear waking window.",
    evidence:
      hourSource.length > 0
        ? [`Peak 8h window: ${windowLabel}`, `Sampled events: ${hourSource.length}`]
        : [],
  };

  const signals: SignalResult[] = [recurringSignal, peerSignal, fundingSignal, hoursSignal];
  const exposureScore = Math.min(100, signals.reduce((acc, s) => acc + s.score, 0));

  const riskLevel: WalletAnalysis["riskLevel"] =
    exposureScore >= 75
      ? "Critical"
      : exposureScore >= 50
        ? "High"
        : exposureScore >= 25
          ? "Moderate"
          : "Low";

  // Build plain-English stranger verdict
  const clues: string[] = [];
  if (fundingScore >= 20 && firstIn) {
    clues.push(`your wallet was funded from ${KNOWN_EXCHANGES[firstIn.from]}`);
  } else if (fundingScore > 0 && firstIn) {
    clues.push(`your wallet traces back to ${shortAddr(firstIn.from)}`);
  }
  if (bestRecurring) {
    clues.push(`you receive recurring ${bestRecurring.asset} deposits every ~${bestRecurring.avgDays} days`);
  }
  if (hoursScore >= 15) {
    clues.push(`you are mostly active between ${windowLabel}`);
  }
  if (clues.length < 2 && peerScore >= 17) {
    clues.push(`${peerShare}% of your activity repeats with the same few addresses`);
  }

  const strangerVerdict =
    clues.length > 0
      ? `Anyone checking BscScan can see that ${clues.slice(0, 2).join(" and ")}.`
      : "This wallet leaves minimal public clues so far, making it a great time to keep future payments private.";

  return {
    address,
    source,
    label,
    txSampled: valid.length,
    exposureScore,
    riskLevel,
    strangerVerdict,
    signals,
    hourlyBuckets,
  };
}

// Helper to generate realistic demo snapshots for instant judge testing
function makeDemoTime(daysAgo: number, utcHour: number): number {
  const now = Date.now();
  const base = now - daysAgo * 24 * 60 * 60 * 1000;
  const d = new Date(base);
  d.setUTCHours(utcHour, 15, 0, 0);
  return d.getTime();
}

const DEMO_FREELANCER = "0x71c9a42e8b1049f6c3d2a8e54f12b90a3c4d5e11";
const DEMO_TRADER = "0x39b4f10c7e82a19d50b6c4e28a7f13d6c9e8b204";
const DEMO_FRESH = "0x94d2e81b6f30c47a12e5b8c90a4d3f7e2b1c6a09";

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "freelancer",
    label: "Salaried Freelancer",
    tagline: "Biweekly USDT payroll + Binance gas",
    address: DEMO_FREELANCER,
    transfers: [
      { hash: "0xdemo1", from: "0x8894e0a0c962cb723c1976a4421c95949be2d4e3", to: DEMO_FREELANCER, value: 0.15, asset: "BNB", category: "external", timestampMs: makeDemoTime(68, 10) },
      { hash: "0xdemo2", from: "0xa11ce0000000000000000000000000000000pay1", to: DEMO_FREELANCER, value: 1850, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(60, 14) },
      { hash: "0xdemo3", from: DEMO_FREELANCER, to: "0xb0b000000000000000000000000000000000rent", value: 650, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(58, 11) },
      { hash: "0xdemo4", from: "0xa11ce0000000000000000000000000000000pay1", to: DEMO_FREELANCER, value: 1850, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(46, 14) },
      { hash: "0xdemo5", from: DEMO_FREELANCER, to: "0xb0b000000000000000000000000000000000rent", value: 650, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(44, 12) },
      { hash: "0xdemo6", from: DEMO_FREELANCER, to: "0x8894e0a0c962cb723c1976a4421c95949be2d4e3", value: 400, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(40, 15) },
      { hash: "0xdemo7", from: "0xa11ce0000000000000000000000000000000pay1", to: DEMO_FREELANCER, value: 1900, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(32, 13) },
      { hash: "0xdemo8", from: DEMO_FREELANCER, to: "0xb0b000000000000000000000000000000000rent", value: 650, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(30, 11) },
      { hash: "0xdemo9", from: "0xa11ce0000000000000000000000000000000pay1", to: DEMO_FREELANCER, value: 1850, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(18, 14) },
      { hash: "0xdemo10", from: DEMO_FREELANCER, to: "0xb0b000000000000000000000000000000000rent", value: 650, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(16, 13) },
      { hash: "0xdemo11", from: DEMO_FREELANCER, to: "0x8894e0a0c962cb723c1976a4421c95949be2d4e3", value: 500, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(10, 16) },
      { hash: "0xdemo12", from: "0xa11ce0000000000000000000000000000000pay1", to: DEMO_FREELANCER, value: 1850, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(4, 14) },
    ],
  },
  {
    id: "trader",
    label: "Active DeFi User",
    tagline: "Heavy DEX reuse + evening UTC hours",
    address: DEMO_TRADER,
    transfers: [
      { hash: "0xtr1", from: "0x6cc5f688a315f3dc28a7781717a9a798a59fda7b", to: DEMO_TRADER, value: 0.8, asset: "BNB", category: "external", timestampMs: makeDemoTime(45, 19) },
      { hash: "0xtr2", from: DEMO_TRADER, to: "0x10ed43c718714eb63d5aa57b78b54704e256024e", value: 320, asset: "USDC", category: "erc20", timestampMs: makeDemoTime(35, 20) },
      { hash: "0xtr3", from: DEMO_TRADER, to: "0x10ed43c718714eb63d5aa57b78b54704e256024e", value: 540, asset: "USDC", category: "erc20", timestampMs: makeDemoTime(28, 21) },
      { hash: "0xtr4", from: DEMO_TRADER, to: "0x10ed43c718714eb63d5aa57b78b54704e256024e", value: 190, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(21, 22) },
      { hash: "0xtr5", from: DEMO_TRADER, to: "0x10ed43c718714eb63d5aa57b78b54704e256024e", value: 810, asset: "USDC", category: "erc20", timestampMs: makeDemoTime(14, 19) },
      { hash: "0xtr6", from: DEMO_TRADER, to: "0x10ed43c718714eb63d5aa57b78b54704e256024e", value: 450, asset: "USDC", category: "erc20", timestampMs: makeDemoTime(9, 23) },
      { hash: "0xtr7", from: DEMO_TRADER, to: "0x10ed43c718714eb63d5aa57b78b54704e256024e", value: 600, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(3, 21) },
      { hash: "0xtr8", from: DEMO_TRADER, to: "0x6cc5f688a315f3dc28a7781717a9a798a59fda7b", value: 1200, asset: "USDC", category: "erc20", timestampMs: makeDemoTime(1, 20) },
    ],
  },
  {
    id: "fresh",
    label: "Fresh Wallet",
    tagline: "Only 2 transfers, low exposure",
    address: DEMO_FRESH,
    transfers: [
      { hash: "0xfr1", from: "0x444400000000000000000000000000000000peer", to: DEMO_FRESH, value: 0.05, asset: "BNB", category: "external", timestampMs: makeDemoTime(5, 9) },
      { hash: "0xfr2", from: "0x555500000000000000000000000000000000peer", to: DEMO_FRESH, value: 50, asset: "USDT", category: "erc20", timestampMs: makeDemoTime(2, 17) },
    ],
  },
];