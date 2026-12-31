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

  let body: { studio_id?: string; email?: string; subjects?: string[]; lesson_duration_minutes?: number };
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const studioId = body.studio_id?.trim();
  const email = body.email?.trim().toLowerCase();
  const requestedSubjects = body.subjects;
  const lessonDurationMinutes = Number(body.lesson_duration_minutes);
  const validSubjects = Array.isArray(requestedSubjects)
    && requestedSubjects.length >= 1
    && requestedSubjects.length <= 2
    && new Set(requestedSubjects).size === requestedSubjects.length
    && requestedSubjects.every((subject) => subject === "voice" || subject === "piano");
  const subjects = validSubjects
    ? ["voice", "piano"].filter((subject) => requestedSubjects.includes(subject))
    : [];
  if (!studioId || !email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Enter a valid student email address" }, 400);
  }
  if (!validSubjects) {
    return json({ error: "Choose Vokal, Piano or both teaching subjects" }, 400);
  }
  if (![30, 45, 60].includes(lessonDurationMinutes)) {
    return json({ error: "Choose a lesson duration of 30, 45 or 60 minutes" }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = randomToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: invitationId, error: createError } = await admin.rpc("create_student_invitation", {
    p_studio_id: studioId, p_invited_email: email, p_token: token,
    p_invited_by: user.id, p_expires_at: expiresAt, p_subjects: subjects,
    p_lesson_duration_minutes: lessonDurationMinutes,
  });
  if (createError || !invitationId) {
    const errorText = createError?.message ?? "";
    const isForbidden = createError?.code === "42501";
    const isLimited = errorText.toLowerCase().includes("rate limit");
    const subscriptionInactive = errorText.includes("TEACHER_SUBSCRIPTION_INACTIVE");
    const subscriptionRequired = errorText.includes("TEACHER_SUBSCRIPTION_REQUIRED");
    const studentLimitMatch = errorText.match(/TEACHER_STUDENT_LIMIT_REACHED:(\\d+)/);
    console.error("Student invitation record creation failed", {
      code: createError?.code ?? null,
      reason: subscriptionInactive ? "subscription_inactive"
        : subscriptionRequired ? "subscription_required"
        : studentLimitMatch ? "student_limit_reached"
        : isLimited ? "rate_limited" : "other",
      message: errorText.slice(0, 500) || "No invitation ID returned",
    });
    const message = subscriptionInactive
      ? "Your trial or subscription has ended. Open Subscription to activate a plan before inviting more students."
      : subscriptionRequired
        ? "This studio does not have an active subscription yet. Open Subscription or contact support."
        : studentLimitMatch
          ? `Your current plan allows up to ${studentLimitMatch[1]} active or pending students. Upgrade your plan to invite more.`
          : isLimited
            ? "Too many invitations. Please try again later."
            : isForbidden
              ? "You do not have permission to invite students to this studio."
              : "Could not create the invitation.";
    return json({ error: message }, subscriptionInactive || subscriptionRequired || isForbidden ? 403 : isLimited ? 429 : studentLimitMatch ? 409 : 400);
  }

  const invitationUrl = `${parsedBase.origin}/classroom/accept-invitation.html?token=${token}`;
  const safeUrl = escapeHtml(invitationUrl);
  const safeEmail = escapeHtml(email);
  const subjectLabel = subjects.map((subject) => subject === "voice" ? "Vocal" : "Piano").join(" + ");
  const safeSubjectLabel = escapeHtml(subjectLabel);
  const durationLabel = `${lessonDurationMinutes} minutes`;
  let mailResponse: Response;
  let resendErrorBody = "";
  try {
    mailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: sender, to: [email], subject: `Invitasjon til Melody Voice Classroom — ${subjectLabel}, ${durationLabel}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#222">
          <h2>Du er invitert til Melody Voice</h2>
          <p>En invitasjon er opprettet for <strong>${safeEmail}</strong>.</p>
          <div style="margin:20px 0;padding:16px 18px;border:1px solid #e7dfd3;border-radius:10px;background:#faf8f4">
            <p style="margin:0 0 6px;color:#87775e;font-size:11px;letter-spacing:.12em;text-transform:uppercase">Din undervisningsplan</p>
            <p style="margin:0;color:#292722;font-size:16px"><strong>${safeSubjectLabel}</strong></p>
            <p style="margin:6px 0 0;color:#6e685f;font-size:14px">${durationLabel} per undervisningstime</p>
          </div>
          <p>Åpne den sikre lenken for å opprette en konto eller logge inn med denne e-postadressen. Deretter fyller du ut elevprofilen din.</p>
          <p><a href="${safeUrl}" style="display:inline-block;padding:13px 22px;background:#171717;color:#fff;text-decoration:none;border-radius:8px">Åpne invitasjonen</a></p>
          <p>Lenken kan brukes én gang og utløper etter 7 dager. Ignorer denne e-posten dersom du ikke forventet invitasjonen.</p>
        </div>`,
      }),
    });
    if (!mailResponse.ok) {
      resendErrorBody = (await mailResponse.text()).slice(0, 1000);
      console.error("Resend rejected student invitation email", {
        status: mailResponse.status,
        response: resendErrorBody,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Resend request failed before receiving a response", {
      error: message.slice(0, 500),
    });
    mailResponse = new Response(null, { status: 502 });
  }

  if (!mailResponse.ok) {
    const { error: revokeError } = await admin.rpc("revoke_student_invitation", {
      p_invitation_id: invitationId, p_invited_by: user.id,
    });
    if (revokeError) {
      console.error("Failed to revoke invitation after email delivery failure", {
        code: revokeError.code ?? null,
        message: revokeError.message?.slice(0, 500) ?? null,
      });
    }
    return json({ error: "The invitation could not be emailed. Please try again later." }, 502);
  }
  return json({ success: true, expires_at: expiresAt, subjects, lesson_duration_minutes: lessonDurationMinutes });
});
