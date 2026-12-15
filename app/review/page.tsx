import { verdictLabel } from "../../lib/plain";
import { loadReview } from "../../lib/review";
import { clientIp } from "../../lib/report";
import { formatTimestamp, formatUsd } from "../../lib/text";
import type { Metadata } from "next";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "New pools",
  description: "Fresh Solana pools with a quick Token Doctor score.",
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function ReviewPage() {
  let page;
  try {
    const headerList = await headers();
    page = await loadReview(clientIp(headerList));
  } catch {
    page = { notice: "Temporarily unavailable. Try again in a moment.", rows: [] };
  }
  return (
    <div className="stack">
      <h1>New pools to review</h1>
      <p className="lede">
        Fresh Solana pools from GeckoTerminal, with a quick score. Quick score skips lookalikes and uses this pool
        only. Open a token for the full report. This list is cached for about 8 minutes.
      </p>
      {page.notice ? <p className="banner tight">{page.notice}</p> : null}
      <div className="pool-list">
        {page.rows.map(({ pool, report }) => {
          const name = report.name || pool.name || "Not available";
          const symbol = report.symbol || pool.symbol;
          const created = formatTimestamp(pool.createdAt);
          return (
            <a className="pool-card" key={`${pool.poolAddress}-${pool.mint}`} href={`/t/${pool.mint}`}>
              <div className="pool-id">
                {report.image || pool.image ? (
                  <img src={report.image || pool.image || ""} alt="" width={40} height={40} />
                ) : (
                  <span className="token-fallback small" aria-hidden="true">
                    {(symbol || "?").slice(0, 1)}
                  </span>
                )}
                <div>
                  <strong>
                    {name}
                    {symbol ? ` (${symbol})` : ""}
                  </strong>
                  <span>{pool.poolName || "Pool"}</span>
                </div>
              </div>
              <p className={`pill ${report.verdict === "Ready" ? "pass" : report.verdict === "Almost there" ? "warn" : report.verdict ? "fail" : "na"}`}>
                {report.score === null ? verdictLabel(report) : `${report.score} ${verdictLabel(report)}`}
              </p>
              <p className="pool-meta">
                Reserve {pool.reserveUsd === null ? "not available" : formatUsd(pool.reserveUsd)}
                {created ? `. Listed ${created}` : ""}
              </p>
            </a>
          );
        })}
      </div>
    </div>
  );
}
