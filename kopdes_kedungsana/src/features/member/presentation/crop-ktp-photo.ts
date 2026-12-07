/**
 * Memotong area pas foto dari gambar e-KTP memakai canvas browser.
 * Tetap di presentation layer karena bergantung pada API browser (Image, canvas).
 * Jika gagal, mengembalikan gambar utuh sebagai fallback.
 */
export const cropKtpPhoto = (imgSrc: string): Promise<string> => {
  return new Promise((resolve) => {
    const img = new globalThis.Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      // Perkiraan posisi pas foto pada e-KTP
      const cropX = img.width * 0.70;
      const cropY = img.height * 0.22;
      const cropWidth = img.width * 0.25;
      const cropHeight = img.height * 0.54;

      canvas.width = cropWidth;
      canvas.height = cropHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(imgSrc); // Fallback ke gambar utuh

      ctx.drawImage(img, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
      resolve(canvas.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => resolve(imgSrc); // Fallback
    img.src = imgSrc;
  });
};
