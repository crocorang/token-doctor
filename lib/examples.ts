import { JUPITER_MINT } from "./links";

export { JUPITER_MINT };

// KINDLE, a pump.fun pool seen on GeckoTerminal new pools with about 1,300 USD reserve.
export const RISKY_EXAMPLE_MINT = "CKpNCtQtcQxiuZbxBG52BovGWey9JJkcaFbVGtGinDLe";

export const EXAMPLES = [
  {
    href: `/t/${JUPITER_MINT}`,
    title: "Try Jupiter",
    detail: "A large, established token. See a stronger checkup.",
  },
  {
    href: `/t/${RISKY_EXAMPLE_MINT}`,
    title: "Try a risky new token",
    detail: "KINDLE just launched. Thin trading shows up once market data loads.",
  },
] as const;
