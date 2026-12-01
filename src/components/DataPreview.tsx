import { cellText } from "@/lib/prepare";
import type { Table } from "@/lib/types";
import DataTable from "./DataTable";

export default function DataPreview({ table }: { table: Table }) {
  return (
    <div>
      <p className="mb-2 font-bold">
        Pratinjau data: {table.rows.length} baris, {table.headers.length} kolom
      </p>
      <DataTable
        columns={table.headers.map((label) => ({ label }))}
        rows={table.rows.map((row, i) => ({ key: i, cells: row.map(cellText) }))}
      />
    </div>
  );
}
