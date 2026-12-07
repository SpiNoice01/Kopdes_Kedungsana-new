/**
 * Port (kontrak) layanan OCR untuk membaca teks dari gambar e-KTP.
 *
 * Application layer hanya bergantung pada interface ini, bukan pada OCR.space
 * secara langsung, sehingga penyedia OCR bisa diganti (mis. Tesseract atau
 * layanan lain) cukup dengan membuat implementasi baru di infrastructure layer.
 */
export interface KtpOcrService {
  /** Mengembalikan teks mentah dari gambar e-KTP (base64 tanpa prefix data URL). */
  extractText(base64Image: string): Promise<string>;
}
