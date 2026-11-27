import { handle, json, parseBody } from "@/lib/server/api";
import { addStatusVersion } from "@/lib/repo";
import { StatusChangeInput } from "@/lib/schemas";
export async function POST(req: Request) { return handle(async () => json(await addStatusVersion(await parseBody(req, StatusChangeInput)), 201)); }
