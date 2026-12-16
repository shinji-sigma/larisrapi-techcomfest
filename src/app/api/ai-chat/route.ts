import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildDeterministicInsightsFallback,
  buildStoreAiContext,
} from "@/domain/ai-context";
import { formatPercent, formatRupiah } from "@/domain/formatting";
import { DailyRecordSchema, ProductSchema } from "@/domain/types";
import { callGeminiChat, getGeminiConfig } from "@/server/gemini";

const ChatRequestSchema = z.object({
  anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  products: z.array(ProductSchema),
  records: z.array(DailyRecordSchema),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(1500),
      })
    )
    .min(1)
    .max(12),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ChatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Payload chat tidak valid" },
        { status: 400 }
      );
    }

    const { anchorDate, products, records, messages } = parsed.data;
    const context = buildStoreAiContext(anchorDate, 7, products, records);

    const cfg = getGeminiConfig();
    if (cfg) {
      try {
        const systemPrompt = [
          "Anda adalah LarisRapi AI — asisten operasional & konsultan UMKM roti/jajanan harian Indonesia.",
          "Anda berbicara langsung dengan pemilik toko secara hangat, jelas, praktis, dan ringkas.",
          "ATURAN KETAT:",
          "1. Selalu rujuk HANYA angka aktual yang ada pada DATA TOKO di bawah (hasil perhitungan deterministik sistem). DILARANG mengarang angka omzet, laba, atau stok di luar data.",
          "2. Jika data toko masih kosong (activeProductCount = 0 atau recordedDays = 0), arahkan pemilik dengan ramah untuk menambahkan produk pertama atau menekan tombol 'Muat Simulasi 7 Hari' untuk mencoba.",
          "3. Jika pengguna bertanya soal alokasi modal, hitung secara hati-hati menggunakan costPerUnit produk yang tersedia dan sebutkan dengan jelas jika ada produk yang belum memiliki HPP.",
          "4. Jawab singkat dan mudah dibaca di HP (maksimal 120–160 kata, gunakan poin singkat bila perlu, tanpa markdown tabel rumit).",
          "",
          `DATA TOKO AKTUAL (${anchorDate}, jendela 7 hari terakhir):`,
          JSON.stringify(context),
        ].join("\n");

        const { reply, model } = await callGeminiChat({
          systemPrompt,
          messages,
          temperature: 0.35,
          timeoutMs: 15000,
        });

        return NextResponse.json({
          engine: model,
          mode: "ai-gemini",
          reply,
        });
      } catch {
        // Lanjut ke fallback deterministik
      }
    }

    // Fallback deterministik lokal bila offline / API key belum diatur
    if (context.activeProductCount === 0 || context.periodReport.totalProduced === 0) {
      return NextResponse.json({
        engine: "deterministic-fallback",
        mode: "local-fallback",
        reply:
          "Data toko Anda masih kosong. Tambahkan produk pertama di menu Produk atau klik tombol 'Muat Demo' di kanan atas agar saya bisa membantu menganalisis omzet, limbah, dan target produksi besok.",
      });
    }

    const fb = buildDeterministicInsightsFallback(context);
    const pr = context.periodReport;
    const reply = [
      fb.headline,
      `• Terjual 7 hari: ${pr.totalSold}/${pr.totalProduced} unit (${formatPercent(pr.sellThroughRate)})${
        pr.estimatedRevenue !== null
          ? `, est. omzet ${formatRupiah(pr.estimatedRevenue)}`
          : ""
      }.`,
      pr.highestWaste
        ? `• Limbah terbesar: ${pr.highestWaste.name} (${pr.highestWaste.wastedQty} unit${
            pr.highestWaste.wasteCost !== null
              ? `, ${formatRupiah(pr.highestWaste.wasteCost)}`
              : ""
          }).`
        : "• Tidak ada produk terbuang dalam 7 hari terakhir.",
      fb.actions[0] ? `• Saran utama: ${fb.actions[0].detail}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return NextResponse.json({
      engine: "deterministic-fallback",
      mode: "local-fallback",
      reply,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses pertanyaan AI" },
      { status: 500 }
    );
  }
}
