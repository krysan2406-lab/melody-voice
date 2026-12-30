import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const appBaseUrl = Deno.env.get("APP_BASE_URL") ?? "";
let allowedOrigin = "";
try { allowedOrigin = appBaseUrl ? new URL(appBaseUrl).origin : ""; } catch { /* validated below */ }

const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin || "null",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function countRows(client: ReturnType<typeof createClient>, table: string) {
  const { count, error } = await client.from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(`Could not read ${table} count`);
  return count ?? 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const origin = req.headers.get("Origin");
  if (!appBaseUrl || !allowedOrigin) return json({ error: "Admin application origin is not configured" }, 503);
  if (origin && origin !== allowedOrigin) return json({ error: "Origin not allowed" }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Admin server configuration is incomplete" }, 503);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: userError } = await caller.auth.getUser();
  if (userError || !user) return json({ error: "Unauthorized" }, 401);

  const { data: isAdmin, error: roleError } = await caller.rpc("is_platform_admin");
  if (roleError || isAdmin !== true) return json({ error: "Platform administrator access required" }, 403);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const [users, studios, members, subscriptions, webhookEvents] = await Promise.all([
      countRows(admin, "profiles"),
      countRows(admin, "studios"),
      countRows(admin, "studio_members"),
      countRows(admin, "teacher_subscriptions"),
      countRows(admin, "payment_webhook_events"),
    ]);

    const { data: subscriptionRows, error: subscriptionError } = await admin
      .from("teacher_subscriptions")
      .select("plan_key,status,currency");
    if (subscriptionError) throw new Error("Could not read subscription summary");

    const subscriptionSummary = (subscriptionRows ?? []).reduce((summary, row) => {
      const key = `${row.plan_key ?? "unknown"}:${row.status ?? "unknown"}:${row.currency ?? "unknown"}`;
      summary[key] = (summary[key] ?? 0) + 1;
      return summary;
    }, {} as Record<string, number>);

    const { data: webhookRows, error: webhookError } = await admin
      .from("payment_webhook_events")
      .select("processing_status");
    if (webhookError) throw new Error("Could not read webhook summary");

    const webhookSummary = (webhookRows ?? []).reduce((summary, row) => {
      const key = row.processing_status ?? "unknown";
      summary[key] = (summary[key] ?? 0) + 1;
      return summary;
    }, {} as Record<string, number>);

    const { error: auditError } = await admin.rpc("log_platform_admin_audit", {
      p_actor_user_id: user.id,
      p_action: "admin.dashboard.overview_viewed",
      p_target_type: "platform",
      p_target_id: "overview",
      p_details: {},
    });
    if (auditError) console.error("Admin dashboard audit insert failed", { code: auditError.code });

    return json({
      generated_at: new Date().toISOString(),
      totals: { users, studios, memberships: members, subscriptions, webhook_events: webhookEvents },
      subscriptions: subscriptionSummary,
      webhooks: webhookSummary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown admin dashboard error";
    console.error("Admin overview request failed", { userId: user.id, error: message });
    return json({ error: "Could not load admin overview" }, 500);
  }
});
