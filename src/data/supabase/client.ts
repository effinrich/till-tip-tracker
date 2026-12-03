import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase client that sends the current Clerk session token on every request.
 * `getToken()` is the default session token — not a Clerk JWT template.
 * Setting `accessToken` disables Supabase Auth on this client.
 */
export function createClerkSupabaseClient(url: string, anonKey: string, getToken: () => Promise<string | null>): SupabaseClient {
  return createClient(url, anonKey, {
    accessToken: async () => {
      try {
        return (await getToken()) ?? null;
      } catch {
        return null;
      }
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
