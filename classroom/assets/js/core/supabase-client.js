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
