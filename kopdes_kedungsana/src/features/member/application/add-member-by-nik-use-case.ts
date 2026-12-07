import type { Member } from "../domain/member";
import type { MemberMonthlySaving } from "../domain/member-monthly-saving";
import type { MemberRepository } from "../domain/member-repository";
import { todayLocalDateString } from "@/src/utils/local-date";

export type AddMemberByKtpPayload = {
  nik: string;
  name: string;
  photoUrl: string | null;
  birthPlace: string;
  birthDate: string;
  gender: "laki-laki" | "perempuan";
  address: string;
  phone?: string;
  
  // Data Tambahan KTP
  bloodType?: string;
  religion?: string;
  maritalStatus?: string;
  occupation?: string;

  /**
   * Nominal Simpanan Pokok yang langsung dicatat saat pendaftaran (bila bukti
   * pembayaran diunggah). Diisi dari Pengaturan; kosong = pokok dibayar nanti.
   */
  principalSavingAmount?: number;
};

type AddMemberByKtpResult =
  | { success: true; member: Member; principalSaving: MemberMonthlySaving | null }
  | { success: false; message: string };

const normalizeNik = (nik: string): string => nik.replace(/\D/g, "");

const buildMemberFromKtp = (payload: AddMemberByKtpPayload): Member => {
  const nik = normalizeNik(payload.nik);

  return {
    id: crypto.randomUUID(),
    nik,
    name: payload.name.trim(),
    photoUrl: payload.photoUrl,
    birthPlace: payload.birthPlace.trim(),
    birthDate: payload.birthDate,
    gender: payload.gender,
    phone: payload.phone && payload.phone.trim() !== "" ? payload.phone : "-",
    address: payload.address.trim(),
    joinDate: todayLocalDateString(),
    status: "aktif",
    
    // Data Tambahan KTP
    bloodType: payload.bloodType || "-",
    religion: payload.religion || "-",
    maritalStatus: payload.maritalStatus || "-",
    occupation: payload.occupation || "-",
  };
};

export class AddMemberByKtpUseCase {
  constructor(private readonly memberRepository: MemberRepository) {}

  async execute(payload: AddMemberByKtpPayload): Promise<AddMemberByKtpResult> {
    const nik = normalizeNik(payload.nik);
    const name = payload.name.trim();
    const birthPlace = payload.birthPlace.trim();
    const birthDate = payload.birthDate.trim();
    const address = payload.address.trim();
    const photoUrl = payload.photoUrl;

    if (nik.length !== 16) {
      return {
        success: false,
        message: "NIK harus 16 digit.",
      };
    }

    if (!name || !birthPlace || !birthDate || !address) {
      return {
        success: false,
        message: "Semua data KTP wajib diisi.",
      };
    }

    if (!photoUrl) {
      return {
        success: false,
        message: "Foto anggota wajib diunggah.",
      };
    }

    const existingMember = await this.memberRepository.findByNik(nik);

    if (existingMember) {
      return {
        success: false,
        message: "NIK sudah terdaftar sebagai anggota.",
      };
    }

    const member = buildMemberFromKtp({
      ...payload,
      nik,
      name,
      photoUrl,
      birthPlace,
      birthDate,
      address,
    });
    await this.memberRepository.add(member);

    let principalSaving: MemberMonthlySaving | null = null;
    const principalAmount = Number(payload.principalSavingAmount ?? 0);
    if (principalAmount > 0) {
      principalSaving = {
        id: crypto.randomUUID(),
        memberId: member.id,
        period: "POKOK",
        requiredSaving: principalAmount,
        voluntarySaving: 0,
        totalSaving: principalAmount,
        inputDate: todayLocalDateString(),
      };
      await this.memberRepository.addMonthlySaving(principalSaving);
    }

    return {
      success: true,
      member,
      principalSaving,
    };
  }
}
