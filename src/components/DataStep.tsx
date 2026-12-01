"use client";

import { useState } from "react";
import { DEMO_RAW } from "@/lib/demo";
import type { NumberStyle } from "@/lib/number";
import { MAX_FILE_MB, type SheetSource } from "@/lib/read-file";
import type { Table } from "@/lib/types";
import Card from "./Card";

interface Props {
  fileName: string;
  sheets: SheetSource[];
  sheetIndex: number;
  headerRow: number;
  table: Table | null;
  numberStyle: NumberStyle;
  numberAmbiguous: boolean;
  busy: boolean;
  error: string;
  onFile: (file: File) => void;
  onDemo: () => void;
  onSheet: (index: number) => void;
  onHeaderRow: (row: number) => void;
  onNumberStyle: (style: NumberStyle) => void;
}

async function downloadTemplate() {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const data = DEMO_RAW.map((row, i) =>
    row.map((value) =>
      i === 0 ? { value: String(value), fontWeight: "bold" as const } : { value: value as string | number },
    ),
  );
  await writeExcelFile(data, { columns: [{ width: 18 }, { width: 14 }, { width: 24 }, { width: 20 }] })
    .toFile("template-data-saw.xlsx");
}

export default function DataStep(props: Props) {
  const [dragging, setDragging] = useState(false);
  const { table, sheets } = props;

  return (
    <Card title="1. Data Alternatif" id="data">
      {sheets.length > 0 && (
        <p className="mb-3 break-all">
          File aktif: <strong>{props.fileName}</strong>
          <br />
          {table?.rows.length ?? 0} alternatif
        </p>
      )}

      <div
        className={`rounded-md ${dragging ? "bg-mint outline-2 outline-dashed outline-primary" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file && !props.busy) props.onFile(file);
        }}
      >
        <label className="block">
          <span className="label">Upload data (.xlsx atau .csv, maks. {MAX_FILE_MB} MB)</span>
          <input
            type="file"
            className="w-full text-xs"
            accept=".xlsx,.csv"
            disabled={props.busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) props.onFile(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {props.busy && <p role="status" className="hint mt-2">Membaca file...</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn" onClick={props.onDemo}>Pakai data contoh</button>
        <button className="btn" onClick={downloadTemplate}>Unduh template</button>
      </div>
      <p className="hint mt-2">Satu baris judul kolom, lalu satu baris untuk setiap alternatif.</p>

      {props.error && <p role="alert" className="alert mt-3">{props.error}</p>}

      {sheets.length > 0 && (
        <details className="mt-3" open={props.numberAmbiguous || !table?.rows.length || sheets.length > 1}>
          <summary className="text-xs font-bold text-primary">Pengaturan file</summary>
          <div className="mt-2 space-y-2">
            {sheets.length > 1 && (
              <label className="block">
                <span className="label">Sheet</span>
                <select className="field" value={props.sheetIndex} onChange={(e) => props.onSheet(Number(e.target.value))}>
                  {sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label className="block">
              <span className="label">Judul kolom ada di baris ke</span>
              <input
                className="field"
                type="number"
                min={1}
                max={Math.max(1, sheets[props.sheetIndex].raw.length)}
                value={props.headerRow}
                onChange={(e) => {
                  const value = Math.floor(Number(e.target.value));
                  if (value >= 1 && value <= sheets[props.sheetIndex].raw.length) props.onHeaderRow(value);
                }}
              />
            </label>
            <label className="block">
              <span className="label">Format angka (untuk sel teks / CSV)</span>
              <select className="field" value={props.numberStyle} onChange={(e) => props.onNumberStyle(e.target.value as NumberStyle)}>
                <option value="id">Indonesia: 1.300.000,5</option>
                <option value="en">Inggris: 1,300,000.5</option>
              </select>
            </label>
          </div>
        </details>
      )}

      {props.numberAmbiguous && (
        <p role="alert" className="alert mt-3">
          Periksa &quot;Format angka&quot;. Angka seperti &quot;1.300&quot; bisa berarti seribu tiga ratus atau
          satu koma tiga.
        </p>
      )}
      {sheets.length > 0 && !table?.rows.length && (
        <p role="alert" className="alert mt-3">
          Tidak ada baris data di bawah judul kolom. Periksa sheet atau nomor baris judul.
        </p>
      )}
    </Card>
  );
}
