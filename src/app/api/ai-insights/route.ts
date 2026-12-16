import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildDeterministicInsightsFallback,
  buildStoreAiContext,
  type AiInsightsPayload,
} from "@/domain/ai-context";
import type { ReportPeriodDays } from "@/domain/financial-report";
import { DailyRecordSchema, ProductSchema } from "@/domain/types";
import {
  callGeminiJson,
  getGeminiConfig,
  parseJsonBody,
} from "@/server/gemini";
import { takeAiQuota } from "@/server/rate-limit";
import { collectKnownAmounts, guardAiText } from "@/domain/ai-answer-guard";

/** Terapkan pengaman angka & istilah ke seluruh teks hasil analisis AI. */
function guardInsights<T extends AiInsightsPayload>(insights: T, known: number[]): T {
  const fix = (text: string) => guardAiText(text, known);
  return {
    ...insights,
    headline: fix(insights.headline),
    summary: fix(insights.summary),
    actions: insights.actions.map((action) => ({
      ...action,
      title: fix(action.title),
      detail: fix(action.detail),
    })),
    whatsappPromo: {
      ...insights.whatsappPromo,
      message: fix(insights.whatsappPromo.message),
    },
  };
}

const InsightsRequestSchema = z.object({
  anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(7),
  products: z.array(ProductSchema).max(200),
  records: z.array(DailyRecordSchema).max(6000),
});

const InsightsResponseSchema = z.object({
  headline: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  actions: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        detail: z.string().trim().min(1),
        category: z.enum(["waste", "stockout", "profit", "promo"]),
      })
    )
    .min(1),
  whatsappPromo: z.object({
    targetProduct: z.string().trim().min(1),
    message: z.string().trim().min(1),
  }),
});

const GEMINI_INSIGHTS_SCHEMA = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    summary: { type: "STRING" },
    actions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          detail: { type: "STRING" },
          category: {
            type: "STRING",
            enum: ["waste", "stockout", "profit", "promo"],
          },
        },
        required: ["title", "detail", "category"],
      },
    },
    whatsappPromo: {
      type: "OBJECT",
      properties: {
        targetProduct: { type: "STRING" },
        message: { type: "STRING" },
      },
      required: ["targetProduct", "message"],
    },
  },
  required: ["headline", "summary", "actions", "whatsappPromo"],
};

export async function POST(request: Request) {
  try {
    const bodyResult = await parseJsonBody(request);
    if (!bodyResult.ok) {
      return NextResponse.json(
        { error: "Format JSON tidak valid" },
        { status: 400 }
      );
    }

    const parsed = InsightsRequestSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Payload tidak valid" },
        { status: 400 }
      );
    }

    const { anchorDate, periodDays, products, records } = parsed.data;
    const context = buildStoreAiContext(
      anchorDate,
      periodDays as ReportPeriodDays,
      products,
      records
    );

    const cfg = getGeminiConfig();
    const quota =
      cfg && context.periodReport.totalProduced > 0 ? takeAiQuota(request) : null;
    if (cfg && quota?.ok) {
      try {
        const systemPrompt = [
          "Anda adalah konsultan bisnis UMKM bakery, jajanan, dan warung harian Indonesia yang praktis, ramah, dan tajam.",
          "Tugas Anda menganalisis data toko yang SUDAH DIHITUNG SECARA DETERMINISTIK oleh sistem dan menyusun rekomendasi bisnis yang langsung bisa dieksekusi besok pagi.",
          "ATURAN KETAT:",
          "1. Gunakan HANYA angka, nama produk, jam habis, dan catatan yang ada di JSON konteks. DILARANG KERAS mengarang angka baru atau mengubah rekomendasi jumlah produksi (recommendedTomorrow). Untuk persentase, baca field *Pct (mis. sellThroughPct, wasteRatePct) yang sudah berbentuk persen — jangan dikali atau dibagi 100 lagi.",
          "2. Jika suatu produk memiliki HPP kosong atau estimasi laba/biaya terbuang/biaya dibagikan kosong, DILARANG mengarang nominal laba/rugi (jangan menyamakan omzet dengan laba!); sebutkan secara jujur bahwa HPP perlu dilengkapi dan ikuti accountingNote jika total laba/biaya terbuang/biaya dibagikan belum mencakup semua produk.",
          "2b. CAKUPAN ANGKA (baca scopeNote): angka utama di summary WAJIB memakai periodReport (akumulasi periode) dan sebutkan periodenya, mis. 'dalam 7 hari terakhir'. Angka todaySummary hanya boleh dikutip bila jelas ditulis 'hari ini'. Jangan mencampur keduanya.",
          "3. Tulis headline (maks. 16 kata), summary (2 kalimat padat), dan tepat 3 actions yang BERBEDA & tidak saling mengulang (mis. 1 aksi tekan limbah/promo sore, 1 aksi tambah batch/kloter produk yang habis awal, 1 aksi lengkapi HPP atau bundling/optimasi profit).",
          "4. Buat 1 whatsappPromo yang hangat, natural khas penjual jajanan Indonesia (siap copy-paste ke Status WA / Grup WA pelanggan). PRIORITASKAN mempromosikan produk dengan limbah terbesar (highestWaste) bila rasio terbuangnya tinggi — boleh dipasangkan sebagai paket hemat bersama produk terlaris — agar tidak mempromosikan produk yang sudah selalu habis duluan. Tanpa placeholder kaku seperti [NAMA TOKO] atau [ALAMAT].",
          "FORMAT & ISTILAH: Tulis uang dengan format Indonesia 'Rp1.479.000' (titik pemisah ribuan, tanpa kata 'rupiah'), persen dengan koma desimal ('86,7%'). Jangan pernah menyebut 'laba bersih' karena biaya operasional belum dikurangi — gunakan 'laba kotor' (estimatedGrossProfit) atau 'laba setelah limbah & bonus' (estimatedProfitAfterLoss). Biaya terbuang (estimatedWasteCost) dan biaya dibagikan/bonus (estimatedSharedCost) adalah dua angka terpisah; jangan menjumlahkannya dua kali ke laba setelah limbah karena estimatedLossCost sudah mencakup keduanya.",
          "5. Gunakan Bahasa Indonesia alami, teks polos tanpa tanda bintang Markdown (**), dan JANGAN menyebut nama field teknis JSON seperti 'costPerUnit', 'null', 'recommendedTomorrow', atau 'soldOutDays'.",
        ].join("\n");

        const userPrompt = `Konteks data toko (deterministik):\n${JSON.stringify(context)}`;

        const { data: rawAi, model } = await callGeminiJson<AiInsightsPayload>({
          systemPrompt,
          userPrompt,
          responseSchema: GEMINI_INSIGHTS_SCHEMA,
          temperature: 0.35,
          timeoutMs: 24000,
        });

        const validated = InsightsResponseSchema.safeParse(rawAi);
        if (!validated.success) {
          throw new Error("Format output AI insights tidak sesuai");
        }

        return NextResponse.json({
          engine: model,
          mode: "ai-gemini",
          fallbackReason: null,
          insights: guardInsights(
            {
              ...validated.data,
              actions: validated.data.actions.slice(0, 3),
            },
            collectKnownAmounts(context)
          ),
        });
      } catch (err) {
        return NextResponse.json({
          engine: "deterministic-advisor",
          mode: "deterministic-fallback",
          fallbackReason:
            err instanceof Error ? err.message : "Gagal menghubungi Gemini",
          insights: buildDeterministicInsightsFallback(context),
        });
      }
    }

    return NextResponse.json({
      engine: "deterministic-advisor",
      mode: "deterministic-fallback",
      fallbackReason:
        context.periodReport.totalProduced === 0
          ? "Belum ada data produksi pada periode ini"
          : quota && !quota.ok
            ? quota.reason
            : "GEMINI_API_KEY belum dikonfigurasi",
      insights: buildDeterministicInsightsFallback(context),
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal membuat analisis AI" },
      { status: 500 }
    );
  }
}
