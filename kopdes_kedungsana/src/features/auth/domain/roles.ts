/**
 * Role pengurus dan hak aksesnya (RBAC).
 *
 * Matriks ini harus sama dengan policy di database/migrations/0003_roles.sql.
 * Database-lah yang benar-benar menolak aksi yang tidak diizinkan; matriks di
 * sini dipakai UI untuk menyembunyikan/menonaktifkan tombol supaya pengurus
 * tidak mencoba aksi yang pasti ditolak.
 *
 * Dua peran: Superadmin dan Admin (semua pengurus). Admin boleh melakukan
 * semua pekerjaan operasional koperasi (data anggota, transaksi, SHU,
 * laporan, unduh backup). Hanya aksi di bawah ini yang khusus Superadmin.
 */
export const APP_ROLES = ["superadmin", "admin"] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
};

export type Permission =
  /** Mengubah semua isian halaman Pengaturan. */
  | "ubah_pengaturan"
  /** Restore database dari berkas backup. */
  | "restore_backup"
  /** Membuat akun, mengatur role, menonaktifkan akun pengurus. */
  | "kelola_pengguna"
  /** Membuka halaman Log Aktivitas. */
  | "lihat_log_aktivitas";

export const PERMISSION_ROLES: Record<Permission, readonly AppRole[]> = {
  ubah_pengaturan: ["superadmin"],
  restore_backup: ["superadmin"],
  kelola_pengguna: ["superadmin"],
  lihat_log_aktivitas: ["superadmin"],
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  kelola_pengguna: "Kelola akun & peran pengurus",
  ubah_pengaturan: "Ubah Pengaturan",
  restore_backup: "Restore dari backup",
  lihat_log_aktivitas: "Lihat Log Aktivitas",
};

/** Hak yang dimiliki semua peran, ditampilkan bersama matriks di atas. */
export const SHARED_ACCESS_LABELS: readonly string[] = [
  "Lihat semua data dan laporan",
  "Tambah anggota (scan KTP), edit profil, nonaktifkan / aktifkan anggota",
  "Input Simpanan Pokok, Wajib, Sukarela, Investasi, Partisipasi Jasa",
  "Isi SHU Bersih",
  "Cetak kartu, kwitansi, buku mutasi, laporan & ekspor Excel",
  "Unduh backup",
];

export const isAppRole = (value: unknown): value is AppRole =>
  typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);

export const hasPermission = (role: AppRole | null | undefined, permission: Permission): boolean =>
  !!role && PERMISSION_ROLES[permission].includes(role);

/** Daftar peran yang boleh melakukan aksi, untuk pesan "hanya X yang bisa ...". */
export const describeAllowedRoles = (permission: Permission): string => {
  const labels = PERMISSION_ROLES[permission].map((role) => ROLE_LABELS[role]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} atau ${labels[labels.length - 1]}`;
};
