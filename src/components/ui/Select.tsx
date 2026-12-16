"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { getBottomOverlayInset } from "./viewport-inset";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  meta?: string;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  size?: "sm" | "md";
  invalid?: boolean;
  align?: "left" | "right";
  className?: string;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "Pilih...",
  ariaLabel,
  size = "sm",
  invalid = false,
  align = "left",
  className = "",
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [placeAbove, setPlaceAbove] = useState(false);
  const [menuMaxHeight, setMenuMaxHeight] = useState(256);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const isMd = size === "md";
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open || highlighted < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${highlighted}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, highlighted]);

  const openMenu = (startIndex?: number) => {
    // Tentukan arah buka: ke atas bila ruang di bawah (setelah dikurangi
    // bilah navigasi bawah di HP) tidak cukup untuk daftar pilihan.
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const desired = Math.min(256, options.length * 38 + 12);
      const spaceBelow =
        window.innerHeight - getBottomOverlayInset() - rect.bottom - 12;
      const spaceAbove = rect.top - 72; // sisakan ruang untuk header lengket
      const above = spaceBelow < desired && spaceAbove > spaceBelow;
      setPlaceAbove(above);
      setMenuMaxHeight(
        Math.max(120, Math.min(256, above ? spaceAbove : spaceBelow))
      );
    }
    setHighlighted(
      startIndex ?? (selectedIndex >= 0 ? selectedIndex : 0)
    );
    setOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    closeMenu(true);
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        openMenu(event.key === "ArrowUp" ? options.length - 1 : undefined);
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setHighlighted((index) =>
          Math.min(options.length - 1, index + 1)
        );
        break;
      case "ArrowUp":
        event.preventDefault();
        setHighlighted((index) => Math.max(0, index - 1));
        break;
      case "Home":
        event.preventDefault();
        setHighlighted(0);
        break;
      case "End":
        event.preventDefault();
        setHighlighted(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (highlighted >= 0) choose(highlighted);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  const handleRootKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      closeMenu(true);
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
      className={`relative ${isMd ? "w-full" : "inline-block"} ${className}`}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          open && highlighted >= 0 ? `${listId}-option-${highlighted}` : undefined
        }
        aria-label={
          ariaLabel
            ? `${ariaLabel}: ${selected ? selected.label : placeholder}`
            : undefined
        }
        className={`inline-flex items-center justify-between gap-2 rounded-xl border transition-colors focus:outline-none focus:border-brand-600 cursor-pointer ${
          invalid
            ? "border-rose-400 text-rose-700 bg-rose-50/30"
            : "border-neutral-200/90 text-neutral-800 bg-white hover:border-brand-300"
        } ${isMd ? "w-full px-3 py-2 text-sm" : "px-3 py-1.5 text-xs font-medium"}`}
      >
        <span className={`truncate ${selected ? "" : "text-neutral-400 font-normal"}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {selected?.meta && (
            <span className="text-[11px] font-normal text-neutral-400 tabular">
              {selected.meta}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 text-neutral-400 transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          style={{ maxHeight: menuMaxHeight }}
          className={`absolute z-50 ${
            placeAbove ? "bottom-full mb-1.5" : "top-full mt-1.5"
          } overflow-y-auto rounded-xl border border-brand-200/80 bg-[#fffdf8] p-1 shadow-[0_18px_40px_-16px_rgba(11,74,55,0.35)] animate-pop ${
            align === "right" ? "right-0" : "left-0"
          } ${
            isMd
              ? "w-full"
              : "min-w-full w-max max-w-[min(18rem,calc(100vw-2rem))]"
          }`}
        >
          {options.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-neutral-400">
              Tidak ada pilihan
            </p>
          ) : (
            options.map((option, index) => {
              const isSelected = index === selectedIndex;
              const isHighlighted = index === highlighted;
              return (
                <button
                  key={option.value}
                  id={`${listId}-option-${index}`}
                  data-index={index}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  onMouseEnter={() => setHighlighted(index)}
                  onClick={() => choose(index)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    isMd ? "text-sm" : "text-xs"
                  } ${
                    isHighlighted
                      ? "bg-brand-50 text-brand-900"
                      : "text-neutral-700"
                  } ${isSelected ? "font-medium" : ""}`}
                >
                  <span className="truncate">{option.label}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    {option.meta && (
                      <span
                        className={`text-[11px] font-normal tabular ${
                          isSelected
                            ? "text-brand-700/80"
                            : "text-neutral-400"
                        }`}
                      >
                        {option.meta}
                      </span>
                    )}
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 text-brand-700" />
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
