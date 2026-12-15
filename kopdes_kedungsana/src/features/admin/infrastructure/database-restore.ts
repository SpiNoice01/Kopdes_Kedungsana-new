import ExcelJS from "exceljs";
import { restoreTableRows } from "@/src/actions/restore-actions";
import { RESTORE_TABLES, type RestoreTable } from "../domain/restore-tables";

// Must match backup-exporter.ts's truncation marker exactly, a column that
// got truncated during backup (currently only members.photo_url, which
// stores full base64 image data) must never be written back on restore, or
// the real photo gets silently replaced with broken truncated garbage.
// Handled per-row (not as a blanket excluded column) so members whose photo
// was short enough to NOT get truncated still restore normally.
const TRUNCATION_MARKER = "...[DIPOTONG,";
const MAX_SAFE_RESTORE_TEXT_LENGTH = 30_000;

// Columns that older backup files still carry but that were dropped from the
// schema (database/migrations/0001_schema.sql). Writing them back would make
// the whole restore fail with "column not found", so they are skipped.
const RETIRED_COLUMNS: Partial<Record<RestoreTable, ReadonlySet<string>>> = {
  cooperative_settings: new Set(["pct_jasa_modal", "pct_jasa_transaksi"]),
};

export type ParsedRestoreTable = {
  table: RestoreTable;
  rows: Record<string, unknown>[];
};

export type ParsedRestoreData = {
  tables: ParsedRestoreTable[];
  warnings: string[];
};

const cellToValue = (value: ExcelJS.CellValue): unknown => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value === "" ? null : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  // Rich/formula cell objects aren't expected in this raw-dump format, fall
  // back to a string rather than crash the whole restore over one odd cell.
  return String(value);
};

export const parseBackupWorkbook = async (file: File): Promise<ParsedRestoreData> => {
  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const warnings: string[] = [];
  const tables: ParsedRestoreTable[] = [];

  for (const tableName of RESTORE_TABLES) {
    const ws = wb.getWorksheet(tableName);
    if (!ws) continue; // sheet not present in this file, not an error, just skip that table

    const headers: string[] = [];
    ws.getRow(1).eachCell((cell, colNumber) => {
      headers[colNumber - 1] = String(cell.value ?? "").trim();
    });

    if (headers.length === 0 || headers[0] === "Tidak ada data pada tabel ini.") {
      continue; // empty-table placeholder sheet from backup-exporter.ts
    }
    if (!headers.includes("id")) {
      warnings.push(`Sheet "${tableName}" tidak punya kolom "id", dilewati seluruhnya (kemungkinan bukan berkas backup database yang valid).`);
      continue;
    }

    const rows: Record<string, unknown>[] = [];
    const retired = RETIRED_COLUMNS[tableName];

    for (let rowNumber = 2; rowNumber <= ws.rowCount; rowNumber++) {
      const row = ws.getRow(rowNumber);
      if (row.cellCount === 0) continue;

      const record: Record<string, unknown> = {};
      let hasId = false;
      let skippedTruncatedField = false;

      headers.forEach((header, idx) => {
        if (!header || retired?.has(header)) return;
        const value = cellToValue(row.getCell(idx + 1).value);

        if (typeof value === "string" && (value.includes(TRUNCATION_MARKER) || value.length > MAX_SAFE_RESTORE_TEXT_LENGTH)) {
          skippedTruncatedField = true;
          return; // never write a truncated/oversized value back, leave existing DB value untouched for this field
        }

        record[header] = value;
        if (header === "id" && typeof value === "string" && value) hasId = true;
      });

      if (!hasId) {
        warnings.push(`${tableName} baris Excel ke-${rowNumber} tidak punya "id" yang valid, dilewati (tidak direstore).`);
        continue;
      }
      if (skippedTruncatedField) {
        warnings.push(`${tableName} baris ${rowNumber} (id: ${record.id}): satu kolom terpotong saat backup, kolom tsb TIDAK ditimpa; nilai lama di database tetap dipertahankan.`);
      }

      rows.push(record);
    }

    tables.push({ table: tableName, rows });
  }

  return { tables, warnings };
};

export type RestoreSummary = { table: string; rowCount: number }[];

// Server Actions accept at most 1 MB per call. Rows are sent in batches
// well under that (a single row is at most ~30 KB, see
// MAX_SAFE_RESTORE_TEXT_LENGTH above).
const MAX_BATCH_CHARS = 400_000;

const toBatches = (rows: Record<string, unknown>[]): Record<string, unknown>[][] => {
  const batches: Record<string, unknown>[][] = [];
  let current: Record<string, unknown>[] = [];
  let size = 0;
  for (const row of rows) {
    const rowSize = JSON.stringify(row).length;
    if (current.length > 0 && size + rowSize > MAX_BATCH_CHARS) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(row);
    size += rowSize;
  }
  if (current.length > 0) batches.push(current);
  return batches;
};

/**
 * Writes the parsed backup back through the server (restoreTableRows), which
 * checks that the caller may restore and writes with the service role.
 */
export const performDatabaseRestore = async (
  data: ParsedRestoreData,
  onProgress?: (table: string, done: number, total: number) => void,
): Promise<RestoreSummary> => {
  const summary: RestoreSummary = [];

  for (const { table, rows } of data.tables) {
    if (rows.length === 0) continue;

    let done = 0;
    for (const batch of toBatches(rows)) {
      const result = await restoreTableRows(table, batch);
      if (!result.success) throw new Error(result.message);
      done += batch.length;
      onProgress?.(table, done, rows.length);
    }

    summary.push({ table, rowCount: rows.length });
  }

  return summary;
};
