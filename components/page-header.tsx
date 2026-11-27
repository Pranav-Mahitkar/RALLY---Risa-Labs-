export function PageHeader({ title, sub, actions, stats }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode; stats?: [string, string][] }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
          {sub && <p className="mt-1 max-w-[78ch] text-[13px] text-ink-2">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {stats && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2 border-y border-rule py-2.5">
          {stats.map(([k, v]) => <div key={k}><dt className="text-[11.5px] text-ink-3">{k}</dt><dd className="mono text-[15px] font-medium">{v}</dd></div>)}
        </dl>
      )}
    </div>
  );
}
