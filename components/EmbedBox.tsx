"use client";

import { useEffect, useState } from "react";

export function EmbedBox({ mint, label }: { mint: string; label: string }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const page = origin ? `${origin}/t/${mint}` : "";
  const image = origin ? `${origin}/badge/${mint}.svg` : "";
  const markdown = page ? `[![${label}](${image})](${page})` : "";
  const html = page ? `<a href="${page}"><img src="${image}" alt="${label}" /></a>` : "";

  async function copy(value: string, which: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(which);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section className="panel">
      <h2>Badge</h2>
      <img className="badge-preview" src={`/badge/${mint}.svg`} alt={label} />
      <p>Paste this badge on a site or README. It links back to this report.</p>
      <div className="snippet">
        <div className="snippet-top">
          <span>Markdown</span>
          <button type="button" onClick={() => copy(markdown, "markdown")} disabled={!markdown}>
            {copied === "markdown" ? "Copied" : "Copy Markdown"}
          </button>
        </div>
        <pre>{markdown || "Preparing the full link."}</pre>
      </div>
      <div className="snippet">
        <div className="snippet-top">
          <span>HTML</span>
          <button type="button" onClick={() => copy(html, "html")} disabled={!html}>
            {copied === "html" ? "Copied" : "Copy HTML"}
          </button>
        </div>
        <pre>{html || "Preparing the full link."}</pre>
      </div>
      <div className="snippet-top">
        <span>Shareable page</span>
        <button type="button" onClick={() => copy(page || `/t/${mint}`, "page")}>
          {copied === "page" ? "Copied" : "Copy page link"}
        </button>
      </div>
      {copied === "failed" ? <p className="form-error">Copy failed. Select the text and copy it manually.</p> : null}
    </section>
  );
}
