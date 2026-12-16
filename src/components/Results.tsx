"use client";

import { useState } from "react";
import { buildSheets } from "@/lib/export";
import type { StoredInsight } from "@/lib/insight";
import type { Analysis } from "@/lib/prepare";
import DataTable, { Pager, Search, usePaged, type Column } from "./DataTable";
import InsightPanel from "./InsightPanel";

const TABS = [
  "Ranking",
  "Matriks Keputusan (X)",
  "Normalisasi (R)",
  "Terbobot",
  "Langkah Hitung",
  "Insight & Saran AI",
] as const;
type Tab = (typeof TABS)[number];

/** Menampilkan angka apa adanya (tanpa nol tambahan) untuk nilai X, max, dan min. */
const raw = (value: number) => value.toLocaleString("id-ID", { maximumFractionDigits: 10 });

export default function Results({
  analysis,
  fileName,
  sheetName,
  signature,
  insight,
  onInsight,
}: {
  analysis: Analysis;
  fileName: string;
  sheetName: string;
  signature: string;
  insight: StoredInsight | null;
  onInsight: (insight: StoredInsight) => void;
}) {
  const [tab, setTab] = useState<Tab>("Ranking");
  const [decimals, setDecimals] = useState(4);
  const [downloadError, setDownloadError] = useState("");
  const { alternatives, criteria, matrix, result, infoHeaders } = analysis;

  const fixed = (value: number) =>
    value.toLocaleString("id-ID", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  const best = result.order.filter((i) => result.ranks[i] === 1);

  async function download() {
    setDownloadError("");
    try {
      const { default: writeExcelFile } = await import("write-excel-file/browser");
      const base = fileName.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, "-");
      await writeExcelFile(buildSheets(analysis, fileName)).toFile(`hasil-saw-${base}.xlsx`);
    } catch {
      setDownloadError("File gagal dibuat. Coba lagi.");
    }
  }

  const criterionColumns: Column[] = criteria.map((c) => ({ label: `${c.code} ${c.name}`, numeric: true }));
  const matrixRows = (values: number[][], format: (v: number) => string) =>
    alternatives.map((a, i) => ({ key: i, cells: [a.code, a.name, ...values[i].map(format)] }));

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Tile label="Alternatif" value={alternatives.length} />
        <Tile
          label={best.length > 1 ? `Ranking 1 (seri, ${best.length})` : "Ranking 1"}
          value={
            best.slice(0, 3).map((i) => `${alternatives[i].name} (${alternatives[i].code})`).join(", ") +
            (best.length > 3 ? ` dan ${best.length - 3} lainnya` : "")
          }
          small
        />
        <Tile label="Nilai V tertinggi" value={fixed(result.scores[result.order[0]])} />
        <Tile label="Kriteria" value={criteria.length} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <div className="contents" role="group" aria-label="Tampilan hasil">
          {TABS.map((name) => (
            <button key={name} className="toggle" aria-pressed={tab === name} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </div>
        <button className="btn" onClick={download}>Unduh hasil (.xlsx)</button>
      </div>
      {downloadError && <p role="alert" className="alert mt-3">{downloadError}</p>}

      {tab !== "Insight & Saran AI" && (
        <div className="my-3 flex flex-wrap items-center justify-between gap-2">
          <label className="hint flex items-center gap-2">
            Angka di belakang koma
            <select className="field !w-16" value={decimals} onChange={(e) => setDecimals(Number(e.target.value))}>
              {[2, 3, 4, 6].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <span className="hint">Pembulatan hanya untuk tampilan.</span>
        </div>
      )}

      {tab === "Ranking" && (
        <DataTable
          key="rank"
          columns={[
            { label: "Rank", numeric: true },
            { label: "Kode" },
            { label: "Alternatif" },
            ...infoHeaders.map((label) => ({ label })),
            ...criteria.map((c) => ({ label: c.name, numeric: true })),
            { label: "Nilai V", numeric: true, strong: true },
          ]}
          rows={result.order.map((i) => ({
            key: i,
            highlight: result.ranks[i] <= 10,
            cells: [
              result.ranks[i],
              alternatives[i].code,
              alternatives[i].name,
              ...alternatives[i].info,
              ...matrix[i].map(raw),
              fixed(result.scores[i]),
            ],
          }))}
        />
      )}
      {tab === "Matriks Keputusan (X)" && (
        <DataTable key="x" columns={[{ label: "Kode" }, { label: "Alternatif" }, ...criterionColumns]} rows={matrixRows(matrix, raw)} />
      )}
      {tab === "Normalisasi (R)" && (
        <DataTable key="r" columns={[{ label: "Kode" }, { label: "Alternatif" }, ...criterionColumns]} rows={matrixRows(result.normalized, fixed)} />
      )}
      {tab === "Terbobot" && (
        <DataTable
          key="w"
          columns={[{ label: "Kode" }, { label: "Alternatif" }, ...criterionColumns, { label: "Nilai V", numeric: true }]}
          rows={matrixRows(result.weighted, fixed).map((row, i) => ({ ...row, cells: [...row.cells, fixed(result.scores[i])] }))}
        />
      )}
      {tab === "Langkah Hitung" && <Steps analysis={analysis} fixed={fixed} />}
      {tab === "Insight & Saran AI" && (
        <InsightPanel
          analysis={analysis}
          fileName={fileName}
          sheetName={sheetName}
          decimals={decimals}
          signature={signature}
          insight={insight}
          onInsight={onInsight}
        />
      )}
    </div>
  );
}

function Tile({ label, value, small }: { label: string; value: string | number; small?: boolean }) {
  return (
    <div className="min-w-0 rounded-md bg-mint p-3">
      <p className="hint">{label}</p>
      <p className={`break-words font-bold tabular-nums ${small ? "text-sm" : "text-xl"}`}>{value}</p>
    </div>
  );
}

function Steps({ analysis, fixed }: { analysis: Analysis; fixed: (v: number) => string }) {
  const { alternatives, criteria, matrix, result } = analysis;
  const total = criteria.reduce((sum, c) => sum + c.weight, 0);
  const paged = usePaged(result.order, (i, q) =>
    `${alternatives[i].code} ${alternatives[i].name}`.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 font-bold text-primary">1. Bobot, jenis kriteria, dan nilai acuan</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Kriteria</th><th>Jenis</th><th>Bobot (w = bobot ÷ total)</th><th>Rumus normalisasi</th></tr>
            </thead>
            <tbody>
              {criteria.map((c, j) => (
                <tr key={c.code}>
                  <td>{c.code} {c.name}</td>
                  <td className="capitalize">{c.type}</td>
                  <td>{raw(c.weight)} ÷ {raw(total)} = {fixed(result.weights[j])}</td>
                  <td className="whitespace-nowrap">
                    {c.type === "benefit"
                      ? `r = x ÷ max = x ÷ ${raw(result.references[j])}`
                      : `r = min ÷ x = ${raw(result.references[j])} ÷ x`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 className="mb-2 font-bold text-primary">2. Normalisasi dan nilai akhir tiap alternatif</h3>
        <p className="hint mb-3">Urut dari peringkat teratas. Klik nama untuk membuka rincian.</p>
        <Search paged={paged} />
        <div className="space-y-3">
          {paged.visible.map((i) => (
            <details key={i} className="rounded-md border border-line p-3" open={i === result.order[0]}>
              <summary className="font-bold">
                #{result.ranks[i]} {alternatives[i].name} ({alternatives[i].code}), V = {fixed(result.scores[i])}
              </summary>
              <ul className="mt-3 space-y-1 break-words tabular-nums">
                {criteria.map((c, j) => (
                  <li key={c.code}>
                    r({c.code}) ={" "}
                    {c.type === "benefit"
                      ? `${raw(matrix[i][j])} ÷ ${raw(result.references[j])}`
                      : `${raw(result.references[j])} ÷ ${raw(matrix[i][j])}`}{" "}
                    = {fixed(result.normalized[i][j])}
                  </li>
                ))}
              </ul>
              <p className="mt-3 break-words border-t border-line pt-2 tabular-nums">
                V = {criteria.map((_, j) => `(${fixed(result.weights[j])} × ${fixed(result.normalized[i][j])})`).join(" + ")}
                {" = "}
                <strong>{fixed(result.scores[i])}</strong>
              </p>
            </details>
          ))}
        </div>
        <Pager paged={paged} />
      </div>
    </div>
  );
}
