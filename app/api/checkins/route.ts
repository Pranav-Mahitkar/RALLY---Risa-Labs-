import { handle, json, parseBody } from "@/lib/server/api";
import { createCheckin } from "@/lib/repo";
import { CheckinInput } from "@/lib/schemas";
export async function POST(req: Request) { return handle(async () => json(await createCheckin(await parseBody(req, CheckinInput)), 201)); }
