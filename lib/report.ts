import { isMintAddress } from "./base58";
import { cacheGet, cacheSet, singleFlight, takeReportSlot } from "./cache";
import { FORMULA, WEIGHTS_LINE } from "./checks";
import { ISSUER_NOTE, isIssuerMint } from "./issuers";
import { fetchCoin, fetchInfo, fetchPools, fetchSearch, fetchToken, type CgError, type CgResult } from "./coingecko";
import { hasCoinGeckoKey } from "./env";
import { classifyHolders } from "./holders";
import { coinGeckoCoin, geckoTerminalToken, isCoinId, solscanToken } from "./links";
import type { SearchHit, TokenCore } from "./parse";
import { present } from "./present";
import { emptyHolders, loadChain, loadHolders } from "./solana";
import { clientIp } from "./http";
import { sameText } from "./text";
import type { ChainView, CheckFacts, DataState, InfoView, Lookalike, PoolView, Report } from "./types";

export { clientIp };

const REPORT_TTL_MS = 10 * 60 * 1000;
const BUSY = "Busy right now, try again in a minute.";

export type PoolHint = {
  address: string;
  name: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  dex: string | null;
  createdAt?: string | null;
};

export type ReportOptions = {
  ip?: string;
  quick?: boolean;
  countSlot?: boolean;
  poolHint?: PoolHint;
};

function stateFromError(error: CgError): DataState {
  if (error === "no_key") return "no_key";
  if (error === "rate") return "rate";
  if (error === "not_found") return "missing";
  return "error";
}

function shell(mint: string, keyConfigured: boolean, extra: Partial<Report> = {}): Report {
  return {
    mint,
    keyConfigured,
    rateLimited: false,
    partial: true,
    notices: [],
    name: null,
    symbol: null,
    image: null,
    priceUsd: null,
    description: null,
    websites: [],
    twitter: null,
    telegram: null,
    discord: null,
    coinId: null,
    coinUrl: null,
    geckoUrl: geckoTerminalToken(mint).href,
    solscanUrl: solscanToken(mint).href,
    checks: [],
    gates: [],
    glance: [],
    safetyLabel: "Incomplete",
    safetyTone: "unknown",
    risk: "Incomplete",
    verified: 0,
    worst: [],
    decisions: { reviewer: "Wait for a fuller check.", team: "No failed check to fix first.", trader: "Read the checks before you buy." },
    lookalikes: [],
    holderState: "unavailable",
    holderRows: [],
    holderFlagPct: null,
    score: null,
    verdict: null,
    hero: null,
    earned: 0,
    possible: 0,
    formula: FORMULA,
    weightsLine: WEIGHTS_LINE,
    ...extra,
  };
}

function failedChain(): ChainView {
  return {
    state: "rpc_failed",
    program: null,
    mintAuthority: "missing",
    freezeAuthority: "missing",
    mintAuthorityAddress: null,
    freezeAuthorityAddress: null,
    metadataStatus: "unavailable",
    metadataReason: "Chain data was not returned, so metadata could not be read.",
    metadataFix: "Open the mint on Solscan and confirm metadata there.",
    extensions: [],
    name: null,
    symbol: null,
  };
}

async function findLookalikes(
  mint: string,
  name: string | null,
  symbol: string | null,
  ownId: string | null,
): Promise<{ state: DataState | "no_name"; items: Lookalike[] }> {
  if (!name && !symbol) return { state: "no_name", items: [] };
  const queries = [symbol, name && (!symbol || !sameText(name, symbol)) ? name : null].filter(
    (query): query is string => Boolean(query),
  );
  const searches = await Promise.all(queries.map((query) => fetchSearch(query)));
  if (searches.some((result) => !result.ok && result.error === "rate")) return { state: "rate", items: [] };
  const okSearches = searches.filter((result): result is CgResult<SearchHit[]> & { ok: true } => result.ok);
  if (okSearches.length === 0) return { state: "error", items: [] };

  const seen = new Set<string>();
  const candidates = okSearches
    .flatMap((result) => result.data)
    .filter((hit) => {
      if (seen.has(hit.id)) return false;
      seen.add(hit.id);
      if (ownId && hit.id === ownId) return false;
      const symbolMatch = symbol ? sameText(hit.symbol, symbol) : false;
      const nameMatch = name ? sameText(hit.name, name) : false;
      return symbolMatch || nameMatch;
    })
    .sort((a, b) => {
      if (a.rank === null && b.rank === null) return a.id.localeCompare(b.id);
      if (a.rank === null) return 1;
      if (b.rank === null) return -1;
      return a.rank - b.rank;
    })
    .slice(0, 4);

  const searchFailed = searches.some((result) => !result.ok);
  if (candidates.length === 0) return { state: searchFailed ? "error" : "ok", items: [] };
  const coins = await Promise.all(candidates.map((hit) => fetchCoin(hit.id)));
  if (coins.every((result) => !result.ok)) {
    return { state: coins.some((result) => !result.ok && result.error === "rate") ? "rate" : "error", items: [] };
  }

  const items: Lookalike[] = [];
  for (const coin of coins) {
    if (!coin.ok || !coin.data.solana || coin.data.solana === mint || !isMintAddress(coin.data.solana)) continue;
    items.push({
      coinId: coin.data.id,
      name: coin.data.name || "Not available",
      symbol: coin.data.symbol || "",
      contract: coin.data.solana,
      coinUrl: coinGeckoCoin(coin.data.id).href,
      solscanUrl: solscanToken(coin.data.solana).href,
      marketCap: candidates.find((hit) => hit.id === coin.data.id)?.marketCap ?? null,
    });
  }
  if (items.length === 0) {
    if (coins.some((result) => !result.ok && result.error === "rate")) return { state: "rate", items };
    if (searchFailed || coins.some((result) => !result.ok)) return { state: "error", items };
  }
  return { state: "ok", items };
}

async function assemble(mint: string, options: ReportOptions): Promise<Report> {
  const keyConfigured = hasCoinGeckoKey();
  const quick = Boolean(options.quick);
  const useHint = quick && options.poolHint;
  const [chain, tokenResult, infoResult, poolsResult, holderRaw] = await Promise.all([
    loadChain(mint).catch(() => failedChain()),
    keyConfigured
      ? fetchToken(mint).catch(() => ({ ok: false as const, error: "failed" as const }))
      : Promise.resolve({ ok: false as const, error: "no_key" as const }),
    keyConfigured
      ? fetchInfo(mint).catch(() => ({ ok: false as const, error: "failed" as const }))
      : Promise.resolve({ ok: false as const, error: "no_key" as const }),
    keyConfigured && !useHint
      ? fetchPools(mint).catch(() => ({ ok: false as const, error: "failed" as const }))
      : Promise.resolve(null),
    quick ? Promise.resolve(emptyHolders("unavailable")) : loadHolders(mint).catch(() => emptyHolders("unavailable")),
  ]);

  const info: InfoView | null = infoResult.ok ? infoResult.data : null;
  const token: TokenCore | null = tokenResult.ok ? tokenResult.data : null;
  const infoState = infoResult.ok ? "ok" : stateFromError(infoResult.error);
  const tokenState = tokenResult.ok ? "ok" : stateFromError(tokenResult.error);

  let pools: PoolView[] | null = null;
  let poolState: CheckFacts["poolState"] = "error";
  if (useHint && options.poolHint) {
    pools = [
      {
        address: options.poolHint.address,
        name: options.poolHint.name,
        reserveUsd: options.poolHint.reserveUsd,
        volume24hUsd: options.poolHint.volume24hUsd,
        dex: options.poolHint.dex,
        priceUsd: null,
        baseMint: mint,
        createdAt: options.poolHint.createdAt ?? null,
        buys24h: null,
        sells24h: null,
        buyers24h: null,
        sellers24h: null,
      },
    ];
    poolState = "quick";
  } else if (!poolsResult) {
    poolState = "no_key";
  } else if (poolsResult.ok) {
    pools = poolsResult.data;
    poolState = "ok";
  } else if (poolsResult.error === "not_found") {
    pools = [];
    poolState = "ok";
  } else {
    poolState = stateFromError(poolsResult.error);
  }

  const name = info?.name ?? token?.name ?? chain.name;
  const symbol = info?.symbol ?? token?.symbol ?? chain.symbol;
  const ownId = info?.coinId ?? token?.coinId ?? null;

  let lookState: CheckFacts["lookState"] = "skipped";
  let lookalikes: Lookalike[] = [];
  if (!keyConfigured) lookState = "no_key";
  else if (!quick) {
    const found = await findLookalikes(mint, name, symbol, ownId);
    lookState = found.state;
    lookalikes = found.items;
  }

  const facts: CheckFacts = {
    mint,
    quick,
    keyConfigured,
    info,
    infoState,
    pools,
    poolState,
    chain,
    lookalikes,
    lookState,
    name,
    symbol,
    fdvUsd: token?.fdvUsd ?? null,
    tokenReserve: token?.totalReserveUsd ?? null,
  };
  const view = present(facts);

  const notices: string[] = [];
  if (chain.state === "not_mint") {
    notices.push("This address is not a Solana token mint.");
  } else if (chain.state === "not_found" && infoState === "missing" && tokenState === "missing") {
    notices.push("No account exists at this address, and GeckoTerminal does not list it.");
  } else if (chain.state === "not_found") {
    notices.push("No mint account was found on Solana mainnet.");
  } else if (infoState === "missing" && tokenState === "missing") {
    notices.push("GeckoTerminal does not list this mint yet. Chain checks still ran.");
  }
  if (infoState === "error" && infoResult.ok === false && infoResult.error === "unauthorized") {
    notices.push("CoinGecko rejected the API key. Check COINGECKO_DEMO_API_KEY.");
  } else if (tokenState === "error" && tokenResult.ok === false && tokenResult.error === "unauthorized") {
    notices.push("CoinGecko rejected the API key. Check COINGECKO_DEMO_API_KEY.");
  }
  if (isIssuerMint(mint)) notices.unshift(ISSUER_NOTE);
  if (infoState === "rate" || poolState === "rate" || lookState === "rate") {
    notices.push("CoinGecko is rate limited right now. Wait a minute and reload.");
  }
  if (chain.state === "rate_limited") {
    notices.push("Solana RPC is busy. Chain checks are temporarily unavailable. Reload in a moment.");
  } else if (chain.state === "rpc_failed") {
    notices.push("Solana RPC did not return the mint account.");
  }
  const classified = classifyHolders(
    holderRaw.accounts,
    holderRaw.supplyAmount,
    (pools ?? []).map((pool) => pool.address),
  );

  let priceUsd = token?.priceUsd ?? null;
  if ((priceUsd === null || priceUsd < 0) && pools) {
    const matched = pools.find((pool) => pool.baseMint === mint && pool.priceUsd !== null && pool.priceUsd >= 0);
    priceUsd = matched?.priceUsd ?? null;
  }
  if (priceUsd !== null && priceUsd < 0) priceUsd = null;

  const coinId = isCoinId(ownId) ? ownId : null;
  return shell(mint, keyConfigured, {
    partial: view.partial,
    notices,
    name,
    symbol,
    image: info?.image ?? token?.image ?? null,
    priceUsd,
    description: info?.description ?? null,
    websites: info?.websites ?? [],
    twitter: info?.twitter ?? null,
    telegram: info?.telegram ?? null,
    discord: info?.discord ?? null,
    coinId,
    coinUrl: coinId ? coinGeckoCoin(coinId).href : null,
    checks: view.checks,
    gates: view.gates,
    glance: view.glance,
    safetyLabel: view.safetyLabel,
    safetyTone: view.safetyTone,
    risk: view.risk,
    verified: view.verified,
    worst: view.worst,
    decisions: view.decisions,
    lookalikes,
    holderState: holderRaw.state,
    holderRows: classified.rows,
    holderFlagPct: classified.flagPct,
    score: view.score,
    verdict: view.verdict,
    hero: view.hero,
    earned: view.earned,
    possible: view.possible,
  });
}

function ttlFor(report: Report): number {
  if (report.rateLimited || !report.keyConfigured) return report.keyConfigured ? 0 : 15_000;
  const shaky = report.notices.some(
    (notice) =>
      notice.includes("rate limited") ||
      notice.includes("rejected") ||
      notice.includes("did not return") ||
      notice.includes("busy"),
  );
  return shaky ? 20_000 : REPORT_TTL_MS;
}

export function buildReport(mint: string, options: ReportOptions = {}): Promise<Report> {
  const quick = Boolean(options.quick);
  const hint = options.poolHint?.address ?? "";
  const cacheKey = `report:v3:${quick ? "q" : "f"}:${mint}:${hint}`;
  const hit = cacheGet<Report>(cacheKey);
  if (hit) return Promise.resolve(hit);
  return singleFlight(cacheKey, async () => {
    const again = cacheGet<Report>(cacheKey);
    if (again) return again;
    if (options.countSlot !== false && !takeReportSlot(options.ip || "shared")) {
      return shell(mint, hasCoinGeckoKey(), {
        rateLimited: true,
        notices: [BUSY],
      });
    }
    try {
      const report = await assemble(mint, options);
      cacheSet(cacheKey, report, ttlFor(report));
      return report;
    } catch {
      return shell(mint, hasCoinGeckoKey(), {
        notices: ["Temporarily unavailable. Try again in a moment."],
      });
    }
  });
}
