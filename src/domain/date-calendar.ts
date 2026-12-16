import { getLocalDateString } from "./formatting";

export const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export const WEEKDAY_SHORT_ID = [
  "Min",
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
];

export const WEEKDAY_FULL_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

export interface CalendarDay {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

export function buildMonthGrid(
  year: number,
  monthIndex: number
): CalendarDay[] {
  const firstDayOffset = new Date(year, monthIndex, 1).getDay();
  return Array.from({ length: 42 }, (_, index) => {
    const dt = new Date(year, monthIndex, 1 - firstDayOffset + index);
    return {
      iso: getLocalDateString(dt),
      day: dt.getDate(),
      inCurrentMonth:
        dt.getFullYear() === year && dt.getMonth() === monthIndex,
    };
  });
}

export function shiftMonthIso(dateStr: string, deltaMonths: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const monthIndex = m - 1 + deltaMonths;
  const targetYear = y + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  return getLocalDateString(
    new Date(targetYear, targetMonth, Math.min(d, lastDay))
  );
}

export function formatFullDateId(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAY_FULL_ID[dt.getDay()]}, ${d} ${MONTH_NAMES_ID[m - 1]} ${y}`;
}
