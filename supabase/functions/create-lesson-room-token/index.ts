import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import { importPKCS8, SignJWT } from "npm:jose@5.9.6";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function readKeySet(name: string): string | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.default === "string" ? parsed.default : null;
  } catch {
    return null;
  }
}

function getPublishableKey(): string | null {
  return readKeySet("SUPABASE_PUBLISHABLE_KEYS") ??
    Deno.env.get("SUPABASE_ANON_KEY");
}

function encodeDerLength(length: number): Uint8Array {
  if (length < 0x80) return new Uint8Array([length]);
  const bytes: number[] = [];
  for (let value = length; value > 0; value = Math.floor(value / 256)) bytes.unshift(value & 0xff);
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function der(tag: number, value: Uint8Array): Uint8Array {
  const length = encodeDerLength(value.length);
  const result = new Uint8Array(1 + length.length + value.length);
  result[0] = tag;
  result.set(length, 1);
  result.set(value, 1 + length.length);
  return result;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function pkcs1ToPkcs8(pem: string): string {
  const base64 = pem.replace("-----BEGIN RSA PRIVATE KEY-----", "")
    .replace("-----END RSA PRIVATE KEY-----", "").replace(/\s/g, "");
  const pkcs1 = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  const rsaAlgorithm = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ]);
  const body = concatBytes(version, rsaAlgorithm, der(0x04, pkcs1));
  const encoded = der(0x30, body);
  let binary = "";
  for (const byte of encoded) binary += String.fromCharCode(byte);
  const lines = btoa(binary).match(/.{1,64}/g)?.join("\n") ?? "";
  return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
}

async function importJaasPrivateKey(pemValue: string) {
  const normalized = pemValue
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();

  // PKCS#1 RSA PEM: convert the DER payload to PKCS#8 for jose.
  if (normalized.includes("-----BEGIN RSA PRIVATE KEY-----")) {
    return await importPKCS8(pkcs1ToPkcs8(normalized), "RS256");
  }

  // Standard PKCS#8 PEM.
  if (normalized.includes("-----BEGIN PRIVATE KEY-----")) {
    return await importPKCS8(normalized, "RS256");
  }

  // Some editors/secret managers may have stored only the Base64 body
  // without the PEM BEGIN/END lines. The MII... prefix is typical of
  // a DER-encoded PKCS#8 PrivateKeyInfo structure.
  const base64 = normalized.replace(/\s/g, "");
  if (/^MII[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    const lines = base64.match(/.{1,64}/g)?.join("\n") ?? "";
    const wrappedPem = `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
    return await importPKCS8(wrappedPem, "RS256");
  }

  throw new Error("Unsupported JaaS private key format");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "Authentication required" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const jaasAppId = Deno.env.get("JAAS_APP_ID");
  const jaasKeyId = Deno.env.get("JAAS_API_KEY_ID");
  const jaasPrivateKey = Deno.env.get("JAAS_PRIVATE_KEY");
  const publishable = getPublishableKey();

  if (!supabaseUrl || !publishable) {
    console.error("Supabase server configuration is incomplete");
    return json({ error: "Video service is not configured" }, 503);
  }
  if (!jaasAppId || !jaasKeyId || !jaasPrivateKey) {
    console.error("JaaS server configuration is incomplete");
    return json({ error: "Video service is not configured" }, 503);
  }

  const caller = createClient(supabaseUrl, publishable, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await caller.auth.getUser();
  if (authError || !user) return json({ error: "Invalid session" }, 401);

  let body: { lesson_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const lessonId = body.lesson_id?.trim();
  if (!lessonId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(lessonId)) {
    return json({ error: "A valid lesson ID is required" }, 400);
  }

  // Read lesson and membership data using the caller's JWT. This deliberately
  // relies on the existing authenticated RLS policies instead of bypassing them.
  const { data: lesson, error: lessonError } = await caller
    .from("lessons")
    .select("id, studio_id, student_profile_id, teacher_user_id, subject, starts_at, duration_minutes, status")
    .eq("id", lessonId)
    .maybeSingle();

  if (lessonError) {
    console.error("Lesson lookup failed", { code: lessonError.code });
    return json({ error: "Could not verify this lesson" }, 500);
  }
  if (!lesson || lesson.status !== "scheduled") {
    return json({ error: "This lesson is not available for a video meeting" }, 404);
  }

  let role: "teacher" | "student" | null = null;
  let displayName = user.email?.split("@")[0] || "Melody Voice participant";

  if (lesson.teacher_user_id === user.id) {
    const { data: staff, error: staffError } = await caller
      .from("studio_members")
      .select("role, status")
      .eq("studio_id", lesson.studio_id)
      .eq("user_id", user.id)
      .in("role", ["owner", "teacher"])
      .eq("status", "active")
      .maybeSingle();

    if (staffError) {
      console.error("Teacher membership lookup failed", { code: staffError.code });
      return json({ error: "Could not verify lesson access" }, 500);
    }
    if (staff) role = "teacher";
  }

  if (!role) {
    const { data: studentProfile, error: studentError } = await caller
      .from("student_profiles")
      .select("id, studio_id, studio_member_id, preferred_name")
      .eq("id", lesson.student_profile_id)
      .eq("studio_id", lesson.studio_id)
      .maybeSingle();

    if (studentError) {
      console.error("Student profile lookup failed", { code: studentError.code });
      return json({ error: "Could not verify lesson access" }, 500);
    }

    if (studentProfile) {
      const { data: member, error: memberError } = await caller
        .from("studio_members")
        .select("role, status, user_id")
        .eq("id", studentProfile.studio_member_id)
        .eq("studio_id", lesson.studio_id)
        .eq("user_id", user.id)
        .eq("role", "student")
        .eq("status", "active")
        .maybeSingle();

      if (memberError) {
        console.error("Student membership lookup failed", { code: memberError.code });
        return json({ error: "Could not verify lesson access" }, 500);
      }
      if (member) {
        role = "student";
        displayName = studentProfile.preferred_name?.trim() || displayName;
      }
    }
  }

  if (!role) return json({ error: "You do not have access to this lesson" }, 403);

  if (role === "teacher") {
    const { data: profile, error: profileError } = await caller
      .from("profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();
    if (profileError) {
      console.error("Teacher profile lookup failed", { code: profileError.code });
      return json({ error: "Could not load your profile" }, 500);
    }
    displayName = profile?.display_name?.trim() || displayName;
  }

  let signingKey: CryptoKey;
  try {
    signingKey = await importJaasPrivateKey(jaasPrivateKey);
  } catch (error) {
    console.error("JaaS private key could not be imported", {
      message: error instanceof Error ? error.message : "Unknown key error",
    });
    return json({ error: "Video service credentials are invalid" }, 503);
  }

  const room = `lesson-${lesson.id}`;
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + 2 * 60 * 60;

  try {
    const jwt = await new SignJWT({
      room,
      context: {
        user: {
          id: user.id,
          name: displayName,
          ...(user.email ? { email: user.email } : {}),
          moderator: role === "teacher" ? "true" : "false",
        },
        features: {
          livestreaming: false,
          recording: false,
          transcription: false,
          "outbound-call": false,
          "inbound-call": false,
          "sip-outbound-call": false,
          "sip-inbound-call": false,
        },
        room: { regex: false },
      },
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: jaasKeyId })
      .setAudience("jitsi")
      .setIssuer("chat")
      .setSubject(jaasAppId)
      .setIssuedAt(now)
      .setNotBefore(now - 5)
      .setExpirationTime(expiresAt)
      .sign(signingKey);

    return json({
      jwt,
      app_id: jaasAppId,
      room_name: `${jaasAppId}/${room}`,
      display_name: displayName,
      role,
      studio_id: lesson.studio_id,
      expires_at: new Date(expiresAt * 1000).toISOString(),
      subject: lesson.subject,
      duration_minutes: lesson.duration_minutes,
    });
  } catch (error) {
    console.error("JaaS JWT signing failed", {
      message: error instanceof Error ? error.message : "Unknown signing error",
    });
    return json({ error: "Could not create a secure meeting token" }, 500);
  }
});
