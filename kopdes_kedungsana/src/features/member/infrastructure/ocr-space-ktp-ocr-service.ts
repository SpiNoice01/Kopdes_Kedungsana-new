import { scanKtpImage } from "@/src/actions/ktp-ocr-actions";
import type { KtpOcrService } from "../domain/ktp-ocr-service";

/**
 * Implementasi KtpOcrService memakai OCR.space.
 *
 * Pemanggilan ke OCR.space tetap dilakukan lewat Server Action (scanKtpImage)
 * supaya API key hanya ada di server dan tidak pernah terkirim ke browser.
 */
export class OcrSpaceKtpOcrService implements KtpOcrService {
  extractText(base64Image: string): Promise<string> {
    return scanKtpImage(base64Image);
  }
}
