-- 0003: Role-Based Access Control (RBAC) pengurus.
-- Jalankan setelah 0002_security.sql. Aman dijalankan ulang.
--
-- Role yang dikenal: superadmin dan admin (semua pengurus).
--
-- Kedua role boleh melakukan semua pekerjaan operasional: membaca
-- semua tabel, menambah/mengubah anggota (termasuk status), mencatat
-- transaksi simpanan/investasi/jasa, mengisi SHU Bersih, dan menulis log.
-- Khusus superadmin:
--   cooperative_settings UPDATE   ubah Pengaturan (ditegakkan di sini)
--   audit_logs SELECT             lihat Log Aktivitas (Admin hanya catatan
--                                 BACKUP_DOWNLOAD miliknya sendiri)
--   kelola akun & role            hanya lewat service role (Kelola Pengguna)
--   restore backup                dibatasi di aplikasi (halaman Pengaturan)
--
-- Akun login yang TIDAK punya baris aktif di user_roles tidak bisa membaca
-- maupun menulis data apa pun. Role hanya bisa diubah lewat service role
-- (halaman Kelola Pengguna / SQL Editor), tidak dari browser.
--
-- PERTAMA KALI dijalankan: semua akun yang sudah ada dijadikan superadmin,
-- supaya tidak ada yang terkunci (sebelum file ini, semua akun memang punya
-- akses penuh). Setelah itu Superadmin mengatur role masing-masing pengurus
-- di halaman Kelola Pengguna.
--
-- Satu transaksi: kalau ada langkah gagal, tidak ada yang berubah.

BEGIN;

-- 1. Tabel role per akun.
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('superadmin', 'admin')),
    full_name text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL
);

-- Versi awal file ini memakai lima jabatan (superadmin, ketua, wakil_ketua,
-- sekretaris, bendahara). Bila tabel sudah dibuat dengan versi itu, semua
-- jabatan selain superadmin dijadikan admin dan CHECK-nya diganti.
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
UPDATE public.user_roles SET role = 'admin', updated_at = now()
WHERE role NOT IN ('superadmin', 'admin');
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_role_check CHECK (role IN ('superadmin', 'admin'));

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

-- 3. Akun lama dijadikan superadmin (hanya yang belum punya role).
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'superadmin' FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- 4. Ganti semua policy "authenticated" di tabel aplikasi dengan policy
--    berbasis role. Policy lama (dari 0002 atau dibuat lewat dashboard)
--    dihapus berdasarkan role, sama seperti 0002 menghapus policy anon.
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
-- Semua role pengurus: baca semua tabel aplikasi (audit_logs diatur terpisah di bawah).
CREATE POLICY "pengurus select" ON public.members
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus select" ON public.member_monthly_savings
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus select" ON public.member_investments
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus select" ON public.member_service_contributions
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus select" ON public.fiscal_year_shu
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus select" ON public.cooperative_settings
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);

-- Data anggota, transaksi, dan SHU Bersih: semua role pengurus.
CREATE POLICY "pengurus insert" ON public.members
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus update" ON public.members
FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus insert" ON public.member_monthly_savings
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus update" ON public.member_monthly_savings
FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus insert" ON public.member_investments
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus update" ON public.member_investments
FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus insert" ON public.member_service_contributions
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus update" ON public.member_service_contributions
FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus insert" ON public.fiscal_year_shu
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus update" ON public.fiscal_year_shu
FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);

-- Pengaturan: hanya Superadmin.
CREATE POLICY "pengaturan update" ON public.cooperative_settings
FOR UPDATE TO authenticated USING ((SELECT public.has_app_role('superadmin')));

-- Log aktivitas: semua role pengurus boleh menulis (append-only dari 0002),
-- tetapi hanya Superadmin yang boleh membaca semuanya. Admin hanya bisa
-- membaca catatan BACKUP_DOWNLOAD miliknya sendiri, yang dipakai popup
-- backup harian untuk tahu apakah backup hari ini sudah dilakukan.
CREATE POLICY "pengurus insert" ON public.audit_logs
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "superadmin select" ON public.audit_logs
FOR SELECT TO authenticated USING ((SELECT public.has_app_role('superadmin')));
CREATE POLICY "own backup select" ON public.audit_logs
FOR SELECT TO authenticated USING (
  (SELECT public.current_app_role()) IS NOT NULL
  AND action = 'BACKUP_DOWNLOAD'
  AND username = (SELECT auth.jwt() ->> 'email')
);

-- 5. Versi awal file ini membatasi perubahan status anggota lewat trigger.
--    Sekarang semua role boleh, jadi trigger itu dihapus bila masih ada.
DROP TRIGGER IF EXISTS guard_member_status_change ON public.members;
DROP FUNCTION IF EXISTS public.guard_member_status_change();

-- 6. Log aktivitas mencatat role pelaku. Diisi database dari sesi yang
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
