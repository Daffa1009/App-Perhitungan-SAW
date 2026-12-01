import type { Cell, Table } from "./types";

export const MAX_ROWS = 20000;

function isBlank(cell: Cell | undefined): boolean {
  return cell === null || cell === undefined || String(cell).trim() === "";
}

/** Membentuk tabel dari data mentah. `headerRow` dihitung mulai dari 1. */
export function buildTable(raw: Cell[][], headerRow: number): Table {
  const head = raw[headerRow - 1] ?? [];
  const body = raw
    .map((cells, i) => ({ cells, number: i + 1 }))
    .slice(headerRow)
    .filter(({ cells }) => cells.some((c) => !isBlank(c)));

  // Buang kolom yang judul dan isinya sama-sama kosong.
  const width = Math.max(head.length, ...body.map((r) => r.cells.length).slice(0, MAX_ROWS), 0);
  const kept: number[] = [];
  for (let c = 0; c < width; c++) {
    if (!isBlank(head[c]) || body.some((r) => !isBlank(r.cells[c]))) kept.push(c);
  }

  const used = new Map<string, number>();
  const headers = kept.map((c) => {
    const base = isBlank(head[c]) ? `Kolom ${c + 1}` : String(head[c]).trim();
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    return count > 1 ? `${base} (${count})` : base;
  });

  return {
    headers,
    rows: body.map((r) => kept.map((c) => r.cells[c] ?? null)),
    rowNumbers: body.map((r) => r.number),
  };
}

/** Baris judul bawaan: baris pertama yang punya minimal 2 sel terisi. */
export function guessHeaderRow(raw: Cell[][]): number {
  const index = raw.findIndex((row) => row.filter((c) => !isBlank(c)).length >= 2);
  return index < 0 ? 1 : index + 1;
}
