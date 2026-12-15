import type { Metadata, Viewport } from "next";
import { hasCoinGeckoKey } from "../lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Token Doctor",
    template: "%s | Token Doctor",
  },
  description: "One report. Three decisions. A readiness checkup for a Solana token.",
};

export const viewport: Viewport = {
  themeColor: "#101410",
  width: "device-width",
  initialScale: 1,
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const keyReady = hasCoinGeckoKey();
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="wrap header-inner">
            <a className="brand" href="/">
              <span className="mark" aria-hidden="true" />
              Token Doctor
            </a>
            <nav>
              <a href="/">Check</a>
              <a href="/review">New pools</a>
            </nav>
          </div>
        </header>
        <p className="dyor">
          DYOR. Token Doctor shows public data and simple rules, not financial advice. Always do your own research.
        </p>
        {keyReady ? null : (
          <p className="banner">
            CoinGecko API key is not set on the server. Prices, pools, scores, holders, profiles, and lookalikes stay
            unavailable until the key is added. Chain checks still run.
          </p>
        )}
        <main className="wrap">{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <p>
              Data from <a href="https://www.coingecko.com/">CoinGecko</a> API and{" "}
              <a href="https://www.geckoterminal.com/">GeckoTerminal</a>. Not financial advice. DYOR.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
