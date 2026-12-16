import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AiExtractionResponseSchema,
  buildDraftsFromAiExtraction,
} from "@/domain/ai-draft-builder";
import { parseNaturalLanguageToDrafts } from "@/domain/nl-parser";
import { DailyRecordSchema, ProductSchema } from "@/domain/types";
import { callGeminiJson, getGeminiConfig } from "@/server/gemini";

const ParseRequestSchema = z.object({
  rawInput: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  products: z.array(ProductSchema),
  existingRecords: z.array(DailyRecordSchema).default([]),
});

const ExtendedAiExtractionSchema = AiExtractionResponseSchema.extend({
  aiSummary: z.string().optional().default(""),
});

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    aiSummary: {
      type: "STRING",
      description:
        "Ringkasan 1 kalimat singkat dalam Bahasa Indonesia mengenai hasil ekstraksi (termasuk konversi satuan seperti lusin/loyang atau penjumlahan batch jika ada).",
    },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          productId: { type: "STRING", nullable: true },
          detectedProductName: { type: "STRING" },
          producedQty: { type: "INTEGER", nullable: true },
          soldQty: { type: "INTEGER", nullable: true },
          sharedQty: { type: "INTEGER", nullable: true },
          wastedQty: { type: "INTEGER", nullable: true },
          remainderTarget: {
            type: "STRING",
            enum: ["wasted", "shared", "sold", "none"],
          },
          soldOutAll: { type: "BOOLEAN" },
          soldOutBeforeClose: { type: "BOOLEAN" },
          soldOutTime: { type: "STRING", nullable: true },
          notes: { type: "STRING", nullable: true },
          rawSegment: { type: "STRING" },
        },
        required: [
          "detectedProductName",
          "remainderTarget",
          "soldOutAll",
          "soldOutBeforeClose",
          "rawSegment",
        ],
      },
    },
  },
  required: ["aiSummary", "items"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ParseRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Payload tidak valid", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { rawInput, date, products, existingRecords } = parsed.data;
    const cfg = getGeminiConfig();

    if (cfg) {
      try {
        const catalogSummary = products.map((p) => ({
          id: p.id,
          name: p.name,
          aliases: p.aliases,
          unit: p.unit,
        }));

        const systemPrompt = [
          "Anda adalah asisten ekstraksi cerdas untuk penjual roti dan jajanan harian UMKM di Indonesia.",
          "Ubah catatan bebas/cerita ala chat WhatsApp atau dikte suara menjadi JSON terstruktur sesuai schema.",
          "ATURAN KETAT:",
          "1. Cocokkan produk ke daftar katalog dengan toleransi typo/singkatan ('dnat' -> Donat Gula, 'risolles' -> Risoles Mayo, 'roti coklat' -> Roti Cokelat). Jika produk benar-benar baru dan tidak ada di katalog, set productId = null dan isi detectedProductName sesuai teks.",
          "2. Konversi satuan percakapan & penjumlahan batch produksi jika eksplisit:",
          "   - 1 lusin = 12, setengah lusin = 6, 1 kodi = 20, '2 loyang isi 12' = 24, '3 boks isi 10' = 30.",
          "   - Jika pengguna menyebut dua batch produksi untuk produk yang sama ('pagi bikin 25, siang goreng lagi 15'), jumlahkan producedQty = 40 dan jelaskan singkat di aiSummary.",
          "3. JANGAN pernah membetulkan angka yang salah secara neraca (mis. dibuat 20 tapi terjual 25); ekstrak persis angka yang disebut agar validator deterministik kami yang menangkap error-nya.",
          "4. Jika teks menyebut 'sisanya dibuang/rusak/keras/basi', set remainderTarget = 'wasted' dan biarkan wastedQty = null agar dihitung deterministik di kode. Hal sama untuk 'sisanya dibagikan/kasih tetangga' ('shared') atau 'sisanya terjual' ('sold').",
          "5. Jika teks menyebut 'ludes', 'habis semua', atau 'habis sebelum tutup', set soldOutBeforeClose = true (dan soldOutAll = true jika jumlah terjual tidak disebut angka). Konversi jam ke format HH:MM 24 jam ('jam 2 siang' -> '14:00', 'setengah 3 sore' -> '14:30').",
          "6. Tangkap konteks operasional penting (cuaca, hujan, pesanan arisan, jam ramai, kualitas barang) ke kolom notes secara ringkas.",
          "7. Tulis aiSummary maksimal 1 kalimat padat menjelaskan hal penting yang berhasil diekstrak.",
        ].join("\n");

        const userPrompt = `Daftar produk toko:\n${JSON.stringify(catalogSummary)}\n\nTeks catatan pengguna:\n"""\n${rawInput}\n"""`;

        const { data: rawAi, model } = await callGeminiJson<unknown>({
          systemPrompt,
          userPrompt,
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          temperature: 0,
          timeoutMs: 11000,
        });

        const validated = ExtendedAiExtractionSchema.safeParse(rawAi);
        if (!validated.success || validated.data.items.length === 0) {
          throw new Error("Struktur JSON Gemini tidak sesuai");
        }

        const drafts = buildDraftsFromAiExtraction(
          validated.data.items,
          rawInput,
          date,
          products,
          existingRecords
        );

        return NextResponse.json({
          engine: model,
          mode: "ai-hybrid",
          aiSummary: validated.data.aiSummary || null,
          fallbackReason: null,
          drafts,
        });
      } catch (err) {
        const drafts = parseNaturalLanguageToDrafts(
          rawInput,
          date,
          products,
          existingRecords
        );
        return NextResponse.json({
          engine: "deterministic-local-parser",
          mode: "local-fallback",
          aiSummary: null,
          fallbackReason:
            err instanceof Error ? err.message : "Gagal menghubungi Gemini API",
          drafts,
        });
      }
    }

    const drafts = parseNaturalLanguageToDrafts(
      rawInput,
      date,
      products,
      existingRecords
    );

    return NextResponse.json({
      engine: "deterministic-local-parser",
      mode: "local-only",
      aiSummary: null,
      fallbackReason: null,
      drafts,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses input teks" },
      { status: 500 }
    );
  }
}
