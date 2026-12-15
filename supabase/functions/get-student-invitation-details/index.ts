import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const appBaseUrl = Deno.env.get("APP_BASE_URL") ?? "";
let allowedOrigin = "*";
try {
  allowedOrigin = appBaseUrl ? new URL(appBaseUrl).origin : "*";
} catch {
  /* The handler still validates required configuration. */
}

const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Invitation lookup is not configured" }, 500);
  }

  let body: { token?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const token = body.token?.trim() ?? "";
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return json({ error: "Invalid invitation token" }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.rpc("get_student_invitation_details", {
    p_token: token,
  });
  if (error?.code === "PT429") {
    return new Response(JSON.stringify({ error: "Too many invitation lookups. Please try again shortly." }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "60", "Cache-Control": "no-store" },
    });
  }
  if (error) {
    console.error("Could not load student invitation details", {
      code: error.code ?? null,
      message: error.message?.slice(0, 300) ?? null,
    });
    return json({ error: "Could not verify the invitation" }, 500);
  }
  if (!data) {
    return json({ error: "Invitation expired, used or revoked" }, 404);
  }

  return json({ details: data });
});
