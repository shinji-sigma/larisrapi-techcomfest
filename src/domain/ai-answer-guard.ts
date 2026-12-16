/**
 * Pengaman deterministik untuk teks jawaban AI.
 *
 * Model bahasa sesekali salah menyalin nominal panjang (mis. Rp1.812.800
 * ditulis Rp1.812.000) atau memakai istilah yang dilarang ("laba bersih").
 * Modul ini membetulkan nominal Rupiah yang HAMPIR sama dengan angka resmi
 * dari data toko, tanpa menyentuh angka hasil hitungan AI yang memang berbeda
 * (mis. alokasi modal Rp120.000).
 */

const RUPIAH_PATTERN = /Rp(\s?)(\d{1,3}(?:\.\d{3})+|\d+)(?![\d.,]\d)/g;

/** Selisih maksimum (relatif) agar dianggap salah salin, bukan angka lain. */
const MAX_RELATIVE_DIFF = 0.002;
/** Selisih maksimum (absolut, rupiah). */
const MAX_ABSOLUTE_DIFF = 1000;

/** Kumpulkan semua angka ≥ 1.000 dari konteks data toko (rekursif). */
export function collectKnownAmounts(source: unknown): number[] {
  const found = new Set<number>();
  const walk = (value: unknown): void => {
    if (typeof value === "number") {
      if (Number.isFinite(value) && Number.isInteger(value) && value >= 1000) {
        found.add(value);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (value && typeof value === "object") {
      Object.values(value as Record<string, unknown>).forEach(walk);
    }
  };
  walk(source);
  return [...found];
}

function formatThousands(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function findNearKnown(amount: number, known: number[]): number | null {
  if (known.includes(amount)) return null;
  let best: number | null = null;
  let bestDiff = Infinity;
  for (const candidate of known) {
    const diff = Math.abs(candidate - amount);
    if (
      diff > 0 &&
      diff <= MAX_ABSOLUTE_DIFF &&
      diff / candidate <= MAX_RELATIVE_DIFF &&
      String(candidate).length === String(amount).length &&
      diff < bestDiff
    ) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

/** Betulkan nominal Rupiah yang salah salin sedikit dari angka resmi. */
export function correctRupiahAmounts(text: string, known: number[]): string {
  if (known.length === 0) return text;
  return text.replace(RUPIAH_PATTERN, (match, space: string, digits: string) => {
    const amount = Number(digits.replace(/\./g, ""));
    if (!Number.isFinite(amount) || amount < 1000) return match;
    const corrected = findNearKnown(amount, known);
    return corrected === null ? match : `Rp${space}${formatThousands(corrected)}`;
  });
}

/** Ganti istilah "laba bersih" — biaya operasional belum dihitung aplikasi. */
export function replaceForbiddenTerms(text: string): string {
  return text
    .replace(/Laba bersih/g, "Laba kotor")
    .replace(/LABA BERSIH/g, "LABA KOTOR")
    .replace(/laba bersih/gi, "laba kotor");
}

/** Terapkan seluruh pengaman pada satu teks jawaban AI. */
export function guardAiText(text: string, known: number[]): string {
  return replaceForbiddenTerms(correctRupiahAmounts(text, known));
}
