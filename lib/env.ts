const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";

export function envVar(name: string): string | undefined {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function hasCoinGeckoKey(): boolean {
  return Boolean(envVar("COINGECKO_DEMO_API_KEY"));
}

export function coinGeckoKey(): string | undefined {
  return envVar("COINGECKO_DEMO_API_KEY");
}

export function solanaRpcUrl(): string {
  const raw = envVar("SOLANA_RPC_URL");
  if (!raw) return DEFAULT_RPC;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return DEFAULT_RPC;
    return url.toString();
  } catch {
    return DEFAULT_RPC;
  }
}
