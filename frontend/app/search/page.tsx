"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Highlighter from "react-highlight-words";
import { useAuth } from "@/contexts/auth-context";
import ImageLightbox from "@/components/image-lightbox";
import {
  searchDocuments,
  askQuestion,
  listCollections,
  getDocumentImages,
  type SearchResult,
  type CollectionInfo,
  type AskSource,
  type DocumentImage,
} from "@/lib/api";

interface LightboxState {
  src: string;
  alt: string;
  description: string;
  page?: number | null;
  filename?: string;
}

export default function SearchPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"search" | "ask">("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<SearchResult | null>(null);
  const [answer, setAnswer] = useState("");
  const [askSources, setAskSources] = useState<AskSource[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [filterCollection, setFilterCollection] = useState("");
  const [filterMimetype, setFilterMimetype] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [previewImages, setPreviewImages] = useState<DocumentImage[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (isAuthenticated) {
      listCollections()
        .then(setCollections)
        .catch(() => {});
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!selectedResult) {
      setPreviewImages([]);
      return;
    }
    let cancelled = false;
    setLoadingImages(true);
    getDocumentImages(selectedResult.document_id)
      .then((imgs) => {
        if (!cancelled) setPreviewImages(imgs);
      })
      .catch(() => {
        if (!cancelled) setPreviewImages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingImages(false);
      });
    return () => { cancelled = true; };
  }, [selectedResult?.document_id]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setIsSearching(true);
    setError(null);
    setSelectedResult(null);
    try {
      const res = await searchDocuments({
        query: query.trim(),
        collection: filterCollection || null,
        mimetype: filterMimetype || null,
        date_from: filterDateFrom || null,
        date_to: filterDateTo || null,
      });
      setResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao buscar");
    } finally {
      setIsSearching(false);
    }
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setIsAsking(true);
    setAnswer("");
    setAskSources([]);
    setError(null);
    try {
      await askQuestion(
        query.trim(),
        (chunk) => setAnswer((prev) => prev + chunk),
        filterCollection || null,
        (sources) => setAskSources(sources),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao perguntar");
    } finally {
      setIsAsking(false);
    }
  }

  function openImageLightbox(result: { document_id: string; image_path?: string | null; text: string; page?: number | null; filename: string }) {
    if (!result.image_path) return;
    setLightbox({
      src: `/api/images/${result.document_id}/${result.image_path.split("/").pop()}`,
      alt: result.text?.slice(0, 80) || "Imagem",
      description: result.text || "",
      page: result.page,
      filename: result.filename,
    });
  }

  function entityColor(type: string): string {
    const colors: Record<string, string> = {
      pessoa: "bg-amber-100 text-amber-800",
      organizacao: "bg-blue-100 text-blue-800",
      municipio: "bg-emerald-100 text-emerald-800",
      legislacao: "bg-rose-100 text-rose-800",
      servico: "bg-purple-100 text-purple-800",
      local: "bg-teal-100 text-teal-800",
      data_evento: "bg-orange-100 text-orange-800",
    };
    return colors[type] || "bg-slate-100 text-slate-700";
  }

  const imageSourcesFromAsk = askSources.filter((s) => s.chunk_type === "image" && s.image_path);

  return (
    <div className="mx-auto max-w-6xl">
      {/* Page header */}
      <div className="mb-5 rounded-2xl border border-border bg-white p-5 shadow-soft">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Busca</h1>
        <p className="mt-1 text-sm text-muted">Pesquise nos seus documentos</p>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-4 text-rose-500 hover:text-rose-700">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Mode toggle tabs */}
      <div className="mb-4 flex rounded-2xl border border-border bg-white p-1 shadow-soft">
        <button
          onClick={() => setMode("search")}
          className={`flex-1 rounded-xl px-4 py-2 text-sm font-medium transition ${
            mode === "search"
              ? "bg-foreground text-white shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
        >
          Busca
        </button>
        <button
          onClick={() => setMode("ask")}
          className={`flex-1 rounded-xl px-4 py-2 text-sm font-medium transition ${
            mode === "ask"
              ? "bg-foreground text-white shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
        >
          Perguntar ao AI
        </button>
      </div>

      {/* Search / Ask input */}
      <form onSubmit={mode === "search" ? handleSearch : handleAsk} className="mb-4 flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            mode === "search"
              ? "Pesquisar nos documentos..."
              : "Faca uma pergunta sobre seus documentos..."
          }
          className="flex-1 rounded-xl border border-border px-4 py-2.5 text-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
        />
        <button
          type="submit"
          disabled={isSearching || isAsking || !query.trim()}
          className="rounded-xl bg-foreground px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {mode === "search"
            ? isSearching ? "Buscando..." : "Buscar"
            : isAsking ? "Perguntando..." : "Perguntar"}
        </button>
      </form>

      {/* Filters (search mode only) */}
      {mode === "search" && (
        <div className="mb-6">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="mb-2 flex items-center gap-1 text-sm text-muted hover:text-foreground"
          >
            <svg
              className={`h-4 w-4 transition ${showFilters ? "rotate-90" : ""}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
            Filtros
          </button>
          {showFilters && (
            <div className="flex flex-wrap gap-3 rounded-2xl border border-border bg-white p-4 shadow-soft">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Colecao</label>
                <select
                  value={filterCollection}
                  onChange={(e) => setFilterCollection(e.target.value)}
                  className="rounded-xl border border-border px-3 py-1.5 text-sm"
                >
                  <option value="">Todas as colecoes</option>
                  {collections.map((c) => (
                    <option key={c.collection_id} value={c.collection_id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Tipo</label>
                <select
                  value={filterMimetype}
                  onChange={(e) => setFilterMimetype(e.target.value)}
                  className="rounded-xl border border-border px-3 py-1.5 text-sm"
                >
                  <option value="">Todos os tipos</option>
                  <option value="application/pdf">PDF</option>
                  <option value="image/">Imagem</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Data de</label>
                <input
                  type="date" value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="rounded-xl border border-border px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Data ate</label>
                <input
                  type="date" value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className="rounded-xl border border-border px-3 py-1.5 text-sm"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search mode results */}
      {mode === "search" && (
        <>
          {results.length === 0 && !isSearching && (
            <p className="mt-8 text-center text-sm text-muted">
              {query.trim() && !isSearching
                ? `Nenhum resultado encontrado para '${query}'. Tente outros termos.`
                : "Digite sua busca acima para encontrar informacoes nos documentos."}
            </p>
          )}

          {results.length > 0 && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              {/* Results list */}
              <div className="space-y-3 lg:col-span-3">
                {results.map((result, idx) => {
                  const isImage = result.chunk_type === "image" && result.image_path;
                  const isExpanded = result.graph_expanded;
                  return (
                    <button
                      key={`${result.document_id}-${result.page}-${idx}`}
                      onClick={() => setSelectedResult(result)}
                      className={`w-full rounded-2xl border bg-white p-4 text-left transition hover:shadow-md ${
                        selectedResult === result
                          ? "border-spark bg-sky-50/30 shadow-sm"
                          : isExpanded
                            ? "border-indigo-200 bg-indigo-50/30"
                            : "border-border"
                      } cursor-pointer`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {isExpanded && (
                            <span className="flex items-center gap-1 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700" title="Documento relacionado via entidades compartilhadas">
                              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m9.86-2.06a4.5 4.5 0 00-1.242-7.244l-4.5-4.5a4.5 4.5 0 00-6.364 6.364L4.34 8.374" />
                              </svg>
                              GRAFO
                            </span>
                          )}
                          <span className="font-medium text-foreground">{result.filename}</span>
                          <span className="text-xs text-muted">p. {result.page}</span>
                          {isImage && (
                            <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                              IMG
                            </span>
                          )}
                        </div>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          isExpanded ? "bg-indigo-100 text-indigo-700" : "bg-sky-100 text-sky-700"
                        }`}>
                          {Math.round(result.score * 100)}%
                        </span>
                      </div>

                      {/* Image thumbnail */}
                      {isImage && (
                        <div
                          className="mb-3 cursor-zoom-in"
                          onClick={(e) => {
                            e.stopPropagation();
                            openImageLightbox(result);
                          }}
                        >
                          <img
                            src={`/api/images/${result.document_id}/${result.image_path!.split("/").pop()}`}
                            alt={result.text?.slice(0, 80) || "Imagem"}
                            className="max-h-40 rounded-xl border border-border object-contain transition hover:border-spark hover:shadow-md"
                          />
                        </div>
                      )}

                      <div className="text-sm text-foreground/80">
                        <Highlighter
                          searchWords={query.split(/\s+/)}
                          autoEscape={true}
                          textToHighlight={result.text.slice(0, 200)}
                          highlightClassName="bg-amber-200 rounded"
                        />
                        {result.text.length > 200 && "..."}
                      </div>

                      {/* Entity pills */}
                      {result.entities && result.entities.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {result.entities.slice(0, 6).map((ent, eidx) => (
                            <span
                              key={eidx}
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                                entityColor(ent.type)
                              }`}
                              title={ent.type}
                            >
                              {ent.name}
                            </span>
                          ))}
                          {result.entities.length > 6 && (
                            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-muted">
                              +{result.entities.length - 6}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs text-muted">{result.mimetype}</span>
                        {result.collection && (
                          <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-xs text-violet-600">{result.collection}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Preview panel */}
              {selectedResult && (
                <div className="lg:col-span-2">
                  <div className="sticky top-6 rounded-2xl border border-border bg-white shadow-soft">
                    <div className="flex items-center justify-between border-b border-border p-4">
                      <div>
                        <h3 className="font-medium text-foreground">{selectedResult.filename}</h3>
                        <p className="text-sm text-muted">Pagina {selectedResult.page}</p>
                      </div>
                      <button
                        onClick={() => setSelectedResult(null)}
                        className="text-muted hover:text-foreground"
                      >
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    {selectedResult.chunk_type === "image" && selectedResult.image_path && (
                      <div
                        className="cursor-zoom-in border-b border-border bg-slate-50 p-4"
                        onClick={() => openImageLightbox(selectedResult)}
                      >
                        <img
                          src={`/api/images/${selectedResult.document_id}/${selectedResult.image_path.split("/").pop()}`}
                          alt={selectedResult.text?.slice(0, 80) || "Imagem"}
                          className="mx-auto max-h-72 rounded-xl object-contain transition hover:shadow-md"
                        />
                        <p className="mt-2 text-center text-xs text-muted">Clique para ampliar</p>
                      </div>
                    )}

                    <div className="max-h-[50vh] overflow-y-auto p-4">
                      {/* Entity badges */}
                      {selectedResult.entities && selectedResult.entities.length > 0 && (
                        <div className="mb-4 border-b border-border pb-3">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                            Entidades
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedResult.entities.map((ent, eidx) => (
                              <span
                                key={eidx}
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${entityColor(ent.type)}`}
                              >
                                {ent.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">
                        {selectedResult.text}
                      </div>

                      {/* Document image thumbnails */}
                      {loadingImages && (
                        <div className="mt-4 text-xs text-muted">Carregando imagens...</div>
                      )}
                      {!loadingImages && previewImages.length > 0 && (
                        <div className="mt-4 border-t border-border pt-4">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                            Imagens do documento
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {previewImages.map((img, idx) => (
                              <div
                                key={idx}
                                className="cursor-pointer overflow-hidden rounded-lg border border-border transition hover:border-spark hover:shadow-md"
                                onClick={() =>
                                  setLightbox({
                                    src: `/api/images/${selectedResult.document_id}/${img.image_path.split("/").pop()}`,
                                    alt: img.text?.slice(0, 80) || "Imagem",
                                    description: img.text || "",
                                    page: img.page,
                                    filename: img.filename,
                                  })
                                }
                              >
                                <img
                                  src={`/api/images/${selectedResult.document_id}/${img.image_path.split("/").pop()}`}
                                  alt={img.text?.slice(0, 60) || "Imagem"}
                                  className="h-20 w-28 object-cover"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Ask mode results */}
      {mode === "ask" && (
        <div className="mt-4">
          {!answer && !isAsking && (
            <p className="mt-8 text-center text-sm text-muted">
              Faca uma pergunta sobre o conteudo dos seus documentos.
            </p>
          )}

          {(answer || isAsking) && (
            <div className="space-y-4">
              {/* Image sources from context */}
              {imageSourcesFromAsk.length > 0 && (
                <div className="rounded-2xl border border-border bg-white p-4 shadow-soft">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                    Imagens relacionadas
                  </h4>
                  <div className="flex flex-wrap gap-3">
                    {imageSourcesFromAsk.map((src, idx) => (
                      <div
                        key={idx}
                        className="cursor-pointer overflow-hidden rounded-xl border border-border transition hover:border-spark hover:shadow-md"
                        onClick={() =>
                          openImageLightbox({
                            document_id: src.document_id,
                            image_path: src.image_path,
                            text: src.text,
                            page: src.page,
                            filename: src.filename,
                          })
                        }
                      >
                        <img
                          src={`/api/images/${src.document_id}/${src.image_path!.split("/").pop()}`}
                          alt={src.text?.slice(0, 60) || "Imagem"}
                          className="h-28 w-40 object-cover"
                        />
                        <div className="px-2 py-1.5">
                          <p className="truncate text-xs text-foreground/70" title={src.filename}>
                            {src.filename}
                          </p>
                          <p className="text-[10px] text-muted">p. {src.page ?? "?"}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Answer */}
              <div className="rounded-2xl border border-border bg-white p-6 shadow-soft">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-muted">Resposta</h3>
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">
                  {answer}
                  {isAsking && (
                    <span className="ml-1 inline-block animate-pulse text-muted">
                      Pensando...
                    </span>
                  )}
                </div>

                {/* Text sources */}
                {answer && !isAsking && askSources.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                      Fontes
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {askSources.map((src, idx) => (
                        <span
                          key={idx}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${
                            src.graph_expanded
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-slate-100 text-foreground/70"
                          }`}
                        >
                          {src.graph_expanded && (
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m9.86-2.06a4.5 4.5 0 00-1.242-7.244l-4.5-4.5a4.5 4.5 0 00-6.364 6.364L4.34 8.374" />
                            </svg>
                          )}
                          {src.chunk_type === "image" && (
                            <span className="rounded-full bg-sky-100 px-1 text-[9px] font-bold text-sky-700">IMG</span>
                          )}
                          {src.filename} p.{src.page ?? "?"}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          alt={lightbox.alt}
          description={lightbox.description}
          page={lightbox.page}
          filename={lightbox.filename}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
