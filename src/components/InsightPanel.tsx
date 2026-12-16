"use client";

import { useState } from "react";
import {
  buildInsightSummary,
  type InsightContent,
  type InsightResponse,
  type StoredInsight,
} from "@/lib/insight";
import type { Analysis } from "@/lib/prepare";

const SECTIONS: { key: keyof InsightContent; title: string; hint: string }[] = [
  {
    key: "ringkasan",
    title: "Ringkasan Hasil",
    hint: "Peringkat teratas, selisih nilai V, dan gambaran umum hasil.",
  },
  {
    key: "penyebab",
    title: "Penyebab Utama",
    hint: "Kriteria, bobot, benefit/cost, dan pola nilai yang paling memengaruhi peringkat.",
  },
  {
    key: "saran",
    title: "Saran & Pertimbangan Keputusan",
    hint: "Rekomendasi praktis serta catatan validasi dan sensitivitas bobot.",
  },
];

interface Props {
  analysis: Analysis;
  fileName: string;
  sheetName: string;
  decimals: number;
  signature: string;
  insight: StoredInsight | null;
  onInsight: (insight: StoredInsight) => void;
}

class InsightRequestError extends Error {
  constructor(
    message: string,
    readonly detail: string,
  ) {
    super(message);
  }
}

export default function InsightPanel({
  analysis,
  fileName,
  sheetName,
  decimals,
  signature,
  insight,
  onInsight,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; detail: string } | null>(null);
  const stale = insight !== null && insight.signature !== signature;

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const summary = buildInsightSummary(analysis, { fileName, sheetName, decimals });
      const response = await fetch("/api/insight", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ summary }),
      });
      const data = (await response.json().catch(() => null)) as
        | (Partial<InsightResponse> & { error?: string; detail?: string })
        | null;
      if (!response.ok || !data?.insight) {
        throw new InsightRequestError(
          data?.error || "Insight AI gagal dibuat.",
          data?.detail || `Server merespons HTTP ${response.status}.`,
        );
      }
      onInsight({
        content: data.insight,
        signature,
        createdAt: Date.now(),
        caseName: fileName,
        provider: data.provider ?? "",
        model: data.model ?? "",
      });
    } catch (caught) {
      if (caught instanceof InsightRequestError) {
        setError({ message: caught.message, detail: caught.detail });
      } else {
        setError({
          message: caught instanceof Error ? caught.message : "Insight AI gagal dibuat.",
          detail:
            caught instanceof TypeError
              ? "Tidak bisa menghubungi /api/insight. Periksa koneksi atau server pengembangan."
              : "",
        });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="hint max-w-2xl">
          Hanya ringkasan hasil (nama file, kriteria dan bobot, peringkat, nilai X/R alternatif utama) yang
          dikirim ke layanan AI. Data mentah tidak dikirim. Insight dibuat hanya saat tombol diklik, bukan
          otomatis.
        </p>
        <button className="btn btn-primary shrink-0" onClick={generate} disabled={loading} aria-busy={loading}>
          {loading ? "Membuat insight..." : "Generate Insight AI"}
        </button>
      </div>

      {stale && (
        <p role="status" className="notice mt-3">
          Insight ini perlu diperbarui: data, kriteria, atau bobot berubah sejak insight dibuat
          {insight.caseName !== fileName ? ` (dibuat untuk ${insight.caseName})` : ""}. Klik
          &quot;Generate Insight AI&quot; untuk membuat insight terbaru.
        </p>
      )}

      {error && (
        <div role="alert" className="alert mt-3">
          <p className="font-bold">{error.message}</p>
          {error.detail && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-medium underline">Detail teknis</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words text-xs">{error.detail}</pre>
            </details>
          )}
        </div>
      )}

      {loading && (
        <p role="status" className="notice mt-3">
          AI sedang menganalisis ringkasan hasil SAW. Proses ini bisa memakan beberapa detik.
        </p>
      )}

      {!insight && !loading && (
        <p className="notice mt-3">
          Belum ada insight. Klik &quot;Generate Insight AI&quot; untuk menganalisis hasil SAW yang sedang tampil.
        </p>
      )}

      {insight && (
        <>
          <p className="hint mt-3">
            Dibuat{" "}
            {new Date(insight.createdAt).toLocaleString("id-ID", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            {insight.provider && ` · ${insight.provider}`}
            {insight.model && ` (${insight.model})`}
          </p>
          <div className="mt-3 grid gap-3 xl:grid-cols-3">
            {SECTIONS.map(({ key, title, hint }) => (
              <section
                key={key}
                className="rounded-lg border border-line bg-mint-light p-3"
                aria-labelledby={`insight-${key}`}
              >
                <h3 id={`insight-${key}`} className="font-bold text-primary">
                  {title}
                </h3>
                <p className="hint mt-1">{hint}</p>
                {insight.content[key].length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1.5 pl-4">
                    {insight.content[key].map((point, index) => (
                      <li key={index} className="break-words">
                        {point}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hint mt-2">Belum ada poin untuk bagian ini.</p>
                )}
              </section>
            ))}
          </div>
          <p className="hint mt-3">
            Insight AI bersifat saran. Verifikasi dengan data asli dan uji sensitivitas bobot sebelum mengambil
            keputusan akhir.
          </p>
        </>
      )}
    </div>
  );
}
