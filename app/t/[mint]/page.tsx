import { MintForm } from "../../../components/MintForm";
import { ReportView } from "../../../components/ReportView";
import { isMintAddress } from "../../../lib/base58";
import { designFrom } from "../../../lib/design";
import { plainSummary, verdictLabel } from "../../../lib/plain";
import { buildReport, clientIp } from "../../../lib/report";
import type { Metadata } from "next";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  try {
    const { mint: raw } = await params;
    const mint = decodeURIComponent(String(raw ?? "")).trim();
    if (!isMintAddress(mint)) return { title: "Check a mint" };
    const report = await buildReport(mint);
    const name = report.name ?? "Token";
    const symbol = report.symbol ? ` (${report.symbol})` : "";
    const score = report.score === null ? "n/a" : String(report.score);
    const verdict = verdictLabel(report);
    const title = `${name}${symbol} | Token Doctor score ${score}`;
    const description = `${name} checkup: ${verdict}. ${plainSummary(report)}`;
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
    const proto = headerList.get("x-forwarded-proto") ?? "https";
    const image = host ? `${proto}://${host}/badge/${mint}.svg` : `/badge/${mint}.svg`;
    const alt = `${name} Token Doctor score ${score}`;
    return {
      title: { absolute: title },
      description,
      openGraph: { title, description, images: [{ url: image, alt }] },
    };
  } catch {
    return { title: "Token report", description: "Solana token readiness checkup from Token Doctor." };
  }
}

export default async function TokenPage({
  params,
  searchParams,
}: {
  params: Promise<{ mint: string }>;
  searchParams: Promise<{ design?: string | string[] }>;
}) {
  const design = designFrom((await searchParams).design);
  try {
    const { mint: raw } = await params;
    const mint = decodeURIComponent(String(raw ?? "")).trim();
    if (!isMintAddress(mint)) {
      return (
        <div className="stack" data-design={design}>
          <h1>Check a mint</h1>
          <p className="banner tight">
            That address is not a valid Solana mint. Paste the base58 mint address and try again.
          </p>
          <MintForm design={design} />
        </div>
      );
    }
    const headerList = await headers();
    const report = await buildReport(mint, { ip: clientIp(headerList) });
    return <ReportView report={report} design={design} />;
  } catch {
    return (
      <div className="stack" data-design={design}>
        <h1>Temporarily unavailable</h1>
        <p className="banner tight">This report could not be loaded. Try again in a moment.</p>
        <MintForm design={design} />
      </div>
    );
  }
}
