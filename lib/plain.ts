import type { Check, Report, Status } from "./types";

const PRIORITY = [
  "honeypot",
  "mint",
  "freeze",
  "extensions",
  "liquidity",
  "holders",
  "metadata",
  "gt",
  "profile",
  "lookalikes",
];

const CLAUSE: Record<string, string> = {
  mint: "someone can still create more of this token",
  freeze: "someone can still lock wallets so they cannot send",
  metadata: "the team can still change the token's name and logo",
  extensions: "extra rules can block sends or move tokens",
  holders: "a few wallets hold most of the supply",
  liquidity: "the main pool is thin or less than a day old",
  gt: "the public trust score is low",
  profile: "the public profile is missing details",
  honeypot: "buyers may be unable to sell",
  lookalikes: "other coins use the same name or symbol",
};

export const CHECK_GUIDE: Record<string, { means: string; tip: string }> = {
  mint: {
    means: "This asks whether anyone can still create more tokens. If they can, everyone else's share gets smaller.",
    tip: "Mint authority is the permission to create more of this token.",
  },
  freeze: {
    means: "This asks whether anyone can freeze a wallet so it cannot send the token.",
    tip: "Freeze authority is the permission to stop a wallet from sending.",
  },
  metadata: {
    means: "This asks whether the name, symbol, and logo can still be changed after you have seen them.",
    tip: "Mutable metadata means the name, symbol, and logo can still be edited.",
  },
  extensions: {
    means: "This asks whether extra rules could block a send, take a fee, or move tokens without the holder.",
    tip: "Extensions are extra rules written into the token itself.",
  },
  holders: {
    means: "This asks whether a few wallets own so much of the supply that they can move the price.",
    tip: "Holder concentration is how much of the supply the biggest wallets control.",
  },
  liquidity: {
    means: "This asks whether there is enough money in the trading pools to buy or sell without a wild price jump.",
    tip: "Liquidity is the money sitting in trading pools so people can buy and sell.",
  },
  gt: {
    means: "This is an outside trust score. Lower numbers mean weaker trading, pool, or profile signals.",
    tip: "GeckoTerminal score is that site's own trust number from 0 to 100.",
  },
  profile: {
    means: "This asks whether a newcomer can find a website, social links, a description, and a logo.",
    tip: "The profile is the public description, logo, website, and social links.",
  },
  honeypot: {
    means: "This asks whether people might buy and then get stuck, unable to sell.",
    tip: "A honeypot is a token that can be bought but is hard or impossible to sell.",
  },
  lookalikes: {
    means: "This asks whether other coins use the same name or symbol, which makes it easy to buy the wrong one.",
    tip: "A lookalike is another listed coin with the same name or symbol and a different Solana token.",
  },
};

function ranked(checks: Check[], status: Status): Check[] {
  return checks
    .filter((check) => check.status === status && CLAUSE[check.id])
    .sort((a, b) => PRIORITY.indexOf(a.id) - PRIORITY.indexOf(b.id));
}

function joinTwo(checks: Check[]): string {
  const first = CLAUSE[checks[0].id];
  if (checks.length === 1) return first;
  return `${first} and ${CLAUSE[checks[1].id]}`;
}

export function verdictLabel(report: Pick<Report, "verdict" | "partial" | "rateLimited">): string {
  if (report.rateLimited) return "Busy";
  if (report.verdict) return report.verdict;
  if (report.partial) return "Partial check";
  return "Not available";
}

export function plainSummary(report: Pick<Report, "verdict" | "partial" | "checks" | "rateLimited" | "hero">): string {
  if (report.rateLimited) return "Busy right now, try again in a minute.";
  if (report.verdict === "Avoid") return "Red flag: honeypot. Buyers may not be able to sell.";
  if (report.verdict === "Red flag") return report.hero || "A deal breaker is set.";
  if (report.partial || report.verdict === null) return "Partial check. Too much is unknown for a listing verdict.";
  if (report.verdict === "Needs work") {
    const fails = ranked(report.checks, "fail");
    if (fails.length > 0) return `This needs work because ${joinTwo(fails)}.`;
    return "This needs work because the main pool is thin or less than a day old.";
  }
  if (report.verdict === "Almost there") return "Close, but a few items still need a fix.";
  if (report.verdict === "Ready") return "The public signals in this checkup look healthy.";
  return "This needs work before a listing or a buy.";
}

export function decisionLines(report: Pick<Report, "verdict" | "partial" | "checks">): {
  reviewer: string;
  team: string;
  trader: string;
} {
  if (report.verdict === "Avoid") {
    return {
      reviewer: "Do not list this token.",
      team: "Fix the honeypot flag first.",
      trader: "Do not buy. Buyers may not be able to sell.",
    };
  }
  if (report.verdict === "Red flag") {
    return {
      reviewer: "Do not list until the red flag is cleared.",
      team: "Fix the red flag first.",
      trader: "Do not treat this as safe to buy.",
    };
  }
  const fake = report.checks.some((check) => check.id === "lookalikes" && check.status === "fail");
  const firstFail = report.checks.find((check) => check.status === "fail");
  return {
    reviewer:
      report.verdict === "Ready"
        ? "Listing checks are in good shape."
        : report.verdict === "Almost there"
          ? "A few items still need review."
          : report.partial
            ? "Wait for a fuller check."
            : "Not ready to list yet.",
    team: firstFail ? `Fix ${firstFail.title} first.` : "No failed check to fix first.",
    trader: fake ? "Verify the mint, not the ticker." : "Read the checks before you buy.",
  };
}
