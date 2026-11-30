# PRD: SPK Metode SAW

## Tujuan
Web untuk tugas mata kuliah SPK: user mengunggah data bersih, mengatur kriteria dan bobot, mendapat ranking SAW, dan mengunduh hasil. Harus fleksibel untuk studi kasus apa pun.

## Keputusan
- Next.js 14 (App Router) + TypeScript, CSS biasa. Tanpa Supabase, tanpa login, tanpa penyimpanan data.
- File dibaca dan diekspor di klien dengan SheetJS (`xlsx`). Format: .xlsx, .xls, .csv.
- Desain Neobrutalism minimalis, 3 warna: krem `#FFF6DC`, hitam `#000`, kuning `#FFD600`.

## Fitur
1. Upload file / data contoh, pilih sheet.
2. Pilih kolom nama alternatif dan kolom kriteria; jenis benefit/cost; bobot bebas yang dinormalisasi otomatis ke total 1.
3. Konversi data kualitatif ke angka (tabel konversi per kriteria).
4. Validasi: sel kosong, teks tanpa konversi, nilai negatif, nilai 0 pada cost, benefit dengan semua nilai 0.
5. Hitung ulang otomatis (useMemo) saat pengaturan berubah, tanpa upload ulang.
6. Tampilan: Ranking, Matriks X, Matriks R. Ekspor Excel: Bobot, Matriks X, Matriks R, Ranking.

## Struktur
- `lib/saw.ts`: logika murni (toNum, saw). Ubah rumus di sini.
- `app/page.tsx`: UI dan state. `app/globals.css`: gaya.

## Ide tahap 2
Analisis sensitivitas bobot, ekspor PDF, template Excel, mode bobot persen ketat.
