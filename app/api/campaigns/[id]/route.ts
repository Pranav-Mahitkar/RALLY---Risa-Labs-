import { handle, json, parseBody } from "@/lib/server/api";
import { asOfFromRequest } from "@/lib/server/context";
import { patchCampaign, updateCampaign } from "@/lib/repo";
import { getCampaignMetrics } from "@/lib/analytics/metrics";
import { CampaignInput, CampaignPatch } from "@/lib/schemas";

type P = { params: Promise<{ id: string }> };
export async function GET(req: Request, { params }: P) {
  return handle(async () => { const [m] = await getCampaignMetrics({ asOf: await asOfFromRequest(req), campaignIds: [(await params).id] }); return m ? json(m) : json({ error: "Campaign not found" }, 404); });
}
export async function PUT(req: Request, { params }: P) { return handle(async () => { await updateCampaign((await params).id, await parseBody(req, CampaignInput)); return json({ ok: true }); }); }
export async function PATCH(req: Request, { params }: P) { return handle(async () => json(await patchCampaign((await params).id, await parseBody(req, CampaignPatch)))); }
