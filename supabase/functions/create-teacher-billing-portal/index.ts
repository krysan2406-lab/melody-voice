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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const origin = req.headers.get("Origin");
  if (!appBaseUrl || !allowedOrigin || (origin && origin !== allowedOrigin)) return json({ error: "Billing application origin is not configured" }, 503);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const stripeSecret = Deno.env.get("STRIPE_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey || !stripeSecret) return json({ error: "Billing server configuration is incomplete" }, 503);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: userError } = await caller.auth.getUser();
  if (userError || !user) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: membership, error: membershipError } = await admin.from("studio_members")
    .select("studio_id").eq("user_id", user.id).eq("role", "owner").eq("status", "active").limit(1).maybeSingle();
  if (membershipError || !membership) return json({ error: "An active studio owner account is required" }, 403);

  const { data: subscription, error: subscriptionError } = await admin.from("teacher_subscriptions")
    .select("stripe_customer_id").eq("studio_id", membership.studio_id).maybeSingle();
  if (subscriptionError || !subscription?.stripe_customer_id) return json({ error: "No Stripe billing account is connected yet" }, 404);

  const body = new URLSearchParams({
    customer: subscription.stripe_customer_id,
    return_url: `${allowedOrigin}/classroom/teacher-subscription.html`,
  });
  const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${stripeSecret}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const session = await response.json();
  if (!response.ok || !session.url) {
    console.error("Stripe billing portal session creation failed", { status: response.status, type: session.error?.type });
    return json({ error: "Could not open subscription management. Please try again." }, 502);
  }
  return json({ portal_url: session.url });
});
