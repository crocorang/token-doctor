import { isMintAddress } from "./base58";
import { isCoinId } from "./links";

const HOSTS = new Set(["geckoterminal.com", "www.geckoterminal.com", "coingecko.com", "www.coingecko.com"]);

export type ParsedInput =
  | { type: "mint"; mint: string }
  | { type: "coin"; id: string }
  | { type: "bad"; message: string };

function mintInParams(url: URL): string | null {
  for (const value of url.searchParams.values()) {
    const decoded = value.trim(); // URLSearchParams already decodes query values.
    if (isMintAddress(decoded)) return decoded;
  }
  return null;
}

export function interpretInput(raw: string): ParsedInput {
  const text = raw.trim();
  if (!text) return { type: "bad", message: "Paste a Solana mint, or a GeckoTerminal or CoinGecko token link." };
  if (isMintAddress(text)) return { type: "mint", mint: text };

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return {
      type: "bad",
      message: "Enter a Solana mint address, or a GeckoTerminal or CoinGecko token link.",
    };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { type: "bad", message: "Use an https token link, or paste the mint address." };
  }

  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) {
    return { type: "bad", message: "Use a GeckoTerminal or CoinGecko link, or paste the mint address." };
  }

  const fromQuery = mintInParams(url);
  if (fromQuery) return { type: "mint", mint: fromQuery };

  const parts = url.pathname.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });

  if (host.endsWith("geckoterminal.com")) {
    const index = parts.findIndex((part) => part === "tokens");
    const maybe = index >= 0 ? parts[index + 1] ?? "" : "";
    if (isMintAddress(maybe)) return { type: "mint", mint: maybe };
    return {
      type: "bad",
      message: "Open the GeckoTerminal token page (the link contains /tokens/), or paste the mint address.",
    };
  }

  for (const part of parts) {
    if (isMintAddress(part)) return { type: "mint", mint: part };
  }

  const coinsAt = parts.findIndex((part) => part === "coins");
  const id = coinsAt >= 0 ? (parts[coinsAt + 1] ?? "").toLowerCase() : "";
  if (isCoinId(id)) return { type: "coin", id };
  return {
    type: "bad",
    message: "That CoinGecko link is not a coin page. Paste the mint address, or open the token on GeckoTerminal.",
  };
}
