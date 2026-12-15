import type { SourceLink } from "./types";

export const JUPITER_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

export function solscanToken(mint: string): SourceLink {
  return { label: "Solscan", href: `https://solscan.io/token/${mint}` };
}

export function solscanAccount(address: string): SourceLink {
  return { label: "Developer wallet", href: `https://solscan.io/account/${address}` };
}

export function geckoTerminalToken(mint: string): SourceLink {
  return { label: "GeckoTerminal", href: `https://www.geckoterminal.com/solana/tokens/${mint}` };
}

export function geckoTerminalPool(address: string): SourceLink {
  return { label: "Deepest pool", href: `https://www.geckoterminal.com/solana/pools/${address}` };
}

export function coinGeckoCoin(id: string): SourceLink {
  return { label: "CoinGecko", href: `https://www.coingecko.com/en/coins/${id}` };
}

export function coinGeckoSearch(query: string): SourceLink {
  return {
    label: "CoinGecko search",
    href: `https://www.coingecko.com/en/search?query=${encodeURIComponent(query)}`,
  };
}

export function isCoinId(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length <= 128 && /^[a-z0-9-]+$/.test(value);
}
