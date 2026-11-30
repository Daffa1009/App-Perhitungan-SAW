export type Crit = { col: string; type: 'benefit' | 'cost'; w: number; map: Record<string, string> };
export type Row = Record<string, any>;

export const isNum = (v: any) => v !== '' && v != null && isFinite(Number(String(v).replace(',', '.')));

// Ubah sel menjadi angka; nilai kualitatif dikonversi lewat tabel konversi (map).
export function toNum(v: any, map: Record<string, string>): number | null {
  if (v === '' || v == null) return null;
  const m = map[String(v).trim()];
  const s = m !== undefined && m !== '' ? m : v;
  if (!isNum(s)) return null;
  return Number(String(s).replace(',', '.'));
}

export function saw(rows: Row[], nameCol: string, crits: Crit[]) {
  const errors: string[] = [];
  const names = rows.map((r, i) => String(r[nameCol] ?? '') || `Alternatif ${i + 1}`);
  const X = rows.map((r, i) =>
    crits.map((c) => {
      const n = toNum(r[c.col], c.map);
      const at = `Baris ${i + 2}, kolom "${c.col}"`;
      if (n === null) errors.push(`${at}: kosong atau bukan angka (isi tabel konversi jika data kualitatif).`);
      else if (n < 0) errors.push(`${at}: bernilai negatif.`);
      else if (c.type === 'cost' && n === 0) errors.push(`${at}: bernilai 0 pada kriteria cost (min/x tidak bisa dihitung).`);
      return n ?? 0;
    })
  );
  const total = crits.reduce((a, c) => a + (c.w > 0 ? c.w : 0), 0);
  if (total <= 0) errors.push('Total bobot harus lebih dari 0.');
  const W = crits.map((c) => (total > 0 ? Math.max(c.w, 0) / total : 0));
  const ext = crits.map((c, j) => {
    const col = X.map((x) => x[j]);
    return c.type === 'benefit' ? Math.max(...col) : Math.min(...col);
  });
  crits.forEach((c, j) => { if (c.type === 'benefit' && ext[j] === 0) errors.push(`Kolom "${c.col}": semua nilai 0, normalisasi benefit tidak bermakna.`); });
  // Pembulatan hanya saat tampil, bukan saat hitung.
  const R = X.map((x) => x.map((v, j) => (crits[j].type === 'benefit' ? (ext[j] ? v / ext[j] : 0) : v ? ext[j] / v : 0)));
  const V = R.map((r) => r.reduce((a, v, j) => a + W[j] * v, 0));
  const order = V.map((_, i) => i).sort((a, b) => V[b] - V[a]);
  const rank: number[] = new Array(V.length);
  order.forEach((i, k) => (rank[i] = k > 0 && V[i] === V[order[k - 1]] ? rank[order[k - 1]] : k + 1));
  return { errors: Array.from(new Set(errors)), names, X, R, V, W, rank, order };
}
