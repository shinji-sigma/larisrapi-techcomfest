/**
 * Tinggi bilah navigasi bawah (mobile) yang menutupi viewport, agar menu
 * mengambang (dropdown, pemilih jam) tidak terbuka di balik bilah tersebut.
 */
export function getBottomOverlayInset(): number {
  if (typeof document === "undefined") return 0;
  const nav = document.querySelector<HTMLElement>(
    'nav[aria-label="Navigasi bawah"]'
  );
  if (!nav || getComputedStyle(nav).display === "none") return 0;
  const rect = nav.getBoundingClientRect();
  return Math.max(0, window.innerHeight - rect.top);
}
