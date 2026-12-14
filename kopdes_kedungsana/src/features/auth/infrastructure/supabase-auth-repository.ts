import { supabase } from "@/src/utils/supabase-client";
import type { AuthRepository, LoginPayload, LoginResult } from "../domain/auth-repository";
import { ROLE_LABELS, type AppRole, type PermissionMatrix } from "../domain/roles";
import { fetchActiveRole, fetchPermissionMatrix, type ActiveRole } from "./role-query";

export class SupabaseAuthRepository implements AuthRepository {
  async login(payload: LoginPayload): Promise<LoginResult> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: payload.identifier,
      password: payload.password,
    });

    if (error || !data.user) {
      // Return a standard error message
      return {
        success: false,
        message: "Email atau kata sandi tidak valid. Pastikan akun sudah terdaftar.",
      };
    }

    // An account without an active role cannot read or write anything (RLS),
    // so don't let it into the panel at all.
    let activeRole: ActiveRole | null;
    try {
      activeRole = await fetchActiveRole(supabase, data.user.id);
    } catch (roleError) {
      console.error(roleError);
      await supabase.auth.signOut({ scope: "local" });
      return { success: false, message: "Gagal memeriksa jabatan akun. Silakan coba lagi." };
    }
    if (!activeRole) {
      await supabase.auth.signOut({ scope: "local" });
      return {
        success: false,
        message: "Akun ini belum diberi jabatan atau sedang dinonaktifkan. Hubungi Superadmin.",
      };
    }

    const userMetadata = data.user.user_metadata || {};

    return {
      success: true,
      user: {
        id: data.user.id,
        email: data.user.email || payload.identifier,
        name: activeRole.fullName || userMetadata.full_name || userMetadata.name || ROLE_LABELS[activeRole.role],
        phone: data.user.phone || "-",
        role: activeRole.role,
      },
    };
  }

  async getCurrentRole(): Promise<AppRole | null> {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId) return null;
    return (await fetchActiveRole(supabase, userId))?.role ?? null;
  }

  getPermissionMatrix(): Promise<PermissionMatrix> {
    return fetchPermissionMatrix(supabase);
  }

  async hasActiveSession(): Promise<boolean> {
    const { data } = await supabase.auth.getSession();
    return Boolean(data.session);
  }

  async signOutLocal(): Promise<void> {
    await supabase.auth.signOut({ scope: "local" });
  }

  watchSessionEnd(onEnded: () => void): () => void {
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) onEnded();
    });
    return () => listener.subscription.unsubscribe();
  }
}
