import { formatUnits } from "viem";

export interface Erc20TransferLog {
  tokenAddress: string;
  tokenSymbol: string;
  from: string;
  to: string;
  rawValue: string;
  formattedAmount: string;
}

export interface BscTxInspection {
  hash: string;
  status: "success" | "reverted" | "pending";
  blockNumber: number | null;
  from: string;
  to: string | null;
  isContractCreation: boolean;
  isContractCall: boolean;
  methodSelector: string | null;
  calldataBytes: number;
  bnbValue: string;
  gasUsed: string | null;
  logCount: number;
  erc20Transfers: Erc20TransferLog[];
  classification: "public-transfer" | "contract-call";
  summary: string;
}

interface RpcTxResult {
  hash?: string;
  from?: string;
  to?: string | null;
  value?: string;
  input?: string;
  blockNumber?: string | null;
}

interface RpcReceiptLog {
  address?: string;
  topics?: string[];
  data?: string;
}

interface RpcReceiptResult {
  status?: string;
  blockNumber?: string;
  gasUsed?: string;
  logs?: RpcReceiptLog[];
}

interface RpcResponse<T> {
  result?: T | null;
  error?: { message?: string };
}

interface TokenMeta {
  symbol: string;
  decimals: number;
}

interface ResolvedTokenMeta {
  symbol: string;
  decimals: number | null;
}

const TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ERC20_DECIMALS_SELECTOR = "0x313ce567";
const ERC20_SYMBOL_SELECTOR = "0x95d89b41";
const MAX_UNKNOWN_TOKEN_LOOKUPS = 3;

// Common BNB Smart Chain Mainnet tokens (lowercased addresses).
const KNOWN_BSC_TOKENS: Record<string, TokenMeta> = {
  "0x55d398326f99059ff775485246999027b3197955": { symbol: "USDT", decimals: 18 },
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": { symbol: "USDC", decimals: 18 },
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": { symbol: "WBNB", decimals: 18 },
  "0xe9e7cea3dedca5984780bafc599bd69add087d56": { symbol: "BUSD", decimals: 18 },
  "0xc5f0f7b66764f6ec8c8dff7ba683102295e16409": { symbol: "FDUSD", decimals: 18 },
  "0x2170ed0880ac9a755fd29b2688956bd959f933f8": { symbol: "ETH", decimals: 18 },
  "0x7130d2a12b9bcbfae4f2634d864a1df1ce3ead9c": { symbol: "BTCB", decimals: 18 },
};

function formatHumanUnits(
  raw: bigint,
  decimals: number,
  maxFraction = 4
): string {
  const formatted = formatUnits(raw, decimals);
  const [intPart, fracPart = ""] = formatted.split(".");
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  if (!fracPart) return groupedInt;

  const trimmedFrac = fracPart.slice(0, maxFraction).replace(/0+$/, "");
  if (trimmedFrac) {
    return `${groupedInt}.${trimmedFrac}`;
  }

  // Non-zero dust smaller than the displayed fractional precision.
  if (raw > 0n && groupedInt === "0") {
    return `<0.${"0".repeat(Math.max(0, maxFraction - 1))}1`;
  }

  return groupedInt;
}

function hexToBigIntSafe(hex?: string | null): bigint {
  if (!hex || hex === "0x") return 0n;
  try {
    return BigInt(hex);
  } catch {
    return 0n;
  }
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const even = clean.length % 2 === 0 ? clean : `0${clean}`;
  const out = new Uint8Array(even.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(even.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function sanitizeSymbol(raw: string): string | null {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += raw[i];
    }
  }
  const cleaned = out.trim().slice(0, 24);
  return cleaned.length > 0 ? cleaned : null;
}

function decodeAbiSymbol(resultHex?: string | null): string | null {
  if (!resultHex || !resultHex.startsWith("0x") || resultHex.length <= 2) {
    return null;
  }

  const clean = resultHex.slice(2);
  const decoder = new TextDecoder("utf-8", { fatal: false });

  try {
    // Standard ABI-encoded dynamic string: offset (32B) + length (32B) + UTF-8 data.
    if (clean.length >= 128) {
      const offsetBytes = Number(BigInt(`0x${clean.slice(0, 64)}`));
      const offsetChars = offsetBytes * 2;
      if (offsetBytes >= 32 && offsetChars + 64 <= clean.length) {
        const lengthBytes = Number(
          BigInt(`0x${clean.slice(offsetChars, offsetChars + 64)}`)
        );
        const dataStart = offsetChars + 64;
        const dataEnd = dataStart + lengthBytes * 2;
        if (lengthBytes > 0 && lengthBytes <= 128 && dataEnd <= clean.length) {
          return sanitizeSymbol(
            decoder.decode(hexToBytes(clean.slice(dataStart, dataEnd)))
          );
        }
      }
    }

    // Fallback for fixed bytes32 symbol() implementations.
    if (clean.length === 64) {
      const bytes = hexToBytes(clean);
      let end = bytes.length;
      while (end > 0 && bytes[end - 1] === 0) end--;
      if (end > 0) {
        return sanitizeSymbol(decoder.decode(bytes.slice(0, end)));
      }
    }
  } catch {
    return null;
  }

  return null;
}

function decodeDecimals(resultHex?: string | null): number | null {
  if (!resultHex || !resultHex.startsWith("0x") || resultHex.length <= 2) {
    return null;
  }
  try {
    const val = BigInt(resultHex);
    if (val < 0n || val > 77n) return null;
    return Number(val);
  } catch {
    return null;
  }
}

function topicToAddress(topic?: string): string {
  if (!topic || topic.length < 42) return "";
  return `0x${topic.slice(-40).toLowerCase()}`;
}

async function rpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  id: number
): Promise<T | null> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

  if (!res.ok) {
    throw new Error(`BSC RPC request failed (${res.status}).`);
  }

  const data = (await res.json()) as RpcResponse<T>;
  if (data.error) {
    throw new Error(data.error.message || "Alchemy RPC error.");
  }
  return data.result ?? null;
}

async function ethCallSafe(
  rpcUrl: string,
  to: string,
  data: string,
  id: number
): Promise<string | null> {
  try {
    const res = await rpcCall<string>(
      rpcUrl,
      "eth_call",
      [{ to, data }, "latest"],
      id
    );
    return typeof res === "string" ? res : null;
  } catch {
    return null;
  }
}

async function resolveUnknownTokenMeta(
  rpcUrl: string,
  tokenAddresses: string[]
): Promise<Map<string, ResolvedTokenMeta>> {
  const resolved = new Map<string, ResolvedTokenMeta>();
  const targets = tokenAddresses.slice(0, MAX_UNKNOWN_TOKEN_LOOKUPS);

  await Promise.all(
    targets.map(async (address, idx) => {
      const [decimalsHex, symbolHex] = await Promise.all([
        ethCallSafe(rpcUrl, address, ERC20_DECIMALS_SELECTOR, 10 + idx * 2),
        ethCallSafe(rpcUrl, address, ERC20_SYMBOL_SELECTOR, 11 + idx * 2),
      ]);

      const decimals = decodeDecimals(decimalsHex);
      const symbol = decodeAbiSymbol(symbolHex) ?? "TOKEN";
      resolved.set(address, { symbol, decimals });
    })
  );

  return resolved;
}

async function parseErc20Transfers(
  rpcUrl: string,
  logs: RpcReceiptLog[]
): Promise<Erc20TransferLog[]> {
  const candidates: Array<{
    tokenAddress: string;
    from: string;
    to: string;
    value: bigint;
  }> = [];

  for (const log of logs) {
    const topics = log.topics || [];
    if (
      topics.length < 3 ||
      topics[0]?.toLowerCase() !== ERC20_TRANSFER_TOPIC ||
      !log.address
    ) {
      continue;
    }

    candidates.push({
      tokenAddress: log.address.toLowerCase(),
      from: topicToAddress(topics[1]),
      to: topicToAddress(topics[2]),
      value: hexToBigIntSafe(log.data),
    });

    if (candidates.length >= 6) break;
  }

  const unknownAddresses: string[] = [];
  const seenUnknown = new Set<string>();
  for (const item of candidates) {
    if (!KNOWN_BSC_TOKENS[item.tokenAddress] && !seenUnknown.has(item.tokenAddress)) {
      seenUnknown.add(item.tokenAddress);
      unknownAddresses.push(item.tokenAddress);
    }
  }

  const fetchedMeta =
    unknownAddresses.length > 0
      ? await resolveUnknownTokenMeta(rpcUrl, unknownAddresses)
      : new Map<string, ResolvedTokenMeta>();

  return candidates.map((item) => {
    const meta =
      KNOWN_BSC_TOKENS[item.tokenAddress] ?? fetchedMeta.get(item.tokenAddress);
    const symbol = meta?.symbol ?? "TOKEN";
    const decimals = meta?.decimals ?? null;

    const formattedAmount =
      decimals !== null
        ? `${formatHumanUnits(item.value, decimals, 4)} ${symbol}`
        : `${item.value.toString()} raw units`;

    return {
      tokenAddress: item.tokenAddress,
      tokenSymbol: symbol,
      from: item.from,
      to: item.to,
      rawValue: item.value.toString(),
      formattedAmount,
    };
  });
}

export async function inspectBscTransaction(
  rawHash: string,
  rpcUrl: string
): Promise<BscTxInspection> {
  const hash = rawHash.trim();
  if (!TX_HASH_RE.test(hash)) {
    throw new Error("Enter a valid 66-character 0x BSC transaction hash.");
  }
  if (!rpcUrl) {
    throw new Error("Server missing ALCHEMY_BSC_URL environment variable.");
  }

  const [tx, receipt] = await Promise.all([
    rpcCall<RpcTxResult>(rpcUrl, "eth_getTransactionByHash", [hash], 1),
    rpcCall<RpcReceiptResult>(rpcUrl, "eth_getTransactionReceipt", [hash], 2),
  ]);

  if (!tx) {
    throw new Error("Transaction not found on BNB Smart Chain Mainnet.");
  }

  const input = tx.input && tx.input.startsWith("0x") ? tx.input : "0x";
  const calldataBytes = Math.max(0, (input.length - 2) / 2);
  const methodSelector = input.length >= 10 ? input.slice(0, 10).toLowerCase() : null;
  const isContractCreation = !tx.to;
  const isContractCall = calldataBytes > 0 && !isContractCreation;
  const bnbValue = `${formatHumanUnits(hexToBigIntSafe(tx.value), 18, 6)} BNB`;

  const logs = receipt?.logs || [];
  const erc20Transfers = await parseErc20Transfers(rpcUrl, logs);

  const blockHex = receipt?.blockNumber || tx.blockNumber || null;
  const blockNumber = blockHex ? Number(hexToBigIntSafe(blockHex)) : null;

  let status: BscTxInspection["status"] = "pending";
  if (receipt?.status === "0x1") status = "success";
  else if (receipt?.status === "0x0") status = "reverted";

  const gasUsed = receipt?.gasUsed
    ? hexToBigIntSafe(receipt.gasUsed).toLocaleString("en-US")
    : null;

  const isDirectPublicTransfer =
    !isContractCall || methodSelector === "0xa9059cbb";

  const classification: BscTxInspection["classification"] = isDirectPublicTransfer
    ? "public-transfer"
    : "contract-call";

  let summary = "";
  if (classification === "public-transfer") {
    summary =
      methodSelector === "0xa9059cbb"
        ? "Direct ERC-20 transfer call. Sender, recipient, and token amount are directly readable on BscScan."
        : "Plain BNB value transfer. Sender, recipient, and exact BNB amount are completely public on BscScan.";
  } else if (erc20Transfers.length > 0) {
    summary = `Contract interaction emitting ${erc20Transfers.length} public ERC-20 Transfer log(s). Entry/exit token movements remain visible, while any internal encrypted payloads are opaque.`;
  } else {
    summary =
      "Contract interaction with no standard ERC-20 Transfer logs decoded. Caller, target contract, selector, and gas remain public; internal protocol state may be shielded or encrypted.";
  }

  return {
    hash: (tx.hash || hash).toLowerCase(),
    status,
    blockNumber,
    from: (tx.from || "").toLowerCase(),
    to: tx.to ? tx.to.toLowerCase() : null,
    isContractCreation,
    isContractCall,
    methodSelector,
    calldataBytes,
    bnbValue,
    gasUsed,
    logCount: logs.length,
    erc20Transfers,
    classification,
    summary,
  };
}
