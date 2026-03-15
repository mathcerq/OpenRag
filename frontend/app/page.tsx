"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/auth-context";
import { getStats, DashboardStats } from "@/lib/api";

export default function DashboardPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    (async () => {
      try {
        setLoading(true);
        const data = await getStats();
        setStats(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao carregar estatisticas");
      } finally {
        setLoading(false);
      }
    })();
  }, [isAuthenticated]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  function formatDate(iso: string): string {
    if (!iso) return "\u2014";
    try {
      return new Date(iso).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  }

  function mimeLabel(mime: string): string {
    if (mime.includes("pdf")) return "PDF";
    if (mime.includes("image")) return "Imagem";
    if (mime.includes("text")) return "Texto";
    return mime.split("/").pop() || mime;
  }

  return (
    <div className="mx-auto max-w-6xl">
      {/* Page header */}
      <div className="mb-5 rounded-2xl border border-border bg-white p-5 shadow-soft">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Dashboard</h1>
        <p className="mt-1 text-sm text-muted">Visao geral da plataforma</p>
      </div>

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-muted">Carregando estatisticas...</p>
      ) : stats ? (
        <>
          {/* Stat cards */}
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Documentos" value={stats.total_documents} color="sky" href="/documents" />
            <StatCard label="Chunks" value={stats.total_chunks} color="emerald" />
            <StatCard label="Colecoes" value={stats.total_collections} color="violet" href="/collections" />
            <StatCard label="Provedores LLM" value={stats.total_providers} color="amber" href="/settings" />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {/* Recent documents */}
            <div className="rounded-2xl border border-border bg-white shadow-soft">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="text-sm font-semibold text-foreground">Documentos Recentes</h2>
                <Link href="/documents" className="text-xs font-medium text-spark hover:underline">
                  Ver todos
                </Link>
              </div>
              {stats.recent_documents.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm text-muted">Nenhum documento ainda.</p>
                  <Link href="/upload" className="mt-2 inline-block text-sm text-spark hover:underline">
                    Fazer upload
                  </Link>
                </div>
              ) : (
                <ul className="divide-y divide-slate-50">
                  {stats.recent_documents.map((doc) => (
                    <li key={doc.document_id} className="flex items-center gap-3 px-5 py-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-[10px] font-bold text-sky-600">
                        {doc.mimetype.includes("pdf") ? "PDF" : doc.mimetype.includes("image") ? "IMG" : "TXT"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground" title={doc.filename}>
                          {doc.filename}
                        </p>
                        <p className="text-xs text-muted">{formatDate(doc.indexed_time)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Mimetype breakdown */}
            <div className="rounded-2xl border border-border bg-white shadow-soft">
              <div className="border-b border-border px-5 py-4">
                <h2 className="text-sm font-semibold text-foreground">Tipos de Documento</h2>
              </div>
              {Object.keys(stats.mimetypes).length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm text-muted">Nenhum dado disponivel.</p>
                </div>
              ) : (
                <div className="px-5 py-4 space-y-3">
                  {Object.entries(stats.mimetypes)
                    .sort(([, a], [, b]) => b - a)
                    .map(([mime, count]) => {
                      const total = Object.values(stats.mimetypes).reduce((s, v) => s + v, 0);
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                      return (
                        <div key={mime}>
                          <div className="mb-1 flex items-center justify-between text-sm">
                            <span className="text-foreground">{mimeLabel(mime)}</span>
                            <span className="text-xs text-muted">{count} ({pct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100">
                            <div
                              className="h-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          {/* Quick actions */}
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Link
              href="/upload"
              className="flex items-center gap-3 rounded-2xl border border-border bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Upload</p>
                <p className="text-xs text-muted">Enviar novos documentos</p>
              </div>
            </Link>
            <Link
              href="/search"
              className="flex items-center gap-3 rounded-2xl border border-border bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Busca</p>
                <p className="text-xs text-muted">Pesquisar nos documentos</p>
              </div>
            </Link>
            <Link
              href="/settings"
              className="flex items-center gap-3 rounded-2xl border border-border bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Configuracoes</p>
                <p className="text-xs text-muted">Provedores LLM e API keys</p>
              </div>
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
  href,
}: {
  label: string;
  value: number;
  color: "sky" | "emerald" | "violet" | "amber";
  href?: string;
}) {
  const colors = {
    sky: "bg-sky-50 text-sky-600",
    emerald: "bg-emerald-50 text-emerald-600",
    violet: "bg-violet-50 text-violet-600",
    amber: "bg-amber-50 text-amber-600",
  };

  const content = (
    <div className={`rounded-2xl border border-border bg-white p-5 shadow-soft ${href ? "transition hover:-translate-y-0.5 hover:shadow-md" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-foreground">{value.toLocaleString("pt-BR")}</p>
      <div className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${colors[color]}`}>
        {label}
      </div>
    </div>
  );

  if (href) {
    return <Link href={href}>{content}</Link>;
  }
  return content;
}
