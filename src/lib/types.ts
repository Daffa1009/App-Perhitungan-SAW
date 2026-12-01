import type { NumberStyle } from "./number";

export type Cell = string | number | boolean | Date | null;

export interface Table {
  headers: string[];
  rows: Cell[][];
  /** Nomor baris asli di file untuk setiap baris data, dipakai pada pesan kesalahan. */
  rowNumbers: number[];
}

export type CriterionType = "benefit" | "cost";
export type ConversionMode = "direct" | "category" | "range";

export interface RangeRule {
  /** Batas atas (termasuk). */
  upTo: string;
  score: string;
}

export interface Criterion {
  column: number;
  name: string;
  /** Kosong sampai pengguna memilih sendiri. */
  type: CriterionType | "";
  weight: string;
  mode: ConversionMode;
  /** Skor untuk setiap kategori teks. */
  categories: Record<string, string>;
  ranges: RangeRule[];
  /** Skor untuk nilai di atas batas terakhir. */
  rangeElse: string;
}

export interface Config {
  nameColumn: number | null;
  infoColumns: number[];
  criteria: Criterion[];
  numberStyle: NumberStyle;
}
