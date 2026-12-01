# SPK SAW

Web app perankingan alternatif dengan metode Simple Additive Weighting (SAW). Bisa dipakai untuk
kasus apa pun: beasiswa, restock produk, pemilihan supplier, seleksi karyawan, dan lainnya.
Semua data diproses di browser. Tanpa login, tanpa database, tanpa environment variable.

## Langkah yang perlu kamu lakukan

### 1. Siapkan alat
- Node.js 22.12 atau lebih baru (cek: `node -v`)
- Git, akun GitHub, akun Vercel

### 2. Jalankan di laptop
Ekstrak ZIP, buka folder `spk-saw` di VSCode, lalu di terminal:

```bash
npm install
npm run dev
```

Buka http://localhost:3000

### 3. Cek hitungan
```bash
npm test
```
Semua tes harus lulus. Setelah itu klik **Pakai data contoh**, lalu **Hitung SAW**:

| Peringkat | Nama | V |
|---|---|---|
| 1 | Bambang | 0,8903 |
| 2 | Heru | 0,8416 |
| 3 | Andi | 0,7133 |

### 4. Tes dengan datamu
Checklist:
- [ ] Upload `.xlsx` dan `.csv` milikmu
- [ ] Pilih kolom nama, kriteria, Benefit/Cost, dan bobot
- [ ] Cocokkan 2 atau 3 alternatif dengan hitungan manual (buka tab **Langkah Hitung**)
- [ ] Ubah bobot, klik **Hitung ulang SAW**
- [ ] Unduh hasil Excel dan buka filenya
- [ ] Buka di HP setelah deploy

### 5. Upload ke GitHub
Buat repository kosong di GitHub, lalu:

```bash
git init
git add .
git commit -m "SPK SAW"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```
Ganti `USERNAME` dan `NAMA-REPO`.

### 6. Deploy ke Vercel
1. Masuk ke vercel.com dengan akun GitHub.
2. **Add New > Project**, lalu import repository tadi.
3. Framework terdeteksi sebagai Next.js. Biarkan pengaturan bawaan.
4. Klik **Deploy**.

Setelah itu, setiap `git push` ke `main` akan men-deploy versi baru.

## Cara pakai aplikasi

1. **Data.** Satu baris = satu alternatif, satu kolom = satu atribut, dengan satu baris judul.
2. **Kriteria.** Pilih kolom, tentukan Benefit atau Cost, isi bobot.
3. **Konversi (bila perlu).**
   - *Angka asli*: nilai dipakai langsung.
   - *Teks ke skor*: misalnya Sangat Baik = 5, Baik = 4.
   - *Rentang angka ke skor*: misalnya penghasilan ≤ 1.000.000 = 5.
4. **Hitung**, lalu lihat Ranking, Matriks Keputusan (X), Normalisasi (R), Terbobot, dan Langkah Hitung.
5. **Unduh** hasil `.xlsx`.

## Rumus

- Bobot: `w = bobot / total bobot`
- Benefit: `r = x / max(x)`
- Cost: `r = min(x) / x`
- Nilai akhir: `V = Σ (w × r)`

Pembulatan hanya untuk tampilan.

**Beda angka dengan slide materi.** Slide membulatkan di tengah hitungan (0,889 / 0,838 / 0,712),
sedangkan aplikasi tidak (0,8903 / 0,8416 / 0,7133). Urutannya sama. Selain itu, tanggungan Bambang
di tabel soal adalah 2, tetapi di gambar matriks X dan satu baris normalisasi tertulis 1. Aplikasi
memakai 2, sama seperti perhitungan nilai akhir di slide.

## Batasan

- File `.xlsx` atau `.csv`, maksimal 10 MB dan 20.000 baris. File `.xls` harus disimpan ulang.
- Nilai negatif ditolak. Nilai 0 pada Cost ditolak karena `min/x` tidak bisa dihitung.
- Sel kosong pada kolom kriteria harus dilengkapi dulu.
- Untuk rumus Excel, yang dibaca adalah hasil yang tersimpan di file.
- Pengaturan hilang jika halaman dimuat ulang (memang tidak ada penyimpanan).

## Masalah umum

| Gejala | Solusi |
|---|---|
| "ada nilai yang bukan angka" | Cek **Format angka** di **Pengaturan file**. Hapus satuan seperti "2 anak" di file, atau pakai **Teks ke skor** |
| Judul kolom salah | Buka **Pengaturan file**, ubah **Judul kolom ada di baris ke** |
| `npm install` gagal | Pastikan versi Node.js sesuai langkah 1 |

## Lanjut dengan AI agent

Lihat `PRD.md`. Contoh perintah:

> Baca PRD.md dan AGENTS.md dulu. Lalu kerjakan: [perubahan yang kamu mau].
> Jangan ubah rumus SAW. Jalankan `npm test` dan `npm run build` sebelum selesai.
