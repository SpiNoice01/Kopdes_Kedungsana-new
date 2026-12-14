"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { addAuditLog } from "@/src/features/audit-log/infrastructure/audit-logger";
import {
  createPengurusAccount,
  listPengurusAccounts,
  resetPengurusPassword,
  setPengurusActive,
  setRolePermission,
  updatePengurusAccount,
} from "@/src/actions/user-management-actions";
import {
  APP_ROLES,
  CONFIGURABLE_PERMISSIONS,
  CONFIGURABLE_ROLES,
  PERMISSION_LABELS,
  ROLE_LABELS,
  hasPermission,
  type AppRole,
  type ConfigurablePermission,
  type ConfigurableRole,
} from "@/src/features/auth/domain/roles";
import { useRole } from "@/src/features/auth/presentation/role-context";
import { MIN_PASSWORD_LENGTH, type PengurusAccount } from "../domain/pengurus-account";

const inputClass =
  "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition";

type Feedback = { message: string; isError: boolean } | null;

const formatLastSignIn = (value: string | null): string =>
  value
    ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "Belum pernah";

export function UserManagementPanel() {
  const { can, isLoading: isRoleLoading } = useRole();
  const [accounts, setAccounts] = useState<PengurusAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [newAccount, setNewAccount] = useState({ fullName: "", email: "", password: "", role: "bendahara" as AppRole });
  const [isCreating, setIsCreating] = useState(false);

  const loadAccounts = useCallback(async () => {
    const result = await listPengurusAccounts();
    if (result.success) {
      setAccounts(result.data);
    } else {
      setFeedback({ message: result.message, isError: true });
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsCreating(true);
    setFeedback(null);
    const result = await createPengurusAccount(newAccount);
    if (result.success) {
      addAuditLog(
        "USER_CREATE",
        `Membuat akun pengurus ${newAccount.email} (${newAccount.fullName}) dengan jabatan ${ROLE_LABELS[newAccount.role]}.`,
        "success",
      );
      setFeedback({ message: `Akun ${newAccount.email} berhasil dibuat.`, isError: false });
      setNewAccount({ fullName: "", email: "", password: "", role: "bendahara" });
      await loadAccounts();
    } else {
      setFeedback({ message: result.message, isError: true });
    }
    setIsCreating(false);
  };

  if (isRoleLoading) {
    return <p className="text-sm text-slate-500">Memuat...</p>;
  }

  if (!can("kelola_pengguna")) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Halaman ini hanya untuk Superadmin.
      </section>
    );
  }

  return (
    <section className="space-y-6 max-w-5xl mx-auto">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-semibold text-slate-800">Kelola Pengguna & Jabatan</h2>
        <p className="text-xs text-slate-500 mt-1 max-w-2xl">
          Setiap pengurus memakai akun sendiri. Jabatan menentukan aksi yang boleh dilakukan; pembatasannya ditegakkan
          di database, bukan hanya di tampilan.
        </p>
      </div>

      <PermissionMatrixCard onFeedback={setFeedback} />

      {feedback && (
        <p
          className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
            feedback.isError ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.message}
        </p>
      )}

      {/* Tambah akun */}
      <form onSubmit={handleCreate} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-slate-800">Tambah Akun Pengurus</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Nama</span>
            <input
              type="text"
              required
              value={newAccount.fullName}
              onChange={(e) => setNewAccount((prev) => ({ ...prev, fullName: e.target.value }))}
              className={inputClass}
              placeholder="Nama lengkap pengurus"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Jabatan</span>
            <select
              value={newAccount.role}
              onChange={(e) => setNewAccount((prev) => ({ ...prev, role: e.target.value as AppRole }))}
              className={inputClass}
            >
              {APP_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Email</span>
            <input
              type="email"
              required
              autoComplete="off"
              value={newAccount.email}
              onChange={(e) => setNewAccount((prev) => ({ ...prev, email: e.target.value }))}
              className={inputClass}
              placeholder="nama@contoh.id"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Kata Sandi Awal</span>
            <input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={newAccount.password}
              onChange={(e) => setNewAccount((prev) => ({ ...prev, password: e.target.value }))}
              className={inputClass}
              placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`}
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={isCreating}
          className="inline-flex rounded-xl bg-primary px-5 py-2 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {isCreating ? "Membuat akun..." : "Buat Akun"}
        </button>
      </form>

      {/* Daftar akun */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-slate-800">Daftar Akun</h3>
        {isLoading ? (
          <p className="text-sm text-slate-500">Memuat akun...</p>
        ) : accounts.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada akun.</p>
        ) : (
          <div className="space-y-3">
            {accounts.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                onChanged={loadAccounts}
                onFeedback={setFeedback}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

type AccountRowProps = {
  account: PengurusAccount;
  onChanged: () => Promise<void>;
  onFeedback: (feedback: Feedback) => void;
};

function AccountRow({ account, onChanged, onFeedback }: AccountRowProps) {
  const [fullName, setFullName] = useState(account.fullName);
  const [role, setRole] = useState<AppRole | "">(account.role ?? "");
  const [isBusy, setIsBusy] = useState(false);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");

  const isDirty = fullName !== account.fullName || role !== (account.role ?? "");
  const label = account.fullName || account.email;

  const run = async (task: () => Promise<void>) => {
    setIsBusy(true);
    onFeedback(null);
    await task();
    setIsBusy(false);
  };

  const handleSave = () =>
    run(async () => {
      if (!role) {
        onFeedback({ message: "Pilih jabatan terlebih dahulu.", isError: true });
        return;
      }
      const result = await updatePengurusAccount({ userId: account.id, fullName, role });
      if (!result.success) {
        onFeedback({ message: result.message, isError: true });
        return;
      }
      const before = account.role ? ROLE_LABELS[account.role] : "belum ada";
      addAuditLog(
        "USER_ROLE_UPDATE",
        `Mengubah akun ${account.email}: nama "${account.fullName}" ➔ "${fullName}", jabatan ${before} ➔ ${ROLE_LABELS[role]}.`,
        "warning",
      );
      onFeedback({ message: `Akun ${account.email} diperbarui.`, isError: false });
      await onChanged();
    });

  const handleToggleActive = () =>
    run(async () => {
      const nextActive = !account.isActive;
      const result = await setPengurusActive({ userId: account.id, active: nextActive });
      if (!result.success) {
        onFeedback({ message: result.message, isError: true });
        return;
      }
      addAuditLog(
        nextActive ? "USER_REACTIVATE" : "USER_DEACTIVATE",
        `${nextActive ? "Mengaktifkan kembali" : "Menonaktifkan"} akun pengurus ${account.email} (${label}).`,
        nextActive ? "success" : "danger",
      );
      onFeedback({ message: `Akun ${account.email} ${nextActive ? "diaktifkan" : "dinonaktifkan"}.`, isError: false });
      await onChanged();
    });

  const handleResetPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const result = await resetPengurusPassword({ userId: account.id, password: newPassword });
      if (!result.success) {
        onFeedback({ message: result.message, isError: true });
        return;
      }
      addAuditLog("USER_PASSWORD_RESET", `Mengganti kata sandi akun pengurus ${account.email} (${label}).`, "warning");
      onFeedback({ message: `Kata sandi ${account.email} sudah diganti.`, isError: false });
      setNewPassword("");
      setIsResetOpen(false);
    });
  };

  return (
    <div className={`rounded-2xl border p-4 space-y-3 ${account.isActive ? "border-slate-200" : "border-slate-200 bg-slate-50"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-800 truncate">{account.email}</p>
          <p className="text-[11px] text-slate-500">Login terakhir: {formatLastSignIn(account.lastSignInAt)}</p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
            !account.role
              ? "border-amber-200 bg-amber-50 text-amber-700"
              : account.isActive
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-300 bg-slate-100 text-slate-500"
          }`}
        >
          {!account.role ? "Belum ada jabatan" : account.isActive ? "Aktif" : "Nonaktif"}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_200px_auto] md:items-end">
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">Nama</span>
          <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">Jabatan</span>
          <select value={role} onChange={(e) => setRole(e.target.value as AppRole)} className={inputClass}>
            {!account.role && <option value="">Pilih jabatan...</option>}
            {APP_ROLES.map((option) => (
              <option key={option} value={option}>
                {ROLE_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!isDirty || isBusy}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
        >
          Simpan
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {account.role && (
          <button
            type="button"
            onClick={() => void handleToggleActive()}
            disabled={isBusy}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 cursor-pointer ${
              account.isActive
                ? "border-red-200 bg-white text-red-600 hover:bg-red-50"
                : "border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
            }`}
          >
            {account.isActive ? "Nonaktifkan Akun" : "Aktifkan Akun"}
          </button>
        )}
        <button
          type="button"
          onClick={() => setIsResetOpen((open) => !open)}
          disabled={isBusy}
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          Ganti Kata Sandi
        </button>
      </div>

      {isResetOpen && (
        <form onSubmit={handleResetPassword} className="flex flex-wrap items-end gap-2">
          <label className="block space-y-1 flex-1 min-w-[200px]">
            <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">Kata Sandi Baru</span>
            <input
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
              placeholder={`Minimal ${MIN_PASSWORD_LENGTH} karakter`}
            />
          </label>
          <button
            type="submit"
            disabled={isBusy}
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-900 disabled:opacity-40 cursor-pointer"
          >
            Simpan Kata Sandi
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * The access matrix for the four pengurus jabatan. Superadmin is not in it:
 * Superadmin may always do everything. Each switch takes effect in the
 * database at once; other pengurus see the new screens on their next page
 * load.
 */
function PermissionMatrixCard({ onFeedback }: { onFeedback: (feedback: Feedback) => void }) {
  const { matrix, reloadPermissions } = useRole();
  const [busyCell, setBusyCell] = useState<string | null>(null);

  const toggle = async (role: ConfigurableRole, permission: ConfigurablePermission) => {
    const allowed = !hasPermission(role, permission, matrix);
    setBusyCell(`${role}:${permission}`);
    onFeedback(null);
    const result = await setRolePermission({ role, permission, allowed });
    if (result.success) {
      addAuditLog(
        "ROLE_PERMISSION_UPDATE",
        `${allowed ? "Menyalakan" : "Mematikan"} izin "${PERMISSION_LABELS[permission]}" untuk jabatan ${ROLE_LABELS[role]}.`,
        "warning",
      );
      await reloadPermissions();
    } else {
      onFeedback({ message: result.message, isError: true });
    }
    setBusyCell(null);
  };

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-800">Hak Akses per Jabatan</h3>
        <p className="text-xs text-slate-500 mt-1 max-w-2xl">
          Nyalakan atau matikan izin tiap jabatan. Superadmin selalu bisa semuanya.
        </p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="min-w-full text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2 text-left font-bold">Aksi</th>
              {CONFIGURABLE_ROLES.map((role) => (
                <th key={role} className="px-3 py-2 text-center font-bold whitespace-nowrap">
                  {ROLE_LABELS[role]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {CONFIGURABLE_PERMISSIONS.map((permission) => (
              <tr key={permission}>
                <td className="px-3 py-2 font-medium">{PERMISSION_LABELS[permission]}</td>
                {CONFIGURABLE_ROLES.map((role) => {
                  const allowed = hasPermission(role, permission, matrix);
                  const cell = `${role}:${permission}`;
                  return (
                    <td key={role} className="px-3 py-2 text-center">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={allowed}
                        aria-label={`${PERMISSION_LABELS[permission]} untuk ${ROLE_LABELS[role]}`}
                        title={allowed ? "Izin menyala, klik untuk mematikan" : "Izin mati, klik untuk menyalakan"}
                        onClick={() => void toggle(role, permission)}
                        disabled={busyCell !== null}
                        className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-wait ${
                          allowed ? "bg-emerald-500" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                            allowed ? "translate-x-4" : "translate-x-0.5"
                          } ${busyCell === cell ? "animate-pulse" : ""}`}
                        />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
