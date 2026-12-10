-- 0003: Role-Based Access Control (RBAC) pengurus.
-- Jalankan setelah 0002_security.sql. Aman dijalankan ulang.
--
-- Role yang dikenal:
--   superadmin   Kelola akun & role, restore backup, semua akses.
--   ketua        Semua akses lihat, input transaksi (cadangan Bendahara),
--                nonaktifkan anggota, ubah Pengaturan.
--   wakil_ketua  Semua akses lihat, kelola data anggota.
--   sekretaris   Semua akses lihat, kelola data anggota, ubah Pengaturan.
--   bendahara    Semua akses lihat, kelola data anggota, input transaksi,
--                isi SHU Bersih, nonaktifkan anggota.
--
-- Matriks yang ditegakkan di database (semua role: SELECT semua tabel,
-- INSERT/UPDATE members, INSERT audit_logs):
--   member_monthly_savings, member_investments,
--   member_service_contributions  INSERT/UPDATE  superadmin, ketua, bendahara
--   fiscal_year_shu               INSERT/UPDATE  superadmin, bendahara
--   cooperative_settings          UPDATE         superadmin, ketua, sekretaris
--   members.status (kolom)        UPDATE         superadmin, ketua, bendahara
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
    role text NOT NULL CHECK (role IN ('superadmin', 'ketua', 'wakil_ketua', 'sekretaris', 'bendahara')),
    full_name text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz DEFAULT now() NOT NULL,
    updated_at timestamptz DEFAULT now() NOT NULL
);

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
-- Semua role pengurus: baca semua tabel aplikasi.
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
CREATE POLICY "pengurus select" ON public.audit_logs
FOR SELECT TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);

-- Data anggota: semua role pengurus (status dijaga trigger di langkah 5).
CREATE POLICY "pengurus insert" ON public.members
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);
CREATE POLICY "pengurus update" ON public.members
FOR UPDATE TO authenticated USING ((SELECT public.current_app_role()) IS NOT NULL);

-- Transaksi uang: Bendahara, Ketua (cadangan), Superadmin.
CREATE POLICY "transaksi insert" ON public.member_monthly_savings
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_role('superadmin', 'ketua', 'bendahara')));
CREATE POLICY "transaksi update" ON public.member_monthly_savings
FOR UPDATE TO authenticated USING ((SELECT public.has_app_role('superadmin', 'ketua', 'bendahara')));
CREATE POLICY "transaksi insert" ON public.member_investments
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_role('superadmin', 'ketua', 'bendahara')));
CREATE POLICY "transaksi update" ON public.member_investments
FOR UPDATE TO authenticated USING ((SELECT public.has_app_role('superadmin', 'ketua', 'bendahara')));
CREATE POLICY "transaksi insert" ON public.member_service_contributions
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_role('superadmin', 'ketua', 'bendahara')));
CREATE POLICY "transaksi update" ON public.member_service_contributions
FOR UPDATE TO authenticated USING ((SELECT public.has_app_role('superadmin', 'ketua', 'bendahara')));

-- SHU Bersih: Bendahara, Superadmin.
CREATE POLICY "shu insert" ON public.fiscal_year_shu
FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_app_role('superadmin', 'bendahara')));
CREATE POLICY "shu update" ON public.fiscal_year_shu
FOR UPDATE TO authenticated USING ((SELECT public.has_app_role('superadmin', 'bendahara')));

-- Pengaturan: Ketua, Sekretaris, Superadmin.
CREATE POLICY "pengaturan update" ON public.cooperative_settings
FOR UPDATE TO authenticated USING ((SELECT public.has_app_role('superadmin', 'ketua', 'sekretaris')));

-- Log aktivitas: semua role pengurus boleh menulis (append-only dari 0002).
CREATE POLICY "pengurus insert" ON public.audit_logs
FOR INSERT TO authenticated WITH CHECK ((SELECT public.current_app_role()) IS NOT NULL);

-- 5. Status keanggotaan (nonaktifkan / aktifkan kembali) hanya boleh diubah
--    Ketua, Bendahara, atau Superadmin. RLS bekerja per baris, jadi
--    pembatasan per kolom ini memakai trigger. Service role dan SQL Editor
--    (bukan role authenticated) tidak dibatasi.
CREATE OR REPLACE FUNCTION public.guard_member_status_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NEW.status IS DISTINCT FROM OLD.status
     AND NOT public.has_app_role('superadmin', 'ketua', 'bendahara') THEN
    RAISE EXCEPTION 'Hanya Ketua, Bendahara, atau Superadmin yang boleh mengubah status keanggotaan.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_member_status_change ON public.members;
CREATE TRIGGER guard_member_status_change
BEFORE UPDATE ON public.members
FOR EACH ROW EXECUTE FUNCTION public.guard_member_status_change();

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
