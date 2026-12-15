import { takeReportSlot } from "../../../lib/cache";
import { fetchCoin } from "../../../lib/coingecko";
import { hasCoinGeckoKey } from "../../../lib/env";
import { clientIp } from "../../../lib/http";
import { isCoinId } from "../../../lib/links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const raw = new URL(request.url).searchParams.get("coin") ?? "";
    const id = raw.length > 128 ? "" : raw.trim().toLowerCase();
    if (!isCoinId(id)) {
      return Response.json({ message: "That CoinGecko link is not a coin page." }, { status: 400 });
    }
    if (!takeReportSlot(clientIp(request.headers))) {
      return Response.json(
        { message: "Busy right now, try again in a minute." },
        { status: 429 },
      );
    }
    if (!hasCoinGeckoKey()) {
      return Response.json(
        {
          message:
            "CoinGecko links need the API key before the mint can be looked up. Paste the mint or a GeckoTerminal token link.",
        },
        { status: 503 },
      );
    }
    const coin = await fetchCoin(id);
    if (!coin.ok) {
      const message =
        coin.error === "rate"
          ? "CoinGecko is busy. Paste the mint address, or try the link again in a minute."
          : coin.error === "not_found"
            ? "CoinGecko does not list that coin."
            : "That CoinGecko page could not be read. Paste the mint address.";
      const status = coin.error === "rate" ? 429 : coin.error === "unauthorized" ? 503 : 404;
      return Response.json({ message }, { status });
    }
    if (!coin.data.solana) {
      return Response.json(
        { message: "That CoinGecko coin has no Solana mint on file. Paste the mint address." },
        { status: 404 },
      );
    }
    return Response.json({ mint: coin.data.solana });
  } catch {
    return Response.json({ message: "Temporarily unavailable. Paste the mint address." }, { status: 503 });
  }
}
