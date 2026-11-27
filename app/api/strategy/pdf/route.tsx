import { renderToBuffer } from "@react-pdf/renderer";
import { getBriefData } from "@/lib/pdf/brief-data";
import { BriefDocument } from "@/lib/pdf/brief";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Exactly three slides, rendered server-side from live calculations and assumptions. */
export async function GET(req: Request) {
  const data = await getBriefData();
  if (!data) return new Response("Dataset or scenario not available", { status: 503 });
  const buf = await renderToBuffer(<BriefDocument d={data} />);
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  const name = `${data.forecast.scenario.festival_name.replace(/[^\w]+/g, "-")}-growth-strategy.pdf`;
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/pdf", "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`, "cache-control": "no-store" } });
}
