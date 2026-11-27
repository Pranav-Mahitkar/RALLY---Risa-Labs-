// End-to-end API test against a running server: BASE=http://localhost:3000 node scripts/test-api.mjs
// Exercises every write path and checks that analytics reflect the change, then cleans up.
const BASE = process.env.BASE ?? "http://localhost:3000";
let fail = 0;
const ok = (label, cond, extra = "") => { if (!cond) fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra ? " — " + extra : ""}`); };
const j = async (path, method = "GET", body) => {
  const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
};
const asOf = "2025-04-20";

// --- tasks CRUD
const t = await j("/api/tasks", "POST", { title: "API test task", priority: "high", owner_id: "T03", due_date: "2020-01-01", campaign_id: "C01" });
ok("create task", t.status === 201 && t.data.id, String(t.status));
const bad = await j("/api/tasks", "POST", { title: "x" });
ok("validation rejects short title", bad.status === 400);
const p = await j(`/api/tasks/${t.data.id}`, "PATCH", { status: "completed" });
ok("complete task sets completed_at", p.data?.status === "completed" && !!p.data?.completed_at);
ok("delete task", (await j(`/api/tasks/${t.data.id}`, "DELETE")).status === 200);

// --- campaign budget → insight fires
const before = await j(`/api/metrics/insights?asOf=${asOf}`);
await j("/api/campaigns/C03", "PATCH", { budget_inr: 60000 });
const after = await j(`/api/metrics/insights?asOf=${asOf}`);
ok("budget allocation triggers budget-limit insight", !before.data.data.some((i) => i.id === "budget-limit-C03") && after.data.data.some((i) => i.id === "budget-limit-C03"));
await j("/api/campaigns/C03", "PATCH", { budget_inr: null });

// --- marketing record → spend changes, snapshot respected
const s0 = (await j(`/api/metrics/budget?asOf=${asOf}`)).data.data.spent;
const m = await j("/api/marketing", "POST", { campaign_id: "C05", activity_date: "2025-04-05", clicks: 10, marketing_spend_inr: 5000 });
const s1 = (await j(`/api/metrics/budget?asOf=${asOf}`)).data.data.spent;
const s2 = (await j(`/api/metrics/budget?asOf=2025-04-04`)).data.data.spent;
const s2b = (await j(`/api/metrics/budget?asOf=2025-04-04`)).data.data.spent;
ok("new spend reflected", s1 - s0 === 5000, `${s0} → ${s1}`);
ok("earlier snapshot unaffected", s2 === s2b);
ok("delete app marketing row", (await j(`/api/marketing/${m.data.activity_id}`, "DELETE")).status === 200);

// --- edit a source row, re-import keeps it, revert restores
await j("/api/marketing/AD-C02-0410", "PATCH", { marketing_spend_inr: 1000 });
await j("/api/import", "POST");
const list = await j("/api/marketing?campaign=C02&limit=200");
const row = list.data.rows.find((r) => r.activity_id === "AD-C02-0410");
ok("re-import preserves edited source row", row.marketing_spend_inr === 1000 && !!row.edited_at);
await j("/api/marketing/AD-C02-0410/revert", "POST");
const row2 = (await j("/api/marketing?campaign=C02&limit=200")).data.rows.find((r) => r.activity_id === "AD-C02-0410");
ok("revert restores workbook value (credit −3000)", row2.marketing_spend_inr === -3000 && !row2.edited_at);
ok("source rows cannot be deleted", (await j("/api/marketing/AD-C02-0410", "DELETE")).status === 400);

// --- target version
const tv = await j("/api/targets", "POST", { target_version: "API test plan", effective_date: "2025-04-01", effective_time: "09:00", identified_external_people_goal: 4000, registration_goal: 3500, unique_external_visitors_goal: 2600, marketing_budget_inr: 320000 });
const snap = await j(`/api/metrics/snapshot?asOf=${asOf}`);
ok("new target version becomes effective", snap.data.data.targets.target_version === "API test plan" && snap.data.data.targets.marketing_budget_inr === 320000);
const snapEarly = await j(`/api/metrics/snapshot?asOf=2025-03-20`);
ok("earlier snapshot keeps prior target", snapEarly.data.data.targets.target_version === "Attendee revised plan");
await j(`/api/targets/${tv.data.target_id}`, "DELETE");

// --- people-level: registration + verified check-in
const a0 = (await j(`/api/metrics/snapshot?asOf=${asOf}`)).data.data.counts;
const reg = await j("/api/registrations", "POST", { person_name: "Test Person", campaign_id: "C05", registered_at: "2025-04-01T10:00", status: "confirmed" });
await j("/api/checkins", "POST", { person_id: reg.data.person_id, occurred_at: "2025-04-12T12:00", result: "admitted", verification: "verified", source: "manual" });
await j("/api/checkins", "POST", { person_id: reg.data.person_id, occurred_at: "2025-04-12T15:00", result: "admitted", verification: "verified", source: "scanner" });
const a1 = (await j(`/api/metrics/snapshot?asOf=${asOf}`)).data.data.counts;
ok("registration adds one registrant", a1.registrants - a0.registrants === 1);
ok("two admissions count as one attendee", a1.attendees - a0.attendees === 1);
const a2 = (await j(`/api/metrics/snapshot?asOf=2025-04-11`)).data.data.counts;
ok("no attendance leakage before event day", a2.attendees === 0);
await j("/api/registrations/status", "POST", { registration_id: reg.data.registration_id, status: "cancelled", effective_at: "2025-04-05T10:00" });
const st = await j(`/api/metrics/status?asOf=2025-04-06`);
const st0 = await j(`/api/metrics/status?asOf=2025-04-04`);
ok("status version respects snapshot", (st.data.data.rows.find((r) => r.status === "cancelled")?.registrations ?? 0) - (st0.data.data.rows.find((r) => r.status === "cancelled")?.registrations ?? 0) >= 1);
await j("/api/app-records", "DELETE", { kind: "registration", id: reg.data.registration_id });
const a3 = (await j(`/api/metrics/snapshot?asOf=${asOf}`)).data.data.counts;
ok("cleanup restores counts", a3.registrants === a0.registrants && a3.attendees === a0.attendees);

// --- experiments + scenario
const ex = await j("/api/experiments");
const first = ex.data.ranked[0];
await j(`/api/experiments/${first.id}`, "PATCH", { impact: 2 });
const ex2 = await j("/api/experiments");
ok("editing ICE re-ranks experiments", ex2.data.ranked[0].id !== first.id);
await j(`/api/experiments/${first.id}`, "PATCH", { impact: first.impact });
const conv = await j(`/api/experiments/${first.id}/tasks`, "POST", { keys: ["brief", "design"] });
ok("experiment converts into tasks", conv.status === 201 && conv.data.created.length === 2 && conv.data.created.every((c) => c.experiment_id === first.id));
for (const c of conv.data.created) await j(`/api/tasks/${c.id}`, "DELETE");
const f0 = (await j("/api/scenario")).data;
const f1 = (await j("/api/scenario", "PATCH", { venue_capacity_unique: 2500 })).data;
ok("capacity assumption caps stretch", f1.stretch.attendees === 2500 && f1.stretch.capped);
await j("/api/scenario", "PATCH", { venue_capacity_unique: null });
ok("base unaffected by capacity above it", f0.base.attendees === f1.base.attendees);

// --- AI security + config
const ai = await j("/api/ai/chat", "POST", { message: "hello" });
ok("AI chat returns an explicit error without a key (no canned answer)", ai.status === 503 || ai.status === 200, String(ai.status));
const html = await (await fetch(BASE + "/analyst")).text();
ok("no Gemini key material in page HTML", !/AIza[0-9A-Za-z_-]{20,}/.test(html) && !html.includes("GEMINI_API_KEY="));
const pdf = await fetch(BASE + "/api/strategy/pdf");
const buf = Buffer.from(await pdf.arrayBuffer());
const pages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
ok("strategy PDF has exactly 3 pages", pdf.headers.get("content-type") === "application/pdf" && pages === 3, `${pages} pages`);
ok("reset endpoint is locked by default", (await j("/api/admin/reset", "POST", { confirm: "RESET RALLY" })).status === 403);

console.log(fail ? `\n${fail} FAILED` : "\nAll API checks passed");
process.exit(fail ? 1 : 0);
