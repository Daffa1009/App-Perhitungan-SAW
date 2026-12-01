import type { Cell, Criterion } from "./types";

/** Contoh soal beasiswa dari materi kuliah (tabel soal). */
export const DEMO_RAW: Cell[][] = [
  ["Nama", "Nilai Rapor", "Penghasilan Orang Tua", "Jumlah Tanggungan"],
  ["Heru", 85, 1300000, 3],
  ["Andi", 93, 3000000, 2],
  ["Bambang", 85, 800000, 2],
];

const base = { mode: "direct" as const, categories: {}, ranges: [{ upTo: "", score: "" }], rangeElse: "" };

export const DEMO_CRITERIA: Criterion[] = [
  { ...base, column: 1, name: "Nilai Rapor", type: "benefit", weight: "5" },
  { ...base, column: 2, name: "Penghasilan Orang Tua", type: "cost", weight: "3" },
  { ...base, column: 3, name: "Jumlah Tanggungan", type: "benefit", weight: "2" },
];
