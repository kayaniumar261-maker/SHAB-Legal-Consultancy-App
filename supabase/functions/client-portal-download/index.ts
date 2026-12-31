import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.7";
const headers = {
  "Access-Control-Allow-Origin": "https://shab-legal-consultancy-app.pages.dev",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const fail = (status: number) =>
    new Response(
      JSON.stringify({
        error: "Document unavailable. Refresh the portal or contact SHAB.",
      }),
      { status, headers: { ...headers, "Content-Type": "application/json" } },
    );
  if (req.method !== "POST") return fail(405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!,
      key = Deno.env.get("SUPABASE_ANON_KEY")!,
      secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authorization = req.headers.get("Authorization");
    if (!authorization) return fail(401);
    const caller = createClient(url, key, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: user, error: authError } = await caller.auth.getUser();
    if (authError || !user.user) return fail(401);
    const { id } = await req.json();
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))
      return fail(400);
    const { data: location, error } = await caller.rpc(
      "client_portal_request",
      { p_action: "download", p_data: { id } },
    );
    if (error || !location || location.bucket !== "legal-documents")
      return fail(403);
    const service = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const file = await service.storage
      .from(location.bucket)
      .download(location.path);
    if (file.error || !file.data) return fail(404);
    // Re-check after storage fetch so revocation during a slow download is respected.
    const recheck = await caller.rpc("client_portal_request", {
      p_action: "download",
      p_data: { id },
    });
    if (recheck.error || recheck.data?.path !== location.path) return fail(403);
    const name = String(location.name || "document").replace(
      /[\r\n"\\/]/g,
      "_",
    );
    return new Response(file.data, {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      },
    });
  } catch {
    return fail(400);
  }
});
