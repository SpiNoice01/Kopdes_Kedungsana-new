"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authDependencies } from "../infrastructure/auth-dependencies";
import {
  DEFAULT_PERMISSION_MATRIX,
  hasPermission,
  type AppRole,
  type Permission,
  type PermissionMatrix,
} from "../domain/roles";

type RoleContextValue = {
  /** null while loading, or when the account has no active role. */
  role: AppRole | null;
  isLoading: boolean;
  /** Per-jabatan permissions set by Superadmin (defaults until loaded). */
  matrix: PermissionMatrix;
  can: (permission: Permission) => boolean;
  /** Re-reads the matrix, e.g. after Superadmin changed it. */
  reloadPermissions: () => Promise<void>;
};

const RoleContext = createContext<RoleContextValue>({
  role: null,
  isLoading: true,
  matrix: DEFAULT_PERMISSION_MATRIX,
  can: () => false,
  reloadPermissions: async () => {},
});

/**
 * The matrix as Superadmin set it, or the tupoksi defaults when it cannot be
 * read. Only the UI uses it: the database checks the stored matrix itself.
 */
const loadMatrix = async (): Promise<PermissionMatrix> => {
  try {
    return await authDependencies.authSessionUseCase.getPermissionMatrix();
  } catch (error) {
    console.error(error);
    return DEFAULT_PERMISSION_MATRIX;
  }
};

/**
 * Loads the signed-in pengurus's role and the permission matrix once for the
 * whole admin panel. An account whose role was removed or deactivated
 * mid-session is signed out here; the database already refuses all its reads
 * and writes (RLS).
 */
export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AppRole | null>(null);
  const [matrix, setMatrix] = useState<PermissionMatrix>(DEFAULT_PERMISSION_MATRIX);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let currentRole: AppRole | null;
      let hasSession: boolean;
      try {
        [currentRole, hasSession] = await Promise.all([
          authDependencies.authSessionUseCase.getCurrentRole(),
          authDependencies.authSessionUseCase.hasActiveSession(),
        ]);
      } catch (error) {
        // Role could not be read (network/database): stay signed in with no
        // permissions; the next navigation re-checks it in the middleware.
        console.error(error);
        if (!cancelled) setIsLoading(false);
        return;
      }
      if (cancelled) return;
      // No session at all is handled by the session-expired modal instead.
      if (!currentRole && hasSession) {
        await authDependencies.authSessionUseCase.signOutLocal();
        window.location.href = "/login?reason=no-role";
        return;
      }
      const currentMatrix = currentRole ? await loadMatrix() : DEFAULT_PERMISSION_MATRIX;
      if (cancelled) return;
      setRole(currentRole);
      setMatrix(currentMatrix);
      setIsLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const reloadPermissions = useCallback(async () => {
    setMatrix(await loadMatrix());
  }, []);

  const can = useCallback((permission: Permission) => hasPermission(role, permission, matrix), [role, matrix]);
  const value = useMemo(
    () => ({ role, isLoading, matrix, can, reloadPermissions }),
    [role, isLoading, matrix, can, reloadPermissions],
  );

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export const useRole = (): RoleContextValue => useContext(RoleContext);
