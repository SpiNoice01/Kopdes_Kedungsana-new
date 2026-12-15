-- 0003: Role-Based Access Control (RBAC) pengurus.
-- Jalankan setelah 0002_security.sql. Aman dijalankan ulang.
--
-- Jabatan yang dikenal: superadmin, ketua, wakil_ketua, sekretaris, bendahara.
--
-- Superadmin boleh melakukan apa pun dan tidak ada di matriks. Hak akses
-- keempat jabatan pengurus disimpan di tabel role_permissions dan bisa
-- dinyalakan/dimatikan Superadmin di halaman Kelola Pengguna. Nilai awalnya:
--
--   izin                   yang dijaga di database               awal
--   lihat_overview         halaman Overview (aplikasi)            semua jabatan
--   lihat_input_data       halaman Input Data & detail anggota    semua jabatan
--   lihat_shu              halaman SHU Cepat                      semua jabatan
--   lihat_laporan          halaman Laporan Tahunan                semua jabatan
--   lihat_spreadsheet      tombol Spreadsheet View                semua jabatan
--     Kelima izin lihat di atas membaca tabel yang sama, jadi di database
--     SELECT tabel data anggota, transaksi, dan SHU diizinkan bila jabatan
--     punya minimal satu izin lihat (atau unduh_backup, yang memang
--     mengunduh seluruh data). Pemisahan per halaman dijaga middleware dan
--     tampilan.
--   lihat_log_aktivitas    SELECT audit_logs                      ketua, wakil_ketua
--   kelola_anggota         INSERT members, UPDATE kolom selain    sekretaris
--                          status (trigger)
--   cetak_kartu            (hanya di aplikasi)                    sekretaris
--   cetak_kwitansi_mutasi  (hanya di aplikasi)                    bendahara
--   cetak_laporan_ekspor   (hanya di aplikasi)                    ketua, bendahara
--   unduh_backup           (hanya di aplikasi)                    (tidak ada)
--   transaksi_simpanan     INSERT/UPDATE member_monthly_savings,  bendahara
--                          member_investments,
--                          member_service_contributions
--   isi_shu_bersih         INSERT/UPDATE fiscal_year_shu          bendahara
--   ubah_status_anggota    UPDATE members.status (trigger)        sekretaris
--   lihat_pengaturan       menu & halaman Pengaturan (aplikasi)    ketua
--   ubah_pengaturan        UPDATE cooperative_settings            ketua
--
-- Khusus Superadmin, tidak ada di role_permissions: kelola akun & jabatan &
-- hak akses, dan restore backup. Keduanya lewat service role (server),
-- setelah server memastikan pemanggilnya Superadmin.
--
-- Akun login yang TIDAK punya baris aktif di user_roles tidak bisa membaca
-- maupun menulis data apa pun. Role dan hak akses hanya bisa diubah lewat
-- service role (halaman Kelola Pengguna / SQL Editor), tidak dari browser.
--
-- PERTAMA KALI dijalankan: semua akun yang sudah ada dijadikan superadmin,
-- supaya tidak ada yang terkunci. Setelah itu Superadmin mengatur jabatan
-- masing-masing pengurus di halaman Kelola Pengguna.
--
-- Satu transaksi: kalau ada langkah gagal, tidak ada yang berubah.

BEGIN;

-- 1. Tabel role per akun.
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('superadmin', 'ketua', 'wakil_ketua', 'sekretaris', 'bendahara')),
    full_name text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL
);

-- Bila tabel sudah dibuat oleh versi dua peran (superadmin/admin), CHECK-nya
-- dikembalikan ke lima jabatan. Baris berperan 'admin' dihapus karena
-- jabatannya tidak diketahui: akunnya tampil "Belum ada jabatan" di halaman
-- Kelola Pengguna sampai Superadmin memilihkan jabatannya.
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
DELETE FROM public.user_roles
WHERE role NOT IN ('superadmin', 'ketua', 'wakil_ketua', 'sekretaris', 'bendahara');
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('superadmin', 'ketua', 'wakil_ketua', 'sekretaris', 'bendahara'));

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Pengguna hanya bisa membaca baris role miliknya sendiri. Tidak ada policy
-- INSERT/UPDATE/DELETE: perubahan role hanya lewat service role.
DROP POLICY IF EXISTS "own role select" ON public.user_roles;
CREATE POLICY "own role select" ON public.user_roles
FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.user_roles FROM anon, authenticated;

-- 2. Fungsi bantu untuk policy. SECURITY DEFINER supaya bisa membaca
--    user_roles tanpa bergantung pada policy tabel itu sendiri.
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles
  WHERE user_id = auth.uid() AND is_active
$$;

CREATE OR REPLACE FUNCTION public.has_app_role(VARIADIC allowed text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = ANY (allowed), false)
$$;

REVOKE ALL ON FUNCTION public.current_app_role() FROM public, anon;
REVOKE ALL ON FUNCTION public.has_app_role(text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.current_app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_app_role(text[]) TO authenticated;

-- 3. Hak akses per jabatan yang diatur Superadmin. Superadmin tidak punya
--    baris di sini: ia selalu punya semua izin.
CREATE TABLE IF NOT EXISTS public.role_permissions (
    role text NOT NULL,
    permission text NOT NULL,
    allowed boolean NOT NULL DEFAULT false,
    updated_at timestamptz DEFAULT now() NOT NULL,
    PRIMARY KEY (role, permission)
);

-- Versi awal tabel ini hanya punya empat izin (tanpa izin lihat apa pun).
-- Bila masih versi itu, isinya dikosongkan supaya diisi ulang dengan nilai
-- awal di bawah. Baris superadmin (dari versi yang sempat memasukkan
-- Superadmin ke matriks) dihapus.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.role_permissions WHERE permission IN ('lihat_data', 'lihat_overview')
  ) THEN
    DELETE FROM public.role_permissions;
  END IF;
END $$;
DELETE FROM public.role_permissions WHERE role = 'superadmin';

ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_role_check;
ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_permission_check;
ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS superadmin_bukan_pengurus;

-- Versi sebelumnya punya satu izin lihat_data untuk semua halaman data.
-- Izin itu dipecah per halaman: tiap jabatan mendapat kelima izin lihat
-- dengan nilai yang sama seperti lihat_data-nya, lalu lihat_data dihapus.
INSERT INTO public.role_permissions (role, permission, allowed)
SELECT rp.role, v.permission, rp.allowed
FROM public.role_permissions rp
CROSS JOIN (VALUES ('lihat_overview'), ('lihat_input_data'), ('lihat_shu'),
                   ('lihat_laporan'), ('lihat_spreadsheet')) AS v(permission)
WHERE rp.permission = 'lihat_data'
ON CONFLICT (role, permission) DO NOTHING;
DELETE FROM public.role_permissions WHERE permission = 'lihat_data';
ALTER TABLE public.role_permissions
  ADD CONSTRAINT role_permissions_role_check
  CHECK (role IN ('ketua', 'wakil_ketua', 'sekretaris', 'bendahara'));
ALTER TABLE public.role_permissions
  ADD CONSTRAINT role_permissions_permission_check
  CHECK (permission IN ('lihat_overview', 'lihat_input_data', 'lihat_shu', 'lihat_laporan',
                        'lihat_spreadsheet', 'lihat_log_aktivitas', 'kelola_anggota',
                        'cetak_kartu', 'cetak_kwitansi_mutasi', 'cetak_laporan_ekspor',
                        'unduh_backup', 'transaksi_simpanan', 'isi_shu_bersih',
                        'ubah_status_anggota', 'lihat_pengaturan', 'ubah_pengaturan'));

-- Nilai awal. DO NOTHING: pengaturan yang sudah diubah Superadmin tidak
-- ditimpa saat file ini dijalankan ulang.
INSERT INTO public.role_permissions (role, permission, allowed)
SELECT r.role, p.permission, (r.role, p.permission) IN (
    ('ketua', 'lihat_overview'), ('wakil_ketua', 'lihat_overview'),
    ('sekretaris', 'lihat_overview'), ('bendahara', 'lihat_overview'),
    ('ketua', 'lihat_input_data'), ('wakil_ketua', 'lihat_input_data'),
    ('sekretaris', 'lihat_input_data'), ('bendahara', 'lihat_input_data'),
    ('ketua', 'lihat_shu'), ('wakil_ketua', 'lihat_shu'),
    ('sekretaris', 'lihat_shu'), ('bendahara', 'lihat_shu'),
    ('ketua', 'lihat_laporan'), ('wakil_ketua', 'lihat_laporan'),
    ('sekretaris', 'lihat_laporan'), ('bendahara', 'lihat_laporan'),
    ('ketua', 'lihat_spreadsheet'), ('wakil_ketua', 'lihat_spreadsheet'),
    ('sekretaris', 'lihat_spreadsheet'), ('bendahara', 'lihat_spreadsheet'),
    ('ketua', 'lihat_log_aktivitas'), ('wakil_ketua', 'lihat_log_aktivitas'),
    ('sekretaris', 'kelola_anggota'),
    ('sekretaris', 'cetak_kartu'),
    ('bendahara', 'cetak_kwitansi_mutasi'),
    ('ketua', 'cetak_laporan_ekspor'), ('bendahara', 'cetak_laporan_ekspor'),
    ('bendahara', 'transaksi_simpanan'),
    ('bendahara', 'isi_shu_bersih'),
    ('sekretaris', 'ubah_status_anggota'),
    ('ketua', 'lihat_pengaturan'),
    ('ketua', 'ubah_pengaturan')
  )
FROM (VALUES ('ketua'), ('wakil_ketua'), ('sekretaris'), ('bendahara')) AS r(role)
CROSS JOIN (VALUES ('lihat_overview'), ('lihat_input_data'), ('lihat_shu'), ('lihat_laporan'),
                   ('lihat_spreadsheet'), ('lihat_log_aktivitas'), ('kelola_anggota'),
                   ('cetak_kartu'), ('cetak_kwitansi_mutasi'), ('cetak_laporan_ekspor'),
                   ('unduh_backup'), ('transaksi_simpanan'), ('isi_shu_bersih'),
                   ('ubah_status_anggota'), ('lihat_pengaturan'), ('ubah_pengaturan')) AS p(permission)
ON CONFLICT (role, permission) DO NOTHING;

ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- Semua pengurus boleh membaca matriks (dipakai tampilan). Perubahan hanya
-- lewat service role (halaman Kelola Pengguna), sama seperti user_roles.
DROP POLICY IF EXISTS "pengurus select" ON public.role_permissions;
CREATE POLICY "pengurus select" ON public.role_permissions
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.role_permissions FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_app_permission(permission_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_app_role() = 'superadmin'
    OR EXISTS (
      SELECT 1 FROM public.role_permissions rp
      WHERE rp.role = public.current_app_role()
        AND rp.permission = permission_name
        AND rp.allowed
    ),
    false
  )
$$;

REVOKE ALL ON FUNCTION public.has_app_permission(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_app_permission(text) TO authenticated;

-- Boleh membaca tabel data (anggota, transaksi, SHU): minimal satu izin
-- lihat halaman data, atau unduh_backup (backup berisi seluruh data).
CREATE OR REPLACE FUNCTION public.has_data_read_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_app_role() = 'superadmin'
    OR EXISTS (
      SELECT 1 FROM public.role_permissions rp
      WHERE rp.role = public.current_app_role()
        AND rp.permission IN ('lihat_overview', 'lihat_input_data', 'lihat_shu',
                              'lihat_laporan', 'lihat_spreadsheet', 'unduh_backup')
        AND rp.allowed
    ),
    false
  )
$$;

REVOKE ALL ON FUNCTION public.has_data_read_access() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_data_read_access() TO authenticated;

-- 4. Akun lama dijadikan superadmin (hanya yang belum punya role).
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'superadmin' FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- 5. Ganti semua policy "authenticated" di tabel aplikasi dengan policy
--    berbasis izin. Policy lama (dari 0002, versi file ini sebelumnya, atau
--    dibuat lewat dashboard) dihapus berdasarkan role, sama seperti 0002
--    menghapus policy anon.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('members', 'member_monthly_savings', 'member_investments',
                        'member_service_contributions', 'cooperative_settings',
                        'audit_logs', 'fiscal_year_shu')
      AND 'authenticated' = ANY (roles)
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

-- (SELECT fungsi()) dievaluasi sekali per query, bukan per baris.

-- Lihat data: minimal satu izin lihat halaman data (has_data_read_access).
CREATE POLICY "lihat data" ON public.members
FOR SELECT TO authenticated USING ((SELECT public.has_data_read_access()));
CREATE POLICY "lihat data" ON public.member_monthly_savings
FOR SELECT TO authenticated USING ((SELECT public.has_data_read_access()));
CREATE POLICY "lihat data" ON public.member_investments
FOR SELECT TO authenticated USING ((SELECT public.has_data_read_access()));
CREATE POLICY "lihat data" ON public.member_service_contributions
FOR SELECT TO authenticated USING ((SELECT public.has_data_read_access()));
CREATE POLICY "lihat data" ON public.fiscal_year_shu
FOR SELECT TO authenticated USING ((SELECT public.has_data_read_access()));

-- Pengaturan koperasi (nama, logo, nominal simpanan) dibaca seluruh
-- aplikasi, jadi tetap terbaca semua pengurus.
CREATE POLICY "pengurus select" ON public.cooperative_settings
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);

-- Log aktivitas: izin lihat_log_aktivitas. Pemegang izin unduh_backup juga
-- boleh membaca catatan BACKUP_DOWNLOAD miliknya sendiri, dipakai popup
-- backup harian untuk tahu apakah hari ini sudah backup.
CREATE POLICY "lihat log" ON public.audit_logs
FOR SELECT TO authenticated USING ((SELECT public.has_app_permission('lihat_log_aktivitas')));
CREATE POLICY "own backup select" ON public.audit_logs
FOR SELECT TO authenticated USING (
  (SELECT public.has_app_permission('unduh_backup'))
  AND action = 'BACKUP_DOWNLOAD'
  AND username = (SELECT auth.jwt() ->> 'email')
);

-- Semua pengurus menulis log (append-only dari 0002).
CREATE POLICY "pengurus insert" ON public.audit_logs
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);

-- Data anggota: tambah = kelola_anggota. Ubah = kelola_anggota atau
-- ubah_status_anggota; kolom mana yang boleh diubah dijaga trigger di
-- langkah 6.
CREATE POLICY "kelola anggota insert" ON public.members
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_permission('kelola_anggota')));
CREATE POLICY "kelola anggota update" ON public.members
FOR UPDATE TO authenticated USING (
  (SELECT public.has_app_permission('kelola_anggota'))
  OR (SELECT public.has_app_permission('ubah_status_anggota'))
);

-- Transaksi uang: izin transaksi_simpanan.
CREATE POLICY "transaksi insert" ON public.member_monthly_savings
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_permission('transaksi_simpanan')));
CREATE POLICY "transaksi update" ON public.member_monthly_savings
FOR UPDATE TO authenticated USING ((SELECT public.has_app_permission('transaksi_simpanan')));
CREATE POLICY "transaksi insert" ON public.member_investments
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_permission('transaksi_simpanan')));
CREATE POLICY "transaksi update" ON public.member_investments
FOR UPDATE TO authenticated USING ((SELECT public.has_app_permission('transaksi_simpanan')));
CREATE POLICY "transaksi insert" ON public.member_service_contributions
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_permission('transaksi_simpanan')));
CREATE POLICY "transaksi update" ON public.member_service_contributions
FOR UPDATE TO authenticated USING ((SELECT public.has_app_permission('transaksi_simpanan')));

-- SHU Bersih: izin isi_shu_bersih.
CREATE POLICY "shu insert" ON public.fiscal_year_shu
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_permission('isi_shu_bersih')));
CREATE POLICY "shu update" ON public.fiscal_year_shu
FOR UPDATE TO authenticated USING ((SELECT public.has_app_permission('isi_shu_bersih')));

-- Pengaturan: izin ubah_pengaturan.
CREATE POLICY "pengaturan update" ON public.cooperative_settings
FOR UPDATE TO authenticated USING ((SELECT public.has_app_permission('ubah_pengaturan')));

-- 6. RLS bekerja per baris, jadi pembatasan per kolom members memakai
--    trigger: kolom status butuh ubah_status_anggota, kolom lain butuh
--    kelola_anggota. Service role dan SQL Editor (bukan role authenticated)
--    tidak dibatasi.
CREATE OR REPLACE FUNCTION public.guard_member_status_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NOT public.has_app_permission('ubah_status_anggota') THEN
      RAISE EXCEPTION 'Jabatan Anda tidak diizinkan mengubah status keanggotaan.'
        USING ERRCODE = '42501';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at')
       AND NOT public.has_app_permission('kelola_anggota') THEN
      RAISE EXCEPTION 'Jabatan Anda tidak diizinkan mengubah data anggota.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_member_status_change ON public.members;
CREATE TRIGGER guard_member_status_change
BEFORE UPDATE ON public.members
FOR EACH ROW EXECUTE FUNCTION public.guard_member_status_change();

-- 7. Log aktivitas mencatat role pelaku. Diisi database dari sesi yang
--    login, bukan dari browser, jadi tidak bisa dipalsukan.
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_role text;

CREATE OR REPLACE FUNCTION public.set_audit_log_role()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    NEW.user_role := public.current_app_role();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_audit_log_role ON public.audit_logs;
CREATE TRIGGER set_audit_log_role
BEFORE INSERT ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION public.set_audit_log_role();

COMMIT;
