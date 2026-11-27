import { z } from "zod";
import { handle, json, parseBody } from "@/lib/server/api";
import { asOfFromRequest } from "@/lib/server/context";
import { AiNotConfiguredError, runAnalystTurn } from "@/lib/ai/analyst";

export const maxDuration = 60;
const Body = z.object({ message: z.string().trim().min(1).max(4000), conversationId: z.string().uuid().nullable().optional() });

/** One analyst turn. Gemini runs only here, on the server, with GEMINI_API_KEY from the environment. */
export async function POST(req: Request) {
  return handle(async () => {
    const body = await parseBody(req, Body);
    try {
      const res = await runAnalystTurn({ conversationId: body.conversationId, message: body.message, asOf: await asOfFromRequest(req) });
      return json(res);
    } catch (e) {
      if (e instanceof AiNotConfiguredError) return json({ error: e.message, code: "ai_not_configured" }, 503);
      throw e;
    }
  });
}
