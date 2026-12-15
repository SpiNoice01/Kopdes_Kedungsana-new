import type { AuthRepository } from "../domain/auth-repository";
import type { AppRole, PermissionMatrix } from "../domain/roles";

/**
 * Session checks used by the admin panel: block the panel when the session
 * has expired, and clear the local session on logout / re-login.
 */
export class AuthSessionUseCase {
  constructor(private readonly authRepository: AuthRepository) {}

  getCurrentRole(): Promise<AppRole | null> {
    return this.authRepository.getCurrentRole();
  }

  getPermissionMatrix(): Promise<PermissionMatrix> {
    return this.authRepository.getPermissionMatrix();
  }

  hasActiveSession(): Promise<boolean> {
    return this.authRepository.hasActiveSession();
  }

  signOutLocal(): Promise<void> {
    return this.authRepository.signOutLocal();
  }

  watchSessionEnd(onEnded: () => void): () => void {
    return this.authRepository.watchSessionEnd(onEnded);
  }
}
