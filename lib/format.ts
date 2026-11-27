const inr0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** ₹2,74,000 — Indian digit grouping, whole rupees by default. Negative values keep the sign: −₹3,000. */
export function fmtInr(n: number | null | undefined, opts: { decimals?: boolean; compact?: boolean } = {}): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const neg = n < 0;
  const a = Math.abs(n);
  let body: string;
  if (opts.compact && a >= 100000) body = `${inr2.format(Math.round(a / 1000) / 100)}L`;
  else if (opts.compact && a >= 1000) body = `${inr2.format(Math.round(a / 100) / 10)}k`;
  else body = opts.decimals && a < 1000 ? inr2.format(a) : inr0.format(Math.round(a));
  return `${neg ? "−" : ""}₹${body}`;
}
export const fmtInt = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : inr0.format(Math.round(n)));
export const fmtNum = (n: number | null | undefined, d = 1) => (n == null || !Number.isFinite(n) ? "—" : n.toLocaleString("en-IN", { maximumFractionDigits: d }));
export function fmtPct(n: number | null | undefined, d = 1): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(d).replace(/\.0+$/, "")}%`;
}
export const fmtSigned = (n: number, f: (x: number) => string) => (n > 0 ? `+${f(n)}` : n < 0 ? `−${f(-n).replace(/^[−-]/, "")}` : f(0));
export function fmtDate(d: string | null | undefined, style: "short" | "long" = "short"): string {
  if (!d) return "—";
  const dt = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(style === "long" ? { year: "numeric" } : {}), timeZone: "UTC" });
}
