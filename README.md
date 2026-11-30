# SPK Metode SAW (Next.js)

Aplikasi web perangkingan dengan *Simple Additive Weighting*. Semua proses berjalan di browser; tidak ada login, database, atau penyimpanan file.

## Menjalankan lokal
```bash
npm install
npm run dev      # buka http://localhost:3000
```

## Cara pakai
1. Unggah `.xlsx`/`.csv` (baris 1 = header, data bersih) atau klik **Pakai data contoh**.
2. Pilih kolom nama alternatif, centang kolom kriteria, pilih Benefit/Cost, isi bobot.
3. Data teks (mis. Baik, Cukup) otomatis meminta angka konversi.
4. Hasil muncul otomatis dan berubah saat bobot/pengaturan diubah. Klik **Unduh Excel** untuk ekspor (Bobot, Matriks X, Matriks R, Ranking).

## Deploy ke Vercel
1. Upload proyek ke GitHub (`git init`, `git add .`, `git commit`, `git push`).
2. Di vercel.com pilih **Add New > Project**, import repo tersebut.
3. Framework terdeteksi Next.js; klik **Deploy**. Tidak perlu environment variable.

## Rumus
Benefit r = x / max(x); Cost r = min(x) / x; V = Σ(w × r). Pembulatan hanya saat tampilan (4 desimal).
