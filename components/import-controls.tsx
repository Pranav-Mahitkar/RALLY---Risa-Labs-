"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui";

export function ImportControls() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const run = async (body?: FormData) => {
    setBusy(true); setMsg(null);
    const res = await fetch("/api/import", { method: "POST", body });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? `Import ${String(j.status).replace(/_/g, " ")}. Source rows refreshed; app-created and edited rows were kept.` : `Import failed: ${j.error ?? j.errors?.[0]?.message ?? res.statusText}`);
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={() => run()} loading={busy}><RefreshCw className="h-3.5 w-3.5" /> Re-import original workbook</Button>
        <Button size="sm" onClick={() => file.current?.click()} disabled={busy}><Upload className="h-3.5 w-3.5" /> Import a revised .xlsx</Button>
        <input ref={file} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { const fd = new FormData(); fd.append("file", f); run(fd); } e.target.value = ""; }} />
        <Button size="sm" variant="ghost" asChild><a href="/api/datasets/attendee"><Download className="h-3.5 w-3.5" /> Attendee Dataset.xlsx</a></Button>
        <Button size="sm" variant="ghost" asChild><a href="/api/datasets/sponsor"><Download className="h-3.5 w-3.5" /> Sponsor Dataset.xlsx (reference only)</a></Button>
      </div>
      {msg && <p className="text-[12.5px] text-ink-2">{msg}</p>}
    </div>
  );
}
