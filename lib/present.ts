import {
  SCORED_TOTAL,
  UNKNOWN_TEXT,
  buildChecks,
  buildGates,
  measureLiquidity,
  scoreChecks,
} from "./checks";
import { decisionLines } from "./plain";
import { shortAge } from "./poolFacts";
import { formatPercent, formatScore, formatUsd } from "./text";
import type {
  Check,
  CheckFacts,
  Gate,
  GlanceTile,
  GlanceTone,
  RiskWord,
  SafetyTone,
  Status,
  Verdict,
  WorstIssue,
} from "./types";

export type Decisions = { reviewer: string; team: string; trader: string };

export type Presentation = {
  checks: Check[];
  gates: Gate[];
  glance: GlanceTile[];
  safetyLabel: string;
  safetyTone: SafetyTone;
  score: number | null;
  verdict: Verdict | null;
  partial: boolean;
  hero: string | null;
  risk: RiskWord;
  verified: number;
  scoredTotal: number;
  worst: WorstIssue[];
  earned: number;
  possible: number;
  decisions: Decisions;
};

function decorate(checks: Check[], facts: CheckFacts): Check[] {
  const measured = measureLiquidity(facts);
  return checks.map((check) => {
    if (check.id === "holders") {
      const value = facts.info?.top10 == null ? UNKNOWN_TEXT : formatPercent(facts.info.top10);
      return { ...check, value };
    }
    if (check.id === "liquidity") {
      if (check.status === "unavailable" || measured.state === "missing") return { ...check, value: UNKNOWN_TEXT };
      if (measured.state === "empty" || measured.total == null) return { ...check, value: "No pool" };
      return { ...check, value: formatUsd(measured.total) };
    }
    if (check.id === "gt") {
      const score = facts.info?.gtScore;
      return { ...check, value: score == null || check.status === "unavailable" ? UNKNOWN_TEXT : formatScore(score) };
    }
    if (check.id === "metadata") {
      if (check.status === "unavailable") return { ...check, value: UNKNOWN_TEXT };
      if (/immutable/i.test(check.reason)) return { ...check, value: "Immutable" };
      if (/mutable/i.test(check.reason)) return { ...check, value: "Mutable" };
      return { ...check, value: "Not found" };
    }
    if (check.id === "lookalikes") {
      if (check.status === "unavailable") return { ...check, value: UNKNOWN_TEXT };
      if (check.status === "pass") return { ...check, value: "None" };
      if (check.status === "fail") return { ...check, value: "Wrong mint" };
      return { ...check, value: "Similar name" };
    }
    if (check.id === "extensions") {
      if (check.status === "unavailable") return { ...check, value: UNKNOWN_TEXT };
      if (check.status === "pass") return { ...check, value: "None" };
      return { ...check, value: "Risky" };
    }
    if (check.id === "profile") {
      if (check.status === "unavailable") return { ...check, value: UNKNOWN_TEXT };
      return check;
    }
    return check;
  });
}

function toneFrom(status: Status, value: string): GlanceTone {
  if (value === UNKNOWN_TEXT || status === "unavailable") return "unknown";
  if (status === "pass") return "pass";
  if (status === "warn") return "warn";
  return "fail";
}

function findCheck(checks: Check[], id: string): Check | undefined {
  return checks.find((check) => check.id === id);
}

function buildGlance(facts: CheckFacts, checks: Check[]): GlanceTile[] {
  const measured = measureLiquidity(facts);
  const holders = findCheck(checks, "holders");
  const liquidity = findCheck(checks, "liquidity");
  const metadata = findCheck(checks, "metadata");
  const lookalikes = findCheck(checks, "lookalikes");
  const gt = findCheck(checks, "gt");
  const topValue = holders?.value ?? UNKNOWN_TEXT;
  const count = facts.info?.holdersCount;
  const countValue = count == null ? UNKNOWN_TEXT : count.toLocaleString("en-US");
  const dev = facts.info?.developerHolding;
  const devValue = dev == null ? UNKNOWN_TEXT : formatPercent(dev);
  const liqValue = liquidity?.value ?? UNKNOWN_TEXT;
  const fdvValue =
    measured.fdvPct == null
      ? UNKNOWN_TEXT
      : `${measured.fdvPct >= 10 ? measured.fdvPct.toFixed(0) : measured.fdvPct.toFixed(2)}%`;
  const age = shortAge(measured.createdAt, Date.now());
  const ageValue = age ?? UNKNOWN_TEXT;
  const metaValue = metadata?.value ?? UNKNOWN_TEXT;
  const lookValue = lookalikes?.value ?? UNKNOWN_TEXT;
  const gtValue = gt?.value ?? UNKNOWN_TEXT;
  const profile = findCheck(checks, "profile");
  const devTone: GlanceTone = dev == null ? "unknown" : dev === 0 ? "pass" : "warn";
  return [
    { id: "top10", label: "Top 10", value: topValue, tone: holders ? toneFrom(holders.status, topValue) : "unknown", checkId: "holders", chips: [] },
    { id: "holders", label: "Holders", value: countValue, tone: holders ? toneFrom(holders.status, countValue) : "unknown", checkId: "holders", chips: [] },
    { id: "dev", label: "Dev holding", value: devValue, tone: devTone, checkId: null, chips: [] },
    { id: "liquidity", label: "Liquidity", value: liqValue, tone: liquidity ? toneFrom(liquidity.status, liqValue) : "unknown", checkId: "liquidity", chips: [] },
    { id: "fdv", label: "Liquidity/FDV", value: fdvValue, tone: liquidity ? toneFrom(liquidity.status, fdvValue) : "unknown", checkId: "liquidity", chips: [] },
    { id: "age", label: "Pool age", value: ageValue, tone: liquidity ? toneFrom(liquidity.status, ageValue) : "unknown", checkId: "liquidity", chips: [] },
    { id: "metadata", label: "Metadata", value: metaValue, tone: metadata ? toneFrom(metadata.status, metaValue) : "unknown", checkId: "metadata", chips: [] },
    { id: "lookalikes", label: "Lookalikes", value: lookValue, tone: lookalikes ? toneFrom(lookalikes.status, lookValue) : "unknown", checkId: "lookalikes", chips: [] },
    { id: "gt", label: "GeckoTerminal", value: gtValue, tone: gt ? toneFrom(gt.status, gtValue) : "unknown", checkId: "gt", chips: [] },
    {
      id: "profile",
      label: "Profile",
      value: profile?.value ?? UNKNOWN_TEXT,
      tone: profile ? toneFrom(profile.status, profile.value) : "unknown",
      checkId: "profile",
      chips: profile?.chips ?? [],
    },
  ];
}

function safetyOf(gates: Gate[]): { safetyLabel: string; safetyTone: SafetyTone } {
  const hits = gates.filter((gate) => gate.tone === "hit");
  if (hits.length === 1) return { safetyLabel: "1 red flag", safetyTone: "flag" };
  if (hits.length > 1) return { safetyLabel: `${hits.length} red flags`, safetyTone: "flag" };
  if (gates.length < 3 || gates.some((gate) => gate.tone === "unknown")) {
    return { safetyLabel: "Incomplete", safetyTone: "unknown" };
  }
  if (gates.some((gate) => gate.tone === "expected")) return { safetyLabel: "Issuer controlled", safetyTone: "expected" };
  if (gates.every((gate) => gate.tone === "clear")) return { safetyLabel: "No issues", safetyTone: "pass" };
  return { safetyLabel: "Incomplete", safetyTone: "unknown" };
}

function riskOf(verdict: Verdict | null, hits: number): RiskWord {
  if (hits > 0 || verdict === "Avoid" || verdict === "Red flag") return "High risk";
  if (verdict === "Needs work") return "Medium risk";
  if (verdict === "Almost there" || verdict === "Ready") return "Low risk";
  return "Incomplete";
}

function worstOf(checks: Check[], glance: GlanceTile[], hero: string | null, verdict: Verdict | null): WorstIssue[] {
  const heroId =
    verdict === "Red flag" && checks.some((check) => check.id === "extensions" && check.reason === hero)
      ? "extensions"
      : null;
  return checks
    .filter((check) => (check.status === "fail" || check.status === "warn") && check.id !== heroId)
    .sort((a, b) => Number(a.status !== "fail") - Number(b.status !== "fail"))
    .slice(0, 3)
    .map((check) => {
      const tile = glance.find((item) => item.checkId === check.id && item.value !== UNKNOWN_TEXT);
      const status: "fail" | "warn" = check.status === "fail" ? "fail" : "warn";
      return {
        id: check.id,
        title: check.title,
        fix: check.fix,
        status,
        anchor: tile ? `tile-${tile.id}` : `check-${check.id}`,
      };
    });
}

export function present(facts: CheckFacts): Presentation {
  const checks = decorate(buildChecks(facts), facts);
  const gates = buildGates(facts);
  const scored = scoreChecks(checks, gates);
  const glance = buildGlance(facts, checks);
  const safety = safetyOf(gates);
  const hits = gates.filter((gate) => gate.tone === "hit").length;
  const worst = worstOf(checks, glance, scored.hero, scored.verdict);
  return {
    checks,
    gates,
    glance,
    safetyLabel: safety.safetyLabel,
    safetyTone: safety.safetyTone,
    score: scored.score,
    verdict: scored.verdict,
    partial: scored.partial,
    hero: scored.hero,
    risk: riskOf(scored.verdict, hits),
    verified: checks.filter((check) => check.status !== "unavailable").length,
    scoredTotal: SCORED_TOTAL,
    worst,
    earned: scored.earned,
    possible: scored.possible,
    decisions: decisionLines({ verdict: scored.verdict, partial: scored.partial, checks }),
  };
}
