# Daftar Screenshot untuk Revisi Pasca Sidang (Role Management)

Semua screenshot diambil di **database dev** dengan akun dari `dev-seed/seed_dev_akun_pengurus.sql` (kata sandi `Kedungsana123`). Jalankan ulang seed itu sebelum mulai supaya semua akun aktif dengan peran awal.

Sebelum memotret:
- Pakai anggota dummy (NIK berawalan `9999`) bila memotret halaman detail anggota.
- Login dengan sandi salah 5 kali dalam 5 menit memblokir IP sementara. Hati-hati saat bergantian akun.
- Popup backup wajib muncul sekali per akun per hari. Selesaikan dulu sebelum memotret.
- Lencana peran di bar atas hanya tampil di layar lebar (≥ md). Potret dengan jendela desktop.

| No | Halaman | Akun / peran | Kondisi layar yang harus terlihat | Untuk bagian |
|---|---|---|---|---|
| 1 | Login (`/login`) | akun tanpa peran / nonaktif | Pesan "Akun ini belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." | FR-18a, N-16 |
| 2 | Login (`/login?reason=no-role`) | wakil2 setelah dinonaktifkan saat sedang login | Pesan "Akun Anda belum diberi peran atau sedang dinonaktifkan. Hubungi Superadmin." | FR-17e, N-13 |
| 3 | Kelola Pengguna (`/admin/pengguna`) | superadmin@kedungsana.com | Tabel Hak Akses per Peran utuh (10 baris × 2 peran: 6 hak bersama, 4 khusus Superadmin) | FR-17h, matriks D |
| 4 | Kelola Pengguna | superadmin | Daftar Akun berisi akun Superadmin dan Admin, satu akun berstatus **Nonaktif** | FR-17a, FR-17e |
| 5 | Kelola Pengguna | superadmin | Form Tambah Akun terisi, lalu banner "Akun … berhasil dibuat." | FR-17b, N-03 |
| 6 | Kelola Pengguna | superadmin | Banner "Email ini sudah terdaftar sebagai akun." | FR-17c, N-06 |
| 7 | Kelola Pengguna | superadmin, pada kartu akun sendiri | Banner "Anda tidak bisa menurunkan peran akun Anda sendiri." | FR-17g, N-09 |
| 8 | Kelola Pengguna | superadmin, pada kartu akun sendiri | Banner "Anda tidak bisa menonaktifkan akun Anda sendiri." | FR-17g, N-10 |
| 9 | Kelola Pengguna | superadmin | Form sebaris "Kata Sandi Baru" terbuka pada salah satu akun | FR-17f |
| 10 | Sidebar + Overview | superadmin | Menu **Kelola Pengguna** ada; lencana "Superadmin" di bar atas | E.3 |
| 11 | Sidebar + Overview | wakil1 (Admin) | Menu Kelola Pengguna dan Log Aktivitas **tidak** ada; lencana "Admin" | E.3, N-27 |
| 12 | Address bar + Overview | ketua (Admin) | Setelah mengetik `/admin/pengguna`, halaman berakhir di `/admin/overview` (potret address bar) | N-02 |
| 13 | Detail Anggota | wakil1 (Admin) | Form Input Simpanan Bulanan, Investasi (jika aktif), Partisipasi Jasa, dan kartu Nonaktifkan **tampil** untuk Admin | FR-18b, N-17, N-19 |
| 14 | Input Data → Tambah Anggota | wakil1 | Bagian Bukti Simpanan Pokok tampil dan bisa diunggah | FR-18b, N-24 |
| 15 | SHU Cepat (panel Transparansi dibuka) | wakil1 | Input SHU Bersih + tombol **Simpan SHU** tampil | FR-18b, N-18 |
| 16 | Pengaturan | superadmin | Isian dapat diedit, tombol Reset & Simpan ada, kartu **Pemulihan Data (Restore dari Backup)** tampil | FR-18c, FR-18d, N-21 |
| 17 | Pengaturan | ketua (Admin) | Teks "Mode lihat saja. Hanya Superadmin yang dapat mengubah Pengaturan."; isian tampil abu-abu dan tidak bisa diedit; tanpa tombol Simpan/Reset; tanpa kartu Restore | FR-18c, FR-18e, N-20, N-23 |
| 18 | Log Aktivitas | superadmin | Entri `USER_CREATE`, `USER_ROLE_UPDATE`, `USER_DEACTIVATE` dengan peran pelaku di bawah nama | FR-17i, FR-18g, N-25 |
| 19 | Log Aktivitas | superadmin | Entri `SAVING_INPUT` oleh akun Admin (peran "Admin" terlihat di bawah nama pelaku) | FR-18g, N-17 |
| 20 | DevTools (tab Network) | ketua (Admin) | PATCH langsung ke `cooperative_settings`: respons tanpa baris berubah; nilai Pengaturan tetap | FR-18f, N-22 |
| 21 | Address bar + Overview | ketua (Admin) | Setelah mengetik `/admin/activity-logs`, halaman berakhir di `/admin/overview` | FR-18h, N-27 |
| 22 | Supabase SQL Editor | - | Hasil query daftar policy setelah 0003 versi sederhana dijalankan; `pengaturan update` berisi `has_app_role('superadmin')`; `audit_logs` punya `superadmin select` dan `own backup select` | Bagian A, C |
| 23 | Supabase Table Editor `user_roles` | - | Isi tabel: 6 akun seed (1 `superadmin`, 5 `admin`) + akun lama, kolom role dan is_active; tidak ada lagi nilai peran lama | Bagian A.2 |

**Tidak bisa dipotret karena tidak ada di aplikasi:**
- Pesan penolakan saat membuka Restore: kartu Restore tidak ditampilkan bagi Admin, jadi tidak ada pesan penolakan.
- Entri log untuk akses yang ditolak: `TIDAK DIIMPLEMENTASIKAN`.
