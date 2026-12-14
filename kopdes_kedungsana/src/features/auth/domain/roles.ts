/**
 * Jabatan pengurus dan hak aksesnya (RBAC).
 *
 * Superadmin boleh melakukan apa pun dan tidak ada di matriks. Hak akses
 * keempat jabatan pengurus disimpan di tabel role_permissions dan bisa
 * dinyalakan/dimatikan Superadmin di halaman Kelola Pengguna. Restore dan
 * Kelola akun selalu dan hanya milik Superadmin.
 *
 * Database-lah yang menolak aksi yang tidak diizinkan untuk data yang bisa
 * ditegakkan di sana (lihat database/migrations/0003_roles.sql). Cetak,
 * ekspor, dan unduh backup terjadi di browser dari data yang sudah bisa
 * dibaca, jadi izin itu hanya ditegakkan di tampilan.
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

/** Izin yang disimpan di role_permissions. Harus sama dengan CHECK di tabel itu. */
export const CONFIGURABLE_PERMISSIONS = [
  "lihat_data",
  "lihat_log_aktivitas",
  "kelola_anggota",
  "cetak_kartu",
  "cetak_kwitansi_mutasi",
  "cetak_laporan_ekspor",
  "unduh_backup",
  "transaksi_simpanan",
  "isi_shu_bersih",
  "ubah_status_anggota",
  "lihat_pengaturan",
  "ubah_pengaturan",
] as const;

export type ConfigurablePermission = (typeof CONFIGURABLE_PERMISSIONS)[number];

/** Jabatan yang hak aksesnya diatur lewat matriks. Superadmin tidak termasuk. */
export const CONFIGURABLE_ROLES = ["ketua", "wakil_ketua", "sekretaris", "bendahara"] as const;

export type ConfigurableRole = (typeof CONFIGURABLE_ROLES)[number];

/** Selalu dan hanya milik Superadmin; tidak ada saklarnya. */
export const SUPERADMIN_ONLY_PERMISSIONS = ["restore_backup", "kelola_pengguna"] as const;

export type Permission = ConfigurablePermission | (typeof SUPERADMIN_ONLY_PERMISSIONS)[number];

/** Urutan baris di matriks hak akses. */
export const ALL_PERMISSIONS: readonly Permission[] = [...CONFIGURABLE_PERMISSIONS, ...SUPERADMIN_ONLY_PERMISSIONS];

export const PERMISSION_LABELS: Record<Permission, string> = {
  lihat_data: "Lihat data & laporan",
  lihat_log_aktivitas: "Lihat Log Aktivitas",
  kelola_anggota: "Tambah anggota (scan KTP) & edit profil",
  cetak_kartu: "Cetak kartu anggota",
  cetak_kwitansi_mutasi: "Cetak kwitansi & buku mutasi",
  cetak_laporan_ekspor: "Cetak laporan & ekspor Excel",
  unduh_backup: "Unduh backup",
  transaksi_simpanan: "Input transaksi simpanan, investasi, jasa",
  isi_shu_bersih: "Isi SHU Bersih",
  ubah_status_anggota: "Nonaktifkan / aktifkan anggota",
  lihat_pengaturan: "Lihat Pengaturan",
  ubah_pengaturan: "Ubah Pengaturan",
  restore_backup: "Restore dari backup",
  kelola_pengguna: "Kelola akun, jabatan & hak akses",
};

/** Jabatan (selain Superadmin, yang selalu boleh) yang memegang tiap izin. */
export type PermissionMatrix = Record<Permission, readonly AppRole[]>;

/**
 * Nilai awal, sama dengan isi awal role_permissions di 0003. Dipakai bila
 * matriks dari database belum bisa dibaca.
 */
export const DEFAULT_PERMISSION_MATRIX: PermissionMatrix = {
  lihat_data: ["ketua", "wakil_ketua", "sekretaris", "bendahara"],
  lihat_log_aktivitas: ["ketua", "wakil_ketua"],
  kelola_anggota: ["sekretaris"],
  cetak_kartu: ["sekretaris"],
  cetak_kwitansi_mutasi: ["bendahara"],
  cetak_laporan_ekspor: ["ketua", "bendahara"],
  unduh_backup: [],
  transaksi_simpanan: ["bendahara"],
  isi_shu_bersih: ["bendahara"],
  ubah_status_anggota: ["sekretaris"],
  lihat_pengaturan: ["ketua"],
  ubah_pengaturan: ["ketua"],
  restore_backup: [],
  kelola_pengguna: [],
};

export const isAppRole = (value: unknown): value is AppRole =>
  typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);

export const isConfigurableRole = (value: unknown): value is ConfigurableRole =>
  typeof value === "string" && (CONFIGURABLE_ROLES as readonly string[]).includes(value);

export const isConfigurablePermission = (value: unknown): value is ConfigurablePermission =>
  typeof value === "string" && (CONFIGURABLE_PERMISSIONS as readonly string[]).includes(value);

/** Builds the matrix from role_permissions rows; unknown rows are ignored. */
export const buildPermissionMatrix = (
  rows: readonly { role: string; permission: string; allowed: boolean }[],
): PermissionMatrix => {
  const matrix = Object.fromEntries(ALL_PERMISSIONS.map((permission) => [permission, [] as AppRole[]])) as Record<
    Permission,
    AppRole[]
  >;
  for (const row of rows) {
    if (row.allowed && isConfigurableRole(row.role) && isConfigurablePermission(row.permission)) {
      matrix[row.permission].push(row.role);
    }
  }
  return matrix;
};

export const hasPermission = (
  role: AppRole | null | undefined,
  permission: Permission,
  matrix: PermissionMatrix = DEFAULT_PERMISSION_MATRIX,
): boolean => !!role && (role === "superadmin" || matrix[permission].includes(role));

/** Daftar jabatan yang boleh melakukan aksi, untuk pesan "hanya X yang bisa ...". */
export const describeAllowedRoles = (
  permission: Permission,
  matrix: PermissionMatrix = DEFAULT_PERMISSION_MATRIX,
): string => {
  const labels = APP_ROLES.filter((role) => hasPermission(role, permission, matrix)).map((role) => ROLE_LABELS[role]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} atau ${labels[labels.length - 1]}`;
};
