import "server-only";
import { getSql } from "../db";
import type { Options } from "@/components/task-dialog";

export async function getOptions(): Promise<Options> {
  const sql = getSql();
  const [team, campaigns, experiments] = await Promise.all([
    sql<Options["team"]>`select owner_id, owner_name from team_members order by owner_name`,
    sql<Options["campaigns"]>`select campaign_id, campaign_name from campaigns order by campaign_id`,
    sql<Options["experiments"]>`select id, title from experiments order by created_at`,
  ]);
  return { team: [...team], campaigns: [...campaigns], experiments: [...experiments] };
}
