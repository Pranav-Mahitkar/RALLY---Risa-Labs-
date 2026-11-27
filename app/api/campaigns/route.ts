import { handle, json, parseBody } from "@/lib/server/api";
import { asOfFromRequest } from "@/lib/server/context";
import { createCampaign } from "@/lib/repo";
import { getCampaignMetrics } from "@/lib/analytics/metrics";
import { CampaignInput } from "@/lib/schemas";

export async function GET(req: Request) { return handle(async () => json(await getCampaignMetrics({ asOf: await asOfFromRequest(req) }))); }
export async function POST(req: Request) { return handle(async () => json(await createCampaign(await parseBody(req, CampaignInput)), 201)); }
