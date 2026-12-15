"use client";

import Link from "next/link";
import Image from "next/image";
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { addAuditLog } from "@/src/features/audit-log/infrastructure/audit-logger";
import { SectionCard } from "@/src/shared/widgets/section-card";
import { PermissionGate } from "@/src/features/auth/presentation/permission-gate";
import { useRole } from "@/src/features/auth/presentation/role-context";
import { StatusBadge } from "@/src/shared/widgets/status-badge";
import type { Member } from "../domain/member";
import type { MemberMonthlySaving } from "../domain/member-monthly-saving";
import type { MemberInvestment } from "../domain/member-investment";
import type { MemberServiceContribution } from "../domain/member-service-contribution";
import { memberDependencies } from "../infrastructure/member-dependencies";
import { defaultSettings, loadSettingsAsync } from "@/src/actions/settings-actions";
import type { KopdesSettings } from "@/src/features/settings/domain/settings";
import { formatCurrency, formatDate, formatPeriod, formatSignatoryName } from "@/src/utils/formatters";
import { calculateArrears, calculateMemberRefund, totalPrincipalSavingPaid } from "../domain/member-services";

type MemberDetailPageProps = {
  memberId: string;
};

type FormState = {
  period: string;
  requiredSaving: string;
  voluntarySaving: string;
};

type InvestmentFormState = {
  period: string;
  amount: string;
};

type FeedbackState = {
  message: string;
  isError: boolean;
};

const currentPeriod = (): string => {
  const currentDate = new Date();
  const year = currentDate.getFullYear();
  const month = String(currentDate.getMonth() + 1).padStart(2, "0");

  return `${year}-${month}`;
};

const parsePositiveNumber = (value: string): number => {
  if (!value.trim()) {
    return 0;
  }
  const numericString = value.replace(/\D/g, "");
  return Math.max(0, Number(numericString));
};

const formatInputCurrency = (value: string) => {
  const numericString = value.replace(/\D/g, "");
  if (!numericString) return "";
  return new Intl.NumberFormat("id-ID").format(parseInt(numericString, 10));
};

// Indonesian Terbilang Word Generation Helpers (highly valued in Indonesian academic thesis)
const toTerbilang = (n: number): string => {
  const bilangan = [
    "",
    "Satu",
    "Dua",
    "Tiga",
    "Empat",
    "Lima",
    "Enam",
    "Tujuh",
    "Delapan",
    "Sembilan",
    "Sepuluh",
    "Sebelas"
  ];
  
  if (n < 12) {
    return bilangan[n];
  } else if (n < 20) {
    return toTerbilang(n - 10) + " Belas";
  } else if (n < 100) {
    return toTerbilang(Math.floor(n / 10)) + " Puluh " + toTerbilang(n % 10);
  } else if (n < 200) {
    return "Seratus " + toTerbilang(n - 100);
  } else if (n < 1000) {
    return toTerbilang(Math.floor(n / 100)) + " Ratus " + toTerbilang(n % 100);
  } else if (n < 2000) {
    return "Seribu " + toTerbilang(n - 1000);
  } else if (n < 1000000) {
    return toTerbilang(Math.floor(n / 1000)) + " Ribu " + toTerbilang(n % 1000);
  } else if (n < 1000000000) {
    return toTerbilang(Math.floor(n / 1000000)) + " Juta " + toTerbilang(n % 1000000);
  }
  return "";
};

const getTerbilangRupiah = (amount: number): string => {
  if (amount === 0) return "Nol Rupiah";
  const result = toTerbilang(amount).trim();
  return result.charAt(0).toUpperCase() + result.slice(1) + " Rupiah";
};

export function MemberDetailPage({ memberId }: MemberDetailPageProps) {
  const { can } = useRole();
  const [member, setMember] = useState<Member | null>(null);
  const [monthlySavings, setMonthlySavings] = useState<MemberMonthlySaving[]>(
    [],
  );
  const [investments, setInvestments] = useState<MemberInvestment[]>([]);
  const [serviceContributions, setServiceContributions] = useState<MemberServiceContribution[]>([]);
  const [settings, setSettings] = useState<KopdesSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formState, setFormState] = useState<FormState>({
    period: currentPeriod(),
    requiredSaving: "",
    voluntarySaving: "",
  });
  const [feedbackState, setFeedbackState] = useState<FeedbackState>({
    message: "",
    isError: false,
  });
  const [investmentForm, setInvestmentForm] = useState<InvestmentFormState>({
    period: new Date().getFullYear().toString(),
    amount: "",
  });
  const [isSavingInvestment, setIsSavingInvestment] = useState(false);
  const [isArrearsOpen, setIsArrearsOpen] = useState(false);
  const [serviceForm, setServiceForm] = useState<InvestmentFormState>({
    period: new Date().getFullYear().toString(),
    amount: "",
  });
  const [isSavingService, setIsSavingService] = useState(false);
  const [serviceFeedback, setServiceFeedback] = useState<FeedbackState>({
    message: "",
    isError: false,
  });
  const [investmentFeedback, setInvestmentFeedback] = useState<FeedbackState>({
    message: "",
    isError: false,
  });
  const [principalProofUrl, setPrincipalProofUrl] = useState<string | null>(
    null,
  );
  const [principalProofName, setPrincipalProofName] = useState<string>("");
  
  // State for active document printing pratinjau (modal) and browser print template
  const [activePrintJob, setActivePrintJob] = useState<{
    type: "receipt" | "liquidation" | "mutasi" | "kartu";
    data: any;
  } | null>(null);

  // State for status change confirmation dialog
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [deactivationReason, setDeactivationReason] = useState("");
  const [hasPrintedLiquidation, setHasPrintedLiquidation] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<FeedbackState>({
    message: "",
    isError: false,
  });

  // State for Edit Profile
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editProfileForm, setEditProfileForm] = useState<Partial<Member>>({});
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<FeedbackState>({ message: "", isError: false });
  
  // Checking Pokok Status
  const hasPaidPokok = useMemo(() => {
    return monthlySavings.some((s) => s.period === "POKOK");
  }, [monthlySavings]);

  const totalThisInput = useMemo(() => {
    const requiredSaving = parsePositiveNumber(formState.requiredSaving);
    const voluntarySaving = parsePositiveNumber(formState.voluntarySaving);

    return requiredSaving + voluntarySaving;
  }, [formState.requiredSaving, formState.voluntarySaving]);

  const totalRecap = useMemo(() => {
    return monthlySavings.reduce((total, item) => total + item.totalSaving, 0);
  }, [monthlySavings]);

  const arrearsInfo = useMemo(() => {
    if (!member) {
      return { monthsElapsed: 0, target: 0, paid: 0, arrears: 0, paidThroughPeriod: null, arrearsSincePeriod: null };
    }
    return calculateArrears(member, monthlySavings, settings);
  }, [member, monthlySavings, settings]);

  // Nominal pokok untuk pembayaran baru (dari Pengaturan), dan pokok yang sudah
  // benar-benar tercatat untuk anggota ini (dipakai di saldo & dokumen cetak).
  const principalSavingTarget = settings?.principalSavingAmount ?? defaultSettings.principalSavingAmount;
  const principalSavingPaid = useMemo(() => totalPrincipalSavingPaid(monthlySavings), [monthlySavings]);

  // Identitas kop surat dokumen cetak, diambil dari Pengaturan.
  const coopName = settings?.cooperativeName || defaultSettings.cooperativeName;
  const coopAddress = settings?.address || defaultSettings.address;
  const coopLegal = settings?.legalNumber || defaultSettings.legalNumber;
  // Penanda tangan dokumen cetak diambil dari Pengaturan, sama seperti Laporan Tahunan.
  const treasurerName = formatSignatoryName(settings?.treasurerName);
  const chairmanName = formatSignatoryName(settings?.chairmanName);

  useEffect(() => {
    return () => {
      if (principalProofUrl) {
        URL.revokeObjectURL(principalProofUrl);
      }
    };
  }, [principalProofUrl]);

  useEffect(() => {
    const loadMemberDetail = async () => {
      try {
        const [memberResult, savingsResult, settingsResult, investmentsResult, servicesResult] = await Promise.all([
          memberDependencies.getMemberByIdUseCase.execute(memberId),
          memberDependencies.getMemberMonthlySavingsUseCase.execute(memberId),
          loadSettingsAsync(),
          memberDependencies.getMemberInvestmentsUseCase.execute(memberId),
          memberDependencies.getMemberServiceContributionsUseCase.execute(memberId),
        ]);

        setMember(memberResult);
        setMonthlySavings(savingsResult);
        setSettings(settingsResult);
        setInvestments(investmentsResult);
        setServiceContributions(servicesResult);
      } catch (e) {
        console.error("Failed to fetch member details or settings", e);
      } finally {
        setIsLoading(false);
      }
    };

    void loadMemberDetail();
  }, [memberId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setFeedbackState({ message: "", isError: false });

    const requiredSaving = parsePositiveNumber(formState.requiredSaving);
    const voluntarySaving = parsePositiveNumber(formState.voluntarySaving);

    const result =
      await memberDependencies.addMemberMonthlySavingUseCase.execute({
        memberId,
        period: formState.period,
        requiredSaving,
        voluntarySaving,
      });

    if (!result.success) {
      setFeedbackState({ message: result.message, isError: true });
      setIsSaving(false);
      return;
    }

    const latestSavings =
      await memberDependencies.getMemberMonthlySavingsUseCase.execute(memberId);

    setMonthlySavings(latestSavings);
    setFormState((previous) => ({
      ...previous,
      requiredSaving: "",
      voluntarySaving: "",
    }));
    setFeedbackState({
      message: `Simpanan periode ${result.saving.period} berhasil disimpan.`,
      isError: false,
    });
    setIsSaving(false);
  };

  const handleSubmitInvestment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSavingInvestment(true);
    setInvestmentFeedback({ message: "", isError: false });

    const amount = parsePositiveNumber(investmentForm.amount);

    const result = await memberDependencies.addMemberInvestmentUseCase.execute({
      memberId,
      period: investmentForm.period,
      amount,
    });

    if (!result.success) {
      setInvestmentFeedback({ message: result.message, isError: true });
      setIsSavingInvestment(false);
      return;
    }

    const latestInvestments =
      await memberDependencies.getMemberInvestmentsUseCase.execute(memberId);

    setInvestments(latestInvestments);
    addAuditLog(
      "INVESTMENT_ADD",
      `Investasi tahun buku ${result.investment.period} sebesar ${formatCurrency(result.investment.amount)} dicatat untuk anggota [${member?.name || "Tidak Diketahui"}] dengan ID ${memberId}.`,
      "success",
    );
    setInvestmentForm((previous) => ({ ...previous, amount: "" }));
    setInvestmentFeedback({
      message: `Investasi tahun buku ${result.investment.period} berhasil disimpan.`,
      isError: false,
    });
    setIsSavingInvestment(false);
  };

  const handleSubmitServiceContribution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSavingService(true);
    setServiceFeedback({ message: "", isError: false });

    const amount = parsePositiveNumber(serviceForm.amount);

    const result = await memberDependencies.addMemberServiceContributionUseCase.execute({
      memberId,
      period: serviceForm.period,
      amount,
    });

    if (!result.success) {
      setServiceFeedback({ message: result.message, isError: true });
      setIsSavingService(false);
      return;
    }

    const latestContributions =
      await memberDependencies.getMemberServiceContributionsUseCase.execute(memberId);

    setServiceContributions(latestContributions);
    addAuditLog(
      "SAVING_INPUT",
      `Partisipasi jasa transaksi tahun buku ${result.contribution.period} sebesar ${formatCurrency(result.contribution.amount)} dicatat untuk anggota [${member?.name || "Tidak Diketahui"}] dengan ID ${memberId}.`,
      "success",
    );
    setServiceForm((previous) => ({ ...previous, amount: "" }));
    setServiceFeedback({
      message: `Partisipasi jasa tahun buku ${result.contribution.period} berhasil disimpan.`,
      isError: false,
    });
    setIsSavingService(false);
  };

  const handlePrincipalProofChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    if (principalProofUrl) {
      URL.revokeObjectURL(principalProofUrl);
    }

    const nextUrl = URL.createObjectURL(file);
    setPrincipalProofUrl(nextUrl);
    setPrincipalProofName(file.name);
  };

  const handleProfilePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setProfileFeedback({
        message: "File harus berupa gambar (jpg/png/webp).",
        isError: true,
      });
      return;
    }

    const maxBytes = 2 * 1024 * 1024;
    if (file.size > maxBytes) {
      setProfileFeedback({
        message: "Ukuran foto profil maksimal 2MB.",
        isError: true,
      });
      return;
    }

    const fileReader = new FileReader();
    fileReader.onload = async () => {
      const photoUrl = typeof fileReader.result === "string" ? fileReader.result : null;
      if (!photoUrl) return;

      const result = await memberDependencies.updateMemberPhotoUseCase.execute(memberId, photoUrl);
      if (result.success) {
        setMember((prev) => prev ? { ...prev, photoUrl } : null);
        addAuditLog(
          "MEMBER_EDIT",
          `Berhasil memperbarui foto profil untuk anggota [${member?.name || "Anggota"}] dengan ID ${memberId}.`,
          "success"
        );
        setProfileFeedback({
          message: "Foto profil berhasil diperbarui!",
          isError: false,
        });
      } else {
        setProfileFeedback({
          message: result.message,
          isError: true,
        });
      }
    };
    fileReader.readAsDataURL(file);
  };

  // Handler: toggle member aktif <-> nonaktif with audit log
  const handleStatusToggle = async () => {
    if (!member) return;
    setIsUpdatingStatus(true);
    const nextStatus = member.status === "aktif" ? "nonaktif" : "aktif";
    const result = await memberDependencies.updateMemberStatusUseCase.execute(
      memberId,
      nextStatus,
    );

    if (result.success) {
      setMember((prev) => prev ? { ...prev, status: nextStatus } : null);
      
      const logMessage = nextStatus === "nonaktif"
        ? `Anggota [${member.name}] dengan ID ${memberId} telah dinonaktifkan. Alasan: ${deactivationReason || "Tidak ada alasan spesifik"}`
        : `Anggota [${member.name}] dengan ID ${memberId} telah diaktifkan kembali.`;

      addAuditLog(
        nextStatus === "nonaktif" ? "MEMBER_DEACTIVATE" : "MEMBER_REACTIVATE",
        logMessage,
        nextStatus === "nonaktif" ? "warning" : "success",
      );
      setStatusFeedback({ message: result.message, isError: false });
    } else {
      setStatusFeedback({ message: result.message, isError: true });
    }

    setShowStatusConfirm(false);
    setIsUpdatingStatus(false);
  };

  const handleSaveProfile = async () => {
    setIsSavingProfile(true);
    setProfileFeedback({ message: "", isError: false });
    
    try {
      const result = await memberDependencies.updateMemberProfileUseCase.execute(memberId, editProfileForm);
      if (result.success) {
        setMember((prev) => prev ? { ...prev, ...editProfileForm } : null);
        const updatedName = editProfileForm.name || member?.name || "Tidak Diketahui";
        addAuditLog("MEMBER_EDIT", `Berhasil memperbarui detail profil untuk anggota [${updatedName}] dengan ID ${memberId}`, "success");
        setProfileFeedback({ message: result.message, isError: false });
        setTimeout(() => setIsEditingProfile(false), 1500);
      } else {
        setProfileFeedback({ message: result.message, isError: true });
      }
    } catch (e: any) {
      setProfileFeedback({ message: e.message || "Gagal menyimpan profil", isError: true });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSavePokok = async () => {
    if (hasPaidPokok) return;
    try {
      const result = await memberDependencies.addMemberMonthlySavingUseCase.execute({
        memberId,
        period: "POKOK",
        requiredSaving: principalSavingTarget,
        voluntarySaving: 0,
      });

      if (result.success) {
        const latestSavings = await memberDependencies.getMemberMonthlySavingsUseCase.execute(memberId);
        setMonthlySavings(latestSavings);
        addAuditLog("SAVING_ADD", `Pembayaran Simpanan Pokok sebesar ${formatCurrency(principalSavingTarget)} divalidasi untuk anggota [${member?.name || "Tidak Diketahui"}] dengan ID ${memberId}`, "success");
        setFeedbackState({ message: "Simpanan Pokok berhasil divalidasi!", isError: false });
      } else {
        setFeedbackState({ message: result.message, isError: true });
      }
    } catch (e: any) {
      setFeedbackState({ message: e.message || "Gagal memvalidasi pokok", isError: true });
    }
  };

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <p className="text-sm text-slate-500">Memuat detail anggota...</p>
      </section>
    );
  }

  if (!member) {
    return (
      <section className="space-y-4">
        <SectionCard
          title="Detail Input Anggota"
          description="Data anggota tidak ditemukan."
        >
          <div />
        </SectionCard>

        <Link
          href="/admin/input-data"
          className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Kembali ke Panel Anggota
        </Link>
      </section>
    );
  }

  // Hak pengembalian dana (simulasi likuidasi), aturannya di domain.
  const {
    wajib: totalWajib,
    sukarela: totalSukarela,
    investasi: totalInvestasi,
    totalRefundable,
    netRefund: netRefundAmount,
  } = calculateMemberRefund(monthlySavings, investments, arrearsInfo.arrears);

  return (
    <>
      {/* Standard Interactive Page Layout - hidden when actual browser printing occurs */}
      <div className="space-y-6 print:hidden">
        <SectionCard
          title="Detail Input Anggota & Simpanan Pokok"
          description="Kelola data anggota dan validasi simpanan pokok dalam satu tempat."
          collapsible
        >
          <div className="grid gap-6 md:grid-cols-[176px_1fr] items-start">
            <div className="flex flex-col items-center gap-3">
              <div className="relative w-40 sm:w-44 aspect-[3/4] bg-slate-100 rounded-2xl overflow-hidden shadow-sm border border-slate-200">
                {member.photoUrl ? (
                  <Image
                    src={member.photoUrl}
                    alt={`Foto ${member.name}`}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-primary-soft text-4xl font-semibold text-primary font-mono uppercase">
                    {member.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
              
              {can("kelola_anggota") && (
              <label className="cursor-pointer relative mt-1 select-none">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleProfilePhotoChange}
                  className="hidden"
                />
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 shadow-sm hover:bg-slate-50 transition cursor-pointer">
                  <svg className="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  {member.photoUrl ? "Ganti Foto" : "Unggah Foto"}
                </span>
              </label>
              )}

              {can("cetak_kartu") && (
              <button
                type="button"
                onClick={() => setActivePrintJob({ type: "kartu", data: member })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary shadow-sm hover:bg-primary/10 transition cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                </svg>
                Cetak Kartu Anggota
              </button>
              )}
            </div>

            <div className="flex-1 space-y-4">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <h3 className="font-semibold text-slate-800">Informasi Pribadi</h3>
                {!can("kelola_anggota") ? null : !isEditingProfile ? (
                  <button 
                    onClick={() => {
                      setEditProfileForm(member);
                      setIsEditingProfile(true);
                    }}
                    className="text-xs font-bold text-primary bg-primary-soft px-3 py-1.5 rounded-lg hover:bg-primary/20 transition cursor-pointer"
                  >
                    Edit Profil
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button 
                      onClick={() => setIsEditingProfile(false)}
                      className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg hover:bg-slate-200 transition cursor-pointer"
                    >
                      Batal
                    </button>
                    <button 
                      onClick={handleSaveProfile}
                      disabled={isSavingProfile}
                      className="text-xs font-bold text-white bg-primary px-3 py-1.5 rounded-lg hover:bg-primary/90 transition disabled:opacity-50 cursor-pointer"
                    >
                      {isSavingProfile ? "Menyimpan..." : "Simpan"}
                    </button>
                  </div>
                )}
              </div>
              
              {profileFeedback.message && (
                <div className={`p-2.5 rounded-lg text-xs font-medium border ${profileFeedback.isError ? "bg-red-50 text-red-600 border-red-200" : "bg-emerald-50 text-emerald-600 border-emerald-200"}`}>
                  {profileFeedback.message}
                </div>
              )}

              {isEditingProfile ? (
                <div className="grid gap-4 text-sm text-slate-700 sm:grid-cols-2">
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">Nama</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.name || ""} onChange={e => setEditProfileForm({...editProfileForm, name: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">NIK</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.nik || ""} onChange={e => setEditProfileForm({...editProfileForm, nik: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">No. HP</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.phone || ""} onChange={e => setEditProfileForm({...editProfileForm, phone: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">Tanggal Lahir</p>
                    <input type="date" className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.birthDate || ""} onChange={e => setEditProfileForm({...editProfileForm, birthDate: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">Golongan Darah</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.bloodType || ""} onChange={e => setEditProfileForm({...editProfileForm, bloodType: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">Agama</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.religion || ""} onChange={e => setEditProfileForm({...editProfileForm, religion: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">Status Perkawinan</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.maritalStatus || ""} onChange={e => setEditProfileForm({...editProfileForm, maritalStatus: e.target.value})} />
                  </div>
                  <div>
                    <p className="text-slate-500 mb-1 text-xs">Pekerjaan</p>
                    <input className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" value={editProfileForm.occupation || ""} onChange={e => setEditProfileForm({...editProfileForm, occupation: e.target.value})} />
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-slate-500 mb-1 text-xs">Alamat</p>
                    <textarea className="w-full border border-slate-300 rounded-xl px-3 py-1.5 outline-none focus:border-primary focus:ring-1 focus:ring-primary" rows={2} value={editProfileForm.address || ""} onChange={e => setEditProfileForm({...editProfileForm, address: e.target.value})} />
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
                  <div>
                    <p className="text-slate-500 text-xs">Nama</p>
                    <p className="font-medium">{member.name}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">NIK</p>
                    <p className="font-medium">{member.nik}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">No. HP</p>
                    <p className="font-medium">{member.phone}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Tanggal Bergabung</p>
                    <p className="font-medium">{member.joinDate}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Golongan Darah</p>
                    <p className="font-medium">{member.bloodType || "-"}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Agama</p>
                    <p className="font-medium">{member.religion || "-"}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Status Perkawinan</p>
                    <p className="font-medium">{member.maritalStatus || "-"}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Pekerjaan</p>
                    <p className="font-medium">{member.occupation || "-"}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-slate-500 text-xs">Alamat</p>
                    <p className="font-medium">{member.address}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-6">
            <h3 className="mb-2 text-base font-semibold text-primary">
              Simpanan Pokok
            </h3>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge
                  label={hasPaidPokok ? "LUNAS" : "BELUM LUNAS"}
                  tone={hasPaidPokok ? "success" : "danger"}
                />
                <p className="text-sm text-slate-600">
                  Nominal simpanan pokok ditetapkan:{" "}
                  <span className="font-bold">{formatCurrency(hasPaidPokok ? principalSavingPaid : principalSavingTarget)}</span>
                </p>
              </div>

              {!hasPaidPokok && (
                <PermissionGate permission="transaksi_simpanan">
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-800">Tindakan Validasi</h4>
                    <p className="text-xs text-slate-600 mt-1">Klik tombol di samping untuk mencatat setoran Simpanan Pokok sebesar {formatCurrency(principalSavingTarget)} ke dalam buku kas koperasi.</p>
                  </div>
                  <button
                    onClick={handleSavePokok}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 cursor-pointer"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Bayar & Validasi
                  </button>
                </div>
                </PermissionGate>
              )}

              {/* Opsional: File upload untuk bukti fisik (Hanya UI) */}
              <PermissionGate permission="transaksi_simpanan">
              <label className="block space-y-2 text-sm mt-4">
                <span className="font-medium text-slate-700">
                  Bukti Fisik Simpanan Pokok (Opsional)
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePrincipalProofChange}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary-foreground"
                />
                <p className="text-xs text-slate-500">
                  Format: JPG/PNG/WEBP, maksimal 2MB. (Hanya untuk arsip visual)
                </p>
              </label>
              </PermissionGate>

              {principalProofUrl ? (
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="mb-2 text-xs text-slate-500">
                    Preview bukti: {principalProofName}
                  </p>
                  <Image
                    src={principalProofUrl}
                    alt="Bukti validasi simpanan pokok"
                    width={160}
                    height={160}
                    className="h-40 w-40 rounded-xl object-cover"
                    unoptimized
                  />
                </div>
              ) : null}
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Input Simpanan Bulanan"
          description="Isi transaksi simpanan bulanan per anggota."
          collapsible
        >
          <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
            <button
              type="button"
              onClick={() => setIsArrearsOpen((previous) => !previous)}
              aria-expanded={isArrearsOpen}
              className="w-full flex items-center gap-2 cursor-pointer text-left text-sm font-semibold text-slate-700 px-4 py-2.5 select-none hover:bg-slate-100 transition"
            >
              <svg className={`w-4 h-4 text-slate-500 transition-transform duration-300 ${isArrearsOpen ? "rotate-90" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
              Info Status Tunggakan Iuran
              {arrearsInfo.arrears > 0 ? (
                <span className="ml-auto inline-flex items-center px-2 py-0.5 rounded-md bg-red-100 text-red-700 text-[10px] uppercase font-bold">
                  Ada Tunggakan
                </span>
              ) : (
                <span className="ml-auto inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] uppercase font-bold">
                  Lunas
                </span>
              )}
            </button>
            <div
              aria-hidden={!isArrearsOpen}
              className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${isArrearsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
            >
            <div className="overflow-hidden">
            <div className="px-3 pb-3">
              {arrearsInfo.arrears > 0 ? (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-red-100 text-red-600 rounded-xl mt-0.5">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-red-800">Terdapat Tunggakan Simpanan Wajib</h4>
                      <p className="text-xs text-red-600 mt-0.5 leading-relaxed">
                        Anggota terdaftar sejak <strong>{member.joinDate}</strong> ({arrearsInfo.monthsElapsed} bulan). <br/>
                        Target akumulasi simpanan wajib: <strong>{formatCurrency(arrearsInfo.target)}</strong> | Sudah dibayar: <strong>{formatCurrency(arrearsInfo.paid)}</strong> <br/>
                        {arrearsInfo.arrearsSincePeriod ? (
                          <>Menunggak sejak <strong>{formatPeriod(arrearsInfo.arrearsSincePeriod)}</strong> | </>
                        ) : null}
                        {arrearsInfo.paidThroughPeriod ? (
                          <>Terakhir lunas: <strong>{formatPeriod(arrearsInfo.paidThroughPeriod)}</strong></>
                        ) : (
                          <>Belum ada bulan yang lunas</>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right bg-red-100/50 rounded-xl px-4 py-2 border border-red-100 flex-shrink-0">
                    <span className="text-[10px] font-bold text-red-500 block uppercase">Total Tunggakan</span>
                    <span className="text-lg font-extrabold text-red-700">{formatCurrency(arrearsInfo.arrears)}</span>
                  </div>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-emerald-100 text-emerald-600 rounded-xl mt-0.5">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-emerald-800">Simpanan Wajib Lunas</h4>
                      <p className="text-xs text-emerald-600 mt-0.5 leading-relaxed">
                        Status iuran simpanan wajib anggota ini aman dan lunas. Seluruh kewajiban pembayaran bulanan telah diselesaikan
                        {arrearsInfo.paidThroughPeriod ? (
                          <> hingga <strong>{formatPeriod(arrearsInfo.paidThroughPeriod)}</strong></>
                        ) : null}.
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right bg-emerald-100/50 rounded-xl px-4 py-2 border border-emerald-100 flex-shrink-0">
                    <span className="text-[10px] font-bold text-emerald-500 block uppercase">Total Tunggakan</span>
                    <span className="text-lg font-extrabold text-emerald-700">Rp 0</span>
                  </div>
                </div>
              )}
            </div>
            </div>
            </div>
          </div>

          <PermissionGate permission="transaksi_simpanan">
          <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-2">
            <label className="space-y-2 text-sm">
              <span className="font-medium text-slate-700">Periode</span>
              <input
                type="month"
                value={formState.period}
                onChange={(event) =>
                  setFormState((previous) => ({
                    ...previous,
                    period: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 outline-none focus:border-primary"
              />
            </label>

            <label className="space-y-2 text-sm">
              <span className="font-medium text-slate-700">Simpanan Wajib</span>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-500 font-semibold">Rp</span>
                <input
                  type="text"
                  value={formState.requiredSaving}
                  onChange={(event) =>
                    setFormState((previous) => ({
                      ...previous,
                      requiredSaving: formatInputCurrency(event.target.value),
                    }))
                  }
                  placeholder={formatInputCurrency(String(settings?.monthlyDuesAmount ?? 10_000))}
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 outline-none focus:border-primary"
                />
              </div>
            </label>

            <label className="space-y-2 text-sm">
              <span className="font-medium text-slate-700">
                Simpanan Sukarela
              </span>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-slate-500 font-semibold">Rp</span>
                <input
                  type="text"
                  value={formState.voluntarySaving}
                  onChange={(event) =>
                    setFormState((previous) => ({
                      ...previous,
                      voluntarySaving: formatInputCurrency(event.target.value),
                    }))
                  }
                  placeholder="10.000"
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 outline-none focus:border-primary"
                />
              </div>
            </label>

            <div className="space-y-2 rounded-xl border border-primary/20 bg-primary-soft p-3 text-sm">
              <p className="font-medium text-primary">Total Bulan Ini</p>
              <p className="text-lg font-semibold text-primary">
                {formatCurrency(totalThisInput)}
              </p>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                {isSaving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>

            {feedbackState.message ? (
              <p
                className={`md:col-span-2 text-sm ${feedbackState.isError ? "text-red-600" : "text-primary"}`}
              >
                {feedbackState.message}
              </p>
            ) : null}
          </form>
          </PermissionGate>
        </SectionCard>

        <SectionCard
          title="Riwayat Simpanan Bulanan"
          description="Sumber data untuk kalkulasi di halaman Quick SHU."
          collapsible
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-600">
                Total akumulasi simpanan bulanan: {formatCurrency(totalRecap)}
              </p>
              {monthlySavings.length > 0 && can("cetak_kwitansi_mutasi") && (
                <button
                  // Simpanan Pokok is shown once in the document header; keeping the
                  // POKOK row here would also fold it into the Simp. Wajib column total.
                  onClick={() => setActivePrintJob({ type: "mutasi", data: monthlySavings.filter((s) => s.period !== "POKOK") })}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:opacity-80 transition bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                  </svg>
                  <span>Cetak Buku Mutasi</span>
                </button>
              )}
            </div>

            {monthlySavings.length ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Periode</th>
                      <th className="px-3 py-2 font-medium">Wajib</th>
                      <th className="px-3 py-2 font-medium">Sukarela</th>
                      <th className="px-3 py-2 font-medium">Total</th>
                      <th className="px-3 py-2 font-medium">Tanggal Input</th>
                      {can("cetak_kwitansi_mutasi") && <th className="px-3 py-2 font-medium text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white text-slate-700">
                    {monthlySavings.map((saving) => (
                      <tr key={saving.id}>
                        <td className="px-3 py-2">{saving.period}</td>
                        <td className="px-3 py-2">
                          {formatCurrency(saving.requiredSaving)}
                        </td>
                        <td className="px-3 py-2">
                          {formatCurrency(saving.voluntarySaving)}
                        </td>
                        <td className="px-3 py-2 font-semibold text-primary">
                          {formatCurrency(saving.totalSaving)}
                        </td>
                        <td className="px-3 py-2">{formatDate(saving.inputDate)}</td>
                        {can("cetak_kwitansi_mutasi") && (
                        <td className="px-3 py-2 text-right">
                          <button
                            onClick={() => setActivePrintJob({ type: "receipt", data: saving })}
                            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:opacity-80 transition bg-primary-soft px-2.5 py-1 rounded-xl cursor-pointer"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                            </svg>
                            <span>Cetak Kwitansi</span>
                          </button>
                        </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Belum ada riwayat simpanan bulanan untuk anggota ini.
              </p>
            )}
          </div>
        </SectionCard>

        {/* Investasi Anggota: visible if the feature toggle is on, OR if this
            member already has investment records (so existing data/history
            never disappears just because the toggle got switched off). */}
        {(settings?.enableInvestasi || investments.length > 0) && (
          <SectionCard
            title="Investasi Anggota"
            description="Pencatatan investasi anggota (di luar simpanan pokok/wajib/sukarela) yang turut menjadi basis perhitungan SHU Simpanan."
            collapsible
            defaultCollapsed
          >
            <div className="space-y-4">
              {!settings?.enableInvestasi && investments.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-800">
                  Fitur Investasi sedang dinonaktifkan oleh admin. Data investasi yang sudah ada tetap tersimpan dan tetap diperhitungkan dalam SHU, namun tidak dapat menambah investasi baru saat ini.
                </div>
              )}

              {settings?.enableInvestasi && (
                <PermissionGate permission="transaksi_simpanan">
                <form onSubmit={handleSubmitInvestment} className="grid gap-3 md:grid-cols-3">
                  <label className="space-y-2 text-sm">
                    <span className="font-medium text-slate-700">Tahun Buku</span>
                    <select
                      value={investmentForm.period}
                      onChange={(event) =>
                        setInvestmentForm((previous) => ({ ...previous, period: event.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 outline-none focus:border-primary"
                    >
                      {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                        <option key={y} value={y.toString()}>{y}</option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-2 text-sm">
                    <span className="font-medium text-slate-700">Nominal Investasi</span>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-slate-500 font-semibold">Rp</span>
                      <input
                        type="text"
                        value={investmentForm.amount}
                        onChange={(event) =>
                          setInvestmentForm((previous) => ({
                            ...previous,
                            amount: formatInputCurrency(event.target.value),
                          }))
                        }
                        placeholder="500.000"
                        className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 outline-none focus:border-primary"
                      />
                    </div>
                  </label>

                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={isSavingInvestment}
                      className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                    >
                      {isSavingInvestment ? "Menyimpan..." : "Simpan Investasi"}
                    </button>
                  </div>

                  {investmentFeedback.message ? (
                    <p
                      className={`md:col-span-3 text-sm ${investmentFeedback.isError ? "text-red-600" : "text-primary"}`}
                    >
                      {investmentFeedback.message}
                    </p>
                  ) : null}
                </form>
                </PermissionGate>
              )}

              {investments.length ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Tahun Buku</th>
                        <th className="px-3 py-2 font-medium">Nominal</th>
                        <th className="px-3 py-2 font-medium">Tanggal Input</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white text-slate-700">
                      {investments.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-3 py-2">{inv.period}</td>
                          <td className="px-3 py-2 font-semibold text-primary">{formatCurrency(inv.amount)}</td>
                          <td className="px-3 py-2">{formatDate(inv.inputDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Belum ada investasi tercatat untuk anggota ini.
                </p>
              )}
            </div>
          </SectionCard>
        )}

        {/* Partisipasi Jasa Usaha Anggota (Gold Plating) */}
        <SectionCard
          title="Partisipasi Jasa Usaha Anggota"
          description="Pencatatan akumulasi partisipasi jasa usaha/transaksi anggota per tahun buku sebagai basis perhitungan SHU Jasa."
          collapsible
          defaultCollapsed
        >
          <div className="space-y-4">
            <PermissionGate permission="transaksi_simpanan">
            <form onSubmit={handleSubmitServiceContribution} className="grid gap-3 md:grid-cols-3">
              <label className="space-y-2 text-sm">
                <span className="font-medium text-slate-700">Tahun Buku</span>
                <select
                  value={serviceForm.period}
                  onChange={(event) =>
                    setServiceForm((previous) => ({ ...previous, period: event.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 outline-none focus:border-primary"
                >
                  {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                    <option key={y} value={y.toString()}>{y}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-2 text-sm">
                <span className="font-medium text-slate-700">Nominal Partisipasi Jasa</span>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-500 font-semibold">Rp</span>
                  <input
                    type="text"
                    value={serviceForm.amount}
                    onChange={(event) =>
                      setServiceForm((previous) => ({
                        ...previous,
                        amount: formatInputCurrency(event.target.value),
                      }))
                    }
                    placeholder="350.000"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 outline-none focus:border-primary"
                  />
                </div>
              </label>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={isSavingService}
                  className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {isSavingService ? "Menyimpan..." : "Simpan Jasa"}
                </button>
              </div>

              {serviceFeedback.message ? (
                <p
                  className={`md:col-span-3 text-sm ${serviceFeedback.isError ? "text-red-600" : "text-primary"}`}
                >
                  {serviceFeedback.message}
                </p>
              ) : null}
            </form>
            </PermissionGate>

            {serviceContributions.length ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Tahun Buku</th>
                      <th className="px-3 py-2 font-medium">Nominal Jasa</th>
                      <th className="px-3 py-2 font-medium">Tanggal Input</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white text-slate-700">
                    {serviceContributions.map((contrib) => (
                      <tr key={contrib.id}>
                        <td className="px-3 py-2">{contrib.period}</td>
                        <td className="px-3 py-2 font-semibold text-primary">{formatCurrency(contrib.amount)}</td>
                        <td className="px-3 py-2">{formatDate(contrib.inputDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Belum ada data partisipasi jasa usaha tercatat untuk anggota ini.
              </p>
            )}
          </div>
        </SectionCard>

        {/* Status Management Action Card */}
        <PermissionGate permission="ubah_status_anggota">
        <div className={`rounded-3xl border p-5 shadow-sm ${
          member.status === "aktif"
            ? "bg-red-50 border-red-200"
            : "bg-emerald-50 border-emerald-200"
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`p-2.5 rounded-2xl flex-shrink-0 ${
                member.status === "aktif"
                  ? "bg-red-100 text-red-600"
                  : "bg-emerald-100 text-emerald-600"
              }`}>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {member.status === "aktif" ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  )}
                </svg>
              </div>
              <div>
                <h4 className={`text-sm font-bold ${
                  member.status === "aktif" ? "text-red-800" : "text-emerald-800"
                }`}>
                  {member.status === "aktif"
                    ? "Nonaktifkan Keanggotaan"
                    : "Aktifkan Kembali Keanggotaan"}
                </h4>
                <p className={`text-xs mt-0.5 leading-relaxed ${
                  member.status === "aktif" ? "text-red-600" : "text-emerald-600"
                }`}>
                  {member.status === "aktif"
                    ? "Menonaktifkan anggota akan mengubah status mereka menjadi Nonaktif. Data simpanan tetap tersimpan dan laporan likuidasi dapat dicetak."
                    : "Mengaktifkan kembali anggota ini akan mengembalikan status mereka menjadi Aktif dan diikutsertakan dalam kalkulasi SHU dan iuran wajib."}
                </p>
                {statusFeedback.message && (
                  <p className={`text-xs mt-1.5 font-semibold ${
                    statusFeedback.isError ? "text-red-700" : member.status === "aktif" ? "text-emerald-700" : "text-red-700"
                  }`}>{statusFeedback.message}</p>
                )}
              </div>
            </div>
            <button
              onClick={() => {
                setHasPrintedLiquidation(false);
                setDeactivationReason("");
                setShowStatusConfirm(true);
              }}
              className={`flex-shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-sm transition cursor-pointer ${
                member.status === "aktif"
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {member.status === "aktif" ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                )}
              </svg>
              {member.status === "aktif" ? "Nonaktifkan Anggota" : "Aktifkan Kembali"}
            </button>
          </div>
        </div>
        </PermissionGate>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/input-data"
            className="inline-flex rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
          >
            Kembali ke Panel Anggota
          </Link>

          <Link
            href="/admin/quick-shu"
            className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            Lanjut ke Quick SHU
          </Link>
        </div>
      </div>

      {/* ⚠️ STATUS CHANGE CONFIRMATION DIALOG */}
      {showStatusConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className={`p-5 flex items-center gap-3 ${
              member.status === "aktif" ? "bg-red-600" : "bg-emerald-600"
            }`}>
              <svg className="w-5 h-5 text-white flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <h3 className="font-bold text-base text-white">
                {member.status === "aktif" ? "Konfirmasi Penonaktifan Anggota" : "Konfirmasi Pengaktifan Kembali"}
              </h3>
            </div>
            <div className={`p-6 ${member.status === 'aktif' ? 'space-y-6 max-h-[75vh] overflow-y-auto' : 'space-y-4'}`}>
              <div className="space-y-4">
                <p className="text-sm text-slate-600 leading-relaxed">
                  Apakah Anda yakin ingin{" "}
                  <strong className={member.status === "aktif" ? "text-red-600" : "text-emerald-600"}>
                    {member.status === "aktif" ? "menonaktifkan" : "mengaktifkan kembali"}
                  </strong>{" "}
                  keanggotaan atas nama:
                </p>
                <div className="bg-slate-50 rounded-2xl px-4 py-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary-soft flex items-center justify-center text-primary font-bold text-sm flex-shrink-0">
                    {member.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-800">{member.name}</p>
                    <p className="text-xs text-slate-500">NIK: {member.nik}</p>
                  </div>
                </div>
              </div>

              {member.status === "aktif" && (
                <div className="space-y-4">
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex gap-3 text-xs text-slate-700 leading-relaxed">
                    <svg className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <div>
                      <span className="font-bold text-amber-800">Regulasi Koperasi:</span> Mengeluarkan anggota mewajibkan pengembalian dana simpanan yang sudah masuk setelah dipotong tunggakan (jika ada).
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/50">
                    <div className="p-3 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
                      <h4 className="text-xs font-bold text-slate-800">Kalkulator Pengembalian Hak Dana</h4>
                    </div>
                    
                    <div className="p-4 space-y-2.5 text-[13px]">
                      <div className="flex justify-between border-b border-slate-100 pb-2">
                        <span className="text-slate-600">Simpanan Pokok</span>
                        <span className="font-semibold text-slate-800">{formatCurrency(principalSavingPaid)}</span>
                      </div>
                      <div className="flex justify-between border-b border-slate-100 pb-2">
                        <span className="text-slate-600">Total Simpanan Wajib</span>
                        <span className="font-semibold text-slate-800">{formatCurrency(totalWajib)}</span>
                      </div>
                      <div className="flex justify-between border-b border-slate-100 pb-2">
                        <span className="text-slate-600">Total Simpanan Sukarela</span>
                        <span className="font-semibold text-slate-800">{formatCurrency(totalSukarela)}</span>
                      </div>
                      {totalInvestasi > 0 && (
                        <div className="flex justify-between border-b border-slate-100 pb-2">
                          <span className="text-slate-600">Total Investasi</span>
                          <span className="font-semibold text-slate-800">{formatCurrency(totalInvestasi)}</span>
                        </div>
                      )}

                      <div className="flex justify-between text-red-600 border-b border-slate-100 pb-2 pt-1 text-xs">
                        <span>Potongan / Tunggakan Iuran</span>
                        <span className="font-semibold">-{formatCurrency(arrearsInfo.arrears)}</span>
                      </div>

                      <div className="flex justify-between font-extrabold text-primary pt-2 text-base">
                        <span>PENGEMBALIAN BERSIH</span>
                        <span>{formatCurrency(netRefundAmount)}</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700">Alasan Penonaktifan <span className="text-red-500">*</span></label>
                    <textarea 
                      value={deactivationReason}
                      onChange={e => setDeactivationReason(e.target.value)}
                      placeholder="Contoh: Pindah domisili, mengundurkan diri, dsb."
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600"
                      rows={2}
                    />
                  </div>

                  <button
                    onClick={() => {
                      setHasPrintedLiquidation(true);
                      setActivePrintJob({
                        type: "liquidation",
                        data: {
                          totalWajib,
                          totalSukarela,
                          totalInvestasi,
                          totalPokok: principalSavingPaid,
                          totalRecap,
                          arrears: arrearsInfo.arrears,
                          netRefund: netRefundAmount
                        }
                      });
                    }}
                    className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition cursor-pointer ${
                      hasPrintedLiquidation 
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                        : 'bg-slate-800 hover:bg-slate-900 text-white'
                    }`}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      {hasPrintedLiquidation ? (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      ) : (
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                      )}
                    </svg>
                    <span>{hasPrintedLiquidation ? "Berita Acara Telah Dicetak" : "Cetak Berita Acara Likuidasi"}</span>
                  </button>
                </div>
              )}
            </div>
            <div className="bg-slate-50 px-6 py-4 flex justify-end gap-2 border-t border-slate-100">
              <button
                onClick={() => setShowStatusConfirm(false)}
                disabled={isUpdatingStatus}
                className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-100 text-sm font-semibold text-slate-700 transition cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                onClick={handleStatusToggle}
                disabled={
                  isUpdatingStatus || 
                  (member.status === "aktif" && (!hasPrintedLiquidation || deactivationReason.trim() === ""))
                }
                className={`px-4 py-2 rounded-xl text-sm font-bold text-white transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  member.status === "aktif"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {isUpdatingStatus
                  ? "Memproses..."
                  : member.status === "aktif"
                  ? "Ya, Nonaktifkan"
                  : "Ya, Aktifkan Kembali"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kartu Anggota is a small physical card, not an A4 document, set the
          print page size to match it exactly so "Save as PDF"/print doesn't
          leave the card floating in a sea of A4 whitespace. Scoped to a
          <style> tag that only exists while this print job is active, so
          the other print jobs (kwitansi/mutasi/liquidation) keep printing
          on the default page size as before. */}
      {activePrintJob?.type === "kartu" && (
        <style>{`@page { size: 90mm 140mm; margin: 0; }`}</style>
      )}

      {/* 🖨️ NATIVE PRINT-ONLY CONTAINER (Zero layout shift, hides all other DOM elements on window.print()) */}
      {activePrintJob && (
        <div
          className={`hidden print:block print:fixed print:inset-0 print:bg-white print:z-[99999] text-slate-800 text-sm font-sans ${
            activePrintJob.type === "kartu" ? "print:p-0" : "print:p-12"
          }`}
        >
          {activePrintJob.type === "receipt" ? (
            /* Kwitansi Print Layout */
            <div className="max-w-2xl mx-auto border-2 border-slate-300 p-8 space-y-6 font-mono text-xs">
              <div className="text-center border-b-2 border-slate-300 pb-4">
                <h2 className="font-bold text-base uppercase text-slate-905">{coopName}</h2>
                <p className="text-[10px] text-slate-500 mt-0.5">{coopAddress}</p>
                <h3 className="text-sm font-bold text-slate-800 mt-4 tracking-wider">BUKTI KWITANSI SETORAN SIMPANAN</h3>
                <p className="text-[10px] text-slate-400 font-mono mt-1">No. KOPDES/REC/{activePrintJob.data.period.replace("-", "")}/{activePrintJob.data.id.toUpperCase()}</p>
              </div>
              
              <div className="space-y-3 text-xs">
                <div className="flex"><span className="w-36 text-slate-500">Telah Diterima Dari</span><span className="mr-2">:</span><span className="font-bold text-slate-950">{member.name}</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Nomor NIK</span><span className="mr-2">:</span><span className="font-bold text-slate-950">{member.nik}</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Jumlah Setoran</span><span className="mr-2">:</span><span className="font-bold text-slate-950">{formatCurrency(activePrintJob.data.totalSaving)}</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Terbilang</span><span className="mr-2">:</span><span className="font-bold text-slate-950 italic">"{getTerbilangRupiah(activePrintJob.data.totalSaving)}"</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Untuk Pembayaran</span><span className="mr-2">:</span><span>Simpanan Wajib ({formatCurrency(activePrintJob.data.requiredSaving)}) & Simpanan Sukarela ({formatCurrency(activePrintJob.data.voluntarySaving)}) periode {activePrintJob.data.period}</span></div>
              </div>

              <div className="flex justify-between pt-12 border-t border-slate-300">
                <div className="text-center w-1/2">
                  <p className="text-slate-500">Tanda Tangan Penyetor</p>
                  <div className="h-20"></div>
                  <p className="font-bold text-slate-950 border-t border-slate-400 pt-1 inline-block min-w-[120px]">{member.name}</p>
                </div>
                <div className="text-center w-1/2">
                  <p className="text-slate-500">Penerima Kas Koperasi</p>
                  <div className="h-20"></div>
                  <p className="font-bold text-slate-950 border-t border-slate-400 pt-1 inline-block min-w-[120px]">{treasurerName}</p>
                </div>
              </div>
            </div>
          ) : activePrintJob.type === "mutasi" ? (
            /* Buku Mutasi Print Layout */
            <div className="max-w-3xl mx-auto font-mono text-xs space-y-4 p-4">
              <div className="text-center border-b-4 border-double border-slate-500 pb-4">
                <h2 className="font-bold text-base uppercase">{coopName}</h2>
                <p className="text-[10px] text-slate-500">{coopAddress}, Badan Hukum No: {coopLegal}</p>
                <h3 className="text-sm font-bold mt-3 uppercase tracking-wider">BUKU MUTASI SIMPANAN ANGGOTA</h3>
                <p className="text-[10px] text-slate-400 mt-0.5">Dicetak: {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</p>
              </div>
              <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-[11px] mb-2">
                <div className="flex"><span className="w-28 text-slate-500">Nama Anggota</span><span className="mr-1">:</span><span className="font-bold">{member.name}</span></div>
                <div className="flex"><span className="w-28 text-slate-500">Status</span><span className="mr-1">:</span><span className="font-bold uppercase">{member.status}</span></div>
                <div className="flex"><span className="w-28 text-slate-500">NIK</span><span className="mr-1">:</span><span className="font-bold">{member.nik}</span></div>
                <div className="flex"><span className="w-28 text-slate-500">Tgl. Bergabung</span><span className="mr-1">:</span><span>{member.joinDate}</span></div>
                <div className="flex"><span className="w-28 text-slate-500">Simpanan Pokok</span><span className="mr-1">:</span><span className="font-bold">{formatCurrency(principalSavingPaid)}</span></div>
              </div>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-200 border border-slate-400">
                    <th className="border border-slate-400 px-2 py-1 text-left">No</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Periode</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Simp. Wajib</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Simp. Sukarela</th>
                    <th className="border border-slate-400 px-2 py-1 text-right">Total Setor</th>
                    <th className="border border-slate-400 px-2 py-1 text-center">Tgl Input</th>
                  </tr>
                </thead>
                <tbody>
                  {(activePrintJob.data as MemberMonthlySaving[]).map((s: MemberMonthlySaving, i: number) => (
                    <tr key={s.id} className="border border-slate-300">
                      <td className="border border-slate-300 px-2 py-0.5 text-center">{i + 1}</td>
                      <td className="border border-slate-300 px-2 py-0.5">{s.period}</td>
                      <td className="border border-slate-300 px-2 py-0.5 text-right">{formatCurrency(s.requiredSaving)}</td>
                      <td className="border border-slate-300 px-2 py-0.5 text-right">{formatCurrency(s.voluntarySaving)}</td>
                      <td className="border border-slate-300 px-2 py-0.5 text-right font-bold">{formatCurrency(s.totalSaving)}</td>
                      <td className="border border-slate-300 px-2 py-0.5 text-center">{formatDate(s.inputDate)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-200 border-2 border-slate-500 font-extrabold">
                    <td colSpan={2} className="border border-slate-500 px-2 py-1 uppercase">Grand Total</td>
                    <td className="border border-slate-500 px-2 py-1 text-right">{formatCurrency((activePrintJob.data as MemberMonthlySaving[]).reduce((s, r) => s + r.requiredSaving, 0))}</td>
                    <td className="border border-slate-500 px-2 py-1 text-right">{formatCurrency((activePrintJob.data as MemberMonthlySaving[]).reduce((s, r) => s + r.voluntarySaving, 0))}</td>
                    <td className="border border-slate-500 px-2 py-1 text-right">{formatCurrency((activePrintJob.data as MemberMonthlySaving[]).reduce((s, r) => s + r.totalSaving, 0))}</td>
                    <td className="border border-slate-500 px-2 py-1"></td>
                  </tr>
                </tfoot>
              </table>
              <div className="flex justify-between text-center pt-10 text-[10px]">
                <div className="w-1/2">
                  <p>Anggota,</p>
                  <div className="h-14"></div>
                  <p className="font-bold border-t border-slate-400 pt-1 inline-block min-w-[100px]">{member.name}</p>
                </div>
                <div className="w-1/2">
                  <p>Bendahara Koperasi,</p>
                  <div className="h-14"></div>
                  <p className="font-bold border-t border-slate-400 pt-1 inline-block min-w-[100px]">{treasurerName}</p>
                </div>
              </div>
            </div>
          ) : activePrintJob.type === "kartu" ? (
            /* Kartu Anggota Print Layout, sized for a lanyard badge (90mm x 140mm), centered on the printed page */
            <div className="mx-auto bg-white print-color-exact" style={{ width: "90mm", height: "140mm" }}>
              <div className="relative flex h-full w-full flex-col items-center overflow-hidden rounded-2xl border-2 border-slate-200 px-4 pt-5 pb-10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo/KDMP.jpg" alt="Logo Kopdes Merah Putih" className="h-20 w-20 object-contain" />

                <h2 className="mt-2 text-center text-[13px] font-extrabold uppercase leading-tight text-red-600">
                  {settings?.cooperativeName || "Koperasi Desa Merah Putih Kedungsana"}
                </h2>
                {settings?.district && (
                  <p className="text-center text-[12px] font-extrabold uppercase leading-tight text-red-600">
                    {settings.district}
                  </p>
                )}
                <p className="mt-1 text-center text-[9px] tracking-wide text-slate-700">
                  {settings?.legalNumber || "-"}
                </p>

                <div className="relative mt-5 aspect-[3/4] w-[62mm] overflow-hidden rounded-md border-2 border-slate-300 bg-slate-100">
                  {member.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={member.photoUrl} alt={member.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-3xl font-bold text-slate-400">
                      {member.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>

                <p className="mt-4 text-center text-[13px] font-extrabold uppercase text-slate-900">
                  {member.name}
                </p>
                <p className="text-center text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Anggota
                </p>

                <div
                  className="absolute inset-x-0 bottom-0 h-12 bg-red-600"
                  style={{ clipPath: "polygon(0 45%, 100% 0%, 100% 100%, 0% 100%)" }}
                />
              </div>
            </div>
          ) : (
            /* Liquidation Print Layout */
            <div className="max-w-2xl mx-auto border-4 border-double border-slate-400 p-10 space-y-6 font-serif text-xs">
              <div className="text-center border-b-4 border-double border-slate-400 pb-4">
                <h2 className="font-bold text-lg uppercase text-slate-900">{coopName}</h2>
                <p className="text-[10px] text-slate-500 mt-0.5">Badan Hukum No: {coopLegal} | {coopAddress}</p>
                <h3 className="text-sm font-bold text-slate-800 mt-6 tracking-widest uppercase">BERITA ACARA PENGUNDURAN DIRI & LIKUIDASI DANA ANGGOTA</h3>
                <p className="text-[10px] text-slate-400 font-mono mt-1">No. BA/KELUAR/{new Date().getFullYear()}/{member.id.toUpperCase()}</p>
              </div>

              <p className="leading-relaxed">
                Pada hari ini, dengan penuh kesadaran dan tanpa paksaan dari pihak manapun, disetujui pengunduran diri dan penonaktifan keanggotaan koperasi atas nama:
              </p>

              <div className="space-y-2 pl-6 text-xs">
                <div className="flex"><span className="w-36 text-slate-500">Nama Lengkap</span><span className="mr-2">:</span><span className="font-bold text-slate-900">{member.name}</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Nomor NIK</span><span className="mr-2">:</span><span className="font-bold text-slate-900">{member.nik}</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Alamat Rumah</span><span className="mr-2">:</span><span className="font-bold text-slate-900">{member.address}</span></div>
                <div className="flex"><span className="w-36 text-slate-500">Tanggal Bergabung</span><span className="mr-2">:</span><span>{member.joinDate}</span></div>
              </div>

              <p className="leading-relaxed">
                Sesuai dengan ketentuan Anggaran Dasar dan Anggaran Rumah Tangga (AD/ART) {coopName}, telah dilakukan audit dan perhitungan atas seluruh hak simpanan anggota dengan hasil rincian sebagai berikut:
              </p>

              <div className="border-2 border-slate-400 p-4 bg-slate-50 font-mono text-[11px] space-y-2">
                <div className="flex justify-between"><span>1. Saldo Pengembalian Simpanan Pokok</span><span>{formatCurrency(principalSavingPaid)}</span></div>
                <div className="flex justify-between"><span>2. Saldo Pengembalian Simpanan Wajib</span><span>{formatCurrency(activePrintJob.data.totalWajib)}</span></div>
                <div className="flex justify-between"><span>3. Saldo Pengembalian Simpanan Sukarela</span><span>{formatCurrency(activePrintJob.data.totalSukarela)}</span></div>
                {activePrintJob.data.totalInvestasi > 0 && (
                  <div className="flex justify-between"><span>4. Saldo Pengembalian Investasi</span><span>{formatCurrency(activePrintJob.data.totalInvestasi)}</span></div>
                )}
                <div className="flex justify-between font-bold border-t-2 border-slate-400 pt-1 text-slate-900 text-xs"><span>Subtotal Hak Keuangan Simpanan</span><span>{formatCurrency(activePrintJob.data.totalPokok + activePrintJob.data.totalWajib + activePrintJob.data.totalSukarela + activePrintJob.data.totalInvestasi)}</span></div>
                <div className="flex justify-between text-red-705"><span>5. Potongan / Tunggakan Simpanan Wajib</span><span>-{formatCurrency(activePrintJob.data.arrears)}</span></div>
                <div className="flex justify-between font-extrabold border-t-2 border-double border-slate-900 pt-1.5 text-sm text-slate-950"><span>TOTAL BERSIH HAK PENGEMBALIAN</span><span>{formatCurrency(activePrintJob.data.netRefund)}</span></div>
              </div>

              <p className="italic text-xs text-slate-600 leading-relaxed pl-2">
                Terbilang: "{getTerbilangRupiah(activePrintJob.data.netRefund)}"
              </p>

              <p className="leading-relaxed">
                Seluruh hak dana simpanan bersih di atas telah diserah-terimakan secara tunai dan lunas. Dengan ditandatanganinya berita acara ini, maka status keanggotaan yang bersangkutan dinyatakan berakhir dan dibebaskan dari segala hak dan kewajiban koperasi.
              </p>

              <div className="flex justify-between pt-10 text-center text-xs">
                <div className="w-1/3">
                  <p className="text-slate-500">Anggota Yang Keluar</p>
                  <div className="h-16"></div>
                  <p className="font-bold text-slate-900 border-t border-slate-400 pt-1 inline-block min-w-[90px]">{member.name}</p>
                </div>
                <div className="w-1/3">
                  <p className="text-slate-500">Bendahara Koperasi</p>
                  <div className="h-16"></div>
                  <p className="font-bold text-slate-900 border-t border-slate-400 pt-1 inline-block min-w-[90px]">{treasurerName}</p>
                </div>
                <div className="w-1/3">
                  <p className="text-slate-500">Ketua Koperasi</p>
                  <div className="h-16"></div>
                  <p className="font-bold text-slate-900 border-t border-slate-400 pt-1 inline-block min-w-[90px]">{chairmanName}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 🖥️ DIALOG PREVIEW OVERLAY (Modern glassmorphic modal preview) */}
      {activePrintJob && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:hidden animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            <div className="bg-primary text-primary-foreground p-5 flex items-center justify-between">
              <h3 className="font-bold text-base">Pratinjau Dokumen Cetak</h3>
              <button
                onClick={() => setActivePrintJob(null)}
                className="text-white/80 hover:text-white text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto flex-1">
              {activePrintJob.type === "receipt" ? (
                /* Receipt Preview Panel */
                <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 bg-slate-50/50 font-mono text-xs text-slate-700 space-y-4">
                  <div className="text-center border-b border-slate-200 pb-3">
                    <h4 className="font-bold text-sm uppercase text-slate-800">{coopName}</h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">{coopAddress}</p>
                    <p className="text-xs font-bold text-primary mt-2">KWITANSI SETORAN SIMPANAN</p>
                    <p className="text-[10px] text-slate-400">No. KOPDES/REC/{activePrintJob.data.period.replace("-", "")}/{activePrintJob.data.id.toUpperCase()}</p>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex"><span className="w-28 text-slate-400">Telah Diterima Dari</span><span className="mr-2">:</span><span className="font-bold text-slate-800">{member.name} ({member.nik})</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">Jumlah Uang</span><span className="mr-2">:</span><span className="font-bold text-slate-800">{formatCurrency(activePrintJob.data.totalSaving)}</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">Terbilang</span><span className="mr-2">:</span><span className="font-bold text-slate-800 italic">"{getTerbilangRupiah(activePrintJob.data.totalSaving)}"</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">Untuk Pembayaran</span><span className="mr-2">:</span><span>Setoran Simpanan Wajib ({formatCurrency(activePrintJob.data.requiredSaving)}) & Sukarela ({formatCurrency(activePrintJob.data.voluntarySaving)}) periode {activePrintJob.data.period}</span></div>
                  </div>

                  <div className="flex justify-between pt-6 border-t border-slate-100">
                    <div className="text-center w-1/2">
                      <p className="text-slate-400">Penyetor</p>
                      <div className="h-16"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-200 pt-1 inline-block min-w-[100px]">{member.name}</p>
                    </div>
                    <div className="text-center w-1/2">
                      <p className="text-slate-400">Penerima (Bendahara)</p>
                      <div className="h-16"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-200 pt-1 inline-block min-w-[100px]">{treasurerName}</p>
                    </div>
                  </div>
                </div>
              ) : activePrintJob.type === "kartu" ? (
                /* Kartu Anggota Preview Panel */
                <div className="flex justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 p-6">
                  <div className="relative flex h-80 w-52 flex-col items-center overflow-hidden rounded-2xl border-2 border-slate-200 bg-white px-3 pt-4 pb-8 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/logo/KDMP.jpg" alt="Logo Kopdes Merah Putih" className="h-12 w-12 object-contain" />
                    <h4 className="mt-1.5 text-center text-[10px] font-extrabold uppercase leading-tight text-red-600">
                      {settings?.cooperativeName || "Koperasi Desa Merah Putih Kedungsana"}
                    </h4>
                    {settings?.district && (
                      <p className="text-center text-[9px] font-extrabold uppercase leading-tight text-red-600">
                        {settings.district}
                      </p>
                    )}
                    <p className="mt-0.5 text-center text-[7px] text-slate-500">{settings?.legalNumber || "-"}</p>
                    <div className="relative mt-3 aspect-[3/4] w-24 overflow-hidden rounded border-2 border-slate-300 bg-slate-100">
                      {member.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={member.photoUrl} alt={member.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-lg font-bold text-slate-400">
                          {member.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <p className="mt-3 text-center text-[10px] font-extrabold uppercase text-slate-900">{member.name}</p>
                    <p className="text-center text-[8px] font-bold uppercase tracking-wider text-slate-600">Anggota</p>
                    <div
                      className="absolute inset-x-0 bottom-0 h-6 bg-red-600"
                      style={{ clipPath: "polygon(0 45%, 100% 0%, 100% 100%, 0% 100%)" }}
                    />
                  </div>
                </div>
              ) : activePrintJob.type === "mutasi" ? (
                /* Buku Mutasi Preview Panel */
                <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 bg-slate-50/50 font-mono text-xs text-slate-700 space-y-4">
                  <div className="text-center border-b-2 border-double border-slate-400 pb-3">
                    <h4 className="font-bold text-sm uppercase text-slate-800">{coopName}</h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">{coopAddress}, Badan Hukum No: {coopLegal}</p>
                    <p className="text-xs font-bold text-primary mt-2 uppercase tracking-wider">BUKU MUTASI SIMPANAN ANGGOTA</p>
                    <p className="text-[10px] text-slate-400">Dicetak: {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-[11px]">
                    <div className="flex"><span className="w-28 text-slate-400">Nama Anggota</span><span className="mr-1">:</span><span className="font-bold text-slate-800">{member.name}</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">Status</span><span className="mr-1">:</span><span className="font-bold uppercase">{member.status}</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">NIK</span><span className="mr-1">:</span><span className="font-bold text-slate-800">{member.nik}</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">Tgl. Bergabung</span><span className="mr-1">:</span><span>{member.joinDate}</span></div>
                    <div className="flex"><span className="w-28 text-slate-400">Simpanan Pokok</span><span className="mr-1">:</span><span className="font-bold text-slate-800">{formatCurrency(principalSavingPaid)}</span></div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[10px] bg-white">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-300 px-2 py-1 text-left">No</th>
                          <th className="border border-slate-300 px-2 py-1 text-left">Periode</th>
                          <th className="border border-slate-300 px-2 py-1 text-right">Simp. Wajib</th>
                          <th className="border border-slate-300 px-2 py-1 text-right">Simp. Sukarela</th>
                          <th className="border border-slate-300 px-2 py-1 text-right">Total Setor</th>
                          <th className="border border-slate-300 px-2 py-1 text-center">Tgl Input</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activePrintJob.data as MemberMonthlySaving[]).map((s, i) => (
                          <tr key={s.id}>
                            <td className="border border-slate-200 px-2 py-0.5 text-center">{i + 1}</td>
                            <td className="border border-slate-200 px-2 py-0.5">{s.period}</td>
                            <td className="border border-slate-200 px-2 py-0.5 text-right">{formatCurrency(s.requiredSaving)}</td>
                            <td className="border border-slate-200 px-2 py-0.5 text-right">{formatCurrency(s.voluntarySaving)}</td>
                            <td className="border border-slate-200 px-2 py-0.5 text-right font-bold">{formatCurrency(s.totalSaving)}</td>
                            <td className="border border-slate-200 px-2 py-0.5 text-center">{formatDate(s.inputDate)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 font-extrabold">
                          <td colSpan={2} className="border border-slate-300 px-2 py-1 uppercase">Grand Total</td>
                          <td className="border border-slate-300 px-2 py-1 text-right">{formatCurrency((activePrintJob.data as MemberMonthlySaving[]).reduce((sum, r) => sum + r.requiredSaving, 0))}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right">{formatCurrency((activePrintJob.data as MemberMonthlySaving[]).reduce((sum, r) => sum + r.voluntarySaving, 0))}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right">{formatCurrency((activePrintJob.data as MemberMonthlySaving[]).reduce((sum, r) => sum + r.totalSaving, 0))}</td>
                          <td className="border border-slate-300 px-2 py-1"></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  <div className="flex justify-between pt-6 border-t border-slate-200 text-center">
                    <div className="w-1/2">
                      <p className="text-slate-400">Anggota</p>
                      <div className="h-14"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-300 pt-1 inline-block min-w-[100px]">{member.name}</p>
                    </div>
                    <div className="w-1/2">
                      <p className="text-slate-400">Bendahara Koperasi</p>
                      <div className="h-14"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-300 pt-1 inline-block min-w-[100px]">{treasurerName}</p>
                    </div>
                  </div>
                </div>
              ) : (
                /* Liquidation Preview Panel */
                <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 bg-slate-50/50 font-serif text-xs text-slate-700 space-y-4">
                  <div className="text-center border-b-2 border-double border-slate-400 pb-3">
                    <h4 className="font-bold text-sm uppercase text-slate-800">{coopName}</h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">Badan Hukum No: {coopLegal} | {coopAddress}</p>
                    <p className="text-xs font-bold text-slate-800 mt-3 uppercase tracking-wider">BERITA ACARA PENGUNDURAN DIRI & LIKUIDASI DANA ANGGOTA</p>
                    <p className="text-[10px] text-slate-400 font-mono">No. BA/KELUAR/{new Date().getFullYear()}/{member.id.toUpperCase()}</p>
                  </div>
                  
                  <p className="leading-relaxed">
                    Pada hari ini, disetujui pengunduran diri dan penonaktifan keanggotaan koperasi atas nama:
                  </p>

                  <div className="space-y-1.5 pl-4">
                    <div className="flex"><span className="w-28 text-slate-500">Nama Anggota</span><span className="mr-2">:</span><span className="font-bold">{member.name}</span></div>
                    <div className="flex"><span className="w-28 text-slate-500">Nomor NIK</span><span className="mr-2">:</span><span className="font-bold">{member.nik}</span></div>
                    <div className="flex"><span className="w-28 text-slate-500">Tanggal Bergabung</span><span className="mr-2">:</span><span>{member.joinDate}</span></div>
                  </div>

                  <p className="leading-relaxed">
                    Sesuai dengan AD/ART {coopName}, telah dihitung hak pengembalian dana simpanan dengan rincian sebagai berikut:
                  </p>

                  <div className="border border-slate-300 rounded-lg p-3 bg-white font-mono text-[11px] space-y-1.5">
                    <div className="flex justify-between"><span>1. Pengembalian Simpanan Pokok</span><span>{formatCurrency(principalSavingPaid)}</span></div>
                    <div className="flex justify-between"><span>2. Pengembalian Simpanan Wajib</span><span>{formatCurrency(activePrintJob.data.totalWajib)}</span></div>
                    <div className="flex justify-between"><span>3. Pengembalian Simpanan Sukarela</span><span>{formatCurrency(activePrintJob.data.totalSukarela)}</span></div>
                    {activePrintJob.data.totalInvestasi > 0 && (
                      <div className="flex justify-between"><span>4. Pengembalian Investasi</span><span>{formatCurrency(activePrintJob.data.totalInvestasi)}</span></div>
                    )}
                    <div className="flex justify-between font-bold border-t border-slate-200 pt-1 text-slate-800"><span>Subtotal Hak Simpanan</span><span>{formatCurrency(activePrintJob.data.totalPokok + activePrintJob.data.totalWajib + activePrintJob.data.totalSukarela + activePrintJob.data.totalInvestasi)}</span></div>
                    <div className="flex justify-between text-red-600"><span>5. Potongan Tunggakan Iuran</span><span>-{formatCurrency(activePrintJob.data.arrears)}</span></div>
                    <div className="flex justify-between font-extrabold border-t border-slate-300 pt-1 text-sm text-primary"><span>TOTAL DANA BERSIH DITERIMA</span><span>{formatCurrency(activePrintJob.data.netRefund)}</span></div>
                  </div>

                  <p className="text-[11px] italic leading-relaxed text-slate-505">
                    Terbilang: "{getTerbilangRupiah(activePrintJob.data.netRefund)}"
                  </p>

                  <p className="leading-relaxed">
                    Demikian berita acara ini dibuat untuk dipergunakan sebagai bukti serah terima hak keuangan yang sah.
                  </p>

                  <div className="flex justify-between pt-6 border-t border-slate-200 text-center">
                    <div className="w-1/3">
                      <p className="text-slate-400">Anggota Keluar</p>
                      <div className="h-14"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-300 pt-1 inline-block min-w-[80px]">{member.name}</p>
                    </div>
                    <div className="w-1/3">
                      <p className="text-slate-400">Bendahara Kopdes</p>
                      <div className="h-14"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-300 pt-1 inline-block min-w-[80px]">{treasurerName}</p>
                    </div>
                    <div className="w-1/3">
                      <p className="text-slate-400">Ketua Kopdes</p>
                      <div className="h-14"></div>
                      <p className="font-bold text-slate-800 border-t border-slate-300 pt-1 inline-block min-w-[80px]">{chairmanName}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 px-6 py-4 flex justify-end gap-2 border-t border-slate-100 flex-shrink-0">
              <button
                onClick={() => setActivePrintJob(null)}
                className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-100 text-xs sm:text-sm font-semibold text-slate-700 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  if (activePrintJob.type === "receipt") {
                    addAuditLog("RECEIPT_PRINT", `Membuka dialog cetak Kwitansi Setoran Simpanan: ${member.name} periode ${activePrintJob.data.period}`, "info");
                  } else if (activePrintJob.type === "kartu") {
                    addAuditLog("MEMBER_CARD_PRINT", `Membuka dialog cetak Kartu Anggota: ${member.name}`, "info");
                  } else if (activePrintJob.type === "mutasi") {
                    addAuditLog("MUTASI_PERSONAL", `Membuka dialog cetak Buku Mutasi Simpanan Anggota: ${member.name}`, "info");
                  } else {
                    addAuditLog("MUTASI_PERSONAL", `Membuka dialog cetak Berita Acara Keluar Anggota: ${member.name}`, "info");
                  }
                  window.print();
                }}
                className="px-4 py-2 bg-primary hover:opacity-90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                </svg>
                <span>Cetak Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
