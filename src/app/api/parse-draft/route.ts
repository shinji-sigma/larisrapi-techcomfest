import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AiExtractionResponseSchema,
  buildDraftsFromAiExtraction,
} from "@/domain/ai-draft-builder";
import { parseNaturalLanguageToDrafts } from "@/domain/nl-parser";
import { DailyRecordSchema, ProductSchema, type Product } from "@/domain/types";

const ParseRequestSchema = z.object({
  rawInput: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  products: z.array(ProductSchema),
  existingRecords: z.array(DailyRecordSchema).default([]),
});

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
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
  required: ["items"],
};

async function extractWithGemini(
  rawInput: string,
  products: Product[],
  apiKey: string,
  model: string
) {
  const catalogSummary = products.map((p) => ({
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    unit: p.unit,
  }));

  const systemPrompt = [
    "Anda adalah asisten ekstraksi catatan produksi dan penjualan harian untuk penjual roti/jajanan Indonesia.",
    "Tugas Anda HANYA mengekstrak fakta dari teks pengguna menjadi JSON terstruktur sesuai schema.",
    "ATURAN KETAT:",
    "1. Cocokkan produk ke daftar katalog jika sesuai (toleransi typo ringan). Jika tidak cocok sama sekali, set productId = null dan isi detectedProductName sesuai teks.",
    "2. Konversi satuan percakapan ke jumlah unit integer jika jelas: 1 lusin = 12, setengah lusin = 6, 1 kodi = 20, 1 boks tanpa angka biarkan null.",
    "3. JANGAN mengoreksi angka yang tidak masuk akal (mis. terjual > dibuat); ekstrak persis seperti yang ditulis pengguna agar validator deterministik dapat mendeteksinya.",
    "4. Jika teks menyebut 'sisanya dibuang', set remainderTarget = 'wasted' dan biarkan wastedQty = null agar dihitung deterministik di kode. Hal sama untuk 'sisanya dibagikan' ('shared') atau 'sisanya terjual' ('sold').",
    "5. Jika teks menyebut 'ludes', 'habis semua', atau 'habis sebelum tutup', set soldOutBeforeClose = true (dan soldOutAll = true jika jumlah terjual tidak disebut eksplisit). Konversi jam ke format HH:MM 24 jam (mis. 'jam 2 siang' -> '14:00').",
    "6. Pisahkan menjadi beberapa item jika pengguna menyebut lebih dari satu produk dalam satu paragraf.",
  ].join("\n");

  const userPrompt = `Daftar produk toko:\n${JSON.stringify(catalogSummary)}\n\nTeks catatan pengguna:\n"""\n${rawInput}\n"""`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(9000),
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!jsonText) {
    throw new Error("Respons Gemini kosong");
  }

  const parsedJson = JSON.parse(jsonText);
  const validated = AiExtractionResponseSchema.safeParse(parsedJson);
  if (!validated.success || validated.data.items.length === 0) {
    throw new Error("Struktur JSON Gemini tidak sesuai");
  }

  return validated.data.items;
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
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

    if (apiKey) {
      try {
        const aiItems = await extractWithGemini(
          rawInput,
          products,
          apiKey,
          model
        );
        const drafts = buildDraftsFromAiExtraction(
          aiItems,
          rawInput,
          date,
          products,
          existingRecords
        );
        return NextResponse.json({
          engine: model,
          mode: "ai-hybrid",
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
