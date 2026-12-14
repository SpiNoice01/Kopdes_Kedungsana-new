import { ReactNode } from "react";
import { AdminShell } from "@/src/features/admin/presentation/admin-shell";
import { RoleProvider } from "@/src/features/auth/presentation/role-context";

type AdminLayoutProps = {
  children: ReactNode;
};

export default function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <RoleProvider>
      <AdminShell>{children}</AdminShell>
    </RoleProvider>
  );
}
