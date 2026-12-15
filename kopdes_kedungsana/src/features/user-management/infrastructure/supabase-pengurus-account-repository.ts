import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isAppRole,
  type AppRole,
  type ConfigurablePermission,
  type ConfigurableRole,
} from "@/src/features/auth/domain/roles";
import { fetchActiveRole } from "@/src/features/auth/infrastructure/role-query";
import type { NewPengurusAccount, PengurusAccount } from "../domain/pengurus-account";
import { EmailAlreadyRegisteredError, type PengurusAccountRepository } from "../domain/pengurus-account-repository";

// Supabase has no permanent ban flag; this lasts until the account is re-enabled.
const BAN_DURATION_DISABLED = "876000h";

/** Supabase Auth admin API + user_roles, through the service-role client. */
export class SupabasePengurusAccountRepository implements PengurusAccountRepository {
  constructor(private readonly admin: SupabaseClient) {}

  async findActiveRole(userId: string): Promise<AppRole | null> {
    return (await fetchActiveRole(this.admin, userId))?.role ?? null;
  }

  async hasRoleRecord(userId: string): Promise<boolean> {
    const { data, error } = await this.admin.from("user_roles").select("user_id").eq("user_id", userId).maybeSingle();
    if (error) throw new Error(`Gagal membaca jabatan akun: ${error.message}`);
    return Boolean(data);
  }

  async list(): Promise<PengurusAccount[]> {
    const [{ data: usersData, error: usersError }, { data: roles, error: rolesError }] = await Promise.all([
      this.admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      this.admin.from("user_roles").select("user_id, role, full_name, is_active"),
    ]);
    if (usersError) throw new Error(`Gagal memuat akun: ${usersError.message}`);
    if (rolesError) throw new Error(`Gagal memuat jabatan: ${rolesError.message}`);

    const roleByUser = new Map((roles ?? []).map((row) => [row.user_id as string, row]));
    return usersData.users.map((user) => {
      const row = roleByUser.get(user.id);
      return {
        id: user.id,
        email: user.email ?? user.phone ?? user.id,
        fullName: row?.full_name ?? "",
        role: isAppRole(row?.role) ? row.role : null,
        isActive: Boolean(row?.is_active),
        lastSignInAt: user.last_sign_in_at ?? null,
        createdAt: user.created_at,
      };
    });
  }

  async create(account: NewPengurusAccount): Promise<{ id: string }> {
    const { data, error } = await this.admin.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { full_name: account.fullName },
    });
    if (error || !data.user) {
      if (/already|registered|exists/i.test(error?.message ?? "")) throw new EmailAlreadyRegisteredError();
      throw new Error(`Gagal membuat akun: ${error?.message ?? "tanpa keterangan"}`);
    }

    const { error: roleError } = await this.admin.from("user_roles").insert({
      user_id: data.user.id,
      role: account.role,
      full_name: account.fullName,
      is_active: true,
    });
    if (roleError) {
      // Roll back: a login without a role would be a dead account.
      await this.admin.auth.admin.deleteUser(data.user.id);
      throw new Error(`Gagal menyimpan jabatan akun baru: ${roleError.message}`);
    }

    return { id: data.user.id };
  }

  async saveProfile(userId: string, fullName: string, role: AppRole): Promise<void> {
    const { error } = await this.admin
      .from("user_roles")
      .upsert({ user_id: userId, role, full_name: fullName, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error(`Gagal menyimpan jabatan: ${error.message}`);

    // Display name only; failing here must not undo the role change above.
    const { error: metaError } = await this.admin.auth.admin.updateUserById(userId, {
      user_metadata: { full_name: fullName },
    });
    if (metaError) console.error("Gagal memperbarui nama di akun login", metaError);
  }

  async setActive(userId: string, active: boolean): Promise<void> {
    const { error } = await this.admin
      .from("user_roles")
      .update({ is_active: active, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    if (error) throw new Error(`Gagal mengubah status akun: ${error.message}`);

    const { error: banError } = await this.admin.auth.admin.updateUserById(userId, {
      ban_duration: active ? "none" : BAN_DURATION_DISABLED,
    });
    if (banError) throw new Error(`Status akun tersimpan, tapi status login gagal diubah: ${banError.message}`);
  }

  async setPassword(userId: string, password: string): Promise<void> {
    const { error } = await this.admin.auth.admin.updateUserById(userId, { password });
    if (error) throw new Error(`Gagal mengganti kata sandi: ${error.message}`);
  }

  async setRolePermissions(
    role: ConfigurableRole,
    permissions: ConfigurablePermission[],
    allowed: boolean,
  ): Promise<void> {
    const updatedAt = new Date().toISOString();
    const { error } = await this.admin
      .from("role_permissions")
      .upsert(
        permissions.map((permission) => ({ role, permission, allowed, updated_at: updatedAt })),
        { onConflict: "role,permission" },
      );
    if (error) throw new Error(`Gagal menyimpan hak akses jabatan: ${error.message}`);
  }
}
