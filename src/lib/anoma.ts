import type { UserPublicKeys } from "@anomaorg/anoma-app-sdk";

type AnomaSdkModule = typeof import("@anomaorg/anoma-app-sdk");

export interface DecodedPayAddressField {
  key: keyof UserPublicKeys;
  label: string;
  role: string;
  byteLength: number;
  hexPreview: string;
  fullHex: string;
}

export interface PayAddressInspection {
  valid: true;
  payAddress: string;
  charLength: number;
  totalBytes: number;
  checksumBytes: number;
  encoding: string;
  fields: DecodedPayAddressField[];
}

export interface PayAddressInvalid {
  valid: false;
  reason: string;
}

export interface GeneratedPayIdentity {
  payAddress: string;
  inspection: PayAddressInspection;
  createdAtIso: string;
}

const KEY_FIELD_META: Record<
  keyof UserPublicKeys,
  { label: string; role: string }
> = {
  authorityPublicKey: {
    label: "Authority Public Key",
    role: "Verifies authorization to spend resources",
  },
  discoveryPublicKey: {
    label: "Discovery Public Key",
    role: "Lets your wallet find incoming encrypted notes",
  },
  encryptionPublicKey: {
    label: "Encryption Public Key",
    role: "Encrypts note payloads for the recipient only",
  },
  nullifierKeyCommitment: {
    label: "Nullifier Key Commitment",
    role: "Prevents double-spends without revealing identity",
  },
};

const KEY_ORDER: Array<keyof UserPublicKeys> = [
  "authorityPublicKey",
  "discoveryPublicKey",
  "encryptionPublicKey",
  "nullifierKeyCommitment",
];

let sdkModulePromise: Promise<AnomaSdkModule> | null = null;
let sdkInitPromise: Promise<AnomaSdkModule> | null = null;

function bytesToHex(bytes: Uint8Array): string {
  let out = "0x";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function previewHex(hex: string): string {
  if (hex.length <= 22) return hex;
  return `${hex.slice(0, 12)}...${hex.slice(-8)}`;
}

async function loadSdkModule(): Promise<AnomaSdkModule> {
  if (!sdkModulePromise) {
    sdkModulePromise = import("@anomaorg/anoma-app-sdk").catch((err) => {
      sdkModulePromise = null;
      throw err;
    });
  }
  return sdkModulePromise;
}

/**
 * Lazily imports @anomaorg/anoma-app-sdk and initializes @anomaorg/arm-bindings WASM.
 * Safe to call multiple times; never throws at module evaluation time.
 */
export async function ensureAnomaSdk(): Promise<AnomaSdkModule> {
  if (!sdkInitPromise) {
    sdkInitPromise = (async () => {
      const sdk = await loadSdkModule();
      await sdk.initSdk();
      return sdk;
    })().catch((err) => {
      sdkInitPromise = null;
      throw err;
    });
  }
  return sdkInitPromise;
}

function buildInspection(
  payAddress: string,
  keys: UserPublicKeys,
  payAddressByteLength: number
): PayAddressInspection {
  const fields: DecodedPayAddressField[] = KEY_ORDER.map((key) => {
    const bytes = keys[key];
    const fullHex = bytesToHex(bytes);
    return {
      key,
      label: KEY_FIELD_META[key].label,
      role: KEY_FIELD_META[key].role,
      byteLength: bytes.length,
      hexPreview: previewHex(fullHex),
      fullHex,
    };
  });

  return {
    valid: true,
    payAddress,
    charLength: payAddress.length,
    totalBytes: payAddressByteLength,
    checksumBytes: 4,
    encoding: "Base58 + CRC32",
    fields,
  };
}

/**
 * Generates an ephemeral in-memory AnomaPay keyring and Pay Address.
 * Keys are never written to browser storage or sent over the network.
 */
export async function generateLocalPayAddress(): Promise<GeneratedPayIdentity> {
  const sdk = await ensureAnomaSdk();
  const keyring = sdk.createUserKeyring();
  const payAddress = sdk.getPayAddressFromKeyring(keyring);
  const decoded = sdk.decodePayAddress(payAddress);
  return {
    payAddress,
    inspection: buildInspection(payAddress, decoded, sdk.PAY_ADDRESS_BYTE_LENGTH),
    createdAtIso: new Date().toISOString(),
  };
}

/**
 * Validates and decodes an AnomaPay Pay Address using SDK v2.0.1.
 */
export async function inspectPayAddress(
  raw: string
): Promise<PayAddressInspection | PayAddressInvalid> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: "Paste an AnomaPay Pay Address to check it." };
  }

  const sdk = await ensureAnomaSdk();
  if (!sdk.isValidPayAddress(trimmed)) {
    let reason = "Invalid Pay Address. Expected a Base58 string encoding 135 bytes with a valid CRC32 checksum.";
    try {
      sdk.decodePayAddress(trimmed);
    } catch (err) {
      if (err instanceof Error && err.message) {
        reason = err.message;
      }
    }
    return { valid: false, reason };
  }

  const decoded = sdk.decodePayAddress(trimmed);
  return buildInspection(trimmed, decoded, sdk.PAY_ADDRESS_BYTE_LENGTH);
}
