"use client";

import Link from "next/link";
import Image from "next/image";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { addAuditLog } from "@/src/features/audit-log/infrastructure/audit-logger";
import type { Member } from "../domain/member";
import type { MemberMonthlySaving } from "../domain/member-monthly-saving";
import { memberDependencies } from "../infrastructure/member-dependencies";
import { defaultSettings, loadSettingsAsync } from "@/src/actions/settings-actions";
import { cropKtpPhoto } from "./crop-ktp-photo";
import type { KopdesSettings } from "@/src/features/settings/domain/settings";
import { formatCurrency } from "@/src/utils/formatters";
import { calculateArrears } from "../domain/member-services";

// Set true sementara kalau butuh lihat lagi teks mentah hasil OCR (mis. debugging
// akurasi ekstraksi field baru). Dimatikan karena sudah tidak dibutuhkan sehari-hari.
const ENABLE_OCR_DEBUG_VIEW = false;

type FeedbackState = {
  message: string;
  isError: boolean;
};

const initialFeedbackState: FeedbackState = {
  message: "",
  isError: false,
};

type KtpFormState = {
  nik: string;
  name: string;
  photoUrl: string | null;
  birthPlace: string;
  birthDate: string;
  gender: "laki-laki" | "perempuan" | "";
  address: string;
  phone: string;
  principalProofUrl: string | null;
  
  // Data Tambahan KTP
  bloodType: string;
  religion: string;
  maritalStatus: string;
  occupation: string;
};

const initialKtpFormState: KtpFormState = {
  nik: "",
  name: "",
  photoUrl: null,
  birthPlace: "",
  birthDate: "",
  gender: "",
  address: "",
  phone: "",
  principalProofUrl: null,
  
  // Data Tambahan KTP
  bloodType: "-",
  religion: "",
  maritalStatus: "",
  occupation: "",
};

export function MemberPanel() {
  const [members, setMembers] = useState<Member[]>([]);
  const [savingsMap, setSavingsMap] = useState<Record<string, MemberMonthlySaving[]>>({});
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [ktpForm, setKtpForm] = useState<KtpFormState>(initialKtpFormState);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [settings, setSettings] = useState<KopdesSettings | null>(null);
  const [feedbackState, setFeedbackState] =
    useState<FeedbackState>(initialFeedbackState);
  const [isOcrLoading, setIsOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [debugOcrText, setDebugOcrText] = useState<string | null>(null);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [arrearsFilter, setArrearsFilter] = useState<"all" | "lunas" | "menunggak">("all");
  const [genderFilter, setGenderFilter] = useState<"all" | "laki-laki" | "perempuan">("all");

  const filteredMembers = useMemo(() => {
    const filtered = members.filter((member) => {
      const matchesSearch =
        member.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        member.nik.includes(searchTerm);
        
      const sList = savingsMap[member.id] || [];
      const info = calculateArrears(member, sList, settings);
      const matchesArrears =
        arrearsFilter === "all" ||
        (arrearsFilter === "lunas" && info.arrears === 0) ||
        (arrearsFilter === "menunggak" && info.arrears > 0);
        
      const matchesGender =
        genderFilter === "all" ||
        member.gender.toLowerCase() === genderFilter;
        
      return matchesSearch && matchesArrears && matchesGender;
    });

    // ✅ Sort: inactive members always sink below active ones.
    // Within each status, members with arrears float to TOP (descending by arrears amount),
    // then alphabetically by name
    return filtered.sort((a, b) => {
      if (a.status !== b.status) return a.status === "aktif" ? -1 : 1;
      const arrearsA = calculateArrears(a, savingsMap[a.id] || [], settings).arrears;
      const arrearsB = calculateArrears(b, savingsMap[b.id] || [], settings).arrears;
      if (arrearsB !== arrearsA) return arrearsB - arrearsA; // highest arrears first
      return a.name.localeCompare(b.name, "id"); // then alphabetical
    });
  }, [members, savingsMap, searchTerm, arrearsFilter, genderFilter]);

  useEffect(() => {
    const loadMembersAndSavings = async () => {
      try {
        const [list, fetchedSettings, savingsByMember] = await Promise.all([
          memberDependencies.getMembersUseCase.execute(),
          loadSettingsAsync(),
          memberDependencies.getMemberLedgersUseCase.savingsByMember(),
        ]);

        const map: Record<string, MemberMonthlySaving[]> = {};
        for (const m of list) {
          map[m.id] = savingsByMember.get(m.id) ?? [];
        }
        
        setSettings(fetchedSettings);
        setSavingsMap(map);
        setMembers(list);
      } catch (e) {
        console.error("Failed to load initial data", e);
      } finally {
        setIsInitialLoading(false);
      }
    };
    void loadMembersAndSavings();
  }, []);

  const handleKtpScanChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setFeedbackState({
        message: "File harus berupa gambar KTP (jpg/png/webp).",
        isError: true,
      });
      return;
    }

    const maxBytes = 4 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFeedbackState({
        message: "Ukuran gambar KTP maksimal 4MB.",
        isError: true,
      });
      return;
    }

    setIsOcrLoading(true);
    setOcrProgress(0);
    setFeedbackState({
      message: "Menginisialisasi pemindaian OCR...",
      isError: false,
    });
    
    // Auto-fill the image URL directly from the uploaded file
    const fileReader = new FileReader();
    const imageUrlPromise = new Promise<string | null>((resolve) => {
      fileReader.onload = () => {
        resolve(typeof fileReader.result === "string" ? fileReader.result : null);
      };
      fileReader.readAsDataURL(file);
    });

    try {
      const imageUrl = await imageUrlPromise;
      let croppedPhotoUrl = imageUrl;
      if (imageUrl) {
        try {
          croppedPhotoUrl = await cropKtpPhoto(imageUrl);
        } catch (e) {
          console.error("Gagal meng-crop foto", e);
        }
      }

      setFeedbackState({
        message: "Menganalisis KTP dengan OCR.space...",
        isError: false,
      });

      if (!imageUrl) throw new Error("Gagal membaca gambar KTP.");
      const base64Data = imageUrl.split(",")[1];
      const scanResult = await memberDependencies.scanKtpUseCase.execute(base64Data);
      if (!scanResult.success) {
        setFeedbackState({ message: scanResult.message, isError: true });
        return;
      }
      setOcrProgress(100);

      // TEMP DEBUG: tampilkan teks mentah hasil OCR (hapus setelah debugging selesai)
      setDebugOcrText(scanResult.rawText);

      const parsedData = scanResult.identity;

      setKtpForm((prev) => ({
        ...prev,
        nik: parsedData.nik || prev.nik,
        name: parsedData.name || prev.name,
        birthPlace: parsedData.birthPlace || prev.birthPlace,
        birthDate: parsedData.birthDate || prev.birthDate,
        gender: (parsedData.gender as KtpFormState["gender"]) || prev.gender,
        address: parsedData.address || prev.address,
        bloodType: parsedData.bloodType || prev.bloodType,
        religion: parsedData.religion || prev.religion,
        maritalStatus: parsedData.maritalStatus || prev.maritalStatus,
        occupation: parsedData.occupation || prev.occupation,
        // Auto-fill photos with the cropped face scan if not already filled
        photoUrl: prev.photoUrl || croppedPhotoUrl,
      }));

      addAuditLog(
        "OCR_SCAN",
        `Berhasil mengekstrak data identitas KTP secara otomatis untuk calon anggota [${parsedData.name || "NAMA TIDAK TERBACA"}] via OCR Scanner.`,
        "success"
      );

      setFeedbackState({
        message: "Pemindaian KTP sukses! Data berhasil diisi otomatis. Silakan verifikasi kembali.",
        isError: false,
      });
    } catch (error) {
      console.error("OCR Scan Error:", error);
      setFeedbackState({
        message: "Gagal memindai KTP. Silakan isi form manual di bawah.",
        isError: true,
      });
    } finally {
      setIsOcrLoading(false);
      setOcrProgress(0);
    }
  };

  const handlePrincipalProofChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeedbackState({
        message: "File harus berupa gambar (jpg/png/webp).",
        isError: true,
      });
      return;
    }
    const maxBytes = 2 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFeedbackState({ message: "Ukuran bukti maksimal 2MB.", isError: true });
      return;
    }
    const fileReader = new FileReader();
    fileReader.onload = () => {
      const url =
        typeof fileReader.result === "string" ? fileReader.result : null;
      setKtpForm((prev) => ({ ...prev, principalProofUrl: url }));
      setFeedbackState(initialFeedbackState);
    };
    fileReader.readAsDataURL(file);
  };

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/")) {
      setFeedbackState({
        message: "File harus berupa gambar (jpg/png/webp).",
        isError: true,
      });
      return;
    }

    const maxBytes = 2 * 1024 * 1024;

    if (file.size > maxBytes) {
      setFeedbackState({
        message: "Ukuran foto maksimal 2MB.",
        isError: true,
      });
      return;
    }

    const fileReader = new FileReader();

    fileReader.onload = () => {
      const photoUrl =
        typeof fileReader.result === "string" ? fileReader.result : null;

      setKtpForm((previous) => ({
        ...previous,
        photoUrl,
      }));

      setFeedbackState(initialFeedbackState);
    };

    fileReader.readAsDataURL(file);
  };

  const openAddModal = () => {
    setFeedbackState(initialFeedbackState);
    setKtpForm(initialKtpFormState);
    setShowValidationErrors(false);
    setIsAddModalOpen(true);
  };

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setIsLoading(false);
    setShowValidationErrors(false);
  };

  const handleSubmitKtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedbackState(initialFeedbackState);

    // Validate fields
    const normalizedNik = ktpForm.nik.replace(/\D/g, "");
    const isNikInvalid = normalizedNik.length !== 16;
    const isNameInvalid = !ktpForm.name.trim();
    const isBirthPlaceInvalid = !ktpForm.birthPlace.trim();
    const isBirthDateInvalid = !ktpForm.birthDate.trim();
    const isGenderInvalid = !ktpForm.gender;
    const isAddressInvalid = !ktpForm.address.trim();
    const isReligionInvalid = !ktpForm.religion;
    const isMaritalStatusInvalid = !ktpForm.maritalStatus;
    const isOccupationInvalid = !ktpForm.occupation.trim();
    const isPhotoInvalid = !ktpForm.photoUrl;

    if (
      isNikInvalid ||
      isNameInvalid ||
      isBirthPlaceInvalid ||
      isBirthDateInvalid ||
      isGenderInvalid ||
      isAddressInvalid ||
      isReligionInvalid ||
      isMaritalStatusInvalid ||
      isOccupationInvalid ||
      isPhotoInvalid
    ) {
      setShowValidationErrors(true);
      setFeedbackState({
        message: "Harap isi semua kolom wajib dan unggah dokumen pendukung yang ditandai merah.",
        isError: true,
      });
      return;
    }

    setIsLoading(true);

    const result =
      await memberDependencies.addMemberByKtpUseCase.execute({
        ...ktpForm,
        // Safe type cast since gender is verified not to be ""
        gender: ktpForm.gender as "laki-laki" | "perempuan",
        // Bukti pokok diunggah = pokok langsung dicatat, sebesar nominal di Pengaturan.
        principalSavingAmount: ktpForm.principalProofUrl
          ? settings?.principalSavingAmount ?? defaultSettings.principalSavingAmount
          : undefined,
      });

    if (!result.success) {
      setFeedbackState({
        message: result.message,
        isError: true,
      });
      setIsLoading(false);
      return;
    }

    const initialSavings: MemberMonthlySaving[] = result.principalSaving ? [result.principalSaving] : [];

    setMembers((previousMembers) => [result.member, ...previousMembers]);
    setSavingsMap((prev) => ({
      ...prev,
      [result.member.id]: initialSavings,
    }));
    addAuditLog(
      "ADD_MEMBER",
      `Berhasil mendaftarkan anggota baru [${result.member.name}] dengan NIK ${result.member.nik} ke dalam database koperasi.`,
      "success"
    );
    setFeedbackState({
      message: `Data anggota KTP ${result.member.name} berhasil ditambahkan.`,
      isError: false,
    });
    setKtpForm(initialKtpFormState);
    setShowValidationErrors(false);
    setIsLoading(false);
    setIsAddModalOpen(false);
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-primary">
              Panel Anggota
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Kelola data anggota. Tambah anggota baru berdasarkan data KTP.
            </p>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-95"
          >
            Tambah Anggota (Data KTP)
          </button>
        </div>
      </div>

      {/* Search & Premium Filtering Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm animate-in fade-in duration-200">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          {/* Search bar */}
          <div className="relative flex-1 max-w-md">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Cari Anggota:</span>
            <div className="relative">
              <input
                type="text"
                placeholder="Cari berdasarkan nama atau NIK..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 pl-10 pr-10 py-2 rounded-xl text-sm outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition"
              />
              <svg className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 text-xs font-bold font-mono"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Filtering dropdowns/controls */}
          <div className="flex flex-wrap items-center gap-4">
            {/* Status Tunggakan Filter */}
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Status Tunggakan:</span>
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                {(["all", "lunas", "menunggak"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setArrearsFilter(opt)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase transition select-none ${
                      arrearsFilter === opt
                        ? "bg-white text-primary shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {opt === "all" ? "Semua" : opt === "lunas" ? "Lunas" : "Tunggak"}
                  </button>
                ))}
              </div>
            </div>

            {/* Gender Filter */}
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Jenis Kelamin:</span>
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                {(["all", "laki-laki", "perempuan"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setGenderFilter(opt)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase transition select-none ${
                      genderFilter === opt
                        ? "bg-white text-primary shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {opt === "all" ? "Semua" : opt === "laki-laki" ? "Pria" : "Wanita"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {isInitialLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm animate-in fade-in duration-200">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-50 border border-slate-100 text-primary mb-3 animate-pulse">
            <svg className="h-6 w-6 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </div>
          <h3 className="text-sm font-bold text-slate-800">Menyinkronkan Data...</h3>
          <p className="mt-1 text-xs text-slate-500">Mengkalkulasi akumulasi simpanan dan tunggakan anggota</p>
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm animate-in fade-in duration-200">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-50 border border-slate-100 text-slate-400 mb-3">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-sm font-bold text-slate-800">Tidak Ada Anggota Ditemukan</h3>
          <p className="mt-1 text-xs text-slate-500">Coba ubah kata kunci pencarian Anda atau sesuaikan filter status.</p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              setArrearsFilter("all");
              setGenderFilter("all");
            }}
            className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            Atur Ulang Semua Filter
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredMembers.map((member) => (
            <Link
              key={member.id}
              href={`/admin/input-data/${member.id}`}
              className="flex overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition hover:border-primary/30 hover:shadow-md min-h-[220px]"
            >
              {/* Left Column: Full User Photo */}
              <div className={`relative w-32 sm:w-36 bg-slate-100 flex-shrink-0 ${member.status === "aktif" ? "" : "grayscale"}`}>
                {member.photoUrl ? (
                  <Image
                    src={member.photoUrl}
                    alt={`Foto ${member.name}`}
                    fill
                    sizes="(max-width: 128px) 100vw, 128px"
                    className="object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-primary-soft text-2xl font-bold text-primary font-mono uppercase">
                    {member.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>

              {/* Right Column: Profile Details & Real-Time Status */}
              <div className="flex-1 p-4 flex flex-col justify-between min-w-0">
                <div>
                  <h3 className="text-base font-bold text-slate-800 truncate leading-snug">
                    {member.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 font-medium font-mono">NIK: {member.nik}</p>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">
                    TTL: {member.birthPlace}, {member.birthDate}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 font-semibold text-[10px] uppercase tracking-wide">
                    {member.gender}
                  </p>
                </div>

                {/* Status & Join Date */}
                <div className="mt-2.5 flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      member.status === "aktif" ? "bg-primary-soft text-primary" : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {member.status}
                  </span>
                  <span className="text-[10px] text-slate-400 font-bold font-mono">Join: {member.joinDate}</span>
                </div>

                {/* Arrears status */}
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-col gap-1">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Status Tunggakan Wajib:</span>
                  {(() => {
                    const sList = savingsMap[member.id] || [];
                    const info = calculateArrears(member, sList, settings);
                    if (info.arrears > 0) {
                      return (
                        <div className="bg-red-50 border border-red-100 rounded-xl p-2 flex flex-col">
                          <div className="flex items-center justify-between">
                            <span className="text-[9px] font-extrabold text-red-600 uppercase">Menunggak {info.monthsElapsed} Bulan</span>
                            <span className="text-xs font-extrabold text-red-600">{formatCurrency(info.arrears)}</span>
                          </div>
                          <span className="text-[8px] text-red-500 mt-0.5 font-medium leading-none">Target: {formatCurrency(info.target)} | Dibayar: {formatCurrency(info.paid)}</span>
                        </div>
                      );
                    } else {
                      return (
                        <div className="flex items-center pt-0.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-500 uppercase bg-emerald-50 px-2 py-1 rounded-md border border-emerald-100/50">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                            </svg>
                            Lunas Tanpa Tunggakan
                          </span>
                        </div>
                      );
                    }
                  })()}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {isAddModalOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl flex flex-col max-h-[90vh] overflow-hidden border border-slate-100">
            {/* Header Modal */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="text-lg font-bold text-slate-800">
                  Tambah Anggota Berdasarkan KTP
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lengkapi data identitas dan dokumen pendukung sesuai dengan KTP.
                </p>
              </div>
              <button
                type="button"
                onClick={closeAddModal}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Tutup
              </button>
            </div>

            {/* Form & Modal Content */}
            <form onSubmit={handleSubmitKtp} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-6 py-5">
                
                {/* Pindai KTP Banner / Dropzone */}
                <div className="mb-6 p-4 rounded-xl border border-dashed border-primary/50 bg-primary-soft/40 flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-primary text-white rounded-lg">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">Pindai KTP Otomatis (OCR)</h4>
                        <p className="text-[11px] text-slate-500">Unggah foto KTP Anda untuk mengisi formulir secara otomatis.</p>
                      </div>
                    </div>

                    <div className="relative w-full sm:w-auto">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleKtpScanChange}
                      disabled={isOcrLoading}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
                    />
                    <button
                      type="button"
                      disabled={isOcrLoading}
                      className="w-full sm:w-auto px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-lg hover:opacity-90 transition shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isOcrLoading ? (
                        <>
                          <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          <span>Memindai ({ocrProgress}%)</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                          </svg>
                          <span>Pindai Gambar KTP</span>
                        </>
                      )}
                    </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Hasil pemindaian OCR wajib diverifikasi ulang sebelum disimpan.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  
                  {/* Kolom Kiri: Identitas Diri */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-primary border-b border-slate-100 pb-1.5">
                      Identitas Diri
                    </h4>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-medium text-slate-700">NIK</span>
                      <input
                        type="text"
                        value={ktpForm.nik}
                        onChange={(event) =>
                          setKtpForm((previous) => ({
                            ...previous,
                            nik: event.target.value,
                          }))
                        }
                        placeholder="Masukkan 16 digit NIK"
                        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
                          showValidationErrors && ktpForm.nik.replace(/\D/g, "").length !== 16
                            ? "border-red-500 focus:border-red-500 bg-red-50/20"
                            : "border-slate-300 focus:border-primary bg-white"
                        }`}
                      />
                    </label>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-medium text-slate-700">Nama (Sesuai KTP)</span>
                      <input
                        type="text"
                        value={ktpForm.name}
                        onChange={(event) =>
                          setKtpForm((previous) => ({
                            ...previous,
                            name: event.target.value,
                          }))
                        }
                        placeholder="Masukkan nama lengkap"
                        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
                          showValidationErrors && !ktpForm.name.trim()
                            ? "border-red-500 focus:border-red-500 bg-red-50/20"
                            : "border-slate-300 focus:border-primary bg-white"
                        }`}
                      />
                    </label>

                    <div className="grid gap-3 grid-cols-2">
                      <label className="block space-y-1.5 text-sm">
                        <span className="font-medium text-slate-700">Tempat Lahir</span>
                        <input
                          type="text"
                          value={ktpForm.birthPlace}
                          onChange={(event) =>
                            setKtpForm((previous) => ({
                              ...previous,
                              birthPlace: event.target.value,
                            }))
                          }
                          placeholder="Contoh: Cirebon"
                          className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
                            showValidationErrors && !ktpForm.birthPlace.trim()
                              ? "border-red-500 focus:border-red-500 bg-red-50/20"
                              : "border-slate-300 focus:border-primary bg-white"
                          }`}
                        />
                      </label>

                      <label className="block space-y-1.5 text-sm">
                        <span className="font-medium text-slate-700">Tanggal Lahir</span>
                        <input
                          type="date"
                          value={ktpForm.birthDate}
                          onChange={(event) =>
                            setKtpForm((previous) => ({
                              ...previous,
                              birthDate: event.target.value,
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
                            showValidationErrors && !ktpForm.birthDate.trim()
                              ? "border-red-500 focus:border-red-500 bg-red-50/20"
                              : "border-slate-300 focus:border-primary bg-white"
                          }`}
                        />
                      </label>
                    </div>

                    <div className="grid gap-3 grid-cols-2">
                      <label className="block space-y-1.5 text-sm">
                        <span className="font-medium text-slate-700">Jenis Kelamin</span>
                        <select
                          value={ktpForm.gender}
                          onChange={(event) =>
                            setKtpForm((previous) => ({
                              ...previous,
                              gender: event.target.value as "laki-laki" | "perempuan" | "",
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition bg-white ${
                            showValidationErrors && !ktpForm.gender
                              ? "border-red-500 focus:border-red-500 bg-red-50/20"
                              : "border-slate-300 focus:border-primary"
                          }`}
                        >
                          <option value="">-- Pilih Jenis Kelamin --</option>
                          <option value="laki-laki">Laki-laki</option>
                          <option value="perempuan">Perempuan</option>
                        </select>
                      </label>

                      <label className="block space-y-1.5 text-sm">
                        <span className="font-medium text-slate-700">Nomor HP</span>
                        <input
                          type="tel"
                          value={ktpForm.phone}
                          onChange={(event) =>
                            setKtpForm((previous) => ({
                              ...previous,
                              phone: event.target.value,
                            }))
                          }
                          placeholder="Contoh: 081234567890"
                          className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
                            showValidationErrors && !ktpForm.phone.trim()
                              ? "border-red-500 focus:border-red-500 bg-red-50/20"
                              : "border-slate-300 focus:border-primary bg-white"
                          }`}
                        />
                      </label>
                    </div>

                    <label className="block space-y-1.5 text-sm">
                      <span className="font-medium text-slate-700">Alamat (Sesuai KTP)</span>
                      <textarea
                        value={ktpForm.address}
                        onChange={(event) =>
                          setKtpForm((previous) => ({
                            ...previous,
                            address: event.target.value,
                          }))
                        }
                        rows={2}
                        placeholder="Masukkan alamat lengkap sesuai KTP"
                        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition resize-none ${
                          showValidationErrors && !ktpForm.address.trim()
                            ? "border-red-500 focus:border-red-500 bg-red-50/20"
                            : "border-slate-300 focus:border-primary bg-white"
                        }`}
                      />
                    </label>
                  </div>

                  {/* Kolom Kanan: Data KTP Tambahan & Dokumen Pendukung */}
                  <div className="space-y-5">
                    
                    {/* Bagian: Data Tambahan KTP */}
                    <div className="space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-primary border-b border-slate-100 pb-1.5">
                        Data Tambahan KTP
                      </h4>

                      <div className="grid gap-3 grid-cols-2">
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-medium text-slate-700">Gol. Darah</span>
                          <select
                            value={ktpForm.bloodType}
                            onChange={(event) =>
                              setKtpForm((previous) => ({
                                ...previous,
                                bloodType: event.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary transition bg-white"
                          >
                            <option value="-">-</option>
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="AB">AB</option>
                            <option value="O">O</option>
                          </select>
                        </label>

                        <label className="block space-y-1.5 text-sm">
                          <span className="font-medium text-slate-700">Agama</span>
                          <select
                            value={ktpForm.religion}
                            onChange={(event) =>
                              setKtpForm((previous) => ({
                                ...previous,
                                religion: event.target.value,
                              }))
                            }
                            className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition bg-white ${
                              showValidationErrors && !ktpForm.religion
                                ? "border-red-500 focus:border-red-500 bg-red-50/20"
                                : "border-slate-300 focus:border-primary"
                            }`}
                          >
                            <option value="">-- Pilih Agama --</option>
                            <option value="Islam">Islam</option>
                            <option value="Kristen">Kristen</option>
                            <option value="Katolik">Katolik</option>
                            <option value="Hindu">Hindu</option>
                            <option value="Buddha">Buddha</option>
                            <option value="Khonghucu">Khonghucu</option>
                            <option value="Lainnya">Lainnya</option>
                          </select>
                        </label>
                      </div>

                      <div className="grid gap-3 grid-cols-2">
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-medium text-slate-700">Status Pernikahan</span>
                          <select
                            value={ktpForm.maritalStatus}
                            onChange={(event) =>
                              setKtpForm((previous) => ({
                                ...previous,
                                maritalStatus: event.target.value,
                              }))
                            }
                            className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition bg-white ${
                              showValidationErrors && !ktpForm.maritalStatus
                                ? "border-red-500 focus:border-red-500 bg-red-50/20"
                                : "border-slate-300 focus:border-primary"
                            }`}
                          >
                            <option value="">-- Pilih Status --</option>
                            <option value="Belum Kawin">Belum Kawin</option>
                            <option value="Kawin">Kawin</option>
                            <option value="Cerai Hidup">Cerai Hidup</option>
                            <option value="Cerai Mati">Cerai Mati</option>
                          </select>
                        </label>

                        <label className="block space-y-1.5 text-sm">
                          <span className="font-medium text-slate-700">Pekerjaan</span>
                          <input
                            type="text"
                            value={ktpForm.occupation}
                            onChange={(event) =>
                              setKtpForm((previous) => ({
                                ...previous,
                                occupation: event.target.value,
                              }))
                            }
                            placeholder="Contoh: PNS, Wiraswasta"
                            className={`w-full rounded-xl border px-3 py-2 text-sm outline-none transition ${
                              showValidationErrors && !ktpForm.occupation.trim()
                                ? "border-red-500 focus:border-red-500 bg-red-50/20"
                                : "border-slate-300 focus:border-primary bg-white"
                            }`}
                          />
                        </label>
                      </div>
                    </div>

                    {/* Bagian: Dokumen Pendukung */}
                    <div className="space-y-4 pt-1">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-primary border-b border-slate-100 pb-1.5">
                        Dokumen Pendukung
                      </h4>

                      <div className={`rounded-xl border p-4 space-y-3 transition ${
                        showValidationErrors && !ktpForm.photoUrl
                          ? "border-red-500 bg-red-50/20"
                          : "border-slate-200 bg-slate-50/50"
                      }`}>
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-semibold text-slate-700">Foto Anggota</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handlePhotoChange}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-semibold file:text-primary-foreground cursor-pointer"
                          />
                          <p className="text-[11px] text-slate-500">
                            Format: JPG/PNG/WEBP, maksimal 2MB.
                          </p>
                        </label>
                        
                        {ktpForm.photoUrl ? (
                          <div className="relative inline-block mt-1">
                            <Image
                              src={ktpForm.photoUrl}
                              alt="Preview foto anggota"
                              width={112}
                              height={112}
                              className="h-24 w-24 rounded-xl object-cover border border-slate-200 shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setKtpForm((prev) => ({ ...prev, photoUrl: null }))}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-1 text-[10px] hover:bg-red-600 shadow-sm leading-none w-5 h-5 flex items-center justify-center cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[11px] text-slate-400">
                            Belum ada foto
                          </div>
                        )}
                      </div>

                      <div className={`rounded-xl border p-4 space-y-3 transition ${
                        showValidationErrors && !ktpForm.principalProofUrl
                          ? "border-red-500 bg-red-50/20"
                          : "border-slate-200 bg-slate-50/50"
                      }`}>
                        <label className="block space-y-1.5 text-sm">
                          <span className="font-semibold text-slate-700">
                            Bukti Simpanan Pokok
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handlePrincipalProofChange}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-semibold file:text-primary-foreground cursor-pointer"
                          />
                          <p className="text-[11px] text-slate-500">
                            Format: JPG/PNG/WEBP, maksimal 2MB.
                          </p>
                        </label>

                        {ktpForm.principalProofUrl ? (
                          <div className="relative inline-block mt-1">
                            <Image
                              src={ktpForm.principalProofUrl}
                              alt="Preview bukti simpanan pokok"
                              width={112}
                              height={112}
                              className="h-24 w-24 rounded-xl object-cover border border-slate-200 shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setKtpForm((prev) => ({ ...prev, principalProofUrl: null }))}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-1 text-[10px] hover:bg-red-600 shadow-sm leading-none w-5 h-5 flex items-center justify-center cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[11px] text-slate-400">
                            Belum ada bukti
                          </div>
                        )}
                      </div>
                    </div>

                  </div>

                </div>
              </div>

              {/* Footer Modal */}
              <div className="border-t border-slate-100 px-6 py-4 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex-1">
                  {feedbackState.message ? (
                    <p
                      className={`text-sm font-semibold ${feedbackState.isError ? "text-red-600" : "text-emerald-600"}`}
                    >
                      {feedbackState.message}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center justify-end gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={closeAddModal}
                    className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full sm:w-auto rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 transition cursor-pointer"
                  >
                    {isLoading ? "Menyimpan..." : "Simpan Data KTP"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* TEMP DEBUG: popup teks mentah hasil OCR, hapus setelah debugging selesai */}
      {ENABLE_OCR_DEBUG_VIEW && debugOcrText !== null ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-100 flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-800">[DEBUG] Teks Mentah Hasil OCR</h3>
              <button
                type="button"
                onClick={() => setDebugOcrText(null)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <textarea
              readOnly
              value={debugOcrText}
              className="flex-1 w-full resize-none px-5 py-3 text-xs font-mono outline-none"
              rows={16}
            />
            <div className="px-5 py-3 border-t border-slate-100">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(debugOcrText);
                    setFeedbackState({ message: "Teks OCR disalin ke clipboard.", isError: false });
                  } catch (e) {
                    console.error("Gagal menyalin ke clipboard", e);
                  }
                }}
                className="w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                Copy ke Clipboard
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
