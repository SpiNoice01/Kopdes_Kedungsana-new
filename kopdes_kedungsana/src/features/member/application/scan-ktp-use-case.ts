import { parseKtpText, type KtpIdentity } from "../domain/ktp-parser";
import type { KtpOcrService } from "../domain/ktp-ocr-service";

type ScanKtpResult =
  | { success: true; identity: KtpIdentity; rawText: string }
  | { success: false; message: string };

/**
 * Use case pemindaian e-KTP: membaca teks lewat layanan OCR, lalu mengurainya
 * menjadi data identitas. Hasilnya hanya untuk mengisi formulir; data belum
 * disimpan sampai admin memverifikasi dan menjalankan AddMemberByKtpUseCase.
 */
export class ScanKtpUseCase {
  constructor(private readonly ocrService: KtpOcrService) {}

  async execute(base64Image: string): Promise<ScanKtpResult> {
    if (!base64Image) {
      return { success: false, message: "Gagal membaca gambar KTP." };
    }

    try {
      const rawText = await this.ocrService.extractText(base64Image);
      return { success: true, identity: parseKtpText(rawText), rawText };
    } catch (error) {
      console.error("OCR Scan Error:", error);
      return {
        success: false,
        message: "Gagal memindai KTP. Silakan isi form manual di bawah.",
      };
    }
  }
}
