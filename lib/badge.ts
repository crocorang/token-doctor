import { xmlEscape } from "./text";
import type { Verdict } from "./types";

export function badgeLabel(score: number | null, verdict: Verdict | null): string {
  if (verdict === null) return score === null ? "Token Doctor | Not available" : `Token Doctor | ${score} Partial check`;
  return `Token Doctor | ${score ?? 0} ${verdict}`;
}

export function badgeSvg(input: { score: number | null; verdict: Verdict | null; right?: string }): string {
  const right =
    input.right ??
    (input.verdict === null
      ? input.score === null
        ? "Not available"
        : `${input.score} Partial check`
      : `${input.score ?? 0} ${input.verdict}`);
  const color =
    input.verdict === "Ready"
      ? "#1f8a4c"
      : input.verdict === "Almost there"
        ? "#e2b340"
        : input.verdict === "Needs work"
          ? "#d64545"
          : input.verdict === "Avoid" || input.verdict === "Red flag"
            ? "#7a1220"
            : "#5c6560";
  const ink = input.verdict === "Almost there" ? "#241c08" : "#f7fff9";
  const leftW = 118;
  const rightW = Math.max(132, right.length * 8 + 24);
  const width = leftW + rightW;
  const height = 28;
  const title = xmlEscape(`Token Doctor | ${right}`);
  const safeRight = xmlEscape(right);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">
  <title>${title}</title>
  <rect width="${width}" height="${height}" rx="6" fill="${color}"/>
  <rect width="${leftW}" height="${height}" rx="6" fill="#141816"/>
  <rect x="${leftW - 8}" width="8" height="${height}" fill="#141816"/>
  <text x="12" y="18" fill="#f3f7f4" font-family="ui-sans-serif,system-ui,sans-serif" font-size="12" font-weight="600">Token Doctor</text>
  <text x="${leftW + 12}" y="18" fill="${ink}" font-family="ui-sans-serif,system-ui,sans-serif" font-size="12" font-weight="600">${safeRight}</text>
</svg>`;
}
