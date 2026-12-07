/**
 * Domain: identitas yang terbaca dari e-KTP dan aturan untuk mengurainya.
 *
 * parseKtpText adalah fungsi murni (tanpa React, browser, atau jaringan):
 * menerima teks mentah hasil OCR dan mengembalikan field identitas. Aturan
 * di sini (format NIK 16 digit, koreksi salah baca OCR seperti O->0, I/l->1,
 * pemetaan agama/status perkawinan) adalah aturan bisnis, sehingga diletakkan
 * di domain layer, bukan di komponen UI.
 */
export type KtpIdentity = {
  nik: string;
  name: string;
  birthPlace: string;
  birthDate: string;
  gender: "laki-laki" | "perempuan";
  address: string;
  bloodType: string;
  religion: string;
  maritalStatus: string;
  occupation: string;
};

export const parseKtpText = (text: string): KtpIdentity => {
  const result: KtpIdentity = {
    nik: "",
    name: "",
    birthPlace: "",
    birthDate: "",
    gender: "laki-laki" as "laki-laki" | "perempuan",
    address: "",
    bloodType: "-",
    religion: "Islam",
    maritalStatus: "Belum Kawin",
    occupation: "",
  };

  // Clean and split lines
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  // 1. EXTRACT NIK (Resilient to common character/number misreadings like l/I/i -> 1 and o/O -> 0)
  let cleanedTextForNik = text.replace(/[\s:\-]/g, "");
  
  // Fuzzy search for 16-character sequence that matches typical NIK numbers
  const fuzzyNikMatches = cleanedTextForNik.match(/[0-9IlioOsSbB]{16}/);
  if (fuzzyNikMatches) {
    let rawNik = fuzzyNikMatches[0];
    let sanitizedNik = rawNik
      .replace(/[IlisS]/g, "1")
      .replace(/[oO]/g, "0")
      .replace(/[bB]/g, "6")
      .replace(/[^0-9]/g, "");
    if (sanitizedNik.length === 16) {
      result.nik = sanitizedNik;
    }
  }

  // Fallback: If no fuzzy sequence matches, look for lines containing NIK labels
  if (!result.nik) {
    const nikLine = lines.find((l) => {
      const lower = l.toLowerCase();
      return lower.includes("nik") || lower.includes("n1k") || lower.includes("n.i.k") || lower.includes("nık");
    });
    if (nikLine) {
      const numbers = nikLine
        .replace(/[IlisS]/g, "1")
        .replace(/[oO]/g, "0")
        .replace(/[bB]/g, "6")
        .replace(/[^0-9]/g, "");
      if (numbers.length >= 15) {
        result.nik = numbers.slice(0, 16);
      }
    }
  }

  // 2. EXTRACT NAMA (Fuzzy search for Nama keyword, fallback to line directly below NIK)
  let nikLineIndex = lines.findIndex((l) => {
    const lower = l.toLowerCase();
    return lower.includes("nik") || lower.includes("n1k") || lower.includes("n.i.k") || (result.nik && l.includes(result.nik));
  });

  const namaLineIndex = lines.findIndex((l) => {
    const lower = l.toLowerCase();
    return (lower.includes("nama") || lower.includes("nara") || lower.includes("nema") || lower.includes("narn") || lower.includes("nania")) && 
           !lower.includes("jenis") && !lower.includes("ibu") && !lower.includes("bapa") && !lower.includes("darah");
  });

  let rawNama = "";
  if (namaLineIndex !== -1) {
    rawNama = lines[namaLineIndex].replace(/^(nama|nara|nema|narn|nania|name)\s*[:\-]?/i, "").trim();
    if (!rawNama && namaLineIndex + 1 < lines.length) {
      rawNama = lines[namaLineIndex + 1];
    }
  } else if (nikLineIndex !== -1 && nikLineIndex + 1 < lines.length) {
    // Direct Layout Fallback: Standard KTP has Nama exactly on the line following NIK
    const candidateLine = lines[nikLineIndex + 1];
    if (!candidateLine.toLowerCase().includes("lahir") && !candidateLine.toLowerCase().includes("tempat") && !candidateLine.toLowerCase().includes("kelamin")) {
      rawNama = candidateLine;
    }
  }

  if (rawNama) {
    result.name = rawNama
      .replace(/[^a-zA-Z\s]/g, "") // Keep only alphabet and spaces
      .replace(/\b(nama|nara|nema|narn|nania|name|nik)\b/gi, "") // Remove accidental header captures
      .replace(/\s+/g, " ") // Clean duplicate spaces
      .trim()
      .toUpperCase();
  }

  // 3. EXTRACT TEMPAT & TANGGAL LAHIR
  // 3. EXTRACT TEMPAT & TANGGAL LAHIR
  const lahirIndex = lines.findIndex((l) => {
    const lower = l.toLowerCase();
    return lower.includes("lahir") || lower.includes("tempat") || lower.includes("tgl") || lower.includes("tgi");
  });

  if (lahirIndex !== -1) {
    let targetLine = lines[lahirIndex];
    let dateMatch = targetLine.match(/(\d{2})[\s\-\/](\d{2})[\s\-\/](\d{4})/);
    
    // If date is not on the same line as the label, it might have been split to the next line
    if (!dateMatch && lahirIndex + 1 < lines.length) {
      targetLine = lines[lahirIndex + 1];
      dateMatch = targetLine.match(/(\d{2})[\s\-\/](\d{2})[\s\-\/](\d{4})/);
    }
    
    if (dateMatch) {
      const dateStr = dateMatch[0];
      const day = dateMatch[1];
      const month = dateMatch[2];
      const year = dateMatch[3];
      result.birthDate = `${year}-${month}-${day}`;

      // Extract the place (everything before the date on that line). Prefer
      // splitting on the last ":" when present, the colon survives OCR far
      // more reliably than the label text itself, which can fuse with nearby
      // characters (e.g. "Tempat/Tgl Lahir" -> "TempatTgiiahir") and cause the
      // label-stripping regex below to cut in the wrong place.
      const beforeDate = targetLine.split(dateStr)[0];
      const beforeDateColonIdx = beforeDate.lastIndexOf(":");
      const placeSource =
        beforeDateColonIdx !== -1
          ? beforeDate.slice(beforeDateColonIdx + 1)
          : beforeDate.replace(/.*(lahir|tgl|tanggal|tgi)\s*[:\-]?/i, ""); // Remove label if it's on this line
      let cleanPlace = placeSource
        .replace(/[^a-zA-Z\s]/g, "") // Keep only letters
        .trim()
        .toUpperCase();

      // If cleanPlace is empty, it means the place was on the previous line!
      // e.g. Line 1: "Tempat/Tgl Lahir : LOREM,"
      //      Line 2: "25-10-1990"
      if (!cleanPlace && targetLine === lines[lahirIndex + 1]) {
        const labelLine = lines[lahirIndex];
        const labelColonIdx = labelLine.lastIndexOf(":");
        cleanPlace = (
          labelColonIdx !== -1
            ? labelLine.slice(labelColonIdx + 1)
            : labelLine.replace(/.*(lahir|tgl|tanggal|tgi)\s*[:\-]?/i, "")
        )
          .replace(/[^a-zA-Z\s]/g, "")
          .trim()
          .toUpperCase();
      }

      if (cleanPlace) {
        result.birthPlace = cleanPlace;
      }
    } else {
      // Ultimate fallback: just take text after label
      const cleanLahir = lines[lahirIndex].replace(/.*(lahir|tgl|tanggal|tgi)\s*[:\-]?/i, "").trim();
      const commaParts = cleanLahir.split(",");
      if (commaParts.length > 0) {
        result.birthPlace = commaParts[0].replace(/[^a-zA-Z\s]/g, "").trim().toUpperCase();
      }
    }
  }

  // Secondary fallback for Date scan (anywhere in KTP text) if everything else failed
  if (!result.birthDate) {
    const globalDateMatch = text.match(/(\d{2})[\s\-\/](\d{2})[\s\-\/](\d{4})/);
    if (globalDateMatch) {
      const day = globalDateMatch[1];
      const month = globalDateMatch[2];
      const year = globalDateMatch[3];
      result.birthDate = `${year}-${month}-${day}`;
      
      // Try to grab the word immediately before this date
      const fullText = text.replace(/\n/g, " ");
      const placeMatch = fullText.match(new RegExp(`([a-zA-Z]+)[^a-zA-Z0-9]*${globalDateMatch[0]}`));
      if (placeMatch && !result.birthPlace) {
         result.birthPlace = placeMatch[1].toUpperCase();
      }
    }
  }

  // 4. EXTRACT JENIS KELAMIN
  const lowerText = text.toLowerCase();
  if (lowerText.includes("perempuan") || lowerText.includes("wanita") || lowerText.includes("puan") || lowerText.includes("prp") || lowerText.includes("remp")) {
    result.gender = "perempuan";
  } else {
    result.gender = "laki-laki";
  }

  // 5. EXTRACT ALAMAT LENGKAP (component-based: each sub-field (Alamat, RT/RW,
  // Kel/Desa, Kecamatan) is read from its own line independently, so extraction
  // doesn't depend on an "Agama" line existing right after the address block).
  // Label matching anchors on whichever part of each label survives OCR most
  // reliably (e.g. "RT" alone, "Desa" alone) instead of the full label, because
  // Tesseract frequently misreads individual letters (RW -> AW, Kel -> Kal) while
  // the rest of the line stays legible.
  const extractLabelValue = (labelPattern: RegExp, excludePattern?: RegExp): string => {
    const idx = lines.findIndex((l) => {
      if (excludePattern && excludePattern.test(l)) return false;
      return labelPattern.test(l);
    });
    if (idx === -1) return "";
    const match = lines[idx].match(labelPattern);
    // Slice everything AFTER the matched label, so OCR garbage sitting before the
    // label on the same line (stray "|", misread prefix fragments) gets discarded
    // along with the label itself, instead of just removing the label substring.
    let value = match
      ? lines[idx].slice((match.index ?? 0) + match[0].length)
      : lines[idx];
    value = value.replace(/^[\s:;\-|.=]+/, "").trim();
    if (!value && idx + 1 < lines.length) {
      value = lines[idx + 1].trim();
    }
    return value;
  };

  // Strip short (1-2 char) trailing tokens, which are almost always leftover
  // watermark/line noise rather than real address text (e.g. "BLOK SITINGAL BY").
  // Looped because noise often chains multiple short fragments in a row
  // (e.g. "PLUMBON I AS O" -> "PLUMBON").
  const stripTrailingNoise = (value: string): string => {
    let result = value;
    let previous: string;
    do {
      previous = result;
      result = result.replace(/\s+[A-Z0-9]{1,2}$/i, "").trim();
    } while (result !== previous);
    return result;
  };

  const coreAlamat = stripTrailingNoise(
    extractLabelValue(/(alamat|alama|alarnat|alamt)/i, /provinsi|kabupaten|kota/i)
      .replace(/rt\s*\/?\s*rw.*/i, "") // avoid swallowing RT/RW if it leaked onto the same line
      .replace(/[^a-zA-Z0-9\s.,]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase()
  );

  // RT/RW: anchor on the standalone "RT" token (very OCR-stable) and pull the
  // digit pair straight from that line, "RW" itself is frequently misread
  // (e.g. "AW"), so we don't require it to match at all. Also check the next
  // line, since some OCR engines (e.g. OCR.space) put the label and value on
  // separate lines instead of the same one.
  const rtRwLineIdx = lines.findIndex((l) => /\brt\b/i.test(l));
  let rtRwDigitMatch: RegExpMatchArray | null = null;
  if (rtRwLineIdx !== -1) {
    rtRwDigitMatch = lines[rtRwLineIdx].match(/(\d{1,3})\s*\/\s*(\d{1,3})/);
    if (!rtRwDigitMatch && rtRwLineIdx + 1 < lines.length) {
      rtRwDigitMatch = lines[rtRwLineIdx + 1].match(/(\d{1,3})\s*\/\s*(\d{1,3})/);
    }
  }
  const rtRw = rtRwDigitMatch
    ? `${rtRwDigitMatch[1].padStart(3, "0")}/${rtRwDigitMatch[2].padStart(3, "0")}`
    : "";

  // Kel/Desa: anchor on "desa"/"kelurahan" alone, "Kel" is frequently misread
  // (e.g. "Kal") while "Desa" itself tends to survive intact.
  const kelDesa = stripTrailingNoise(
    extractLabelValue(/kel\s*[/|I1l\\]?\s*desa|kelurahan|desa/i)
      .replace(/[^a-zA-Z0-9\s.]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase()
  );

  const kecamatan = stripTrailingNoise(
    extractLabelValue(/kecamatan|kecam|kec\./i)
      .replace(/[^a-zA-Z0-9\s.]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase()
  );

  const addressParts = [
    coreAlamat,
    rtRw && `RT/RW ${rtRw}`,
    kelDesa && `DESA/KEL ${kelDesa}`,
    kecamatan && `KEC. ${kecamatan}`,
  ].filter((part): part is string => Boolean(part));

  if (addressParts.length > 0) {
    result.address = addressParts.join(", ");
  } else {
    // Fallback for run-on OCR output where the whole address landed on one line:
    // grab everything sandwiched between "Alamat" and "Agama"/"Status"/"Kawin"
    const rawTextClean = text.replace(/\n/g, " ");
    const blockMatch = rawTextClean.match(/(alamat|alama|alarnat|alamt)[\s:;\-|]*(.*?)(agama|agam|status|kawin)/i);
    if (blockMatch) {
      result.address = blockMatch[2]
        .replace(/[^A-Z0-9\s.,/]/gi, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
    }
  }

  // 6. EXTRACT GOLONGAN DARAH
  const darahLine = lines.find((l) => l.toLowerCase().includes("darah") || l.toLowerCase().includes("gol"));
  if (darahLine) {
    const match = darahLine.match(/gol\s*\.?\s*darah\s*[:\-]?\s*(ab|a|b|o|-)/i);
    if (match) {
      result.bloodType = match[1].toUpperCase();
    }
  }
  if (!result.bloodType || result.bloodType === "-") {
    const contextMatch = text.match(/gol[.\s]*darah[:\s]*(ab|a|b|o|-)/i);
    if (contextMatch) {
      result.bloodType = contextMatch[1].toUpperCase();
    }
  }

  // 7. EXTRACT AGAMA. Pakai extractLabelValue (bukan cek baris yang sama saja),
  // OCR.space sering naruh label dan nilai di baris terpisah (mis. "Agama" lalu
  // ": ISLAM" di baris berikutnya), dan tanpa fallback ke baris berikutnya ini
  // gagal diam-diam (kebetulan tidak kelihatan sebelumnya karena default-nya
  // sudah "Islam").
  const cleanAgama = extractLabelValue(/agama/i).toLowerCase();
  if (cleanAgama.includes("islam")) result.religion = "Islam";
  else if (cleanAgama.includes("kristen")) result.religion = "Kristen";
  else if (cleanAgama.includes("katolik")) result.religion = "Katolik";
  else if (cleanAgama.includes("hindu")) result.religion = "Hindu";
  else if (cleanAgama.includes("buda") || cleanAgama.includes("buddha")) result.religion = "Buddha";
  else if (cleanAgama.includes("khong") || cleanAgama.includes("kong")) result.religion = "Khonghucu";

  // 8. EXTRACT STATUS PERKAWINAN
  const statusLine = lines.find((l) => l.toLowerCase().includes("status") && (l.toLowerCase().includes("kawin") || l.toLowerCase().includes("pernikahan") || l.toLowerCase().includes("perkawinan")));
  if (statusLine) {
    const cleanStatus = statusLine.toLowerCase();
    if (cleanStatus.includes("belum kawin") || cleanStatus.includes("belum")) {
      result.maritalStatus = "Belum Kawin";
    } else if (cleanStatus.includes("cerai hidup")) {
      result.maritalStatus = "Cerai Hidup";
    } else if (cleanStatus.includes("cerai mati")) {
      result.maritalStatus = "Cerai Mati";
    } else if (cleanStatus.includes("kawin")) {
      result.maritalStatus = "Kawin";
    }
  }

  // 9. EXTRACT PEKERJAAN. Sama seperti Agama di atas, pakai extractLabelValue
  // supaya nilai yang ada di baris berikutnya (bukan di baris label yang sama)
  // tetap ketemu.
  const cleanPekerjaan = extractLabelValue(/pekerjaan|pekerja/i).toUpperCase();
  result.occupation = cleanPekerjaan.replace(/[^a-zA-Z\s/]/g, "").replace(/\s+/g, " ").trim();

  return result;
};
