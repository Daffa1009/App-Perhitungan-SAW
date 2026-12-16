import { NextResponse } from "next/server";
import {
  buildInsightPrompt,
  cleanApiKey,
  normalizeInsightSummary,
  parseInsight,
  type InsightContent,
} from "@/lib/insight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash", "gemini-flash-latest"];
const GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-20b"];
const TIMEOUT_MS = 45_000;

const SYSTEM_PROMPT =
  "Anda adalah analis Sistem Pendukung Keputusan yang membantu pengguna memahami hasil metode SAW. " +
  "Jawab selalu dalam bahasa Indonesia dan hanya dengan JSON valid sesuai permintaan.";

/** Model yang terakhir berhasil diingat selama proses server hidup; bukan database. */
let cachedGeminiModel = "";
let cachedGroqModel = "";

type Provider = "Gemini" | "Groq";

interface Failure {
  provider: Provider;
  model: string;
  status?: number;
  message: string;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function responseError(response: Response): Promise<string> {
  const raw = await response.text().catch(() => "");
  if (!raw) return response.statusText || `HTTP ${response.status}`;
  try {
    const data = JSON.parse(raw) as { error?: { message?: unknown } | string; message?: unknown };
    const message =
      typeof data.error === "string"
        ? data.error
        : typeof data.error?.message === "string"
          ? data.error.message
          : typeof data.message === "string"
            ? data.message
            : "";
    if (message.trim()) return message.slice(0, 600);
  } catch {
    // Bukan JSON; pakai teks mentah.
  }
  return raw.slice(0, 600);
}

async function callGemini(key: string, model: string, prompt: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 2048,
          responseMimeType: "application/json",
        },
      }),
      signal,
    },
  );
  if (!response.ok) throw new HttpError(response.status, await responseError(response));
  const data = (await response.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: unknown }[] } }[];
    promptFeedback?: { blockReason?: unknown };
  } | null;
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((part) => (typeof part?.text === "string" ? part.text : "")).join("")
    : "";
  if (!text.trim()) {
    const reason = typeof data?.promptFeedback?.blockReason === "string" ? data.promptFeedback.blockReason : "";
    throw new HttpError(502, reason ? `Respons kosong atau diblokir (${reason}).` : "Respons Gemini kosong.");
  }
  return text;
}

async function callGroq(key: string, model: string, prompt: string, signal: AbortSignal): Promise<string> {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      max_tokens: 2048,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: prompt },
      ],
    }),
    signal,
  });
  if (!response.ok) throw new HttpError(response.status, await responseError(response));
  const data = (await response.json().catch(() => null)) as {
    choices?: { message?: { content?: unknown } }[];
  } | null;
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new HttpError(502, "Respons Groq kosong.");
  return text;
}

async function tryProvider(
  provider: Provider,
  key: string,
  models: string[],
  cached: string,
  prompt: string,
  signal: AbortSignal,
  failures: Failure[],
): Promise<{ text: string; model: string } | null> {
  const ordered = [...new Set([cached, ...models].filter((model) => Boolean(model)))];
  for (const model of ordered) {
    if (signal.aborted) return null;
    try {
      const text =
        provider === "Gemini"
          ? await callGemini(key, model, prompt, signal)
          : await callGroq(key, model, prompt, signal);
      return { text, model };
    } catch (error) {
      const status = error instanceof HttpError ? error.status : undefined;
      failures.push({
        provider,
        model,
        status,
        message: error instanceof Error ? error.message : "Permintaan gagal.",
      });
      // Kunci tidak valid atau akses ditolak: model lain tidak akan menolong.
      if (status === 401 || status === 403 || signal.aborted) return null;
    }
  }
  return null;
}

function failureDetail(failures: Failure[]): string {
  if (failures.length === 0) return "Tidak ada percobaan yang berhasil dijalankan.";
  return failures
    .map(
      (failure) =>
        `${failure.provider} · ${failure.model}${failure.status ? ` · HTTP ${failure.status}` : ""}: ${failure.message}`,
    )
    .join("\n");
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  }

  const summary = normalizeInsightSummary(
    typeof body === "object" && body !== null && "summary" in body
      ? (body as { summary: unknown }).summary
      : null,
  );
  if (!summary) {
    return NextResponse.json(
      { error: "Ringkasan hasil SAW tidak valid. Hitung ulang SAW lalu coba lagi." },
      { status: 400 },
    );
  }

  const geminiKey = cleanApiKey(process.env.GEMINI_API_KEY);
  const groqKey = cleanApiKey(process.env.GROQ_API_KEY);
  if (!geminiKey && !groqKey) {
    return NextResponse.json(
      {
        error: "Kunci AI belum diatur.",
        detail:
          "Isi GEMINI_API_KEY dan/atau GROQ_API_KEY di .env.local untuk pengembangan lokal, atau di Environment Variables Vercel. Setelah itu restart server.",
      },
      { status: 503 },
    );
  }

  const prompt = buildInsightPrompt(summary);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const failures: Failure[] = [];
  let insight: InsightContent | null = null;
  let provider: Provider | null = null;
  let model = "";

  if (geminiKey && !signal.aborted) {
    const attempt = await tryProvider(
      "Gemini",
      geminiKey,
      GEMINI_MODELS,
      cachedGeminiModel,
      prompt,
      signal,
      failures,
    );
    if (attempt) {
      try {
        insight = parseInsight(attempt.text);
        provider = "Gemini";
        model = attempt.model;
        cachedGeminiModel = attempt.model;
      } catch (error) {
        cachedGeminiModel = "";
        failures.push({
          provider: "Gemini",
          model: attempt.model,
          message: `Format respons tidak dikenali: ${error instanceof Error ? error.message : "tidak diketahui"}. Cuplikan: ${attempt.text.slice(0, 300)}`,
        });
      }
    } else {
      cachedGeminiModel = "";
    }
  }

  if (!insight && groqKey && !signal.aborted) {
    const attempt = await tryProvider(
      "Groq",
      groqKey,
      GROQ_MODELS,
      cachedGroqModel,
      prompt,
      signal,
      failures,
    );
    if (attempt) {
      try {
        insight = parseInsight(attempt.text);
        provider = "Groq";
        model = attempt.model;
        cachedGroqModel = attempt.model;
      } catch (error) {
        cachedGroqModel = "";
        failures.push({
          provider: "Groq",
          model: attempt.model,
          message: `Format respons tidak dikenali: ${error instanceof Error ? error.message : "tidak diketahui"}. Cuplikan: ${attempt.text.slice(0, 300)}`,
        });
      }
    } else {
      cachedGroqModel = "";
    }
  }

  if (!insight || !provider) {
    return NextResponse.json(
      {
        error: "Insight AI gagal dibuat. Periksa kunci API dan koneksi, lalu coba lagi.",
        detail: failureDetail(failures),
      },
      { status: 502 },
    );
  }

  return NextResponse.json(
    { insight, provider, model },
    { headers: { "cache-control": "no-store" } },
  );
}
