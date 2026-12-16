export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export interface GeminiConfig {
  apiKey: string;
  model: string;
}

export class GeminiHttpError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? `Gemini HTTP ${status}`);
    this.name = "GeminiHttpError";
    this.status = status;
  }
}

export function getGeminiConfig(): GeminiConfig | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model };
}

/** Batas ukuran body JSON default (data toko 90 hari muat jauh di bawah ini). */
export const DEFAULT_MAX_BODY_BYTES = 3 * 1024 * 1024;

export async function parseJsonBody(
  request: Request,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES
): Promise<{ ok: true; data: unknown } | { ok: false; tooLarge?: boolean }> {
  try {
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, tooLarge: true };
    }
    const raw = await request.text();
    if (raw.length > maxBytes) {
      return { ok: false, tooLarge: true };
    }
    const data: unknown = JSON.parse(raw);
    if (data === null || typeof data !== "object") {
      return { ok: false };
    }
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeRetryDelayMs(
  attempt: number,
  status: number,
  retryAfterHeader: string | null,
  remainingMs: number
): number | null {
  // Sisakan minimal 4 detik untuk percobaan berikutnya
  const maxWait = remainingMs - 4000;
  if (maxWait < 300) return null;

  if (status === 429 && retryAfterHeader) {
    const secs = Number(retryAfterHeader);
    if (Number.isFinite(secs) && secs > 0) {
      const requested = Math.round(secs * 1000);
      if (requested <= 5500) {
        return Math.min(requested, maxWait);
      }
      // Jika rate limit meminta jeda sangat lama, tidak perlu memblokir user
      return null;
    }
  }

  const base = attempt === 0 ? 850 : 1900;
  const jitter = Math.round(Math.random() * 350);
  return Math.min(base + jitter, maxWait);
}

async function fetchGeminiWithRetry(
  endpoint: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  maxRetries = 2
): Promise<Response> {
  const deadline = Date.now() + timeoutMs;
  const serialized = JSON.stringify(body);
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 1000) {
      throw lastError instanceof Error
        ? lastError
        : new Error("Batas waktu koneksi Gemini habis");
    }

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(remainingMs),
        body: serialized,
      });

      if (res.ok) {
        return res;
      }

      if (RETRYABLE_STATUSES.has(res.status) && attempt < maxRetries) {
        const delay = computeRetryDelayMs(
          attempt,
          res.status,
          res.headers.get("retry-after"),
          deadline - Date.now()
        );
        if (delay !== null) {
          lastError = new GeminiHttpError(res.status);
          await sleep(delay);
          continue;
        }
      }

      throw new GeminiHttpError(res.status);
    } catch (err) {
      lastError = err;
      if (err instanceof GeminiHttpError) {
        throw err;
      }
      // Jangan retry jika abort timeout total sudah dekat
      const afterMs = deadline - Date.now();
      if (attempt < maxRetries && afterMs > 6000) {
        await sleep(800);
        continue;
      }
      throw err instanceof Error
        ? err
        : new Error("Gagal menghubungi Gemini API");
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gagal menghubungi Gemini API");
}

interface GeminiCandidatePart {
  text?: string;
  thought?: boolean;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: GeminiCandidatePart[] };
  }>;
}

function extractVisibleText(payload: GeminiGenerateResponse): string {
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

interface CallGeminiJsonOptions {
  systemPrompt: string;
  userPrompt: string;
  responseSchema: Record<string, unknown>;
  image?: {
    mimeType: string;
    base64Data: string;
  };
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export async function callGeminiJson<T>(
  options: CallGeminiJsonOptions
): Promise<{ data: T; model: string }> {
  const cfg = getGeminiConfig();
  if (!cfg) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.model
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const userParts: Array<Record<string, unknown>> = [{ text: options.userPrompt }];
  if (options.image) {
    userParts.push({
      inlineData: {
        mimeType: options.image.mimeType,
        data: options.image.base64Data,
      },
    });
  }

  const res = await fetchGeminiWithRetry(
    endpoint,
    {
      systemInstruction: {
        parts: [{ text: options.systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: userParts,
        },
      ],
      generationConfig: {
        temperature: options.temperature ?? 0.2,
        // Cukup longgar agar token reasoning internal + JSON akhir tidak terpotong
        maxOutputTokens: options.maxOutputTokens ?? 4096,
        responseMimeType: "application/json",
        responseSchema: options.responseSchema,
      },
    },
    options.timeoutMs ?? 20000
  );

  const payload = (await res.json()) as GeminiGenerateResponse;
  const finishReason = payload.candidates?.[0]?.finishReason;
  const rawText = extractVisibleText(payload);
  if (!rawText) {
    throw new Error(
      finishReason === "MAX_TOKENS"
        ? "Respons Gemini terpotong (batas token)"
        : "Respons Gemini kosong"
    );
  }

  return {
    data: JSON.parse(stripJsonFence(rawText)) as T,
    model: cfg.model,
  };
}

interface CallGeminiChatOptions {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

function normalizeChatContents(
  messages: Array<{ role: "user" | "assistant"; content: string }>
): Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> {
  // Gemini mewajibkan percakapan dimulai dari 'user' dan bergantian peran
  const cleaned: Array<{ role: "user" | "model"; text: string }> = [];
  for (const m of messages) {
    const text = m.content.trim();
    if (!text) continue;
    const role: "user" | "model" = m.role === "assistant" ? "model" : "user";
    if (cleaned.length === 0 && role !== "user") {
      continue;
    }
    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n${text}`;
    } else {
      cleaned.push({ role, text });
    }
  }
  return cleaned.map((c) => ({ role: c.role, parts: [{ text: c.text }] }));
}

export async function callGeminiChat(
  options: CallGeminiChatOptions
): Promise<{ reply: string; model: string }> {
  const cfg = getGeminiConfig();
  if (!cfg) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }

  const contents = normalizeChatContents(options.messages);
  if (contents.length === 0) {
    throw new Error("Tidak ada pesan pengguna yang valid");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.model
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const res = await fetchGeminiWithRetry(
    endpoint,
    {
      systemInstruction: {
        parts: [{ text: options.systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: options.temperature ?? 0.35,
        // Pada model thinking (Gemini 3.5 Flash Lite), maxOutputTokens mencakup
        // token penalaran internal + jawaban akhir; 3072 mencegah jawaban terpotong.
        maxOutputTokens: options.maxOutputTokens ?? 3072,
      },
    },
    options.timeoutMs ?? 20000
  );

  const payload = (await res.json()) as GeminiGenerateResponse;
  const reply = extractVisibleText(payload);
  if (!reply) {
    throw new Error("Respons Gemini kosong");
  }

  return { reply, model: cfg.model };
}
