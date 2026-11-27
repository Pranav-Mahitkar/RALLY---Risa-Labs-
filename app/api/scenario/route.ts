import { handle, json, parseBody } from "@/lib/server/api";
import { updateScenario } from "@/lib/repo";
import { getScenarioForecast } from "@/lib/analytics/forecast";
import { ScenarioPatch } from "@/lib/schemas";
export async function GET() { return handle(async () => json(await getScenarioForecast())); }
export async function PATCH(req: Request) { return handle(async () => { await updateScenario(await parseBody(req, ScenarioPatch)); return json(await getScenarioForecast()); }); }
