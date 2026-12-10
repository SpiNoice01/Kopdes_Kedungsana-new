"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authDependencies } from "../infrastructure/auth-dependencies";
import { hasPermission, type AppRole, type Permission } from "../domain/roles";

type RoleContextValue = {
  /** null while loading, or when the account has no active role. */
  role: AppRole | null;
  isLoading: boolean;
  can: (permission: Permission) => boolean;
};

const RoleContext = createContext<RoleContextValue>({
  role: null,
  isLoading: true,
  can: () => false,
});

/**
 * Loads the signed-in pengurus's role once for the whole admin panel.
 * An account whose role was removed or deactivated mid-session is signed out
 * here; the database already refuses all its reads and writes (RLS).
 */
export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AppRole | null>(null);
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
      setRole(currentRole);
      setIsLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const can = useCallback((permission: Permission) => hasPermission(role, permission), [role]);
  const value = useMemo(() => ({ role, isLoading, can }), [role, isLoading, can]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export const useRole = (): RoleContextValue => useContext(RoleContext);
