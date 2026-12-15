"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useMemo, useState } from "react";
import SpreadsheetModal from "./spreadsheet-modal";
import { BackupPromptModal } from "./backup-prompt-modal";
import { SESSION_EXPIRED_EVENT, SessionExpiredModal } from "./session-expired-modal";
import { addAuditLog } from "@/src/features/audit-log/infrastructure/audit-logger";
import { authDependencies } from "../../auth/infrastructure/auth-dependencies";
import { checkIfBackupNeeded, getBackupIdentity } from "../infrastructure/backup-guard";
import { InstallAppButton } from "@/src/shared/pwa/install-app-button";
import { useRole } from "../../auth/presentation/role-context";
import { PermissionGate } from "../../auth/presentation/permission-gate";
import { ROLE_LABELS, type Permission } from "../../auth/domain/roles";

type AdminShellProps = {
  children: ReactNode;
};

type NavigationItem = {
  href: string;
  label: string;
  /** Menu disembunyikan bila jabatan tidak punya izin ini. */
  permission?: Permission;
};

const navigationItems: NavigationItem[] = [
  { href: "/admin/overview", label: "Overview" },
  { href: "/admin/input-data", label: "Data Anggota", permission: "lihat_input_data" },
  { href: "/admin/quick-shu", label: "SHU Cepat", permission: "lihat_shu" },
  { href: "/admin/laporan", label: "Laporan Tahunan", permission: "lihat_laporan" },
];

export function AdminShell({ children }: AdminShellProps) {
  // Desktop (lg+): collapse to an icon rail. Mobile: off-canvas drawer.
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isSpreadsheetOpen, setIsSpreadsheetOpen] = useState(false);
  const [backupPrompt, setBackupPrompt] = useState<{
    identity: string;
    mode: "required" | "manual";
  } | null>(null);
  const [isSessionExpired, setIsSessionExpired] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { role, can, isLoading: isRoleLoading } = useRole();
  const canBackup = can("unduh_backup");

  // The middleware verifies the session on every request, but a session can
  // still expire while a page stays open; RLS then silently hides data and
  // rejects writes. Block the whole panel until the admin logs in again.
  useEffect(() => {
    const checkSession = async () => {
      if (!(await authDependencies.authSessionUseCase.hasActiveSession())) setIsSessionExpired(true);
    };
    void checkSession();
  }, [pathname]);

  useEffect(() => {
    const markExpired = () => setIsSessionExpired(true);
    const recheckOnReturn = async () => {
      if (document.visibilityState !== "visible") return;
      if (!(await authDependencies.authSessionUseCase.hasActiveSession())) markExpired();
    };
    const stopWatchingSession = authDependencies.authSessionUseCase.watchSessionEnd(markExpired);
    window.addEventListener(SESSION_EXPIRED_EVENT, markExpired);
    document.addEventListener("visibilitychange", recheckOnReturn);
    return () => {
      stopWatchingSession();
      window.removeEventListener(SESSION_EXPIRED_EVENT, markExpired);
      document.removeEventListener("visibilitychange", recheckOnReturn);
    };
  }, []);

  const currentPageTitle = useMemo(() => {
    if (pathname.startsWith("/admin/spreadsheet")) {
      return "Spreadsheet Live";
    }
    if (pathname.startsWith("/admin/activity-logs")) {
      return "Log Aktivitas";
    }
    if (pathname.startsWith("/admin/laporan")) {
      return "Laporan Tahunan";
    }
    if (pathname.startsWith("/admin/pengaturan")) {
      return "Pengaturan";
    }
    if (pathname.startsWith("/admin/pengguna")) {
      return "Kelola Pengguna";
    }
    const activeItem = navigationItems.find((item) =>
      pathname.startsWith(item.href),
    );
    return activeItem?.label ?? "Admin Panel";
  }, [pathname]);

  // Track automatic page navigation
  useEffect(() => {
    if (currentPageTitle && currentPageTitle !== "Admin Panel") {
      addAuditLog("NAVIGATE", `Admin membuka halaman: ${currentPageTitle}`, "info");
    }
  }, [pathname, currentPageTitle]);

  // Backup lock modal: check once per mount whether this admin still needs
  // today's backup; the actual download only happens from the admin's click
  // inside BackupPromptModal, never silently (see docs/Backlog_Fitur_Plug_and_Play.md).
  // Only for jabatan allowed to download backups (unduh_backup).
  useEffect(() => {
    if (isRoleLoading || !canBackup) return;
    checkIfBackupNeeded().then((result) => {
      if (result?.needed) {
        setBackupPrompt({ identity: result.identity, mode: "required" });
      }
    });
  }, [isRoleLoading, canBackup]);

  const openManualBackup = async () => {
    const identity = await getBackupIdentity();
    if (!identity) {
      setIsSessionExpired(true);
      return;
    }
    setBackupPrompt({ identity, mode: "manual" });
  };

  const isSettingsPage = pathname.startsWith("/admin/pengaturan");

  const handleLogout = async () => {
    // The log needs the session's access token, so it must finish before
    // signOut() invalidates that session.
    await addAuditLog("LOGOUT", "Admin melakukan logout secara manual dari sistem.", "info");
    await authDependencies.authSessionUseCase.signOutLocal();
    router.push("/");
  };


  // Close the mobile drawer after navigating, and on Escape.
  useEffect(() => {
    setIsMobileNavOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!isMobileNavOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMobileNavOpen]);

  // Labels are always shown in the mobile drawer; on desktop they follow the collapse toggle.
  const labelClass = isSidebarOpen ? "block" : "block lg:hidden";

  return (
    <div className="h-screen w-screen overflow-hidden bg-primary-soft text-slate-900 flex flex-col print:h-auto print:w-auto print:overflow-visible print:block print:bg-white">
      <div className="flex flex-1 h-full overflow-hidden print:overflow-visible print:block">
        {/* Mobile drawer backdrop */}
        {isMobileNavOpen && (
          <div
            aria-hidden="true"
            onClick={() => setIsMobileNavOpen(false)}
            className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] lg:hidden print:hidden"
          />
        )}
        <aside
          id="admin-sidebar"
          className={`fixed inset-y-0 left-0 z-50 w-64 overflow-y-auto border-r border-primary bg-primary px-3 py-4 text-primary-foreground transition-all duration-200 flex flex-col justify-between flex-shrink-0 print:hidden lg:static lg:z-auto lg:h-full lg:translate-x-0 ${
            isMobileNavOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
          } ${isSidebarOpen ? "lg:w-64" : "lg:w-20"}`}
        >
          <div>
            <div className={`flex gap-2 px-2 flex-row items-center justify-between ${isSidebarOpen ? "" : "lg:flex-col lg:items-center lg:justify-start"}`}>
              {/* Logo → halaman publik (sesi admin tetap aktif) */}
              <Link
                href="/"
                title="Ke halaman utama publik"
                aria-label="Ke halaman utama publik"
                className="flex items-center gap-2.5 rounded-xl transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <div className="relative h-10 w-10 overflow-hidden rounded-xl flex-shrink-0">
                  <Image
                    src="/logo/KDMP.jpg"
                    alt="Logo KDMP"
                    fill
                    className="object-cover"
                  />
                </div>
                {/* Brand text: always in the mobile drawer, follows the collapse toggle on desktop */}
                {(isSidebarOpen || isMobileNavOpen) && (
                  <div>
                    <p className="font-bold text-sm leading-tight tracking-wide text-white">KDMP</p>
                    <p className="text-[10px] text-white/70 font-medium leading-none">Kedungsana</p>
                  </div>
                )}
              </Link>
              <button
                type="button"
                onClick={() => setIsSidebarOpen((previous) => !previous)}
                className="hidden lg:inline-block rounded-lg border border-white/30 px-2 py-1 text-xs hover:bg-white/10 transition-colors"
                aria-label="Toggle side panel"
              >
                {isSidebarOpen ? "Tutup" : "Buka"}
              </button>
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(false)}
                className="lg:hidden rounded-lg border border-white/30 px-2 py-1 text-xs hover:bg-white/10 transition-colors"
                aria-label="Tutup menu"
              >
                Tutup
              </button>
            </div>

            <nav className="mt-6 space-y-1">
              {navigationItems
                .filter((item) => !item.permission || (!isRoleLoading && can(item.permission)))
                .map((item) => {
                const isActive = pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center rounded-xl px-3 py-2 text-sm transition-colors ${
                      isActive
                        ? "bg-white text-primary"
                        : "text-white/90 hover:bg-white/10"
                    }`}
                  >
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/20 text-xs font-semibold">
                      {item.label.slice(0, 1)}
                    </span>
                    <span
                      className={`ml-3 ${labelClass}`}
                    >
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-white/10 pt-4 space-y-1">
            <PermissionGate permission="kelola_pengguna">
              <Link
                href="/admin/pengguna"
                className={`flex items-center rounded-xl px-3 py-2 text-sm transition-colors ${
                  pathname.startsWith("/admin/pengguna")
                    ? "bg-white text-primary font-semibold"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center text-xs font-semibold">
                  <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </span>
                <span className={`ml-3 ${labelClass}`}>
                  Kelola Pengguna
                </span>
              </Link>
            </PermissionGate>

            {/* Pengaturan (bottom fixed) */}
            <PermissionGate permission="lihat_pengaturan">
            <Link
              href="/admin/pengaturan"
              className={`flex items-center rounded-xl px-3 py-2 text-sm transition-colors ${
                pathname.startsWith("/admin/pengaturan")
                  ? "bg-white text-primary font-semibold"
                  : "text-white/80 hover:bg-white/10"
              }`}
            >
              <span className="inline-flex h-6 w-6 items-center justify-center text-xs font-semibold">
                <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </span>
              <span className={`ml-3 ${labelClass}`}>
                Pengaturan
              </span>
            </Link>
            </PermissionGate>

            {/* Log Aktivitas */}
            <PermissionGate permission="lihat_log_aktivitas">
            <Link
              href="/admin/activity-logs"
              className={`flex items-center rounded-xl px-3 py-2 text-sm transition-colors ${
                pathname.startsWith("/admin/activity-logs")
                  ? "bg-white text-primary font-semibold"
                  : "text-white/80 hover:bg-white/10"
              }`}
            >
              <span className="inline-flex h-6 w-6 items-center justify-center text-xs font-semibold">
                <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                </svg>
              </span>
              <span className={`ml-3 ${labelClass}`}>
                Log Aktivitas
              </span>
            </Link>
            </PermissionGate>

            {/* Unduh Backup */}
            {canBackup && (
              <button
                type="button"
                onClick={() => void openManualBackup()}
                className="flex w-full items-center rounded-xl px-3 py-2 text-sm text-white/80 transition-colors hover:bg-white/10 cursor-pointer"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center text-xs font-semibold">
                  <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                  </svg>
                </span>
                <span className={`ml-3 ${labelClass}`}>
                  Unduh Backup
                </span>
              </button>
            )}

            {/* Keluar (Logout) */}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full items-center rounded-xl px-3 py-2 text-sm text-white/80 transition-colors hover:bg-red-500/20 hover:text-white cursor-pointer"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center text-xs font-semibold">
                <svg className="h-5 w-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </span>
              <span className={`ml-3 ${labelClass}`}>
                Keluar
              </span>
            </button>
          </div>
        </aside>

        <div className="flex flex-1 flex-col h-full overflow-hidden print:overflow-visible print:block">
          <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6 flex items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(true)}
                aria-label="Buka menu"
                aria-controls="admin-sidebar"
                aria-expanded={isMobileNavOpen}
                className="lg:hidden inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-primary flex items-center gap-2 truncate">
                {currentPageTitle}
                {currentPageTitle === "Quick SHU" && (
                  <span className="group relative inline-flex items-center">
                    <button
                      type="button"
                      aria-label="Lihat rumus SHU"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-[11px] font-semibold leading-none text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    >
                      i
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute left-1/2 top-full z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
                    >
                      <span className="font-semibold">Rumus SHU:</span>
                      <br />
                      <span className="font-mono">
                        Tarif = Dana Anggota / (Total Simpanan + Total Setoran Jasa)
                        <br />
                        SHU Simpanan = Simpanan Anggota [Pokok+Wajib+Sukarela+Investasi] × Tarif
                        <br />
                        SHU Jasa = Setoran Jasa Anggota × Tarif
                      </span>
                    </span>
                  </span>
                )}
              </h1>
              <p className="hidden sm:block text-sm text-slate-500">
                Sistem pencatatan koperasi desa
              </p>
            </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {role && (
                <span
                  title="Jabatan akun yang sedang login"
                  className="hidden md:inline-flex items-center rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-semibold text-primary"
                >
                  {ROLE_LABELS[role]}
                </span>
              )}

              {/* Install PWA: Pengaturan page only */}
              {isSettingsPage && <InstallAppButton compactOnMobile />}

              {/* Appbar Spreadsheet View Trigger Button */}
              {!isRoleLoading && can("lihat_spreadsheet") && (
              <button
                onClick={() => setIsSpreadsheetOpen(true)}
                aria-label="Spreadsheet View"
                className="inline-flex items-center gap-2 rounded-xl bg-green-700 hover:bg-green-800 text-white px-2.5 sm:px-4.5 py-2 text-sm font-semibold shadow-sm transition-all hover:shadow-md cursor-pointer border-none outline-none"
              >
                <svg className="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span className="hidden sm:inline">Spreadsheet View</span>
              </button>
              )}
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 overflow-y-auto overflow-x-hidden bg-primary-soft print:p-0 print:overflow-visible print:bg-white print:block">
            {/* Overview tetap jadi halaman awal (menu dan tujuan redirect); tanpa izin lihat_overview isinya diganti pesan. */}
            {pathname.startsWith("/admin/overview") && !isRoleLoading && !can("lihat_overview") ? (
              <section className="max-w-xl mx-auto mt-10 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
                <h2 className="text-base font-bold text-slate-800">Selamat datang</h2>
                <p className="mt-2 text-sm text-slate-600">
                  Jabatan Anda belum diberi izin melihat Overview. Gunakan menu di samping, atau hubungi Superadmin bila Anda memerlukan akses ini.
                </p>
              </section>
            ) : (
              children
            )}
          </main>
        </div>
      </div>

      <SpreadsheetModal
        isOpen={isSpreadsheetOpen}
        onClose={() => setIsSpreadsheetOpen(false)}
      />

      {/* Mounted only while open so each opening starts from a clean state. */}
      {backupPrompt && (
        <BackupPromptModal
          isOpen
          identity={backupPrompt.identity}
          mode={backupPrompt.mode}
          onDone={() => setBackupPrompt(null)}
        />
      )}

      <SessionExpiredModal isOpen={isSessionExpired} />
    </div>
  );
}
