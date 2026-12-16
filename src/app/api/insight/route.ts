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

// Urutan Gemini: model utama lalu fallback. Jangan kirim thinkingConfig agar model terbaru tidak menolak.
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"];
const GROQ_PRIMARY_MODEL = "llama-3.3-70b-versatile";
const GROQ_CHAT_FALLBACKS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "qwen/qwen3-32b",
];
const NON_CHAT_GROQ_MODEL = /(whisper|tts|guard|embed|moderation|rerank|speech|transcrib|translat)/i;
const TIMEOUT_MS = 45_000;

const SYSTEM_PROMPT =
  "Anda adalah analis Sistem Pendukung Keputusan yang membantu pengguna memahami hasil metode SAW. " +
  "Jawab selalu dalam bahasa Indonesia dan hanya dengan JSON valid sesuai permintaan.";

type Provider = "Gemini" | "Groq";

interface ModelRoute {
  provider: Provider;
  model: string;
}

interface AttemptResult {
  text: string;
  model: string;
}

interface Failure {
  provider: Provider;
  model: string;
  status?: number;
  message: string;
}

/** Rute (provider + model) terakhir yang berhasil; disimpan di memori proses, bukan database. */
let cachedRoute: ModelRoute | null = null;

/** Model yang sudah terbukti tidak tersedia/tidak didukung agar tidak dicoba ulang. */
const unavailableModels: Record<Provider, Set<string>> = {
  Gemini: new Set<string>(),
  Groq: new Set<string>(),
};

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

function redactSecrets(value: string, secrets: string[]): string {
  let text = value;
  for (const secret of secrets) {
    if (secret.length >= 4) text = text.split(secret).join("[REDACTED]");
  }
  return text
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{6,}/gi, "$1 [REDACTED]")
    .replace(/\b(x-goog-api-key\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTED]");
}

function logFailure(provider: Provider, model: string, status: number | undefined, message: string): void {
  console.error(`[insight] ${provider} · ${model} gagal${status ? ` (HTTP ${status})` : ""}: ${message}`);
}

function isModelUnavailable(status: number | undefined, message: string): boolean {
  if (status === 404) return true;
  if (status === 400 || status === 422) {
    return /not found|not supported|does not exist|unknown model|invalid model|not available|decommission/i.test(
      message,
    );
  }
  return /model[^.]*(not found|not supported|not available|does not exist|decommission)/i.test(message);
}

function isGroqChatModel(id: string): boolean {
  return !NON_CHAT_GROQ_MODEL.test(id);
}

function buildGroqChatCandidates(
  activeModels: string[],
  attempted: Set<string>,
  unavailable: Set<string>,
): string[] {
  const active = [...new Set(activeModels)].filter(
    (id) => isGroqChatModel(id) && !attempted.has(id) && !unavailable.has(id),
  );
  const activeSet = new Set(active);
  const preferred = GROQ_CHAT_FALLBACKS.filter((id) => activeSet.has(id));
  const rest = active.filter((id) => !GROQ_CHAT_FALLBACKS.includes(id)).sort();
  return [...preferred, ...rest];
}

function availableModels(provider: Provider, candidates: string[], attempted: Set<string>): string[] {
  const unavailable = unavailableModels[provider];
  return [...new Set(candidates)].filter(
    (model) => Boolean(model) && !attempted.has(model) && !unavailable.has(model),
  );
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

async function fetchGroqModels(key: string, signal: AbortSignal): Promise<string[]> {
  const response = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { authorization: `Bearer ${key}` },
    signal,
  });
  if (!response.ok) throw new HttpError(response.status, await responseError(response));
  const data = (await response.json().catch(() => null)) as { data?: unknown } | null;
  const entries = Array.isArray(data?.data) ? data.data : [];
  const ids: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, active } = entry as { id?: unknown; active?: unknown };
    if (typeof id === "string" && active !== false) ids.push(id);
  }
  return ids;
}

async function attemptModel(
  provider: Provider,
  key: string,
  model: string,
  prompt: string,
  signal: AbortSignal,
  failures: Failure[],
  attempted: Set<string>,
  blocked: Set<Provider>,
): Promise<AttemptResult | "blocked" | null> {
  if (blocked.has(provider)) return "blocked";
  if (!model || attempted.has(model) || unavailableModels[provider].has(model)) return null;
  attempted.add(model);
  try {
    const text =
      provider === "Gemini"
        ? await callGemini(key, model, prompt, signal)
        : await callGroq(key, model, prompt, signal);
    return { text, model };
  } catch (error) {
    const status = error instanceof HttpError ? error.status : undefined;
    const rawMessage = error instanceof Error ? error.message : "Permintaan gagal.";
    const message = redactSecrets(rawMessage, [key]);
    logFailure(provider, model, status, message);
    failures.push({ provider, model, status, message });
    if (isModelUnavailable(status, message)) unavailableModels[provider].add(model);
    if (status === 401 || status === 403 || signal.aborted) {
      blocked.add(provider);
      return "blocked";
    }
    return null;
  }
}

function parseAttempt(
  provider: Provider,
  attempt: AttemptResult,
  secrets: string[],
  failures: Failure[],
): InsightContent | null {
  try {
    return parseInsight(attempt.text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "tidak diketahui";
    const message = redactSecrets(
      `Format respons tidak dikenali: ${detail}. Cuplikan: ${attempt.text.slice(0, 300)}`,
      secrets,
    );
    logFailure(provider, attempt.model, undefined, message);
    failures.push({ provider, model: attempt.model, message });
    return null;
  }
}

async function tryGemini(
  key: string,
  prompt: string,
  signal: AbortSignal,
  failures: Failure[],
  attempted: Set<string>,
  blocked: Set<Provider>,
): Promise<AttemptResult | null> {
  for (const model of availableModels("Gemini", GEMINI_MODELS, attempted)) {
    if (signal.aborted) return null;
    const result = await attemptModel("Gemini", key, model, prompt, signal, failures, attempted, blocked);
    if (result === "blocked") return null;
    if (result) return result;
  }
  return null;
}

async function tryGroq(
  key: string,
  prompt: string,
  signal: AbortSignal,
  failures: Failure[],
  attempted: Set<string>,
  blocked: Set<Provider>,
): Promise<AttemptResult | null> {
  // 1. Coba model utama Groq terlebih dahulu.
  for (const model of availableModels("Groq", [GROQ_PRIMARY_MODEL], attempted)) {
    if (signal.aborted) return null;
    const result = await attemptModel("Groq", key, model, prompt, signal, failures, attempted, blocked);
    if (result === "blocked") return null;
    if (result) return result;
  }

  if (signal.aborted || blocked.has("Groq")) return null;

  // 2. Model utama gagal: ambil daftar model aktif, lalu coba kandidat chat aktif.
  let activeModels: string[] = [];
  try {
    activeModels = await fetchGroqModels(key, signal);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : undefined;
    const rawMessage = error instanceof Error ? error.message : "Gagal mengambil daftar model Groq.";
    const message = redactSecrets(rawMessage, [key]);
    logFailure("Groq", "/openai/v1/models", status, message);
    failures.push({
      provider: "Groq",
      model: "/openai/v1/models",
      status,
      message: `Gagal mengambil daftar model: ${message}`,
    });
    if (status === 401 || status === 403 || signal.aborted) {
      blocked.add("Groq");
      return null;
    }
  }

  const dynamic = buildGroqChatCandidates(activeModels, attempted, unavailableModels.Groq);
  const fallback = dynamic.length > 0 ? dynamic : availableModels("Groq", GROQ_CHAT_FALLBACKS, attempted);

  for (const model of fallback) {
    if (signal.aborted) return null;
    const result = await attemptModel("Groq", key, model, prompt, signal, failures, attempted, blocked);
    if (result === "blocked") return null;
    if (result) return result;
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
  const keys: Record<Provider, string> = { Gemini: geminiKey, Groq: groqKey };
  const secrets = [geminiKey, groqKey].filter(Boolean);
  const attempted: Record<Provider, Set<string>> = {
    Gemini: new Set<string>(),
    Groq: new Set<string>(),
  };
  const blocked = new Set<Provider>();
  const failures: Failure[] = [];
  let insight: InsightContent | null = null;
  let provider: Provider | null = null;
  let model = "";

  // 1. Coba rute yang sudah berhasil sebelumnya agar model gagal/404 tidak diulang.
  if (cachedRoute && !keys[cachedRoute.provider]) cachedRoute = null;
  if (cachedRoute && !signal.aborted) {
    const route = cachedRoute;
    const attempt = await attemptModel(
      route.provider,
      keys[route.provider],
      route.model,
      prompt,
      signal,
      failures,
      attempted[route.provider],
      blocked,
    );
    if (attempt && attempt !== "blocked") {
      const parsed = parseAttempt(route.provider, attempt, secrets, failures);
      if (parsed) {
        insight = parsed;
        provider = route.provider;
        model = attempt.model;
      } else {
        cachedRoute = null;
      }
    } else {
      cachedRoute = null;
    }
  }

  // 2. Urutan normal: Gemini dicoba lebih dulu.
  if (!insight && !signal.aborted && geminiKey && !blocked.has("Gemini")) {
    const attempt = await tryGemini(geminiKey, prompt, signal, failures, attempted.Gemini, blocked);
    if (attempt) {
      const parsed = parseAttempt("Gemini", attempt, secrets, failures);
      if (parsed) {
        insight = parsed;
        provider = "Gemini";
        model = attempt.model;
        cachedRoute = { provider: "Gemini", model: attempt.model };
      }
    }
  }

  // 3. Groq menjadi fallback jika semua model Gemini gagal.
  if (!insight && !signal.aborted && groqKey && !blocked.has("Groq")) {
    const attempt = await tryGroq(groqKey, prompt, signal, failures, attempted.Groq, blocked);
    if (attempt) {
      const parsed = parseAttempt("Groq", attempt, secrets, failures);
      if (parsed) {
        insight = parsed;
        provider = "Groq";
        model = attempt.model;
        cachedRoute = { provider: "Groq", model: attempt.model };
      }
    }
  }

  if (!insight || !provider) {
    const detail = failureDetail(failures);
    console.error(`[insight] Semua provider gagal:\n${detail}`);
    return NextResponse.json(
      {
        error: "Insight AI gagal dibuat. Periksa kunci API dan koneksi, lalu coba lagi.",
        detail,
      },
      { status: 502 },
    );
  }

  return NextResponse.json(
    { insight, provider, model },
    { headers: { "cache-control": "no-store" } },
  );
}
