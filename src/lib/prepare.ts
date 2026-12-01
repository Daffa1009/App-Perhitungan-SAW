/** Mengubah tabel + pengaturan pengguna menjadi matriks keputusan, lengkap dengan validasi. */
import { parseNumber, type NumberStyle } from "./number";
import { calculateSaw, type SawResult } from "./saw";
import type { Cell, Config, Criterion, CriterionType, Table } from "./types";

export interface Alternative {
  code: string;
  name: string;
  info: string[];
}

export interface Analysis {
  alternatives: Alternative[];
  infoHeaders: string[];
  criteria: { code: string; name: string; type: CriterionType; weight: number; source: Criterion }[];
  /** Matriks X (setelah konversi). */
  matrix: number[][];
  result: SawResult;
}

export type Outcome = { ok: true; analysis: Analysis } | { ok: false; errors: string[] };

const MAX_EXAMPLES = 3;

export function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).trim();
}

/** Kategori unik pada sebuah kolom. Besar-kecil huruf dan spasi ganda diabaikan. */
export function categoryKey(cell: Cell): string {
  return cellText(cell).replace(/\s+/g, " ").toLowerCase();
}

export function uniqueCategories(table: Table, column: number): { key: string; label: string }[] {
  const found = new Map<string, string>();
  for (const row of table.rows) {
    const key = categoryKey(row[column]);
    if (key && !found.has(key)) found.set(key, cellText(row[column]));
  }
  return [...found].map(([key, label]) => ({ key, label }));
}

export function isNumericColumn(table: Table, column: number, style: NumberStyle): boolean {
  const filled = table.rows.filter((row) => cellText(row[column]) !== "");
  return filled.length > 0 && filled.every((row) => parseNumber(row[column], style) !== null);
}

/** Input yang diketik pengguna (bobot, skor, batas) menerima koma maupun titik desimal. */
export function parseInput(text: string): number | null {
  const normalized = text.trim().replace(",", ".");
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return null;
  return Number(normalized);
}

/** Batas rentang mengikuti format angka data, agar "2.000.000" terbaca benar. */
export function parseBound(text: string, style: NumberStyle): number | null {
  return parseNumber(text, style);
}

function makeConverter(
  criterion: Criterion,
  style: NumberStyle,
  label: string,
  errors: string[],
): ((cell: Cell) => number | null) | null {
  if (criterion.mode === "category") {
    const scores = new Map<string, number>();
    for (const [key, text] of Object.entries(criterion.categories)) {
      const score = parseInput(text);
      if (score !== null) scores.set(key, score);
    }
    return (cell) => scores.get(categoryKey(cell)) ?? null;
  }
  if (criterion.mode === "range") {
    const rules = criterion.ranges.map((rule) => ({
      upTo: parseBound(rule.upTo, style),
      score: parseInput(rule.score),
    }));
    const otherwise = parseInput(criterion.rangeElse);
    if (rules.length === 0 || otherwise === null || rules.some((r) => r.upTo === null || r.score === null)) {
      errors.push(`${label}: lengkapi semua batas dan skor rentang dengan angka (batas mengikuti "Format angka").`);
      return null;
    }
    if (rules.some((r, i) => i > 0 && r.upTo! <= rules[i - 1].upTo!)) {
      errors.push(`${label}: batas rentang harus berurutan dari kecil ke besar.`);
      return null;
    }
    return (cell) => {
      const value = parseNumber(cell, style);
      if (value === null) return null;
      return rules.find((r) => value <= r.upTo!)?.score ?? otherwise;
    };
  }
  return (cell) => parseNumber(cell, style);
}

export function analyze(table: Table, config: Config): Outcome {
  const errors: string[] = [];
  const { criteria, numberStyle } = config;

  if (table.rows.length < 2) errors.push("Minimal 2 baris alternatif diperlukan untuk perankingan.");
  if (criteria.length === 0) errors.push("Pilih minimal satu kolom sebagai kriteria.");

  const columns: (number | null)[][] = [];
  const weights: number[] = [];

  criteria.forEach((criterion, j) => {
    const label = `C${j + 1} (${criterion.name.trim() || table.headers[criterion.column]})`;
    if (!criterion.type) errors.push(`${label}: pilih jenisnya, Benefit atau Cost.`);

    const weight = parseInput(criterion.weight);
    if (weight === null || weight <= 0) errors.push(`${label}: bobot harus angka lebih besar dari 0.`);
    weights.push(weight ?? 0);

    const convert = makeConverter(criterion, numberStyle, label, errors);
    if (!convert) return;

    const bad: Record<"empty" | "invalid" | "negative" | "zero", string[]> = {
      empty: [],
      invalid: [],
      negative: [],
      zero: [],
    };
    const values = table.rows.map((row, i) => {
      const cell = row[criterion.column];
      const where = `baris ${table.rowNumbers[i]}`;
      const text = cellText(cell);
      if (text === "") {
        bad.empty.push(where);
        return null;
      }
      const value = convert(cell);
      if (value === null) bad.invalid.push(`${where} "${text}"`);
      else if (value < 0) bad.negative.push(where);
      else if (value === 0 && criterion.type === "cost") bad.zero.push(where);
      return value;
    });
    columns[j] = values;

    const report = (list: string[], message: string) => {
      if (list.length === 0) return;
      const more = list.length > MAX_EXAMPLES ? `, dan ${list.length - MAX_EXAMPLES} lainnya` : "";
      errors.push(`${label}: ${message} (${list.slice(0, MAX_EXAMPLES).join(", ")}${more}).`);
    };
    report(bad.empty, "ada sel kosong, lengkapi di file");
    report(
      bad.invalid,
      criterion.mode === "category"
        ? "ada kategori yang belum diberi skor"
        : 'ada nilai yang bukan angka. Periksa "Format angka", atau pakai konversi "Teks ke skor"',
    );
    report(bad.negative, "nilai negatif tidak didukung rumus SAW ini");
    report(bad.zero, "nilai 0 pada Cost tidak bisa dihitung dengan rumus min/x");

    if (criterion.type === "benefit" && values.every((v) => v === 0)) {
      errors.push(`${label}: semua nilai 0, sehingga x/max tidak bisa dihitung.`);
    }
  });

  if (errors.length > 0) return { ok: false, errors };

  const matrix = table.rows.map((_, i) => criteria.map((_, j) => columns[j][i] as number));
  const result = calculateSaw(
    matrix,
    criteria.map((c, j) => ({ type: c.type as CriterionType, weight: weights[j] })),
  );

  const alternatives = table.rows.map((row, i) => {
    const code = `A${i + 1}`;
    const name = config.nameColumn === null ? "" : cellText(row[config.nameColumn]);
    return { code, name: name || code, info: config.infoColumns.map((c) => cellText(row[c])) };
  });

  return {
    ok: true,
    analysis: {
      alternatives,
      infoHeaders: config.infoColumns.map((c) => table.headers[c]),
      criteria: criteria.map((c, j) => ({
        code: `C${j + 1}`,
        name: c.name.trim() || table.headers[c.column],
        type: c.type as CriterionType,
        weight: weights[j],
        source: c,
      })),
      matrix,
      result,
    },
  };
}
