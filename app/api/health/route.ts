import { json } from "@/lib/server/api";
import { getSql, isDbConfigured } from "@/lib/db";
import { isGeminiConfigured, geminiModel } from "@/lib/ai/analyst";
export async function GET() {
  let db: string = "not_configured";
  if (isDbConfigured()) { try { await getSql()`select 1`; db = "ok"; } catch (e) { db = `error: ${(e as Error).message}`; } }
  return json({ db, gemini: isGeminiConfigured() ? "configured" : "missing_key", model: geminiModel() });
}
