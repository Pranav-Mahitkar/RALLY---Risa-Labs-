import { handle, json, parseBody } from "@/lib/server/api";
import { createTarget } from "@/lib/repo";
import { getTargetHistory } from "@/lib/analytics/metrics";
import { TargetInput } from "@/lib/schemas";

export async function GET() { return handle(async () => json(await getTargetHistory())); }
export async function POST(req: Request) { return handle(async () => json(await createTarget(await parseBody(req, TargetInput)), 201)); }
