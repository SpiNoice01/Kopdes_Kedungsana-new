import type { SupabaseClient } from "@supabase/supabase-js";
import { buildPermissionMatrix, isAppRole, type AppRole, type PermissionMatrix } from "../domain/roles";

export type ActiveRole = {
  role: AppRole;
  fullName: string | null;
};

/**
 * The single place that reads an account's role from `user_roles`.
 *
 * Works with any Supabase client: the browser client and the middleware's
 * cookie client see only the caller's own row (RLS); the service-role client
 * sees every row.
 *
 * Returns null when the account has no role or it is deactivated.
 * Throws when the query itself fails, so callers can tell "no role" apart
 * from a network/database error and avoid signing someone out over a blip.
 */
export const fetchActiveRole = async (client: SupabaseClient, userId: string): Promise<ActiveRole | null> => {
  const { data, error } = await client
    .from("user_roles")
    .select("role, full_name, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(`Gagal membaca jabatan akun: ${error.message}`);
  if (!data || !data.is_active || !isAppRole(data.role)) return null;
  return { role: data.role, fullName: data.full_name ?? null };
};

/**
 * The per-jabatan permission matrix Superadmin set in Kelola Pengguna
 * (`role_permissions`). Every pengurus may read it. Throws when the query
 * fails.
 */
export const fetchPermissionMatrix = async (client: SupabaseClient): Promise<PermissionMatrix> => {
  const { data, error } = await client.from("role_permissions").select("role, permission, allowed");
  if (error) throw new Error(`Gagal membaca hak akses jabatan: ${error.message}`);
  return buildPermissionMatrix(data ?? []);
};
