/** Inti metode Simple Additive Weighting. Tidak bergantung pada UI maupun format file. */
import type { CriterionType } from "./types";

export interface SawCriterion {
  type: CriterionType;
  /** Bobot mentah, boleh skala apa pun (5/3/2, 50/30/20, 0.5/0.3/0.2). */
  weight: number;
}

export interface SawResult {
  /** w_j = bobot_j / jumlah bobot, sehingga total = 1. */
  weights: number[];
  /** Pembagi (benefit: max kolom) atau pembilang (cost: min kolom). */
  references: number[];
  /** Matriks R. */
  normalized: number[][];
  /** w_j x r_ij */
  weighted: number[][];
  /** V_i */
  scores: number[];
  /** Peringkat tiap alternatif, urutan sama dengan input. Nilai V sama = peringkat sama. */
  ranks: number[];
  /** Indeks alternatif, diurutkan dari V terbesar. */
  order: number[];
}

/** Selisih di bawah ini dianggap seri (menutup galat floating point). */
export const TIE_EPSILON = 1e-10;

export function calculateSaw(matrix: number[][], criteria: SawCriterion[]): SawResult {
  if (criteria.length === 0) throw new Error("Minimal satu kriteria diperlukan.");
  if (matrix.length === 0) throw new Error("Data alternatif kosong.");
  if (matrix.some((row) => row.length !== criteria.length))
    throw new Error("Ukuran matriks tidak sesuai dengan jumlah kriteria.");
  if (matrix.some((row) => row.some((x) => !Number.isFinite(x) || x < 0)))
    throw new Error("Nilai matriks harus angka dan tidak boleh negatif.");
  if (criteria.some((c) => !Number.isFinite(c.weight) || c.weight <= 0))
    throw new Error("Setiap bobot harus lebih besar dari 0.");

  const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0);
  const weights = criteria.map((c) => c.weight / totalWeight);

  const references = criteria.map((criterion, j) => {
    let reference = matrix[0][j];
    for (const row of matrix) {
      reference =
        criterion.type === "benefit" ? Math.max(reference, row[j]) : Math.min(reference, row[j]);
    }
    if (reference <= 0) {
      throw new Error(
        criterion.type === "benefit"
          ? `Kriteria ke-${j + 1} (benefit): nilai maksimum harus lebih besar dari 0.`
          : `Kriteria ke-${j + 1} (cost): semua nilai harus lebih besar dari 0.`,
      );
    }
    return reference;
  });

  // Benefit: r = x / max   |   Cost: r = min / x
  const normalized = matrix.map((row) =>
    row.map((x, j) => (criteria[j].type === "benefit" ? x / references[j] : references[j] / x)),
  );
  const weighted = normalized.map((row) => row.map((r, j) => weights[j] * r));
  // V_i = jumlah (w_j x r_ij). Tidak ada pembulatan di tengah perhitungan.
  const scores = weighted.map((row) => row.reduce((sum, v) => sum + v, 0));

  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const ranks = new Array<number>(scores.length);
  order.forEach((index, position) => {
    const previous = order[position - 1];
    ranks[index] =
      position > 0 && Math.abs(scores[previous] - scores[index]) < TIE_EPSILON
        ? ranks[previous]
        : position + 1;
  });
  // Alternatif yang seri ditampilkan sesuai urutan data asli.
  order.sort((a, b) => ranks[a] - ranks[b] || a - b);

  return { weights, references, normalized, weighted, scores, ranks, order };
}
