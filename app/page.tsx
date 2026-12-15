import { DesignSwitch } from "../components/DesignSwitch";
import { MintForm } from "../components/MintForm";
import { designFrom } from "../lib/design";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ design?: string | string[] }>;
}) {
  const design = designFrom((await searchParams).design);
  return (
    <div className="stack home" data-design={design}>
      <DesignSwitch design={design} path="/" />
      <section className="hero">
        <p className="eyebrow">Solana listing checkup</p>
        <h1>One report. Three decisions.</h1>
        <p className="lede">
          Paste a mint or a token link. Public data only. Listing readiness, not a buy signal.
        </p>
        <MintForm design={design} />
        <p className="hint">
          <a href="/review">Review new pools</a>
        </p>
      </section>
      <section className="audience" aria-label="Who it is for">
        <p>
          <strong>Reviewer.</strong> List or wait.
        </p>
        <p>
          <strong>Team.</strong> Fix the first fail.
        </p>
        <p>
          <strong>Trader.</strong> Read the checks before you buy.
        </p>
      </section>
      <details className="panel">
        <summary>What the report checks</summary>
        <ul className="plain-list">
          <li>Mint authority, freeze authority, metadata, and risky Token-2022 extensions.</li>
          <li>Holders, liquidity, pool age, and 24h trading.</li>
          <li>GeckoTerminal score, profile, honeypot, and lookalikes.</li>
        </ul>
        <p className="weights">Any red flag sets the score to 0. The report page shows the full formula.</p>
      </details>
    </div>
  );
}
