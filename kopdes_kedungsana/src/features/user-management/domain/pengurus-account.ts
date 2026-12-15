import type { AppRole } from "@/src/features/auth/domain/roles";

/** Akun login seorang pengurus beserta jabatannya. */
export type PengurusAccount = {
  id: string;
  email: string;
  fullName: string;
  /** null = akun login ada, tapi belum diberi jabatan (tidak bisa masuk panel). */
  role: AppRole | null;
  isActive: boolean;
  lastSignInAt: string | null;
  createdAt: string;
};

export type NewPengurusAccount = {
  email: string;
  password: string;
  fullName: string;
  role: AppRole;
};

export const MIN_PASSWORD_LENGTH = 8;
const MAX_NAME_LENGTH = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const normalizeFullName = (name: string): string =>
  name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);

export const isValidEmail = (email: string): boolean => EMAIL_PATTERN.test(email);

export const isValidPassword = (password: string): boolean => password.length >= MIN_PASSWORD_LENGTH;
