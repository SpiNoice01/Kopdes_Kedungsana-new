import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/**
 * Supabase client for Server Actions that acts as the signed-in pengurus,
 * using the session cookies the browser sends (the same ones middleware.ts
 * verifies). Use it to find out who is calling; RLS applies as usual.
 */
export const createSessionClient = async (): Promise<SupabaseClient> => {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        // Server Actions may set cookies (a refreshed token); Server
        // Components may not, and the middleware refreshes it there instead.
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // ignored: called from a Server Component
        }
      },
    },
  });
};
