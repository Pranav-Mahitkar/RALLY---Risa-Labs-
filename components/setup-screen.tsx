const STEPS: Record<string, { title: string; body: string; cmd: string[] }> = {
  no_database: { title: "Connect a database", body: "DATABASE_URL is not set on the server. Create a Supabase project, copy its Postgres connection string (transaction pooler, port 6543) into .env.local or your Vercel environment, then run the setup commands.", cmd: ["cp .env.example .env.local   # then fill DATABASE_URL and GEMINI_API_KEY", "npm run db:setup"] },
  not_migrated: { title: "Create the database tables", body: "The database is reachable but RALLY's tables do not exist yet.", cmd: ["npm run db:setup"] },
  not_imported: { title: "Import the Attendee Dataset", body: "Tables exist but the historical workbook has not been imported.", cmd: ["npm run db:import && npm run db:seed"] },
  error: { title: "The database returned an error", body: "Check DATABASE_URL, network access and SSL settings.", cmd: ["npm run db:setup"] },
};

export function SetupScreen({ reason, detail }: { reason: string; detail?: string }) {
  const s = STEPS[reason] ?? STEPS.error;
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="panel w-full max-w-xl p-6">
        <div className="display text-[40px]">RALLY</div>
        <div className="mt-4 text-[18px] font-semibold">{s.title}</div>
        <p className="mt-2 text-[13.5px] text-ink-2">{s.body}</p>
        <pre className="mono mt-4 overflow-x-auto rounded-sm bg-ink p-3 text-[12px] text-lime">{s.cmd.join("\n")}</pre>
        {detail && <p className="mono mt-3 break-words text-[11.5px] text-coral-ink">{detail}</p>}
        <p className="mt-4 text-[12.5px] text-ink-3">Full instructions are in README.md → Setup.</p>
      </div>
    </div>
  );
}
