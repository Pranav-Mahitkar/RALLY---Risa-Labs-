import { handle, json, parseBody } from "@/lib/server/api";
import { createMarketing, listMarketing } from "@/lib/repo";
import { MarketingInput } from "@/lib/schemas";

export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url).searchParams;
    return json(await listMarketing({ campaignId: u.get("campaign"), origin: u.get("origin"), limit: Math.min(200, Number(u.get("limit") ?? 50)), offset: Number(u.get("offset") ?? 0) }));
  });
}
export async function POST(req: Request) { return handle(async () => json(await createMarketing(await parseBody(req, MarketingInput)), 201)); }
