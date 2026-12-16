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

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    aiSummary: {
      type: "STRING",
      description:
        "WAJIB 1 kalimat penjelasan jujur dalam Bahasa Indonesia tentang hasil ekstraksi: sebutkan apa yang berhasil diekstrak/dikonversi, ATAU jelaskan secara ramah jika bingung (mis. angka belum jelas, barang tidak ada di katalog, atau memakai acuan produksi default untuk 'semua terjual habis').",
    },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          productId: { type: "STRING", nullable: true },
          detectedProductName: { type: "STRING" },
          applyToAllActive: { type: "BOOLEAN" },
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
          "applyToAllActive",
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

function buildLocalFallbackSummary(
  drafts: ReturnType<typeof parseNaturalLanguageToDrafts>
): string {
  if (drafts.length === 0) {
    return "Kalimat belum dapat diekstrak menjadi catatan produk — coba sebutkan nama barang dan jumlahnya.";
  }
  const missingProd = drafts.filter((d) => !d.matchedProductId);
  if (missingProd.length > 0) {
    const names = missingProd
      .map((d) => d.detectedProductName || "produk tidak dikenal")
      .join(", ");
    return `Sebagian barang (${names}) belum ditemukan di katalog produk Anda — pilih produk yang sesuai atau buat cepat langsung di draft.`;
  }
  const missingNums = drafts.filter(
    (d) => d.producedQty === null || d.soldQty === null
  );
  if (missingNums.length > 0) {
    return "Sebagian angka dibuat/terjual belum terdeteksi dari kalimat — silakan lengkapi angkanya di kartu draft.";
  }
  return `Berhasil mengekstrak ${drafts.length} baris catatan ke draft untuk diperiksa sebelum disimpan.`;
}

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
          defaultBatchQty: p.defaultBatchQty,
          isActive: p.isActive,
        }));

        const systemPrompt = [
          "Anda adalah asisten ekstraksi cerdas untuk penjual roti, jajanan, dan warung harian UMKM di Indonesia.",
          "Ubah catatan bebas/cerita ala chat WhatsApp atau dikte suara menjadi JSON terstruktur sesuai schema.",
          "ATURAN KETAT:",
          "1. Jika pengguna berkata secara umum seperti 'semua terjual habis', 'semua barang ludes', atau 'hari ini habis semua' TANPA menyebut nama produk spesifik: buat 1 item dengan applyToAllActive = true, soldOutAll = true, soldOutBeforeClose = true, producedQty = null, soldQty = null, dan jelaskan di aiSummary bahwa semua produk aktif diisi terjual habis memakai acuan produksi masing-masing (dan pengguna bisa menyesuaikan jika jumlah dibuat berbeda).",
          "2. Cocokkan produk ke daftar katalog dengan toleransi typo/singkatan ('dnat' -> Donat Gula, 'risolles' -> Risoles Mayo). Jika produk TIDAK ada di katalog, set productId = null, applyToAllActive = false, isi detectedProductName sesuai teks, dan jelaskan secara ramah di aiSummary bahwa barang tersebut belum terdaftar di katalog.",
          "3. Konversi satuan percakapan & penjumlahan batch produksi jika eksplisit: 1 lusin = 12, setengah lusin = 6, 1 kodi = 20, '2 loyang isi 12' = 24, 'pagi bikin 25 siang goreng lagi 15' = 40.",
          "4. JANGAN membetulkan angka yang salah secara neraca (mis. dibuat 20 tapi terjual 25); ekstrak persis angka yang disebut agar validator deterministik kami yang menangkap error-nya, lalu sebutkan ketidaksesuaian tersebut di aiSummary.",
          "5. Jika teks menyebut 'sisanya dibuang/rusak/basi', set remainderTarget = 'wasted' dan wastedQty = null agar dihitung deterministik di kode. Hal sama untuk 'sisanya dibagikan' ('shared') atau 'sisanya terjual' ('sold').",
          "6. Jika 1 produk disebut 'terjual habis' / 'ludes' / 'habis semua', set soldOutAll = true dan soldOutBeforeClose = true. Konversi jam ke format HH:MM 24 jam ('jam 2 siang' -> '14:00').",
          "7. Jika kalimat pengguna terlalu samar / tidak menyebut barang maupun angka yang jelas (mis. 'hari ini ramai banget'), kembalikan items: [] dan WAJIB tulis aiSummary 1 kalimat yang sopan menjelaskan kenapa Anda bingung dan contoh apa yang perlu dilengkapi.",
          "8. WAJIB selalu mengisi aiSummary (tepat 1 kalimat Bahasa Indonesia yang jelas, informatif, dan jujur).",
        ].join("\n");

        const userPrompt = `Daftar produk toko:\n${JSON.stringify(catalogSummary)}\n\nTeks catatan pengguna:\n"""\n${rawInput}\n"""`;

        const { data: rawAi, model } = await callGeminiJson<unknown>({
          systemPrompt,
          userPrompt,
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          temperature: 0,
          timeoutMs: 12000,
        });

        const validated = AiExtractionResponseSchema.safeParse(rawAi);
        if (!validated.success) {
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
          aiSummary:
            validated.data.aiSummary?.trim() ||
            buildLocalFallbackSummary(drafts),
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
          aiSummary: buildLocalFallbackSummary(drafts),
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
      aiSummary: buildLocalFallbackSummary(drafts),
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
