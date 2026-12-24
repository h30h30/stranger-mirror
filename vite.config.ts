import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [
      react(),
      {
        name: "local-api-middleware",
        configureServer(server) {
          server.middlewares.use("/api/analyze", async (req, res) => {
            res.setHeader("Cache-Control", "no-store");
            try {
              const url = new URL(req.url || "/", "http://localhost");
              const address = url.searchParams.get("address") || "";
              const rpcUrl = process.env.ALCHEMY_BSC_URL || env.ALCHEMY_BSC_URL || "";

              const mod = await server.ssrLoadModule("/src/lib/alchemyBsc.ts");
              const result = await mod.analyzeBscWallet(address, rpcUrl);

              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(result));
            } catch (err) {
              const message = err instanceof Error ? err.message : "Failed to analyze wallet";
              res.statusCode = message.toLowerCase().includes("valid") ? 400 : 500;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: message }));
            }
          });

          server.middlewares.use("/api/tx", async (req, res) => {
            res.setHeader("Cache-Control", "no-store");
            try {
              const url = new URL(req.url || "/", "http://localhost");
              const hash = url.searchParams.get("hash") || "";
              const rpcUrl = process.env.ALCHEMY_BSC_URL || env.ALCHEMY_BSC_URL || "";

              const mod = await server.ssrLoadModule("/src/lib/bscTx.ts");
              const result = await mod.inspectBscTransaction(hash, rpcUrl);

              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(result));
            } catch (err) {
              const message = err instanceof Error ? err.message : "Failed to inspect transaction";
              const lower = message.toLowerCase();
              res.statusCode = lower.includes("valid")
                ? 400
                : lower.includes("not found")
                  ? 404
                  : 500;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: message }));
            }
          });
        },
      },
    ],
    optimizeDeps: {
      exclude: ["@anomaorg/arm-bindings"],
      include: ["@anomaorg/anoma-app-sdk", "crc-32"],
    },
    build: {
      target: "esnext",
    },
  };
});