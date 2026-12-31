import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";

export const SUPABASE_URL = "https://ljnxozzpbbrtwhthjsdi.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_k9AV_8PZubEmivGUGqEDJA_NnoUHSBQ";

// A module can be loaded under different URLs by older cached pages.
// Share the same client within this browser document to avoid duplicate auth listeners.
const clientKey = Symbol.for("melodyVoice.classroom.supabase");
export const supabase = globalThis[clientKey] ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
  },
});

// Student invitation confirmation must work when the email app opens the
// callback in a fresh browser context. Use Supabase's client-only implicit
// callback flow for this page, while sharing the normal app's persisted
// session key so the dashboard can continue with the authenticated student.
const studentInvitationClientKey = Symbol.for("melodyVoice.classroom.studentInvitationSupabase");
export const studentInvitationSupabase = globalThis[studentInvitationClientKey] ??= createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "implicit",
      storageKey: "sb-ljnxozzpbbrtwhthjsdi-auth-token",
    },
  },
);
