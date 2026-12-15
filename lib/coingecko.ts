import { cacheGet, cacheSet, singleFlight, takeCoinGeckoBudget } from "./cache";
import { coinGeckoKey } from "./env";
import {
  parseCoinPlatform,
  parseFreshPools,
  parseInfo,
  parsePools,
  parseSearch,
  parseToken,
  type SearchHit,
  type TokenCore,
} from "./parse";
import type { FreshPool, InfoView, PoolView } from "./types";

const BASE = "https://api.coingecko.com/api/v3";
const TTL_MS = 8 * 60 * 1000;

export type CgError = "no_key" | "not_found" | "unauthorized" | "rate" | "failed";

export type CgResult<T> = { ok: true; data: T } | { ok: false; error: CgError };

async function cg(path: string): Promise<CgResult<unknown>> {
  const key = coinGeckoKey();
  if (!key) return { ok: false, error: "no_key" };
  const cacheKey = `cg:${path}`;
  const hit = cacheGet<CgResult<unknown>>(cacheKey);
  if (hit) return hit;
  return singleFlight(cacheKey, async () => {
    const again = cacheGet<CgResult<unknown>>(cacheKey);
    if (again) return again;
    if (!takeCoinGeckoBudget()) return { ok: false, error: "rate" };
    try {
      const res = await fetch(`${BASE}${path}`, {
        headers: {
          accept: "application/json",
          "x-cg-demo-api-key": key,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) {
        const out: CgResult<unknown> = { ok: false, error: "not_found" };
        cacheSet(cacheKey, out, TTL_MS);
        return out;
      }
      if (res.status === 401 || res.status === 403) return { ok: false, error: "unauthorized" };
      if (res.status === 429) {
        const out: CgResult<unknown> = { ok: false, error: "rate" };
        cacheSet(cacheKey, out, 15_000);
        return out;
      }
      if (!res.ok) return { ok: false, error: "failed" };
      const data: unknown = await res.json();
      const out: CgResult<unknown> = { ok: true, data };
      cacheSet(cacheKey, out, TTL_MS);
      return out;
    } catch {
      return { ok: false, error: "failed" };
    }
  });
}

function mapParsed<T>(result: CgResult<unknown>, parse: (body: unknown) => T | null): CgResult<T> {
  if (!result.ok) return result;
  try {
    const data = parse(result.data);
    if (data === null) return { ok: false, error: "failed" };
    return { ok: true, data };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export function fetchToken(mint: string): Promise<CgResult<TokenCore>> {
  return cg(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}`).then((result) =>
    mapParsed(result, parseToken),
  );
}

export function fetchInfo(mint: string): Promise<CgResult<InfoView>> {
  return cg(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`).then((result) =>
    mapParsed(result, parseInfo),
  );
}

export function fetchPools(mint: string): Promise<CgResult<PoolView[]>> {
  return cg(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/pools`).then((result) => {
    if (!result.ok) return result;
    return { ok: true, data: parsePools(result.data) };
  });
}

export function fetchNewPools(): Promise<CgResult<FreshPool[]>> {
  return cg("/onchain/networks/solana/new_pools?include=base_token%2Cquote_token%2Cdex&page=1").then((result) => {
    if (!result.ok) return result;
    return { ok: true, data: parseFreshPools(result.data, 6) };
  });
}

export function fetchSearch(query: string): Promise<CgResult<SearchHit[]>> {
  return cg(`/search?query=${encodeURIComponent(query)}`).then((result) => {
    if (!result.ok) return result;
    return { ok: true, data: parseSearch(result.data) };
  });
}

export function fetchCoin(id: string): Promise<CgResult<{ id: string; name: string; symbol: string; solana: string | null }>> {
  const path =
    `/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`;
  return cg(path).then((result) => mapParsed(result, parseCoinPlatform));
}
