'use client';
import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Crit, Row, isNum, saw } from '@/lib/saw';

const DEMO: Row[] = [
  { Nama: 'Andi', IPK: 3.4, 'Penghasilan Ortu (juta)': 4, Tanggungan: 1, Prestasi: 'Baik' },
  { Nama: 'Bambang', IPK: 3.2, 'Penghasilan Ortu (juta)': 2, Tanggungan: 3, Prestasi: 'Sangat Baik' },
  { Nama: 'Citra', IPK: 3.8, 'Penghasilan Ortu (juta)': 5, Tanggungan: 2, Prestasi: 'Cukup' },
  { Nama: 'Heru', IPK: 3.5, 'Penghasilan Ortu (juta)': 3, Tanggungan: 2, Prestasi: 'Baik' },
];
const f = (n: number) => n.toFixed(4);

export default function Home() {
  const [wb, setWb] = useState<XLSX.WorkBook | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [src, setSrc] = useState('');
  const [nameCol, setNameCol] = useState('');
  const [cr, setCr] = useState<Record<string, Crit>>({});
  const [tab, setTab] = useState<'rank' | 'X' | 'R'>('rank');

  const headers = rows[0] ? Object.keys(rows[0]) : [];
  const load = (r: Row[], label: string) => { setRows(r); setSrc(label); setNameCol(r[0] ? Object.keys(r[0])[0] : ''); setCr({}); };
  const readSheet = (book: XLSX.WorkBook, s: string, label: string) =>
    load(XLSX.utils.sheet_to_json<Row>(book.Sheets[s], { defval: '' }), `${label} › ${s}`);

  async function onFile(file?: File) {
    if (!file) return;
    const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    setWb(book); readSheet(book, book.SheetNames[0], file.name);
  }
  const toggle = (col: string) => setCr((p) => {
    const n = { ...p }; if (n[col]) delete n[col]; else n[col] = { col, type: 'benefit', w: 1, map: {} }; return n;
  });
  const upd = (col: string, patch: Partial<Crit>) => setCr((p) => ({ ...p, [col]: { ...p[col], ...patch } }));
  const qualValues = (col: string) => Array.from(new Set(rows.map((r) => String(r[col]).trim()).filter((v) => v && !isNum(v))));

  const crits = Object.values(cr);
  const res = useMemo(() => (rows.length && crits.length ? saw(rows, nameCol, crits) : null), [rows, nameCol, cr]); // eslint-disable-line
  const ok = res && res.errors.length === 0;

  function exportXlsx() {
    if (!res) return;
    const h = crits.map((c) => c.col);
    const out = XLSX.utils.book_new();
    const add = (n: string, aoa: any[][]) => XLSX.utils.book_append_sheet(out, XLSX.utils.aoa_to_sheet(aoa), n);
    add('Bobot', [['Kriteria', 'Jenis', 'Bobot input', 'Bobot ternormalisasi'], ...crits.map((c, j) => [c.col, c.type, c.w, res.W[j]])]);
    add('Matriks X', [['Alternatif', ...h], ...res.names.map((n, i) => [n, ...res.X[i]])]);
    add('Matriks R', [['Alternatif', ...h], ...res.names.map((n, i) => [n, ...res.R[i]])]);
    add('Ranking', [['Rank', 'Alternatif', 'Nilai V'], ...res.order.map((i) => [res.rank[i], res.names[i], res.V[i]])]);
    XLSX.writeFile(out, 'hasil-saw.xlsx');
  }

  return (
    <main>
      <h1>SPK Metode SAW</h1>
      <p>Unggah data bersih, pilih kriteria dan bobot, lalu lihat ranking. Ubah pengaturan kapan saja, hasil langsung dihitung ulang.</p>

      <section className="box">
        <h2>1. Data</h2>
        <div className="row">
          <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Unggah file Excel atau CSV" />
          <button onClick={() => { setWb(null); load(DEMO, 'Data contoh beasiswa'); }}>Pakai data contoh</button>
        </div>
        {src && <p><small>Sumber: {src} · {rows.length} alternatif</small></p>}
        {wb && wb.SheetNames.length > 1 && (
          <label>Sheet: <select onChange={(e) => readSheet(wb, e.target.value, src.split(' › ')[0])}>{wb.SheetNames.map((s) => <option key={s}>{s}</option>)}</select></label>
        )}
      </section>

      {rows.length > 0 && (
        <section className="box">
          <h2>2. Kriteria dan bobot</h2>
          <label>Kolom nama alternatif: <select value={nameCol} onChange={(e) => { setNameCol(e.target.value); setCr((p) => { const n = { ...p }; delete n[e.target.value]; return n; }); }}>{headers.map((h) => <option key={h}>{h}</option>)}</select></label>
          <p>Centang kolom yang jadi kriteria. Bobot boleh skala bebas (5/3/2) atau persen (50/30/20); sistem menjadikannya total 1.</p>
          {headers.filter((h) => h !== nameCol).map((h) => {
            const c = cr[h]; const q = c ? qualValues(h) : [];
            return (
              <div className="crit" key={h}>
                <div className="row">
                  <label><input type="checkbox" checked={!!c} onChange={() => toggle(h)} /> <b>{h}</b></label>
                  {c && (<>
                    <select value={c.type} onChange={(e) => upd(h, { type: e.target.value as Crit['type'] })} aria-label={`Jenis ${h}`}>
                      <option value="benefit">Benefit (makin besar makin baik)</option>
                      <option value="cost">Cost (makin kecil makin baik)</option>
                    </select>
                    <label>Bobot <input type="number" min={0} step="any" value={c.w} onChange={(e) => upd(h, { w: Number(e.target.value) })} /></label>
                    {res && <small>= {(res.W[crits.indexOf(c)] * 100).toFixed(1)}%</small>}
                  </>)}
                </div>
                {c && q.length > 0 && (
                  <div className="row" style={{ marginTop: 8 }}>
                    <small>Data kualitatif, isi angka konversi:</small>
                    {q.map((v) => (
                      <label key={v}>{v} = <input type="number" style={{ width: 70 }} value={c.map[v] ?? ''} onChange={(e) => upd(h, { map: { ...c.map, [v]: e.target.value } })} /></label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {res && !ok && (<div className="err" role="alert"><b>Data belum bisa dihitung:</b><ul>{res.errors.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>{res.errors.length > 8 && <p>…dan {res.errors.length - 8} masalah lain.</p>}</div>)}

      {ok && res && (
        <section className="box hi">
          <h2>3. Hasil</h2>
          <p>Rekomendasi teratas: <b>{res.names[res.order[0]]}</b> (V = {f(res.V[res.order[0]])})</p>
          <div className="row" style={{ marginBottom: 12 }}>
            {([['rank', 'Ranking'], ['X', 'Matriks X'], ['R', 'Matriks R']] as const).map(([k, l]) => (
              <button key={k} className={tab === k ? '' : 'off'} onClick={() => setTab(k)}>{l}</button>
            ))}
            <button onClick={exportXlsx}>Unduh Excel</button>
          </div>
          <div className="tbl"><table>
            <thead><tr>{tab === 'rank' ? <><th>Rank</th><th>Alternatif</th><th>Nilai V</th></> : <><th>Alternatif</th>{crits.map((c) => <th key={c.col}>{c.col}</th>)}</>}</tr></thead>
            <tbody>{(tab === 'rank' ? res.order : res.names.map((_, i) => i)).map((i) => (
              <tr key={i} className={tab === 'rank' && res.rank[i] === 1 ? 'top' : ''}>
                {tab === 'rank' ? <><td>{res.rank[i]}</td><td>{res.names[i]}</td><td>{f(res.V[i])}</td></>
                  : <><td>{res.names[i]}</td>{(tab === 'X' ? res.X[i] : res.R[i]).map((v, j) => <td key={j}>{tab === 'X' ? v : f(v)}</td>)}</>}
              </tr>))}</tbody>
          </table></div>
        </section>
      )}
    </main>
  );
}
