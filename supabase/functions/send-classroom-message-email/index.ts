import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const appBaseUrl = Deno.env.get("APP_BASE_URL") ?? "";
let allowedOrigin = "*";
try { allowedOrigin = appBaseUrl ? new URL(appBaseUrl).origin : "*"; } catch { /* validated in handler */ }

const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

function localeKey(value: string | null | undefined): "no" | "uk" | "ru" | "en" {
  const locale = (value ?? "no").toLowerCase().split("-")[0];
  if (locale === "uk" || locale === "ru" || locale === "en") return locale;
  return "no";
}

const COPY = {
  no: {
    subject: (name: string) => "Ny melding fra " + name + " · Melody Voice",
    preheader: "Du har mottatt en ny melding i Melody Voice Classroom.",
    title: "Du har fått en ny melding",
    intro: "Du har mottatt en ny melding i ditt private undervisningsrom.",
    from: "Fra",
    message: "MELDING",
    open: "ÅPNE SAMTALEN",
    footer: "Du mottar denne e-posten fordi du har en aktiv konto i Melody Voice Classroom.",
    fallback: "Melody Voice",
  },
  uk: {
    subject: (name: string) => "Нове повідомлення від " + name + " · Melody Voice",
    preheader: "Ви отримали нове повідомлення в Melody Voice Classroom.",
    title: "У вас нове повідомлення",
    intro: "Ви отримали нове повідомлення у своєму приватному навчальному кабінеті.",
    from: "Від",
    message: "ПОВІДОМЛЕННЯ",
    open: "ВІДКРИТИ ЛИСТУВАННЯ",
    footer: "Ви отримали цей лист, оскільки маєте активний обліковий запис Melody Voice Classroom.",
    fallback: "Melody Voice",
  },
  ru: {
    subject: (name: string) => "Новое сообщение от " + name + " · Melody Voice",
    preheader: "Вы получили новое сообщение в Melody Voice Classroom.",
    title: "У вас новое сообщение",
    intro: "Вы получили новое сообщение в своём личном учебном кабинете.",
    from: "От",
    message: "СООБЩЕНИЕ",
    open: "ОТКРЫТЬ ПЕРЕПИСКУ",
    footer: "Вы получили это письмо, потому что у вас есть активная учётная запись Melody Voice Classroom.",
    fallback: "Melody Voice",
  },
  en: {
    subject: (name: string) => "New message from " + name + " · Melody Voice",
    preheader: "You received a new message in Melody Voice Classroom.",
    title: "You have a new message",
    intro: "You received a new message in your private lesson space.",
    from: "From",
    message: "MESSAGE",
    open: "OPEN CONVERSATION",
    footer: "You received this email because you have an active Melody Voice Classroom account.",
    fallback: "Melody Voice",
  },
};

function formatDate(value: string, locale: "no" | "uk" | "ru" | "en") {
  const localeTag = locale === "no" ? "nb-NO" : locale === "uk" ? "uk-UA" : locale === "ru" ? "ru-RU" : "en";
  return new Intl.DateTimeFormat(localeTag, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Oslo",
  }).format(new Date(value));
}

function retryDelaySeconds(attempt: number) {
  const schedule = [60, 300, 1800, 7200, 21600];
  return schedule[Math.min(Math.max(attempt - 1, 0), schedule.length - 1)];
}

async function updateFailure(
  admin: ReturnType<typeof createClient>,
  notification: Record<string, any>,
  message: string,
  retryable: boolean,
) {
  const attempts = Number(notification.attempts) || 1;
  const shouldRetry = retryable && attempts < 5;
  const nextAttempt = new Date(Date.now() + retryDelaySeconds(attempts) * 1000).toISOString();
  const { error } = await admin
    .from("classroom_message_email_outbox")
    .update({
      status: shouldRetry ? "pending" : "failed",
      next_attempt_at: shouldRetry ? nextAttempt : new Date().toISOString(),
      locked_until: null,
      last_error: message.slice(0, 1000),
    })
    .eq("id", notification.id)
    .eq("dispatch_token", notification.dispatch_token);
  if (error) {
    console.error("Could not update classroom message email retry state", {
      code: error.code ?? null,
      message: error.message?.slice(0, 300) ?? null,
    });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Server database access is not configured" }, 500);

  let payload: { outbox_id?: string; token?: string };
  try { payload = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }

  const outboxId = payload.outbox_id?.trim();
  const dispatchToken = payload.token?.trim();
  if (!outboxId || !/^[0-9a-f-]{36}$/i.test(outboxId) || !dispatchToken || !/^[a-f0-9]{64}$/i.test(dispatchToken)) {
    return json({ error: "Invalid notification reference" }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let claimed: Record<string, any> | null = null;
  try {
    const { data: notification, error: notificationError } = await admin
      .from("classroom_message_email_outbox")
      .select("id, message_id, recipient_user_id, recipient_role, dispatch_token, status, attempts, next_attempt_at, locked_until, sent_at")
      .eq("id", outboxId)
      .maybeSingle();

    if (notificationError) throw notificationError;
    if (!notification) return json({ error: "Notification not found" }, 404);
    if (notification.dispatch_token !== dispatchToken) return json({ error: "Invalid notification token" }, 401);
    if (notification.status === "sent" || notification.sent_at) {
      return json({ success: true, duplicate: true });
    }
    if (notification.status === "failed") return json({ success: false, skipped: "permanent_failure" }, 200);

    const now = new Date();
    if (notification.next_attempt_at && new Date(notification.next_attempt_at).getTime() > now.getTime()) {
      return json({ success: true, queued: true }, 202);
    }

    const leaseUntil = new Date(now.getTime() + 2 * 60 * 1000).toISOString();
    const nowIso = now.toISOString();
    const { data: claim, error: claimError } = await admin
      .from("classroom_message_email_outbox")
      .update({
        status: "processing",
        attempts: Number(notification.attempts || 0) + 1,
        locked_until: leaseUntil,
        last_attempt_at: nowIso,
      })
      .eq("id", outboxId)
      .eq("dispatch_token", dispatchToken)
      .is("sent_at", null)
      .in("status", ["pending", "processing"])
      .lte("next_attempt_at", nowIso)
      .lt("attempts", 5)
      .or("locked_until.is.null,locked_until.lt." + nowIso)
      .select("id, message_id, recipient_user_id, recipient_role, dispatch_token, attempts")
      .maybeSingle();

    if (claimError) throw claimError;
    if (!claim) return json({ success: true, queued: true }, 202);
    claimed = claim;

    const resendKey = Deno.env.get("RESEND_API_KEY");
    const senderAddress = Deno.env.get("RESEND_FROM_EMAIL");
    const configuredAppUrl = Deno.env.get("APP_BASE_URL");
    if (!resendKey || !senderAddress || !configuredAppUrl) {
      await updateFailure(admin, claimed, "Email delivery configuration is incomplete.", false);
      return json({ error: "Email delivery is not configured" }, 503);
    }

    let appOrigin: string;
    try {
      const parsed = new URL(configuredAppUrl);
      if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") throw new Error("HTTPS is required");
      appOrigin = parsed.origin;
    } catch {
      await updateFailure(admin, claimed, "Application URL is invalid.", false);
      return json({ error: "Application URL is invalid" }, 500);
    }

    const { data: message, error: messageError } = await admin
      .from("classroom_messages")
      .select("id, studio_id, student_profile_id, sender_user_id, body, created_at")
      .eq("id", claimed.message_id)
      .maybeSingle();
    if (messageError) throw messageError;
    if (!message) {
      await updateFailure(admin, claimed, "The source message no longer exists.", false);
      return json({ error: "Source message not found" }, 404);
    }

    const { data: studentProfile, error: studentProfileError } = await admin
      .from("student_profiles")
      .select("id, studio_id, studio_member_id, preferred_name")
      .eq("id", message.student_profile_id)
      .eq("studio_id", message.studio_id)
      .maybeSingle();
    if (studentProfileError) throw studentProfileError;
    if (!studentProfile) {
      await updateFailure(admin, claimed, "The student profile is no longer active.", false);
      return json({ error: "Student profile not found" }, 404);
    }

    const { data: studentMember, error: studentMemberError } = await admin
      .from("studio_members")
      .select("id, user_id, role, status, invited_by")
      .eq("id", studentProfile.studio_member_id)
      .eq("studio_id", message.studio_id)
      .eq("role", "student")
      .eq("status", "active")
      .maybeSingle();
    if (studentMemberError) throw studentMemberError;
    if (!studentMember) {
      await updateFailure(admin, claimed, "The student is no longer an active studio member.", false);
      return json({ error: "Student membership not found" }, 404);
    }

    const { data: senderMembership, error: senderMembershipError } = await admin
      .from("studio_members")
      .select("user_id, role, status")
      .eq("studio_id", message.studio_id)
      .eq("user_id", message.sender_user_id)
      .eq("status", "active")
      .maybeSingle();
    if (senderMembershipError) throw senderMembershipError;
    if (!senderMembership) {
      await updateFailure(admin, claimed, "The sender is no longer an active studio member.", false);
      return json({ error: "Sender membership not found" }, 403);
    }

    const { data: recipientMembership, error: recipientMembershipError } = await admin
      .from("studio_members")
      .select("user_id, role, status")
      .eq("studio_id", message.studio_id)
      .eq("user_id", claimed.recipient_user_id)
      .eq("status", "active")
      .maybeSingle();
    if (recipientMembershipError) throw recipientMembershipError;

    if (!recipientMembership || recipientMembership.role !== claimed.recipient_role || claimed.recipient_user_id === message.sender_user_id) {
      await updateFailure(admin, claimed, "The notification recipient is no longer an eligible studio member.", false);
      return json({ error: "Recipient membership is not valid" }, 403);
    }

    if (senderMembership.role === "student") {
      if (senderMembership.user_id !== studentMember.user_id ||
          !["owner", "teacher"].includes(recipientMembership.role)) {
        await updateFailure(admin, claimed, "Student-to-teacher message recipient validation failed.", false);
        return json({ error: "Message participant validation failed" }, 403);
      }
      if (studentMember.invited_by) {
        const { data: assignedStaff, error: assignedError } = await admin
          .from("studio_members")
          .select("user_id, role, status")
          .eq("studio_id", message.studio_id)
          .eq("user_id", studentMember.invited_by)
          .eq("status", "active")
          .maybeSingle();
        if (assignedError) throw assignedError;
        if (assignedStaff && ["owner", "teacher"].includes(assignedStaff.role) &&
            assignedStaff.user_id !== claimed.recipient_user_id) {
          await updateFailure(admin, claimed, "The notification recipient does not match the student's assigned teacher.", false);
          return json({ error: "Message participant validation failed" }, 403);
        }
      }
    } else if (["owner", "teacher"].includes(senderMembership.role)) {
      if (recipientMembership.role !== "student" || recipientMembership.user_id !== studentMember.user_id) {
        await updateFailure(admin, claimed, "Teacher-to-student message recipient validation failed.", false);
        return json({ error: "Message participant validation failed" }, 403);
      }
    } else {
      await updateFailure(admin, claimed, "The sender role is not permitted to send classroom messages.", false);
      return json({ error: "Sender role is not valid" }, 403);
    }

    const { data: senderProfile, error: senderProfileError } = await admin
      .from("profiles")
      .select("display_name")
      .eq("user_id", message.sender_user_id)
      .maybeSingle();
    if (senderProfileError) throw senderProfileError;

    const { data: recipientProfile, error: recipientProfileError } = await admin
      .from("profiles")
      .select("locale")
      .eq("user_id", claimed.recipient_user_id)
      .maybeSingle();
    if (recipientProfileError) throw recipientProfileError;

    const { data: recipientAuth, error: recipientAuthError } = await admin.auth.admin.getUserById(claimed.recipient_user_id);
    if (recipientAuthError) throw recipientAuthError;
    const recipientEmail = recipientAuth.user?.email?.trim();
    if (!recipientEmail) {
      await updateFailure(admin, claimed, "The recipient does not have an email address on their account.", false);
      return json({ error: "Recipient email is unavailable" }, 422);
    }

    const locale = localeKey(recipientProfile?.locale);
    const copy = COPY[locale];
    const senderName = (senderProfile?.display_name || "").trim() ||
      (senderMembership.role === "student" ? (studentProfile.preferred_name || "").trim() : "") ||
      copy.fallback;
    const safeSenderName = escapeHtml(senderName);
    const safeMessage = escapeHtml(message.body).replace(/\r\n|\r|\n/g, "<br>");
    const formattedDate = formatDate(message.created_at, locale);

    const portalPath = claimed.recipient_role === "student"
      ? "/classroom/student-messages.html"
      : "/classroom/teacher-messages.html?student=" + encodeURIComponent(message.student_profile_id);
    const portalUrl = new URL(portalPath, appOrigin).toString();
    const safePortalUrl = escapeHtml(portalUrl);
    const safeSubjectName = senderName.replace(/[\r\n]+/g, " ").slice(0, 80);
    const subject = copy.subject(safeSubjectName);

    const html = [
      '<!doctype html><html lang="', locale, '"><head><meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width,initial-scale=1">',
      '<meta name="color-scheme" content="light">',
      '<title>', escapeHtml(copy.title), '</title></head>',
      '<body style="margin:0;padding:0;background:#f6f2ec;color:#292722;font-family:Arial,Helvetica,sans-serif;">',
      '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">', escapeHtml(copy.preheader), '</div>',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f6f2ec;padding:32px 12px;">',
      '<tr><td align="center">',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#fffdfa;border:1px solid #e5ddd1;border-radius:12px;overflow:hidden;">',
      '<tr><td align="center" style="padding:30px 24px 24px;background:#f1ece4;border-bottom:1px solid #e5ddd1;">',
      '<div style="font-family:Georgia,serif;font-size:25px;letter-spacing:2px;color:#332f29;">MELODY VOICE</div>',
      '<div style="margin-top:8px;font-size:10px;font-weight:bold;letter-spacing:2px;color:#9c805c;">CLASSROOM · PRIVATE MESSAGE</div>',
      '</td></tr>',
      '<tr><td style="padding:34px 30px 18px;">',
      '<h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:30px;line-height:1.2;font-weight:normal;color:#302c26;">', escapeHtml(copy.title), '</h1>',
      '<p style="margin:0;color:#777065;font-size:15px;line-height:1.7;">', escapeHtml(copy.intro), '</p>',
      '</td></tr>',
      '<tr><td style="padding:10px 30px 22px;">',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f5f0e8;border:1px solid #e7ded1;border-radius:9px;">',
      '<tr><td style="padding:20px 22px 8px;">',
      '<div style="font-size:10px;letter-spacing:1.6px;font-weight:bold;color:#a1845e;">', escapeHtml(copy.message), '</div>',
      '<div style="margin-top:12px;font-size:13px;color:#71695d;">', escapeHtml(copy.from), ' <strong style="color:#38332c;">', safeSenderName, '</strong></div>',
      '</td></tr>',
      '<tr><td style="padding:8px 22px 18px;">',
      '<div style="font-size:15px;line-height:1.75;color:#37332d;white-space:normal;word-break:break-word;">', safeMessage, '</div>',
      '<div style="margin-top:16px;font-size:11px;color:#968b7d;">', escapeHtml(formattedDate), '</div>',
      '</td></tr></table>',
      '</td></tr>',
      '<tr><td align="center" style="padding:6px 30px 30px;">',
      '<a href="', safePortalUrl, '" style="display:inline-block;padding:15px 25px;background:#302c26;border:1px solid #302c26;border-radius:6px;color:#fffdfa;text-decoration:none;font-size:11px;font-weight:bold;letter-spacing:1px;">',
      escapeHtml(copy.open), ' ↗</a>',
      '<p style="margin:22px 0 0;font-size:11px;line-height:1.6;color:#948a7c;">', escapeHtml(copy.footer), '</p>',
      '</td></tr>',
      '</table>',
      '<div style="padding:18px 10px 0;text-align:center;color:#a09587;font-size:10px;letter-spacing:1.2px;">MELODY VOICE CLASSROOM</div>',
      '</td></tr></table></body></html>',
    ].join("");

    const textBody = [
      copy.title,
      "",
      copy.from + ": " + senderName,
      "",
      message.body,
      "",
      copy.open + ": " + portalUrl,
      "",
      copy.footer,
    ].join("\n");

    const idempotencyKey = "classroom-message:" + message.id + ":recipient:" + claimed.recipient_user_id;
    let resendResponse: Response;
    let resendText = "";
    try {
      resendResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + resendKey,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          from: senderAddress,
          to: [recipientEmail],
          subject,
          html,
          text: textBody,
        }),
      });
      resendText = (await resendResponse.text()).slice(0, 1000);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      await updateFailure(admin, claimed, detail || "Resend request failed.", true);
      return json({ error: "Email delivery could not be reached" }, 503);
    }

    let resendData: { id?: string; message?: string; error?: string } = {};
    try { resendData = resendText ? JSON.parse(resendText) : {}; } catch { /* non-JSON error response */ }

    if (!resendResponse.ok) {
      const retryable = resendResponse.status === 409 || resendResponse.status === 429 || resendResponse.status >= 500;
      const detail = resendData.message || resendData.error || ("Resend returned HTTP " + resendResponse.status);
      await updateFailure(admin, claimed, detail, retryable);
      console.error("Classroom message email delivery failed", {
        status: resendResponse.status,
        retryable,
        messageId: message.id,
        recipientUserId: claimed.recipient_user_id,
      });
      return json({ error: "Email delivery failed" }, retryable ? 503 : 422);
    }

    const { error: sentUpdateError } = await admin
      .from("classroom_message_email_outbox")
      .update({
        status: "sent",
        sent_at: new Date().toISOString(),
        locked_until: null,
        resend_email_id: resendData.id ?? null,
        last_error: null,
      })
      .eq("id", claimed.id)
      .eq("dispatch_token", dispatchToken);

    if (sentUpdateError) throw sentUpdateError;
    return json({ success: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (claimed) await updateFailure(admin, claimed, detail || "Unexpected email dispatch error.", true);
    console.error("Classroom message email dispatch failed", {
      message: detail.slice(0, 500),
      outboxId,
    });
    return json({ error: "Email notification could not be processed" }, 500);
  }
});
