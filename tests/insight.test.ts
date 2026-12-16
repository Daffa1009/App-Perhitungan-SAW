import { describe, expect, it } from "vitest";
import { DEMO_CRITERIA, DEMO_RAW } from "@/lib/demo";
import {
  buildInsightPrompt,
  buildInsightSummary,
  cleanApiKey,
  criteriaSignature,
  datasetSignature,
  insightSignature,
  normalizeInsightSummary,
  parseInsight,
} from "@/lib/insight";
import { analyze, type Analysis } from "@/lib/prepare";
import { buildTable } from "@/lib/table";
import type { Config, Criterion } from "@/lib/types";

const table = buildTable(DEMO_RAW, 1);
const config: Config = { nameColumn: 0, infoColumns: [], criteria: DEMO_CRITERIA, numberStyle: "id" };
const source = { fileName: "contoh-beasiswa", sheetName: "Beasiswa", headerRow: 1 };

function run(c: Config = config, t = table): Analysis {
  const outcome = analyze(t, c);
  if (!outcome.ok) throw new Error(outcome.errors.join("\n"));
  return outcome.analysis;
}

const criterion = (patch: Partial<Criterion> = {}): Criterion => ({
  column: 1,
  name: "Nilai",
  type: "benefit",
  weight: "1",
  mode: "direct",
  categories: {},
  ranges: [],
  rangeElse: "",
  ...patch,
});

describe("ringkasan hasil untuk AI", () => {
  const analysis = run();
  const summary = buildInsightSummary(analysis, {
    fileName: "contoh-beasiswa",
    sheetName: "Beasiswa",
    decimals: 4,
  });

  it("memuat kasus, kriteria, bobot, dan jenis", () => {
    expect(summary.kasus).toEqual({
      namaFile: "contoh-beasiswa",
      namaSheet: "Beasiswa",
      jumlahAlternatif: 3,
      jumlahKriteria: 3,
    });
    expect(summary.kriteria.map((c) => [c.kode, c.nama, c.jenis])).toEqual([
      ["C1", "Nilai Rapor", "Benefit"],
      ["C2", "Penghasilan Orang Tua", "Cost"],
      ["C3", "Jumlah Tanggungan", "Benefit"],
    ]);
    expect(summary.kriteria.map((c) => c.bobot)).toEqual([0.5, 0.3, 0.2]);
    expect(summary.kriteria.map((c) => c.acuan)).toEqual([93, 800000, 3]);
  });

  it("mengirim peringkat teratas, selisih nilai V, dan rincian X/R alternatif utama", () => {
    expect(summary.peringkat.map((p) => [p.peringkat, p.kode, p.nama])).toEqual([
      [1, "A3", "Bambang"],
      [2, "A1", "Heru"],
      [3, "A2", "Andi"],
    ]);
    const top = analysis.result.scores[analysis.result.order[0]];
    expect(summary.peringkat[0].nilaiV).toBeCloseTo(0.8903225806, 9);
    expect(summary.peringkat[0].selisihV).toBe(0);
    expect(summary.peringkat[1].selisihV).toBeCloseTo(top - analysis.result.scores[0], 12);
    expect(summary.alternatifUtama[0].kode).toBe("A3");
    expect(summary.alternatifUtama[0].nilaiX.C1).toBe(85);
    expect(summary.alternatifUtama[0].nilaiX.C2).toBe(800000);
    expect(summary.alternatifUtama[0].nilaiR.C2).toBeCloseTo(1, 12);
    expect(summary.alternatifUtama[0].kontribusi.C1).toBeCloseTo(0.5 * (85 / 93), 12);
  });

  it("hanya mengirim 5 peringkat dan 3 alternatif utama untuk data besar", () => {
    const raw = [["Nama", "Nilai"], ...["A", "B", "C", "D", "E", "F"].map((name, i) => [name, 10 + i])];
    const bigConfig: Config = {
      nameColumn: 0,
      infoColumns: [],
      numberStyle: "id",
      criteria: [criterion()],
    };
    const big = buildInsightSummary(run(bigConfig, buildTable(raw, 1)), {
      fileName: "besar",
      sheetName: "Data",
    });
    expect(big.peringkat).toHaveLength(5);
    expect(big.alternatifUtama).toHaveLength(3);
    expect(big.alternatifUtama[0].kode).toBe("A6");
    expect(big.catatan.join(" ")).toContain("5 teratas dari 6");
    expect(big.catatan.join(" ")).toContain("3 alternatif teratas");
  });

  it("menandai seri dan komposisi benefit/cost", () => {
    const raw = [["Nama", "Nilai"], ["A", 10], ["B", 10], ["C", 5]];
    const tieConfig: Config = {
      nameColumn: 0,
      infoColumns: [],
      numberStyle: "id",
      criteria: [criterion()],
    };
    const tie = buildInsightSummary(run(tieConfig, buildTable(raw, 1)), { fileName: "seri" });
    expect(tie.peringkat[0].selisihV).toBe(0);
    expect(tie.peringkat[1].selisihV).toBe(0);
    expect(tie.catatan.join(" ")).toContain("seri");
    expect(tie.catatan.join(" ")).toContain("1 benefit dan 0 cost");
  });

  it("dapat divalidasi ulang di sisi server", () => {
    const normalized = normalizeInsightSummary(summary);
    expect(normalized).toEqual(summary);
    expect(normalizeInsightSummary({ ...summary, kriteria: [] })).toBeNull();
    expect(normalizeInsightSummary({ ...summary, peringkat: [{ ...summary.peringkat[0], nilaiV: "x" }] })).toBeNull();
    expect(normalizeInsightSummary({ ...summary, alternatifUtama: [{ ...summary.alternatifUtama[0], nilaiX: { C1: "x" } }] })).toBeNull();
  });

  it("prompt menyebut tiga bagian wajib dan memuat ringkasan", () => {
    const prompt = buildInsightPrompt(summary);
    expect(prompt).toContain("contoh-beasiswa");
    expect(prompt).toContain("Ringkasan");
    expect(prompt).toContain("penyebab");
    expect(prompt).toContain("saran");
    expect(prompt).toContain('"ringkasan"');
    expect(prompt).toContain('"penyebab"');
    expect(prompt).toContain('"saran"');
  });
});

describe("membaca respons model", () => {
  it("membaca JSON murni dan yang dibungkus code fence", () => {
    expect(
      parseInsight('{"ringkasan":["a"],"penyebab":["b"],"saran":["c"]}'),
    ).toEqual({ ringkasan: ["a"], penyebab: ["b"], saran: ["c"] });
    expect(
      parseInsight('```json\n{"ringkasan":["a"],"penyebab":["b"],"saran":["c"]}\n```'),
    ).toEqual({ ringkasan: ["a"], penyebab: ["b"], saran: ["c"] });
  });

  it("menerima nama kunci Indonesia dan nilai berupa teks berpoin", () => {
    const parsed = parseInsight(
      '{"Ringkasan Hasil":"- A menang\\n- B kalah","Penyebab Utama":["Bobot C1"],"Saran & Pertimbangan Keputusan":["Uji bobot"]}',
    );
    expect(parsed).toEqual({
      ringkasan: ["A menang", "B kalah"],
      penyebab: ["Bobot C1"],
      saran: ["Uji bobot"],
    });
  });

  it("membaca teks dengan judul markdown bila bukan JSON", () => {
    const parsed = parseInsight(
      [
        "## Ringkasan Hasil",
        "- Bambang unggul",
        "## Penyebab Utama",
        "1. Nilai rapor dominan",
        "## Saran & Pertimbangan Keputusan",
        "- Uji sensitivitas bobot",
      ].join("\n"),
    );
    expect(parsed).toEqual({
      ringkasan: ["Bambang unggul"],
      penyebab: ["Nilai rapor dominan"],
      saran: ["Uji sensitivitas bobot"],
    });
  });

  it("menolak respons kosong dan tetap menampilkan teks bebas", () => {
    expect(() => parseInsight("   ")).toThrow();
    expect(parseInsight("Hanya teks bebas.")).toEqual({
      ringkasan: ["Hanya teks bebas."],
      penyebab: [],
      saran: [],
    });
  });
});

describe("kunci API dan sidik perubahan", () => {
  it("membersihkan spasi, baris baru, kutip, dan awalan variabel", () => {
    expect(cleanApiKey('  "AIza-test_key"\n')).toBe("AIza-test_key");
    expect(cleanApiKey("\nGEMINI_API_KEY = 'abc def'\r\n")).toBe("abcdef");
    expect(cleanApiKey("Bearer abc-def")).toBe("abc-def");
    expect(cleanApiKey(undefined)).toBe("");
  });

  it("sidik berubah bila data, kriteria, atau bobot berubah", () => {
    const base = insightSignature(table, config, source);
    const same = insightSignature(buildTable(DEMO_RAW, 1), { ...config }, { ...source });
    expect(base).toBe(same);

    const weightChanged = insightSignature(
      table,
      { ...config, criteria: config.criteria.map((c, i) => (i === 0 ? { ...c, weight: "6" } : c)) },
      source,
    );
    expect(weightChanged).not.toBe(base);

    const typeChanged = insightSignature(
      table,
      { ...config, criteria: config.criteria.map((c, i) => (i === 0 ? { ...c, type: "cost" } : c)) },
      source,
    );
    expect(typeChanged).not.toBe(base);

    const otherData = buildTable([...DEMO_RAW, ["Dodi", 80, 1000000, 4]], 1);
    expect(datasetSignature(otherData, source)).not.toBe(datasetSignature(table, source));

    const otherSheet = { ...source, sheetName: "Sheet2" };
    expect(datasetSignature(table, otherSheet)).not.toBe(datasetSignature(table, source));
    expect(criteriaSignature({ ...config, numberStyle: "en" })).not.toBe(criteriaSignature(config));
  });
});
