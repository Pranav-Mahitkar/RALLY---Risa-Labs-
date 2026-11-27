import { json } from "@/lib/server/api";
import { geminiModel, isGeminiConfigured } from "@/lib/ai/analyst";
/** Reports whether the server has a Gemini key (never returns the key). */
export async function GET() { return json({ configured: isGeminiConfigured(), model: geminiModel() }); }
