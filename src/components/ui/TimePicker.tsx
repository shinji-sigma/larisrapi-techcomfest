"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Clock } from "lucide-react";
import { getBottomOverlayInset } from "./viewport-inset";

const HOURS = Array.from({ length: 24 }, (_, index) =>
  String(index).padStart(2, "0")
);
const MINUTES = Array.from({ length: 60 }, (_, index) =>
  String(index).padStart(2, "0")
);

interface TimePickerProps {
  value: string | null;
  onChange: (value: string) => void;
  ariaLabel?: string;
}

function parseTime(value: string | null): { hour: string; minute: string } | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return {
    hour: String(hour).padStart(2, "0"),
    minute: String(minute).padStart(2, "0"),
  };
}

function currentTimeParts(): { hour: string; minute: string } {
  const now = new Date();
  return {
    hour: String(now.getHours()).padStart(2, "0"),
    minute: String(Math.floor(now.getMinutes() / 5) * 5).padStart(2, "0"),
  };
}

export function TimePicker({
  value,
  onChange,
  ariaLabel = "Jam habis sebelum tutup",
}: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const [placeAbove, setPlaceAbove] = useState(false);
  const [hour, setHour] = useState("00");
  const [minute, setMinute] = useState("00");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);
  const hourRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const minuteRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hourLabelId = useId();
  const minuteLabelId = useId();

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
    const hourList = hourListRef.current;
    const selectedHour = hourList?.querySelector<HTMLElement>(
      '[aria-selected="true"][data-part="hour"]'
    );
    if (hourList && selectedHour) {
      hourList.scrollTop = Math.max(0, selectedHour.offsetTop - 56);
      selectedHour.focus({ preventScroll: true });
    }
    const minuteList = minuteListRef.current;
    const selectedMinute = minuteList?.querySelector<HTMLElement>(
      '[aria-selected="true"][data-part="minute"]'
    );
    if (minuteList && selectedMinute) {
      minuteList.scrollTop = Math.max(0, selectedMinute.offsetTop - 56);
    }
  }, [open]);

  const openPanel = () => {
    const initial = parseTime(value) ?? currentTimeParts();
    setHour(initial.hour);
    setMinute(initial.minute);
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow =
        window.innerHeight - getBottomOverlayInset() - rect.bottom;
      setPlaceAbove(spaceBelow < 270 && rect.top > 270);
    }
    setOpen(true);
  };

  const closePanel = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const selectHour = (nextHour: string) => {
    setHour(nextHour);
    onChange(`${nextHour}:${minute}`);
  };

  const selectMinute = (nextMinute: string, closeAfter = true) => {
    setMinute(nextMinute);
    onChange(`${hour}:${nextMinute}`);
    if (closeAfter) closePanel(true);
  };

  const handleListKeyDown = (
    part: "hour" | "minute",
    event: React.KeyboardEvent<HTMLDivElement>
  ) => {
    const items = part === "hour" ? HOURS : MINUTES;
    const current = part === "hour" ? hour : minute;
    const currentIndex = items.indexOf(current);
    let nextIndex: number | null = null;

    if (event.key === "ArrowDown") {
      nextIndex = Math.min(items.length - 1, currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      nextIndex = Math.max(0, currentIndex - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }
    if (nextIndex === null) return;

    event.preventDefault();
    const nextValue = items[nextIndex];
    if (part === "hour") {
      selectHour(nextValue);
      hourRefs.current[nextValue]?.focus();
    } else {
      selectMinute(nextValue, false);
      minuteRefs.current[nextValue]?.focus();
    }
  };

  const handleRootKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      closePanel(true);
    }
  };

  const handleRootBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (open && !rootRef.current?.contains(event.relatedTarget as Node)) {
      setOpen(false);
    }
  };

  return (
    <div
      ref={rootRef}
      onKeyDown={handleRootKeyDown}
      onBlur={handleRootBlur}
      className="relative inline-block"
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? setOpen(false) : openPanel())}
        onKeyDown={(event) => {
          if (!open && event.key === "ArrowDown") {
            event.preventDefault();
            openPanel();
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${ariaLabel}${value ? `, ${value}` : ""}`}
        className="animate-pop inline-flex items-center gap-1 rounded-lg border border-neutral-200/90 bg-white px-2 py-1 text-xs text-neutral-700 hover:border-brand-300 transition-colors cursor-pointer"
      >
        <Clock className="h-3 w-3 text-neutral-400" />
        <span
          className={`tabular ${
            value ? "font-medium text-neutral-800" : "text-neutral-400"
          }`}
        >
          {value ?? "Pilih jam"}
        </span>
        <ChevronDown
          className={`h-3 w-3 text-neutral-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pilih jam habis"
          className={`absolute left-0 z-50 w-[11.5rem] rounded-xl border border-brand-200/80 bg-[#fffdf8] p-2 shadow-[0_18px_40px_-16px_rgba(11,74,55,0.35)] animate-pop ${
            placeAbove ? "bottom-full mb-1.5" : "top-full mt-1.5"
          }`}
        >
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <p
                id={hourLabelId}
                className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-400"
              >
                Jam
              </p>
              <div
                ref={hourListRef}
                role="listbox"
                aria-labelledby={hourLabelId}
                onKeyDown={(event) => handleListKeyDown("hour", event)}
                className="relative max-h-44 overflow-y-auto space-y-0.5 pr-0.5"
              >
                {HOURS.map((item) => {
                  const selected = item === hour;
                  return (
                    <button
                      key={item}
                      ref={(el) => {
                        hourRefs.current[item] = el;
                      }}
                      type="button"
                      role="option"
                      data-part="hour"
                      aria-selected={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => selectHour(item)}
                      className={`block w-full rounded-md px-2 py-1 text-center text-xs tabular transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        selected
                          ? "bg-brand-700 text-white font-semibold"
                          : "text-neutral-700 hover:bg-brand-50"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p
                id={minuteLabelId}
                className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-400"
              >
                Menit
              </p>
              <div
                ref={minuteListRef}
                role="listbox"
                aria-labelledby={minuteLabelId}
                onKeyDown={(event) => handleListKeyDown("minute", event)}
                className="relative max-h-44 overflow-y-auto space-y-0.5 pr-0.5"
              >
                {MINUTES.map((item) => {
                  const selected = item === minute;
                  return (
                    <button
                      key={item}
                      ref={(el) => {
                        minuteRefs.current[item] = el;
                      }}
                      type="button"
                      role="option"
                      data-part="minute"
                      aria-selected={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => selectMinute(item)}
                      className={`block w-full rounded-md px-2 py-1 text-center text-xs tabular transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        selected
                          ? "bg-brand-700 text-white font-semibold"
                          : "text-neutral-700 hover:bg-brand-50"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between border-t border-neutral-200/70 px-1 pt-1.5">
            <span className="text-[10px] text-neutral-400 tabular">
              {value ?? "--:--"}
            </span>
            <button
              type="button"
              onClick={() => closePanel(true)}
              className="text-[11px] font-medium text-brand-700 hover:text-brand-900 transition-colors cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
