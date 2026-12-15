import { isMintAddress } from "../../../lib/base58";
import { badgeSvg } from "../../../lib/badge";
import { buildReport, clientIp } from "../../../lib/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function svgResponse(svg: string, status: number, cache: string) {
  return new Response(svg, {
    status,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": cache,
    },
  });
}

export async function GET(request: Request, context: { params: Promise<{ mint: string }> }) {
  try {
    const { mint: raw } = await context.params;
    const mint = decodeURIComponent(String(raw ?? "")).replace(/\.svg$/i, "");
    if (!isMintAddress(mint)) {
      return svgResponse(badgeSvg({ score: null, verdict: null, right: "Invalid mint" }), 400, "no-store");
    }
    const report = await buildReport(mint, { ip: clientIp(request.headers) });
    const cache = report.partial || report.rateLimited || report.score === null ? "no-store" : "public, max-age=600";
    return svgResponse(badgeSvg({ score: report.score, verdict: report.verdict }), 200, cache);
  } catch {
    return svgResponse(badgeSvg({ score: null, verdict: null }), 200, "no-store");
  }
}
