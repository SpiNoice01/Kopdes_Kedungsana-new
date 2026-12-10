export type AuditSeverity = "info" | "warning" | "danger" | "success";

export interface AuditLog {
  id: string;
  timestamp: string;
  username: string;
  /** Jabatan pelaku saat aksi dicatat (diisi database). Kosong untuk log sebelum RBAC. */
  role: string | null;
  action: string;
  details: string;
  ipAddress: string;
  severity: AuditSeverity;
}
