import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AiProductCandidateSchema,
  normalizeProductDrafts,
  parseSimpleProductsFallback,
} from "@/domain/product-import";
import { ProductSchema } from "@/domain/types";
import { callGeminiJson, getGeminiConfig } from "@/server/gemini";

const AiProductsRequestSchema = z.object({
  mode: z.enum(["text", "table", "image"]),
  text: z.string().max(40000).optional(),
  fileName: z.string().max(200).optional(),
  imageMimeType: z
    .enum(["image/jpeg", "image/png", "image/webp"])
    .optional(),
  imageBase64: z.string().max(8_000_000).optional(),
  existingProducts: z.array(ProductSchema).default([]),
});

const AiProductsResponseSchema = z.object({
  aiSummary: z.string().default(""),
  products: z.array(AiProductCandidateSchema),
});

const GEMINI_PRODUCTS_SCHEMA = {
  type: "OBJECT",
  properties: {
    aiSummary: {
      type: "STRING",
      description:
        "1 kalimat singkat Bahasa Indonesia menjelaskan produk apa yang berhasil dibuat/dibaca beserta alias parsernya, atau alasan jika foto/file kurang jelas.",
    },
    products: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          aliases: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          unit: { type: "STRING" },
          costPerUnit: { type: "INTEGER", nullable: true },
          sellingPrice: { type: "INTEGER", nullable: true },
          defaultBatchQty: { type: "INTEGER" },
        },
        required: ["name", "aliases", "unit", "defaultBatchQty"],
      },
    },
  },
  required: ["aiSummary", "products"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = AiProductsRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Input tidak valid atau ukuran file terlalu besar." },
        { status: 400 }
      );
    }

    const {
      mode,
      text,
      fileName,
      imageMimeType,
      imageBase64,
      existingProducts,
    } = parsed.data;

    if ((mode === "text" || mode === "table") && !text?.trim()) {
      return NextResponse.json(
        { error: "Teks atau isi tabel tidak boleh kosong." },
        { status: 400 }
      );
    }

    if (mode === "image" && (!imageBase64 || !imageMimeType)) {
      return NextResponse.json(
        { error: "Foto produk/daftar harga wajib diunggah." },
        { status: 400 }
      );
    }

    const cfg = getGeminiConfig();

    if (cfg) {
      try {
        const systemPrompt = [
          "Anda adalah asisten katalog UMKM Indonesia untuk aplikasi LarisRapi.",
          "Tugas Anda adalah membuat entri master produk siap pakai (lengkap dengan alias kata kunci untuk parser bahasa sehari-hari!) dari 1 kata singkat, daftar teks, isi tabel CSV/Excel, atau foto menu/daftar harga/produk.",
          "ATURAN KETAT:",
          "1. Rapikan nama produk agar enak dibaca (contoh: 'baygon' -> 'Baygon', 'donat gula' -> 'Donat Gula', 'risol mayo' -> 'Risoles Mayo').",
          "2. WAJIB buatkan 3-5 aliases huruf kecil yang realistis dipakai orang Indonesia saat mengetik cepat / dikte suara (contoh 'Baygon' -> ['baygon', 'obat nyamuk', 'baygon semprot', 'semprot nyamuk']; 'Risoles Mayo' -> ['risoles mayo', 'risoles', 'risol', 'risol mayo']).",
          "3. Tentukan unit satuan yang paling wajar ('pcs', 'kaleng', 'botol', 'bungkus', 'kotak', 'loyang', dll.).",
          "4. Tentukan defaultBatchQty (acuan stok/produksi harian wajar, mis. 20-40 untuk jajanan, 10-20 untuk barang kemasan/botol/kaleng), atau pakai kolom stok/acuan dari file jika ada.",
          "5. Untuk costPerUnit (HPP/modal) dan sellingPrice (harga jual): isi HANYA jika disebut eksplisit di teks/tabel/foto (konversi '5rb' -> 5000, '12.5k' -> 12500). JIKA TIDAK DISEBUT, WAJIB SET null — DILARANG mengarang harga/HPP.",
          "6. Tulis aiSummary tepat 1 kalimat singkat menjelaskan hasil ekstraksi (atau jika foto buram/tidak ada produk terbaca, jelaskan alasannya).",
        ].join("\n");

        const userPrompt =
          mode === "image"
            ? "Baca seluruh produk, satuan, dan harga (jika tertera) dari foto ini, lalu buatkan daftar master produk beserta alias parsernya."
            : mode === "table"
              ? `Berikut isi file tabel (${fileName ?? "spreadsheet"}) untuk dipetakan menjadi daftar master produk beserta alias parsernya:\n\n${text}`
              : `Buatkan data master produk beserta alias parser bahasa sehari-hari dari input pengguna berikut:\n"""\n${text}\n"""`;

        const { data: rawAi, model } = await callGeminiJson<unknown>({
          systemPrompt,
          userPrompt,
          responseSchema: GEMINI_PRODUCTS_SCHEMA,
          image:
            mode === "image" && imageBase64 && imageMimeType
              ? { mimeType: imageMimeType, base64Data: imageBase64 }
              : undefined,
          temperature: 0.2,
          timeoutMs: 18000,
        });

        const validated = AiProductsResponseSchema.safeParse(rawAi);
        if (!validated.success) {
          throw new Error("Format respons produk AI tidak sesuai");
        }

        const drafts = normalizeProductDrafts(
          validated.data.products,
          existingProducts
        );

        return NextResponse.json({
          engine: model,
          mode: "ai-gemini",
          aiSummary:
            validated.data.aiSummary ||
            (drafts.length > 0
              ? `Berhasil menyiapkan ${drafts.length} produk beserta alias parser.`
              : "Tidak ada produk yang terdeteksi dari masukan tersebut."),
          drafts,
        });
      } catch (err) {
        if (mode === "image") {
          return NextResponse.json(
            {
              error:
                err instanceof Error
                  ? `Gagal membaca foto dengan AI (${err.message}). Coba foto yang lebih jelas atau gunakan input teks/CSV.`
                  : "Gagal membaca foto dengan AI.",
            },
            { status: 502 }
          );
        }
      }
    }

    if (mode === "image") {
      return NextResponse.json(
        {
          error:
            "Fitur baca foto membutuhkan GEMINI_API_KEY aktif di server.",
        },
        { status: 503 }
      );
    }

    const drafts = parseSimpleProductsFallback(text ?? "", existingProducts);
    return NextResponse.json({
      engine: "deterministic-fallback",
      mode: "local-fallback",
      aiSummary:
        drafts.length > 0
          ? `Disiapkan ${drafts.length} produk secara lokal (lengkapi alias atau HPP bila perlu).`
          : "Tidak ada produk yang terbaca dari masukan tersebut.",
      drafts,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses pembuatan produk otomatis." },
      { status: 500 }
    );
  }
}
