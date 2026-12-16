import { describe, expect, it } from "vitest";
import {
  buildMonthGrid,
  formatFullDateId,
  shiftMonthIso,
  MONTH_NAMES_ID,
} from "@/domain/date-calendar";

describe("date-calendar", () => {
  it("menyusun grid 6 minggu yang dimulai hari Minggu", () => {
    // 1 Desember 2026 jatuh pada hari Selasa
    const cells = buildMonthGrid(2026, 11);
    expect(cells).toHaveLength(42);
    expect(cells[0].iso).toBe("2026-11-29");
    expect(cells[0].inCurrentMonth).toBe(false);
    expect(cells[2]).toMatchObject({
      iso: "2026-12-01",
      day: 1,
      inCurrentMonth: true,
    });
    expect(cells[32]).toMatchObject({
      iso: "2026-12-31",
      day: 31,
      inCurrentMonth: true,
    });
    expect(cells[41].iso).toBe("2027-01-09");
    expect(cells[41].inCurrentMonth).toBe(false);
    expect(MONTH_NAMES_ID[11]).toBe("Desember");
  });

  it("menggeser bulan dengan aman untuk tanggal akhir bulan", () => {
    expect(shiftMonthIso("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftMonthIso("2026-03-31", -1)).toBe("2026-02-28");
    expect(shiftMonthIso("2026-12-15", 1)).toBe("2027-01-15");
    expect(shiftMonthIso("2026-01-15", -1)).toBe("2025-12-15");
    expect(shiftMonthIso("2028-01-31", 1)).toBe("2028-02-29");
  });

  it("memformat tanggal lengkap dalam bahasa Indonesia", () => {
    expect(formatFullDateId("2026-12-16")).toBe("Rabu, 16 Desember 2026");
  });
});
