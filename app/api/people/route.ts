import { handle, json } from "@/lib/server/api";
import { searchPeople } from "@/lib/repo";
export async function GET(req: Request) { return handle(async () => { const q = (new URL(req.url).searchParams.get("q") ?? "").trim(); return json(q.length < 2 ? [] : await searchPeople(q)); }); }
