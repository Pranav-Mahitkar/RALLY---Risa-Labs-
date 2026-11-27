import { handle, json, parseBody } from "@/lib/server/api";
import { createExperiment } from "@/lib/repo";
import { listExperiments, rankExperiments } from "@/lib/analytics/experiments";
import { ExperimentInput } from "@/lib/schemas";

export async function GET() { return handle(async () => json(rankExperiments(await listExperiments()))); }
export async function POST(req: Request) { return handle(async () => json(await createExperiment(await parseBody(req, ExperimentInput)), 201)); }
