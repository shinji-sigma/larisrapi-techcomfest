# Panduan Kolaborasi Tim — LarisRapi (Techcomfest 2027)

Panduan singkat agar seluruh anggota tim bisa mengerjakan fitur paralel tanpa konflik merge.

## 1. Setup Awal Setelah Clone

```bash
git clone <URL_REPO_GITHUB>
cd Tachcomfest
npm install
npm run dev
```

*(Opsional untuk mengaktifkan ekstraksi Gemini 3.5 Flash Lite)*:
```bash
cp .env.example .env.local
# Lalu isi GEMINI_API_KEY di .env.local (file ini otomatis diabaikan Git)
```

## 2. Pembagian Area Folder (Agar Tidak Bentrok)

| Anggota | Fokus | File / Folder |
| :--- | :--- | :--- |
| **Anggota 1** | Dashboard, Riwayat & Komponen Visual | `src/app/page.tsx`, `src/app/riwayat/`, `src/components/dashboard/`, `src/components/ui/` |
| **Anggota 2** | Catat Harian, Suara, AI Parser & Produk | `src/app/catat/`, `src/app/produk/`, `src/components/entry/`, `src/app/api/parse-draft/` |
| **Anggota 3** | Rencana Besok, Engine Deterministik & Test | `src/app/rencana-besok/`, `src/domain/`, `tests/domain/` |

## 3. Alur Git Harian (Wajib Sebelum Edit)

```bash
# 1. Selalu ambil update terbaru dari main
git checkout main
git pull origin main

# 2. Buat branch baru untuk fitur/perbaikan
git checkout -b feat/nama-fitur

# 3. Setelah selesai edit, verifikasi dulu sebelum commit
npm test
npm run typecheck

# 4. Commit dan push branch ke GitHub, lalu buat Pull Request
git add .
git commit -m "feat: deskripsi singkat perubahan"
git push -u origin feat/nama-fitur
```

## 4. Kerja Bareng Real-Time

Install ekstensi **VS Code Live Share** (Microsoft), klik **Live Share** di status bar kiri bawah, lalu bagikan link ke teman tim untuk mengedit file yang sama secara *real-time* dan melihat `localhost:3000` bersama.
