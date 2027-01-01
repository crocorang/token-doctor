import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { JUPITER_MINT } from "./links";
import { interpretInput } from "./input";
import { plainSummary } from "./plain";
import { isMintAddress } from "./base58";
import { RISKY_EXAMPLE_MINT } from "./examples";
import { clientIp } from "./http";
import { classifyHolders } from "./holders";
import { metadataPda } from "./solana";
import { buildReport } from "./report";
import { parseInfo, parsePools } from "./parse";
import { countedPools, withPoolActivity } from "./poolFacts";
import { buildChecks, buildGates, scoreChecks } from "./checks";
import { present } from "./present";
import type { Gate } from "./types";
import { SOL_MINT, USDC_MINT } from "./issuers";
import type { PoolView } from "./types";
import type { ChainView, Check, CheckFacts, InfoView, Report } from "./types";
import type { Presentation } from "./present";

const root = path.resolve(import.meta.dirname, "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === ".git") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

test("copy avoids em dashes, en dashes, and double hyphens", () => {
  const files = walk(root).filter((file) => {
    if (file.endsWith(`${path.sep}logic.test.ts`)) return false;
    return file.endsWith(".ts") || file.endsWith(".tsx") || file.endsWith(".md");
  });
  const banned = "\u2013" + "\u2014";
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.equal(text.includes(banned[0]), false, file);
    assert.equal(text.includes(banned[1]), false, file);
    assert.equal(text.includes("-" + "-"), false, file);
  }
});

test("example mints are real addresses", () => {
  assert.equal(isMintAddress(JUPITER_MINT), true);
  assert.equal(isMintAddress(RISKY_EXAMPLE_MINT), true);
});

test("accepts a mint and token links", () => {
  assert.equal(interpretInput(JUPITER_MINT).type, "mint");
  const gt = interpretInput(`https://www.geckoterminal.com/solana/tokens/${JUPITER_MINT}`);
  assert.deepEqual(gt, { type: "mint", mint: JUPITER_MINT });
  const pool = interpretInput("https://www.geckoterminal.com/solana/pools/4gtBE3WQPyNCYFfCMPSr21Ro7fJHb7VKvN6K9sXB12Z8");
  assert.equal(pool.type, "bad");
  const coin = interpretInput("https://www.coingecko.com/en/coins/jupiter-exchange-solana");
  assert.deepEqual(coin, { type: "coin", id: "jupiter-exchange-solana" });
  assert.equal(interpretInput("https://example.com/solana/tokens/" + JUPITER_MINT).type, "bad");
  assert.equal(interpretInput("not a mint").type, "bad");
});

function check(id: string, status: Check["status"], reason = ""): Check {
  return { id, title: id, status, reason, fix: null, links: [], weight: 10, source: "test", value: reason || "Value", chips: [] };
}

function summary(partial: Partial<Report>): string {
  return plainSummary({
    verdict: partial.verdict ?? null,
    partial: partial.partial ?? false,
    checks: partial.checks ?? [],
    rateLimited: partial.rateLimited ?? false,
    hero: partial.hero ?? null,
  });
}

test("plain summary stays one beginner sentence", () => {
  const metadata = summary({
    verdict: "Almost there",
    checks: [check("metadata", "warn"), check("mint", "pass")],
  });
  assert.equal(metadata, "Close, but a few items still need a fix.");
  assert.equal(metadata.includes("\n"), false);

  const honeypot = summary({
    verdict: "Avoid",
    checks: [check("honeypot", "fail"), check("liquidity", "fail")],
  });
  assert.match(honeypot, /may not be able to sell/);

  const thin = summary({
    verdict: "Needs work",
    checks: [check("liquidity", "fail")],
  });
  assert.match(thin, /main pool/);

  const missing = summary({
    partial: true,
    checks: [check("metadata", "warn")],
  });
  assert.match(missing, /Partial check/);
});

const WALLET = "61aq585V8cR2sZBeawJFt2NPqmN7zDi1sws4KLs5xHXV";
const POOL = "C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg";
const SYSTEM = "11111111111111111111111111111111";

test("limiter ignores visitor supplied addresses", () => {
  const headers = {
    get(name: string) {
      if (name === "x-forwarded-for") return "1.2.3.4, 5.6.7.8";
      if (name === "x-real-ip") return "9.9.9.9";
      return null;
    },
  };
  assert.equal(clientIp(headers), "shared");
  assert.equal(clientIp(), "shared");
});

test("a very long address is rejected before decoding", () => {
  const huge = "1".repeat(20000);
  const started = Date.now();
  assert.equal(isMintAddress(huge), false);
  assert.equal(isMintAddress(`${"1".repeat(50)}`), false);
  assert.ok(Date.now() - started < 50);
});

test("metadata address matches the known Jupiter account", async () => {
  assert.equal(await metadataPda(JUPITER_MINT), "5pddDLA4taryBwRYGdtKmS9qkwssXD8vHECeNbCZnwUy");
});

test("largest non-pool account over 10 percent is flagged", () => {
  const supply = "1000";
  const quiet = classifyHolders(
    [
      { address: POOL, amount: "400", owner: POOL, ownerProgram: null },
      { address: WALLET, amount: "90", owner: WALLET, ownerProgram: SYSTEM },
    ],
    supply,
    [POOL],
  );
  assert.equal(quiet.flagPct, null);
  assert.equal(quiet.rows[0].pool, true);

  const loud = classifyHolders(
    [{ address: WALLET, amount: "110", owner: WALLET, ownerProgram: SYSTEM }],
    supply,
    [],
  );
  assert.equal(loud.flagPct, 11);
  assert.equal(loud.rows[0].pool, false);
});

test("pool response keeps only fields that exist", () => {
  const pools = parsePools({
    data: [
      {
        attributes: {
          address: POOL,
          name: "JUP / SOL",
          reserve_in_usd: "1000",
          pool_created_at: "2024-03-19T03:11:43Z",
          transactions: { h24: { buys: 7, sells: 3, buyers: 2 } },
          volume_usd: { h24: "10" },
        },
        relationships: {},
      },
    ],
  });
  assert.equal(pools[0].buys24h, 7);
  assert.equal(pools[0].sells24h, 3);
  assert.equal(pools[0].buyers24h, 2);
  assert.equal(pools[0].sellers24h, null);
  assert.equal(pools[0].createdAt, "2024-03-19T03:11:43Z");

  const bare = parsePools({
    data: [{ attributes: { address: POOL, reserve_in_usd: "5" }, relationships: {} }],
  });
  assert.equal(bare[0].createdAt, null);
  assert.equal(bare[0].buys24h, null);
});

test("a pool under 24 hours warns", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const young = withPoolActivity("pass", "Pools hold $80,000.", null, "2026-12-15T02:00:00Z", {
    buys24h: 4,
    sells24h: 1,
    buyers24h: null,
    sellers24h: null,
  }, now);
  assert.equal(young.status, "warn");
  assert.match(young.reason, /10 hours old/);
  assert.match(young.reason, /24h buys 4, sells 1/);
  assert.equal(young.reason.includes("Unique buyers"), false);

  const old = withPoolActivity("pass", "Pools hold $80,000.", null, "2024-01-01T00:00:00Z", {
    buys24h: null,
    sells24h: null,
    buyers24h: null,
    sellers24h: null,
  }, now);
  assert.equal(old.status, "pass");
  assert.match(old.reason, /not available/);
});

test("a rate limited chain check asks for a retry", () => {
  const chain: ChainView = {
    state: "rate_limited",
    program: null,
    mintAuthority: "missing",
    freezeAuthority: "missing",
    mintAuthorityAddress: null,
    freezeAuthorityAddress: null,
    metadataStatus: "unavailable",
    metadataReason: "Temporarily unavailable, retry",
    metadataFix: "Reload this page in a moment.",
    extensions: [],
    name: null,
    symbol: null,
  };
  const facts: CheckFacts = {
    mint: JUPITER_MINT,
    quick: true,
    keyConfigured: true,
    info: null,
    infoState: "error",
    pools: [],
    poolState: "ok",
    chain,
    lookalikes: [],
    lookState: "skipped",
    symbol: "JUP",
    name: "Jupiter",
    fdvUsd: null,
    tokenReserve: null,
  };
  const checks = buildChecks(facts);
  const gates = buildGates(facts);
  assert.equal(gates.find((gate) => gate.id === "mint")?.tone, "unknown");
  assert.equal(gates.find((gate) => gate.id === "freeze")?.tone, "unknown");
  for (const id of ["metadata", "extensions"]) {
    assert.equal(checks.find((item) => item.id === id)?.reason, "Temporarily unavailable, retry");
  }
  assert.equal(checks.find((item) => item.id === "liquidity")?.status, "fail");
  assert.equal(checks.length, 7);
});

function gate(id: Gate["id"], tone: Gate["tone"]): Gate {
  const title = id === "honeypot" ? "Honeypot" : id === "mint" ? "Mintable" : "Freezable";
  return { id, title, value: tone === "hit" ? "Yes" : tone === "clear" ? "No" : tone === "expected" ? "Issuer controlled" : "Not available from free data", tone, source: "test", tip: "tip", why: null };
}

test("deal breakers score zero and issuers do not", () => {
  const honeypot = scoreChecks([], [gate("honeypot", "hit"), gate("mint", "clear"), gate("freeze", "clear")]);
  assert.equal(honeypot.score, 0);
  assert.equal(honeypot.verdict, "Avoid");

  const mintFlag = scoreChecks([], [gate("honeypot", "clear"), gate("mint", "hit"), gate("freeze", "clear")]);
  assert.equal(mintFlag.score, 0);
  assert.equal(mintFlag.verdict, "Red flag");
  assert.equal(mintFlag.hero, "Mint authority is still set.");

  const hook = scoreChecks([check("extensions", "fail", "A transfer hook program is set.")], [gate("honeypot", "clear"), gate("mint", "clear"), gate("freeze", "clear")]);
  assert.equal(hook.score, 0);
  assert.equal(hook.verdict, "Red flag");

  const issuer = scoreChecks(
    [check("liquidity", "pass", "Counted pools hold enough.")],
    [gate("honeypot", "clear"), gate("mint", "expected"), gate("freeze", "expected")],
  );
  assert.notEqual(issuer.verdict, "Red flag");
  assert.notEqual(issuer.verdict, "Avoid");
  assert.notEqual(issuer.score, 0);
});

test("a young pool and three unknown checks follow the verdict order", () => {
  const young = scoreChecks([
    check("liquidity", "warn", "Deepest pool is 3 hours old."),
    check("mint", "pass"),
    check("freeze", "pass"),
  ]);
  assert.equal(young.verdict, "Needs work");

  const partial = scoreChecks([
    check("holders", "unavailable"),
    check("gt", "unavailable"),
    check("profile", "unavailable"),
    check("mint", "pass"),
    check("freeze", "pass"),
    check("liquidity", "pass"),
  ]);
  assert.equal(partial.partial, true);
  assert.equal(partial.verdict, null);
});

test("yes from GeckoTerminal means the authority is still set", () => {
  const info = parseInfo({
    data: { attributes: { mint_authority: "yes", freeze_authority: "no" } },
  });
  assert.equal(info?.mintAuthority, "active");
  assert.equal(info?.freezeAuthority, "revoked");
});

test("spoofed quote pools are not counted as liquidity", () => {
  const row = (address: string, baseMint: string | null, reserveUsd: number, volume24hUsd: number): PoolView => ({
    address,
    name: null,
    reserveUsd,
    volume24hUsd,
    dex: "meteora-dbc",
    priceUsd: null,
    baseMint,
    createdAt: null,
    buys24h: null,
    sells24h: null,
    buyers24h: null,
    sellers24h: null,
  });
  const kept = countedPools(USDC_MINT, [
    row(POOL, SYSTEM, 10_000_000_000, 12),
    row(WALLET, SOL_MINT, 14_000_000, 70_000_000),
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].baseMint, SOL_MINT);

  const jup = countedPools(JUPITER_MINT, [row(POOL, JUPITER_MINT, 5_000_000_000, 100)]);
  assert.equal(jup.length, 0);

  const quiet = countedPools(JUPITER_MINT, [
    row(POOL, JUPITER_MINT, 1, 274),
    row(WALLET, JUPITER_MINT, 39_000, 10),
  ]);
  assert.equal(quiet.length, 2);
  assert.equal(quiet.reduce((sum, pool) => sum + (pool.reserveUsd ?? 0), 0), 39_001);

  const mains = countedPools(JUPITER_MINT, [
    row(POOL, JUPITER_MINT, 1_265_432, 1_281_045),
    row(WALLET, JUPITER_MINT, 389_126, 1_656_127),
    row("C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg", "METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL", 102_392, 27_862),
  ]);
  assert.equal(mains.length, 2);
  assert.ok(mains.every((pool) => pool.baseMint === JUPITER_MINT));
  assert.ok(mains.reduce((sum, pool) => sum + (pool.reserveUsd ?? 0), 0) > 1_600_000);
});

function sampleInfo(patch: Partial<InfoView> = {}): InfoView {
  return {
    name: "Sample",
    symbol: "SAM",
    image: "https://example.com/a.png",
    coinId: "sample",
    websites: ["https://example.com"],
    discord: "https://discord.com/invite/sample",
    telegram: "sample",
    twitter: "sample",
    description: "A sample token for tests.",
    gtScore: 80,
    gtDetails: { pool: 80, transaction: 80, creation: 80, info: 80, holders: 80 },
    holdersCount: 1000,
    top10: 10,
    holdersUpdated: null,
    mintAuthority: "revoked",
    freezeAuthority: "revoked",
    mintAuthorityAddress: null,
    freezeAuthorityAddress: null,
    honeypot: "no",
    developerAddress: null,
    developerHolding: 0,
    fields: {
      image: "present",
      website: "present",
      twitter: "present",
      telegram: "present",
      discord: "present",
      description: "present",
    },
    ...patch,
  };
}

function sampleFacts(patch: Partial<CheckFacts> = {}): CheckFacts {
  const chain: ChainView = {
    state: "ok",
    program: "spl",
    mintAuthority: "revoked",
    freezeAuthority: "revoked",
    mintAuthorityAddress: null,
    freezeAuthorityAddress: null,
    metadataStatus: "pass",
    metadataReason: "Metaplex metadata is immutable. Update authority is cleared.",
    metadataFix: null,
    extensions: [],
    name: "Sample",
    symbol: "SAM",
    ...(patch.chain ?? {}),
  };
  return {
    mint: patch.mint ?? JUPITER_MINT,
    quick: false,
    keyConfigured: true,
    info: patch.info === undefined ? sampleInfo() : patch.info,
    infoState: patch.infoState ?? "ok",
    pools: patch.pools === undefined ? [{
      address: POOL,
      name: "SAM / SOL",
      reserveUsd: 200000,
      volume24hUsd: 20000,
      dex: "raydium",
      priceUsd: 1,
      baseMint: JUPITER_MINT,
      createdAt: "2020-01-01T00:00:00Z",
      buys24h: 10,
      sells24h: 8,
      buyers24h: 4,
      sellers24h: 3,
    }] : patch.pools,
    poolState: patch.poolState ?? "ok",
    chain,
    lookalikes: patch.lookalikes ?? [],
    lookState: patch.lookState ?? "ok",
    symbol: patch.symbol ?? "SAM",
    name: patch.name ?? "Sample",
    fdvUsd: patch.fdvUsd === undefined ? 1_000_000 : patch.fdvUsd,
    tokenReserve: patch.tokenReserve ?? null,
  };
}

function assertConsistent(view: Presentation) {
  const hits = view.gates.filter((item) => item.tone === "hit");
  if (hits.length > 0) {
    assert.match(view.safetyLabel, /red flag/);
    assert.ok(view.verdict === "Avoid" || view.verdict === "Red flag");
    assert.equal(view.score, 0);
    assert.equal(view.risk, "High risk");
    if (hits.some((item) => item.id === "honeypot")) assert.equal(view.verdict, "Avoid");
    else assert.equal(view.verdict, "Red flag");
  }
  if (view.safetyLabel === "No issues") {
    assert.equal(view.gates.length, 3);
    assert.ok(view.gates.every((item) => item.tone === "clear"));
  }
  assert.equal(view.checks.length, 7);
  assert.equal(view.verified, view.checks.filter((item) => item.status !== "unavailable").length);
  assert.equal(view.scoredTotal, 7);
  assert.ok(view.worst.every((item) => item.status === "fail" || item.status === "warn"));
  if (view.hero && view.checks.some((item) => item.id === "extensions" && item.reason === view.hero)) {
    assert.equal(view.worst.some((item) => item.id === "extensions"), false);
  }
  for (const tile of view.glance) {
    assert.equal(["honeypot", "mint", "freeze"].includes(tile.id), false);
    if (tile.value === "Not available from free data") {
      assert.equal(tile.tone, "unknown");
      continue;
    }
    if (!tile.checkId) continue;
    const linked = view.checks.find((item) => item.id === tile.checkId);
    assert.ok(linked);
    const expected = linked.status === "unavailable" ? "unknown" : linked.status === "pass" ? "pass" : linked.status === "warn" ? "warn" : "fail";
    assert.equal(tile.tone, expected);
  }
}

test("one result stays consistent across blocks", () => {
  const clean = present(sampleFacts());
  assertConsistent(clean);
  assert.equal(clean.verdict, "Ready");
  assert.equal(clean.risk, "Low risk");
  const profileTile = clean.glance.find((tile) => tile.id === "profile");
  assert.equal(profileTile?.value, "6 of 6 present");
  assert.equal(profileTile?.chips.length, 6);
  assert.ok(profileTile?.chips.every((chip) => chip.state === "present"));
  assert.equal(clean.checks.find((item) => item.id === "profile")?.weight, 4);
  assert.equal(clean.safetyLabel, "No issues");
  assert.equal(clean.verified, 7);
  assert.ok((clean.score ?? 0) >= 80);

  const honeypot = present(sampleFacts({ info: sampleInfo({ honeypot: "yes" }) }));
  assertConsistent(honeypot);
  assert.equal(honeypot.verdict, "Avoid");

  const minted = present(sampleFacts({
    chain: {
      state: "ok",
      program: "spl",
      mintAuthority: "active",
      freezeAuthority: "revoked",
      mintAuthorityAddress: WALLET,
      freezeAuthorityAddress: null,
      metadataStatus: "pass",
      metadataReason: "Metaplex metadata is immutable. Update authority is cleared.",
      metadataFix: null,
      extensions: [],
      name: "Sample",
      symbol: "SAM",
    },
    info: sampleInfo({ mintAuthority: "active" }),
  }));
  assertConsistent(minted);
  assert.equal(minted.verdict, "Red flag");
  assert.equal(minted.gates.find((item) => item.id === "mint")?.value, "Yes");

  const issuer = present(sampleFacts({
    mint: USDC_MINT,
    chain: {
      state: "ok",
      program: "spl",
      mintAuthority: "active",
      freezeAuthority: "active",
      mintAuthorityAddress: WALLET,
      freezeAuthorityAddress: WALLET,
      metadataStatus: "pass",
      metadataReason: "Metaplex metadata is immutable. Update authority is cleared.",
      metadataFix: null,
      extensions: [],
      name: "USD Coin",
      symbol: "USDC",
    },
    info: sampleInfo({ mintAuthority: "active", freezeAuthority: "active", honeypot: "no" }),
    pools: [{
      address: POOL,
      name: "USDC / SOL",
      reserveUsd: 200000,
      volume24hUsd: 20000,
      dex: "raydium",
      priceUsd: 1,
      baseMint: SOL_MINT,
      createdAt: "2020-01-01T00:00:00Z",
      buys24h: 10,
      sells24h: 8,
      buyers24h: 4,
      sellers24h: 3,
    }],
  }));
  assertConsistent(issuer);
  assert.notEqual(issuer.verdict, "Avoid");
  assert.notEqual(issuer.verdict, "Red flag");
  assert.notEqual(issuer.score, 0);
  assert.equal(issuer.safetyLabel, "Issuer controlled");
  assert.equal(issuer.gates.find((item) => item.id === "mint")?.value, "Issuer controlled");

  const partial = present(sampleFacts({
    info: null,
    infoState: "error",
    pools: null,
    poolState: "error",
    lookState: "error",
    chain: {
      state: "rate_limited",
      program: null,
      mintAuthority: "missing",
      freezeAuthority: "missing",
      mintAuthorityAddress: null,
      freezeAuthorityAddress: null,
      metadataStatus: "unavailable",
      metadataReason: "Temporarily unavailable, retry",
      metadataFix: "Reload this page in a moment.",
      extensions: [],
      name: null,
      symbol: null,
    },
  }));
  assertConsistent(partial);
  assert.equal(partial.partial, true);
  assert.equal(partial.verdict, null);
  assert.equal(partial.verified, 0);
  assert.equal(partial.safetyLabel, "Incomplete");
  assert.equal(partial.risk, "Incomplete");

  const young = present(sampleFacts({
    pools: [{
      address: POOL,
      name: "SAM / SOL",
      reserveUsd: 200000,
      volume24hUsd: 20000,
      dex: "raydium",
      priceUsd: 1,
      baseMint: JUPITER_MINT,
      createdAt: new Date().toISOString(),
      buys24h: 10,
      sells24h: 8,
      buyers24h: 4,
      sellers24h: 3,
    }],
  }));
  assert.equal(young.verdict, "Needs work");
  assert.equal(young.risk, "Medium risk");

  const fee = present(sampleFacts({
    chain: {
      state: "ok",
      program: "token2022",
      mintAuthority: "revoked",
      freezeAuthority: "revoked",
      mintAuthorityAddress: null,
      freezeAuthorityAddress: null,
      metadataStatus: "pass",
      metadataReason: "Metaplex metadata is immutable. Update authority is cleared.",
      metadataFix: null,
      extensions: [{
        level: "fail",
        text: "Transfer fee is 10%.",
        fix: "Set the transfer fee to zero and revoke the fee authority if listings should not take a fee.",
      }],
      name: "Sample",
      symbol: "SAM",
    },
  }));
  assert.equal(fee.verdict, "Almost there");
  assert.equal(fee.risk, "Low risk");
});

test("profile chips name each CoinGecko field", () => {
  const absent = parseInfo({
    data: {
      attributes: {
        name: "Odd",
        symbol: "ODD",
        image_url: null,
        websites: [],
        twitter_handle: null,
        description: "A note.",
      },
    },
  });
  assert.equal(absent?.fields.image, "missing");
  assert.equal(absent?.fields.website, "missing");
  assert.equal(absent?.fields.twitter, "missing");
  assert.equal(absent?.fields.telegram, "unknown");
  assert.equal(absent?.fields.discord, "unknown");
  assert.equal(absent?.fields.description, "present");

  const view = present(sampleFacts({
    info: sampleInfo({
      image: null,
      twitter: null,
      telegram: null,
      fields: {
        image: "missing",
        website: "present",
        twitter: "missing",
        telegram: "missing",
        discord: "unknown",
        description: "present",
      },
    }),
  }));
  const profile = view.checks.find((item) => item.id === "profile");
  const tile = view.glance.find((item) => item.id === "profile");
  assert.equal(profile?.value, "2 of 6 present");
  assert.equal(tile?.value, profile?.value);
  assert.equal(tile?.tone, "warn");
  assert.equal(profile?.status, "warn");
  assert.equal(profile?.fix, "Missing: logo, X account, Telegram. Add them on GeckoTerminal token info update.");
  assert.equal(profile?.chips.find((chip) => chip.id === "discord")?.text, "Discord unknown");
  assert.equal(profile?.chips.find((chip) => chip.id === "telegram")?.text, "No Telegram");
  assert.equal(profile?.chips.find((chip) => chip.id === "twitter")?.state, "missing");
  assert.equal(view.worst.find((item) => item.id === "profile")?.fix, profile?.fix);
});

test("input links ignore unrelated query values containing a percent sign", () => {
  const mint = SOL_MINT;
  assert.deepEqual(
    interpretInput(`https://www.geckoterminal.com/solana/tokens/${mint}?discount=10%25`),
    { type: "mint", mint },
  );
  assert.deepEqual(
    interpretInput("https://www.coingecko.com/en/coins/solana?q=%25"),
    { type: "coin", id: "solana" },
  );
  assert.deepEqual(
    interpretInput(`https://www.coingecko.com/en/search?address=%20${mint}`),
    { type: "mint", mint },
  );
});

test("does not pass the lookalike check after an incomplete lookup", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.COINGECKO_DEMO_API_KEY;
  const globalState = globalThis as unknown as { __tokenDoctor?: unknown };
  const originalState = globalState.__tokenDoctor;
  process.env.COINGECKO_DEMO_API_KEY = "test-key";
  try {
    const cases = [
      { mode: "complete", expected: "pass" },
      { mode: "name search fails", expected: "unavailable" },
      { mode: "symbol search fails", expected: "unavailable" },
      { mode: "coin lookup fails", expected: "unavailable" },
      { mode: "lookalike found", expected: "warn" },
    ];
    for (const { mode, expected } of cases) {
      delete globalState.__tokenDoctor;
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(String(input));
        if (url.hostname !== "api.coingecko.com") return Response.json({ result: { value: null } });
        if (url.pathname.endsWith("/pools")) return Response.json({ data: [] });
        if (url.pathname.includes("/onchain/")) {
          return Response.json({ data: { attributes: { name: "Example Token", symbol: "EXT" } } });
        }
        if (url.pathname.endsWith("/search")) {
          const query = url.searchParams.get("query");
          if (mode === "name search fails" && query === "Example Token") return new Response(null, { status: 500 });
          if (mode === "lookalike found" && query === "Example Token") return new Response(null, { status: 500 });
          if (mode === "symbol search fails" && query === "EXT") return new Response(null, { status: 500 });
          if (mode === "coin lookup fails" || mode === "lookalike found") {
            return Response.json({
              coins: [
                { id: "first-token", name: "Example Token", symbol: "EXT" },
                { id: "second-token", name: "Example Token", symbol: "EXT" },
              ],
            });
          }
          return Response.json({ coins: [] });
        }
        if (url.pathname.endsWith("/coins/first-token")) {
          if (mode === "coin lookup fails") return new Response(null, { status: 500 });
          return Response.json({ id: "first-token", name: "Example Token", symbol: "EXT", platforms: { solana: SOL_MINT } });
        }
        if (url.pathname.endsWith("/coins/second-token")) {
          return Response.json({ id: "second-token", name: "Example Token", symbol: "EXT", platforms: {} });
        }
        return new Response(null, { status: 404 });
      }) as typeof fetch;
      const report = await buildReport(JUPITER_MINT, { countSlot: false });
      const check = report.checks.find((item) => item.id === "lookalikes");
      assert.equal(check?.status, expected, mode);
      assert.equal(check?.weight, expected === "unavailable" ? 0 : 6, mode);
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.COINGECKO_DEMO_API_KEY;
    else process.env.COINGECKO_DEMO_API_KEY = originalKey;
    if (originalState === undefined) delete globalState.__tokenDoctor;
    else globalState.__tokenDoctor = originalState;
  }
});
