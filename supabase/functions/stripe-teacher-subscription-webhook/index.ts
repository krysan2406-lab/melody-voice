import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const encoder = new TextEncoder();
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}
async function verifyStripeSignature(payload: string, header: string, secret: string) {
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || !signatures.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`))));
  return signatures.some((signature) => safeEqual(signature, digest));
}

const allowedStatuses = new Set(["incomplete", "incomplete_expired", "trialing", "active", "past_due", "canceled", "unpaid", "paused"]);
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!webhookSecret || !supabaseUrl || !serviceKey) return new Response("Webhook is not configured", { status: 503 });

  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature") ?? "";
  if (!await verifyStripeSignature(rawBody, signature, webhookSecret)) return new Response("Invalid signature", { status: 400 });

  let event: any;
  try { event = JSON.parse(rawBody); } catch { return new Response("Invalid payload", { status: 400 }); }
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { error: inboxError } = await admin.from("payment_webhook_events").insert({
    event_id: event.id,
    event_type: event.type,
    livemode: Boolean(event.livemode),
    processing_status: "processing",
  });
  if (inboxError?.code === "23505") {
    const { data: existing, error: readError } = await admin.from("payment_webhook_events")
      .select("processing_status").eq("event_id", event.id).maybeSingle();
    if (readError) return new Response("Webhook persistence failed", { status: 500 });
    if (existing?.processing_status === "processed" || existing?.processing_status === "ignored") {
      return Response.json({ received: true, duplicate: true });
    }
    const { error: retryError } = await admin.from("payment_webhook_events")
      .update({ processing_status: "processing", attempt_count: 1, last_error: null })
      .eq("event_id", event.id);
    if (retryError) return new Response("Webhook retry could not be recorded", { status: 500 });
  } else if (inboxError) {
    console.error("Could not record Stripe webhook event", { code: inboxError.code });
    return new Response("Webhook persistence failed", { status: 500 });
  }

  try {
    const object = event.data?.object ?? {};
    if (event.type === "checkout.session.completed") {
      const studioId = object.metadata?.studio_id;
      if (studioId) {
        const update: Record<string, unknown> = {};
        if (typeof object.customer === "string") update.stripe_customer_id = object.customer;
        if (typeof object.subscription === "string") update.stripe_subscription_id = object.subscription;
        const checkoutCurrency = String(object.currency ?? object.metadata?.currency ?? "").toLowerCase();
        if (checkoutCurrency === "nok" || checkoutCurrency === "eur") update.currency = checkoutCurrency;
        if (Object.keys(update).length) {
          const { error } = await admin.from("teacher_subscriptions").update(update).eq("studio_id", studioId);
          if (error) throw error;
        }
      }
    }

    if (event.type.startsWith("customer.subscription.")) {
      const studioId = object.metadata?.studio_id;
      const planKey = object.metadata?.plan_key;
      if (!studioId || !["starter", "studio", "pro"].includes(planKey)) {
        throw new Error("Subscription metadata is incomplete");
      }
      const stripeStatus = allowedStatuses.has(object.status) ? object.status : "incomplete";
      const price = object.items?.data?.[0]?.price ?? null;
      const priceId = price?.id ?? null;
      const billingCurrency = String(price?.currency ?? object.metadata?.currency ?? "").toLowerCase();
      const patch = {
        stripe_customer_id: typeof object.customer === "string" ? object.customer : null,
        ...(billingCurrency === "nok" || billingCurrency === "eur" ? { currency: billingCurrency } : {}),
        stripe_subscription_id: object.id,
        stripe_price_id: priceId,
        plan_key: planKey,
        status: event.type === "customer.subscription.deleted" ? "canceled" : stripeStatus,
        current_period_start: object.current_period_start ? new Date(object.current_period_start * 1000).toISOString() : null,
        current_period_end: object.current_period_end ? new Date(object.current_period_end * 1000).toISOString() : null,
        cancel_at_period_end: Boolean(object.cancel_at_period_end),
        trial_end: object.trial_end ? new Date(object.trial_end * 1000).toISOString() : null,
      };
      const { error } = await admin.from("teacher_subscriptions").update(patch).eq("studio_id", studioId);
      if (error) throw error;
    }

    const { error: markError } = await admin.from("payment_webhook_events")
      .update({ processing_status: "processed", processed_at: new Date().toISOString(), attempt_count: 1 })
      .eq("event_id", event.id);
    if (markError) throw markError;
    return Response.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown webhook processing error";
    await admin.from("payment_webhook_events")
      .update({ processing_status: "failed", attempt_count: 1, last_error: message.slice(0, 500) })
      .eq("event_id", event.id);
    console.error("Stripe webhook processing failed", { eventId: event.id, type: event.type, error: message.slice(0, 300) });
    return new Response("Webhook processing failed", { status: 500 });
  }
});
