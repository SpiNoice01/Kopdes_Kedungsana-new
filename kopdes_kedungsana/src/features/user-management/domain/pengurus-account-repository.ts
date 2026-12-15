import type { AppRole, ConfigurablePermission, ConfigurableRole } from "@/src/features/auth/domain/roles";
import type { NewPengurusAccount, PengurusAccount } from "./pengurus-account";

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super("Email ini sudah terdaftar sebagai akun.");
  }
}

/**
 * Akun login (Supabase Auth) dan jabatannya (tabel user_roles). Implementasi
 * memakai service role, jadi hanya boleh dipanggil dari kode server.
 */
export interface PengurusAccountRepository {
  /** Active role of an account, or null (no role / deactivated). */
  findActiveRole(userId: string): Promise<AppRole | null>;
  hasRoleRecord(userId: string): Promise<boolean>;
  list(): Promise<PengurusAccount[]>;
  /** Creates the login and its role together; never leaves a login without a role. */
  create(account: NewPengurusAccount): Promise<{ id: string }>;
  /** Sets name and role; creates the role record for logins made outside the app. */
  saveProfile(userId: string, fullName: string, role: AppRole): Promise<void>;
  /** Deactivating cuts data access at once (RLS) and blocks future logins. */
  setActive(userId: string, active: boolean): Promise<void>;
  setPassword(userId: string, password: string): Promise<void>;
  /**
   * Turns one or more permissions on or off for one jabatan (role_permissions)
   * in a single upsert, used by both the single switch and the per-page switch.
   * Takes effect at once (RLS).
   */
  setRolePermissions(role: ConfigurableRole, permissions: ConfigurablePermission[], allowed: boolean): Promise<void>;
}
