"use client";

import { useSyncExternalStore } from "react";

/**
 * Chrome/Edge/Android fire `beforeinstallprompt` once, often before the
 * button that wants it has mounted, so the event is captured here at module
 * load and shared through a tiny store.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallMode =
  | "hidden" // sudah terpasang, atau browser tidak mendukung pemasangan
  | "prompt" // browser menyediakan dialog pasang bawaan
  | "ios"; // Safari iOS: harus lewat Bagikan → Tambahkan ke Layar Utama

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS 13+ mengaku sebagai Mac.
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });
}

const getMode = (): InstallMode => {
  if (installed || isStandalone()) return "hidden";
  if (deferredPrompt) return "prompt";
  if (isIos()) return "ios";
  return "hidden";
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useInstallMode = (): InstallMode =>
  useSyncExternalStore(subscribe, getMode, () => "hidden");

/** Opens the browser's own install dialog. Returns true if the user accepted. */
export const promptInstall = async (): Promise<boolean> => {
  const event = deferredPrompt;
  if (!event) return false;
  // Event hanya bisa dipakai sekali.
  deferredPrompt = null;
  notify();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === "accepted";
};

export const registerServiceWorker = () => {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  // Di mode dev service worker justru mengganggu hot reload, jadi hanya didaftarkan di production.
  if (process.env.NODE_ENV !== "production") return;
  navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
    // Gagal daftar tidak menghalangi aplikasi; pemasangan tetap bisa lewat manifest.
  });
};
