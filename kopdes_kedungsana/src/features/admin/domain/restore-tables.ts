/** Tables a backup file can restore, in the order they are written back. */
export const RESTORE_TABLES = [
  "members",
  "member_monthly_savings",
  "member_investments",
  "member_service_contributions",
  "fiscal_year_shu",
  "cooperative_settings",
] as const;

export type RestoreTable = (typeof RESTORE_TABLES)[number];

export const isRestoreTable = (value: unknown): value is RestoreTable =>
  typeof value === "string" && (RESTORE_TABLES as readonly string[]).includes(value);

// cooperative_settings is a true singleton (exactly one row, never inserted
// again after the initial seed). Restore only ever updates it, so it can
// never create a second settings row.
export const SINGLETON_UPDATE_ONLY_TABLES: ReadonlySet<RestoreTable> = new Set<RestoreTable>(["cooperative_settings"]);
