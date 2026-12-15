import { withDesign, type DesignId } from "../lib/design";

const OPTIONS: Array<{ id: DesignId; label: string }> = [
  { id: "a", label: "Signal" },
  { id: "b", label: "Paper" },
  { id: "c", label: "Poster" },
];

export function DesignSwitch({ design, path }: { design: DesignId; path: string }) {
  return (
    <nav className="design-switch" aria-label="Design options">
      {OPTIONS.map((option) => (
        <a key={option.id} href={withDesign(path, option.id, true)} aria-current={design === option.id ? "page" : undefined}>
          {option.label}
        </a>
      ))}
    </nav>
  );
}
