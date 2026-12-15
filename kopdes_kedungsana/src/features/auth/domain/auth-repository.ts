import type { AuthUser } from "./auth-user";
import type { AppRole, PermissionMatrix } from "./roles";

export type LoginPayload = {
  identifier: string;
  password: string;
};

export type LoginResult =
  | {
      success: true;
      user: AuthUser;
    }
  | {
      success: false;
      message: string;
    };

export interface AuthRepository {
  login(payload: LoginPayload): Promise<LoginResult>;
  /**
   * Role of the signed-in account, or null when there is no session or the
   * account has no active role (such an account cannot read or write data).
   * Throws when the role could not be read (network/database error).
   */
  getCurrentRole(): Promise<AppRole | null>;
  /** Per-jabatan permissions set by Superadmin. Throws when they could not be read. */
  getPermissionMatrix(): Promise<PermissionMatrix>;
  /** True while this browser still holds a session. */
  hasActiveSession(): Promise<boolean>;
  /** Drops the session stored in this browser only (other devices stay signed in). */
  signOutLocal(): Promise<void>;
  /**
   * Calls `onEnded` when the session ends (signed out or no session left).
   * Returns a function that stops watching.
   */
  watchSessionEnd(onEnded: () => void): () => void;
}
