"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { withDesign, type DesignId } from "../lib/design";
import { EXAMPLES } from "../lib/examples";
import { interpretInput } from "../lib/input";

export function MintForm({ initial = "", design = "a" }: { initial?: string; design?: DesignId }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = interpretInput(value);
    if (parsed.type === "bad") {
      setError(parsed.message);
      return;
    }
    if (parsed.type === "mint") {
      setError(null);
      router.push(withDesign(`/t/${parsed.mint}`, design));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/resolve?coin=${encodeURIComponent(parsed.id)}`);
      const body = (await res.json()) as { mint?: unknown; message?: unknown };
      if (!res.ok || typeof body.mint !== "string") {
        setError(
          typeof body.message === "string"
            ? body.message
            : "That CoinGecko page did not include a Solana mint.",
        );
        return;
      }
      router.push(withDesign(`/t/${body.mint}`, design));
    } catch {
      setError("The CoinGecko link could not be opened. Paste the mint address or a GeckoTerminal token link.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="mint-form" onSubmit={onSubmit}>
      <label htmlFor="mint">Solana mint or token link</label>
      <div className="mint-row">
        <input
          id="mint"
          name="mint"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Mint address or token link"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
          disabled={pending}
        />
        <button type="submit" disabled={pending}>
          {pending ? "Looking up" : "Check token"}
        </button>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      <div className="examples">
        <p>Try an example</p>
        <div className="example-row">
          {EXAMPLES.map((example) => (
            <a key={example.href} className="example" href={withDesign(example.href, design)}>
              <strong>{example.title}</strong>
              <span>{example.detail}</span>
            </a>
          ))}
        </div>
      </div>
    </form>
  );
}
