# Panduan untuk AI agent

Baca `PRD.md` sebelum mengubah apa pun.

- Rumus ada di `src/lib/saw.ts`. Jangan diubah tanpa permintaan jelas dari pemilik.
- Jangan membulatkan angka di dalam perhitungan.
- Jangan menambah server, database, login, analytics, atau pengiriman data pengguna.
- Desain mengikuti PRD bagian 7. Warna diambil dari token di `src/app/globals.css`.
- Teks antarmuka berbahasa Indonesia.
- Perubahan logika wajib disertai tes. Sebelum selesai: `npm test` dan `npm run build`.
- Perbarui `PRD.md` bila kebutuhan berubah.
