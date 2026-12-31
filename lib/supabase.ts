import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}
export const isSupabaseConfigured = () => supabaseConfig() !== null;

/** Browser client (anon key + user session; RLS is the security boundary). */
export function browserSupabase(): SupabaseClient | null {
  const cfg = supabaseConfig();
  return cfg ? createClient(cfg.url, cfg.anonKey) : null;
}
/** Server client acting as the signed-in user via their access token. No service role. */
export function serverSupabaseAsUser(accessToken: string): SupabaseClient | null {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false },
  });
}
