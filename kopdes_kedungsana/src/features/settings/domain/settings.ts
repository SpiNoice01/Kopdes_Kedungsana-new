export interface KopdesSettings {
  id?: string;
  cooperativeName: string;
  address: string;
  legalNumber: string;
  district: string;
  printLocation: string;
  chairmanName: string;
  secretaryName: string;
  treasurerName: string;
  principalSavingAmount: number;
  monthlyDuesAmount: number;
  activeFiscalYear: number;
  pctCadangan: number;
  /** Dana Anggota: the single member-facing pos, split across savings and service participation at one rate. */
  pctDanaAnggota: number;
  pctPengurus: number;
  pctKaryawan: number;
  pctPendidikan: number;
  /** Pembangunan Daerah Kerja. */
  pctPmdk: number;
  pctSosial: number;
  enableInvestasi: boolean;
}

/** Total persentase ketujuh pos alokasi SHU. */
export const totalShuAllocationPct = (settings: KopdesSettings): number =>
  settings.pctCadangan + settings.pctDanaAnggota + settings.pctPengurus +
  settings.pctKaryawan + settings.pctPendidikan + settings.pctPmdk + settings.pctSosial;

/**
 * Aturan AD/ART: alokasi ketujuh pos SHU harus tepat 100%. Toleransi hanya
 * untuk sisa pembulatan desimal (mis. 0.1 + 0.2), bukan kelonggaran nilai.
 */
export const isShuAllocationValid = (settings: KopdesSettings): boolean =>
  Math.abs(totalShuAllocationPct(settings) - 100) < 0.01;
