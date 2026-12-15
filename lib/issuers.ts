export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
export const PYUSD_MINT = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
export const SOL_MINT = "So11111111111111111111111111111111111111112";

export const ISSUER_MINTS = new Set([USDC_MINT, USDT_MINT, PYUSD_MINT]);

export const MAJOR_MINTS = new Set([SOL_MINT, USDC_MINT, USDT_MINT, PYUSD_MINT]);

export const ISSUER_NOTE = "Issuer-controlled stablecoin. Mint and freeze authority are expected here.";

export function isIssuerMint(mint: string): boolean {
  return ISSUER_MINTS.has(mint);
}
