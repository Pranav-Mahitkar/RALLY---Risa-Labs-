"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { DateStr } from "@/lib/analytics/snapshot";
import { SNAPSHOT_COOKIE } from "@/lib/server/context";

/** Global historical snapshot selector. Stored in a cookie so every server page and API route reads the same date. */
export async function setSnapshot(date: string | null) {
  const jar = await cookies();
  if (!date) jar.delete(SNAPSHOT_COOKIE);
  else if (DateStr.safeParse(date).success) jar.set(SNAPSHOT_COOKIE, date, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 90 });
  revalidatePath("/", "layout");
}
