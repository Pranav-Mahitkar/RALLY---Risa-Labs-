import { handle, json, parseBody } from "@/lib/server/api";
import { createTeamMember, listTeam } from "@/lib/repo";
import { TeamMemberInput } from "@/lib/schemas";
export async function GET() { return handle(async () => json(await listTeam())); }
export async function POST(req: Request) { return handle(async () => json(await createTeamMember(await parseBody(req, TeamMemberInput)), 201)); }
