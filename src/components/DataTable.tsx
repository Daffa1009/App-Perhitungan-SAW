"use client";

import { useState } from "react";

export interface Column {
  label: string;
  numeric?: boolean;
  strong?: boolean;
}

export interface Row {
  key: string | number;
  cells: (string | number)[];
  highlight?: boolean;
}

const PAGE_SIZE = 25;

export function usePaged<T>(items: T[], matches: (item: T, query: string) => boolean) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const needle = query.trim().toLowerCase();
  const filtered = needle ? items.filter((item) => matches(item, needle)) : items;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  return {
    query,
    search: (value: string) => {
      setQuery(value);
      setPage(0);
    },
    visible: filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE),
    total: filtered.length,
    page: current,
    pages,
    setPage,
    searchable: items.length > PAGE_SIZE,
  };
}

type Paged = ReturnType<typeof usePaged>;

export function Search({ paged }: { paged: Omit<Paged, "visible"> }) {
  if (!paged.searchable) return null;
  return (
    <input
      className="field mb-3 sm:max-w-sm"
      type="search"
      placeholder="Cari..."
      aria-label="Cari di tabel"
      value={paged.query}
      onChange={(e) => paged.search(e.target.value)}
    />
  );
}

export function Pager({ paged }: { paged: Omit<Paged, "visible"> }) {
  if (paged.pages <= 1) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <button className="btn" disabled={paged.page === 0} onClick={() => paged.setPage(paged.page - 1)}>
        Sebelumnya
      </button>
      <span className="hint">
        Halaman {paged.page + 1} dari {paged.pages} ({paged.total} data)
      </span>
      <button className="btn" disabled={paged.page >= paged.pages - 1} onClick={() => paged.setPage(paged.page + 1)}>
        Berikutnya
      </button>
    </div>
  );
}

export default function DataTable({ columns, rows }: { columns: Column[]; rows: Row[] }) {
  const paged = usePaged(rows, (row, q) => row.cells.some((c) => String(c).toLowerCase().includes(q)));
  return (
    <div>
      <Search paged={paged} />
      <div className="table-wrap table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={i} scope="col" className={`${c.numeric ? "num" : ""} ${c.strong ? "col-end" : ""}`}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.visible.map((row) => (
              <tr key={row.key} data-top={row.highlight}>
                {row.cells.map((cell, i) => (
                  <td key={i} className={`${columns[i].numeric ? "num" : ""} ${columns[i].strong ? "col-end font-bold" : ""}`}>{cell}</td>
                ))}
              </tr>
            ))}
            {paged.total === 0 && (
              <tr><td colSpan={columns.length}>Tidak ada data yang cocok.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager paged={paged} />
    </div>
  );
}
