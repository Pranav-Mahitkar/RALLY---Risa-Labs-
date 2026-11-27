import { getAppContext } from "@/lib/server/context";
import { listTeam, recentActivity } from "@/lib/repo";
import { geminiModel, isGeminiConfigured } from "@/lib/ai/analyst";
import { PageHeader } from "@/components/page-header";
import { ProfileForm, ResetPanel, TeamForm } from "@/components/settings-forms";
import { Badge } from "@/components/ui";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const [team, activity] = await Promise.all([listTeam(), recentActivity(25)]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Settings" sub="Profile, team, system status and development tools." />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Profile & workspace</h2></div><ProfileForm presenter={ctx.presenter} workspace={ctx.workspace} /></section>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">System status</h2></div>
          <dl className="grid grid-cols-[160px_1fr] gap-y-2 p-4 text-[12.5px]">
            <dt className="text-ink-3">Database</dt><dd><Badge tone="good">connected</Badge> <span className="meta">server-side via DATABASE_URL</span></dd>
            <dt className="text-ink-3">Gemini API key</dt><dd>{isGeminiConfigured() ? <Badge tone="good">configured on server</Badge> : <Badge tone="coral">missing — set GEMINI_API_KEY</Badge>}</dd>
            <dt className="text-ink-3">Gemini model</dt><dd className="mono">{geminiModel()}</dd>
            <dt className="text-ink-3">Key exposure</dt><dd>Never sent to the browser. All model calls run in <code className="mono">/api/ai/chat</code>.</dd>
            <dt className="text-ink-3">Snapshot</dt><dd className="mono">end of {ctx.asOf} IST</dd>
            <dt className="text-ink-3">Today (IST)</dt><dd className="mono">{ctx.today}</dd>
          </dl>
        </section>
      </div>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Team</h2><span className="meta">owners for campaigns, experiments and tasks</span></div>
        <table className="w-full text-[12.5px]"><tbody>{team.map((t) => <tr key={t.owner_id} className="border-b border-rule"><td className="mono px-4 py-2 text-ink-3">{t.owner_id}</td><td className="px-4 py-2 font-medium">{t.owner_name}</td><td className="px-4 py-2 text-ink-2">{t.role ?? "—"}</td><td className="px-4 py-2 text-ink-2">{t.email ?? ""}</td><td className="px-4 py-2 text-right"><Badge tone={t.origin === "source" ? "neutral" : "lime"}>{t.origin}</Badge></td></tr>)}</tbody></table>
        <TeamForm />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Activity log</h2><span className="meta">every write, including AI-confirmed actions</span></div>
          <ul className="max-h-[360px] divide-y divide-rule overflow-y-auto">{activity.map((a) => <li key={a.id} className="flex gap-3 px-4 py-2 text-[12.5px]"><span className="mono w-[120px] shrink-0 text-[11px] text-ink-3">{new Date(a.occurred_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" })}</span><Badge tone={a.actor === "ai" ? "lime" : "neutral"}>{a.actor}</Badge><span>{a.summary}</span></li>)}</ul>
        </section>
        <section className="panel border-coral/50"><div className="panel-head"><h2 className="panel-title text-coral-ink">Development reset</h2><span className="meta">not reachable from the dashboard</span></div><ResetPanel enabled={process.env.ALLOW_DB_RESET === "true"} /></section>
      </div>
    </div>
  );
}
