# Laporan Data Dokumentasi Revisi Pasca Sidang: Role Management

**Sistem:** Sistem Informasi Simpanan Anggota Koperasi Desa Merah Putih Kedungsana
**Disusun dari:** kode di repo `kopdes_kedungsana/` pada commit `e8d106d` (10 Desember 2026) ditambah penyederhanaan hak akses yang belum di-commit (lihat bagian I), file migrasi `database/migrations/0001–0003`, dan hasil query policy dari database **dev** yang ditempelkan pengembang pada 10 Desember 2026.
**Tujuan:** bahan untuk memperbarui naskah skripsi, SRS v1.1, dan SDD v1.1. Dokumen ini tidak mengubah kode aplikasi.

**Penanda:**
- `TIDAK DITEMUKAN`: dicari di kode/migrasi, tidak ada.
- `PERLU KONFIRMASI`: tidak bisa dipastikan dari repo (misalnya kondisi database produksi atau isi dokumen yang tidak ada di repo).
- `TIDAK DIIMPLEMENTASIKAN`: diminta/diasumsikan, tetapi tidak ada di kode.

---

## 0. Catatan penting sebelum membaca

1. **Peran yang diimplementasikan ada dua: `superadmin` dan `admin`.** Permintaan menyebut "superadmin, ketua, pengurus". Kode hanya mengenal `superadmin` dan `admin` (`src/features/auth/domain/roles.ts`, `APP_ROLES`; CHECK constraint `user_roles.role` di `0003_roles.sql`). Semua pengurus (Ketua, Wakil Ketua, Sekretaris, Bendahara) memakai peran **Admin**; jabatan organisasi mereka tidak disimpan sebagai peran sistem. Tidak ada peran bernama `ketua` atau `pengurus`.
2. **Penomoran FR/NFR.** Skripsi memakai dokumen **2_SRS_Koperasi** (FR-01 s.d. FR-16, NFR-01 s.d. NFR-08), yang **tidak ada di repo ini**. `SRS_Koperasi.docx` di root repo (24 Agustus 2026) memakai penomoran lama (FR-01 s.d. FR-38), dengan FR-17 = kwitansi dan FR-18 = buku mutasi; penomoran itu **tidak** dipakai di sini. Dari 2_SRS_Koperasi yang diketahui pasti hanya: FR-01 = Autentikasi Admin, FR-12 = Portal Akses Mandiri Anggota, FR-14 = Log Aktivitas, NFR-03 = fitur pengelolaan data hanya untuk admin terautentikasi, NFR-04 = kunci rahasia pihak ketiga hanya di server, NFR-08 = portal hanya mengembalikan data anggota yang dicari. Kode FR lain ditandai `PERLU KONFIRMASI`.
3. **Status database.** Versi awal `0003_roles.sql` (lima jabatan, matriks per jabatan) sudah dijalankan di **dev** pada 10 Desember 2026. File itu kemudian diubah ke dua peran dan matriks sederhana (bagian D); saat dijalankan ulang, jabatan lama selain superadmin otomatis menjadi `admin`. Apakah versi baru sudah dijalankan ulang di dev: `PERLU KONFIRMASI`. Di **produksi**: `PERLU KONFIRMASI` (belum dijalankan per informasi terakhir).
5. **Matriks hak akses yang berlaku: Superadmin dan Admin.** Hanya empat hal yang khusus Superadmin: kelola akun pengurus, ubah Pengaturan, restore backup, dan melihat Log Aktivitas. Semua pekerjaan operasional lain boleh dilakukan Admin maupun Superadmin.
4. **Pengujian.** Belum ada tes otomatis atau manual untuk role management yang dijalankan. Semua skenario di bagian H (N-01 s.d. N-29) berstatus **Belum dijalankan**.

---

## A. Skema basis data (untuk class diagram)

Sumber: `database/migrations/0001_schema.sql`, `0002_security.sql`, `0003_roles.sql`. Kolom pada database aktual bisa dicek dengan `database/tools/inspect_schema.sql`.

Peran Postgres yang dipakai Supabase:
- `anon`: permintaan tanpa login (kunci publik di browser).
- `authenticated`: pengguna yang login. Hak per peran ditentukan oleh fungsi `current_app_role()` / `has_app_role(...)` (lihat bagian C).
- `service_role`: kunci rahasia server (`SUPABASE_SECRET_KEY`), **melewati RLS**. Dipakai hanya di Server Action (portal NIK, statistik publik, rate limit, Kelola Pengguna).

### A.1 `auth.users` (dikelola Supabase Auth)

Akun login. Tabel ini milik Supabase, bukan dibuat migrasi aplikasi; yang tercantum hanya kolom yang dipakai aplikasi.

| Kolom | Tipe | Keterangan |
|---|---|---|
| id | uuid | PK |
| email | text | dipakai login |
| phone | text | dibaca sebagai cadangan identitas log |
| encrypted_password | text | hash kata sandi (bcrypt) |
| banned_until | timestamptz | diisi saat akun dinonaktifkan dari Kelola Pengguna |
| last_sign_in_at | timestamptz | ditampilkan di Kelola Pengguna |
| created_at | timestamptz | |
| raw_user_meta_data | jsonb | berisi `full_name` |

RLS: dikelola Supabase. Aplikasi mengubahnya hanya lewat Auth Admin API (service role).

### A.2 `user_roles` (BARU, 0003)

Peran setiap akun login.

| Kolom | Tipe | Null | Default | Kunci |
|---|---|---|---|---|
| user_id | uuid | NOT NULL | - | PK, FK → auth.users(id) ON DELETE CASCADE |
| role | text | NOT NULL | - | CHECK IN ('superadmin','admin') |
| full_name | text | NULL | - | |
| is_active | boolean | NOT NULL | true | |
| created_at | timestamptz | NOT NULL | now() | |
| updated_at | timestamptz | NOT NULL | now() | |

Relasi: `auth.users` 1 ── 0..1 `user_roles` (ON DELETE CASCADE).

RLS:
| Policy | Operasi | Peran | Kondisi |
|---|---|---|---|
| own role select | SELECT | authenticated | `user_id = auth.uid()` (hanya baris milik sendiri) |
| (tidak ada) | INSERT/UPDATE/DELETE | - | `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ... FROM anon, authenticated`. Hanya service role yang bisa menulis. |

### A.3 `members`

Data anggota koperasi.

| Kolom | Tipe | Null | Default | Kunci/Constraint |
|---|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() | PK |
| nik | text | NOT NULL | - | UNIQUE |
| name | text | NOT NULL | - | |
| photo_url | text | NULL | - | berisi data URL base64 |
| birth_place | text | NULL | - | |
| birth_date | date | NULL | - | |
| gender | text | NULL | - | CHECK IN ('laki-laki','perempuan') |
| phone | text | NULL | - | |
| address | text | NULL | - | |
| join_date | date | NOT NULL | CURRENT_DATE | |
| status | text | NOT NULL | 'aktif' | CHECK IN ('aktif','nonaktif') |
| blood_type | text | NULL | - | |
| religion | text | NULL | - | |
| marital_status | text | NULL | - | |
| occupation | text | NULL | - | |
| created_at | timestamptz | NOT NULL | now() | |

Relasi: induk dari `member_monthly_savings`, `member_investments`, `member_service_contributions` (masing-masing 1 ── 0..*).

RLS (setelah 0003):
| Policy / Trigger | Operasi | Peran | Kondisi |
|---|---|---|---|
| pengurus select | SELECT | authenticated | `current_app_role() IS NOT NULL` (punya peran aktif) |
| pengurus insert | INSERT | authenticated | `current_app_role() IS NOT NULL` |
| pengurus update | UPDATE | authenticated | `current_app_role() IS NOT NULL` (termasuk kolom `status`) |
| (tidak ada) | DELETE | - | Tidak ada policy DELETE; aplikasi tidak pernah menghapus anggota. |

### A.4 `member_monthly_savings`

Simpanan Pokok (`period = 'POKOK'`) dan simpanan bulanan (`period = 'YYYY-MM'`, berisi Wajib + Sukarela).

| Kolom | Tipe | Null | Default | Kunci |
|---|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() | PK |
| member_id | uuid | NOT NULL | - | FK → members(id) ON DELETE CASCADE |
| period | text | NOT NULL | - | |
| required_saving | numeric | NOT NULL | 0 | (Wajib; untuk baris POKOK berisi nominal Pokok) |
| voluntary_saving | numeric | NOT NULL | 0 | (Sukarela) |
| total_saving | numeric | NOT NULL | 0 | |
| input_date | timestamptz | NOT NULL | now() | |

Index: `(member_id, period)`. Relasi: `members` 1 ── 0..* (ON DELETE CASCADE).

RLS:
| Policy | Operasi | Peran | Kondisi |
|---|---|---|---|
| pengurus select | SELECT | authenticated | `current_app_role() IS NOT NULL` |
| pengurus insert | INSERT | authenticated | `current_app_role() IS NOT NULL` |
| pengurus update | UPDATE | authenticated | `current_app_role() IS NOT NULL` |

### A.5 `member_investments`

Investasi anggota per tahun buku (`period = '2026'`).

| Kolom | Tipe | Null | Default | Kunci |
|---|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() | PK |
| member_id | uuid | NOT NULL | - | FK → members(id) ON DELETE CASCADE |
| period | text | NOT NULL | - | |
| amount | numeric | NOT NULL | 0 | |
| input_date | date | NOT NULL | CURRENT_DATE | |
| created_at | timestamptz | NOT NULL | now() | |

Index: `(member_id)`. Relasi: `members` 1 ── 0..*. RLS: sama dengan A.4 (`pengurus select`, `pengurus insert`, `pengurus update`).

### A.6 `member_service_contributions`

Partisipasi/setoran jasa usaha anggota per tahun buku (basis SHU Jasa).

Kolom identik dengan `member_investments` (id, member_id FK ON DELETE CASCADE, period, amount, input_date, created_at). Index: `(member_id)`. Relasi: `members` 1 ── 0..*. RLS: sama dengan A.4.

### A.7 `fiscal_year_shu`

SHU Bersih per tahun buku, diisi dari laporan laba-rugi.

| Kolom | Tipe | Null | Default | Kunci |
|---|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() | PK |
| fiscal_year | integer | NOT NULL | - | UNIQUE |
| net_shu | numeric | NOT NULL | 0 | CHECK (net_shu >= 0) |
| created_at | timestamptz | NOT NULL | now() | |
| updated_at | timestamptz | NOT NULL | now() | |

Relasi: tidak ada FK. Terhubung secara logika ke `cooperative_settings.active_fiscal_year` (tanpa constraint).

RLS:
| Policy | Operasi | Peran | Kondisi |
|---|---|---|---|
| pengurus select | SELECT | authenticated | `current_app_role() IS NOT NULL` |
| pengurus insert | INSERT | authenticated | `current_app_role() IS NOT NULL` |
| pengurus update | UPDATE | authenticated | `current_app_role() IS NOT NULL` |

### A.8 `cooperative_settings`

Pengaturan koperasi. Diperlakukan sebagai satu baris: aplikasi hanya pernah `UPDATE`, baris dibuat oleh `database/seed/settings_kedungsana.sql`. Tidak ada constraint yang memaksa hanya satu baris.

| Kolom | Tipe | Null | Default |
|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() (PK) |
| cooperative_name | text | NOT NULL | - |
| address, legal_number, district, print_location | text | NULL | - |
| chairman_name, secretary_name, treasurer_name | text | NULL | - |
| principal_saving_amount | numeric | NOT NULL | 100000 |
| monthly_dues_amount | numeric | NOT NULL | 10000 |
| active_fiscal_year | integer | NOT NULL | EXTRACT(YEAR FROM now()) |
| pct_cadangan | numeric | NOT NULL | 25 |
| pct_dana_anggota | numeric | NOT NULL | 50 |
| pct_pengurus | numeric | NOT NULL | 10 |
| pct_karyawan | numeric | NOT NULL | 5 |
| pct_pendidikan | numeric | NOT NULL | 2.5 |
| pct_pmdk | numeric | NOT NULL | 2.5 |
| pct_sosial | numeric | NOT NULL | 5 |
| enable_investasi | boolean | NOT NULL | false |
| updated_at | timestamptz | NULL | now() |

RLS:
| Policy | Operasi | Peran | Kondisi |
|---|---|---|---|
| anon select | SELECT | anon | true (dipakai halaman publik) |
| pengurus select | SELECT | authenticated | `current_app_role() IS NOT NULL` |
| pengaturan update | UPDATE | authenticated | `has_app_role('superadmin')` (hanya Superadmin) |
| (tidak ada) | INSERT/DELETE | - | - |

### A.9 `audit_logs`

Log aktivitas (append-only).

| Kolom | Tipe | Null | Default | Kunci |
|---|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() | PK |
| timestamp | timestamptz | NOT NULL | now() | |
| username | text | NOT NULL | - | berisi email/telepon/id akun dari sesi browser |
| action | text | NOT NULL | - | |
| details | text | NOT NULL | - | |
| ip_address | text | NULL | - | |
| severity | text | NULL | 'info' | CHECK IN ('info','warning','danger','success') |
| **user_role** | text | NULL | - | **BARU (0003)**. Diisi trigger `set_audit_log_role` dari `current_app_role()`; nilai dari browser diabaikan. Log sebelum 0003 bernilai NULL. |

Relasi: **tidak ada FK** ke `auth.users`. Pelaku dicatat sebagai teks (`username`), jadi relasinya hanya logis.

RLS:
| Policy | Operasi | Peran | Kondisi |
|---|---|---|---|
| superadmin select | SELECT | authenticated | `has_app_role('superadmin')`: semua log |
| own backup select | SELECT | authenticated | `current_app_role() IS NOT NULL AND action = 'BACKUP_DOWNLOAD' AND username = auth.jwt() ->> 'email'`: Admin hanya catatan backup miliknya sendiri (dipakai popup backup harian) |
| pengurus insert | INSERT | authenticated | `current_app_role() IS NOT NULL` (semua peran tetap menulis log) |
| (dicabut) | UPDATE/DELETE/TRUNCATE | anon, authenticated | `REVOKE` di 0002: log tidak bisa diubah atau dihapus. |

### A.10 `login_attempts` dan `nik_search_attempts`

Pencatat percobaan login admin dan pencarian NIK portal, per IP (rate limit 5 kali per 5 menit).

| Kolom | Tipe | Null | Default | Kunci |
|---|---|---|---|---|
| id | uuid | NOT NULL | gen_random_uuid() | PK |
| ip_address | text | NOT NULL | - | |
| created_at | timestamptz | NOT NULL | now() | |

Index: `(ip_address, created_at)`. RLS aktif **tanpa policy**: hanya service role (Server Action) yang bisa membaca/menulis.

### A.11 Ringkasan relasi

| Dari | Ke | FK | Kardinalitas | ON DELETE |
|---|---|---|---|---|
| user_roles | auth.users | user_roles.user_id | auth.users 1 ── 0..1 user_roles | CASCADE |
| member_monthly_savings | members | member_id | members 1 ── 0..* | CASCADE |
| member_investments | members | member_id | members 1 ── 0..* | CASCADE |
| member_service_contributions | members | member_id | members 1 ── 0..* | CASCADE |
| audit_logs | auth.users | tidak ada (teks `username`) | logis 1 ── 0..* | - |
| fiscal_year_shu | cooperative_settings | tidak ada (logis via tahun buku) | - | - |

---

## B. Operasi per entitas (method untuk class diagram)

Peran: **Superadmin** (SA) dan **Admin** (semua pengurus). "Semua" = kedua peran (akun dengan peran aktif). "Publik" = tanpa login.

Kolom "Peran yang diizinkan" adalah hasil gabungan penegakan di database (RLS/trigger) dan di antarmuka (`PermissionGate`). Kalau keduanya berbeda, perbedaannya ditulis.

### Anggota
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `GetMembersUseCase.execute` / `MemberRepository.getAll` | `src/features/member/application/get-members-use-case.ts` | Daftar semua anggota | Semua |
| `GetMemberByIdUseCase.execute` / `findById` | `.../get-member-by-id-use-case.ts` | Detail satu anggota | Semua |
| `AddMemberByKtpUseCase.execute` / `add` | `.../add-member-by-nik-use-case.ts` | Daftar anggota baru dari data KTP; opsional mencatat Simpanan Pokok | Semua |
| `ScanKtpUseCase.execute` → Server Action `scanKtpImage` | `.../scan-ktp-use-case.ts`, `src/actions/ktp-ocr-actions.ts` | Pindai foto KTP | Semua |
| `UpdateMemberProfileUseCase.execute` / `updateProfile` | `.../update-member-profile-use-case.ts` | Ubah profil anggota | Semua |
| `UpdateMemberPhotoUseCase.execute` / `updatePhoto` | `.../update-member-photo-use-case.ts` | Ganti foto anggota | Semua |
| `UpdateMemberStatusUseCase.execute` / `updateStatus` | `.../update-member-status-use-case.ts` | Nonaktifkan / aktifkan kembali anggota | Semua |
| `GetCooperativeStatsUseCase.execute` | `.../get-cooperative-stats-use-case.ts` | Statistik Overview | Semua |

### Simpanan
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `AddMemberMonthlySavingUseCase.execute` / `addMonthlySaving` | `.../add-member-monthly-saving-use-case.ts` | Catat Simpanan Pokok (period POKOK) atau Wajib+Sukarela bulanan | Semua |
| `GetMemberMonthlySavingsUseCase.execute` | `.../get-member-monthly-savings-use-case.ts` | Riwayat simpanan satu anggota | Semua |
| `GetMemberLedgersUseCase.savingsByMember` / `getAllMonthlySavings` | `.../get-member-ledgers-use-case.ts` | Simpanan seluruh anggota (laporan, SHU) | Semua |
| `calculateArrears`, `calculateMemberRefund` | `src/features/member/domain/member-services.ts` | Hitung tunggakan; hitung pengembalian dana saat nonaktif | Semua (perhitungan murni) |

### Investasi
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `AddMemberInvestmentUseCase.execute` / `addInvestment` | `.../add-member-investment-use-case.ts` | Catat investasi per tahun buku (jika fitur aktif) | Semua |
| `GetMemberInvestmentsUseCase.execute` | `.../get-member-investments-use-case.ts` | Riwayat investasi anggota | Semua |
| `GetMemberLedgersUseCase.investmentsByMember` | `.../get-member-ledgers-use-case.ts` | Investasi seluruh anggota | Semua |

### Setoran Jasa
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `AddMemberServiceContributionUseCase.execute` / `addServiceContribution` | `.../add-member-service-contribution-use-case.ts` | Catat partisipasi jasa per tahun buku | Semua |
| `GetMemberServiceContributionsUseCase.execute` | `.../get-member-service-contributions-use-case.ts` | Riwayat jasa anggota | Semua |
| `GetMemberLedgersUseCase.serviceContributionsByMember` | `.../get-member-ledgers-use-case.ts` | Jasa seluruh anggota | Semua |

### SHU
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `SaveFiscalYearShuUseCase.execute` / `FiscalYearShuRepository.save` | `src/features/shu/application/save-fiscal-year-shu-use-case.ts` | Simpan SHU Bersih tahun buku (upsert) | Semua |
| `GetFiscalYearShuUseCase.execute` / `netShu` | `.../get-fiscal-year-shu-use-case.ts` | Baca SHU Bersih | Semua |
| `GetShuBasisRowsUseCase.execute` | `.../get-shu-basis-rows-use-case.ts` | Basis SHU per anggota | Semua |
| `calculateShuPools`, `calculateShuRate`, `distributeMemberShu`, `totalShuBasis` | `src/features/shu/domain/shu-calculator.ts` | Alokasi 7 pos, tarif, SHU per anggota | Semua (perhitungan murni) |

### Pengaturan Koperasi
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `GetSettingsUseCase.execute` / `loadSettingsAsync` | `src/features/settings/application/get-settings-use-case.ts`, `src/actions/settings-actions.ts` | Baca pengaturan | Semua; publik (anon) untuk halaman publik |
| `UpdateSettingsUseCase.execute` / `saveSettingsAsync` / `SettingsRepository.updateSettings` | `.../update-settings-use-case.ts`, `src/actions/settings-actions.ts` | Simpan pengaturan, termasuk Reset ke Default | SA |

### Log Aktivitas
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `addAuditLog` → Server Action `recordAuditLog` | `src/features/audit-log/infrastructure/audit-logger.ts`, `src/actions/audit-log-actions.ts` | Tambah entri log (peran diisi trigger DB) | Semua |
| `getAuditLogs` | `.../audit-logger.ts` | 200 log terbaru | SA (Admin tidak bisa membuka halaman Log Aktivitas; RLS hanya mengembalikan catatan backup miliknya) |
| `clearAuditLogs` | `.../audit-logger.ts` | Tidak menghapus apa pun (hanya peringatan; log immutable) | - |

### Backup/Restore
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `checkIfBackupNeeded`, `getBackupIdentity` | `src/features/admin/infrastructure/backup-guard.ts` | Cek apakah backup hari ini sudah ada (dari audit log `BACKUP_DOWNLOAD` milik akun sendiri; diizinkan policy `own backup select`) | Semua |
| `downloadBackupFile`, `buildDatabaseBackupWorkbook`, `buildRatReportWorkbook` | `backup-guard.ts`, `backup-exporter.ts` | Unduh backup database (6 tabel, lihat catatan) dan laporan RAT | Semua |
| `recordBackupCompleted`, `recordBackupSkipped` | `backup-guard.ts` | Catat `BACKUP_DOWNLOAD` / `BACKUP_SKIPPED` | Semua |
| `parseBackupWorkbook`, `performDatabaseRestore` | `src/features/admin/infrastructure/database-restore.ts` | Baca berkas backup lalu upsert per baris | SA (hanya di UI; lihat catatan) |

Catatan: tabel yang di-backup adalah `members`, `member_monthly_savings`, `member_investments`, `member_service_contributions`, `fiscal_year_shu`, `cooperative_settings`. **`user_roles`, `audit_logs`, dan akun login tidak ikut backup/restore.** Restore dibatasi ke Superadmin hanya di antarmuka. Di database, restore adalah tulis biasa ke tiap tabel. Peran lain secara teknis bisa menulis tabel anggota, transaksi, dan SHU (yang memang boleh mereka ubah), tetapi tidak bisa mengubah `cooperative_settings`.

### Akun Pengurus (BARU)
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `listPengurusAccounts` → `ManagePengurusAccountsUseCase.list` | `src/actions/user-management-actions.ts`, `src/features/user-management/application/manage-pengurus-accounts-use-case.ts` | Daftar akun + peran + status | SA |
| `createPengurusAccount` → `.create` | idem | Buat akun login + peran (rollback jika peran gagal disimpan) | SA |
| `updatePengurusAccount` → `.updateProfile` | idem | Ubah nama dan peran | SA |
| `setPengurusActive` → `.setActive` | idem | Nonaktifkan / aktifkan akun | SA |
| `resetPengurusPassword` → `.resetPassword` | idem | Ganti kata sandi akun | SA |
| `SupabasePengurusAccountRepository` (findActiveRole, hasRoleRecord, list, create, saveProfile, setActive, setPassword) | `src/features/user-management/infrastructure/supabase-pengurus-account-repository.ts` | Implementasi dengan service role | (dipanggil use case) |
| `LoginUseCase.execute` / `SupabaseAuthRepository.login` | `src/features/auth/...` | Login; tolak akun tanpa peran aktif | Semua peran |
| `AuthSessionUseCase.getCurrentRole` | `src/features/auth/application/auth-session-use-case.ts` | Peran akun yang sedang login | Semua peran |
| `checkLoginRateLimit` | `src/actions/login-attempt-actions.ts` | Batas 5 percobaan login per 5 menit per IP | Publik |

### Portal Cek Simpanan
| Nama fungsi di kode | File | Fungsi singkat | Peran |
|---|---|---|---|
| `searchMemberByNik` | `src/actions/nik-search-actions.ts` | Cari anggota by NIK 16 digit; rate limit 5 kali per 5 menit per IP; kembalikan profil publik, simpanan, investasi | Publik (service role di server) |
| `getPublicCooperativeStats` | `src/actions/public-stats-actions.ts` | Statistik koperasi untuk halaman publik | Publik (service role di server) |

---

## C. Implementasi role management

### C.1 Penyimpanan peran
- **Tabel `public.user_roles`** (bukan `app_metadata`): kolom `role` (text, CHECK) dan `is_active` (boolean). Satu akun = satu peran.
- Nilai valid: `superadmin`, `admin`. Versi awal memakai lima jabatan (`superadmin`, `ketua`, `wakil_ketua`, `sekretaris`, `bendahara`); 0003 versi sekarang mengganti CHECK-nya dan mengubah jabatan lama selain superadmin menjadi `admin`.
- Alasan memakai tabel, bukan `app_metadata` (komentar di 0003 dan kode): perubahan dan pencabutan peran berlaku pada query berikutnya tanpa menunggu token login diperbarui.

### C.2 Helper SQL (`0003_roles.sql`)
| Nama | Cara kerja |
|---|---|
| `public.current_app_role()` | `SECURITY DEFINER`, `STABLE`. Mengembalikan `role` milik `auth.uid()` bila `is_active`; selain itu NULL. |
| `public.has_app_role(VARIADIC allowed text[])` | `true` jika `current_app_role()` termasuk daftar `allowed`. Dipakai di policy sebagai `(SELECT public.has_app_role(...))` supaya dievaluasi sekali per query. |
| `public.guard_member_status_change()` | Ada di versi awal 0003 untuk membatasi perubahan status anggota. Sekarang dihapus (`DROP TRIGGER/FUNCTION IF EXISTS`) karena semua peran boleh mengubah status anggota. |
| `public.set_audit_log_role()` + trigger | Mengisi `audit_logs.user_role` saat INSERT dari role `authenticated`. |

EXECUTE kedua fungsi dicabut dari `public`/`anon`, diberikan ke `authenticated`.

### C.3 Helper TypeScript
| Nama | File | Cara kerja |
|---|---|---|
| `APP_ROLES`, `AppRole`, `ROLE_LABELS`, `isAppRole` | `src/features/auth/domain/roles.ts` | Daftar dan label peran |
| `Permission`, `PERMISSION_ROLES`, `hasPermission(role, permission)` | idem | Empat izin, semuanya khusus Superadmin: `kelola_pengguna`, `ubah_pengaturan`, `restore_backup`, `lihat_log_aktivitas`. Harus sama dengan policy di 0003. |
| `PERMISSION_LABELS`, `SHARED_ACCESS_LABELS`, `describeAllowedRoles` | idem | Label untuk tabel hak akses dan pesan "Hanya X yang dapat ..." |
| `fetchActiveRole(client, userId)` | `src/features/auth/infrastructure/role-query.ts` | Satu-satunya pembaca `user_roles`; dipakai middleware, repository auth, dan repository akun pengurus. Mengembalikan null bila tidak ada peran aktif; melempar error bila query gagal. |
| `RoleProvider`, `useRole()` (`role`, `isLoading`, `can`) | `src/features/auth/presentation/role-context.tsx` | Memuat peran sekali untuk panel admin. Peran dicabut di tengah sesi → logout dan arahkan ke `/login?reason=no-role`. Gagal membaca (jaringan) → tetap login tanpa izin. |
| `PermissionGate`, `PermissionNotice` | `src/features/auth/presentation/permission-gate.tsx` | Tampilkan isi hanya bila berizin; selain itu tampilkan "Mode lihat saja. Hanya … yang dapat …", nilai biasa, atau tidak menampilkan apa pun. |
| `ManagePengurusAccountsUseCase.authorize` | `src/features/user-management/application/manage-pengurus-accounts-use-case.ts` | Cek `hasPermission(role, "kelola_pengguna")` di server untuk setiap aksi Kelola Pengguna |
| `middleware`, `RESTRICTED_ROUTES` | `middleware.ts` | Tolak `/admin/*` tanpa peran aktif; alihkan `/admin/pengguna` tanpa `kelola_pengguna` dan `/admin/activity-logs` tanpa `lihat_log_aktivitas` ke `/admin/overview` |

### C.4 Migration baru
| File | Tanggal | Ringkasan |
|---|---|---|
| `database/migrations/0003_roles.sql` | dibuat 10 Desember 2026; versi awal dijalankan di dev 10 Desember 2026; versi sederhana: jalankan ulang di dev `PERLU KONFIRMASI`; produksi `PERLU KONFIRMASI` | (1) tabel `user_roles` (peran `superadmin`/`admin`; CHECK lama lima jabatan diganti dan jabatan lama dipetakan ke `admin`) + RLS; (2) fungsi `current_app_role`, `has_app_role`; (3) semua akun lama dijadikan `superadmin`; (4) hapus semua policy `authenticated` lama di 7 tabel aplikasi, ganti dengan policy baru: semua jabatan boleh menulis data anggota, transaksi, SHU, dan log, sedangkan UPDATE `cooperative_settings` hanya Superadmin; (5) hapus trigger status anggota dari versi awal; (6) kolom `audit_logs.user_role` + trigger pengisinya. Satu transaksi, aman dijalankan ulang. |

Urutan di produksi (`database/README.md`): jalankan 0003 **sebelum** deploy kode baru. Kode baru menolak semua login bila tabel `user_roles` belum ada.

Data uji (dev saja, tidak di-commit): `dev-seed/seed_dev_akun_pengurus.sql` membuat 6 akun `@kedungsana.com`: `superadmin` berperan Superadmin; `ketua`, `wakil1`, `wakil2`, `sekretaris`, `bendahara` berperan Admin. Semua memakai kata sandi default.

### C.5 Cara menetapkan superadmin pertama
1. Otomatis saat 0003 pertama kali dijalankan: `INSERT INTO user_roles ... SELECT id, 'superadmin' FROM auth.users ON CONFLICT DO NOTHING`. Semua akun yang sudah ada menjadi superadmin.
2. Setelah itu, superadmin mengatur peran akun lain di `/admin/pengguna`.
3. Lewat SQL Editor (service role) juga bisa, dengan INSERT/UPDATE ke `user_roles`. Cara ini tidak tercatat di log aktivitas.

### C.6 Pengaman
| Pengaman | Implementasi | Pesan |
|---|---|---|
| Ubah peran diri sendiri | `updateProfile`: jika `userId === callerId` dan peran baru tanpa `kelola_pengguna`, ditolak | "Anda tidak bisa menurunkan peran akun Anda sendiri." |
| Nonaktifkan diri sendiri | `setActive`: jika `userId === callerId`, ditolak | "Anda tidak bisa menonaktifkan akun Anda sendiri." |
| Superadmin terakhir | **Tidak ada pengecekan jumlah superadmin secara eksplisit.** Akibat dua aturan di atas, superadmin yang sedang beraksi selalu tetap superadmin aktif, sehingga lewat aplikasi selalu tersisa minimal satu superadmin. Lewat SQL Editor/dashboard Supabase pengaman ini bisa dilewati. | - |
| Akun nonaktif | `user_roles.is_active = false` membuat `current_app_role()` NULL (semua baca/tulis data ditolak RLS seketika), ditambah `ban_duration = 876000h` di Supabase Auth (login ditolak). | Login: "Email atau kata sandi tidak valid. Pastikan akun sudah terdaftar." (pesan umum; kode tidak membedakan akun yang diblokir). Sedang login: dialihkan ke `/login?reason=no-role` dengan pesan "Akun Anda belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." |
| Akun tanpa peran | Login ditolak setelah autentikasi, lalu sesi dihapus | "Akun ini belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." |
| Akun baru tanpa peran | `create`: bila penyimpanan peran gagal, akun login dihapus kembali | "Gagal membuat akun pengurus." |
| Panggilan langsung Server Action | Setiap action Kelola Pengguna mengecek peran pemanggil di server | "Akses ditolak: hanya Superadmin yang dapat mengelola akun pengurus." |
| Validasi input | email harus berformat valid; kata sandi minimal 8 karakter; nama wajib (maks. 100 karakter); peran harus salah satu dari lima | "Format email tidak valid." / "Kata sandi minimal 8 karakter." / "Nama pengurus wajib diisi." / "Peran tidak valid." / "Email ini sudah terdaftar sebagai akun." |

### C.7 Aksi yang dicatat ke log aktivitas
Dicatat dari browser setelah aksi berhasil (`user-management-panel.tsx`):

| Nama aksi (persis) | Severity | Kapan |
|---|---|---|
| `USER_CREATE` | success | Akun pengurus dibuat |
| `USER_ROLE_UPDATE` | warning | Nama/peran diubah (mencatat peran lama → baru) |
| `USER_DEACTIVATE` | danger | Akun dinonaktifkan |
| `USER_REACTIVATE` | success | Akun diaktifkan kembali |
| `USER_PASSWORD_RESET` | warning | Kata sandi diganti |

Selain itu, **setiap** entri log sekarang mencatat peran pelaku (`audit_logs.user_role`), yang ditampilkan di bawah nama pelaku di halaman Log Aktivitas.

**Penolakan akses: `TIDAK DIIMPLEMENTASIKAN`.** Tidak ada aksi log untuk akses yang ditolak (misalnya `ACCESS_DENIED`). Form yang tidak diizinkan tidak ditampilkan, penolakan RLS tidak dicatat, dan redirect middleware tidak dicatat.

Catatan lain:
- Contoh `UPDATE_ROLE` di permintaan tidak ada; nama yang dipakai adalah `USER_ROLE_UPDATE`.

---

## D. Matriks akses final

✓ = boleh ubah/aksi · L = lihat saja · – = tidak tampil/tidak bisa. Kolom "Ditegakkan di" menunjukkan lapisan yang menolak.

| Fitur | Superadmin | Admin | Ditegakkan di |
|---|---|---|---|
| Login panel admin | ✓ | ✓ | Login + middleware (wajib peran aktif) |
| Overview | L | L | RLS SELECT |
| Daftar, cari, filter anggota | L | L | RLS SELECT |
| Tambah anggota (scan KTP) | ✓ | ✓ | RLS `members` INSERT |
| Bukti Simpanan Pokok saat pendaftaran | ✓ | ✓ | RLS savings INSERT |
| Edit profil & foto anggota | ✓ | ✓ | RLS `members` UPDATE |
| Cetak kartu anggota | ✓ | ✓ | (tanpa pembatasan) |
| Validasi Simpanan Pokok | ✓ | ✓ | RLS |
| Input Simpanan Wajib/Sukarela | ✓ | ✓ | RLS |
| Input Investasi (jika fitur aktif) | ✓ | ✓ | RLS |
| Input Partisipasi Jasa | ✓ | ✓ | RLS |
| Cetak kwitansi & buku mutasi | ✓ | ✓ | (tanpa pembatasan) |
| Nonaktifkan/aktifkan anggota + Berita Acara | ✓ | ✓ | RLS `members` UPDATE |
| SHU Cepat: lihat & ekspor | ✓ | ✓ | RLS SELECT |
| SHU Cepat: isi SHU Bersih | ✓ | ✓ | RLS |
| Laporan Tahunan: lihat, cetak, ekspor | ✓ | ✓ | RLS SELECT |
| Spreadsheet View | L | L | (lihat saja untuk semua) |
| Log Aktivitas | L | – | Middleware + menu + RLS SELECT; UPDATE/DELETE dicabut |
| Unduh backup (popup harian & tombol Backup Data) | ✓ | ✓ | RLS SELECT |
| Ubah Pengaturan | ✓ | L | UI + RLS `cooperative_settings` UPDATE |
| Restore dari backup | ✓ | – | **UI saja** (lihat catatan bagian B) |
| Kelola Pengguna | ✓ | – | Middleware + Server Action + use case |

**Rincian halaman Pengaturan:**

| Bagian (judul di layar) | Superadmin | Admin |
|---|---|---|
| Identitas Koperasi | ✓ | L |
| Identitas Pelaporan & Pengurus | ✓ | L |
| Tahun Buku Aktif | ✓ | L |
| Ketentuan Keuangan | ✓ | L |
| Persentase Pos Pembagian SHU | ✓ | L |
| Fitur Investasi | ✓ | L |
| Tombol Reset ke Default & Simpan Perubahan | ✓ | – |
| Sesi Administrator (Logout) | ✓ | ✓ |
| Pemulihan Data (Restore) | ✓ | – |
| Tombol bar atas: Backup Data | ✓ | ✓ |

Seluruh isian Pengaturan memakai satu izin (`ubah_pengaturan`); tidak ada pembagian per bagian.

**Perbedaan dengan rencana:**
1. Matriks berubah dua kali pada 10 Desember 2026:
   - Usulan awal memakai matriks ketat: transaksi hanya Bendahara, Log Aktivitas tidak terlihat oleh Sekretaris/Bendahara, Wakil Ketua tidak bisa backup, dan Pengaturan dibagi (identitas oleh Sekretaris, kebijakan oleh Ketua). Pengembang menilainya terlalu membatasi.
   - Versi kedua, yang ada di commit `e8d106d`, membatasi per jabatan: transaksi hanya SA/K/B, SHU Bersih hanya SA/B, status anggota hanya SA/K/B, dan Pengaturan hanya SA/K/S.
   - Versi ketiga disederhanakan pengembang: hanya kelola akun pengurus, ubah Pengaturan, dan restore yang khusus Superadmin, tetapi masih dengan lima jabatan.
   - Versi akhir (matriks di atas): karena keempat jabatan pengurus kini punya hak yang sama, jabatan diringkas menjadi dua peran, **Superadmin** dan **Admin**. Versi lima jabatan diarsipkan di `dev-seed/arsip-5-jabatan/` (tidak di-commit) bila perlu dikembalikan.
2. Permintaan dokumentasi menyebut tiga peran (superadmin, ketua, pengurus); implementasi memakai dua peran (superadmin, admin). Ketua termasuk Admin.
3. Restore hanya dibatasi di antarmuka, tidak ada aturan "restore" khusus di database.
4. Penolakan akses tidak dicatat di log (lihat C.7).
5. Tidak ada pesan penolakan khusus untuk Restore; kartu Restore tidak ditampilkan bagi Admin.

**Keterbatasan yang teridentifikasi dari kode (untuk bagian keterbatasan SDD):**
- UPDATE `cooperative_settings` oleh Admin lewat API langsung tidak menghasilkan error: RLS membuat 0 baris berubah dan `updateSettings` tidak memeriksa jumlah baris. Data aman (tidak berubah), tetapi tidak ada pesan penolakan.
- Sistem tidak membedakan jabatan organisasi (Ketua, Bendahara, dan seterusnya); semua pengurus berperan Admin. Siapa pelakunya terlihat dari email akun di log aktivitas, sedangkan kolom peran hanya berisi Admin atau Superadmin.
- Entri log di dev yang dibuat ketika masih lima jabatan menyimpan nilai lama (misalnya `bendahara`). Halaman Log Aktivitas tidak menampilkan label peran untuk nilai yang tidak dikenal.
- Log akun pengurus ditulis dari browser setelah aksi berhasil; bila browser tertutup tepat setelah aksi, entri log bisa tidak tercatat.
- Perubahan peran langsung berlaku di database, tetapi tampilan menu/form di browser pengguna yang sedang login baru menyesuaikan setelah halaman dimuat ulang. Pengecualian: peran dicabut atau akun dinonaktifkan, yang dialihkan oleh middleware pada navigasi berikutnya.
- `user_roles` tidak termasuk backup/restore.
- Admin masih bisa membaca catatan `BACKUP_DOWNLOAD` miliknya sendiri lewat API (sengaja, untuk popup backup). Kolom `username` diisi dari browser, jadi pencocokan dengan email sesi bergantung pada isi yang dikirim aplikasi.

---

## E. Halaman dan menu

### E.1 Route admin dan peran
| Route | Halaman | Peran |
|---|---|---|
| `/login` | Login | Publik; akun berperan aktif yang sudah login dialihkan ke `/admin/overview` |
| `/admin` | Redirect ke `/admin/overview` | Semua peran |
| `/admin/overview` | Overview | Semua peran |
| `/admin/input-data` | Input Data (daftar & tambah anggota) | Semua peran |
| `/admin/input-data/[memberId]` | Detail Anggota | Semua peran |
| `/admin/quick-shu` | SHU Cepat | Semua peran |
| `/admin/laporan` | Laporan Tahunan | Semua peran |
| `/admin/pengaturan` | Pengaturan | Semua peran melihat; ubah dan restore: SA |
| `/admin/activity-logs` | Log Aktivitas | SA |
| `/admin/pengguna` | **Kelola Pengguna (BARU)** | SA |
| `/`, `/cek-simpanan` | Halaman publik, portal cek simpanan | Publik |

### E.2 Halaman baru: Kelola Pengguna (`/admin/pengguna`)
File: `app/admin/pengguna/page.tsx` → `src/features/user-management/presentation/user-management-panel.tsx`.

Elemen di layar (urut dari atas):
1. **Kartu judul** "Kelola Pengguna & Peran" dengan penjelasan singkat.
2. **Tabel "Hak Akses per Peran"**: kolom Aksi, Superadmin, Admin. Ada 10 baris: 6 hak bersama (✓ untuk keduanya) dan 4 izin khusus Superadmin (✓ Superadmin, — Admin).
3. **Banner pesan** sukses/gagal.
4. **Form "Tambah Akun Pengurus"**: Nama, Peran (Superadmin atau Admin, default Admin), Email, Kata Sandi Awal (minimal 8), tombol **Buat Akun**.
5. **"Daftar Akun"**: satu kartu per akun, berisi:
   - email, "Login terakhir: …", lencana status (**Aktif** / **Nonaktif** / **Belum ada peran**)
   - isian Nama, pilihan Peran, tombol **Simpan** (aktif bila ada perubahan)
   - tombol **Nonaktifkan Akun** / **Aktifkan Akun** (hanya bila sudah punya peran)
   - tombol **Ganti Kata Sandi**, yang membuka form sebaris: Kata Sandi Baru + **Simpan Kata Sandi**

Tidak ada modal dan tidak ada fitur hapus akun.

Alur singkat: Superadmin membuka menu Kelola Pengguna → mengisi form → Buat Akun → Server Action memeriksa peran pemanggil → validasi → buat akun di Supabase Auth + baris `user_roles` → daftar dimuat ulang → log `USER_CREATE`. Ubah peran, nonaktifkan, dan ganti sandi mengikuti alur yang sama dengan aksi masing-masing.

### E.3 Menu sidebar dan bar atas per peran
| Elemen | Superadmin | Admin |
|---|---|---|
| Overview, Input Data, SHU Cepat, Laporan Tahunan | ✓ | ✓ |
| Kelola Pengguna | ✓ | – |
| Pengaturan | ✓ | ✓ |
| Log Aktivitas | ✓ | – |
| Lencana peran di bar atas (layar ≥ md) | ✓ | ✓ |
| Spreadsheet View (bar atas) | ✓ | ✓ |
| Backup Data (bar atas, hanya di halaman Pengaturan) | ✓ | ✓ |

### E.4 Perilaku saat akses ditolak
| Situasi | Perilaku | Pesan |
|---|---|---|
| Belum login, membuka `/admin/*` | Redirect ke `/login` | - |
| Login, tetapi tanpa peran aktif | Saat login: sesi dihapus. Saat membuka `/admin/*`: redirect ke `/login?reason=no-role` | "Akun ini belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." / "Akun Anda belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." |
| Admin membuka `/admin/pengguna` atau `/admin/activity-logs` lewat URL | Redirect ke `/admin/overview` | (tanpa pesan) |
| Isian Pengaturan (Admin) | Tampil abu-abu dan tidak bisa diedit; tombol Simpan/Reset tidak tampil | "Mode lihat saja. Hanya Superadmin yang dapat mengubah Pengaturan." |
| Restore, menu Kelola Pengguna, menu Log Aktivitas (Admin) | Tidak ditampilkan | (tanpa pesan) |
| Panggilan langsung Server Action Kelola Pengguna | Ditolak use case | "Akses ditolak: hanya Superadmin yang dapat mengelola akun pengurus." |
| UPDATE pengaturan langsung lewat API tanpa izin | 0 baris berubah, tanpa error | (tanpa pesan; lihat keterbatasan di D) |
| Admin membaca `audit_logs` langsung lewat API | Hanya catatan `BACKUP_DOWNLOAD` miliknya sendiri yang kembali; log lain tidak terlihat | (tanpa pesan) |

---

## F. Draf kebutuhan untuk SRS v1.1

### F.1 FR baru

**FR-17 Manajemen Akun Pengurus**
- FR-17a Sistem harus menyediakan halaman Kelola Pengguna yang hanya dapat diakses oleh Superadmin.
- FR-17b Sistem harus memungkinkan Superadmin membuat akun pengurus dengan nama, email, kata sandi awal minimal 8 karakter, dan satu peran (Superadmin atau Admin).
- FR-17c Sistem harus menolak pembuatan akun dengan email yang sudah terdaftar atau berformat tidak valid.
- FR-17d Sistem harus memungkinkan Superadmin mengubah nama dan peran akun pengurus.
- FR-17e Sistem harus memungkinkan Superadmin menonaktifkan dan mengaktifkan kembali akun pengurus; akun nonaktif tidak dapat login dan tidak dapat mengakses data.
- FR-17f Sistem harus memungkinkan Superadmin mengganti kata sandi akun pengurus.
- FR-17g Sistem harus menolak Superadmin menurunkan peran atau menonaktifkan akunnya sendiri, sehingga selalu tersisa minimal satu Superadmin aktif.
- FR-17h Sistem harus menampilkan tabel hak akses per peran pada halaman Kelola Pengguna.
- FR-17i Sistem harus mencatat pembuatan akun, perubahan peran, penonaktifan/pengaktifan, dan penggantian kata sandi ke log aktivitas.

**FR-18 Pembatasan Hak Akses**
- FR-18a Sistem harus menolak login dan akses panel admin bagi akun yang belum memiliki peran aktif.
- FR-18b Sistem harus mengizinkan peran Admin dan Superadmin melakukan pekerjaan operasional: melihat seluruh data, menambah dan mengubah data anggota, menonaktifkan dan mengaktifkan kembali anggota, mencatat Simpanan Pokok, Wajib, Sukarela, Investasi, dan Partisipasi Jasa, mengisi SHU Bersih, mencetak dokumen, mengekspor laporan, dan mengunduh backup.
- FR-18c Sistem harus membatasi perubahan Pengaturan koperasi hanya bagi Superadmin; Admin hanya dapat melihat.
- FR-18d Sistem harus membatasi pemulihan data (restore) hanya bagi Superadmin.
- FR-18e Sistem harus menampilkan halaman Pengaturan dalam mode lihat saja bagi Admin, dengan keterangan peran yang berwenang, serta menyembunyikan menu Kelola Pengguna dan fitur Restore.
- FR-18f Sistem harus menegakkan pembatasan FR-18c di tingkat basis data, sehingga permintaan langsung ke API tanpa melalui antarmuka tidak mengubah Pengaturan.
- FR-18g Sistem harus mencatat peran pelaku pada setiap entri log aktivitas.
- FR-18h Sistem harus membatasi akses ke Log Aktivitas hanya bagi Superadmin, di antarmuka maupun di tingkat basis data. Peran Admin tetap menghasilkan entri log untuk setiap aksinya.

Catatan: FR-18d hanya ditegakkan di antarmuka (lihat D). Jika FR-18f ingin mencakup restore, kode perlu diubah atau kalimat FR disesuaikan.

### F.2 FR lama yang berubah

| FR lama | Fitur | Kalimat revisi | Status kode FR |
|---|---|---|---|
| FR-01 | Autentikasi Admin | "Sistem harus menyediakan halaman login bagi pengurus menggunakan email dan kata sandi, membatasi 5 percobaan gagal per 5 menit per alamat IP, dan hanya mengizinkan masuk akun yang memiliki peran aktif." | Pasti (memori pengembang) |
| FR-14 | Log Aktivitas | Tambahkan: "… log aktivitas hanya dapat dilihat oleh Superadmin; setiap entri mencantumkan identitas akun dan peran pelaku; log mencakup tindakan pengelolaan akun pengurus." | Pasti |
| FR-12 | Portal Akses Mandiri Anggota | Tidak berubah (portal tidak memakai peran). | Pasti |
| (pengaturan koperasi) | | "… pengaturan hanya dapat diubah oleh Superadmin; Admin hanya dapat melihat." | **PERLU KONFIRMASI** nomor FR |
| (backup/restore) | | "… restore hanya dapat dilakukan Superadmin; backup dapat diunduh semua peran." | **PERLU KONFIRMASI** |

FR pencatatan simpanan/investasi/jasa, status keanggotaan, dan SHU **tidak berubah**: tetap dapat dilakukan semua pengurus (peran Admin). FR-13, FR-15, dan FR-16 disebut di permintaan, tetapi isinya tidak dapat dipastikan dari repo: **PERLU KONFIRMASI**. Cocokkan baris tanpa nomor di atas dengan FR yang sesuai di 2_SRS_Koperasi.

### F.3 NFR terdampak
| NFR | Revisi |
|---|---|
| NFR-03 | "Akses ke fitur pengelolaan data hanya diberikan kepada pengurus yang telah terautentikasi dan memiliki peran aktif, sesuai hak akses perannya. Pembatasan ditegakkan di basis data (Row Level Security), tidak hanya di antarmuka." |
| NFR-04 | Tetap. Kunci service role dipakai juga oleh Kelola Pengguna, tetap hanya di server (`src/utils/supabase-admin.ts`, `server-only`). |
| NFR-08 | Tetap. |
| Usulan NFR-09 (baru, opsional) | "Perubahan atau pencabutan peran harus berlaku pada permintaan data berikutnya tanpa menunggu sesi login berakhir." (didukung desain tabel `user_roles`) |

---

## G. Use case

Aktor: **Admin** (semua pengurus), **Superadmin** (mewarisi semua use case Admin, ditambah empat use case khusus), serta **Anggota** (publik, tanpa login).

| Aktor | Use case | Relasi |
|---|---|---|
| Admin | Login | «include» Cek peran aktif; «include» Cek batas percobaan login |
| Admin | Logout | |
| Admin | Lihat Overview | |
| Admin | Kelola data anggota (lihat, cari, tambah, edit profil/foto) | Tambah anggota «extend» Pindai KTP |
| Admin | Cetak dokumen (kartu, kwitansi, buku mutasi, laporan) | |
| Admin | Lihat SHU & ekspor laporan | |
| Admin | Lihat Spreadsheet View | |
| Admin | Unduh backup | |
| Admin | Lihat Pengaturan | |
| Admin | Catat transaksi simpanan (Pokok, Wajib, Sukarela, Investasi, Jasa) | |
| Admin | Nonaktifkan/aktifkan anggota | «include» Hitung pengembalian dana; «extend» Cetak Berita Acara |
| Admin | Isi SHU Bersih | |
| Superadmin | Ubah Pengaturan | «include» Konfirmasi perubahan; «extend» Reset ke default |
| Superadmin | Restore data | |
| Superadmin | Lihat Log Aktivitas | |
| Superadmin | Kelola akun pengurus | «extend» Buat akun; «extend» Ubah peran; «extend» Nonaktifkan/aktifkan akun; «extend» Ganti kata sandi |
| Anggota | Cek simpanan via NIK | «include» Cek batas pencarian NIK |
| Anggota | Lihat halaman publik | |

Catatan: "Catat log aktivitas" adalah perilaku sistem yang menyertai hampir semua use case. Bisa digambar sebagai «include» dari use case pengubah data, atau cukup dijelaskan di teks; pilihannya mengikuti gaya diagram lama (`PERLU KONFIRMASI`).

---

## H. Skenario black-box Bagian N: Hak Akses

**Status semua skenario: Belum dijalankan.** Tidak ada tes otomatis untuk fitur ini. Suite Playwright yang ada (`blackbox/`) belum mencakup role management. Gunakan akun dev dari `dev-seed/seed_dev_akun_pengurus.sql` (6 akun `@kedungsana.com`: 1 Superadmin, 5 Admin). Jalankan ulang seed tersebut untuk mengembalikan kondisi awal.

Teknik: **EP** = Equivalence Partitioning, **BVA** = Boundary Value Analysis.

| ID | FR | Skenario | Langkah | Data uji | Hasil yang diharapkan (sesuai kode) | Teknik |
|---|---|---|---|---|---|---|
| N-01 | FR-17a | Superadmin membuka Kelola Pengguna | Login SA → klik menu Kelola Pengguna | superadmin@kedungsana.com | Halaman tampil dengan tabel hak akses, form tambah, daftar akun | EP |
| N-02 | FR-17a | Admin membuka Kelola Pengguna lewat URL | Login akun Admin → ketik `/admin/pengguna` | ketua@kedungsana.com (Admin) | Dialihkan ke `/admin/overview`; menu Kelola Pengguna tidak ada di sidebar | EP |
| N-03 | FR-17b | Buat akun valid | Form tambah → isi → Buat Akun | Nama "UJI ROLE", email uji.role@kedungsana.com, sandi 8 karakter, peran Admin | "Akun … berhasil dibuat."; akun muncul di daftar berstatus Aktif; log `USER_CREATE` | EP |
| N-04 | FR-17b | Kata sandi 7 karakter | Form tambah, sandi 7 karakter | "Kedung1" | Ditolak oleh validasi browser (minLength); bila dikirim, "Kata sandi minimal 8 karakter." | BVA |
| N-05 | FR-17b | Kata sandi tepat 8 karakter | Form tambah, sandi 8 karakter | "Kedung12" | Akun dibuat | BVA |
| N-06 | FR-17c | Email sudah terdaftar | Form tambah dengan email yang sudah ada | ketua@kedungsana.com | "Email ini sudah terdaftar sebagai akun." | EP |
| N-07 | FR-17c | Email tidak valid | Form tambah | "bukan-email" | Ditolak oleh validasi browser (type=email); bila dikirim, "Format email tidak valid." | EP |
| N-08 | FR-17d | Ubah peran akun lain | Ubah peran wakil2 menjadi Superadmin → Simpan → login wakil2 → kembalikan ke Admin | wakil2@kedungsana.com | Tersimpan; log `USER_ROLE_UPDATE`; setelah login ulang, wakil2 melihat menu Kelola Pengguna dan lencana "Superadmin" | EP |
| N-09 | FR-17g | SA menurunkan peran sendiri | Pada kartu akun sendiri, ubah peran ke Admin → Simpan | superadmin@kedungsana.com | "Anda tidak bisa menurunkan peran akun Anda sendiri."; peran tetap Superadmin | EP |
| N-10 | FR-17g | SA menonaktifkan diri sendiri | Pada kartu akun sendiri, klik Nonaktifkan Akun | superadmin@kedungsana.com | "Anda tidak bisa menonaktifkan akun Anda sendiri." | EP |
| N-11 | FR-17g | Superadmin terakhir | Pastikan hanya satu akun SA aktif → coba N-09 dan N-10 | 1 SA aktif | Keduanya ditolak; tetap ada 1 SA aktif. (Tidak ada pengecekan jumlah SA terpisah; pengaman berasal dari N-09/N-10.) | BVA |
| N-12 | FR-17e | Login dengan akun nonaktif | SA menonaktifkan wakil2 → logout → login wakil2 | wakil2@kedungsana.com | Login ditolak: "Email atau kata sandi tidak valid. Pastikan akun sudah terdaftar."; log `USER_DEACTIVATE` | EP |
| N-13 | FR-17e | Akun dinonaktifkan saat sedang login | wakil2 login di browser lain → SA menonaktifkan → wakil2 pindah halaman | wakil2 | Dialihkan ke `/login?reason=no-role` dengan pesan "Akun Anda belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." | EP |
| N-14 | FR-17e | Aktifkan kembali | SA klik Aktifkan Akun pada wakil2 → login wakil2 | wakil2 | Login berhasil; log `USER_REACTIVATE` | EP |
| N-15 | FR-17f | Ganti kata sandi akun lain | Ganti Kata Sandi → isi 8 karakter → login dengan sandi baru | bendahara@kedungsana.com | Login dengan sandi baru berhasil, sandi lama ditolak; log `USER_PASSWORD_RESET` | EP |
| N-16 | FR-18a | Akun tanpa peran | Buat akun di dashboard Supabase tanpa baris `user_roles` → login | akun baru | "Akun ini belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin."; tidak masuk panel | EP |
| N-17 | FR-18b | Admin input simpanan | Login wakil1 (Admin) → Detail Anggota dummy → Bayar & Validasi Pokok, input Wajib/Sukarela, Investasi (jika aktif), Partisipasi Jasa | wakil1, anggota dummy NIK 9999… | Semua form tampil dan tersimpan; log `SAVING_INPUT` dengan peran pelaku (Admin) | EP |
| N-18 | FR-18b | Admin isi SHU Bersih | Login wakil1 (Admin) → SHU Cepat → buka Transparansi → isi SHU Bersih → Simpan SHU | wakil1 | Tersimpan | EP |
| N-19 | FR-18b | Admin nonaktifkan/aktifkan anggota | Login sekretaris (Admin) → Detail Anggota dummy → Nonaktifkan → Aktifkan Kembali | sekretaris, anggota dummy | Status berubah dua kali, berhasil | EP |
| N-20 | FR-18c, FR-18e | Admin membuka Pengaturan | Login akun Admin → Pengaturan | ketua@kedungsana.com (Admin) | Isian tampil abu-abu dan tidak bisa diedit; tombol Simpan/Reset tidak ada; muncul "Mode lihat saja. Hanya Superadmin yang dapat mengubah Pengaturan." | EP |
| N-21 | FR-18c | Superadmin ubah Pengaturan | Login SA → ubah Lokasi Cetak → Simpan → kembalikan | superadmin | Tersimpan; log `UPDATE_SETTINGS` | EP |
| N-22 | FR-18f | Admin update pengaturan lewat API | Login ketua@ (Admin) → DevTools: PATCH `/rest/v1/cooperative_settings` dengan token sesi | ketua | Data **tidak berubah**. Catatan: API tidak mengembalikan error (0 baris); periksa nilai sesudahnya. | EP |
| N-23 | FR-18d, FR-18e | Admin melihat Restore | Login akun Admin → Pengaturan | ketua@kedungsana.com (Admin) | Kartu "Pemulihan Data" tidak tampil | EP |
| N-24 | FR-18b | Kedua peran: hak bersama lain | Login Superadmin, lalu satu akun Admin → tambah anggota dummy dengan bukti Pokok, edit profil, cetak kartu, unduh backup | superadmin, wakil1 | Semua berhasil; Simpanan Pokok anggota baru tercatat LUNAS | EP |
| N-25 | FR-18g / FR-17i | Peran tercatat di log | Setelah N-03, N-17, N-21 → login Superadmin → buka Log Aktivitas | - | Setiap entri menampilkan peran di bawah nama pelaku | EP |
| N-26 | (penolakan tercatat di log) | Penolakan akses tercatat | Lakukan N-02, N-22 → login Superadmin → buka Log Aktivitas | - | **Tidak dapat diuji sebagai Valid: fitur pencatatan penolakan TIDAK DIIMPLEMENTASIKAN.** Jika dijalankan, diperkirakan tidak ada entri penolakan. Putuskan: implementasikan, atau hapus dari kebutuhan. | EP |
| N-27 | FR-18h | Admin membuka Log Aktivitas | Login akun Admin → cek sidebar → ketik `/admin/activity-logs` | ketua@kedungsana.com (Admin) | Menu Log Aktivitas tidak ada; URL dialihkan ke `/admin/overview` | EP |
| N-28 | FR-18h | Admin membaca log lewat API | Login Admin → DevTools: GET `/rest/v1/audit_logs?select=*` dengan token sesi | ketua (Admin) | Hanya baris `BACKUP_DOWNLOAD` milik ketua@kedungsana.com yang kembali (atau kosong); log lain tidak terlihat | EP |
| N-29 | FR-18b | Popup backup tidak muncul ulang di perangkat lain | Admin backup di browser A → login akun yang sama di browser B (localStorage kosong) pada hari yang sama | ketua (Admin) | Popup backup tidak muncul lagi di browser B | EP |

Perintah tes otomatis: `TIDAK DITEMUKAN` (belum ada spec role management).

---

## I. Informasi revisi

- **Tanggal implementasi:** 10 Desember 2026.
- **Commit:** `e8d106d` "feat: implement user management actions and role-based access control" (2026-12-10 11:23 +0700), di atas `4885cff`.
- **Versi aplikasi:** `package.json` version `0.1.0`; watermark di halaman Pengaturan "Versi Sistem v0.1.0-alpha".
- **Migrasi:** `0003_roles.sql`; versi awal sudah di dev, versi sederhana perlu dijalankan ulang di dev (`PERLU KONFIRMASI`); produksi `PERLU KONFIRMASI`.
- **Log Aktivitas khusus Superadmin (10 Desember 2026, belum di-commit):** izin `lihat_log_aktivitas`; menu disembunyikan dan route dialihkan di middleware (`RESTRICTED_ROUTES`); RLS `audit_logs` SELECT hanya Superadmin, ditambah policy `own backup select` agar popup backup harian Admin tetap berfungsi.
- **Dua peran: Superadmin dan Admin (10 Desember 2026, belum di-commit):**
  - `roles.ts`: `APP_ROLES` menjadi `superadmin`, `admin`.
  - `0003_roles.sql`: CHECK `user_roles.role` diganti; jabatan lama selain superadmin diubah menjadi `admin`.
  - Label di layar dan pesan: kata "jabatan" diganti "peran" (Kelola Pengguna, login, lencana bar atas).
  - Seed dev: 1 Superadmin + 5 Admin.
  - Versi lima jabatan diarsipkan di `dev-seed/arsip-5-jabatan/` (patch kode, salinan dokumen, seed).
- **Penyederhanaan hak akses (10 Desember 2026, belum di-commit):**
  - `src/features/auth/domain/roles.ts`: izin tinggal tiga (`kelola_pengguna`, `ubah_pengaturan`, `restore_backup`), semuanya khusus Superadmin.
  - `database/migrations/0003_roles.sql`: policy transaksi dan SHU dibuka untuk semua peran; UPDATE Pengaturan hanya Superadmin; trigger status anggota dihapus.
  - `database/README.md`: keterangan migrasi diperbarui.
  - `member-detail-page.tsx`, `member-panel.tsx`: pembatasan form transaksi dan status anggota dicabut.
  - `app/admin/quick-shu/page.tsx`: dikembalikan ke versi sebelum RBAC (`4885cff`).

**File ditambah (14 di commit, total 31 file bersama 17 yang diubah; ditambah 1 seed dev yang tidak di-commit):**
- `database/migrations/0003_roles.sql`
- `app/admin/pengguna/page.tsx`
- `src/actions/user-management-actions.ts`
- `src/utils/supabase-server.ts`
- `src/features/auth/domain/roles.ts`
- `src/features/auth/infrastructure/role-query.ts`
- `src/features/auth/presentation/role-context.tsx`
- `src/features/auth/presentation/permission-gate.tsx`
- `src/features/user-management/domain/pengurus-account.ts`
- `src/features/user-management/domain/pengurus-account-repository.ts`
- `src/features/user-management/application/manage-pengurus-accounts-use-case.ts`
- `src/features/user-management/infrastructure/supabase-pengurus-account-repository.ts`
- `src/features/user-management/infrastructure/user-management-dependencies.ts`
- `src/features/user-management/presentation/user-management-panel.tsx`
- (tidak di-commit, dev saja) `dev-seed/seed_dev_akun_pengurus.sql`

**File diubah (17):**
- `middleware.ts`
- `database/README.md`
- `app/admin/layout.tsx`, `app/admin/pengaturan/page.tsx`, `app/admin/quick-shu/page.tsx`, `app/admin/activity-logs/page.tsx`, `app/login/page.tsx`
- `src/features/admin/presentation/admin-shell.tsx`
- `src/features/audit-log/domain/audit-log.ts`, `src/features/audit-log/infrastructure/audit-logger.ts`
- `src/features/auth/application/auth-session-use-case.ts`, `src/features/auth/domain/auth-repository.ts`, `src/features/auth/domain/auth-user.ts`, `src/features/auth/infrastructure/supabase-auth-repository.ts`, `src/features/auth/presentation/login-form.tsx`
- `src/features/member/presentation/member-detail-page.tsx`, `src/features/member/presentation/member-panel.tsx`
