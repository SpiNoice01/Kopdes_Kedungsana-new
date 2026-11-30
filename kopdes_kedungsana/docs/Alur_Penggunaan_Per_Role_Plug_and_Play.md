# Alur Penggunaan Web App per Jabatan Pengurus
## Koperasi Desa Merah Putih Kedungsana

> Dokumen ini menjelaskan alur kerja tiap jabatan pengurus saat memakai sistem informasi Kopdes Kedungsana. Isinya disusun dari kode program (versi `main`, commit `723af76`, 17 November 2026).

---

## 0. Catatan Penting Sebelum Membaca

1. **Sistem hanya mengenal satu peran: Pengurus/Admin.** Tidak ada pembatasan hak akses berdasarkan jabatan. Semua akun yang bisa login ke `/admin` dapat membuka semua menu. Pembagian alur di dokumen ini adalah **pembagian tugas operasional (SOP) yang diusulkan**, bukan aturan yang dipaksakan sistem. Pembagian ini perlu dikonfirmasi ke pengurus koperasi.
2. **Akuntabilitas tetap per orang.** Setiap pengurus sebaiknya punya akun Supabase Auth sendiri (dibuat oleh Administrator Utama, karena form login tidak menyediakan pendaftaran). Setiap aksi tercatat di **Log Aktivitas** dengan email akun yang login, jadi tetap bisa dilacak siapa melakukan apa.
3. **Nama yang dicetak di dokumen resmi** hanya tiga, yaitu Ketua, Sekretaris, dan Bendahara (diatur di menu Pengaturan). Jika ada nama yang kosong, yang tercetak "(belum diisi)". Wakil Ketua 1 dan 2 tidak tercetak di laporan mana pun.

| Jabatan | Nama | Tercetak di dokumen sebagai |
|---|---|---|
| Ketua Pengurus | ASEP SARIFUDIN | "Menyetujui" (Laporan Tahunan & Excel RAT), Ketua Koperasi (Berita Acara Pengunduran Diri) |
| Wakil Ketua 1 | DIDIN NAHDDUDIN | Tidak tercetak |
| Wakil Ketua 2 | MOH.ALI | Tidak tercetak |
| Sekretaris | ARYANTO | "Dibuat oleh" (Laporan Tahunan & Excel RAT) |
| Bendahara | MINTI SARI | "Mengetahui" (Laporan Tahunan & Excel RAT), Penerima di Kwitansi Setoran & Buku Mutasi, Bendahara Koperasi (Berita Acara Pengunduran Diri) |

---

## 1. Peta Menu Sistem

| Menu | Alamat | Fungsi utama |
|---|---|---|
| Halaman Publik | `/` | Profil koperasi, statistik umum, FAQ |
| Cek Simpanan (publik) | `/cek-simpanan` | Anggota mengecek saldo simpanan dengan NIK, tanpa login |
| Login | `/login` | Masuk panel pengurus (email + kata sandi) |
| Overview | `/admin/overview` | Dasbor: total anggota, kas, tunggakan, tren simpanan, indeks kesehatan |
| Input Data | `/admin/input-data` | Daftar anggota, tambah anggota (scan KTP/OCR), filter tunggakan |
| Detail Anggota | `/admin/input-data/[id]` | Edit profil, cetak Kartu Anggota, validasi Simpanan Pokok, input Wajib/Sukarela, Investasi, Partisipasi Jasa, cetak kwitansi/buku mutasi, nonaktifkan anggota |
| SHU Cepat | `/admin/quick-shu` | Isi SHU Bersih tahun buku, lihat alokasi 7 pos dan SHU per anggota, ekspor Excel |
| Laporan Tahunan | `/admin/laporan` | Rekap simpanan per tahun buku, cetak/PDF, ekspor Excel |
| Pengaturan | `/admin/pengaturan` | Identitas koperasi & pengurus, tahun buku, nominal simpanan, persentase SHU, toggle Investasi, restore backup, logout |
| Log Aktivitas | `/admin/activity-logs` | Audit trail seluruh aksi pengurus (hanya baca) |
| Tombol bar atas | semua halaman admin | Rumus SHU, **Spreadsheet View** (read-only); tombol **Backup Data** hanya muncul di halaman Pengaturan |

---

## 2. Alur Umum (Berlaku untuk Semua Pengurus)

### 2.1 Login dan backup harian

1. Buka `/login`, masukkan email dan kata sandi akun masing-masing.
   - Setelah **5 kali gagal dalam 5 menit** dari alamat IP yang sama, login diblokir sementara.
   - Jika sudah login lalu membuka `/login`, sistem langsung mengarahkan ke `/admin/overview`.
2. Pada login pertama setiap hari, muncul jendela **Backup wajib**. Pengurus mengunduh dua berkas:
   - **Backup Database** (`backup_database_*.xlsx`): data mentah untuk pemulihan.
   - **Laporan RAT**: laporan simpanan & SHU yang siap dibaca.
   Setelah kedua berkas terunduh, backup hari itu tercatat di Log Aktivitas dan panel bisa dipakai.
3. Simpan kedua berkas di tempat yang aman (misalnya flashdisk koperasi atau Google Drive koperasi).

### 2.2 Selama bekerja

- Setiap pindah halaman, sistem mencatat aksi `NAVIGATE` di Log Aktivitas.
- Jika sesi habis, muncul jendela **Sesi berakhir**. Pengurus perlu login ulang.
- Backup juga bisa diunduh kapan saja lewat tombol **Backup Data** di bar atas halaman **Pengaturan**.

### 2.3 Keluar

- Buka **Pengaturan → Sesi Administrator → Keluar**.

---

## 3. Alur per Jabatan

### 3.1 Ketua Pengurus (ASEP SARIFUDIN)

**Peran di sistem:** pengawas dan pengambil keputusan. Menyetujui laporan dan memantau kesehatan koperasi. Tidak perlu menginput transaksi harian.

| No | Kegiatan | Langkah di sistem |
|---|---|---|
| 1 | Memantau kondisi koperasi | Login → **Overview**. Perhatikan Total Anggota, Kas Total, Anggota Menunggak, Rasio Anggota Lunas Wajib (Indeks Kesehatan Koperasi), dan grafik Tren Simpanan 6 bulan. |
| 2 | Memeriksa kinerja pencatatan | **Log Aktivitas** → filter berdasarkan Jenis Aksi / Kategori (Info, Success, Warning, Danger). Periksa siapa yang menambah anggota, mencatat setoran, mengubah pengaturan, atau melakukan restore. |
| 3 | Menyetujui Laporan Tahunan | **Laporan Tahunan** → pilih Tahun Buku → periksa rekap → **Cetak Laporan Tahunan** → **Cetak / Simpan PDF**. Tanda tangan di kolom **"Menyetujui"**. |
| 4 | Menyetujui pembagian SHU (bahan RAT) | **SHU Cepat** → buka panel **Transparansi Alokasi SHU AD/ART** → periksa SHU Bersih yang diisi Bendahara, alokasi 7 pos, dan daftar SHU per anggota. Persentase pos mengikuti AD/ART (diatur di Pengaturan). |
| 5 | Menandatangani pengunduran diri anggota | Setelah Bendahara mencetak **Berita Acara Pengunduran Diri & Likuidasi Dana Anggota** dari Detail Anggota, Ketua menandatangani kolom **Ketua Koperasi**. |
| 6 | Menyetujui perubahan kebijakan | Perubahan persentase SHU, nominal Simpanan Pokok/Wajib, tahun buku, atau toggle Investasi diputuskan Ketua (atau melalui rapat). Teknisnya dieksekusi lewat **Pengaturan** (lihat 3.3/3.4). |

**Alur ringkas:** Login → Backup harian → Overview → Log Aktivitas → (berkala) SHU Cepat & Laporan Tahunan → tanda tangan → Keluar.

---

### 3.2 Wakil Ketua 1 (DIDIN NAHDDUDIN) & Wakil Ketua 2 (MOH.ALI)

**Peran di sistem:** kedua Wakil Ketua menjalankan alur yang **sama**. Mereka mewakili Ketua bila berhalangan, membantu pelayanan keanggotaan, dan ikut mengawasi data.

| No | Kegiatan | Langkah di sistem |
|---|---|---|
| 1 | Menerima pendaftaran anggota baru | **Input Data → Tambah Anggota (Data KTP)** → **Pindai Gambar KTP** (OCR mengisi NIK, nama, tempat/tanggal lahir, jenis kelamin, alamat, agama, status perkawinan, pekerjaan) → periksa dan koreksi hasil OCR → isi No. HP dan unggah Foto Anggota → simpan. |
| 2 | Mencari dan memperbarui data anggota | **Input Data** → cari nama/NIK, filter Status Tunggakan dan Jenis Kelamin → buka anggota → **Edit Profil** → **Simpan**. Kartu anggota bisa dicetak dengan **Cetak Kartu Anggota**. |
| 3 | Melayani anggota yang menanyakan saldo | Arahkan anggota ke `/cek-simpanan` (cukup masukkan NIK). Jika NIK tidak ditemukan, cek apakah anggota sudah diinput di **Input Data**. |
| 4 | Menindaklanjuti anggota menunggak | **Input Data** → filter **Status Tunggakan** → hubungi anggota yang menunggak. Detail bulan tunggakan terlihat di Detail Anggota ("Menunggak sejak …"). |
| 5 | Memeriksa konsistensi data | Tombol **Spreadsheet View** di bar atas → periksa seluruh anggota sekaligus (Pokok, Wajib, Sukarela, Total Simpanan, Setoran Jasa, SHU Simpanan, SHU Jasa, Total SHU) dalam mode **Lihat Saja**. |
| 6 | Audit aktivitas & backup | **Log Aktivitas** → filter kategori **Warning** dan **Danger** (perubahan pengaturan, restore, penonaktifan anggota), dan pastikan ada catatan backup setiap hari kerja. |
| 7 | Mewakili Ketua | Jika Ketua berhalangan, jalankan alur Ketua (3.1). Catatan: nama yang tercetak di laporan tetap nama Ketua dari Pengaturan. |

**Alur ringkas:** Login → Backup harian → Input Data (tambah/cari/edit anggota) → pantau tunggakan → Spreadsheet View / Log Aktivitas → Keluar.

---

### 3.3 Sekretaris (ARYANTO)

**Peran di sistem:** administrasi, penyusun laporan, dan **pemegang pengaturan identitas koperasi**. Namanya tercetak di kolom **"Dibuat oleh"**.

| No | Kegiatan | Langkah di sistem |
|---|---|---|
| 1 | Menjaga identitas koperasi | **Pengaturan → Identitas Koperasi** (nama, alamat, nomor badan hukum AHU, kabupaten, lokasi cetak) dan **Identitas Pelaporan & Pengurus** (nama Ketua, Sekretaris, Bendahara). Jika ada nama yang kosong, halaman Laporan menampilkan peringatan. |
| 2 | Membuka tahun buku baru | Setelah RAT, **Pengaturan → Tahun Buku Aktif** → ubah ke tahun berikutnya → **Konfirmasi Perubahan** (dua langkah: sistem menampilkan daftar perubahan sebelum disimpan). |
| 3 | Menyusun Laporan Tahunan | **Laporan Tahunan** → pilih Tahun Buku → periksa rekap per anggota (Pokok, Wajib, Sukarela, Investasi, Total) → **Cetak Laporan Tahunan** → pilih **Cetak / Simpan PDF** atau **Ekspor Excel (.xlsx)** → tanda tangan "Dibuat oleh" → serahkan ke Bendahara lalu Ketua. |
| 4 | Ikut mendaftarkan anggota | Bila diperlukan, sama seperti 3.2 no. 1–2. |
| 5 | Pemulihan data (restore) | Hanya bila diperlukan dan disetujui Ketua: **Pengaturan → Pemulihan Data (Restore dari Backup)** → unggah berkas `backup_database_*.xlsx` → periksa ringkasan baris → centang konfirmasi → jalankan. Data digabung (upsert), bukan dihapus. |
| 6 | Arsip | Simpan PDF/Excel laporan dan berkas backup harian sesuai tahun buku. |

**Alur ringkas:** Login → Backup harian → (awal periode) Pengaturan identitas & tahun buku → (akhir periode) Laporan Tahunan → cetak/ekspor → tanda tangan → Keluar.

---

### 3.4 Bendahara (MINTI SARI)

**Peran di sistem:** **pengguna paling aktif.** Mencatat semua uang masuk, mengisi SHU Bersih, dan memproses pengunduran diri. Namanya tercetak di kolom **"Mengetahui"** dan pada Berita Acara Pengunduran Diri.

#### a. Transaksi harian/bulanan

| No | Kegiatan | Langkah di sistem |
|---|---|---|
| 1 | Menerima Simpanan Pokok anggota baru | **Input Data** → buka anggota → bagian **Simpanan Pokok** (status BELUM LUNAS) → **Bayar & Validasi** (nominal sesuai Pengaturan, saat ini Rp 100.000). Bukti fisik boleh diunggah (opsional, JPG/PNG/WEBP maks. 2 MB). |
| 2 | Menerima Simpanan Wajib & Sukarela | Detail Anggota → **Input Simpanan Bulanan** → pilih **Periode** → isi Simpanan Wajib (default sesuai iuran bulanan) dan Simpanan Sukarela (jika ada) → **Simpan**. Kotak merah/hijau menunjukkan tunggakan atau status lunas. |
| 3 | Memberi bukti setor ke anggota | **Riwayat Simpanan Bulanan** → **Cetak Kwitansi** pada baris setoran → serahkan ke anggota. |
| 4 | Mencetak buku mutasi | **Riwayat Simpanan Bulanan → Cetak Buku Mutasi** (riwayat setoran per anggota + Grand Total). |
| 5 | Mencatat investasi anggota | Hanya jika **Fitur Investasi** aktif di Pengaturan: Detail Anggota → **Investasi Anggota** → Tahun Buku + Nominal → **Simpan Investasi**. Investasi ikut menjadi basis SHU Simpanan. |
| 6 | Mencatat partisipasi jasa usaha (*gold plating*) | **Belum dipakai dalam operasional rutin** karena proses bisnisnya (transaksi jual-beli anggota di unit usaha) belum siap. Form-nya sudah tersedia bila sewaktu-waktu diperlukan: Detail Anggota → **Partisipasi Jasa Usaha Anggota** → Tahun Buku + Nominal → **Simpan Jasa**. Nilainya menjadi basis SHU Jasa. |
| 7 | Memantau kas | **Overview** → Kas Total, Komposisi Kas Simpanan, Tunggakan Iuran Wajib. |

#### b. Akhir tahun buku (persiapan RAT)

| No | Kegiatan | Langkah di sistem |
|---|---|---|
| 1 | Memastikan persentase pos SHU | **Pengaturan → Persentase Pos Pembagian SHU** (Cadangan, Dana Anggota, Pengurus, Karyawan, Pendidikan, PMDK, Sosial). Total harus 100%. Ubah hanya sesuai keputusan rapat/AD-ART, lalu **Konfirmasi Perubahan**. |
| 2 | Mengisi SHU Bersih | **SHU Cepat** → buka panel **Transparansi Alokasi SHU AD/ART** → kolom **SHU Bersih Tahun Buku** → masukkan SHU bersih tahun buku dari laporan laba-rugi → **Simpan SHU**. |
| 3 | Memeriksa pembagian | SHU Cepat menampilkan alokasi 7 pos, **Tarif SHU per Rp 1**, serta SHU Simpanan, SHU Jasa, dan Total SHU per anggota. Kolom bisa diurutkan. |
| 4 | Mengekspor bahan RAT | **SHU Cepat → Ekspor Laporan RAT** → pilih Bundel RAT, Laporan Simpanan saja, atau Laporan SHU saja, atau unduh **Laporan RAT** lewat tombol Backup Data. Tanda tangan kolom "Mengetahui" pada Laporan Tahunan dari Sekretaris. |

#### c. Anggota keluar / mengundurkan diri

| No | Kegiatan | Langkah di sistem |
|---|---|---|
| 1 | Menghitung hak pengembalian | Detail Anggota → **Nonaktifkan Anggota** → muncul **Konfirmasi Penonaktifan Anggota** dengan **Kalkulator Pengembalian Hak Dana**: Pokok + Wajib + Sukarela + Investasi − tunggakan = **Pengembalian Bersih**. |
| 2 | Mencetak berita acara (wajib) | Klik **Cetak Berita Acara Likuidasi** → **Cetak Sekarang**. Tombol konfirmasi baru aktif setelah berita acara dicetak. Berita acara ditandatangani anggota, Bendahara, dan Ketua. |
| 3 | Memproses | Isi **Alasan Penonaktifan** (misalnya pindah domisili) → **Ya, Nonaktifkan**. Status menjadi Nonaktif, tetapi data simpanan tetap tersimpan. Serahkan dana ke anggota. |
| 4 | Membatalkan (jika keliru) | Detail Anggota → **Aktifkan Kembali**. |

**Alur ringkas:** Login → Backup harian → Input Data → Detail Anggota → catat setoran → cetak kwitansi → (akhir tahun) Isi SHU Bersih → cek pembagian → ekspor → Keluar.

---

## 4. Alur Lintas Jabatan

### 4.1 Anggota baru sampai aktif menabung

```
Wakil Ketua 1&2 / Sekretaris      Bendahara                       Anggota
────────────────────────────      ─────────                       ───────
Tambah Anggota (scan KTP)  ──►    Bayar & Validasi Simpanan Pokok
                                  Input Simpanan Wajib/Sukarela
                                  Cetak Kwitansi            ──►   Terima kwitansi
                                                                  Cek saldo di /cek-simpanan (NIK)
```

### 4.2 Siklus tutup buku dan RAT

```
Bendahara                     Sekretaris                     Ketua
─────────                     ──────────                     ─────
Cek persentase pos SHU
Isi SHU Bersih (SHU Cepat)
Ekspor bahan RAT       ──►    Laporan Tahunan (PDF/Excel)
                              TTD "Dibuat oleh"      ──►     Periksa SHU Cepat & Laporan
TTD "Mengetahui"   ◄──                                       TTD "Menyetujui"
                              (setelah RAT) Ganti Tahun Buku Aktif di Pengaturan
```

### 4.3 Anggota keluar

```
Bendahara: Nonaktifkan Anggota → Kalkulator Hak Dana → Cetak Berita Acara → isi alasan → Ya, Nonaktifkan
      ──► Ketua: tanda tangan ──► Bendahara: serahkan dana
Wakil Ketua 1&2: cek di Log Aktivitas
```

---

## 5. Ringkasan Matriks Jabatan × Menu

Keterangan: **U** = pengguna utama, **B** = sesekali/membantu, **L** = hanya melihat/memeriksa, – = tidak perlu. Semua jabatan secara teknis **bisa** membuka semua menu (lihat Catatan 0.1).

| Menu / Fitur | Ketua | Wakil Ketua 1 & 2 | Sekretaris | Bendahara |
|---|:-:|:-:|:-:|:-:|
| Overview | U | L | L | U |
| Input Data (tambah/edit anggota) | – | U | B | B |
| Simpanan Pokok / Wajib / Sukarela | – | – | – | U |
| Cetak Kwitansi / Buku Mutasi | – | – | – | U |
| Investasi | – | – | – | U |
| Partisipasi Jasa (*gold plating*, bila diperlukan) | – | – | – | U |
| Nonaktifkan anggota & Berita Acara | L (TTD) | L | – | U |
| SHU Cepat (isi SHU Bersih) | L | L | – | U |
| Laporan Tahunan | U (TTD) | – | U | B (TTD) |
| Spreadsheet View | L | U | L | L |
| Pengaturan – identitas & tahun buku | – | – | U | – |
| Pengaturan – persentase SHU & iuran | Menyetujui | – | B | U |
| Restore backup | Menyetujui | Saksi | U | B |
| Backup harian | Semua yang login pertama kali hari itu | | | |
| Log Aktivitas | U | U | – | – |

---

## 6. Batasan yang Perlu Disampaikan ke Pengurus

1. Pembagian tugas di atas belum dikunci oleh sistem. Siapa pun yang punya akun bisa mengubah pengaturan atau melakukan restore. Kontrolnya ada pada Log Aktivitas dan konfirmasi dua langkah di Pengaturan.
2. Wakil Ketua 1 dan 2 tidak muncul di dokumen cetak. Jika perlu tampil (misalnya saat mewakili Ketua), nama di Pengaturan harus diubah sementara, dan perubahan itu juga tercatat di Log Aktivitas.
3. Partisipasi Jasa Usaha adalah fitur *gold plating*. Proses bisnisnya (transaksi jual-beli anggota) belum siap, jadi fitur ini belum dipakai rutin. Form input sudah tersedia di Detail Anggota bila sewaktu-waktu diperlukan.
