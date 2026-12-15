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
- **100% Perhitungan Deterministik di Kode**: neraca stok, estimasi biaya barang terbuang (hanya jika HPP per unit tersedia), status stok habis sebelum tutup, dan **saran acuan produksi besok** dihitung secara deterministik & transparan (bukan tebakan AI), teruji oleh 22 unit test otomatis.

---

## Fitur Utama

1. **Kondisi Awal Bersih + Simulasi 7 Hari 1-Klik (`/`)** — tanpa login wajib, ruang data terisolasi otomatis di browser masing-masing pengguna, lengkap dengan **Ekspor/Impor JSON**.
2. **Pencatatan Bahasa Sehari-hari, Suara & Manual + Review Draft (`/catat`)** — *live preview* responsif, penanda angka hasil kalkulasi `'sisanya'`, validasi angka ketat, serta integrasi **Gemini 3.5 Flash Lite** (opsional) dengan *fallback* otomatis ke parser lokal deterministik.
3. **Dashboard Harian & Bar Komposisi Interaktif (`/`)** — ringkasan angka `tabular-nums`, bar komposisi per produk interaktif saat di-hover/klik, sorotan stok habis sebelum tutup, dan estimasi biaya terbuang berdasarkan cakupan HPP.
4. **Rencana Produksi Besok Deterministik + Cetak Dapur & CSV (`/rencana-besok`)** — *Weighted Moving Average* 7 hari, *stockout boost* (+10–15%), pengurangan saat *waste* > 15%, guardrail ±25%, penjelasan rumus terbuka, kontrol stepper taktil, **Cetak Daftar Dapur**, dan **Unduh CSV**.
5. **Riwayat & Tren 7/14 Hari + Ekspor CSV (`/riwayat`)** — grafik tren, efisiensi jual, filter per produk, dan ekspor CSV siap buka di Excel.
6. **Kelola Produk & HPP Opsional (`/produk`)** — master produk, alias parser kata kunci harian, acuan awal, dan biaya/unit opsional.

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

## Pengujian & Verifikasi

```bash
npm test          # 22 unit test engine deterministik (Vitest)
npm run typecheck # Pengecekan tipe TypeScript
npm run build     # Build produksi Next.js
```
