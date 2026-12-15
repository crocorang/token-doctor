export type Status = "pass" | "warn" | "fail" | "unavailable";

export type Verdict = "Avoid" | "Red flag" | "Needs work" | "Almost there" | "Ready";

export type SourceLink = { label: string; href: string };

export type FieldState = "present" | "missing" | "unknown";

export type ProfileFieldMap = {
  image: FieldState;
  website: FieldState;
  twitter: FieldState;
  telegram: FieldState;
  discord: FieldState;
  description: FieldState;
};

export type ProfileChip = {
  id: keyof ProfileFieldMap;
  text: string;
  state: FieldState;
  href: string | null;
};

export type Check = {
  id: string;
  title: string;
  status: Status;
  reason: string;
  fix: string | null;
  links: SourceLink[];
  weight: number;
  source: string;
  value: string;
  chips: ProfileChip[];
};

export type GateTone = "clear" | "hit" | "unknown" | "expected";

export type Gate = {
  id: "honeypot" | "mint" | "freeze";
  title: "Honeypot" | "Mintable" | "Freezable";
  value: string;
  tone: GateTone;
  source: string;
  tip: string;
  why: string | null;
};

export type GlanceTone = "pass" | "warn" | "fail" | "unknown";

export type GlanceTile = {
  id: string;
  label: string;
  value: string;
  tone: GlanceTone;
  checkId: string | null;
  chips: ProfileChip[];
};

export type WorstIssue = {
  id: string;
  title: string;
  fix: string | null;
  status: "fail" | "warn";
  anchor: string;
};

export type RiskWord = "Low risk" | "Medium risk" | "High risk" | "Incomplete";

export type SafetyTone = "pass" | "flag" | "unknown" | "expected";

export type AuthorityFlag = "revoked" | "active" | "missing";

export type ExtensionFinding = {
  level: "warn" | "fail";
  text: string;
  fix: string;
};

export type ChainView = {
  state: "ok" | "rpc_failed" | "rate_limited" | "not_found" | "not_mint";
  program: "spl" | "token2022" | null;
  mintAuthority: AuthorityFlag;
  freezeAuthority: AuthorityFlag;
  mintAuthorityAddress: string | null;
  freezeAuthorityAddress: string | null;
  metadataStatus: Status;
  metadataReason: string;
  metadataFix: string | null;
  extensions: ExtensionFinding[];
  name: string | null;
  symbol: string | null;
};

export type InfoView = {
  name: string | null;
  symbol: string | null;
  image: string | null;
  coinId: string | null;
  websites: string[];
  discord: string | null;
  telegram: string | null;
  twitter: string | null;
  description: string | null;
  gtScore: number | null;
  gtDetails: {
    pool: number | null;
    transaction: number | null;
    creation: number | null;
    info: number | null;
    holders: number | null;
  };
  holdersCount: number | null;
  top10: number | null;
  holdersUpdated: string | null;
  mintAuthority: AuthorityFlag;
  freezeAuthority: AuthorityFlag;
  mintAuthorityAddress: string | null;
  freezeAuthorityAddress: string | null;
  honeypot: "yes" | "no" | "unknown";
  developerAddress: string | null;
  developerHolding: number | null;
  fields: ProfileFieldMap;
};

export type PoolView = {
  address: string;
  name: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  dex: string | null;
  priceUsd: number | null;
  baseMint: string | null;
  createdAt: string | null;
  buys24h: number | null;
  sells24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
};

export type HolderRowView = {
  address: string;
  pct: number | null;
  pool: boolean | null;
};

export type Lookalike = {
  coinId: string;
  name: string;
  symbol: string;
  contract: string;
  coinUrl: string;
  solscanUrl: string | null;
  marketCap: number | null;
};

export type DataState = "ok" | "missing" | "error" | "no_key" | "rate";

export type CheckFacts = {
  mint: string;
  quick: boolean;
  keyConfigured: boolean;
  info: InfoView | null;
  infoState: DataState;
  pools: PoolView[] | null;
  poolState: DataState | "quick";
  chain: ChainView;
  lookalikes: Lookalike[];
  lookState: DataState | "skipped" | "no_name";
  symbol: string | null;
  name: string | null;
  fdvUsd: number | null;
  tokenReserve: number | null;
};

export type Report = {
  mint: string;
  keyConfigured: boolean;
  rateLimited: boolean;
  partial: boolean;
  notices: string[];
  name: string | null;
  symbol: string | null;
  image: string | null;
  priceUsd: number | null;
  description: string | null;
  websites: string[];
  twitter: string | null;
  telegram: string | null;
  discord: string | null;
  coinId: string | null;
  coinUrl: string | null;
  geckoUrl: string;
  solscanUrl: string;
  checks: Check[];
  gates: Gate[];
  glance: GlanceTile[];
  safetyLabel: string;
  safetyTone: SafetyTone;
  risk: RiskWord;
  verified: number;
  worst: WorstIssue[];
  decisions: { reviewer: string; team: string; trader: string };
  lookalikes: Lookalike[];
  holderState: "ok" | "unavailable" | "rate";
  holderRows: HolderRowView[];
  holderFlagPct: number | null;
  score: number | null;
  verdict: Verdict | null;
  hero: string | null;
  earned: number;
  possible: number;
  formula: string;
  weightsLine: string;
};

export type FreshPool = {
  poolAddress: string;
  poolName: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  dex: string | null;
  mint: string;
  name: string | null;
  symbol: string | null;
  image: string | null;
  createdAt: string | null;
};
