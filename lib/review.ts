import { cacheGet, cacheSet, mapPool, singleFlight, takeReportSlot } from "./cache";
import { fetchNewPools } from "./coingecko";
import { hasCoinGeckoKey } from "./env";
import { buildReport, type PoolHint } from "./report";
import type { FreshPool, Report } from "./types";

export type ReviewRow = { pool: FreshPool; report: Report };

export type ReviewPage = { notice: string | null; rows: ReviewRow[] };

export function loadReview(ip: string): Promise<ReviewPage> {
  if (!hasCoinGeckoKey()) {
    return Promise.resolve({
      notice: "CoinGecko API key is not set, so new pools cannot be loaded. Chain checks still run on a mint you paste.",
      rows: [],
    });
  }
  const cacheKey = "review:v1";
  const hit = cacheGet<ReviewPage>(cacheKey);
  if (hit) return Promise.resolve(hit);
  return singleFlight(cacheKey, async () => {
    const again = cacheGet<ReviewPage>(cacheKey);
    if (again) return again;
    try {
      if (!takeReportSlot(ip)) {
        return {
          notice: "Busy right now, try again in a minute.",
          rows: [],
        };
      }
      const fresh = await fetchNewPools();
      if (!fresh.ok) {
        const notice =
          fresh.error === "rate"
            ? "CoinGecko is rate limited right now. Wait a minute and reload."
            : fresh.error === "unauthorized"
              ? "CoinGecko rejected the API key. Check COINGECKO_DEMO_API_KEY."
              : "New pools could not be loaded.";
        return { notice, rows: [] };
      }
      const rows = await mapPool(fresh.data, 2, async (pool) => {
        const poolHint: PoolHint = {
          address: pool.poolAddress,
          name: pool.poolName,
          reserveUsd: pool.reserveUsd,
          volume24hUsd: pool.volume24hUsd,
          dex: pool.dex,
          createdAt: pool.createdAt,
        };
        const report = await buildReport(pool.mint, { quick: true, countSlot: false, ip, poolHint });
        return { pool, report };
      });
      const page: ReviewPage = {
        notice: rows.length === 0 ? "No new Solana pools were returned." : null,
        rows,
      };
      cacheSet(cacheKey, page, 8 * 60 * 1000);
      return page;
    } catch {
      return { notice: "Temporarily unavailable. Try again in a moment.", rows: [] };
    }
  });
}
