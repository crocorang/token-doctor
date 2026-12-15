import { isMintAddress } from "./base58";
import { coinGeckoSearch, geckoTerminalPool, geckoTerminalToken, solscanAccount, solscanToken } from "./links";
import { isIssuerMint, ISSUER_NOTE } from "./issuers";
import { countedPools, dexLabel, withPoolActivity } from "./poolFacts";
import { formatPercent, formatScore, formatTimestamp, formatUsd, shortAddr } from "./text";
import type {
  AuthorityFlag,
  Check,
  CheckFacts,
  DataState,
  Gate,
  InfoView,
  ProfileChip,
  Status,
  Verdict,
} from "./types";

export const WEIGHTS = {
  metadata: 10,
  extensions: 16,
  holders: 28,
  liquidity: 30,
  gt: 6,
  profile: 4,
  lookalikes: 6,
} as const;

export const SCORED_TOTAL = 7;

export const UNKNOWN_TEXT = "Not available from free data";

export const FORMULA =
  "Pass earns full weight, Warn earns half, and Fail earns nothing. Unknown checks have no weight. Red flag = score 0. These force 0: honeypot detected, mint authority active, freeze authority active (except issuer-listed stablecoins), and risky Token-2022 extensions (permanent delegate, transfer hook, pausable, default frozen). A honeypot is Avoid. Mint authority, freeze authority, and those extensions are Red flag. Ready means 80 or higher with no Fail, liquidity is known, and all three safety gates are known. Almost there means 50 or higher with fewer than two Fails. Needs work means a thin pool, a pool under 24 hours old, a score under 50, or two or more Fails. Three or more Unknown checks is a Partial check.";

export const WEIGHTS_LINE =
  "Weights: liquidity 30, holders 28, extensions 16, metadata 10, lookalikes 6, GeckoTerminal score 6, profile 4. Honeypot, mint authority, and freeze authority are safety gates and are not scored.";

const GT_HINTS: Record<string, string> = {
  pool: "Deepen the main pool so trades move the price less.",
  transaction: "More genuine trading activity raises the transaction sub-score.",
  creation: "This sub-score looks at pool age and how the pool was created. Normal trading over time helps.",
  info: "Complete the token profile on GeckoTerminal.",
  holders: "A wider holder base raises the holders sub-score.",
};

export type ScoreResult = {
  score: number | null;
  verdict: Verdict | null;
  partial: boolean;
  earned: number;
  possible: number;
  hero: string | null;
};

function multiplier(status: Status): number {
  if (status === "pass") return 1;
  if (status === "warn") return 0.5;
  return 0;
}

const DEAL_EXTENSION = /permanent delegate|transfer hook|pausable|transfers are paused|start frozen/i;

export function poolIsYoungReason(reason: string): boolean {
  if (/under 1 hour old/.test(reason)) return true;
  const match = reason.match(/Deepest pool is (\d+) hours? old/);
  return match !== null && Number(match[1]) < 24;
}

function blankScore(earned: number, possible: number, partial: boolean): ScoreResult {
  return { score: null, verdict: null, partial, earned, possible, hero: null };
}

function gateTone(gates: Gate[], id: Gate["id"]): Gate["tone"] {
  return gates.find((gate) => gate.id === id)?.tone ?? "unknown";
}

export function scoreChecks(checks: Check[], gates: Gate[] = []): ScoreResult {
  const known = checks.filter((check) => check.status !== "unavailable");
  const unknown = checks.length - known.length;
  const possible = known.reduce((sum, check) => sum + check.weight, 0);
  const earned = known.reduce((sum, check) => sum + check.weight * multiplier(check.status), 0);
  if (gateTone(gates, "honeypot") === "hit") {
    return {
      score: 0,
      verdict: "Avoid",
      partial: false,
      earned,
      possible,
      hero: "Red flag: honeypot. Buyers may not be able to sell.",
    };
  }
  if (gateTone(gates, "mint") === "hit") {
    return { score: 0, verdict: "Red flag", partial: false, earned, possible, hero: "Mint authority is still set." };
  }
  if (gateTone(gates, "freeze") === "hit") {
    return { score: 0, verdict: "Red flag", partial: false, earned, possible, hero: "Freeze authority is still set." };
  }
  const extension = checks.find((check) => check.id === "extensions" && check.status === "fail" && DEAL_EXTENSION.test(check.reason));
  if (extension) {
    return { score: 0, verdict: "Red flag", partial: false, earned, possible, hero: extension.reason };
  }
  if (possible === 0) return blankScore(earned, possible, true);
  const score = Math.round((earned / possible) * 100);
  const fails = known.filter((check) => check.status === "fail");
  const liquidity = checks.find((check) => check.id === "liquidity");
  const liquidityMissing = !liquidity || liquidity.status === "unavailable";
  const gatesUnknown = (["honeypot", "mint", "freeze"] as const).some((id) => gateTone(gates, id) === "unknown");
  const capped = liquidity?.status === "fail" || (liquidity ? poolIsYoungReason(liquidity.reason) : false);
  if (capped || fails.length >= 2 || score < 50) {
    return { score, verdict: "Needs work", partial: false, earned, possible, hero: null };
  }
  if (unknown >= 3 || liquidityMissing || gatesUnknown) {
    return { score, verdict: null, partial: true, earned, possible, hero: null };
  }
  if (score >= 80 && fails.length === 0) {
    return { score, verdict: "Ready", partial: false, earned, possible, hero: null };
  }
  return { score, verdict: "Almost there", partial: false, earned, possible, hero: null };
}

export function mergeAuthority(rpc: AuthorityFlag, cg: AuthorityFlag): Status {
  if (rpc === "active" && cg === "revoked") return "warn";
  if (rpc === "revoked" && cg === "active") return "warn";
  if (rpc === "active" || cg === "active") return "fail";
  if (rpc === "revoked" && (cg === "revoked" || cg === "missing")) return "pass";
  if (rpc === "missing" && cg === "revoked") return "warn";
  return "unavailable";
}

function makeCheck(
  id: string,
  title: string,
  status: Status,
  reason: string,
  fix: string | null,
  links: Check["links"],
  weight: number,
  value = "",
): Check {
  const source = id === "metadata" || id === "extensions" ? "Read live from Solana" : "CoinGecko API";
  return {
    id,
    title,
    status,
    reason,
    fix: status === "pass" ? null : fix,
    links,
    weight: status === "unavailable" ? 0 : weight,
    source,
    value: value || (status === "unavailable" ? UNKNOWN_TEXT : status === "pass" ? "Pass" : status === "warn" ? "Warn" : "Fail"),
    chips: [],
  };
}

function missingReason(state: DataState, what: string): string {
  if (state === "no_key") return `${what} was not loaded because the CoinGecko API key is not set.`;
  if (state === "rate") return `CoinGecko rate limit was reached before ${what.toLowerCase()} loaded.`;
  if (state === "missing") return `GeckoTerminal has no ${what.toLowerCase()} for this mint.`;
  return `${what} was not returned.`;
}

function authorityGate(id: "mint" | "freeze", facts: CheckFacts): Gate {
  const title: "Mintable" | "Freezable" = id === "mint" ? "Mintable" : "Freezable";
  const tip =
    id === "mint"
      ? "Mintable means someone can still create more of this token."
      : "Freezable means someone can still lock a wallet so it cannot send.";
  const rpc = id === "mint" ? facts.chain.mintAuthority : facts.chain.freezeAuthority;
  const cg = facts.info ? (id === "mint" ? facts.info.mintAuthority : facts.info.freezeAuthority) : "missing";
  const chainOk = facts.chain.state === "ok";
  const source = chainOk ? "Read live from Solana" : "CoinGecko API";
  const base = { id, title, source, tip, why: null as string | null };
  if (
    facts.chain.state === "rate_limited" ||
    facts.chain.state === "not_found" ||
    facts.chain.state === "not_mint" ||
    (!chainOk && cg === "missing")
  ) {
    return { ...base, value: UNKNOWN_TEXT, tone: "unknown" };
  }
  const status = mergeAuthority(chainOk ? rpc : "missing", cg);
  if (status === "unavailable") return { ...base, value: UNKNOWN_TEXT, tone: "unknown" };
  if ((status === "fail" || status === "warn") && isIssuerMint(facts.mint)) {
    return { ...base, value: "Issuer controlled", tone: "expected", why: ISSUER_NOTE };
  }
  if (status === "fail" || status === "warn") return { ...base, value: "Yes", tone: "hit" };
  return { ...base, value: "No", tone: "clear" };
}

function honeypotGate(facts: CheckFacts): Gate {
  const base = {
    id: "honeypot" as const,
    title: "Honeypot" as const,
    source: "CoinGecko API",
    tip: "A honeypot can be bought and then be hard or impossible to sell.",
    why: null,
  };
  const flag = facts.info?.honeypot ?? "unknown";
  if (!facts.info || facts.infoState !== "ok" || flag === "unknown") return { ...base, value: UNKNOWN_TEXT, tone: "unknown" };
  if (flag === "yes") return { ...base, value: "Yes", tone: "hit" };
  return { ...base, value: "No", tone: "clear" };
}

export function buildGates(facts: CheckFacts): Gate[] {
  return [honeypotGate(facts), authorityGate("mint", facts), authorityGate("freeze", facts)];
}

function holderCheck(facts: CheckFacts): Check {
  const links = [geckoTerminalToken(facts.mint)];
  if (!facts.info || facts.info.top10 === null) {
    const state = facts.info && facts.info.top10 === null && facts.infoState === "ok" ? "missing" : facts.infoState;
    return makeCheck(
      "holders",
      "Holder concentration",
      "unavailable",
      missingReason(state, "Holder distribution"),
      "Open the GeckoTerminal token page after holders are indexed.",
      links,
      WEIGHTS.holders,
    );
  }
  if (facts.info.developerAddress && isMintAddress(facts.info.developerAddress)) {
    links.push(solscanAccount(facts.info.developerAddress));
  }
  const dev =
    facts.info.developerHolding !== null
      ? ` Developer holding is ${formatPercent(facts.info.developerHolding)}.`
      : "";
  const count =
    facts.info.holdersCount !== null
      ? ` Holder count is ${facts.info.holdersCount.toLocaleString("en-US")}.`
      : "";
  const when = formatTimestamp(facts.info.holdersUpdated);
  const snapshot = when ? ` Snapshot ${when} UTC.` : "";
  const reason = `Top 10 wallets hold ${formatPercent(facts.info.top10)}.${dev}${count}${snapshot}`;
  const fix = "Spread supply so the top 10 wallets hold 50% or less.";
  const status: Status = facts.info.top10 > 80 ? "fail" : facts.info.top10 > 50 ? "warn" : "pass";
  return makeCheck("holders", "Holder concentration", status, reason, fix, links, WEIGHTS.holders);
}

function liquidityCheck(facts: CheckFacts): Check {
  const links = [geckoTerminalToken(facts.mint)];
  if (facts.poolState === "no_key" || facts.poolState === "rate" || facts.poolState === "error" || facts.pools === null) {
    const state: DataState = facts.poolState === "quick" ? "error" : facts.poolState;
    return makeCheck(
      "liquidity",
      "Liquidity depth",
      "unavailable",
      missingReason(state, "Liquidity data"),
      "Open the GeckoTerminal token page and check pool reserves there.",
      links,
      WEIGHTS.liquidity,
    );
  }

  const counted = countedPools(facts.mint, facts.pools);
  if (counted.length === 0 && (facts.tokenReserve === null || facts.tokenReserve <= 0)) {
    return makeCheck(
      "liquidity",
      "Liquidity depth",
      "fail",
      "No counted pool passed the spoof filter. LP lock or burn is not verified with free data.",
      "Add a real pool and deepen liquidity above 50,000 USD before chasing a listing.",
      links,
      WEIGHTS.liquidity,
    );
  }

  const poolTotal = counted.reduce((sum, pool) => sum + (pool.reserveUsd ?? 0), 0);
  const reserveCap = isIssuerMint(facts.mint) ? 100_000_000_000 : 2_000_000_000;
  const listed =
    facts.tokenReserve !== null && facts.tokenReserve > poolTotal && facts.tokenReserve <= reserveCap
      ? facts.tokenReserve
      : null;
  const total = listed ?? poolTotal;
  const deepest =
    counted.length > 0
      ? counted.reduce((best, pool) => ((pool.reserveUsd ?? 0) > (best.reserveUsd ?? 0) ? pool : best))
      : null;
  if (deepest && isMintAddress(deepest.address)) links.unshift(geckoTerminalPool(deepest.address));
  const volumeSum = counted.reduce((sum, pool) => sum + (pool.volume24hUsd ?? 0), 0);
  const volumeKnown = counted.some((pool) => pool.volume24hUsd !== null);
  const volumeText = volumeKnown ? `24h volume is ${formatUsd(volumeSum)}.` : "24h volume is not available.";
  const where = facts.poolState === "quick" ? "This new pool holds" : "Counted pools hold";
  const dex = deepest ? dexLabel(deepest.dex) : "";
  const poolName = deepest?.name ?? "the indexed reserve";
  const depth = deepest ? `Deepest pool is ${poolName}${dex ? ` on ${dex}` : ""} at ${formatUsd(deepest.reserveUsd ?? 0)}.` : "";
  let reason = `${where} ${formatUsd(total)} in total. ${depth} ${volumeText}`.replace(/\s+/g, " ").trim();
  let status: Status = "pass";
  let fix: string | null = null;
  if (total < 10_000) {
    status = "fail";
    fix = "Deepen liquidity above 50,000 USD. Under 10,000 USD fails this checkup.";
  } else if (total < 50_000) {
    status = "warn";
    fix = "Deepen liquidity above 50,000 USD in total pool reserve.";
  }
  if (facts.fdvUsd !== null && facts.fdvUsd > 0) {
    const pct = (total / facts.fdvUsd) * 100;
    const shown = pct >= 10 ? pct.toFixed(0) : pct.toFixed(2);
    reason = `${reason} Liquidity is ${shown}% of FDV.`;
    if (pct < 0.5) {
      status = "fail";
      fix = "Liquidity is under 0.5% of FDV. That is a thin exit.";
    } else if (pct < 3 && status === "pass") {
      status = "warn";
      fix = "Liquidity is under 3% of FDV.";
    }
  }
  if (total > 0 && volumeSum > total * 10) {
    if (status === "pass") status = "warn";
    reason = `${reason} 24h volume is more than 10 times liquidity, possible bot or wash volume.`;
    fix = fix ?? "Check whether the volume is real trading.";
  }
  reason = `${reason} LP lock or burn is not verified with free data.`;
  const activity = deepest
    ? withPoolActivity(status, reason, fix, deepest.createdAt, deepest, Date.now())
    : { status, reason, fix };
  return makeCheck("liquidity", "Liquidity depth", activity.status, activity.reason, activity.fix, links, WEIGHTS.liquidity);
}

function gtCheck(facts: CheckFacts): Check {
  const links = [geckoTerminalToken(facts.mint)];
  const score = facts.info?.gtScore ?? null;
  if (!facts.info || score === null) {
    const state = facts.info && score === null && facts.infoState === "ok" ? "missing" : facts.infoState;
    return makeCheck(
      "gt",
      "GeckoTerminal score",
      "unavailable",
      missingReason(state, "GeckoTerminal score"),
      "Open the GeckoTerminal token page to read the trust score.",
      links,
      WEIGHTS.gt,
    );
  }
  const details = facts.info.gtDetails;
  const parts = (["pool", "transaction", "creation", "info", "holders"] as const)
    .map((key) => {
      const value = details[key];
      return value === null ? null : `${key} ${formatScore(value)}`;
    })
    .filter((part): part is string => part !== null);
  const low = (["pool", "transaction", "creation", "info", "holders"] as const).filter((key) => {
    const value = details[key];
    return value !== null && value < 50;
  });
  const flagged = low.length === 0 ? "None under 50." : `Under 50: ${low.join(", ")}.`;
  const reason = `GeckoTerminal score is ${formatScore(score)}. Sub-scores: ${parts.length ? parts.join(", ") : "not available"}. ${flagged}`;
  const hints = low.map((key) => GT_HINTS[key]);
  let status: Status = "pass";
  if (score < 40) status = "fail";
  else if (score < 70 || low.length > 0) status = "warn";
  const fix =
    status === "fail"
      ? `Raise the weak sub-scores. ${hints.join(" ")}`.trim()
      : hints.length > 0
        ? hints.join(" ")
        : "Improve liquidity, trading quality, token info, and holder spread.";
  return makeCheck("gt", "GeckoTerminal score", status, reason, fix, links, WEIGHTS.gt);
}

const PROFILE_ROWS: Array<{
  id: ProfileChip["id"];
  label: string;
  gap: string;
  missingText: string;
  unknownText: string;
}> = [
  { id: "image", label: "Logo", gap: "logo", missingText: "No logo", unknownText: "Logo unknown" },
  { id: "website", label: "Website", gap: "Website", missingText: "No Website", unknownText: "Website unknown" },
  { id: "twitter", label: "X", gap: "X account", missingText: "No X", unknownText: "X unknown" },
  { id: "telegram", label: "Telegram", gap: "Telegram", missingText: "No Telegram", unknownText: "Telegram unknown" },
  { id: "discord", label: "Discord", gap: "Discord", missingText: "No Discord", unknownText: "Discord unknown" },
  { id: "description", label: "Description", gap: "Description", missingText: "No Description", unknownText: "Description unknown" },
];

function profileHref(id: ProfileChip["id"], info: InfoView): string | null {
  if (id === "image") return info.image;
  if (id === "website") return info.websites[0] ?? null;
  if (id === "twitter" && info.twitter) return `https://x.com/${info.twitter}`;
  if (id === "telegram" && info.telegram) return `https://t.me/${info.telegram}`;
  if (id === "discord") return info.discord;
  return null;
}

function profileCheck(facts: CheckFacts): Check {
  const links = [geckoTerminalToken(facts.mint)];
  if (!facts.info || facts.infoState !== "ok") {
    return makeCheck(
      "profile",
      "Profile completeness",
      "unavailable",
      missingReason(facts.infoState === "ok" ? "error" : facts.infoState, "Token profile"),
      "Add it on GeckoTerminal token info update.",
      links,
      WEIGHTS.profile,
    );
  }
  const info = facts.info;
  const chips: ProfileChip[] = PROFILE_ROWS.map((row) => {
    const state = info.fields[row.id];
    const href = state === "present" ? profileHref(row.id, info) : null;
    const text = state === "present" ? row.label : state === "missing" ? row.missingText : row.unknownText;
    return { id: row.id, text, state, href };
  });
  const presentCount = chips.filter((chip) => chip.state === "present").length;
  const missing = PROFILE_ROWS.filter((row) => info.fields[row.id] === "missing");
  const known = chips.some((chip) => chip.state !== "unknown");
  if (!known) {
    return {
      ...makeCheck(
        "profile",
        "Profile completeness",
        "unavailable",
        "Profile fields were not in the CoinGecko response.",
        null,
        links,
        WEIGHTS.profile,
      ),
      chips,
    };
  }
  const reason = PROFILE_ROWS.map((row) => {
    const state = info.fields[row.id];
    return `${row.label} ${state === "present" ? "present" : state === "missing" ? "missing" : "unknown"}`;
  }).join(". ") + ".";
  const fix = missing.length
    ? `Missing: ${missing.map((row) => row.gap).join(", ")}. Add them on GeckoTerminal token info update.`
    : null;
  const status: Status = missing.length ? "warn" : "pass";
  return {
    ...makeCheck("profile", "Profile completeness", status, reason, fix, links, WEIGHTS.profile, `${presentCount} of 6 present`),
    chips,
  };
}

function lookalikeCheck(facts: CheckFacts): Check {
  const query = facts.symbol || facts.name || facts.mint;
  const links = [coinGeckoSearch(query)];
  if (facts.lookState === "skipped") {
    return makeCheck(
      "lookalikes",
      "Possible lookalikes",
      "unavailable",
      "Lookalikes were not searched on this quick check.",
      "Open the full report to search lookalikes.",
      links,
      WEIGHTS.lookalikes,
      UNKNOWN_TEXT,
    );
  }
  for (const item of facts.lookalikes.slice(0, 3)) {
    links.push({ label: item.symbol || item.name || "Lookalike", href: item.coinUrl });
  }
  if (facts.lookState === "no_name") {
    return makeCheck(
      "lookalikes",
      "Possible lookalikes",
      "unavailable",
      "Name and symbol were not available, so lookalikes were not searched.",
      "Open CoinGecko search with the token name and symbol.",
      links,
      WEIGHTS.lookalikes,
    );
  }
  if (facts.lookState !== "ok") {
    return makeCheck(
      "lookalikes",
      "Possible lookalikes",
      "unavailable",
      missingReason(facts.lookState, "Lookalike search"),
      "Search the symbol on CoinGecko and compare Solana contracts.",
      links,
      WEIGHTS.lookalikes,
    );
  }
  if (facts.lookalikes.length === 0) {
    return makeCheck(
      "lookalikes",
      "Possible lookalikes",
      "pass",
      "No listed coin with the same symbol or name uses a different Solana contract.",
      null,
      links,
      WEIGHTS.lookalikes,
    );
  }
  const bigger = [...facts.lookalikes].sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))[0];
  const cap = bigger?.marketCap ?? null;
  const muchHigher =
    cap !== null && cap >= 1_000_000 && (facts.fdvUsd === null || cap >= facts.fdvUsd * 5);
  if (muchHigher && bigger && !isIssuerMint(facts.mint)) {
    const symbol = bigger.symbol || facts.symbol || "token";
    links.unshift({ label: "Listed mint", href: bigger.solscanUrl ?? bigger.coinUrl });
    return makeCheck(
      "lookalikes",
      "Possible lookalikes",
      "fail",
      `This is NOT the listed ${symbol}. The listed mint is ${shortAddr(bigger.contract)}.`,
      "Verify the mint, not the ticker.",
      links,
      WEIGHTS.lookalikes,
    );
  }
  if (isIssuerMint(facts.mint)) {
    return makeCheck(
      "lookalikes",
      "Possible lookalikes",
      "warn",
      "Other listed coins use this name. This mint is the issuer stablecoin.",
      null,
      links,
      WEIGHTS.lookalikes,
    );
  }
  const reason =
    facts.lookalikes.length === 1
      ? "1 listed coin shares this symbol or name on a different Solana contract."
      : `${facts.lookalikes.length} listed coins share this symbol or name on a different Solana contract.`;
  return makeCheck(
    "lookalikes",
    "Possible lookalikes",
    "warn",
    reason,
    "Use a distinct name and symbol, and make your official links obvious so buyers can tell you apart.",
    links,
    WEIGHTS.lookalikes,
  );
}

function metadataCheck(facts: CheckFacts): Check {
  const links = [solscanToken(facts.mint)];
  if (facts.chain.state === "rate_limited") {
    return makeCheck(
      "metadata",
      "Metadata mutability",
      "unavailable",
      "Temporarily unavailable, retry",
      "Reload this page in a moment.",
      links,
      WEIGHTS.metadata,
    );
  }
  if (facts.chain.state !== "ok") {
    return makeCheck(
      "metadata",
      "Metadata mutability",
      "unavailable",
      facts.chain.metadataReason,
      facts.chain.metadataFix,
      links,
      WEIGHTS.metadata,
    );
  }
  return makeCheck(
    "metadata",
    "Metadata mutability",
    facts.chain.metadataStatus,
    facts.chain.metadataReason,
    facts.chain.metadataFix,
    links,
    WEIGHTS.metadata,
  );
}

function extensionCheck(facts: CheckFacts): Check {
  const links = [solscanToken(facts.mint)];
  if (facts.chain.state === "rate_limited") {
    return makeCheck(
      "extensions",
      "Risky extensions",
      "unavailable",
      "Temporarily unavailable, retry",
      "Reload this page in a moment.",
      links,
      WEIGHTS.extensions,
    );
  }
  if (facts.chain.state !== "ok" || facts.chain.program === null) {
    return makeCheck(
      "extensions",
      "Risky extensions",
      "unavailable",
      facts.chain.state === "rpc_failed"
        ? "Chain data was not returned, so extensions could not be checked."
        : facts.chain.metadataReason,
      "Open the mint on Solscan and review Token-2022 extensions.",
      links,
      WEIGHTS.extensions,
    );
  }
  if (facts.chain.program === "spl") {
    return makeCheck(
      "extensions",
      "Risky extensions",
      "pass",
      "This is a classic SPL mint, so it has no Token-2022 extensions.",
      null,
      links,
      WEIGHTS.extensions,
    );
  }
  if (facts.chain.extensions.length === 0) {
    return makeCheck(
      "extensions",
      "Risky extensions",
      "pass",
      "No risky Token-2022 extensions are set.",
      null,
      links,
      WEIGHTS.extensions,
    );
  }
  const status: Status = facts.chain.extensions.some((item) => item.level === "fail") ? "fail" : "warn";
  const fixes = [...new Set(facts.chain.extensions.map((item) => item.fix))];
  return makeCheck(
    "extensions",
    "Risky extensions",
    status,
    facts.chain.extensions.map((item) => item.text).join(" "),
    fixes.join(" "),
    links,
    WEIGHTS.extensions,
  );
}

export function measureLiquidity(facts: CheckFacts): {
  state: "missing" | "empty" | "ok";
  total: number | null;
  fdvPct: number | null;
  createdAt: string | null;
} {
  if (facts.poolState === "no_key" || facts.poolState === "rate" || facts.poolState === "error" || facts.pools === null) {
    return { state: "missing", total: null, fdvPct: null, createdAt: null };
  }
  const counted = countedPools(facts.mint, facts.pools);
  if (counted.length === 0 && (facts.tokenReserve === null || facts.tokenReserve <= 0)) {
    return { state: "empty", total: null, fdvPct: null, createdAt: null };
  }
  const poolTotal = counted.reduce((sum, pool) => sum + (pool.reserveUsd ?? 0), 0);
  const reserveCap = isIssuerMint(facts.mint) ? 100_000_000_000 : 2_000_000_000;
  const listed =
    facts.tokenReserve !== null && facts.tokenReserve > poolTotal && facts.tokenReserve <= reserveCap
      ? facts.tokenReserve
      : null;
  const total = listed ?? poolTotal;
  const deepest =
    counted.length > 0
      ? counted.reduce((best, pool) => ((pool.reserveUsd ?? 0) > (best.reserveUsd ?? 0) ? pool : best))
      : null;
  const fdvPct = facts.fdvUsd !== null && facts.fdvUsd > 0 ? (total / facts.fdvUsd) * 100 : null;
  return { state: "ok", total, fdvPct, createdAt: deepest?.createdAt ?? null };
}

export function buildChecks(facts: CheckFacts): Check[] {
  return [
    liquidityCheck(facts),
    holderCheck(facts),
    extensionCheck(facts),
    metadataCheck(facts),
    lookalikeCheck(facts),
    gtCheck(facts),
    profileCheck(facts),
  ];
}

export function statusLabel(status: Status): string {
  if (status === "pass") return "Pass";
  if (status === "warn") return "Warn";
  if (status === "fail") return "Fail";
  return "Unknown";
}

export function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
