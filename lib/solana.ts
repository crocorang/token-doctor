import { isMintAddress } from "./base58";
import { cacheGet, cacheSet, singleFlight } from "./cache";
import { buildChainView } from "./chain";
import { solanaRpcUrl } from "./env";
import type { HolderAccount } from "./holders";
import { metadataPda } from "./pda";
import type { ChainView } from "./types";

export { metadataPda };
const OK_TTL_MS = 10 * 60 * 1000;
const FAIL_TTL_MS = 20 * 1000;
const RPC_TIMEOUT_MS = 4000;
const RPC_ATTEMPTS = 2;

class RpcError extends Error {
  rate: boolean;
  constructor(rate: boolean) {
    super(rate ? "rate" : "rpc");
    this.rate = rate;
  }
}

export type HolderRaw = {
  state: "ok" | "unavailable" | "rate";
  supplyAmount: string | null;
  accounts: HolderAccount[];
};

export function emptyHolders(state: HolderRaw["state"]): HolderRaw {
  return { state, supplyAmount: null, accounts: [] };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isRateError(status: number, error: unknown): boolean {
  if (status === 429) return true;
  const rec = asRecord(error);
  if (!rec) return false;
  if (rec.code === 429) return true;
  const message = typeof rec.message === "string" ? rec.message.toLowerCase() : "";
  return message.includes("too many requests") || message.includes("rate limit");
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function rpcOnce(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(solanaRpcUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as { error?: unknown; result?: unknown } | null;
  if (isRateError(res.status, body?.error)) throw new RpcError(true);
  if (!res.ok || !body || body.error) throw new RpcError(false);
  return body.result;
}

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  let last: unknown;
  for (let attempt = 1; attempt <= RPC_ATTEMPTS; attempt += 1) {
    try {
      return await rpcOnce(method, params);
    } catch (error) {
      last = error;
      if (attempt < RPC_ATTEMPTS) await wait(400);
    }
  }
  if (last instanceof RpcError) throw last;
  throw new RpcError(false);
}

function accountValue(result: unknown): Record<string, unknown> | null {
  return asRecord(asRecord(result)?.value);
}

export async function loadChain(mint: string): Promise<ChainView> {
  const cacheKey = `chain:${mint}`;
  const hit = cacheGet<ChainView>(cacheKey);
  if (hit) return hit;
  return singleFlight(cacheKey, async () => {
    const again = cacheGet<ChainView>(cacheKey);
    if (again) return again;
    let view: ChainView;
    try {
      const pda = metadataPda(mint);
      const [mintResult, metaResult] = await Promise.all([
        rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]),
        pda ? rpc("getAccountInfo", [pda, { encoding: "base64" }]) : Promise.resolve(null),
      ]);
      const mintAccount = accountValue(mintResult);
      const metaAccount = accountValue(metaResult);
      const data = asRecord(mintAccount?.data);
      const parsed = asRecord(data?.parsed);
      const info = asRecord(parsed?.info);
      let metaplex: Uint8Array | null = null;
      const raw = metaAccount?.data;
      if (Array.isArray(raw) && typeof raw[0] === "string") {
        metaplex = Buffer.from(raw[0], "base64");
      }
      view = buildChainView({
        accountFound: mintAccount !== null,
        owner: typeof mintAccount?.owner === "string" ? mintAccount.owner : null,
        parsedType: typeof parsed?.type === "string" ? parsed.type : null,
        parsedInfo: info,
        metaplex,
      });
    } catch (error) {
      const rate = error instanceof RpcError && error.rate;
      view = {
        state: rate ? "rate_limited" : "rpc_failed",
        program: null,
        mintAuthority: "missing",
        freezeAuthority: "missing",
        mintAuthorityAddress: null,
        freezeAuthorityAddress: null,
        metadataStatus: "unavailable",
        metadataReason: rate
          ? "Temporarily unavailable, retry"
          : "Chain data was not returned, so metadata could not be read.",
        metadataFix: rate ? "Reload this page in a moment." : "Open the mint on Solscan and confirm metadata there.",
        extensions: [],
        name: null,
        symbol: null,
      };
    }
    cacheSet(cacheKey, view, view.state === "ok" ? OK_TTL_MS : FAIL_TTL_MS);
    return view;
  });
}

function listValue(result: unknown): unknown[] {
  const value = asRecord(result)?.value;
  return Array.isArray(value) ? value : [];
}

function pubkey(value: unknown): string | null {
  return typeof value === "string" && isMintAddress(value) ? value : null;
}

function tokenWallet(value: unknown): string | null {
  const info = asRecord(asRecord(asRecord(asRecord(value)?.data)?.parsed)?.info);
  return pubkey(info?.owner);
}

function accountProgram(value: unknown): string | null {
  return pubkey(asRecord(value)?.owner);
}

function parseLargest(result: unknown): Array<{ address: string; amount: string }> {
  const out: Array<{ address: string; amount: string }> = [];
  for (const item of listValue(result)) {
    const rec = asRecord(item);
    const address = pubkey(rec?.address);
    const amount = typeof rec?.amount === "string" ? rec.amount : "";
    if (!address || !/^\d+$/.test(amount)) continue;
    out.push({ address, amount });
  }
  return out.slice(0, 10);
}

function parseSupply(result: unknown): string | null {
  const amount = asRecord(asRecord(result)?.value)?.amount;
  return typeof amount === "string" && /^\d+$/.test(amount) ? amount : null;
}

async function enrichOwners(accounts: Array<{ address: string; amount: string }>): Promise<HolderAccount[]> {
  const blank = accounts.map((account) => ({ ...account, owner: null, ownerProgram: null }));
  if (accounts.length === 0) return blank;
  try {
    const infos = await rpc("getMultipleAccounts", [accounts.map((account) => account.address), { encoding: "jsonParsed" }]);
    const values = listValue(infos);
    const withOwner = accounts.map((account, index) => ({
      ...account,
      owner: tokenWallet(values[index]),
      ownerProgram: null as string | null,
    }));
    const owners = [...new Set(withOwner.map((account) => account.owner).filter((owner): owner is string => Boolean(owner)))];
    if (owners.length === 0) return withOwner;
    const ownerInfos = await rpc("getMultipleAccounts", [owners, { encoding: "base64" }]);
    const ownerValues = listValue(ownerInfos);
    const programs = new Map<string, string | null>();
    owners.forEach((owner, index) => {
      programs.set(owner, accountProgram(ownerValues[index]));
    });
    return withOwner.map((account) => ({
      ...account,
      ownerProgram: account.owner ? (programs.get(account.owner) ?? null) : null,
    }));
  } catch {
    return blank;
  }
}

export async function loadHolders(mint: string): Promise<HolderRaw> {
  const cacheKey = `holders:${mint}`;
  const hit = cacheGet<HolderRaw>(cacheKey);
  if (hit) return hit;
  return singleFlight(cacheKey, async () => {
    const again = cacheGet<HolderRaw>(cacheKey);
    if (again) return again;
    const loadOnce = async (): Promise<HolderRaw> => {
      const [largest, supply] = await Promise.all([
        rpc("getTokenLargestAccounts", [mint]),
        rpc("getTokenSupply", [mint]),
      ]);
      return {
        state: "ok",
        supplyAmount: parseSupply(supply),
        accounts: await enrichOwners(parseLargest(largest)),
      };
    };
    let raw: HolderRaw;
    try {
      raw = await loadOnce();
    } catch (error) {
      await wait(700);
      try {
        raw = await loadOnce();
      } catch (again) {
        const rate = (again instanceof RpcError && again.rate) || (error instanceof RpcError && error.rate);
        raw = emptyHolders(rate ? "rate" : "unavailable");
      }
    }
    cacheSet(cacheKey, raw, raw.state === "ok" ? OK_TTL_MS : FAIL_TTL_MS);
    return raw;
  });
}
