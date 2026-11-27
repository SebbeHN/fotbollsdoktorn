import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Login is on when the Supabase project is configured. Without it (local development) the app runs
 * without login and the API must be started with AUTH_DISABLED=1. */
export const authEnabled = Boolean(url && anonKey);

export const supabase = authEnabled ? createClient(url!, anonKey!) : null;

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
