/**
 * Role pengurus dan hak aksesnya (RBAC).
 *
 * Matriks ini harus sama dengan policy di database/migrations/0003_roles.sql.
 * Database-lah yang benar-benar menolak aksi yang tidak diizinkan; matriks di
 * sini dipakai UI untuk menyembunyikan/menonaktifkan tombol supaya pengurus
 * tidak mencoba aksi yang pasti ditolak.
 *
 * Semua role boleh: melihat semua halaman, mencetak/mengekspor, download
 * backup, serta menambah/mengubah data anggota. Pembatasan hanya pada aksi
 * di bawah ini.
 */
export const APP_ROLES = ["superadmin", "ketua", "wakil_ketua", "sekretaris", "bendahara"] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  superadmin: "Superadmin",
  ketua: "Ketua",
  wakil_ketua: "Wakil Ketua",
  sekretaris: "Sekretaris",
  bendahara: "Bendahara",
};

export type Permission =
  /** Simpanan Pokok, Wajib, Sukarela, Investasi, Partisipasi Jasa. */
  | "transaksi_simpanan"
  /** Mengisi SHU Bersih tahun buku. */
  | "isi_shu_bersih"
  /** Menonaktifkan / mengaktifkan kembali anggota. */
  | "ubah_status_anggota"
  /** Mengubah semua isian halaman Pengaturan. */
  | "ubah_pengaturan"
  /** Restore database dari berkas backup. */
  | "restore_backup"
  /** Membuat akun, mengatur role, menonaktifkan akun pengurus. */
  | "kelola_pengguna";

export const PERMISSION_ROLES: Record<Permission, readonly AppRole[]> = {
  transaksi_simpanan: ["superadmin", "ketua", "bendahara"],
  isi_shu_bersih: ["superadmin", "bendahara"],
  ubah_status_anggota: ["superadmin", "ketua", "bendahara"],
  ubah_pengaturan: ["superadmin", "ketua", "sekretaris"],
  restore_backup: ["superadmin"],
  kelola_pengguna: ["superadmin"],
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  transaksi_simpanan: "Input transaksi simpanan, investasi, jasa",
  isi_shu_bersih: "Isi SHU Bersih",
  ubah_status_anggota: "Nonaktifkan / aktifkan anggota",
  ubah_pengaturan: "Ubah Pengaturan",
  restore_backup: "Restore dari backup",
  kelola_pengguna: "Kelola akun & jabatan",
};

/** Hak yang dimiliki semua jabatan, ditampilkan bersama matriks di atas. */
export const SHARED_ACCESS_LABELS: readonly string[] = [
  "Lihat semua data, laporan, dan Log Aktivitas",
  "Tambah anggota (scan KTP) & edit profil anggota",
  "Cetak kartu, kwitansi, buku mutasi, laporan & ekspor Excel",
  "Unduh backup",
];

export const isAppRole =(value: unknown): value is AppRole =>
  typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);

export const hasPermission = (role: AppRole | null | undefined, permission: Permission): boolean =>
  !!role && PERMISSION_ROLES[permission].includes(role);

/** Daftar jabatan yang boleh melakukan aksi, untuk pesan "hanya X yang bisa ...". */
export const describeAllowedRoles = (permission: Permission): string => {
  const labels = PERMISSION_ROLES[permission].map((role) => ROLE_LABELS[role]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} atau ${labels[labels.length - 1]}`;
};
