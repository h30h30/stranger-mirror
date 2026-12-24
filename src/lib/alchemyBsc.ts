import { analyzeTransfers, type NormalizedTransfer, type WalletAnalysis } from "./scoring.js";

interface AlchemyRawTransfer {
  hash?: string;
  from?: string;
  to?: string | null;
  value?: number | null;
  asset?: string | null;
  category?: string;
  metadata?: {
    blockTimestamp?: string;
  };
}

interface AlchemyResponse {
  result?: {
    transfers?: AlchemyRawTransfer[];
  };
  error?: {
    message?: string;
  };
}

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

async function fetchTransfers(
  rpcUrl: string,
  params: Record<string, unknown>
): Promise<AlchemyRawTransfer[]> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "alchemy_getAssetTransfers",
      params: [params],
    }),
  });

  if (!res.ok) {
    throw new Error(`BSC RPC request failed (${res.status})`);
  }

  const data = (await res.json()) as AlchemyResponse;
  if (data.error) {
    throw new Error(data.error.message || "Alchemy RPC error");
  }
  return data.result?.transfers || [];
}

export async function analyzeBscWallet(
  address: string,
  rpcUrl: string
): Promise<WalletAnalysis> {
  const clean = address.trim();
  if (!EVM_ADDRESS_RE.test(clean)) {
    throw new Error("Please enter a valid 0x BNB Smart Chain address.");
  }
  if (!rpcUrl) {
    throw new Error("Server missing ALCHEMY_BSC_URL environment variable.");
  }

  // 3 lightweight parallel calls: earliest funding, recent incoming, recent outgoing
  const [firstIn, recentIn, recentOut] = await Promise.all([
    fetchTransfers(rpcUrl, {
      fromBlock: "0x0",
      toBlock: "latest",
      toAddress: clean,
      category: ["external", "erc20"],
      withMetadata: true,
      maxCount: "0x5",
      order: "asc",
    }),
    fetchTransfers(rpcUrl, {
      fromBlock: "0x0",
      toBlock: "latest",
      toAddress: clean,
      category: ["external", "erc20"],
      withMetadata: true,
      maxCount: "0x78",
      order: "desc",
    }),
    fetchTransfers(rpcUrl, {
      fromBlock: "0x0",
      toBlock: "latest",
      fromAddress: clean,
      category: ["external", "erc20"],
      withMetadata: true,
      maxCount: "0x78",
      order: "desc",
    }),
  ]);

  const seen = new Set<string>();
  const normalized: NormalizedTransfer[] = [];

  for (const raw of [...firstIn, ...recentIn, ...recentOut]) {
    const hash = (raw.hash || "").toLowerCase();
    const from = (raw.from || "").toLowerCase();
    const to = (raw.to || "").toLowerCase();
    const asset = raw.asset || "BNB";
    const value = typeof raw.value === "number" ? raw.value : 0;
    const key = `${hash}:${from}:${to}:${asset}:${value}`;

    if (!hash || seen.has(key)) continue;
    seen.add(key);

    const ts = raw.metadata?.blockTimestamp ? Date.parse(raw.metadata.blockTimestamp) : 0;
    normalized.push({
      hash,
      from,
      to,
      value,
      asset,
      category: raw.category || "external",
      timestampMs: Number.isFinite(ts) ? ts : 0,
    });
  }

  return analyzeTransfers(clean, normalized, "live");
}