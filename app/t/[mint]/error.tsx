"use client";

export default function ReportError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="stack">
      <h1>Report failed</h1>
      <p>The report could not be built. Try again in a minute.</p>
      <button type="button" onClick={() => reset()}>
        Try again
      </button>
    </div>
  );
}
