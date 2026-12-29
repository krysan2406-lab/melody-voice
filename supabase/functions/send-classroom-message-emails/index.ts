import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type QueueItem = {
  outbox_id: string;
  lease_id: string;
  message_id: string;
  recipient_user_id: string;
  recipient_email: string | null;
  recipient_name: string;
  recipient_locale: string;
  recipient_role: string | null;
  sender_name: string;
  sender_role: string | null;
  student_profile_id: string;
  message_body: string;
  message_created_at: string;
  attempt_count: number;
};

const copy = {
  no: {
    subject: (name: string) => "Ny melding fra " + name + " · Melody Voice",
    preheader: "Du har mottatt en ny melding i Melody Voice Classroom.",
    title: "Du har fått en ny melding",
    intro: (name: string) => name + " har sendt deg en melding i Melody Voice Classroom.",
    button: "ÅPNE MELDINGEN",
    hint: "Du kan lese hele meldingen ovenfor og svare direkte i portalen.",
    footer: "Du mottar denne e-posten fordi du har en konto i Melody Voice Classroom.",
  },
  uk: {
    subject: (name: string) => "Нове повідомлення від " + name + " · Melody Voice",
    preheader: "Ви отримали нове повідомлення в Melody Voice Classroom.",
    title: "У вас нове повідомлення",
    intro: (name: string) => name + " надіслав(-ла) вам повідомлення в Melody Voice Classroom.",
    button: "ВІДКРИТИ ПОВІДОМЛЕННЯ",
    hint: "Повний текст повідомлення наведено вище. Ви можете відповісти безпосередньо в порталі.",
    footer: "Ви отримали цей лист, оскільки маєте обліковий запис у Melody Voice Classroom.",
  },
  ru: {
    subject: (name: string) => "Новое сообщение от " + name + " · Melody Voice",
    preheader: "Вы получили новое сообщение в Melody Voice Classroom.",
    title: "У вас новое сообщение",
    intro: (name: string) => name + " отправил(-а) вам сообщение в Melody Voice Classroom.",
    button: "ОТКРЫТЬ СООБЩЕНИЕ",
    hint: "Полный текст сообщения приведён выше. Вы можете ответить прямо в портале.",
    footer: "Вы получили это письмо, поскольку у вас есть аккаунт в Melody Voice Classroom.",
  },
  en: {
    subject: (name: string) => "New message from " + name + " · Melody Voice",
    preheader: "You have received a new message in Melody Voice Classroom.",
    title: "You have a new message",
    intro: (name: string) => name + " sent you a message in Melody Voice Classroom.",
    button: "OPEN MESSAGE",
    hint: "The full message is shown above. You can reply directly in the portal.",
    footer: "You received this email because you have an account in Melody Voice Classroom.",
  },
} as const;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

function safeSubjectName(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim().slice(0, 100) || "Melody Voice";
}

function localeOf(value: string) {
  if (value === "uk" || value === "ru" || value === "en") return value;
  return "no";
}

function localeTag(locale: keyof typeof copy) {
  return ({ no: "nb-NO", uk: "uk-UA", ru: "ru-RU", en: "en-GB" })[locale];
}

function formatMessageDate(value: string, locale: keyof typeof copy) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(localeTag(locale), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Oslo",
  }).format(date);
}

function portalLink(baseUrl: URL, row: QueueItem) {
  const path = row.recipient_role === "student"
    ? "/classroom/student-messages.html"
    : "/classroom/teacher-messages.html?student=" + encodeURIComponent(row.student_profile_id);
  return new URL(path, baseUrl.origin + "/").toString();
}

function renderEmail(row: QueueItem, appBaseUrl: URL) {
  const locale = localeOf(row.recipient_locale);
  const labels = copy[locale];
  const senderName = safeSubjectName(row.sender_name);
  const subject = labels.subject(senderName);
  const url = portalLink(appBaseUrl, row);
  const date = formatMessageDate(row.message_created_at, locale);
  const messageText = row.message_body.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const safeMessage = escapeHtml(messageText);
  const safeSender = escapeHtml(senderName);
  const safeUrl = escapeHtml(url);
  const safeTitle = escapeHtml(labels.title);
  const safeIntro = escapeHtml(labels.intro(senderName));
  const safeButton = escapeHtml(labels.button);
  const safeHint = escapeHtml(labels.hint);
  const safeFooter = escapeHtml(labels.footer);
  const safeDate = escapeHtml(date);
  const language = locale === "uk" ? "uk" : locale === "ru" ? "ru" : locale === "en" ? "en" : "no";

  const dateHtml = date
    ? '<div style="margin-top:7px;font-size:12px;color:#938879;">' + safeDate + '</div>'
    : "";

  const html = '<!doctype html><html lang="' + language + '">' +
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:32px 14px;background:#f5f1ea;color:#292722;font-family:Arial,Helvetica,sans-serif;">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' + escapeHtml(labels.preheader) + '</div>' +
    '<div style="max-width:600px;margin:0 auto;background:#fffdfa;border:1px solid #e7dfd3;border-radius:12px;overflow:hidden;">' +
    '<div style="padding:30px 34px 24px;text-align:center;border-bottom:1px solid #e9e1d6;">' +
    '<div style="font-family:Georgia,serif;font-size:24px;letter-spacing:2px;color:#302b24;">MELODY VOICE</div>' +
    '<div style="margin-top:8px;font-size:10px;letter-spacing:2px;color:#a48a67;">CLASSROOM · PRIVATE MESSAGE</div>' +
    '</div><div style="padding:34px;">' +
    '<h1 style="margin:0 0 12px;font-family:Georgia,serif;font-weight:400;font-size:32px;line-height:1.2;color:#302b24;">' + safeTitle + '</h1>' +
    '<p style="margin:0 0 24px;font-size:15px;line-height:1.7;color:#766f64;">' + safeIntro + '</p>' +
    '<div style="padding:22px 22px 18px;background:#f5f0e8;border:1px solid #e6dccd;border-radius:8px;">' +
    '<div style="font-size:10px;font-weight:bold;letter-spacing:1.6px;color:#a1845c;">' + safeSender.toUpperCase() + '</div>' +
    dateHtml +
    '<div style="margin-top:17px;font-size:15px;line-height:1.75;color:#39342d;white-space:pre-wrap;overflow-wrap:anywhere;">' + safeMessage + '</div>' +
    '</div><p style="margin:22px 0;font-size:13px;line-height:1.6;color:#82796d;">' + safeHint + '</p>' +
    '<div style="text-align:center;margin:28px 0 8px;">' +
    '<a href="' + safeUrl + '" style="display:inline-block;padding:15px 26px;background:#292722;border:1px solid #a98b61;border-radius:6px;color:#f8f3eb;text-decoration:none;font-size:11px;font-weight:bold;letter-spacing:1.1px;">' +
    safeButton + ' ↗</a></div></div>' +
    '<div style="padding:18px 26px;background:#f8f5ef;border-top:1px solid #e9e1d6;text-align:center;">' +
    '<p style="margin:0;font-size:11px;line-height:1.6;color:#928879;">' + safeFooter + '</p>' +
    '<p style="margin:9px 0 0;font-size:10px;letter-spacing:1.5px;color:#a48a67;">MELODY VOICE CLASSROOM</p>' +
    '</div></div></body></html>';

  const text = [
    "MELODY VOICE · CLASSROOM",
    "",
    labels.title,
    labels.intro(senderName),
    date ? "\n" + date : "",
    "",
    messageText,
    "",
    labels.hint,
    "",
    labels.button + ": " + url,
    "",
    labels.footer,
  ].join("\n");

  return { subject, html, text };
}

async function markFailed(
  admin: ReturnType<typeof createClient>,
  row: QueueItem,
  message: string,
  retryable: boolean,
) {
  const { data: marked, error } = await admin.rpc("mark_classroom_message_email_failed", {
    p_outbox_id: row.outbox_id,
    p_lease_id: row.lease_id,
    p_error: message.slice(0, 900),
    p_retryable: retryable,
  });
  if (error || marked !== true) {
    console.error("Could not update classroom email failure state; claim may be stale.", {
      outbox_id: row.outbox_id,
      code: error?.code ?? null,
    });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const sender = Deno.env.get("RESEND_FROM_EMAIL");
  const configuredAppUrl = Deno.env.get("APP_BASE_URL");

  if (!supabaseUrl || !serviceKey || !resendKey || !sender || !configuredAppUrl) {
    console.error("Classroom email worker is missing required server configuration.");
    return json({ error: "Email delivery is not configured." }, 503);
  }

  let appBaseUrl: URL;
  try {
    appBaseUrl = new URL(configuredAppUrl);
  } catch {
    return json({ error: "Application URL is invalid." }, 500);
  }
  if (appBaseUrl.protocol !== "https:" && appBaseUrl.hostname !== "localhost") {
    return json({ error: "Application URL must use HTTPS." }, 500);
  }

  const hookSecret = req.headers.get("x-classroom-email-hook-secret");
  if (!hookSecret) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authorized, error: authorizationError } = await admin.rpc(
    "verify_classroom_message_email_hook_secret",
    { p_secret: hookSecret },
  );
  if (authorizationError || authorized !== true) {
    console.warn("Rejected classroom email dispatch request.");
    return json({ error: "Unauthorized" }, 401);
  }

  const { data: rows, error: claimError } = await admin.rpc(
    "claim_classroom_message_email_outbox",
    { p_limit: 10 },
  );
  if (claimError) {
    console.error("Could not claim classroom email notifications", {
      code: claimError.code ?? null,
      message: claimError.message?.slice(0, 400) ?? null,
    });
    return json({ error: "Could not load email notifications." }, 500);
  }

  const queue = (rows ?? []) as QueueItem[];
  const result = { claimed: queue.length, sent: 0, retried: 0, failed: 0 };

  for (const row of queue) {
    if (!row.recipient_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.recipient_email)) {
      await markFailed(admin, row, "Recipient account does not have a valid email address.", false);
      result.failed += 1;
      continue;
    }

    if (!["student", "owner", "teacher"].includes(row.recipient_role ?? "")) {
      await markFailed(admin, row, "Recipient is no longer an active classroom member.", false);
      result.failed += 1;
      continue;
    }

    if (!row.message_body?.trim()) {
      await markFailed(admin, row, "Message body is empty.", false);
      result.failed += 1;
      continue;
    }

    const email = renderEmail(row, appBaseUrl);
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + resendKey,
          "Content-Type": "application/json",
          "Idempotency-Key": "melody-voice-classroom-message-" + row.outbox_id,
        },
        body: JSON.stringify({
          from: sender,
          to: [row.recipient_email],
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        const responseText = (await response.text()).slice(0, 700);
        const retryable = response.status === 429 || response.status >= 500;
        const errorText = "Resend returned HTTP " + response.status + ": " +
          (responseText || "No response body");
        await markFailed(admin, row, errorText, retryable);
        if (retryable) result.retried += 1;
        else result.failed += 1;
      } else {
        const responseData = await response.json().catch(() => ({}));
        const providerMessageId = typeof responseData?.id === "string" ? responseData.id : "";
        const { data: marked, error: markError } = await admin.rpc(
          "mark_classroom_message_email_sent",
          {
            p_outbox_id: row.outbox_id,
            p_lease_id: row.lease_id,
            p_provider_message_id: providerMessageId,
          },
        );
        if (markError || marked !== true) {
          console.error("Email accepted but outbox state could not be marked sent.", {
            outbox_id: row.outbox_id,
            code: markError?.code ?? null,
          });
        } else {
          result.sent += 1;
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network request failed.";
      await markFailed(admin, row, message, true);
      result.retried += 1;
    }

    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  return json({ success: true, ...result });
});
