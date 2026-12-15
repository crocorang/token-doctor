# Token Doctor

Token Doctor is a public Solana listing checkup. Paste a mint address, or a GeckoTerminal or CoinGecko token link. The report gives one score, a safety check, and a short list of what to fix.

It is listing readiness, not a buy signal.

Live:

- https://token-doctor.apps.grok.bot
- https://sennin.me/token-doctor

Signal is the default design. Paper is `?design=b`. Poster is `?design=c`.

## Run locally

```
npm install
npm run dev
```

Open http://localhost:3000.

Copy `.env.example` to `.env` and set `COINGECKO_DEMO_API_KEY`. The key stays on the server. If it is missing, market data stays unavailable and chain checks still run.

`SOLANA_RPC_URL` is optional. If it is missing, or it is not an https URL, the app uses `https://api.mainnet-beta.solana.com`.

`npm test` checks the score rules. `npm run build` then `npm start` runs the production server.

## How CoinGecko API is used

Calls use `https://api.coingecko.com/api/v3` with the header `x-cg-demo-api-key`.

- `GET /onchain/networks/solana/tokens/{mint}` for name, symbol, image, price, and the CoinGecko id
- `GET /onchain/networks/solana/tokens/{mint}/info` for the profile, GeckoTerminal score, holders, authorities, honeypot flag, and developer holding
- `GET /onchain/networks/solana/tokens/{mint}/pools` for liquidity, pool age, and 24h trading
- `GET /onchain/networks/solana/new_pools` for the new pools page
- `GET /search?query=` for lookalikes by symbol and by name
- `GET /coins/{id}` for a matching coin, with market data and tickers turned off, to compare the Solana contract

`/onchain/networks/solana/tokens/{mint}/top_holders` is not used.

Market data on this app comes from the CoinGecko API. https://www.coingecko.com/

## How Solana is used

Chain facts come from Solana JSON-RPC.

- `getAccountInfo` on the mint (`jsonParsed`) for mint authority, freeze authority, and Token-2022 extensions
- `getAccountInfo` on the Metaplex metadata account. The address is the PDA for seeds `metadata`, program `metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s`, and the mint
- `getTokenLargestAccounts` and `getTokenSupply` for the largest token accounts and their share of supply
- `getMultipleAccounts` on those accounts, when it returns, to tell a known pool vault from another wallet

## How the score works

Seven scored checks sum to 100: liquidity 30, holders 28, extensions 16, metadata 10, lookalikes 6, GeckoTerminal score 6, profile 4. Pass earns full weight, Warn earns half, and Fail earns nothing. An unknown check has no weight and is not counted as verified.

Honeypot, mint authority, and freeze authority are safety gates. They are not scored.

Red flag = score 0. Any red flag sets the score to 0. These force 0:

- honeypot detected, verdict Avoid
- mint authority still set, verdict Red flag
- freeze authority still set, verdict Red flag
- a risky Token-2022 extension (permanent delegate, transfer hook, pausable, or default frozen), verdict Red flag

Issuer-listed stablecoins (USDC, USDT, PYUSD) keep an amber "Issuer controlled" note when mint or freeze is still set. That alone does not set the score to 0.

Ready means 80 or higher, no Fail, liquidity known, and all three safety gates known. Almost there means 50 or higher with fewer than two Fails. Needs work means a thin pool, a pool under 24 hours old, a score under 50, or two or more Fails. Three or more unknown scored checks is a Partial check, unless Avoid, Red flag, or Needs work already applies.

The risk word next to the score is Low risk for Ready and Almost there, Medium risk for Needs work, Incomplete for a Partial check, and High risk for Avoid or Red flag.

The profile check lists six CoinGecko fields: logo, website, X, Telegram, Discord, and description. The tile says how many of the six are present. A field the API does not return is Unknown, not missing.

## Disclaimer

Token Doctor checks on-chain setup and market data. It does not check price, team intent, or future rugs. It is not financial advice. Listing readiness is not a buy signal. DYOR.

## Screenshots

Home:

![Token Doctor home](docs/home.png)

Jupiter report:

![Jupiter Token Doctor report](docs/jup.png)

A thin new pool (ODALL), Needs work:

![ODALL Token Doctor report](docs/odall.png)
