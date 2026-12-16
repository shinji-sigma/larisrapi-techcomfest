/**
 * Parser teks angka untuk kolom input (bukan <input type="number">).
 *
 * Alasan: <input type="number"> di browser membuang koma ("10,5" -> 105) dan
 * membaca titik ribuan Indonesia sebagai desimal ("2.500" -> 2,5). Parser di
 * sini menjaga nilai asli agar validator bisa menolak secara jujur.
 */

export interface ParsedNumberText {
  /** null = kosong; NaN = tidak sah; selain itu angka hasil parse. */
  value: number | null;
  error: string | null;
}

const THOUSANDS_PATTERN = /^\d{1,3}(?:[.,]\d{3})+$/;

/**
 * Jumlah barang (pcs). Desimal TIDAK dibulatkan: "10,5" -> 10.5 dengan error,
 * sehingga pemanggil bisa meneruskan nilai desimal ke validator domain.
 */
export function parseQuantityText(text: string): ParsedNumberText {
  const s = text.trim();
  if (s === "") return { value: null, error: null };
  if (/^\d+$/.test(s)) return { value: Number(s), error: null };
  if (/^-\d+$/.test(s)) {
    return { value: Number(s), error: "Jumlah tidak boleh negatif." };
  }
  if (/^-?\d+[.,]\d+$/.test(s)) {
    return {
      value: Number(s.replace(",", ".")),
      error: "Jumlah dihitung per biji — gunakan bilangan bulat, bukan desimal.",
    };
  }
  return { value: Number.NaN, error: "Isi dengan angka saja, mis. 40." };
}

/**
 * Nominal Rupiah: menerima "2500", "2.500", "2,500", "Rp 2.500", "2,5rb", "12.5k".
 * Rupiah tidak memakai desimal, jadi "2.5" atau "2,50" ditolak dengan pesan jelas.
 */
/**
 * Nominal Rupiah untuk HPP/harga jual. Kosong = belum diisi (null).
 * Rp0 ditolak agar tidak tertukar dengan "belum diisi" dan tidak membuat
 * laba sama dengan omzet.
 */
export function parseRupiahText(text: string): ParsedNumberText {
  const parsed = parseRupiahRaw(text);
  if (parsed.value === 0) {
    return {
      value: Number.NaN,
      error: "Nominal Rp0 tidak dipakai. Kosongkan bila belum tahu harganya.",
    };
  }
  return parsed;
}

function parseRupiahRaw(text: string): ParsedNumberText {
  const s = text
    .trim()
    .toLowerCase()
    .replace(/^rp\.?/, "")
    .replace(/\s+/g, "");
  if (s === "") return { value: null, error: null };

  const short = s.match(/^(\d+(?:[.,]\d+)?)(rb|ribu|k)$/);
  if (short) {
    const value = Number(short[1].replace(",", ".")) * 1000;
    if (Number.isInteger(value)) return { value, error: null };
    return {
      value: Number.NaN,
      error: "Nominal ribuan tidak bulat. Tulis lengkap, mis. 2.500.",
    };
  }
  if (THOUSANDS_PATTERN.test(s)) {
    return { value: Number(s.replace(/[.,]/g, "")), error: null };
  }
  if (/^\d+$/.test(s)) return { value: Number(s), error: null };
  if (/^\d+[.,]\d{1,2}$/.test(s)) {
    return {
      value: Number.NaN,
      error: "Rupiah tidak memakai desimal. Tulis 2.500 atau 2500.",
    };
  }
  return { value: Number.NaN, error: "Isi nominal angka saja, mis. 2.500." };
}

export function formatQuantityForInput(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "";
  return String(value).replace(".", ",");
}

export function formatRupiahForInput(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "";
  return Math.round(value).toLocaleString("id-ID");
}

/** Nama produk dinormalisasi untuk cek nama ganda (huruf & spasi). */
export function normalizeProductName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Cari produk lain yang namanya sama (abaikan kapital & spasi ganda). */
export function findDuplicateProductName<T extends { id: string; name: string }>(
  name: string,
  products: T[],
  excludeId?: string | null
): T | undefined {
  const key = normalizeProductName(name);
  return products.find(
    (p) => p.id !== excludeId && normalizeProductName(p.name) === key
  );
}
