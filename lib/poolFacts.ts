import { MAJOR_MINTS } from "./issuers";
import type { PoolView, Status } from "./types";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type FlowFields = {
  buys24h: number | null;
  sells24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
};

function ageMs(createdAt: string | null, now: number): number | null {
  if (!createdAt) return null;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return null;
  const age = now - created;
  if (age < 0) return null;
  return age;
}

export function poolIsYoung(createdAt: string | null, now: number): boolean {
  const age = ageMs(createdAt, now);
  return age !== null && age < DAY_MS;
}

export function shortAge(createdAt: string | null, now: number): string | null {
  const age = ageMs(createdAt, now);
  if (age === null) return null;
  const hours = Math.floor(age / HOUR_MS);
  if (hours < 1) return "Under 1 hour";
  if (hours < 48) return hours === 1 ? "1 hour" : `${hours} hours`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day" : `${days} days`;
}

export function describeAge(createdAt: string | null, now: number): string {
  const age = ageMs(createdAt, now);
  if (age === null) return "Pool age is not available.";
  const hours = Math.floor(age / HOUR_MS);
  if (hours < 1) return "Deepest pool is under 1 hour old.";
  if (hours < 48) return hours === 1 ? "Deepest pool is 1 hour old." : `Deepest pool is ${hours} hours old.`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Deepest pool is 1 day old." : `Deepest pool is ${days} days old.`;
}

function countText(value: number | null): string {
  if (value === null) return "Not available";
  return String(Math.round(value));
}

const DEX_NAMES: Record<string, string> = {
  meteora: "Meteora",
  "meteora-dbc": "Meteora",
  raydium: "Raydium",
  "raydium-clmm": "Raydium",
  orca: "Orca",
  whirlpool: "Orca",
  "pump-fun": "Pump.fun",
  pump_fun: "Pump.fun",
};

export function dexLabel(id: string | null): string {
  if (!id) return "";
  const key = id.trim().toLowerCase();
  if (DEX_NAMES[key]) return DEX_NAMES[key];
  const word = key.split(/[-_]/)[0] ?? "";
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const ABSURD_RESERVE = 2_000_000_000;

export function countedPools(mint: string, pools: PoolView[]): PoolView[] {
  return pools.filter((pool) => {
    const reserve = pool.reserveUsd ?? 0;
    if (reserve < 0) return false;
    const volume = pool.volume24hUsd;
    // A quiet pool under $10M is still a real pool. Only a large reserve with almost no trading is a spoof.
    const absurdVolume = volume !== null && reserve >= 10_000_000 && reserve > 1000 * Math.max(volume, 1);
    const absurdSize = !MAJOR_MINTS.has(mint) && reserve > ABSURD_RESERVE;
    if (absurdVolume || absurdSize) return false;
    if (!pool.baseMint) return false;
    if (pool.baseMint === mint) return true;
    return MAJOR_MINTS.has(pool.baseMint);
  });
}

export function describeFlow(pool: FlowFields): string {
  if (pool.buys24h === null && pool.sells24h === null) return "24h buys and sells are not available.";
  return `24h buys ${countText(pool.buys24h)}, sells ${countText(pool.sells24h)}.`;
}

export function withPoolActivity(
  status: Status,
  reason: string,
  fix: string | null,
  createdAt: string | null,
  flow: FlowFields,
  now: number,
): { status: Status; reason: string; fix: string | null } {
  const nextReason = `${reason} ${describeAge(createdAt, now)} ${describeFlow(flow)}`;
  if (!poolIsYoung(createdAt, now) || status === "fail" || status === "unavailable") {
    return { status, reason: nextReason, fix };
  }
  const ageFix = "The deepest pool is under 24 hours old. Wait for a full day of trading before treating it as settled.";
  return {
    status: "warn",
    reason: nextReason,
    fix: fix ? `${fix} ${ageFix}` : ageFix,
  };
}
