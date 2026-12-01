import type { Analysis } from "./prepare";

type Value = string | number;
type OutCell = { value: Value; type?: typeof String | typeof Number; format?: string; fontWeight?: "bold" } | null;

const text = (value: string): OutCell => ({ value, type: String });
const title = (value: string): OutCell => ({ value, type: String, fontWeight: "bold" });
const int = (value: number): OutCell => ({ value, type: Number });
const decimal = (value: number): OutCell => ({ value, type: Number, format: "0.0000" });
/** Matriks X dibiarkan apa adanya agar tidak ada angka yang tampak dibulatkan. */
const plain = int;

export function conversionText(analysis: Analysis, j: number): string {
  const source = analysis.criteria[j].source;
  if (source.mode === "category") {
    return Object.entries(source.categories).map(([k, v]) => `${k} = ${v}`).join("; ");
  }
  if (source.mode === "range") {
    const rules = source.ranges.map((r) => `<= ${r.upTo} -> ${r.score}`);
    return [...rules, `selebihnya -> ${source.rangeElse}`].join("; ");
  }
  return "Nilai asli";
}

export function buildSheets(analysis: Analysis, fileName: string) {
  const { alternatives, infoHeaders, criteria, matrix, result } = analysis;
  const codes = criteria.map((c) => title(c.code));

  const matrixSheet = (values: number[][], format: (v: number) => OutCell) => [
    [title("Kode"), title("Alternatif"), ...codes],
    ...alternatives.map((a, i) => [text(a.code), text(a.name), ...values[i].map(format)]),
  ];

  const ranking = [
    [title("Peringkat"), title("Kode"), title("Alternatif"), ...infoHeaders.map(title), title("Nilai V")],
    ...result.order.map((i) => [
      int(result.ranks[i]),
      text(alternatives[i].code),
      text(alternatives[i].name),
      ...alternatives[i].info.map(text),
      decimal(result.scores[i]),
    ]),
  ];

  const settings = [
    [title("Sumber data"), text(fileName)],
    [],
    ["Kode", "Kriteria", "Jenis", "Bobot input", "Bobot (w)", "Max / Min", "Konversi"].map(title),
    ...criteria.map((c, j) => [
      text(c.code),
      text(c.name),
      text(c.type === "benefit" ? "Benefit" : "Cost"),
      plain(c.weight),
      decimal(result.weights[j]),
      plain(result.references[j]),
      text(conversionText(analysis, j)),
    ]),
    [],
    [title("Rumus")],
    [text("Benefit: r = x / max(x)")],
    [text("Cost: r = min(x) / x")],
    [text("Nilai akhir: V = jumlah (w x r)")],
  ];

  const sheet = (name: string, data: OutCell[][], widths: number[]) => ({
    sheet: name,
    data,
    columns: widths.map((width) => ({ width })),
    stickyRowsCount: name === "Kriteria" ? 0 : 1,
  });
  const matrixWidths = [8, 28, ...criteria.map(() => 14)];

  return [
    sheet("Ranking", ranking, [11, 8, 28, ...infoHeaders.map(() => 18), 12]),
    sheet("Kriteria", settings, [14, 28, 10, 13, 12, 14, 50]),
    sheet("Matriks X", matrixSheet(matrix, plain), matrixWidths),
    sheet("Matriks R", matrixSheet(result.normalized, decimal), matrixWidths),
    sheet(
      "Terbobot",
      [
        [title("Kode"), title("Alternatif"), ...codes, title("Nilai V")],
        ...alternatives.map((a, i) => [
          text(a.code),
          text(a.name),
          ...result.weighted[i].map(decimal),
          decimal(result.scores[i]),
        ]),
      ],
      [...matrixWidths, 12],
    ),
  ];
}
