"use server";

import { createSessionClient } from "@/src/utils/supabase-server";
import { createAdminClient } from "@/src/utils/supabase-admin";
import { hasPermission } from "@/src/features/auth/domain/roles";
import { fetchActiveRole } from "@/src/features/auth/infrastructure/role-query";
import { isRestoreTable, SINGLETON_UPDATE_ONLY_TABLES } from "@/src/features/admin/domain/restore-tables";

export type RestoreRowsResult = { success: true } | { success: false; message: string };

/**
 * Writes one batch of backup rows back to the database.
 *
 * Only Superadmin may restore. Restore runs here with the service role,
 * after checking the caller, so it does not depend on the per-jabatan write
 * policies (RLS). The browser only parses the file and sends the rows in
 * batches small enough for a Server Action.
 *
 * Rows are upserted one by one because each row may carry its own set of
 * columns (a truncated field is dropped per row when parsing).
 */
export async function restoreTableRows(table: string, rows: Record<string, unknown>[]): Promise<RestoreRowsResult> {
  try {
    const session = await createSessionClient();
    const {
      data: { user },
    } = await session.auth.getUser();
    if (!user) return { success: false, message: "Sesi berakhir. Silakan login ulang." };

    const admin = createAdminClient();
    const activeRole = await fetchActiveRole(admin, user.id);
    if (!hasPermission(activeRole?.role, "restore_backup")) {
      return { success: false, message: "Akses ditolak: hanya Superadmin yang dapat melakukan restore." };
    }
    if (!isRestoreTable(table)) return { success: false, message: `Tabel "${table}" tidak bisa direstore.` };

    for (const row of rows) {
      const id = row.id;
      if (typeof id !== "string" || !id) continue;
      const { error } = SINGLETON_UPDATE_ONLY_TABLES.has(table)
        ? await admin.from(table).update(row).eq("id", id)
        : await admin.from(table).upsert(row, { onConflict: "id" });
      if (error) return { success: false, message: `Gagal restore ${table} (baris id=${id}): ${error.message}` };
    }
    return { success: true };
  } catch (error) {
    console.error("Gagal melakukan restore", error);
    return { success: false, message: "Gagal melakukan restore. Coba lagi." };
  }
}
