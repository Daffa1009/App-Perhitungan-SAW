/** Format angka pada sel berbentuk teks. Sel angka asli dari Excel tidak terpengaruh. */
export type NumberStyle = "id" | "en"; // id: 1.300.000,5  |  en: 1,300,000.5

const PATTERNS: Record<NumberStyle, RegExp> = {
  id: /^-?([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d+)?$/,
  en: /^-?([1-9]\d{0,2}(,\d{3})+|\d+)(\.\d+)?$/,
};

function clean(text: string): string {
  return text.trim().replace(/^rp\.?\s*/i, "");
}

/** Mengembalikan null bila nilai bukan angka yang sah. Tidak pernah menebak. */
export function parseNumber(value: unknown, style: NumberStyle): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = clean(value);
  if (!PATTERNS[style].test(text)) return null;
  const normalized =
    style === "id" ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  const result = Number(normalized);
  return Number.isFinite(result) ? result : null;
}

/**
 * Menebak format angka dari seluruh sel teks.
 * `ambiguous` bernilai true bila ada nilai seperti "1.300" yang sah di kedua format
 * dengan hasil berbeda, dan tidak ada bukti lain yang memastikannya.
 */
export function detectNumberStyle(values: unknown[]): { style: NumberStyle; ambiguous: boolean } {
  let onlyId = 0;
  let onlyEn = 0;
  let different = 0;
  for (const value of values) {
    if (typeof value !== "string") continue;
    const id = parseNumber(value, "id");
    const en = parseNumber(value, "en");
    if (id !== null && en === null) onlyId++;
    else if (en !== null && id === null) onlyEn++;
    else if (id !== null && en !== null && id !== en) different++;
  }
  const style: NumberStyle = onlyEn > onlyId ? "en" : "id";
  const conflict = onlyId > 0 && onlyEn > 0;
  const noEvidence = onlyId === 0 && onlyEn === 0;
  return { style, ambiguous: conflict || (different > 0 && noEvidence) };
}
