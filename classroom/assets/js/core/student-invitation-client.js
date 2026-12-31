import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";

const SUPABASE_URL = "https://ljnxozzpbbrtwhthjsdi.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_k9AV_8PZubEmivGUGqEDJA_NnoUHSBQ";
const clientKey = Symbol.for("melodyVoice.classroom.studentInvitationAuth");

// This isolated client uses the implicit browser callback for student email
// confirmation. It shares the standard Supabase storage key so the authenticated
// session is available to the normal classroom client after redirect.
export const studentInvitationSupabase = globalThis[clientKey] ??= createClient(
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
