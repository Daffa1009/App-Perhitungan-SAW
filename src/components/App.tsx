"use client";

import { useMemo, useRef, useState } from "react";
import { DEMO_CRITERIA, DEMO_RAW } from "@/lib/demo";
import { criteriaSignature, datasetSignature, type StoredInsight } from "@/lib/insight";
import { detectNumberStyle, parseNumber } from "@/lib/number";
import { analyze, cellText, isNumericColumn, type Outcome } from "@/lib/prepare";
import { readFile, type SheetSource } from "@/lib/read-file";
import { buildTable, guessHeaderRow, MAX_ROWS } from "@/lib/table";
import type { Config, Table } from "@/lib/types";
import CriteriaStep from "./CriteriaStep";
import Card from "./Card";
import DataPreview from "./DataPreview";
import DataStep from "./DataStep";
import Results from "./Results";

const EMPTY_CONFIG: Config = { nameColumn: null, infoColumns: [], criteria: [], numberStyle: "id" };

interface Source {
  fileName: string;
  sheets: SheetSource[];
  sheetIndex: number;
  headerRow: number;
}

/** Deteksi hanya memakai kolom yang seluruh isinya tampak seperti angka. */
function detectForTable(table: Table) {
  const values = table.headers.flatMap((_, column) => {
    const cells = table.rows.map((row) => row[column]).filter((c) => cellText(c) !== "");
    const numeric = cells.every((c) => parseNumber(c, "id") !== null || parseNumber(c, "en") !== null);
    return numeric ? cells : [];
  });
  return detectNumberStyle(values);
}

function initialConfig(table: Table): Config {
  const numberStyle = detectForTable(table).style;
  const textColumn = table.headers.findIndex((_, i) => !isNumericColumn(table, i, numberStyle));
  return { ...EMPTY_CONFIG, numberStyle, nameColumn: textColumn < 0 ? null : textColumn };
}

export default function App() {
  const [source, setSource] = useState<Source | null>(null);
  const [config, setConfig] = useState<Config>(EMPTY_CONFIG);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const [calculation, setCalculation] = useState<{ outcome: Outcome; source: Source; config: Config; id: number } | null>(null);
  const [insight, setInsight] = useState<StoredInsight | null>(null);
  const runs = useRef(0);
  const latestRead = useRef(0);

  const table = useMemo(
    () => (source ? buildTable(source.sheets[source.sheetIndex].raw, source.headerRow) : null),
    [source],
  );
  const ambiguous = useMemo(() => (table ? detectForTable(table).ambiguous : false), [table]);
  // Sidik dibuat terpisah agar mengetik bobot tidak menghitung ulang hash seluruh data.
  const dataSignature = useMemo(
    () =>
      table && source
        ? datasetSignature(table, {
            fileName: source.fileName,
            sheetName: source.sheets[source.sheetIndex]?.name ?? "",
            headerRow: source.headerRow,
          })
        : "",
    [table, source],
  );
  const settingsSignature = useMemo(() => criteriaSignature(config), [config]);
  const signature = dataSignature && settingsSignature ? `${dataSignature}:${settingsSignature}` : "";

  // Hasil hanya berlaku selama data dan pengaturan tidak berubah.
  const current = calculation && calculation.source === source && calculation.config === config;
  const stale = calculation !== null && !current && calculation.outcome.ok;

  function open(next: Source, nextConfig?: Config): boolean {
    const nextTable = buildTable(next.sheets[next.sheetIndex].raw, next.headerRow);
    if (nextTable.rows.length > MAX_ROWS) {
      setFileError(`Maksimal ${MAX_ROWS.toLocaleString("id-ID")} baris data.`);
      return false;
    }
    setFileError("");
    setSource(next);
    setConfig(nextConfig ?? initialConfig(nextTable));
    return true;
  }

  async function handleFile(file: File) {
    const request = ++latestRead.current;
    setBusy(true);
    setFileError("");
    try {
      const sheets = await readFile(file);
      if (request !== latestRead.current) return;
      const sheetIndex = Math.max(0, sheets.findIndex((s) => s.raw.length > 0));
      if (!sheets[sheetIndex]?.raw.length) throw new Error("File kosong.");
      const ok = open({ fileName: file.name, sheets, sheetIndex, headerRow: guessHeaderRow(sheets[sheetIndex].raw) });
      if (ok) setCalculation(null);
    } catch (error) {
      if (request === latestRead.current) setFileError(error instanceof Error ? error.message : "File gagal dibaca.");
    } finally {
      if (request === latestRead.current) setBusy(false);
    }
  }

  function handleDemo() {
    latestRead.current++;
    setBusy(false);
    setCalculation(null);
    open(
      { fileName: "contoh-beasiswa", sheets: [{ name: "Beasiswa", raw: DEMO_RAW }], sheetIndex: 0, headerRow: 1 },
      { ...EMPTY_CONFIG, nameColumn: 0, criteria: DEMO_CRITERIA },
    );
  }

  function calculate() {
    if (!table || !source) return;
    let outcome: Outcome;
    try {
      outcome = analyze(table, config);
    } catch (error) {
      outcome = { ok: false, errors: [error instanceof Error ? error.message : "Perhitungan gagal."] };
    }
    setCalculation({ outcome, source, config, id: ++runs.current });
    // Di layar sempit hasil berada di bawah, jadi gulir ke sana. Kesalahan tampil di atas.
    const target = outcome.ok ? "hasil" : "pesan";
    if (!outcome.ok || window.innerWidth < 1024) {
      requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  const hasData = table !== null && table.rows.length > 0;

  return (
    <>
      <header className="bg-primary text-white">
        <div className="mx-auto max-w-7xl px-4 py-3">
          <h1 className="text-lg font-bold sm:text-xl">SPK Perankingan Alternatif</h1>
          <p className="break-words text-xs opacity-90">
            Metode Simple Additive Weighting (SAW)
            {source && ` · Data: ${source.fileName}`}
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-4">
        <div id="pesan" className="scroll-mt-4">
          {current && !calculation.outcome.ok && (
            <div role="alert" className="alert mb-4">
              <p className="font-bold">Belum bisa dihitung. Perbaiki hal berikut:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {calculation.outcome.errors.map((e) => <li key={e} className="break-words">{e}</li>)}
              </ul>
            </div>
          )}
        </div>

        <main className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <DataStep
              fileName={source?.fileName ?? ""}
              sheets={source?.sheets ?? []}
              sheetIndex={source?.sheetIndex ?? 0}
              headerRow={source?.headerRow ?? 1}
              table={table}
              numberStyle={config.numberStyle}
              numberAmbiguous={ambiguous}
              busy={busy}
              error={fileError}
              onFile={handleFile}
              onDemo={handleDemo}
              onSheet={(sheetIndex) =>
                source && open({ ...source, sheetIndex, headerRow: guessHeaderRow(source.sheets[sheetIndex].raw) })
              }
              onHeaderRow={(headerRow) => source && open({ ...source, headerRow })}
              onNumberStyle={(numberStyle) => setConfig({ ...config, numberStyle })}
            />
            {hasData && (
              <CriteriaStep
                table={table}
                config={config}
                onChange={setConfig}
                onCalculate={calculate}
                calculateLabel={stale ? "Hitung ulang SAW" : "Hitung SAW"}
              />
            )}
          </div>

          <Card title="3. Hasil Perankingan" id="hasil">
            {stale && (
              <p role="status" className="notice mb-3">
                Data atau pengaturan berubah. Klik &quot;Hitung ulang SAW&quot; untuk melihat hasil terbaru.
              </p>
            )}
            {current && calculation.outcome.ok ? (
              <Results
                key={calculation.id}
                analysis={calculation.outcome.analysis}
                fileName={source!.fileName}
                sheetName={source!.sheets[source!.sheetIndex]?.name ?? ""}
                signature={signature}
                insight={insight}
                onInsight={setInsight}
              />
            ) : hasData ? (
              <>
                {!stale && (
                  <p className="notice mb-3">Atur kriteria dan bobot, lalu klik &quot;Hitung SAW&quot;.</p>
                )}
                <DataPreview
                  key={`${source!.fileName}-${source!.sheetIndex}-${source!.headerRow}`}
                  table={table}
                />
              </>
            ) : (
              <p className="notice">Upload file atau pakai data contoh untuk memulai.</p>
            )}
          </Card>
        </main>

        <footer className="hint mt-4">
          Data diproses di perangkat Anda, tidak diunggah dan tidak disimpan. Benefit: r = x ÷ max(x). Cost:
          r = min(x) ÷ x. Nilai akhir: V = Σ (w × r).
        </footer>
      </div>
    </>
  );
}
