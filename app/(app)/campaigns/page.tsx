import { Plus } from "lucide-react";
import { getAppContext } from "@/lib/server/context";
import { getCampaignMetrics, portfolioTotals } from "@/lib/analytics/metrics";
import { listTeam } from "@/lib/repo";
import { CampaignsWorkspace } from "@/components/campaigns-workspace";
import { CampaignFormDialog } from "@/components/campaign-form";
import { Button } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { fmtInr, fmtInt, fmtPct } from "@/lib/format";

export const metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const [rows, team] = await Promise.all([getCampaignMetrics({ asOf: ctx.asOf }), listTeam()]);
  const t = portfolioTotals(rows);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Campaigns" sub={`Plan, edit and compare acquisition campaigns. Performance is computed at the selected snapshot (end of ${ctx.asOf} IST).`}
        actions={<CampaignFormDialog team={[...team]} trigger={<Button variant="primary"><Plus className="h-4 w-4" /> New campaign</Button>} />}
        stats={[["Campaigns", fmtInt(rows.length)], ["Net spend", fmtInr(t.spend)], ["Attributed registrants", fmtInt(t.registrants)], ["Attributed verified", fmtInt(t.attendees)], ["Blended ₹ / verified", fmtInr(t.cost_per_attendee)], ["Reg → attendance", fmtPct(t.registration_to_attendance)]]} />
      <CampaignsWorkspace rows={rows} />
    </div>
  );
}
