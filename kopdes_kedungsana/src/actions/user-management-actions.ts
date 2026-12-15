"use server";

import { createSessionClient } from "@/src/utils/supabase-server";
import { createUserManagementDependencies } from "@/src/features/user-management/infrastructure/user-management-dependencies";
import type {
  ManagePengurusAccountsUseCase,
  UseCaseResult,
} from "@/src/features/user-management/application/manage-pengurus-accounts-use-case";
import type { PengurusAccount } from "@/src/features/user-management/domain/pengurus-account";

/**
 * Server Actions for the Kelola Pengguna page. Each one only resolves the
 * caller from the session cookie and hands over to the use case, which does
 * the authorization and the rules.
 */

const callerId = async (): Promise<string | null> => {
  const session = await createSessionClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  return user?.id ?? null;
};

const run = async <T,>(
  failureMessage: string,
  task: (useCase: ManagePengurusAccountsUseCase, caller: string | null) => Promise<UseCaseResult<T>>,
): Promise<UseCaseResult<T>> => {
  try {
    const { managePengurusAccountsUseCase } = createUserManagementDependencies();
    return await task(managePengurusAccountsUseCase, await callerId());
  } catch (error) {
    console.error(failureMessage, error);
    return { success: false, message: failureMessage };
  }
};

export async function listPengurusAccounts(): Promise<UseCaseResult<PengurusAccount[]>> {
  return run("Gagal memuat daftar akun pengurus.", (useCase, caller) => useCase.list(caller));
}

export async function createPengurusAccount(input: {
  email: string;
  password: string;
  fullName: string;
  role: string;
}): Promise<UseCaseResult<{ id: string }>> {
  return run("Gagal membuat akun pengurus.", (useCase, caller) => useCase.create(caller, input));
}

export async function updatePengurusAccount(input: {
  userId: string;
  fullName: string;
  role: string;
}): Promise<UseCaseResult> {
  return run("Gagal menyimpan perubahan akun.", (useCase, caller) => useCase.updateProfile(caller, input));
}

export async function setPengurusActive(input: { userId: string; active: boolean }): Promise<UseCaseResult> {
  return run("Gagal mengubah status akun.", (useCase, caller) => useCase.setActive(caller, input));
}

export async function resetPengurusPassword(input: { userId: string; password: string }): Promise<UseCaseResult> {
  return run("Gagal mengganti kata sandi.", (useCase, caller) => useCase.resetPassword(caller, input));
}

export async function setRolePermission(input: {
  role: string;
  permissions: string[];
  allowed: boolean;
}): Promise<UseCaseResult> {
  return run("Gagal menyimpan hak akses jabatan.", (useCase, caller) => useCase.setRolePermission(caller, input));
}
