import { isMintAddress } from "./base58";
import { isClearedAuthority, setPubkey } from "./chain";
import { isCoinId } from "./links";
import { cleanText, httpsUrl, parseNumber, socialHandle, webUrl } from "./text";
import { MAJOR_MINTS } from "./issuers";
import type { AuthorityFlag, FieldState, FreshPool, InfoView, PoolView, ProfileFieldMap } from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function attributesOf(body: unknown): Record<string, unknown> | null {
  const root = asRecord(body);
  const data = asRecord(root?.data);
  return asRecord(data?.attributes);
}

function imageFrom(attributes: Record<string, unknown>): string | null {
  const direct = httpsUrl(attributes.image_url);
  if (direct) return direct;
  if (typeof attributes.image === "string") return httpsUrl(attributes.image);
  const image = asRecord(attributes.image);
  if (!image) return null;
  return httpsUrl(image.large) ?? httpsUrl(image.small) ?? httpsUrl(image.thumb);
}

function fieldOf(attributes: Record<string, unknown>, key: string, value: string | null): FieldState {
  if (!Object.prototype.hasOwnProperty.call(attributes, key)) return "unknown";
  return value ? "present" : "missing";
}

function profileFields(
  attributes: Record<string, unknown>,
  parsed: { image: string | null; websites: string[]; discord: string | null; telegram: string | null; twitter: string | null; description: string | null },
): ProfileFieldMap {
  const imageKnown = Object.prototype.hasOwnProperty.call(attributes, "image_url") || Object.prototype.hasOwnProperty.call(attributes, "image");
  return {
    image: imageKnown ? (parsed.image ? "present" : "missing") : "unknown",
    website: fieldOf(attributes, "websites", parsed.websites[0] ?? null),
    twitter: fieldOf(attributes, "twitter_handle", parsed.twitter),
    telegram: fieldOf(attributes, "telegram_handle", parsed.telegram),
    discord: fieldOf(attributes, "discord_url", parsed.discord),
    description: fieldOf(attributes, "description", parsed.description),
  };
}

function websitesFrom(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const url = webUrl(item);
    if (!url || out.includes(url)) continue;
    out.push(url);
    if (out.length === 4) break;
  }
  return out;
}

function authorityFromCg(value: unknown): { flag: AuthorityFlag; address: string | null } {
  if (typeof value === "boolean") return { flag: value ? "active" : "revoked", address: null };
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^(yes|true)$/i.test(trimmed)) return { flag: "active", address: null };
    if (/^(no|none|null|false)$/i.test(trimmed)) return { flag: "revoked", address: null };
  }
  if (isClearedAuthority(value)) {
    if (value == null || (typeof value === "string" && value.trim() === "")) {
      return { flag: "missing", address: null };
    }
    return { flag: "revoked", address: null };
  }
  const address = setPubkey(value);
  if (address) return { flag: "active", address };
  return { flag: "missing", address: null };
}

function honeypotFrom(value: unknown): "yes" | "no" | "unknown" {
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value !== "string") return "unknown";
  const flag = value.trim().toLowerCase();
  if (flag === "yes") return "yes";
  if (flag === "no") return "no";
  return "unknown";
}

function coinIdFrom(value: unknown): string | null {
  return typeof value === "string" && isCoinId(value) ? value : null;
}

export type TokenCore = {
  name: string | null;
  symbol: string | null;
  image: string | null;
  coinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  totalReserveUsd: number | null;
};

export function parseToken(body: unknown): TokenCore | null {
  const attributes = attributesOf(body);
  if (!attributes) return null;
  return {
    name: cleanText(attributes.name, 80),
    symbol: cleanText(attributes.symbol, 20),
    image: imageFrom(attributes),
    coinId: coinIdFrom(attributes.coingecko_coin_id),
    priceUsd: parseNumber(attributes.price_usd),
    fdvUsd: parseNumber(attributes.fdv_usd) ?? parseNumber(attributes.market_cap_usd),
    totalReserveUsd: parseNumber(attributes.total_reserve_in_usd),
  };
}

export function parseInfo(body: unknown): InfoView | null {
  const attributes = attributesOf(body);
  if (!attributes) return null;
  const holders = asRecord(attributes.holders);
  const distribution = asRecord(holders?.distribution_percentage);
  const details = asRecord(attributes.gt_score_details);
  const mint = authorityFromCg(attributes.mint_authority);
  const freeze = authorityFromCg(attributes.freeze_authority);
  const description = cleanText(attributes.description, 400);
  const image = imageFrom(attributes);
  const websites = websitesFrom(attributes.websites);
  const discord = webUrl(attributes.discord_url);
  const telegram = socialHandle(attributes.telegram_handle);
  const twitter = socialHandle(attributes.twitter_handle);
  return {
    name: cleanText(attributes.name, 80),
    symbol: cleanText(attributes.symbol, 20),
    image,
    coinId: coinIdFrom(attributes.coingecko_coin_id),
    websites,
    discord,
    telegram,
    twitter,
    description,
    fields: profileFields(attributes, { image, websites, discord, telegram, twitter, description }),
    gtScore: parseNumber(attributes.gt_score),
    gtDetails: {
      pool: parseNumber(details?.pool),
      transaction: parseNumber(details?.transaction),
      creation: parseNumber(details?.creation),
      info: parseNumber(details?.info),
      holders: parseNumber(details?.holders),
    },
    holdersCount: parseNumber(holders?.count),
    top10: parseNumber(distribution?.top_10),
    holdersUpdated: typeof holders?.last_updated === "string" ? holders.last_updated : null,
    mintAuthority: mint.flag,
    freezeAuthority: freeze.flag,
    mintAuthorityAddress: mint.address,
    freezeAuthorityAddress: freeze.address,
    honeypot: honeypotFrom(attributes.is_honeypot),
    developerAddress: setPubkey(attributes.developer_address),
    developerHolding: parseNumber(attributes.developer_holding_percentage),
  };
}

function relId(relationships: Record<string, unknown> | null, key: string): string | null {
  const rel = asRecord(relationships?.[key]);
  const data = asRecord(rel?.data);
  return typeof data?.id === "string" ? data.id : null;
}

function mintFromRelation(id: string | null): string | null {
  if (!id || !id.startsWith("solana_")) return null;
  const mint = id.slice("solana_".length);
  return isMintAddress(mint) ? mint : null;
}

function poolFromRecord(item: unknown): PoolView | null {
  const rec = asRecord(item);
  const attributes = asRecord(rec?.attributes);
  if (!attributes) return null;
  const address = typeof attributes.address === "string" ? attributes.address.trim() : "";
  if (!isMintAddress(address)) return null;
  const reserve = parseNumber(attributes.reserve_in_usd);
  const volume = asRecord(attributes.volume_usd);
  const volume24 = parseNumber(volume?.h24);
  const relationships = asRecord(rec?.relationships);
  const day = asRecord(asRecord(attributes.transactions)?.h24);
  const created = typeof attributes.pool_created_at === "string" ? attributes.pool_created_at.trim() : "";
  return {
    address,
    name: cleanText(attributes.name, 80),
    reserveUsd: reserve !== null && reserve >= 0 ? reserve : null,
    volume24hUsd: volume24 !== null && volume24 >= 0 ? volume24 : null,
    dex: cleanText(relId(relationships, "dex"), 40),
    priceUsd: parseNumber(attributes.base_token_price_usd),
    baseMint: mintFromRelation(relId(relationships, "base_token")),
    createdAt: created && !Number.isNaN(Date.parse(created)) ? created : null,
    buys24h: countField(day, "buys"),
    sells24h: countField(day, "sells"),
    buyers24h: countField(day, "buyers"),
    sellers24h: countField(day, "sellers"),
  };
}

function countField(source: Record<string, unknown> | null, key: string): number | null {
  if (!source || !Object.prototype.hasOwnProperty.call(source, key)) return null;
  const value = parseNumber(source[key]);
  if (value === null || value < 0) return null;
  return value;
}

export function parsePools(body: unknown): PoolView[] {
  const root = asRecord(body);
  const data = root?.data;
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  const pools: PoolView[] = [];
  for (const row of rows) {
    const pool = poolFromRecord(row);
    if (pool) pools.push(pool);
  }
  return pools;
}

export type SearchHit = { id: string; name: string; symbol: string; rank: number | null; marketCap: number | null };

export function parseSearch(body: unknown): SearchHit[] {
  const coins = asRecord(body)?.coins;
  if (!Array.isArray(coins)) return [];
  const out: SearchHit[] = [];
  for (const coin of coins) {
    const rec = asRecord(coin);
    if (!rec || !isCoinId(typeof rec.id === "string" ? rec.id : null)) continue;
    out.push({
      id: rec.id as string,
      name: cleanText(rec.name, 80) ?? "",
      symbol: cleanText(rec.symbol, 20) ?? "",
      rank: typeof rec.market_cap_rank === "number" ? rec.market_cap_rank : null,
      marketCap: parseNumber(rec.market_cap),
    });
  }
  return out;
}

export function parseCoinPlatform(body: unknown): { id: string; name: string; symbol: string; solana: string | null } | null {
  const rec = asRecord(body);
  if (!rec || !isCoinId(typeof rec.id === "string" ? rec.id : null)) return null;
  const platforms = asRecord(rec.platforms);
  const detail = asRecord(asRecord(rec.detail_platforms)?.solana);
  const fromPlatform = typeof platforms?.solana === "string" ? platforms.solana.trim() : "";
  const fromDetail = typeof detail?.contract_address === "string" ? detail.contract_address.trim() : "";
  const solana = isMintAddress(fromPlatform) ? fromPlatform : isMintAddress(fromDetail) ? fromDetail : null;
  return {
    id: rec.id as string,
    name: cleanText(rec.name, 80) ?? "",
    symbol: cleanText(rec.symbol, 20) ?? "",
    solana,
  };
}

function includedToken(id: string | null, included: Map<string, Record<string, unknown>>): {
  address: string;
  name: string | null;
  symbol: string | null;
  image: string | null;
} | null {
  if (!id) return null;
  const rec = included.get(id);
  const attributes = asRecord(rec?.attributes);
  const address =
    (typeof attributes?.address === "string" && isMintAddress(attributes.address) && attributes.address) ||
    mintFromRelation(id);
  if (!address) return null;
  return {
    address,
    name: cleanText(attributes?.name, 80),
    symbol: cleanText(attributes?.symbol, 20),
    image: attributes ? imageFrom(attributes) : null,
  };
}

export function parseFreshPools(body: unknown, limit = 6): FreshPool[] {
  const root = asRecord(body);
  if (!root || !Array.isArray(root.data)) return [];
  const included = new Map<string, Record<string, unknown>>();
  if (Array.isArray(root.included)) {
    for (const item of root.included) {
      const rec = asRecord(item);
      if (rec && typeof rec.id === "string") included.set(rec.id, rec);
    }
  }
  const out: FreshPool[] = [];
  const seen = new Set<string>();
  for (const item of root.data) {
    const rec = asRecord(item);
    const attributes = asRecord(rec?.attributes);
    const relationships = asRecord(rec?.relationships);
    if (!attributes) continue;
    const base = includedToken(relId(relationships, "base_token"), included);
    const quote = includedToken(relId(relationships, "quote_token"), included);
    const chosen = base && !MAJOR_MINTS.has(base.address) ? base : quote && !MAJOR_MINTS.has(quote.address) ? quote : null;
    if (!chosen || seen.has(chosen.address)) continue;
    seen.add(chosen.address);
    const reserve = parseNumber(attributes.reserve_in_usd);
    const volume = parseNumber(asRecord(attributes.volume_usd)?.h24);
    const poolAddress = typeof attributes.address === "string" ? attributes.address.trim() : "";
    out.push({
      poolAddress,
      poolName: cleanText(attributes.name, 80),
      reserveUsd: reserve !== null && reserve >= 0 ? reserve : null,
      volume24hUsd: volume !== null && volume >= 0 ? volume : null,
      dex: cleanText(relId(relationships, "dex"), 40),
      mint: chosen.address,
      name: chosen.name,
      symbol: chosen.symbol,
      image: chosen.image,
      createdAt: typeof attributes.pool_created_at === "string" ? attributes.pool_created_at : null,
    });
    if (out.length >= limit) break;
  }
  return out;
}
