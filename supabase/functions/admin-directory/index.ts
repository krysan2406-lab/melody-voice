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

function safePage(value: unknown, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(1, Math.min(10000, Math.floor(n))) : fallback;
}
function text(value: unknown, max = 120) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function paginate<T>(rows: T[], page: number, pageSize: number) {
  const start = (page - 1) * pageSize;
  return rows.slice(start, start + pageSize);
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

  let body: Record<string, unknown> = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed;
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const section = text(body.section, 20);
  if (section !== "users" && section !== "studios") return json({ error: "Unsupported directory section" }, 400);
  const search = text(body.search, 120).toLocaleLowerCase();
  const page = safePage(body.page, 1);
  const pageSize = Math.max(10, Math.min(50, safePage(body.pageSize, 25)));
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    let items: Record<string, unknown>[] = [];
    let capped = false;

    if (section === "users") {
      // Auth Admin is server-only. The 1,000-user batch keeps the directory bounded for this beta.
      const { data: authData, error: authError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (authError) throw new Error("Could not read Auth user directory");
      const authUsers = authData.users ?? [];
      capped = authUsers.length === 1000;

      const ids = authUsers.map((item) => item.id);
      const { data: profiles, error: profilesError } = ids.length
        ? await admin.from("profiles").select("user_id,display_name,locale").in("user_id", ids)
        : { data: [], error: null };
      if (profilesError) throw new Error("Could not read profile directory");
      const profileById = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));

      const { data: membershipRows, error: membershipError } = ids.length
        ? await admin.from("studio_members")
            .select("user_id,studio_id,role,status,archived_at")
            .in("user_id", ids)
        : { data: [], error: null };
      if (membershipError) throw new Error("Could not read account classroom memberships");

      const { data: studioRows, error: studiosError } = await admin
        .from("studios")
        .select("id,name,created_by");
      if (studiosError) throw new Error("Could not read studio names for account memberships");

      const studioById = new Map((studioRows ?? []).map((studio) => [studio.id, studio]));
      const membershipsByUser = new Map<string, Array<Record<string, unknown>>>();
      for (const member of membershipRows ?? []) {
        const studio = studioById.get(member.studio_id);
        const current = membershipsByUser.get(member.user_id) ?? [];
        current.push({
          studio_id: member.studio_id,
          studio_name: studio?.name ?? "Studio",
          role: member.role,
          status: member.status,
          archived_at: member.archived_at ?? null,
        });
        membershipsByUser.set(member.user_id, current);
      }

      const { data: platformAdminIds, error: platformAdminsError } = ids.length
        ? await admin.rpc("admin_get_platform_admin_ids", { p_user_ids: ids })
        : { data: [], error: null };
      if (platformAdminsError) throw new Error("Could not verify protected platform accounts");
      const platformAdminSet = new Set(platformAdminIds ?? []);
      const studioCreatorSet = new Set((studioRows ?? []).map((studio) => studio.created_by));

      items = authUsers.map((account) => {
        const profile = profileById.get(account.id);
        const memberships = membershipsByUser.get(account.id) ?? [];
        const hasOwnerMembership = memberships.some((member) => member.role === "owner");
        const hasRemovableMembership = memberships.some((member) =>
          (member.role === "student" || member.role === "teacher")
          && (member.status === "active" || member.status === "invited")
        );
        const hasTeacherMembership = memberships.some((member) =>
          member.role === "teacher" && (member.status === "active" || member.status === "invited")
        );
        const hasOffboardedTeacherMembership = memberships.some((member) =>
          member.role === "teacher" && member.status === "suspended" && Boolean(member.archived_at)
        );
        const hasActiveStudentMembership = memberships.some((member) =>
          member.role === "student" && member.status === "active"
        );
        const isPlatformAdmin = platformAdminSet.has(account.id);
        const isStudioCreator = studioCreatorSet.has(account.id);
        const banned = Boolean(account.banned_until && new Date(account.banned_until).getTime() > Date.now());
        const confirmed = Boolean(account.email_confirmed_at || account.phone_confirmed_at);
        return {
          id: account.id,
          email: account.email ?? "",
          display_name: profile?.display_name ?? "",
          locale: profile?.locale ?? "",
          status: banned ? "banned" : confirmed ? "confirmed" : "unconfirmed",
          created_at: account.created_at,
          last_sign_in_at: account.last_sign_in_at ?? null,
          email_confirmed_at: account.email_confirmed_at ?? null,
          memberships,
          is_platform_admin: isPlatformAdmin,
          is_studio_creator: isStudioCreator,
          has_owner_membership: hasOwnerMembership,
          has_active_student_membership: hasActiveStudentMembership,
          has_offboarded_teacher_membership: hasOffboardedTeacherMembership,
          can_offboard_teacher: hasTeacherMembership && !isPlatformAdmin && !hasOwnerMembership,
          can_retry_teacher_cleanup: hasOffboardedTeacherMembership && !hasTeacherMembership && !isPlatformAdmin && !hasOwnerMembership,
          can_remove_access: hasRemovableMembership && !isPlatformAdmin && !hasOwnerMembership && !isStudioCreator,
        };
      });
      items.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      if (search) {
        items = items.filter((item) =>
          [item.email, item.display_name, item.locale, item.id].some((value) =>
            String(value ?? "").toLocaleLowerCase().includes(search)
          )
        );
      }
    } else {
      const [studioResult, memberResult, subscriptionResult] = await Promise.all([
        admin.from("studios")
          .select("id,name,timezone,created_by,created_at,teaching_subjects,default_lesson_duration_minutes")
          .order("created_at", { ascending: false }),
        admin.from("studio_members").select("studio_id,role,status"),
        admin.from("teacher_subscriptions")
          .select("studio_id,plan_key,status,currency,current_period_end,trial_end"),
      ]);
      if (studioResult.error) throw new Error("Could not read studio directory");
      if (memberResult.error) throw new Error("Could not read studio membership summary");
      if (subscriptionResult.error) throw new Error("Could not read studio subscription summary");

      const studios = studioResult.data ?? [];
      const members = memberResult.data ?? [];
      const subscriptions = subscriptionResult.data ?? [];
      const creatorIds = [...new Set(studios.map((studio) => studio.created_by))];
      const { data: creators, error: creatorError } = creatorIds.length
        ? await admin.from("profiles").select("user_id,display_name").in("user_id", creatorIds)
        : { data: [], error: null };
      if (creatorError) throw new Error("Could not read studio creator profiles");
      const creatorById = new Map((creators ?? []).map((profile) => [profile.user_id, profile]));

      items = studios.map((studio) => {
        const studioMembers = members.filter((member) => member.studio_id === studio.id);
        const active = studioMembers.filter((member) => member.status === "active");
        const subscription = subscriptions.find((item) => item.studio_id === studio.id) ?? null;
        const creator = creatorById.get(studio.created_by);
        return {
          id: studio.id,
          name: studio.name,
          timezone: studio.timezone,
          owner_name: creator?.display_name ?? "",
          created_at: studio.created_at,
          teaching_subjects: studio.teaching_subjects ?? [],
          default_lesson_duration_minutes: studio.default_lesson_duration_minutes,
          active_members: active.length,
          teachers: active.filter((member) => member.role === "owner" || member.role === "teacher").length,
          students: active.filter((member) => member.role === "student").length,
          subscription: subscription ? {
            plan: subscription.plan_key,
            status: subscription.status,
            currency: subscription.currency,
            current_period_end: subscription.current_period_end,
            trial_end: subscription.trial_end,
          } : null,
        };
      });
      if (search) {
        items = items.filter((item) =>
          [item.name, item.timezone, item.owner_name, item.id].some((value) =>
            String(value ?? "").toLocaleLowerCase().includes(search)
          )
        );
      }
    }

    const total = items.length;
    const auditAction = section === "users" ? "admin.directory.users_viewed" : "admin.directory.studios_viewed";
    const { error: auditError } = await admin.rpc("log_platform_admin_audit", {
      p_actor_user_id: user.id,
      p_action: auditAction,
      p_target_type: "platform",
      p_target_id: section,
      p_details: { page, page_size: pageSize, search_applied: Boolean(search), result_count: total },
    });
    if (auditError) console.error("Admin directory audit write failed", { code: auditError.code });

    return json({
      section,
      page,
      page_size: pageSize,
      total,
      items: paginate(items, page, pageSize),
      capped,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown admin directory error";
    console.error("Admin directory request failed", { userId: user.id, section, error: message });
    return json({ error: "Could not load the admin directory" }, 500);
  }
});
