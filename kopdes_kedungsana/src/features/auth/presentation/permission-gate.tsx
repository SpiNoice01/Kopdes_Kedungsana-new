"use client";

import type { ReactNode } from "react";
import { describeAllowedRoles, type Permission } from "../domain/roles";
import { useRole } from "./role-context";

type PermissionNoticeProps = {
  permission: Permission;
  /** What the user cannot do, e.g. "mencatat simpanan". */
  action: string;
  className?: string;
};

/** One line telling the user why a control is not there for their role. */
export function PermissionNotice({ permission, action, className = "" }: PermissionNoticeProps) {
  const { matrix } = useRole();
  return (
    <p className={`text-xs text-slate-500 ${className}`}>
      <span className="font-semibold">Mode lihat saja.</span> Hanya {describeAllowedRoles(permission, matrix)} yang dapat {action}.
    </p>
  );
}

type PermissionGateProps = {
  permission: Permission;
  children: ReactNode;
  /**
   * Shown instead of the children when the role lacks the permission.
   * A string renders the standard PermissionNotice for that action; omit it
   * to render nothing.
   */
  fallback?: string | ReactNode;
  className?: string;
};

/**
 * Renders input controls only for roles allowed to use them. The database
 * rejects the action on its own (RLS); this only keeps unusable forms off
 * the screen. Nothing is rendered while the role is still loading.
 */
export function PermissionGate({ permission, children, fallback, className }: PermissionGateProps) {
  const { can, isLoading } = useRole();
  if (isLoading) return null;
  if (can(permission)) return <>{children}</>;
  if (typeof fallback === "string") {
    return <PermissionNotice permission={permission} action={fallback} className={className} />;
  }
  return <>{fallback ?? null}</>;
}
