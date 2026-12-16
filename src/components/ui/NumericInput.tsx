"use client";

import React, { useState } from "react";
import {
  formatQuantityForInput,
  formatRupiahForInput,
  parseQuantityText,
  parseRupiahText,
} from "@/domain/number-input";

interface NumericInputProps {
  value: number | null;
  /** Dipanggil setiap ketikan: null = kosong, NaN = tidak sah, desimal tetap desimal. */
  onChange: (next: number | null) => void;
  kind?: "quantity" | "rupiah";
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  /** Tampilkan pesan error parse di bawah kolom. */
  showError?: boolean;
  /** Untuk target produksi: desimal dianggap tidak sah. */
  requireInteger?: boolean;
}

/**
 * Kolom angka berbasis teks dengan keyboard angka di HP. Tidak membuang koma
 * seperti <input type="number">, dan membaca titik ribuan Rupiah dengan benar.
 */
export function NumericInput({
  value,
  onChange,
  kind = "quantity",
  ariaLabel,
  placeholder,
  className = "",
  showError = false,
  requireInteger = false,
}: NumericInputProps) {
  const parse = kind === "rupiah" ? parseRupiahText : parseQuantityText;
  const format = kind === "rupiah" ? formatRupiahForInput : formatQuantityForInput;
  const [text, setText] = useState(() => format(value));

  // Sinkronkan bila nilai diubah dari luar (stepper, tombol "Ikuti saran",
  // perbaikan cepat) tanpa menimpa teks yang sedang diketik.
  const parsed = parse(text);
  if (!Object.is(parsed.value, value) && !(value !== null && Number.isNaN(value))) {
    setText(format(value));
  }

  const error =
    parsed.error ??
    (requireInteger &&
    parsed.value !== null &&
    Number.isFinite(parsed.value) &&
    !Number.isInteger(parsed.value)
      ? "Gunakan bilangan bulat."
      : null);
  const invalid = error !== null;

  return (
    <span className="block w-full">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parse(e.target.value).value);
        }}
        className={`${className} ${
          invalid && showError ? "!border-rose-400 !bg-rose-50/40 !text-rose-800" : ""
        }`}
      />
      {showError && error && (
        <span role="alert" className="mt-1 block text-[11px] leading-snug text-rose-700">
          {error}
        </span>
      )}
    </span>
  );
}
