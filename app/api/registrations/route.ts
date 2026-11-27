import { handle, json, parseBody } from "@/lib/server/api";
import { createRegistration } from "@/lib/repo";
import { RegistrationInput } from "@/lib/schemas";
export async function POST(req: Request) { return handle(async () => json(await createRegistration(await parseBody(req, RegistrationInput)), 201)); }
