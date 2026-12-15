import { DesignSwitch } from "./DesignSwitch";
import { EmbedBox } from "./EmbedBox";
import { TermTip } from "./TermTip";
import { badgeLabel } from "../lib/badge";
import { formatPoints, statusLabel } from "../lib/checks";
import { type DesignId } from "../lib/design";
import { CHECK_GUIDE, plainSummary, verdictLabel } from "../lib/plain";
import { formatPercent, formatUsd, shortAddr } from "../lib/text";
import type { ProfileChip, Report, Status } from "../lib/types";

function siteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Website";
  }
}

function verdictClass(verdict: Report["verdict"]): string {
  if (verdict === "Ready") return "ready";
  if (verdict === "Almost there") return "almost";
  if (verdict === "Needs work") return "needs";
  if (verdict === "Avoid") return "avoid";
  if (verdict === "Red flag") return "flag";
  return "none";
}

function Mark({ kind }: { kind: "pass" | "fail" | "warn" }) {
  const label = kind === "pass" ? "Good" : kind === "warn" ? "Caution" : "Bad";
  return (
    <svg className={`mark-icon ${kind}`} viewBox="0 0 16 16" aria-label={label} role="img">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {kind === "fail" ? (
        <path d="M5 5l6 6M11 5l-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      ) : kind === "pass" ? (
        <path d="M4.5 8.2l2.2 2.2 4.8-5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      ) : (
        <path d="M8 4.5v4.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      )}
    </svg>
  );
}

function ProfileChips({ chips }: { chips: ProfileChip[] }) {
  if (chips.length === 0) return null;
  return (
    <span className="chip-row">
      {chips.map((chip) => {
        const body = (
          <>
            {chip.state === "present" ? <Mark kind="pass" /> : null}
            {chip.text}
          </>
        );
        return chip.href ? (
          <a key={chip.id} className={`mini-chip ${chip.state}`} href={chip.href} target="_blank" rel="noopener noreferrer">
            {body}
          </a>
        ) : (
          <span key={chip.id} className={`mini-chip ${chip.state}`}>
            {body}
          </span>
        );
      })}
    </span>
  );
}

function CheckCard({ check }: { check: Report["checks"][number] }) {
  const guide = CHECK_GUIDE[check.id];
  return (
    <li className="check" id={`check-${check.id}`} data-status={check.status as Status}>
      <details>
        <summary>
          <span className="check-name">{check.title}</span>
          <span className="check-value">{check.value}</span>
          <span className={`pill ${check.status}`}>{statusLabel(check.status)}</span>
        </summary>
        <div className="check-body">
          {guide ? (
            <p className="means">
              <span>What this means: </span>
              {guide.means}
            </p>
          ) : null}
          <ProfileChips chips={check.chips} />
          <p>{check.reason}</p>
          {check.status !== "pass" && check.fix ? (
            <p className="fix">
              <span>How to fix: </span>
              {check.fix}
            </p>
          ) : null}
          <p className="sources">
            <span className="muted">Weight {check.weight}</span>
            <span className="muted">{check.source}</span>
            {check.links.map((link) => (
              <a key={`${check.id}-${link.href}-${link.label}`} href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label}
              </a>
            ))}
          </p>
        </div>
      </details>
    </li>
  );
}

function pointsLine(report: Report): string {
  if (report.verdict === "Avoid" || report.verdict === "Red flag") return "Any red flag sets the score to 0.";
  if (report.score === null) return "No scored checks yet.";
  const earned = formatPoints(report.earned);
  const possible = formatPoints(report.possible);
  if (report.partial) {
    return `Earned ${earned} of ${possible} checked points, scaled to ${report.score} out of 100. This is partial, so it is not a listing verdict.`;
  }
  return `Earned ${earned} of ${possible} checked points, scaled to ${report.score} out of 100.`;
}

export function ReportView({ report, design = "a" }: { report: Report; design?: DesignId }) {
  const title = report.name ?? "Not available";
  const symbol = report.symbol ? ` (${report.symbol})` : "";
  const label = badgeLabel(report.score, report.verdict);
  const summary = plainSummary(report);
  const tone = verdictClass(report.verdict);
  const hero = report.hero || summary;
  const issuerWhy = report.gates.find((gate) => gate.why)?.why ?? null;

  return (
    <article className="stack report" data-design={design}>
      <div className="report-tools">
        <p className="back">
          <a href={design === "a" ? "/" : `/?design=${design}`}>New check</a>
          <a href="/review">New pools</a>
        </p>
        <DesignSwitch design={design} path={`/t/${report.mint}`} />
      </div>
      <section className={`score-panel ${tone}`}>
        <p className="score-kicker">Listing readiness, not a buy signal.</p>
        <div className="score-row">
          <div className="score-main">
            <p className={`verdict ${tone}`}>{verdictLabel(report)}</p>
            <p className="summary">{hero}</p>
          </div>
          <div className="score-side">
            <p className="score-kicker">Score</p>
            <p className="score-line">
              <span className="score-num">{report.score === null ? "n/a" : report.score}</span>
              <span className={`risk risk-${report.verdict === "Avoid" || report.verdict === "Red flag" ? "flag" : report.risk === "Low risk" ? "pass" : report.risk === "Medium risk" ? "warn" : report.risk === "High risk" ? "fail" : "unknown"}`}>
                {report.risk}
              </span>
            </p>
            <p className="points">Verified {report.verified} of 7 checks.</p>
            <p className="points">Red flag = score 0</p>
          </div>
        </div>
        <ul className="decisions">
          <li>Listing reviewer: {report.decisions.reviewer}</li>
          <li>Token team: {report.decisions.team}</li>
          <li>Trader: {report.decisions.trader}</li>
        </ul>
        <p className="fine">Checks on-chain setup and market data, not price, team intent or future rugs. Not financial advice.</p>
        <p className="points score-math">{pointsLine(report)}</p>
      </section>
      <details className="panel safety" open>
        <summary>
          <span>Safety check</span>
          <span className={`safety-summary tone-${report.safetyTone}`}>
            {report.safetyTone === "pass" ? <Mark kind="pass" /> : report.safetyTone === "flag" ? <Mark kind="fail" /> : null}
            {report.safetyLabel}
          </span>
        </summary>
        <ul className="safety-list">
          {report.gates.map((gate) => (
            <li key={gate.id} className={`safety-row tone-${gate.tone}`}>
              <span className="safety-name">
                {gate.title}
                <TermTip icon label={gate.title} tip={gate.tip} />
              </span>
              <span className="safety-value">
                {gate.tone === "clear" ? <Mark kind="pass" /> : gate.tone === "hit" ? <Mark kind="fail" /> : gate.tone === "expected" ? <Mark kind="warn" /> : null}
                <span>{gate.value}</span>
              </span>
              <span className="muted safety-source">{gate.source}</span>
            </li>
          ))}
        </ul>
        {issuerWhy ? <p className="safety-why">{issuerWhy}</p> : null}
      </details>
      <ul className="glance">
        {report.glance.map((tile) => (
          <li key={tile.id} id={`tile-${tile.id}`} className={`tile tone-${tile.tone}${tile.chips.length ? " tile-wide" : ""}`}>
            <span className="tile-label">{tile.label}</span>
            <span className="tile-value">
              {tile.tone === "pass" ? <Mark kind="pass" /> : tile.tone === "fail" ? <Mark kind="fail" /> : tile.tone === "warn" ? <Mark kind="warn" /> : null}
              <span>{tile.value}</span>
            </span>
            <ProfileChips chips={tile.chips} />
          </li>
        ))}
      </ul>
      {report.notices.map((notice) => (
        <p className="banner tight" key={notice}>
          {notice}
        </p>
      ))}
      <header className="token-head">
        {report.image ? (
          <img src={report.image} alt="" width={72} height={72} />
        ) : (
          <span className="token-fallback" aria-hidden="true">
            {(report.symbol || "?").slice(0, 1)}
          </span>
        )}
        <div>
          <h1>
            {title}
            {symbol}
          </h1>
          <p className="price">{report.priceUsd === null ? "Price not available" : formatUsd(report.priceUsd)}</p>
          <p className="mint-line">
            <code>{report.mint}</code>
            <span className="muted">{shortAddr(report.mint)}</span>
          </p>
          <p className="link-row">
            <a href={report.geckoUrl} target="_blank" rel="noopener noreferrer">
              GeckoTerminal
            </a>
            {report.coinUrl ? (
              <a href={report.coinUrl} target="_blank" rel="noopener noreferrer">
                CoinGecko
              </a>
            ) : (
              <span className="muted">CoinGecko coin page not available</span>
            )}
            <a href={report.solscanUrl} target="_blank" rel="noopener noreferrer">
              Solscan
            </a>
            {report.websites.map((site) => (
              <a key={site} href={site} target="_blank" rel="noopener noreferrer">
                {siteLabel(site)}
              </a>
            ))}
            {report.twitter ? (
              <a href={`https://x.com/${report.twitter}`} target="_blank" rel="noopener noreferrer">
                Twitter
              </a>
            ) : null}
            {report.telegram ? (
              <a href={`https://t.me/${report.telegram}`} target="_blank" rel="noopener noreferrer">
                Telegram
              </a>
            ) : null}
            {report.discord ? (
              <a href={report.discord} target="_blank" rel="noopener noreferrer">
                Discord
              </a>
            ) : null}
          </p>
        </div>
      </header>
      {report.description ? <p className="description">{report.description}</p> : null}

      {report.worst.length > 0 ? (
        <section className="worst" aria-label="Issues to fix">
          <h2 className="section-label">Issues to fix</h2>
          <ul className="worst-list">
            {report.worst.map((issue) => (
              <li key={issue.id}>
                <a href={`#${issue.anchor}`}>{issue.title}</a>
                <span className={`pill ${issue.status}`}>{statusLabel(issue.status)}</span>
                {issue.fix ? <p className="fix">{issue.fix}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.checks.length > 0 ? (
        <details className="check-more">
          <summary>See all checks</summary>
          <ol className="checks">
            {report.checks.map((check) => (
              <CheckCard key={check.id} check={check} />
            ))}
          </ol>
        </details>
      ) : null}

      {report.checks.length > 0 ? (
        <details className="panel">
          <summary>Largest token accounts</summary>
          <p>These are accounts, not unique people. Pools, exchanges and locks appear here, and one person can use many wallets.</p>
          {report.holderRows.length === 0 ? <p className="muted">Largest accounts could not be loaded.</p> : null}
          {report.holderFlagPct !== null ? (
            <p className="fix">
              The largest account that is not a known pool holds {formatPercent(report.holderFlagPct)} of the supply.
            </p>
          ) : null}
          {report.holderRows.length > 0 ? (
            <ol className="holder-list">
              {report.holderRows.map((row) => (
                <li key={row.address} className="holder-row">
                  <a href={`https://solscan.io/account/${row.address}`} target="_blank" rel="noopener noreferrer">
                    {shortAddr(row.address)}
                  </a>
                  <span>{row.pct === null ? "Not available" : formatPercent(row.pct)}</span>
                  {row.pool ? <span className="muted">Likely pool</span> : null}
                </li>
              ))}
            </ol>
          ) : null}
        </details>
      ) : null}

      <details className="panel">
        <summary>How the score is calculated</summary>
        <p className="formula">{report.formula}</p>
        <p className="weights">{report.weightsLine}</p>
      </details>

      {report.lookalikes.length > 0 ? (
        <details className="panel">
          <summary>Possible lookalikes</summary>
          <ul className="lookalikes">
            {report.lookalikes.map((item) => (
              <li key={item.coinId}>
                <a href={item.coinUrl} target="_blank" rel="noopener noreferrer">
                  {item.name || "Not available"} ({item.symbol || "no symbol"})
                </a>
                {item.solscanUrl ? (
                  <a href={item.solscanUrl} target="_blank" rel="noopener noreferrer">
                    Solana contract {shortAddr(item.contract)}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {report.rateLimited ? null : (
        <details className="panel">
          <summary>Share this report</summary>
          <EmbedBox mint={report.mint} label={label} />
        </details>
      )}
    </article>
  );
}
