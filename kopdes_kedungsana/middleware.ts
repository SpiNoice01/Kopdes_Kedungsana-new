import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { hasPermission, type AppRole, type Permission } from "@/src/features/auth/domain/roles";
import { fetchActiveRole, fetchPermissionMatrix } from "@/src/features/auth/infrastructure/role-query";

// Halaman yang mengikuti matriks hak akses yang diatur Superadmin.
const MATRIX_ROUTES: readonly { prefix: string; permission: Permission }[] = [
  { prefix: "/admin/activity-logs", permission: "lihat_log_aktivitas" },
  { prefix: "/admin/pengaturan", permission: "lihat_pengaturan" },
  { prefix: "/admin/input-data", permission: "lihat_input_data" },
  { prefix: "/admin/quick-shu", permission: "lihat_shu" },
  { prefix: "/admin/laporan", permission: "lihat_laporan" },
];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // A refreshed token has to reach both the rest of this request and
        // the browser, otherwise the next request sends the stale one again.
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // getUser() asks Supabase Auth to verify the token, unlike getSession()
  // which only decodes whatever the cookie says and can be forged.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Jabatan aktif akun ini. Tanpa jabatan aktif, database menolak semua
  // baca/tulis data. Gagal membaca dianggap tanpa jabatan: pengguna diarahkan
  // ke login tanpa di-logout, jadi cukup mencoba lagi.
  let role: AppRole | null = null;
  if (user) {
    try {
      role = (await fetchActiveRole(supabase, user.id))?.role ?? null;
    } catch (error) {
      console.error(error);
    }
  }

  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname === "/login";

  if (isLoginPage) {
    // Sudah login dan punya jabatan: langsung ke panel admin. Akun tanpa
    // jabatan tetap ditampilkan form login (beserta pesannya).
    if (user && role) {
      return NextResponse.redirect(new URL("/admin/overview", request.url));
    }
    return response;
  }

  if (!user) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  if (!role) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("reason", "no-role");
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/admin/pengguna") && !hasPermission(role, "kelola_pengguna")) {
    return NextResponse.redirect(new URL("/admin/overview", request.url));
  }

  // Gagal membaca matriks dianggap tidak berizin (Superadmin tetap boleh).
  const matrixRoute = MATRIX_ROUTES.find((route) => pathname.startsWith(route.prefix));
  if (matrixRoute && role !== "superadmin") {
    let allowed = false;
    try {
      allowed = hasPermission(role, matrixRoute.permission, await fetchPermissionMatrix(supabase));
    } catch (error) {
      console.error(error);
    }
    if (!allowed) return NextResponse.redirect(new URL("/admin/overview", request.url));
  }

  return response;
}

export const config = {
  // /admin/* wajib login; /login dialihkan ke panel admin bila sudah login.
  matcher: ["/admin/:path*", "/login"],
};
