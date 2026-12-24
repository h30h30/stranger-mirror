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

const TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

// Binance-Peg stablecoins on BNB Smart Chain Mainnet both use 18 decimals.
const KNOWN_BSC_TOKENS: Record<string, { symbol: string; decimals: number }> = {
  "0x55d398326f99059ff775485246999027b3197955": { symbol: "USDT", decimals: 18 },
  "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": { symbol: "USDC", decimals: 18 },
  "0xe9e7cea3dedca5984780bafc599bd69add087d56": { symbol: "BUSD", decimals: 18 },
  "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c": { symbol: "WBNB", decimals: 18 },
};

function formatUnitsExact(raw: bigint, decimals: number, maxFraction = 6): string {
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = raw % base;
  const wholeStr = whole.toLocaleString("en-US");
  if (frac === 0n) return wholeStr;

  const fracStr = frac
    .toString()
    .padStart(decimals, "0")
    .slice(0, maxFraction)
    .replace(/0+$/, "");

  return fracStr ? `${wholeStr}.${fracStr}` : wholeStr;
}

function hexToBigIntSafe(hex?: string | null): bigint {
  if (!hex || hex === "0x") return 0n;
  try {
    return BigInt(hex);
  } catch {
    return 0n;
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

function parseErc20Transfers(logs: RpcReceiptLog[]): Erc20TransferLog[] {
  const out: Erc20TransferLog[] = [];
  for (const log of logs) {
    const topics = log.topics || [];
    if (
      topics.length < 3 ||
      topics[0]?.toLowerCase() !== ERC20_TRANSFER_TOPIC ||
      !log.address
    ) {
      continue;
    }

    const tokenAddress = log.address.toLowerCase();
    const tokenMeta = KNOWN_BSC_TOKENS[tokenAddress];
    const value = hexToBigIntSafe(log.data);
    const decimals = tokenMeta?.decimals ?? 18;
    const tokenSymbol = tokenMeta?.symbol ?? "Token";

    out.push({
      tokenAddress,
      tokenSymbol,
      from: topicToAddress(topics[1]),
      to: topicToAddress(topics[2]),
      rawValue: value.toString(),
      formattedAmount: tokenMeta
        ? `${formatUnitsExact(value, decimals)} ${tokenSymbol}`
        : `${value.toString()} raw units`,
    });

    if (out.length >= 6) break;
  }
  return out;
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
  const bnbValue = `${formatUnitsExact(hexToBigIntSafe(tx.value), 18)} BNB`;

  const logs = receipt?.logs || [];
  const erc20Transfers = parseErc20Transfers(logs);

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
