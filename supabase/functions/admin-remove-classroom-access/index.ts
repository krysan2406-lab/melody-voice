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
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function publicError(message: string) {
  if (message.includes("OWNER_TRANSFER_REQUIRED")) {
    return { status: 409, message: "This account owns or created a studio. Transfer studio ownership before removing its access." };
  }
  if (message.includes("PLATFORM_ADMIN_PROTECTED")) {
    return { status: 403, message: "Platform administrator accounts cannot be removed from Classroom." };
  }
  if (message.includes("SELF_REMOVAL_NOT_ALLOWED")) {
    return { status: 403, message: "You cannot remove your own account." };
  }
  if (message.includes("NO_ACTIVE_CLASSROOM_ACCESS")) {
    return { status: 409, message: "This account has no active or invited student/teacher access to remove." };
  }
  if (message.includes("TARGET_USER_NOT_FOUND")) {
    return { status: 404, message: "The selected account no longer exists." };
  }
  if (message.includes("TARGET_USER_REQUIRED")) {
    return { status: 400, message: "A target account is required." };
  }
  if (message.includes("PLATFORM_ADMIN_REQUIRED")) {
    return { status: 403, message: "Platform administrator access is required." };
  }
  return { status: 500, message: "Could not remove Classroom access. No changes were made." };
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

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "Invalid request body" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const targetUserId = typeof body.user_id === "string" ? body.user_id.trim() : "";
  const confirmationEmail = typeof body.confirm_email === "string"
    ? body.confirm_email.trim().toLocaleLowerCase()
    : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
    return json({ error: "A valid target account is required." }, 400);
  }
  if (!confirmationEmail || confirmationEmail.length > 254) {
    return json({ error: "Type the account email to confirm this action." }, 400);
  }
  if (targetUserId === user.id) return json({ error: "You cannot remove your own account." }, 403);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: targetResult, error: targetError } = await admin.auth.admin.getUserById(targetUserId);
  if (targetError || !targetResult.user) return json({ error: "The selected account no longer exists." }, 404);
  const targetEmail = (targetResult.user.email ?? "").trim().toLocaleLowerCase();
  if (!targetEmail || targetEmail !== confirmationEmail) {
    return json({ error: "The email confirmation does not match this account. No changes were made." }, 400);
  }

  const { data: result, error: removalError } = await admin.rpc("admin_remove_classroom_access", {
    p_actor_user_id: user.id,
    p_target_user_id: targetUserId,
  });
  if (removalError) {
    console.error("Admin classroom access removal failed", {
      actorUserId: user.id,
      targetUserId,
      code: removalError.code,
      message: removalError.message,
    });
    const mapped = publicError(removalError.message ?? "");
    return json({ error: mapped.message }, mapped.status);
  }

  return json({
    success: true,
    removed_memberships: Number(result?.removed_memberships ?? 0),
    status: "suspended",
    message: "Classroom access removed. Learning and payment history has been preserved.",
  });
});
