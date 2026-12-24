# Stranger Mirror

See what a stranger learns from your BNB wallet on BscScan, then send your next payment privately with AnomaPay.

## Links

- **Live Demo:** [https://stranger-mirror.vercel.app](https://stranger-mirror.vercel.app)
- **Demo Video:** [Add video link here]
- **Real AnomaPay Transaction (BNB Smart Chain):** [Add BscScan tx link here]
- **Repository:** https://github.com/h30h30/stranger-mirror

## Why Stranger Mirror Exists

Most everyday BNB Smart Chain users assume their wallet is private because their legal name is not printed next to their `0x` address. In practice, a few public patterns on BscScan quickly reveal recurring payroll, daily waking hours, repeat counterparties, and links back to centralized exchanges.

AnomaPay solves the payment privacy problem on BNB Smart Chain, but many users do not switch until they see their own exposure first. Stranger Mirror bridges that gap in under two minutes: inspect your public footprint, prepare a private transfer or gift envelope using AnomaPay, and compare what stays public versus shielded onchain.

## How It Works

1. **The Mirror (Before):** Paste any `0x` BNB Smart Chain address, connect a wallet (read-only, no signature required), or click one of three built-in sample profiles (`Salaried Freelancer`, `Active DeFi User`, `Fresh Wallet`) to see an Exposure Score (0 to 100) and a plain-English summary of what BscScan reveals.
2. **Take Action (Private Payment & Gift Envelope):**
   - **Check or Create a Pay Address:** Validate and decode an AnomaPay Pay Address locally in the browser using `@anomaorg/anoma-app-sdk v2.0.1` (verifying the Base58 encoding, CRC32 checksum, and four cryptographic public keys), or generate a temporary local test Pay Address before opening AnomaPay to execute the transfer.
   - **Private Gift Envelope:** Create a downloadable PNG gift card (rendered locally via HTML Canvas) and a ready-to-paste Telegram message that introduces the recipient to AnomaPay without exposing the sender's `0x` wallet address.
3. **Next Payment Comparison (After):** Past blockchain history cannot be erased. Instead of falsely lowering a wallet's historical score, Stranger Mirror compares what a standard public BNB transfer adds to BscScan against a real BSC transaction inspected live via its `0x` tx hash, paired with a clear breakdown of what remains visible at shielded pool boundaries.

## Exposure Score Model (0 to 100)

The analyzer samples up to 245 recent and initial BNB and BEP-20 transfers per scan to keep responses fast and lightweight:

| Signal | Max Score | What It Detects |
| :--- | :---: | :--- |
| Recurring Inflows (Payroll Pattern) | 30 | Repeated deposits of similar amounts on a regular cadence from the same sender |
| Repeated Counterparties | 25 | Concentration of activity across the top recurring addresses or contracts |
| First Funding Origin | 25 | The earliest address that funded the wallet (including known centralized exchange hot wallets) |
| Active Hours Fingerprint | 20 | Clustering of transactions inside a peak 8-hour UTC window that narrows down timezone |

## AnomaPay SDK Integration

Stranger Mirror integrates `@anomaorg/anoma-app-sdk` (`v2.0.1`) directly in the browser via WebAssembly:

- Initializes the ARM WASM cryptographic layer on startup (`initSdk`).
- Validates and decodes recipient Pay Addresses locally (`isValidPayAddress`, `decodePayAddress`), displaying the Authority, Discovery, Encryption public keys, Nullifier Key Commitment, and CRC32 checksum.
- Generates ephemeral in-memory keyrings (`createUserKeyring`, `getPayAddressFromKeyring`) for testing Pay Addresses and previewing gift envelopes.
- Hands off final shielded USDT and USDC execution on BNB Smart Chain to [anomapay.app](https://anomapay.app/), because `@anomaorg/anoma-app-sdk v2.0.1` exports client-side cryptography and domain logic without a public transfer backend client.

## Limits and What Stays Visible

Shielded pools do not erase past history or hide every boundary event. Stranger Mirror states these limits explicitly inside the app:

- **Deposit (Shield / Mint):** Visible on BscScan. Your wallet sends ERC-20 tokens to the Anoma Protocol Adapter or forwarder contract, and the deposit amount is public. Total pool balance is also public.
- **Internal Shielded Transfer:** Private. Sender, recipient, and amount stay hidden behind zero-knowledge proofs, encrypted resources, and nullifiers.
- **Withdraw (Unshield / Burn):** Public on exit. The destination EVM address and withdrawn amount appear on BscScan again. Withdrawing the exact same amount right after depositing weakens privacy.

## Privacy and Anti-Abuse Guardrails

Because a wallet scanner can be misused if turned into a profiling tool, Stranger Mirror enforces strict boundaries:

- **Zero storage and zero logging:** Wallet addresses and transaction hashes are processed in memory only. No database, analytics tracker, or server log stores queried addresses.
- **No off-chain identity linking:** Analysis relies strictly on raw onchain transfer patterns already public on BscScan. No social graphs, leaked databases, or identity labels are attached.
- **No shareable report URLs or exports:** Wallet analysis results cannot be exported or turned into permanent URLs. Only the Gift Envelope tab generates a shareable image and message, and it omits the sender's `0x` address.
- **Read-only wallet connection:** Connecting a wallet only autofills the address for scanning and never requests a transaction or signature.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Wagmi, Viem, Lucide Icons
- **Privacy SDK:** `@anomaorg/anoma-app-sdk` v2.0.1 (WebAssembly)
- **Serverless API:** Vercel Functions (`/api/analyze`, `/api/tx`) querying BNB Smart Chain Mainnet via Alchemy RPC, including live BEP-20 `Transfer` decoding with token metadata (`decimals` / `symbol`) lookup

## Running Locally

Requires **Node.js 22+** (needed for the SDK WASM bindings).

1. Clone the repository and install dependencies:

```bash
git clone https://github.com/h30h30/stranger-mirror.git
cd stranger-mirror
npm install
```

2. Create a `.env.local` file in the project root with your BNB Smart Chain Mainnet Alchemy RPC URL:

```env
ALCHEMY_BSC_URL=https://bnb-mainnet.g.alchemy.com/v2/YOUR_ALCHEMY_KEY
```

*(Optional)* To enable WalletConnect QR / mobile wallet connections, install `@walletconnect/ethereum-provider` and set `VITE_WC_PROJECT_ID` to a Reown/WalletConnect project ID.

3. Start the local dev server (serves both frontend and `/api/*` endpoints):

```bash
npm run dev
```

4. Build for production:

```bash
npm run build
```