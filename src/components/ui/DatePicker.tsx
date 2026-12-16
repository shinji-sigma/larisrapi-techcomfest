"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  buildMonthGrid,
  formatFullDateId,
  MONTH_NAMES_ID,
  shiftMonthIso,
  WEEKDAY_SHORT_ID,
} from "@/domain/date-calendar";
import { addDays, formatDateId, getLocalDateString } from "@/domain/formatting";

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  variant?: "default" | "inline";
  align?: "left" | "right";
  className?: string;
  ariaLabel?: string;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function DatePicker({
  value,
  onChange,
  variant = "default",
  align = "left",
  className = "",
  ariaLabel,
}: DatePickerProps) {
  const safeDate = isIsoDate(value) ? value : getLocalDateString();
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => Number(safeDate.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(
    () => Number(safeDate.slice(5, 7)) - 1
  );
  const [focusDate, setFocusDate] = useState(safeDate);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingFocusRef = useRef<string | null>(null);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());

  const todayIso = getLocalDateString();
  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );
  const rovingDate = cells.some((cell) => cell.iso === focusDate)
    ? focusDate
    : cells.find((cell) => cell.inCurrentMonth)?.iso;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const el = dayRefs.current.get(pending);
    if (el) {
      el.focus({ preventScroll: true });
      pendingFocusRef.current = null;
    }
  }, [open, viewYear, viewMonth, focusDate]);

  const openCalendar = () => {
    const base = isIsoDate(value) ? value : getLocalDateString();
    pendingFocusRef.current = base;
    setFocusDate(base);
    setViewYear(Number(base.slice(0, 4)));
    setViewMonth(Number(base.slice(5, 7)) - 1);
    setOpen(true);
  };

  const closeCalendar = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const selectDate = (iso: string) => {
    onChange(iso);
    closeCalendar(true);
  };

  const moveFocus = (iso: string) => {
    pendingFocusRef.current = iso;
    setFocusDate(iso);
    setViewYear(Number(iso.slice(0, 4)));
    setViewMonth(Number(iso.slice(5, 7)) - 1);
  };

  const changeMonth = (delta: number) => {
    const nextMonthIndex = viewMonth + delta;
    setViewYear(viewYear + Math.floor(nextMonthIndex / 12));
    setViewMonth(((nextMonthIndex % 12) + 12) % 12);
  };

  const handleRootKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeCalendar(true);
      return;
    }

    const target = event.target as HTMLElement;
    const cellDate = target.dataset?.date;
    if (!cellDate) return;

    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        moveFocus(addDays(cellDate, -1));
        break;
      case "ArrowRight":
        event.preventDefault();
        moveFocus(addDays(cellDate, 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        moveFocus(addDays(cellDate, -7));
        break;
      case "ArrowDown":
        event.preventDefault();
        moveFocus(addDays(cellDate, 7));
        break;
      case "PageUp":
        event.preventDefault();
        moveFocus(shiftMonthIso(cellDate, -1));
        break;
      case "PageDown":
        event.preventDefault();
        moveFocus(shiftMonthIso(cellDate, 1));
        break;
    }
  };

  const handleRootBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (open && !rootRef.current?.contains(event.relatedTarget as Node)) {
      setOpen(false);
    }
  };

  const triggerClass =
    variant === "inline"
      ? "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100 transition-colors cursor-pointer"
      : "inline-flex items-center gap-1.5 rounded-xl border border-neutral-200/90 bg-white px-3 py-2 text-xs font-medium text-neutral-800 hover:border-brand-300 transition-colors cursor-pointer";

  return (
    <div
      ref={rootRef}
      onKeyDown={handleRootKeyDown}
      onBlur={handleRootBlur}
      className={`relative inline-block ${className}`}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? setOpen(false) : openCalendar())}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            openCalendar();
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ?? `Pilih tanggal, ${formatDateId(safeDate)}`}
        className={triggerClass}
      >
        <CalendarDays className="h-3.5 w-3.5 text-brand-600 shrink-0" />
        <span className="tabular whitespace-nowrap">
          {formatDateId(safeDate, false)}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-neutral-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pilih tanggal"
          className={`absolute z-50 mt-2 w-[19rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-brand-200/80 bg-[#fffdf8] p-3 shadow-[0_24px_60px_-20px_rgba(11,74,55,0.45)] animate-pop ${
            align === "right"
              ? "left-0 sm:left-auto sm:right-0"
              : "left-0"
          }`}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => changeMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="p-1.5 rounded-lg text-neutral-500 hover:text-brand-900 hover:bg-brand-50 transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <p className="text-sm font-semibold text-neutral-900">
              {MONTH_NAMES_ID[viewMonth]} {viewYear}
            </p>
            <button
              type="button"
              onClick={() => changeMonth(1)}
              aria-label="Bulan berikutnya"
              className="p-1.5 rounded-lg text-neutral-500 hover:text-brand-900 hover:bg-brand-50 transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7">
            {WEEKDAY_SHORT_ID.map((dayName) => (
              <div
                key={dayName}
                className="py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-neutral-400"
              >
                {dayName}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((cell) => {
              const isSelected = cell.iso === safeDate;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  ref={(el) => {
                    if (el) dayRefs.current.set(cell.iso, el);
                    else dayRefs.current.delete(cell.iso);
                  }}
                  type="button"
                  data-date={cell.iso}
                  tabIndex={cell.iso === rovingDate ? 0 : -1}
                  onClick={() => selectDate(cell.iso)}
                  aria-label={formatFullDateId(cell.iso)}
                  aria-pressed={isSelected}
                  aria-current={isToday ? "date" : undefined}
                  className={`h-8 w-full rounded-lg text-xs tabular transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                    isSelected
                      ? "bg-brand-700 text-white font-semibold hover:bg-brand-800"
                      : isToday
                        ? "border border-brand-400 text-brand-800 font-semibold hover:bg-brand-50"
                        : cell.inCurrentMonth
                          ? "text-neutral-800 hover:bg-brand-50"
                          : "text-neutral-300 hover:bg-neutral-100"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-neutral-200/70 pt-2">
            <span className="text-[11px] text-neutral-400 tabular">
              {formatDateId(safeDate, false)}
            </span>
            <button
              type="button"
              onClick={() => selectDate(todayIso)}
              className="rounded-lg px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-50 transition-colors cursor-pointer"
            >
              Hari ini
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
