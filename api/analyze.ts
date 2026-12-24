import { analyzeBscWallet } from "../src/lib/alchemyBsc.js";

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
    let address = "";
    if (typeof req.query?.address === "string") {
      address = req.query.address;
    } else if (req.url) {
      const url = new URL(req.url, "http://localhost");
      address = url.searchParams.get("address") || "";
    }

    const rpcUrl = process.env.ALCHEMY_BSC_URL || "";
    const result = await analyzeBscWallet(address, rpcUrl);
    return res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze wallet";
    const status = message.toLowerCase().includes("valid") ? 400 : 500;
    return res.status(status).json({ error: message });
  }
}