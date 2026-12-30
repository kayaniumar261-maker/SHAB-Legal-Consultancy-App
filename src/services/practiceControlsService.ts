import { supabase } from "../lib/supabase";
export type PracticeAlert = {
  source_key: string;
  case_id: string | null;
  kind: string;
  title: string;
  due_at: string;
  staff_id: string | null;
  owner_name: string;
  path: string;
  severity: "upcoming" | "urgent" | "overdue";
  acknowledged_at: string | null;
  can_acknowledge: boolean;
};
export type ConflictMatch = {
  record_id: string;
  record_type: string;
  matched_name: string;
  reason: string;
};
export async function getPracticeAlerts(): Promise<PracticeAlert[]> {
  const { data, error } = await supabase.rpc("get_my_practice_alerts");
  if (error) throw error;
  return data ?? [];
}
export async function acknowledgeDeadline(alert: PracticeAlert) {
  const { error } = await supabase
    .from("deadline_acknowledgements")
    .insert({
      source_key: alert.source_key,
      due_at: alert.due_at,
      staff_id: alert.staff_id,
    });
  if (error && error.code !== "23505") throw error;
}
export async function checkConflicts(
  clientId: string,
  opponent: string,
  company: string,
  exclude?: string,
): Promise<ConflictMatch[]> {
  const { data, error } = await supabase.rpc("check_case_conflicts", {
    p_client_id: clientId,
    p_opponent: opponent,
    p_company: company,
    p_exclude: exclude ?? null,
  });
  if (error) throw error;
  return data ?? [];
}
