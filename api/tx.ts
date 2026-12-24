import { inspectBscTransaction } from "../src/lib/bscTx.js";

interface ReqLike {
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface ResLike {
  status: (code: number) => { json: (body: unknown) => void };
  setHeader: (key: string, value: string) => void;
}

export default async function handler(req: ReqLike, res: ResLike) {
  res.setHeader("Cache-Control", "no-store");

  try {
    let hash = "";
    if (typeof req.query?.hash === "string") {
      hash = req.query.hash;
    } else if (req.url) {
      const url = new URL(req.url, "http://localhost");
      hash = url.searchParams.get("hash") || "";
    }

    const rpcUrl = process.env.ALCHEMY_BSC_URL || "";
    const result = await inspectBscTransaction(hash, rpcUrl);
    return res.status(200).json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to inspect transaction.";
    const lower = message.toLowerCase();
    const status = lower.includes("valid")
      ? 400
      : lower.includes("not found")
        ? 404
        : 500;
    return res.status(status).json({ error: message });
  }
}
