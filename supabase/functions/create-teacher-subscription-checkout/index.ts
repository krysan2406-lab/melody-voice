import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const appBaseUrl = Deno.env.get("APP_BASE_URL") ?? "";
let allowedOrigin = "";
try { allowedOrigin = appBaseUrl ? new URL(appBaseUrl).origin : ""; } catch { /* validated in handler */ }
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin || "null",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const plans = {
  starter: { nokAmount: 11900, eurAmount: 1117, name: "Melody Voice Classroom — Starter" },
  studio: { nokAmount: 17900, eurAmount: 1680, name: "Melody Voice Classroom — Teacher Studio" },
  pro: { nokAmount: 34900, eurAmount: 3276, name: "Melody Voice Classroom — Studio Pro" },
} as const;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const origin = req.headers.get("Origin");
  if (!appBaseUrl || !allowedOrigin || (origin && origin !== allowedOrigin)) {
    return json({ error: "Billing application origin is not configured" }, 503);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const stripeSecret = Deno.env.get("STRIPE_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey || !stripeSecret) {
    return json({ error: "Billing server configuration is incomplete" }, 503);
  }

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: userError } = await caller.auth.getUser();
  if (userError || !user) return json({ error: "Unauthorized" }, 401);

  let body: { plan_key?: string; currency?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const planKey = body.plan_key as keyof typeof plans;
  const plan = plans[planKey];
  if (!plan) return json({ error: "Choose a valid subscription plan" }, 400);
  const currency = body.currency === undefined ? "nok" : body.currency;
  if (currency !== "nok" && currency !== "eur") return json({ error: "Choose a supported billing currency" }, 400);
  const unitAmount = currency === "eur" ? plan.eurAmount : plan.nokAmount;

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: membership, error: membershipError } = await admin
    .from("studio_members")
    .select("studio_id")
    .eq("user_id", user.id)
    .eq("role", "owner")
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (membershipError || !membership) return json({ error: "An active studio owner account is required" }, 403);

  const { data: subscription, error: subscriptionError } = await admin
    .from("teacher_subscriptions")
    .select("status, trial_end, stripe_customer_id")
    .eq("studio_id", membership.studio_id)
    .maybeSingle();
  if (subscriptionError || !subscription) return json({ error: "Subscription record was not found" }, 404);

  if (subscription.status === "trialing" && subscription.trial_end && new Date(subscription.trial_end) > new Date()) {
    return json({ error: "Your free trial is still active. You can choose a paid plan after it ends." }, 409);
  }
  if (subscription.status === "active") {
    return json({ error: "Your subscription is already active. Use subscription management instead." }, 409);
  }

  let customerId = subscription.stripe_customer_id;
  if (!customerId) {
    const customerBody = new URLSearchParams({
      email: user.email ?? "",
      "metadata[studio_id]": membership.studio_id,
      "metadata[owner_user_id]": user.id,
    });
    const customerResponse = await fetch("https://api.stripe.com/v1/customers", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": `teacher-customer-${membership.studio_id}`,
      },
      body: customerBody,
    });
    const customer = await customerResponse.json();
    if (!customerResponse.ok || !customer.id) {
      console.error("Stripe customer creation failed", { status: customerResponse.status, type: customer.error?.type });
      return json({ error: "Could not prepare billing. Please try again." }, 502);
    }
    customerId = customer.id;
    const { error: saveCustomerError } = await admin
      .from("teacher_subscriptions")
      .update({ stripe_customer_id: customerId })
      .eq("studio_id", membership.studio_id);
    if (saveCustomerError) {
      console.error("Could not save Stripe customer reference", { code: saveCustomerError.code });
      return json({ error: "Could not prepare billing. Please try again." }, 500);
    }
  }

  const sessionBody = new URLSearchParams({
    mode: "subscription",
    customer: customerId,
    success_url: `${allowedOrigin}/classroom/teacher-subscription.html?checkout=success`,
    cancel_url: `${allowedOrigin}/classroom/teacher-subscription.html?checkout=cancelled`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": currency,
    "line_items[0][price_data][unit_amount]": String(unitAmount),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": plan.name,
    "metadata[studio_id]": membership.studio_id,
    "metadata[plan_key]": planKey,
    "metadata[currency]": currency,
    "subscription_data[metadata][studio_id]": membership.studio_id,
    "subscription_data[metadata][plan_key]": planKey,
    "subscription_data[metadata][currency]": currency,
  });
  const sessionResponse = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecret}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": `teacher-subscription-v2-${currency}-${membership.studio_id}-${planKey}-${Math.floor(Date.now() / 60000)}`,
    },
    body: sessionBody,
  });
  const session = await sessionResponse.json();
  if (!sessionResponse.ok || !session.url) {
    console.error("Stripe Checkout session creation failed", { status: sessionResponse.status, type: session.error?.type });
    return json({ error: "Could not start secure checkout. Please try again." }, 502);
  }
  return json({ checkout_url: session.url });
});
