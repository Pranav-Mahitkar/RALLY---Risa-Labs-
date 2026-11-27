"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input } from "@/components/ui";

async function call(url: string, method: string, body: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j;
}

export function ProfileForm({ presenter, workspace }: { presenter: string; workspace: string }) {
  const router = useRouter();
  const [p, setP] = useState(presenter);
  const [w, setW] = useState(workspace);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setMsg(null); try { await call("/api/scenario", "PATCH", { presenter_name: p, workspace_name: w }); setMsg("Saved."); router.refresh(); } catch (x) { setMsg((x as Error).message); } finally { setBusy(false); } }}>
      <Field label="Your name" hint="Shown in the top bar and on slide 1 of the Strategy Brief"><Input value={p} onChange={(e) => setP(e.target.value)} placeholder="e.g. Priya Sharma" /></Field>
      <Field label="Workspace name"><Input value={w} onChange={(e) => setW(e.target.value)} /></Field>
      <div className="flex items-center gap-2 sm:col-span-2"><Button type="submit" variant="primary" size="sm" loading={busy}>Save profile</Button>{msg && <span className="text-[12.5px] text-ink-2">{msg}</span>}</div>
    </form>
  );
}

export function TeamForm() {
  const router = useRouter();
  const [name, setName] = useState(""); const [role, setRole] = useState(""); const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form className="flex flex-wrap items-end gap-2 border-t border-rule p-4" onSubmit={async (e) => { e.preventDefault(); setMsg(null); try { await call("/api/team", "POST", { owner_name: name, role: role || null, email: email || null }); setName(""); setRole(""); setEmail(""); router.refresh(); } catch (x) { setMsg((x as Error).message); } }}>
      <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <Field label="Role"><Input value={role} onChange={(e) => setRole(e.target.value)} /></Field>
      <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Button type="submit" size="sm">Add team member</Button>
      {msg && <span className="text-[12.5px] text-coral-ink">{msg}</span>}
    </form>
  );
}

export function ResetPanel({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [phrase, setPhrase] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!enabled) return <p className="p-4 text-[12.5px] text-ink-2">Reset is disabled on this deployment. To enable it in development, set <code className="mono">ALLOW_DB_RESET=true</code>, or run <code className="mono">npm run db:reset -- --yes</code> from the CLI.</p>;
  return (
    <form className="flex flex-col gap-2 p-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setMsg(null); try { await call("/api/admin/reset", "POST", { confirm: phrase }); setMsg("Database reset, re-imported and re-seeded."); setPhrase(""); router.refresh(); } catch (x) { setMsg((x as Error).message); } finally { setBusy(false); } }}>
      <p className="text-[12.5px] text-ink-2">Deletes every table’s data, including tasks, experiments, edits and AI history. Then it re-imports the original workbook and re-seeds the defaults. Type <code className="mono font-medium">RESET RALLY</code> to confirm.</p>
      <div className="flex gap-2"><Input value={phrase} onChange={(e) => setPhrase(e.target.value)} className="max-w-[220px] mono" aria-label="Confirmation phrase" /><Button type="submit" variant="danger" size="sm" disabled={phrase !== "RESET RALLY"} loading={busy}>Reset all data</Button></div>
      {msg && <p className="text-[12.5px] text-ink-2">{msg}</p>}
    </form>
  );
}
