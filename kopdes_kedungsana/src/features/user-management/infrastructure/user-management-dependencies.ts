import "server-only";
import { createAdminClient } from "@/src/utils/supabase-admin";
import { ManagePengurusAccountsUseCase } from "../application/manage-pengurus-accounts-use-case";
import { SupabasePengurusAccountRepository } from "./supabase-pengurus-account-repository";

/**
 * Built per request, not at module load like the other *-dependencies files:
 * createAdminClient() throws when SUPABASE_SECRET_KEY is missing, and that
 * should fail the action, not the import.
 */
export const createUserManagementDependencies = () => ({
  managePengurusAccountsUseCase: new ManagePengurusAccountsUseCase(
    new SupabasePengurusAccountRepository(createAdminClient()),
  ),
});
