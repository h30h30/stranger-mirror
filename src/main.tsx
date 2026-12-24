import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http, type CreateConnectorFn } from "wagmi";
import { bsc } from "wagmi/chains";
import { injected, walletConnect } from "wagmi/connectors";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import "./index.css";

const connectors: CreateConnectorFn[] = [injected()];

const wcProjectId = import.meta.env.VITE_WC_PROJECT_ID?.trim();
if (wcProjectId) {
  connectors.push(
    walletConnect({
      projectId: wcProjectId,
      showQrModal: true,
      metadata: {
        name: "Stranger Mirror",
        description:
          "See what a stranger learns from your wallet, then send your next payment privately.",
        url: typeof window !== "undefined" ? window.location.origin : "https://stranger-mirror.vercel.app",
        icons: [],
      },
    })
  );
}

const wagmiConfig = createConfig({
  chains: [bsc],
  connectors,
  multiInjectedProviderDiscovery: true,
  transports: {
    [bsc.id]: http(),
  },
});

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </WagmiProvider>
    </ErrorBoundary>
  </StrictMode>
);
