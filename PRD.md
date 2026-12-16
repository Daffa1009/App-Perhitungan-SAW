# PRD: SPK SAW

Versi 1.2

## 1. Tujuan
Tugas mata kuliah Sistem Pendukung Keputusan: web app umum yang merankingkan alternatif dari data
milik pengguna dengan metode SAW, untuk kasus apa pun.

## 2. Pengguna
Siapa saja yang punya data bersih berbentuk tabel dan ingin rekomendasi berbasis kriteria.

## 3. Ruang lingkup
Termasuk: input file, pengaturan kriteria, konversi nilai, perhitungan SAW, tampilan proses,
ekspor Excel, contoh data, template, Insight & Saran AI (opsional, dipicu tombol).

Tidak termasuk: login, database, penyimpanan data pengguna, pembersihan data, metode selain SAW, APK.

## 4. Alur dan kebutuhan

| ID | Kebutuhan | Kriteria diterima |
|---|---|---|
| F1 | Input file | `.xlsx` dan `.csv`, tombol pilih atau drag and drop, maks 10 MB dan 20.000 baris |
| F2 | Struktur data | Pilih sheet dan baris judul, pratinjau di panel hasil, 25 baris per halaman dengan pencarian |
| F3 | Format angka | Indonesia atau Inggris, dideteksi otomatis, diberi peringatan bila ambigu |
| F4 | Alternatif | Pilih kolom nama (atau kode A1, A2, ...) dan kolom keterangan tambahan |
| F5 | Kriteria | Jumlah bebas; nama dapat diubah; Benefit/Cost wajib dipilih pengguna |
| F6 | Bobot | Angka positif skala apa pun, dinormalisasi menjadi total 1; koma atau titik desimal |
| F7 | Konversi | Angka asli, teks ke skor (maks 50 kategori), rentang ke skor (batas atas termasuk) |
| F8 | Validasi | Pesan menyebut kriteria dan nomor baris; tidak ada baris yang dibuang diam-diam |
| F9 | Hasil | Rekomendasi, Ranking (beserta nilai kriteria), Matriks X, R, Terbobot, Langkah Hitung, 2/3/4/6 desimal |
| F10 | Hitung ulang | Setiap perubahan data atau pengaturan menyembunyikan hasil lama sampai dihitung ulang |
| F11 | Ekspor | `.xlsx` dengan sheet Ranking, Kriteria, Matriks X, Matriks R, Terbobot |
| F12 | Contoh | Contoh beasiswa dari materi dan template Excel |
| F13 | Insight & Saran AI | Tab "Insight & Saran AI" di Hasil Perankingan; tombol "Generate Insight AI" (tidak otomatis); hasil tiga bagian: Ringkasan Hasil, Penyebab Utama, Saran & Pertimbangan Keputusan; hanya ringkasan terstruktur yang dikirim ke `/api/insight` (Gemini lalu fallback Groq); insight lama ditandai "perlu diperbarui" bila data, kriteria, atau bobot berubah |

## 5. Aturan perhitungan
1. `w_j = bobot_j / Σ bobot`
2. Benefit: `r_ij = x_ij / max_i(x_ij)`
3. Cost: `r_ij = min_i(x_ij) / x_ij`
4. `V_i = Σ_j (w_j × r_ij)`, diurutkan dari terbesar.
5. Tanpa pembulatan di tengah perhitungan.
6. Seri: selisih V di bawah 1e-10 mendapat peringkat sama (1, 1, 3); urutan mengikuti data asli.
7. Ditolak: nilai negatif, sel kosong, Cost bernilai 0, Benefit yang seluruhnya 0,
   bobot ≤ 0, kurang dari 2 alternatif.
8. Pada konversi, Benefit/Cost berlaku terhadap skor hasil konversi.

Acuan uji (bobot 5, 3, 2; Benefit, Cost, Benefit):

| Nama | Rapor | Penghasilan | Tanggungan | V | Peringkat |
|---|---|---|---|---|---|
| Heru | 85 | 1300000 | 3 | 0,841605 | 2 |
| Andi | 93 | 3000000 | 2 | 0,713333 | 3 |
| Bambang | 85 | 800000 | 2 | 0,890323 | 1 |

## 6. Non-fungsional
- Perhitungan SAW dan pembacaan file di sisi klien. Data pengguna tidak dikirim ke mana pun kecuali
  saat pengguna menekan "Generate Insight AI": ringkasan terstruktur (nama file/kasus, kriteria dan
  bobot, peringkat teratas, nilai V, serta ringkasan X/R alternatif utama) dikirim ke `/api/insight`
  untuk diproses Gemini/Groq. Data mentah, seluruh baris alternatif, dan isi sel di luar ringkasan
  tidak dikirim.
- Insight tidak dibuat otomatis saat bobot, kriteria, atau pembulatan berubah; hanya lewat tombol.
- Responsif mulai lebar 360 px; tabel lebar digulir di dalam wadahnya.
- Dapat dipakai dengan keyboard; kontrol memiliki label.
- Bahasa Indonesia.

## 7. Desain
Mengikuti prototype awal agar sama saat presentasi: header hijau, latar abu muda, kartu putih
bersudut membulat. Desktop dua kolom (kiri: 1. Data Alternatif dan 2. Kriteria dan Bobot; kanan:
3. Hasil Perankingan). Di layar sempit menjadi satu kolom. Hasil berisi 4 kartu ringkasan, tombol
tab bergaris hijau, dan tabel dengan judul hijau muda; 10 peringkat teratas diberi latar hijau muda.
Pesan kesalahan berupa banner merah muda di bagian atas. Warna utama `#0b6b3b`; semua token ada di
`src/app/globals.css`. Font Inter (di-host sendiri).

## 8. Teknis
Next.js (App Router), React, TypeScript, Tailwind CSS v4, papaparse, read-excel-file,
write-excel-file, Vitest. Hosting Vercel. Supabase tidak dipakai karena tidak ada data yang disimpan.
Kunci AI dibaca dari environment variable server `GEMINI_API_KEY` dan `GROQ_API_KEY` (salah satu atau
keduanya); model yang berhasil di-cache di memori proses, bukan database.

| File | Isi |
|---|---|
| `src/lib/saw.ts` | Rumus SAW (murni) |
| `src/lib/prepare.ts` | Konversi dan validasi menjadi matriks X |
| `src/lib/number.ts` | Pembacaan format angka |
| `src/lib/table.ts`, `read-file.ts` | Pembacaan file dan pembentukan tabel |
| `src/lib/export.ts` | Isi file hasil |
| `src/lib/demo.ts` | Contoh beasiswa |
| `src/lib/insight.ts` | Ringkasan hasil untuk AI, prompt, pembersih kunci, parser respons, sidik perubahan |
| `src/app/api/insight/route.ts` | Endpoint POST Gemini → fallback Groq, cache model, detail error |
| `src/components/` | `App` (state), `DataStep`, `CriteriaStep`, `Results`, `InsightPanel`, `DataTable`, `DataPreview`, `Card` |
| `tests/saw.test.ts`, `tests/insight.test.ts` | Tes logika |

## 9. Ide lanjutan (belum dikerjakan)
- Analisis sensitivitas: bandingkan peringkat antar skenario bobot.
- Simpan dan muat pengaturan sebagai file JSON, tanpa server.
- Input data manual di tabel.
- Rumus Excel aktif pada file hasil.
- Cetak atau ekspor PDF.
- Contoh data kedua (misalnya restock produk).
