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

function mapRpcError(message: string) {
  if (message.includes("OWNER_TRANSFER_REQUIRED")) {
    return { status: 409, message: "This account owns or created a studio. Transfer studio ownership before offboarding this teacher." };
  }
  if (message.includes("PLATFORM_ADMIN_PROTECTED")) {
    return { status: 403, message: "Platform administrator accounts cannot be offboarded." };
  }
  if (message.includes("SELF_OFFBOARD_NOT_ALLOWED")) {
    return { status: 403, message: "You cannot offboard your own account." };
  }
  if (message.includes("ACTIVE_STRIPE_SUBSCRIPTION_MUST_BE_CANCELLED")) {
    return { status: 409, message: "Cancel the teacher's active Stripe subscription before offboarding." };
  }
  if (message.includes("NO_ACTIVE_TEACHER_ACCESS")) {
    return { status: 409, message: "This account has no active or invited teacher membership to offboard." };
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
  return { status: 500, message: "Could not offboard this teacher. No Classroom access changes were made." };
}

type StorageFile = { path: string; size: number };

async function listAllFiles(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  folder: string,
): Promise<StorageFile[]> {
  const files: StorageFile[] = [];
  const pending = [folder];
  while (pending.length) {
    const current = pending.pop()!;
    let offset = 0;
    while (true) {
      const { data, error } = await admin.storage.from(bucket).list(current, {
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new Error(`Could not list ${bucket} files`);
      const entries = data ?? [];
      for (const entry of entries) {
        const path = current ? `${current}/${entry.name}` : entry.name;
        if (entry.id === null) {
          pending.push(path);
        } else {
          files.push({ path, size: Number(entry.metadata?.size ?? 0) || 0 });
          if (files.length > 5000) throw new Error("Storage cleanup exceeds the safe file-count limit.");
        }
      }
      if (entries.length < 1000) break;
      offset += entries.length;
    }
  }
  return files;
}

async function removeFiles(
  admin: ReturnType<typeof createClient>,
  bucket: string,
  paths: string[],
): Promise<{ removed: number; error?: string }> {
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const { data, error } = await admin.storage.from(bucket).remove(batch);
    if (error) return { removed, error: error.message };
    removed += data?.length ?? batch.length;
  }
  return { removed };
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
  if (targetUserId === user.id) return json({ error: "You cannot offboard your own account." }, 403);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: targetResult, error: targetError } = await admin.auth.admin.getUserById(targetUserId);
  if (targetError || !targetResult.user) return json({ error: "The selected account no longer exists." }, 404);
  const targetEmail = (targetResult.user.email ?? "").trim().toLocaleLowerCase();
  if (!targetEmail || targetEmail !== confirmationEmail) {
    return json({ error: "The email confirmation does not match this account. No changes were made." }, 400);
  }

  const { data: result, error: offboardError } = await admin.rpc("admin_offboard_teacher", {
    p_actor_user_id: user.id,
    p_target_user_id: targetUserId,
  });
  if (offboardError) {
    console.error("Admin teacher offboarding failed", {
      actorUserId: user.id,
      targetUserId,
      code: offboardError.code,
      message: offboardError.message,
    });
    const mapped = mapRpcError(offboardError.message ?? "");
    return json({ error: mapped.message }, mapped.status);
  }

  // Remove only the teacher's personal avatar path. Do not sweep all files owned by the user.
  let avatarFilesRemoved = 0;
  let avatarBytesFreed = 0;
  let avatarCleanupError: string | null = null;
  try {
    const avatarFiles = await listAllFiles(admin, "teacher-avatars", targetUserId);
    const removed = await removeFiles(admin, "teacher-avatars", avatarFiles.map((file) => file.path));
    avatarFilesRemoved = removed.removed;
    if (removed.error) avatarCleanupError = "Avatar files could not all be removed.";
    if (!removed.error) {
      avatarBytesFreed = avatarFiles.reduce((sum, file) => sum + file.size, 0);
      const { error: profileError } = await admin.from("profiles")
        .update({ avatar_path: null })
        .eq("user_id", targetUserId);
      if (profileError) console.error("Could not clear offboarded teacher avatar path", { code: profileError.code });
    }
  } catch (error) {
    avatarCleanupError = error instanceof Error ? error.message : "Avatar cleanup failed.";
  }

  // Keep published or assigned teaching resources available to students.
  let draftFilesRemoved = 0;
  let draftBytesFreed = 0;
  let draftMetadataDeleted = 0;
  let draftCleanupError: string | null = null;
  const { data: draftRows, error: draftError } = await admin
    .from("classroom_materials")
    .select("id,storage_path,file_size_bytes")
    .eq("uploaded_by", targetUserId)
    .eq("uploader_role", "teacher")
    .eq("is_published", false)
    .is("student_profile_id", null)
    .not("storage_path", "is", null);

  if (draftError) {
    draftCleanupError = "Could not inspect unused teacher materials.";
  } else {
    const candidates = draftRows ?? [];
    if (candidates.length) {
      const ids = candidates.map((row) => row.id);
      const { data: assignments, error: assignmentError } = await admin
        .from("classroom_material_assignments")
        .select("material_id")
        .in("material_id", ids);
      if (assignmentError) {
        draftCleanupError = "Could not verify material assignments; all teaching files were retained.";
      } else {
        const assignedIds = new Set((assignments ?? []).map((row) => row.material_id));
        const unused = candidates.filter((row) => !assignedIds.has(row.id));
        const paths = [...new Set(unused.map((row) => row.storage_path).filter((path): path is string => typeof path === "string" && path.length > 0))];
        if (paths.length) {
          const removed = await removeFiles(admin, "classroom-materials", paths);
          draftFilesRemoved = removed.removed;
          if (removed.error) {
            draftCleanupError = "Some unused material files could not be removed; their records were kept.";
          } else {
            const removableIds = unused.map((row) => row.id);
            const { error: deleteError, count } = await admin
              .from("classroom_materials")
              .delete({ count: "exact" })
              .in("id", removableIds);
            if (deleteError) {
              draftCleanupError = "Files were removed, but some material metadata could not be cleaned.";
              console.error("Could not delete unused material metadata", { code: deleteError.code });
            } else {
              draftMetadataDeleted = count ?? removableIds.length;
              draftBytesFreed = unused.reduce((sum, row) => sum + Number(row.file_size_bytes ?? 0), 0);
            }
          }
        }
      }
    }
  }

  let loginDisabled = false;
  let loginDisableError: string | null = null;
  if (!Boolean(result?.student_access_retained)) {
    const { error: banError } = await admin.auth.admin.updateUserById(targetUserId, {
      ban_duration: "876000h",
    });
    if (banError) {
      loginDisableError = "Teacher access was removed, but the sign-in account could not be fully disabled.";
      console.error("Could not disable offboarded teacher sign-in", { code: banError.status });
    } else {
      loginDisabled = true;
    }
  }

  const cleanupDetails = {
    avatar_files_removed: avatarFilesRemoved,
    avatar_bytes_freed: avatarBytesFreed,
    draft_files_removed: draftFilesRemoved,
    draft_metadata_deleted: draftMetadataDeleted,
    draft_bytes_freed: draftBytesFreed,
    avatar_cleanup_error: Boolean(avatarCleanupError),
    draft_cleanup_error: Boolean(draftCleanupError),
    login_disabled: loginDisabled,
  };
  const { error: auditError } = await admin.rpc("log_platform_admin_audit", {
    p_actor_user_id: user.id,
    p_action: "admin.teacher.storage_cleanup_completed",
    p_target_type: "account",
    p_target_id: targetUserId,
    p_details: cleanupDetails,
  });
  if (auditError) console.error("Teacher storage cleanup audit write failed", { code: auditError.code });

  const warnings = [avatarCleanupError, draftCleanupError, loginDisableError].filter(Boolean);
  return json({
    success: true,
    status: "offboarded",
    teacher_memberships_suspended: Number(result?.suspended_teacher_memberships ?? 0),
    student_access_retained: Boolean(result?.student_access_retained),
    login_disabled: loginDisabled,
    storage: {
      avatar_files_removed: avatarFilesRemoved,
      avatar_bytes_freed: avatarBytesFreed,
      unused_draft_files_removed: draftFilesRemoved,
      unused_draft_metadata_deleted: draftMetadataDeleted,
      unused_draft_bytes_freed: draftBytesFreed,
      published_or_assigned_materials_preserved: true,
    },
    warnings,
    message: "Teacher access was offboarded. Lesson and payment history and published or assigned student resources were preserved.",
  });
});
