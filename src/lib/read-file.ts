import Papa from "papaparse";
import type { Cell } from "./types";

export const MAX_FILE_MB = 10;

export interface SheetSource {
  name: string;
  raw: Cell[][];
}

const DELIMITERS = [";", "\t", ",", "|"];

/**
 * Pemisah ditentukan dari baris judul, bukan dari isi data, karena koma desimal
 * ("0,5") bisa membuat tebakan otomatis salah. Bila seri, urutan DELIMITERS dipakai.
 */
export function detectDelimiter(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const bare = line.replace(/"[^"]*"/g, "");
    const counts = DELIMITERS.map((d) => bare.split(d).length - 1);
    const most = Math.max(...counts);
    if (most > 0) return DELIMITERS[counts.indexOf(most)];
  }
  return ",";
}

export function parseCsv(input: string): Cell[][] {
  let text = input.replace(/^\uFEFF/, "");
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  const parsed = Papa.parse<string[]>(text, { delimiter: hint?.[1] ?? detectDelimiter(text) });
  const broken = parsed.errors.find((e) => e.type === "Quotes");
  if (broken) throw new Error("File CSV rusak: ada tanda kutip yang tidak ditutup.");
  return parsed.data;
}

function decode(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    // CSV dari Excel versi lama sering memakai Windows-1252.
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

/** Membaca file sepenuhnya di browser. Tidak ada data yang dikirim ke server. */
export async function readFile(file: File): Promise<SheetSource[]> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`Ukuran file maksimal ${MAX_FILE_MB} MB.`);
  const extension = file.name.split(".").pop()?.toLowerCase();

  if (extension === "csv") {
    return [{ name: "CSV", raw: parseCsv(decode(await file.arrayBuffer())) }];
  }
  if (extension === "xlsx") {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    try {
      const sheets = await readXlsxFile(file);
      return sheets.map((s) => ({ name: s.sheet, raw: s.data as Cell[][] }));
    } catch {
      throw new Error("File Excel tidak bisa dibaca. Pastikan file .xlsx tidak rusak atau terkunci password.");
    }
  }
  throw new Error("Format belum didukung. Gunakan .xlsx atau .csv (file .xls: simpan ulang sebagai .xlsx).");
}
