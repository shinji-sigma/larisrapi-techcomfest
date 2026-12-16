# LarisRapi — Asisten Pencatatan Harian & Rencana Produksi UMKM Roti/Jajanan

**Web Application Competition — TECHCOMFEST 2027 (UKM PCC Politeknik Negeri Semarang)**

- **Live Web App (HTTPS)**: https://larispas.shinframe.my.id
- **Sub-Tema**: Sub-Tema 2 — *Economy & Digital Empowerment (UMKM / Ekonomi Kreatif)*
- **SDG Terkait**: **SDG 8** (*Decent Work and Economic Growth*) — meningkatkan efisiensi operasional UMKM harian dengan menekan kerugian barang terbuang (*food waste cost*) dan mencegah hilangnya omzet akibat stok habis sebelum tutup.

---

## Masalah Nyata & Solusi

Penjual roti dan jajanan harian (3–10 jenis produk) sering menghadapi dua kebocoran profit setiap hari:
1. **Overproduksi** — roti/jajanan sisa tidak tahan lama dan terbuang, langsung memotong modal harian.
2. **Underproduksi** — produk laris habis jauh sebelum jam tutup toko (*lost sales*).

**LarisRapi** menyelesaikannya dengan pendekatan **Hybrid AI Extractor + Deterministic Core**:
- **Input secepat mengirim chat**: ketik bahasa sehari-hari (*"Buat 40 donat, terjual 31, dibagikan 4, sisanya dibuang"*), **input suara (`id-ID`)**, atau form manual.
- **Wajib Pemeriksaan & Koreksi Draft**: tidak ada angka yang langsung tersimpan tanpa review dan validasi neraca stok (`terjual + dibagikan + terbuang <= dibuat`).
- **100% Perhitungan Deterministik di Kode**: neraca stok, estimasi biaya barang terbuang (hanya jika HPP per unit tersedia), status stok habis sebelum tutup, laporan keuangan/limbah, dan **saran acuan produksi besok** dihitung secara deterministik & transparan (bukan tebakan AI), teruji oleh 45 unit test otomatis.

---

## Fitur Utama

1. **Kondisi Awal Bersih + Simulasi 7 Hari 1-Klik (`/`)** — tanpa login wajib, ruang data terisolasi otomatis di browser masing-masing pengguna, lengkap dengan **Ekspor/Impor JSON**.
2. **Pencatatan Bahasa Sehari-hari, Suara & Manual + Review Draft (`/catat`)** — ekstraksi cerita bebas/WhatsApp & konversi satuan (`lusin`, `kodi`, `loyang`), dukungan `"semua terjual habis"` (termasuk pengecualian `"kecuali ..."`), penjelasan AI 1 kalimat, penanda angka hasil kalkulasi `'sisanya'`, validasi angka ketat, serta integrasi **Gemini 3.5 Flash Lite** (opsional) dengan *retry* & *fallback* otomatis ke parser lokal deterministik.
3. **Dashboard Harian, Bar Komposisi & Asisten Strategi AI (`/`)** — ringkasan angka `tabular-nums`, bar komposisi per produk interaktif saat di-hover/klik, sorotan stok habis sebelum tutup, estimasi biaya terbuang berdasarkan cakupan HPP, serta **Asisten Strategi AI** (3 aksi besok + draf promo WhatsApp siap salin) dan **Drawer Tanya AI** berbasis data deterministik.
4. **Rencana Produksi Besok Deterministik + Cetak Dapur & CSV (`/rencana-besok`)** — *Weighted Moving Average* 7 hari, *stockout boost* (+10–15%), pengurangan saat *waste* > 15%, guardrail ±25%, penjelasan rumus terbuka, kontrol stepper taktil, **Cetak Daftar Dapur**, dan **Unduh CSV**.
5. **Riwayat & Tren 7/14 Hari + Ekspor CSV & Cetak/PDF (`/riwayat`)** — grafik tren, efisiensi jual, filter per produk, ekspor CSV format Excel Indonesia (pemisah `;`, desimal koma), dan cetak/PDF.
6. **Laporan Usaha & Limbah 7/30/90 Hari + Cetak/PDF (`/laporan`)** — estimasi omzet, laba kotor (hanya menghitung produk yang memiliki harga jual **dan** HPP), **laba setelah limbah & bonus** (omzet − HPP seluruh unit dibuat), kerugian limbah, grafik Recharts, ekspor CSV, cetak/PDF, serta ringkasan Asisten Strategi AI.
7. **Kelola Produk & Pembuat Produk Otomatis AI (`/produk`)** — tambah produk otomatis dari **1 kata/teks**, **foto daftar harga (Gemini Vision)**, atau **file CSV/Excel** lengkap dengan alias parser otomatis anti-bentrok, acuan awal, dan HPP opsional.

---

## Menjalankan Lokal & Deploy di Server Sendiri

### Lokal (Development)
```bash
npm install
npm run dev
```
Buka `http://localhost:3000`.

### Mengaktifkan Ekstraksi Gemini 3.5 Flash Lite (Opsional)
Salin `.env.example` menjadi `.env.local` (atau set di environment server):
```bash
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
```
Tanpa `GEMINI_API_KEY`, aplikasi tetap berjalan 100% normal menggunakan parser bahasa Indonesia deterministik lokal.

### Deploy di Server Sendiri (VPS / Linux / Node.js)
```bash
npm ci
npm run build
npm run start -- -p 3000
```
Disarankan menjalankan `npm run start` di balik **PM2** (`pm2 start npm --name larisrapi -- start`) dan reverse proxy **Nginx / Caddy** dengan HTTPS agar fitur **Input Suara (Web Speech API)** bekerja optimal di browser (Web Speech API membutuhkan HTTPS di luar `localhost`).

---

## Keamanan, Privasi & Kinerja

- **Data privat di perangkat**: produk & catatan tersimpan di `localStorage` browser pengguna (tanpa login, tanpa database pusat). Cadangan bisa diekspor/impor sebagai JSON.
- **API key aman di server**: `GEMINI_API_KEY` hanya dibaca oleh route API Next.js dan tidak pernah dikirim ke browser.
- **Pembatas laju AI**: maksimal 8 permintaan AI/menit per IP dan 13/menit global (di bawah kuota Gemini free tier). Saat batas tercapai, aplikasi **otomatis memakai mesin deterministik lokal** sehingga tetap berfungsi tanpa error.
- **Validasi input ketat**: semua payload API divalidasi Zod dengan batas ukuran body & jumlah data; AI tidak bisa mengubah angka — validator deterministik yang memutuskan draft boleh disimpan.
- **Aturan data**: jumlah harus bilangan bulat ≥ 0 (desimal & negatif ditolak, tidak dibulatkan diam-diam); total keluar tidak boleh melebihi jumlah dibuat; baris yang semua angkanya 0 tidak disimpan; nama produk tidak boleh ganda; HPP/harga jual dikosongkan bila belum diketahui (Rp0 ditolak) sehingga laba tidak pernah dikarang.
- **Jujur saat AI tidak tersedia**: jawaban Tanya AI dan analisis tetap dihitung langsung dari data toko, nominal Rupiah di jawaban AI dicocokkan ulang dengan angka sistem.
- **AI ter-grounding**: prompt hanya berisi angka hasil hitungan sistem beserta catatan cakupan periode, rincian tanggal/jam stok habis, dan catatan HPP yang belum lengkap.
- **Ringan**: grafik (Recharts) dan parser Excel (SheetJS) dimuat terpisah hanya saat dibutuhkan; semua halaman dirender statis (First Load JS ±140 KB).
- `npm audit --omit=dev`: 0 kerentanan.

## Pengujian & Verifikasi

```bash
npm test          # 99 unit test: parser, validasi, laporan, pengaman jawaban AI, rate limit (Vitest)
npm run typecheck # Pengecekan tipe TypeScript
npm run build     # Build produksi Next.js
```
