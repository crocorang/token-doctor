import { isMintAddress } from "./base58";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

const POOL_PROGRAMS = new Set([
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P",
  "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA",
]);

export type HolderAccount = {
  address: string;
  amount: string;
  owner: string | null;
  ownerProgram: string | null;
};

export type ClassifiedHolder = {
  address: string;
  pct: number | null;
  pool: boolean | null;
};

export function percentOfSupply(amount: bigint, supply: bigint): number | null {
  if (supply <= 0n || amount < 0n) return null;
  return Number((amount * 10000n) / supply) / 100;
}

export function overTenPercent(amount: bigint, supply: bigint): boolean {
  if (supply <= 0n || amount < 0n) return false;
  return amount * 100n > supply * 10n;
}

function poolFlag(account: HolderAccount, pools: Set<string>): boolean | null {
  if (pools.has(account.address)) return true;
  if (account.owner && pools.has(account.owner)) return true;
  if (account.ownerProgram && POOL_PROGRAMS.has(account.ownerProgram)) return true;
  if (account.ownerProgram === SYSTEM_PROGRAM) return false;
  return null;
}

export function classifyHolders(
  accounts: HolderAccount[],
  supplyAmount: string | null,
  poolAddresses: string[],
): { rows: ClassifiedHolder[]; flagPct: number | null } {
  const supply = supplyAmount && /^\d+$/.test(supplyAmount) ? BigInt(supplyAmount) : null;
  const pools = new Set(poolAddresses.filter((address) => isMintAddress(address)));
  const rows: Array<ClassifiedHolder & { amount: bigint }> = [];
  for (const account of accounts.slice(0, 10)) {
    if (!isMintAddress(account.address) || !/^\d+$/.test(account.amount)) continue;
    const amount = BigInt(account.amount);
    rows.push({
      address: account.address,
      amount,
      pct: supply === null ? null : percentOfSupply(amount, supply),
      pool: poolFlag(account, pools),
    });
  }
  let largest: (typeof rows)[number] | null = null;
  for (const row of rows) {
    if (row.pool !== false) continue;
    if (!largest || row.amount > largest.amount) largest = row;
  }
  const flagPct =
    largest && supply !== null && overTenPercent(largest.amount, supply) ? largest.pct : null;
  return {
    rows: rows.map(({ address, pct, pool }) => ({ address, pct, pool })),
    flagPct,
  };
}
