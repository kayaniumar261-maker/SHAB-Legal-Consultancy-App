import { supabase } from "../lib/supabase";
export type PortalData = {
  clients: { id: string; name: string }[];
  updates: {
    id: string;
    client_id: string;
    title: string;
    status: string;
    summary: string;
    published_at: string;
  }[];
  documents: {
    id: string;
    client_id: string;
    name: string;
    published_at: string;
  }[];
  invoices: {
    id: string;
    client_id: string;
    number: string;
    issue_date: string;
    due_date: string;
    status: string;
    currency: string;
    total: number;
    paid: number;
    credited: number;
    balance: number;
  }[];
};
export type PortalManagement = {
  members: {
    id: string;
    email: string;
    active: boolean;
    user_id: string | null;
  }[];
  updates: (PortalData["updates"][number] & { active: boolean })[];
  shares: { id: string; kind: string; record_id: string; active: boolean }[];
};
export async function portalRequest<T>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  const result = await supabase.rpc("client_portal_request", {
    p_action: action,
    p_data: data,
  });
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}
export async function downloadPortalDocument(id: string, name: string) {
  const { data, error } = await supabase.functions.invoke(
    "client-portal-download",
    { body: { id } },
  );
  if (error)
    throw new Error(
      "Download unavailable. Refresh the portal or contact SHAB.",
    );
  if (!(data instanceof Blob))
    throw new Error("Unable to download this document.");
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
