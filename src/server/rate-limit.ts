/**
 * Pembatas laju permintaan AI (in-memory, per proses Node).
 *
 * Tujuan:
 * 1. Melindungi kuota Gemini free tier (~15 RPM) dari burst ketika banyak
 *    pengguna/juri mencoba aplikasi bersamaan.
 * 2. Mencegah satu IP menghabiskan kuota untuk semua orang.
 *
 * Jika batas tercapai, route TIDAK mengembalikan error: route otomatis memakai
 * mesin deterministik lokal (parser / analisis lokal) sehingga aplikasi tetap
 * berfungsi.
 */

const WINDOW_MS = 60_000;
/** Maksimal panggilan AI per IP per menit (semua endpoint AI digabung). */
const PER_IP_LIMIT = 8;
/** Maksimal panggilan AI global per menit (di bawah 15 RPM Gemini free tier). */
const GLOBAL_LIMIT = 13;
/** Batas jumlah IP yang dilacak agar memori tidak tumbuh tanpa batas. */
const MAX_TRACKED_IPS = 5_000;

const perIp = new Map<string, number[]>();
let globalHits: number[] = [];

function prune(hits: number[], now: number): number[] {
  const cutoff = now - WINDOW_MS;
  let i = 0;
  while (i < hits.length && hits[i] <= cutoff) i++;
  return i === 0 ? hits : hits.slice(i);
}

export function getClientIp(request: Request): string {
  const h = request.headers;
  const direct =
    h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for");
  const ip = direct?.split(",")[0]?.trim();
  return ip || "unknown";
}

export type AiQuotaResult =
  | { ok: true }
  | { ok: false; scope: "ip" | "global"; retryAfterSec: number; reason: string };

export function takeAiQuota(request: Request, now = Date.now()): AiQuotaResult {
  globalHits = prune(globalHits, now);
  const ip = getClientIp(request);
  const ipHits = prune(perIp.get(ip) ?? [], now);

  if (ipHits.length >= PER_IP_LIMIT) {
    perIp.set(ip, ipHits);
    const retryAfterSec = Math.max(1, Math.ceil((ipHits[0] + WINDOW_MS - now) / 1000));
    return {
      ok: false,
      scope: "ip",
      retryAfterSec,
      reason: `Batas ${PER_IP_LIMIT} permintaan AI per menit tercapai. Coba lagi dalam ${retryAfterSec} detik.`,
    };
  }

  if (globalHits.length >= GLOBAL_LIMIT) {
    const retryAfterSec = Math.max(1, Math.ceil((globalHits[0] + WINDOW_MS - now) / 1000));
    return {
      ok: false,
      scope: "global",
      retryAfterSec,
      reason: `Server AI sedang ramai. Coba lagi dalam ${retryAfterSec} detik.`,
    };
  }

  ipHits.push(now);
  globalHits.push(now);
  perIp.set(ip, ipHits);

  if (perIp.size > MAX_TRACKED_IPS) {
    for (const [key, hits] of perIp) {
      if (prune(hits, now).length === 0) perIp.delete(key);
    }
    // Jika masih penuh, buang entri tertua (Map menjaga urutan penyisipan)
    while (perIp.size > MAX_TRACKED_IPS) {
      const oldest = perIp.keys().next().value;
      if (oldest === undefined) break;
      perIp.delete(oldest);
    }
  }

  return { ok: true };
}

/** Hanya untuk unit test. */
export function __resetAiQuotaForTests(): void {
  perIp.clear();
  globalHits = [];
}
