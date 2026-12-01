import { describe, expect, it } from "vitest";
import { DEMO_CRITERIA, DEMO_RAW } from "@/lib/demo";
import { detectNumberStyle, parseNumber } from "@/lib/number";
import { analyze } from "@/lib/prepare";
import { parseCsv } from "@/lib/read-file";
import { calculateSaw } from "@/lib/saw";
import { buildTable, guessHeaderRow } from "@/lib/table";
import type { Config, Criterion } from "@/lib/types";

const table = buildTable(DEMO_RAW, 1);
const config: Config = { nameColumn: 0, infoColumns: [], criteria: DEMO_CRITERIA, numberStyle: "id" };

function run(c: Config = config, t = table) {
  const outcome = analyze(t, c);
  if (!outcome.ok) throw new Error(outcome.errors.join("\n"));
  return outcome.analysis;
}
function errorsOf(c: Config, t = table) {
  const outcome = analyze(t, c);
  return outcome.ok ? "" : outcome.errors.join("\n");
}
const criterion = (patch: Partial<Criterion>): Criterion => ({
  column: 1, name: "", type: "benefit", weight: "1", mode: "direct",
  categories: {}, ranges: [], rangeElse: "", ...patch,
});

describe("rumus SAW terhadap contoh beasiswa", () => {
  const { result } = run();

  it("mengubah bobot 5/3/2 menjadi 0,5/0,3/0,2", () => {
    expect(result.weights).toEqual([0.5, 0.3, 0.2]);
  });
  it("memakai max untuk benefit dan min untuk cost", () => {
    expect(result.references).toEqual([93, 800000, 3]);
    expect(result.normalized[0][0]).toBeCloseTo(85 / 93, 12);
    expect(result.normalized[0][1]).toBeCloseTo(8 / 13, 12);
    expect(result.normalized[1][2]).toBeCloseTo(2 / 3, 12);
  });
  it("menghasilkan V tanpa pembulatan di tengah", () => {
    // Dihitung terpisah dengan pecahan eksak.
    expect(result.scores[0]).toBeCloseTo(0.8416046319, 9); // Heru
    expect(result.scores[1]).toBeCloseTo(0.7133333333, 9); // Andi
    expect(result.scores[2]).toBeCloseTo(0.8903225806, 9); // Bambang
    expect(result.ranks).toEqual([2, 3, 1]);
  });
  it("hasil sama untuk skala bobot berbeda", () => {
    for (const weights of [["50", "30", "20"], ["0,5", "0,3", "0,2"]]) {
      const other = run({ ...config, criteria: DEMO_CRITERIA.map((c, j) => ({ ...c, weight: weights[j] })) });
      other.result.scores.forEach((v, i) => expect(v).toBeCloseTo(result.scores[i], 12));
    }
  });
  it("mengubah peringkat saat bobot diubah", () => {
    const other = run({ ...config, criteria: DEMO_CRITERIA.map((c, j) => ({ ...c, weight: ["10", "0.1", "0.1"][j] })) });
    expect(other.result.ranks[1]).toBe(1); // Andi, nilai rapor tertinggi
  });
});

describe("seri dan batasan", () => {
  it("memberi peringkat sama untuk nilai sama", () => {
    const r = calculateSaw([[1], [2], [2]], [{ type: "benefit", weight: 1 }]);
    expect(r.ranks).toEqual([3, 1, 1]);
    expect(r.order).toEqual([1, 2, 0]);
  });
  it("menganggap seri bila beda hanya galat floating point", () => {
    const r = calculateSaw([[1, 2, 3], [3, 2, 1], [3, 3, 3]], [
      { type: "benefit", weight: 0.1 }, { type: "benefit", weight: 0.2 }, { type: "benefit", weight: 0.1 },
    ]);
    expect(r.ranks[0]).toBe(r.ranks[1]);
  });
  it("menolak cost bernilai 0, benefit semua 0, dan nilai negatif", () => {
    expect(() => calculateSaw([[0], [1]], [{ type: "cost", weight: 1 }])).toThrow();
    expect(() => calculateSaw([[0], [0]], [{ type: "benefit", weight: 1 }])).toThrow();
    expect(() => calculateSaw([[-1], [1]], [{ type: "benefit", weight: 1 }])).toThrow();
  });
  it("mengizinkan sebagian benefit bernilai 0", () => {
    expect(calculateSaw([[0], [4]], [{ type: "benefit", weight: 1 }]).scores).toEqual([0, 1]);
  });
});

describe("validasi data", () => {
  const bad = buildTable([["Nama", "Nilai"], ["a", ""], ["b", "abc"], ["c", -2], ["d", 0]], 1);
  it("melaporkan setiap jenis masalah beserta nomor baris", () => {
    const message = errorsOf({ ...config, criteria: [criterion({ type: "cost" })] }, bad);
    expect(message).toContain("sel kosong, lengkapi di file (baris 2)");
    expect(message).toContain('baris 3 "abc"');
    expect(message).toContain("negatif");
    expect(message).toContain("min/x");
  });
  it("mewajibkan jenis dan bobot diisi", () => {
    const message = errorsOf({ ...config, criteria: [criterion({ type: "", weight: "" })] });
    expect(message).toContain("Benefit atau Cost");
    expect(message).toContain("bobot");
  });
  it("menolak data kurang dari 2 baris", () => {
    expect(errorsOf(config, buildTable(DEMO_RAW.slice(0, 2), 1))).toContain("Minimal 2");
  });
});

describe("konversi nilai", () => {
  it("teks ke skor, seperti contoh layanan penjual", () => {
    const t = buildTable([["HP", "Layanan"], ["A1", "Baik"], ["A2", "Sangat  Baik"], ["A3", "cukup"]], 1);
    const a = run({ ...config, criteria: [criterion({ mode: "category", categories: { baik: "4", "sangat baik": "5", cukup: "3" } })] }, t);
    expect(a.matrix.flat()).toEqual([4, 5, 3]);
  });
  it("kategori tanpa skor ditolak", () => {
    const t = buildTable([["HP", "Layanan"], ["A1", "Baik"], ["A2", "Cukup"]], 1);
    expect(errorsOf({ ...config, criteria: [criterion({ mode: "category", categories: { baik: "4" } })] }, t))
      .toContain("belum diberi skor");
  });
  it("rentang memakai batas atas yang termasuk", () => {
    const t = buildTable([["x", "Harga"], ["a", 2000000], ["b", 2000001], ["c", 5000001]], 1);
    const ranged = criterion({ mode: "range", ranges: [{ upTo: "2.000.000", score: "5" }, { upTo: "5.000.000", score: "3" }], rangeElse: "1" });
    expect(run({ ...config, criteria: [ranged] }, t).matrix.flat()).toEqual([5, 3, 1]);
  });
  it("rentang yang tidak berurutan ditolak", () => {
    const ranged = criterion({ mode: "range", ranges: [{ upTo: "5", score: "5" }, { upTo: "2", score: "3" }], rangeElse: "1" });
    expect(errorsOf({ ...config, criteria: [ranged] })).toContain("berurutan");
  });
});

describe("pembacaan angka dan file", () => {
  it("membaca format Indonesia dan Inggris tanpa menebak", () => {
    expect(parseNumber("Rp 1.300.000", "id")).toBe(1300000);
    expect(parseNumber("0,75", "id")).toBe(0.75);
    expect(parseNumber("1,300,000.5", "en")).toBe(1300000.5);
    expect(parseNumber("0.75", "id")).toBeNull();
    expect(parseNumber("2 anak", "id")).toBeNull();
  });
  it("mendeteksi format dan menandai yang ambigu", () => {
    expect(detectNumberStyle(["0.75", "1.5"])).toEqual({ style: "en", ambiguous: false });
    expect(detectNumberStyle(["0,75", "1.300"])).toEqual({ style: "id", ambiguous: false });
    expect(detectNumberStyle(["1.300", "2.500"]).ambiguous).toBe(true);
    expect(detectNumberStyle(["0,5", "0.5"]).ambiguous).toBe(true);
  });
  it("membaca CSV berpemisah titik koma dengan desimal koma", () => {
    expect(parseCsv("Nama;Nilai\nA;0,5\nB;1,25\n")[1]).toEqual(["A", "0,5"]);
    expect(parseCsv('Nama,Nilai\n"A, B",5\nC,6')[1]).toEqual(["A, B", "5"]);
  });
  it("menemukan baris judul, membuang baris kosong, menjaga nomor baris", () => {
    const raw = [["Laporan"], [], ["Nama", "Nilai", "Nilai"], ["a", 1, 2], ["", "", ""], ["b", 3, 4]];
    expect(guessHeaderRow(raw)).toBe(3);
    const t = buildTable(raw, 3);
    expect(t.headers).toEqual(["Nama", "Nilai", "Nilai (2)"]);
    expect(t.rowNumbers).toEqual([4, 6]);
  });
});
