import {
  hasPermission,
  isAppRole,
  isConfigurablePermission,
  isConfigurableRole,
} from "@/src/features/auth/domain/roles";
import {
  isValidEmail,
  isValidPassword,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  normalizeFullName,
  type PengurusAccount,
} from "../domain/pengurus-account";
import { EmailAlreadyRegisteredError, type PengurusAccountRepository } from "../domain/pengurus-account-repository";

export type UseCaseResult<T = null> = { success: true; data: T } | { success: false; message: string };

const ok = <T,>(data: T): UseCaseResult<T> => ({ success: true, data });
const fail = (message: string): UseCaseResult<never> => ({ success: false, message });

const PASSWORD_TOO_SHORT = `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;

/**
 * Kelola akun pengurus. Setiap method menerima id pemanggil dan memeriksa
 * sendiri bahwa ia berhak (kelola_pengguna), karena Server Action bisa
 * dipanggil langsung tanpa melewati halaman yang disembunyikan.
 *
 * Aturan tambahan: Superadmin tidak bisa menurunkan jabatan atau
 * menonaktifkan akunnya sendiri, supaya selalu ada minimal satu Superadmin.
 */
export class ManagePengurusAccountsUseCase {
  constructor(private readonly repository: PengurusAccountRepository) {}

  private async authorize(callerId: string | null): Promise<string | null> {
    if (!callerId) return "Sesi berakhir. Silakan login ulang.";
    const role = await this.repository.findActiveRole(callerId);
    return hasPermission(role, "kelola_pengguna")
      ? null
      : "Akses ditolak: hanya Superadmin yang dapat mengelola akun pengurus.";
  }

  async list(callerId: string | null): Promise<UseCaseResult<PengurusAccount[]>> {
    const denied = await this.authorize(callerId);
    if (denied) return fail(denied);

    const accounts = await this.repository.list();
    return ok([...accounts].sort((a, b) => a.email.localeCompare(b.email)));
  }

  async create(
    callerId: string | null,
    input: { email: string; password: string; fullName: string; role: string },
  ): Promise<UseCaseResult<{ id: string }>> {
    const denied = await this.authorize(callerId);
    if (denied) return fail(denied);

    const email = normalizeEmail(input.email);
    const fullName = normalizeFullName(input.fullName);
    if (!isValidEmail(email)) return fail("Format email tidak valid.");
    if (!isValidPassword(input.password)) return fail(PASSWORD_TOO_SHORT);
    if (!fullName) return fail("Nama pengurus wajib diisi.");
    if (!isAppRole(input.role)) return fail("Jabatan tidak valid.");

    try {
      return ok(await this.repository.create({ email, password: input.password, fullName, role: input.role }));
    } catch (error) {
      if (error instanceof EmailAlreadyRegisteredError) return fail(error.message);
      throw error;
    }
  }

  async updateProfile(
    callerId: string | null,
    input: { userId: string; fullName: string; role: string },
  ): Promise<UseCaseResult> {
    const denied = await this.authorize(callerId);
    if (denied) return fail(denied);

    const fullName = normalizeFullName(input.fullName);
    if (!fullName) return fail("Nama pengurus wajib diisi.");
    if (!isAppRole(input.role)) return fail("Jabatan tidak valid.");
    if (input.userId === callerId && !hasPermission(input.role, "kelola_pengguna")) {
      return fail("Anda tidak bisa menurunkan jabatan akun Anda sendiri.");
    }

    await this.repository.saveProfile(input.userId, fullName, input.role);
    return ok(null);
  }

  async setActive(callerId: string | null, input: { userId: string; active: boolean }): Promise<UseCaseResult> {
    const denied = await this.authorize(callerId);
    if (denied) return fail(denied);

    if (input.userId === callerId) return fail("Anda tidak bisa menonaktifkan akun Anda sendiri.");
    if (!(await this.repository.hasRoleRecord(input.userId))) {
      return fail("Beri jabatan dulu sebelum mengubah status akun ini.");
    }

    await this.repository.setActive(input.userId, input.active);
    return ok(null);
  }

  async resetPassword(callerId: string | null, input: { userId: string; password: string }): Promise<UseCaseResult> {
    const denied = await this.authorize(callerId);
    if (denied) return fail(denied);

    if (!isValidPassword(input.password)) return fail(PASSWORD_TOO_SHORT);

    await this.repository.setPassword(input.userId, input.password);
    return ok(null);
  }

  /**
   * Turns one permission on or off for one jabatan. Superadmin is not in the
   * matrix (always allowed everything); Restore and Kelola Pengguna are not
   * configurable.
   */
  async setRolePermission(
    callerId: string | null,
    input: { role: string; permissions: string[]; allowed: boolean },
  ): Promise<UseCaseResult> {
    const denied = await this.authorize(callerId);
    if (denied) return fail(denied);

    const { role, permissions } = input;
    if (!isConfigurableRole(role) || permissions.length === 0) {
      return fail("Hak akses ini dikunci dan tidak bisa diubah.");
    }
    const validPermissions = permissions.filter(isConfigurablePermission);
    if (validPermissions.length !== permissions.length) {
      return fail("Hak akses ini dikunci dan tidak bisa diubah.");
    }

    await this.repository.setRolePermissions(role, validPermissions, input.allowed);
    return ok(null);
  }
}
