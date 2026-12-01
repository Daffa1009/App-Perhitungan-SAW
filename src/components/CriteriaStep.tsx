"use client";

import type { NumberStyle } from "@/lib/number";
import { isNumericColumn, parseInput, uniqueCategories } from "@/lib/prepare";
import type { Config, ConversionMode, Criterion, Table } from "@/lib/types";
import Card from "./Card";

const MAX_CATEGORIES = 50;

export function newCriterion(table: Table, column: number, style: NumberStyle): Criterion {
  return {
    column,
    name: table.headers[column],
    type: "",
    weight: "",
    mode: isNumericColumn(table, column, style) ? "direct" : "category",
    categories: {},
    ranges: [{ upTo: "", score: "" }],
    rangeElse: "",
  };
}

interface Props {
  table: Table;
  config: Config;
  onChange: (config: Config) => void;
  onCalculate: () => void;
  calculateLabel: string;
}

export default function CriteriaStep({ table, config, onChange, onCalculate, calculateLabel }: Props) {
  const { criteria } = config;
  const weights = criteria.map((c) => parseInput(c.weight));
  const total = weights.reduce<number>((sum, w) => sum + (w && w > 0 ? w : 0), 0);
  const complete = weights.every((w) => w !== null && w > 0);

  const update = (index: number, patch: Partial<Criterion>) =>
    onChange({ ...config, criteria: criteria.map((c, i) => (i === index ? { ...c, ...patch } : c)) });

  const toggleCriterion = (column: number) => {
    const exists = criteria.some((c) => c.column === column);
    onChange({
      ...config,
      criteria: exists
        ? criteria.filter((c) => c.column !== column)
        : [...criteria, newCriterion(table, column, config.numberStyle)],
    });
  };

  return (
    <Card title="2. Kriteria dan Bobot" id="kriteria">
      <label className="block">
        <span className="label">Kolom nama alternatif</span>
        <select
          className="field"
          value={config.nameColumn ?? ""}
          onChange={(e) => onChange({ ...config, nameColumn: e.target.value === "" ? null : Number(e.target.value) })}
        >
          <option value="">Tanpa nama (pakai A1, A2, ...)</option>
          {table.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
        </select>
      </label>

      <details className="mt-2">
        <summary className="text-xs font-bold text-primary">Kolom keterangan di hasil (opsional)</summary>
        <div className="mt-2 space-y-1.5">
          {table.headers.map((header, i) => (
            <label key={i} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={config.infoColumns.includes(i)}
                onChange={(e) =>
                  onChange({
                    ...config,
                    infoColumns: e.target.checked
                      ? [...config.infoColumns, i].sort((a, b) => a - b)
                      : config.infoColumns.filter((c) => c !== i),
                  })
                }
              />
              {header}
            </label>
          ))}
        </div>
      </details>

      <fieldset className="mt-3">
        <legend className="label">Klik kolom yang dijadikan kriteria</legend>
        <div className="flex flex-wrap gap-1.5">
          {table.headers.map((header, i) => (
            <button
              key={i}
              type="button"
              className="toggle chip !min-h-8"
              aria-pressed={criteria.some((c) => c.column === i)}
              onClick={() => toggleCriterion(i)}
            >
              {header}
            </button>
          ))}
        </div>
      </fieldset>

      {criteria.map((criterion, j) => {
        const weight = weights[j];
        return (
          <fieldset key={criterion.column} className="mt-4 min-w-0 border-t border-line pt-3">
            <legend className="sr-only">C{j + 1}: {table.headers[criterion.column]}</legend>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <p className="min-w-0 break-words font-medium">
                C{j + 1} · {criterion.name || table.headers[criterion.column]}{" "}
                <span className="hint">({criterion.type || "jenis belum dipilih"})</span>
              </p>
              <button
                type="button"
                className="btn-link shrink-0"
                aria-label={`Hapus C${j + 1}`}
                onClick={() => toggleCriterion(criterion.column)}
              >
                Hapus
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div role="group" aria-label={`Jenis C${j + 1}`}>
                <span className="label">Jenis</span>
                <div className="grid grid-cols-2 gap-1">
                  {(["benefit", "cost"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      className="toggle !px-1 text-xs capitalize"
                      aria-pressed={criterion.type === type}
                      title={type === "benefit" ? "Makin besar makin baik" : "Makin kecil makin baik"}
                      onClick={() => update(j, { type })}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                <span className="label">Bobot</span>
                <input
                  className="field"
                  inputMode="decimal"
                  placeholder="contoh: 5"
                  value={criterion.weight}
                  onChange={(e) => update(j, { weight: e.target.value })}
                />
              </label>
            </div>
            <p className="hint mt-1">
              {weight && weight > 0
                ? `w = ${(weight / total).toLocaleString("id-ID", { maximumFractionDigits: 4 })}${complete ? "" : " (sementara)"}`
                : "Isi bobot dengan angka lebih dari 0"}
            </p>

            <details className="mt-1" open={criterion.mode !== "direct" || undefined}>
              <summary className="text-xs font-bold text-primary">Nama dan konversi nilai</summary>
              <div className="mt-2 space-y-2">
                <label className="block">
                  <span className="label">Nama kriteria</span>
                  <input className="field" value={criterion.name} onChange={(e) => update(j, { name: e.target.value })} />
                </label>
                <label className="block">
                  <span className="label">Nilai yang dipakai</span>
                  <select className="field" value={criterion.mode} onChange={(e) => update(j, { mode: e.target.value as ConversionMode })}>
                    <option value="direct">Angka asli</option>
                    <option value="category">Teks ke skor</option>
                    <option value="range">Rentang angka ke skor</option>
                  </select>
                </label>
              </div>
              {criterion.mode === "category" && (
                <CategoryEditor table={table} criterion={criterion} onChange={(patch) => update(j, patch)} />
              )}
              {criterion.mode === "range" && (
                <RangeEditor criterion={criterion} numberStyle={config.numberStyle} onChange={(patch) => update(j, patch)} />
              )}
              {criterion.mode !== "direct" && (
                <p className="hint mt-2">
                  Benefit/Cost berlaku pada skor hasil konversi. Jika skor besar berarti lebih baik, pilih Benefit.
                </p>
              )}
            </details>
          </fieldset>
        );
      })}

      <p className="hint mt-4">
        {criteria.length > 0
          ? `Total bobot: ${total.toLocaleString("id-ID", { maximumFractionDigits: 6 })}. Otomatis dinormalisasi menjadi total 1, jadi boleh 5/3/2 atau 50/30/20.`
          : "Belum ada kriteria. Pilih minimal satu kolom di atas."}
      </p>
      <button className="btn btn-primary mt-3" onClick={onCalculate}>{calculateLabel}</button>
    </Card>
  );
}

function CategoryEditor({
  table,
  criterion,
  onChange,
}: {
  table: Table;
  criterion: Criterion;
  onChange: (patch: Partial<Criterion>) => void;
}) {
  const categories = uniqueCategories(table, criterion.column);
  if (categories.length > MAX_CATEGORIES) {
    return (
      <p className="alert mt-3">
        Kolom ini punya {categories.length} isi berbeda (maksimal {MAX_CATEGORIES} untuk konversi teks).
        Pilih &quot;Angka asli&quot; atau &quot;Rentang angka ke skor&quot;, atau pakai kolom lain.
      </p>
    );
  }
  return (
    <div className="mt-3">
      <p className="label">Beri skor untuk setiap isi kolom (contoh: Sangat Baik 5, Baik 4, Cukup 3)</p>
      <div className="space-y-1.5">
        {categories.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 break-words">{label}</span>
            <input
              className="field !w-20"
              inputMode="decimal"
              placeholder="skor"
              value={criterion.categories[key] ?? ""}
              onChange={(e) => onChange({ categories: { ...criterion.categories, [key]: e.target.value } })}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function RangeEditor({
  criterion,
  numberStyle,
  onChange,
}: {
  criterion: Criterion;
  numberStyle: NumberStyle;
  onChange: (patch: Partial<Criterion>) => void;
}) {
  const { ranges } = criterion;
  const set = (index: number, key: "upTo" | "score", value: string) =>
    onChange({ ranges: ranges.map((r, i) => (i === index ? { ...r, [key]: value } : r)) });

  return (
    <div className="mt-3 space-y-2">
      <p className="label">Urutkan batas dari yang terkecil. Nilai yang sama dengan batas masuk ke baris tersebut.</p>
      <p className="hint">
        Tulis batas sesuai format angka data, contoh: {numberStyle === "id" ? "2.000.000 atau 2,5" : "2,000,000 atau 2.5"}.
      </p>
      {ranges.map((rule, i) => (
        <div key={i} className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="text-xs font-bold">Jika nilai ≤</span>
            <input className="field" inputMode="decimal" value={rule.upTo} onChange={(e) => set(i, "upTo", e.target.value)} />
          </label>
          <label className="w-16">
            <span className="text-xs font-bold">Skor</span>
            <input className="field" inputMode="decimal" value={rule.score} onChange={(e) => set(i, "score", e.target.value)} />
          </label>
          <button
            type="button"
            className="btn"
            aria-label={`Hapus rentang ${i + 1}`}
            disabled={ranges.length === 1}
            onClick={() => onChange({ ranges: ranges.filter((_, k) => k !== i) })}
          >
            ✕
          </button>
        </div>
      ))}
      <label className="flex items-center gap-3 pt-1">
        <span className="flex-1 text-sm font-bold">Di atas batas terakhir, skor</span>
        <input className="field !w-20" inputMode="decimal" value={criterion.rangeElse} onChange={(e) => onChange({ rangeElse: e.target.value })} />
      </label>
      <button type="button" className="btn text-xs" onClick={() => onChange({ ranges: [...ranges, { upTo: "", score: "" }] })}>
        + Tambah rentang
      </button>
    </div>
  );
}
