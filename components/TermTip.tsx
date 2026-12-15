"use client";

import { useId, useState } from "react";

export function TermTip({ tip, label, icon = false }: { label: string; tip: string; icon?: boolean }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  return (
    <span className="term">
      <button
        type="button"
        className={icon ? "info icon-info" : "info"}
        aria-expanded={open}
        aria-controls={tipId}
        aria-label={icon ? `About ${label}` : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {icon ? (open ? "Hide" : "i") : open ? "Hide" : "What is this?"}
      </button>
      {open ? (
        <span className="tip" id={tipId} role="note">
          {tip}
        </span>
      ) : null}
    </span>
  );
}
