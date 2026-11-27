import "server-only";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { DatabaseNotConfiguredError } from "../db";
import { NotFoundError } from "../repo";

export const json = (data: unknown, init?: number | ResponseInit) => NextResponse.json(data, typeof init === "number" ? { status: init } : init);

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try { body = await req.json(); } catch { throw new ZodError([{ code: "custom", path: [], message: "Request body must be JSON", input: undefined }]); }
  return schema.parse(body);
}

/** Uniform error handling for route handlers. */
export function handle(fn: () => Promise<Response>): Promise<Response> {
  return fn().catch((e: unknown) => {
    if (e instanceof ZodError) return json({ error: "Validation failed", issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, 400);
    if (e instanceof NotFoundError) return json({ error: e.message }, 404);
    if (e instanceof DatabaseNotConfiguredError) return json({ error: e.message }, 503);
    const msg = e instanceof Error ? e.message : String(e);
    if (/violates foreign key/.test(msg)) return json({ error: "Referenced record does not exist (check owner, campaign or experiment)." }, 400);
    if (/violates check constraint/.test(msg)) return json({ error: `Value rejected by a database constraint: ${msg}` }, 400);
    console.error("[api]", e);
    return json({ error: msg }, 500);
  });
}
