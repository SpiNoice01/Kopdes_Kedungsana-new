"use client";

import { useEffect, useState } from "react";
import { promptInstall, registerServiceWorker, useInstallMode } from "./pwa-install";

type InstallAppButtonProps = {
  /** Sembunyikan teks di layar kecil, sisakan ikon saja. */
  compactOnMobile?: boolean;
};

/**
 * Tombol "Pasang Aplikasi". Muncul hanya bila browser bisa memasang web ini
 * sebagai aplikasi dan belum terpasang. Di Safari iOS (tanpa dialog pasang
 * bawaan) tombol ini menampilkan langkah manualnya.
 */
export function InstallAppButton({ compactOnMobile = false }: InstallAppButtonProps) {
  const mode = useInstallMode();
  const [isIosHelpOpen, setIsIosHelpOpen] = useState(false);

  useEffect(() => {
    registerServiceWorker();
  }, []);

  if (mode === "hidden") return null;

  const handleClick = () => {
    if (mode === "prompt") {
      void promptInstall();
    } else {
      setIsIosHelpOpen((open) => !open);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleClick}
        aria-label="Pasang Aplikasi"
        aria-expanded={mode === "ios" ? isIosHelpOpen : undefined}
        className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-white px-2.5 sm:px-3.5 py-2 text-xs font-bold text-primary shadow-sm transition-all hover:bg-primary/5 cursor-pointer"
      >
        <svg className="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v12m0 0l-4-4m4 4l4-4M5 19h14" />
        </svg>
        <span className={compactOnMobile ? "hidden sm:inline" : undefined}>Pasang Aplikasi</span>
      </button>

      {mode === "ios" && isIosHelpOpen && (
        <div
          role="dialog"
          aria-label="Cara memasang aplikasi"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 shadow-lg"
        >
          <p className="font-bold text-slate-800 mb-1.5">Cara memasang di iPhone/iPad:</p>
          <ol className="list-decimal pl-4 space-y-1">
            <li>Ketuk tombol <span className="font-semibold">Bagikan</span> (kotak dengan panah ke atas) di Safari.</li>
            <li>Pilih <span className="font-semibold">Tambahkan ke Layar Utama</span>.</li>
            <li>Ketuk <span className="font-semibold">Tambah</span>.</li>
          </ol>
          <button
            type="button"
            onClick={() => setIsIosHelpOpen(false)}
            className="mt-2.5 w-full rounded-lg bg-slate-100 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
          >
            Tutup
          </button>
        </div>
      )}
    </div>
  );
}
