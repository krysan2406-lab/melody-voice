import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const SUPABASE_URL = "https://ljnxozzpbbrtwhthjsdi.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_k9AV_8PZubEmivGUGqEDJA_NnoUHSBQ";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
  },
});
