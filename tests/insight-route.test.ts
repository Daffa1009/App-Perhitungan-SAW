import { afterEach, describe, expect, it, vi } from "vitest";

const insightText = JSON.stringify({
  ringkasan: ["Ringkasan uji"],
  penyebab: ["Penyebab uji"],
  saran: ["Saran uji"],
});

const summary = {
  kasus: { namaFile: "uji.xlsx", namaSheet: "Data", jumlahAlternatif: 2, jumlahKriteria: 1 },
  kriteria: [
    {
      kode: "C1",
      nama: "Nilai",
      jenis: "Benefit" as const,
      bobotAsli: 1,
      bobot: 1,
      acuan: 10,
    },
  ],
  peringkat: [
    { peringkat: 1, kode: "A1", nama: "Satu", nilaiV: 1, selisihV: 0 },
    { peringkat: 2, kode: "A2", nama: "Dua", nilaiV: 0.5, selisihV: 0.5 },
  ],
  alternatifUtama: [
    {
      kode: "A1",
      nama: "Satu",
      peringkat: 1,
      nilaiV: 1,
      nilaiX: { C1: 10 },
      nilaiR: { C1: 1 },
      kontribusi: { C1: 1 },
    },
  ],
  catatan: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function geminiOk(): Response {
  return jsonResponse({ candidates: [{ content: { parts: [{ text: insightText }] } }] });
}

function groqOk(): Response {
  return jsonResponse({ choices: [{ message: { content: insightText } }] });
}

function request(): Request {
  return new Request("http://localhost/api/insight", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ summary }),
  });
}

async function loadRoute() {
  vi.resetModules();
  const module = await import("@/app/api/insight/route");
  return module.POST;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/insight: urutan model dan cache", () => {
  it("mencoba Gemini 2.5-flash -> 3.5-flash-lite -> flash-latest, tanpa thinkingConfig, lalu memakai cache", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");
    vi.stubEnv("GROQ_API_KEY", "");
    const POST = await loadRoute();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/models/gemini-2.5-flash:")) return jsonResponse({ error: { message: "not found" } }, 404);
      if (url.includes("/models/gemini-3.5-flash-lite:")) return jsonResponse({ error: { message: "not found" } }, 404);
      if (url.includes("/models/gemini-flash-latest:")) return geminiOk();
      throw new Error(`Fetch tidak diharapkan: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await POST(request());
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      provider: "Gemini",
      model: "gemini-flash-latest",
      insight: { ringkasan: ["Ringkasan uji"], penyebab: ["Penyebab uji"], saran: ["Saran uji"] },
    });

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      const body = JSON.parse(String(init?.body)) as {
        thinkingConfig?: unknown;
        generationConfig?: Record<string, unknown>;
      };
      expect(body.thinkingConfig).toBeUndefined();
      expect(body.generationConfig?.thinkingConfig).toBeUndefined();
    }
    expect(errorSpy).toHaveBeenCalled();

    fetchMock.mockClear();
    const second = await POST(request());
    expect(second.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/models/gemini-flash-latest:generateContent");
  });

  it("fallback Groq: llama-3.3-70b-versatile -> daftar /models -> model chat aktif, lalu cache provider+model", async () => {
    vi.stubEnv("GEMINI_API_KEY", "gemini-key");
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    const POST = await loadRoute();
    vi.spyOn(console, "error").mockImplementation(() => {});

    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return jsonResponse({ error: { message: "model not found" } }, 404);
      }
      if (url === "https://api.groq.com/openai/v1/models") {
        return jsonResponse({
          data: [
            { id: "openai/gpt-oss-120b", active: true },
            { id: "meta-llama/llama-4-scout-17b-16e-instruct", active: true },
            { id: "whisper-large-v3", active: true },
            { id: "inactive/chat-model", active: false },
          ],
        });
      }
      if (url === "https://api.groq.com/openai/v1/chat/completions") {
        const body = JSON.parse(String(init?.body)) as { model: string };
        if (body.model === "llama-3.3-70b-versatile") {
          return jsonResponse({ error: { message: "model not found" } }, 404);
        }
        if (body.model === "openai/gpt-oss-120b") return groqOk();
        throw new Error(`Model Groq tidak diharapkan: ${body.model}`);
      }
      throw new Error(`Fetch tidak diharapkan: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await POST(request());
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      provider: "Groq",
      model: "openai/gpt-oss-120b",
      insight: { ringkasan: ["Ringkasan uji"] },
    });

    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
      "https://api.groq.com/openai/v1/chat/completions",
      "https://api.groq.com/openai/v1/models",
      "https://api.groq.com/openai/v1/chat/completions",
    ]);

    const groqModels = fetchMock.mock.calls
      .filter(([input]) => String(input).endsWith("/openai/v1/chat/completions"))
      .map(([, init]) => (JSON.parse(String(init?.body)) as { model: string }).model);
    expect(groqModels).toEqual(["llama-3.3-70b-versatile", "openai/gpt-oss-120b"]);

    fetchMock.mockClear();
    const second = await POST(request());
    expect(second.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { model: string }).model).toBe(
      "openai/gpt-oss-120b",
    );
  });

  it("mengembalikan detail kegagalan tanpa membocorkan API key", async () => {
    const geminiKey = "gemini-super-secret-123";
    const groqKey = "groq-super-secret-456";
    vi.stubEnv("GEMINI_API_KEY", geminiKey);
    vi.stubEnv("GROQ_API_KEY", groqKey);
    const POST = await loadRoute();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return jsonResponse({ error: { message: `API key ${geminiKey} tidak valid` } }, 401);
      }
      if (url === "https://api.groq.com/openai/v1/chat/completions") {
        return jsonResponse({ error: { message: `API key ${groqKey} tidak valid` } }, 401);
      }
      throw new Error(`Fetch tidak diharapkan: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request());
    expect(response.status).toBe(502);
    const data = (await response.json()) as { error: string; detail: string };
    expect(data.error).toContain("gagal");
    expect(data.detail).toContain("Gemini");
    expect(data.detail).toContain("Groq");
    expect(data.detail).toContain("HTTP 401");
    expect(data.detail).toContain("[REDACTED]");
    expect(data.detail).not.toContain(geminiKey);
    expect(data.detail).not.toContain(groqKey);

    const logged = errorSpy.mock.calls
      .map((call) => call.map((part) => String(part)).join(" "))
      .join("\n");
    expect(logged).toContain("[REDACTED]");
    expect(logged).not.toContain(geminiKey);
    expect(logged).not.toContain(groqKey);
  });
});
