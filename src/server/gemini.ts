export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export interface GeminiConfig {
  apiKey: string;
  model: string;
}

export function getGeminiConfig(): GeminiConfig | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model };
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

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(options.timeoutMs ?? 15000),
    body: JSON.stringify({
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
        responseMimeType: "application/json",
        responseSchema: options.responseSchema,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const jsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!jsonText) {
    throw new Error("Respons Gemini kosong");
  }

  return {
    data: JSON.parse(jsonText) as T,
    model: cfg.model,
  };
}

interface CallGeminiChatOptions {
  systemPrompt: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  temperature?: number;
  timeoutMs?: number;
}

export async function callGeminiChat(
  options: CallGeminiChatOptions
): Promise<{ reply: string; model: string }> {
  const cfg = getGeminiConfig();
  if (!cfg) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cfg.model
  )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

  const contents = options.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(options.timeoutMs ?? 15000),
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: options.systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: options.temperature ?? 0.35,
        maxOutputTokens: 650,
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const payload = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const reply = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!reply) {
    throw new Error("Respons Gemini kosong");
  }

  return { reply, model: cfg.model };
}
