# Daftar Screenshot untuk Revisi Pasca Sidang (Role Management)

Semua screenshot diambil di **database dev** dengan akun dari `dev-seed/seed_dev_akun_pengurus.sql` (kata sandi `Kedungsana123`). Jalankan ulang seed itu sebelum mulai supaya semua akun aktif dengan jabatan awal.

Sebelum memotret:
- Pakai anggota dummy (NIK berawalan `9999`) bila memotret halaman detail anggota.
- Login dengan sandi salah 5 kali dalam 5 menit memblokir IP sementara. Hati-hati saat bergantian akun.
- Popup backup wajib muncul sekali per akun per hari. Selesaikan dulu sebelum memotret.
- Lencana jabatan di bar atas hanya tampil di layar lebar (≥ md). Potret dengan jendela desktop.

| No | Halaman | Akun / peran | Kondisi layar yang harus terlihat | Untuk bagian |
|---|---|---|---|---|
| 1 | Login (`/login`) | akun tanpa jabatan / nonaktif | Pesan "Akun ini belum diberi jabatan atau sedang dinonaktifkan. Hubungi Superadmin." | FR-18a, N-16 |
| 2 | Login (`/login?reason=no-role`) | Ali setelah dinonaktifkan saat sedang login | Pesan "Akun Anda belum diberi jabatan atau sedang dinonaktifkan. Hubungi Superadmin." | FR-17e, N-13 |
| 3 | Kelola Pengguna (`/admin/pengguna`) | admin@kedungsana.com | Tabel Hak Akses per Jabatan utuh (9 baris × 5 jabatan: 6 hak bersama, 3 khusus Superadmin) | FR-17h, matriks D |
| 4 | Kelola Pengguna | superadmin | Daftar Akun dengan minimal 3 jabatan berbeda, satu akun berstatus **Nonaktif** | FR-17a, FR-17e |
| 5 | Kelola Pengguna | superadmin | Form Tambah Akun terisi, lalu banner "Akun … berhasil dibuat." | FR-17b, N-03 |
| 6 | Kelola Pengguna | superadmin | Banner "Email ini sudah terdaftar sebagai akun." | FR-17c, N-06 |
| 7 | Kelola Pengguna | superadmin, pada kartu akun sendiri | Banner "Anda tidak bisa menurunkan jabatan akun Anda sendiri." | FR-17g, N-09 |
| 8 | Kelola Pengguna | superadmin, pada kartu akun sendiri | Banner "Anda tidak bisa menonaktifkan akun Anda sendiri." | FR-17g, N-10 |
| 9 | Kelola Pengguna | superadmin | Form sebaris "Kata Sandi Baru" terbuka pada salah satu akun | FR-17f |
| 10 | Sidebar + Overview | superadmin | Menu **Kelola Pengguna** ada; lencana "Superadmin" di bar atas | E.3 |
| 11 | Sidebar + Overview | Didin (atau jabatan lain non-SA) | Menu Kelola Pengguna **tidak** ada; lencana "Wakil Ketua" | E.3 |
| 12 | Address bar + Overview | ketua | Setelah mengetik `/admin/pengguna`, halaman berakhir di `/admin/overview` (potret address bar) | N-02 |
| 13 | Detail Anggota | Didin atau sekretaris | Form Input Simpanan Bulanan, Investasi (jika aktif), Partisipasi Jasa, dan kartu Nonaktifkan **tampil** untuk jabatan non-Bendahara | FR-18b, N-17, N-19 |
| 14 | Input Data → Tambah Anggota | Didin | Bagian Bukti Simpanan Pokok tampil dan bisa diunggah | FR-18b, N-24 |
| 15 | SHU Cepat (panel Transparansi dibuka) | Didin | Input SHU Bersih + tombol **Simpan SHU** tampil | FR-18b, N-18 |
| 16 | Pengaturan | superadmin | Isian dapat diedit, tombol Reset & Simpan ada, kartu **Pemulihan Data (Restore dari Backup)** tampil | FR-18c, FR-18d, N-21 |
| 17 | Pengaturan | ketua (atau jabatan lain non-SA) | Teks "Mode lihat saja. Hanya Superadmin yang dapat mengubah Pengaturan."; isian tidak bisa diedit; tanpa tombol Simpan/Reset; tanpa kartu Restore | FR-18c, FR-18e, N-20, N-23 |
| 18 | Log Aktivitas | jabatan apa saja | Entri `USER_CREATE`, `USER_ROLE_UPDATE`, `USER_DEACTIVATE` dengan jabatan pelaku di bawah nama | FR-17i, FR-18g, N-25 |
| 19 | Log Aktivitas | jabatan apa saja | Entri `SAVING_INPUT` oleh Wakil Ketua dan Sekretaris (jabatan pelaku terlihat) | FR-18g, N-17 |
| 20 | DevTools (tab Network) | ketua | PATCH langsung ke `cooperative_settings`: respons tanpa baris berubah; nilai Pengaturan tetap | FR-18f, N-22 |
| 21 | Supabase SQL Editor | - | Hasil query daftar policy setelah 0003 versi sederhana dijalankan; `pengaturan update` berisi `has_app_role('superadmin')` | Bagian A, C |
| 22 | Supabase Table Editor `user_roles` | - | Isi tabel: 6 akun seed + akun lama, kolom role dan is_active | Bagian A.2 |

**Tidak bisa dipotret karena tidak ada di aplikasi:**
- Pesan penolakan saat membuka Restore: kartu Restore tidak ditampilkan bagi selain Superadmin, jadi tidak ada pesan penolakan.
- Entri log untuk akses yang ditolak: `TIDAK DIIMPLEMENTASIKAN`.
