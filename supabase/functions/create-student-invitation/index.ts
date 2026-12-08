import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const appBaseUrl = Deno.env.get("APP_BASE_URL") ?? "";
let allowedOrigin = "*";
try { allowedOrigin = appBaseUrl ? new URL(appBaseUrl).origin : "*"; } catch { /* configuration is validated in handler */ }

const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const sender = Deno.env.get("RESEND_FROM_EMAIL");
  const baseUrl = Deno.env.get("APP_BASE_URL");

  if (!supabaseUrl || !anonKey || !serviceKey) return json({ error: "Server authentication is not configured" }, 500);
  if (!resendKey || !sender || !baseUrl) return json({ error: "Email delivery is not configured yet" }, 503);
  let parsedBase: URL;
  try { parsedBase = new URL(baseUrl); } catch { return json({ error: "Application URL is invalid" }, 500); }
  if (parsedBase.protocol !== "https:" && parsedBase.hostname !== "localhost") {
    return json({ error: "Application URL must use HTTPS" }, 500);
  }

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: userError } = await caller.auth.getUser();
  if (userError || !user) return json({ error: "Unauthorized" }, 401);

  let body: { studio_id?: string; email?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const studioId = body.studio_id?.trim();
  const email = body.email?.trim().toLowerCase();
  if (!studioId || !email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Enter a valid student email address" }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = randomToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: invitationId, error: createError } = await admin.rpc("create_student_invitation", {
    p_studio_id: studioId, p_invited_email: email, p_token: token,
    p_invited_by: user.id, p_expires_at: expiresAt,
  });
  if (createError || !invitationId) {
    const isForbidden = createError?.code === "42501";
    const isLimited = createError?.message?.toLowerCase().includes("rate limit");
    return json({ error: isForbidden ? "You do not have permission to invite students to this studio."
      : isLimited ? "Too many invitations. Please try again later." : "Could not create the invitation." },
      isForbidden ? 403 : isLimited ? 429 : 400);
  }

  const invitationUrl = `${parsedBase.origin}/classroom/accept-invitation.html?token=${token}`;
  const safeUrl = escapeHtml(invitationUrl);
  const safeEmail = escapeHtml(email);
  let mailResponse: Response;
  try {
    mailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: sender, to: [email], subject: "Invitation to Melody Voice Classroom",
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#222">
          <h2>You've been invited to Melody Voice</h2>
          <p>An invitation was created for <strong>${safeEmail}</strong>.</p>
          <p>Open the secure link, then create your account or sign in using this email address.</p>
          <p><a href="${safeUrl}" style="display:inline-block;padding:13px 22px;background:#171717;color:#fff;text-decoration:none;border-radius:8px">Accept invitation</a></p>
          <p>This link can be used once and expires in 7 days. If you weren't expecting it, ignore this email.</p>
        </div>`,
      }),
    });
  } catch {
    mailResponse = new Response(null, { status: 502 });
  }
  if (!mailResponse.ok) {
    await admin.rpc("revoke_student_invitation", { p_invitation_id: invitationId, p_invited_by: user.id });
    return json({ error: "The invitation could not be emailed. Please try again later." }, 502);
  }
  return json({ success: true, expires_at: expiresAt });
});
