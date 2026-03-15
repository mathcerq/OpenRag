"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Highlighter from "react-highlight-words";
import { useAuth } from "@/contexts/auth-context";
import {
  searchDocuments,
  askQuestion,
  listCollections,
  type SearchResult,
  type CollectionInfo,
} from "@/lib/api";

export default function SearchPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"search" | "ask">("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<SearchResult | null>(
    null
  );
  const [answer, setAnswer] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [filterCollection, setFilterCollection] = useState("");
  const [filterMimetype, setFilterMimetype] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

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

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-500">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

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
    setError(null);
    try {
      await askQuestion(
        query.trim(),
        (chunk) => setAnswer((prev) => prev + chunk),
        filterCollection || null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao perguntar");
    } finally {
      setIsAsking(false);
    }
  }

  return (
    <div className="px-6 py-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-gray-900">Busca</h1>
          <p className="text-sm text-gray-500">
            Pesquise nos seus documentos
          </p>
        </div>
        {/* Error banner */}
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              className="ml-4 text-red-500 hover:text-red-700"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        )}

        {/* Mode toggle tabs */}
        <div className="mb-4 flex border-b border-gray-200">
          <button
            onClick={() => setMode("search")}
            className={`px-4 py-2 text-sm font-medium transition ${
              mode === "search"
                ? "border-b-2 border-blue-600 text-blue-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            Busca
          </button>
          <button
            onClick={() => setMode("ask")}
            className={`px-4 py-2 text-sm font-medium transition ${
              mode === "ask"
                ? "border-b-2 border-blue-600 text-blue-600"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            Perguntar ao AI
          </button>
        </div>

        {/* Search / Ask input */}
        <form
          onSubmit={mode === "search" ? handleSearch : handleAsk}
          className="mb-4 flex gap-2"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === "search"
                ? "Pesquisar nos documentos..."
                : "Faca uma pergunta sobre seus documentos..."
            }
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={isSearching || isAsking || !query.trim()}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            {mode === "search"
              ? isSearching
                ? "Buscando..."
                : "Buscar"
              : isAsking
                ? "Perguntando..."
                : "Perguntar"}
          </button>
        </form>

        {/* Filters (search mode only) */}
        {mode === "search" && (
          <div className="mb-6">
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="mb-2 flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800"
            >
              <svg
                className={`h-4 w-4 transition ${showFilters ? "rotate-90" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8.25 4.5l7.5 7.5-7.5 7.5"
                />
              </svg>
              Filtros
            </button>
            {showFilters && (
              <div className="flex flex-wrap gap-3 rounded-lg border border-gray-200 bg-white p-4">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-gray-600">
                    Colecao
                  </label>
                  <select
                    value={filterCollection}
                    onChange={(e) => setFilterCollection(e.target.value)}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
                  >
                    <option value="">Todas as colecoes</option>
                    {collections.map((c) => (
                      <option key={c.collection_id} value={c.collection_id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-gray-600">
                    Tipo
                  </label>
                  <select
                    value={filterMimetype}
                    onChange={(e) => setFilterMimetype(e.target.value)}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
                  >
                    <option value="">Todos os tipos</option>
                    <option value="application/pdf">PDF</option>
                    <option value="image/">Imagem</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-gray-600">
                    Data de
                  </label>
                  <input
                    type="date"
                    value={filterDateFrom}
                    onChange={(e) => setFilterDateFrom(e.target.value)}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-gray-600">
                    Data ate
                  </label>
                  <input
                    type="date"
                    value={filterDateTo}
                    onChange={(e) => setFilterDateTo(e.target.value)}
                    className="rounded border border-gray-300 px-3 py-1.5 text-sm"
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
              <p className="mt-8 text-center text-sm text-gray-400">
                {query.trim() && !isSearching
                  ? `Nenhum resultado encontrado para '${query}'. Tente outros termos.`
                  : "Digite sua busca acima para encontrar informacoes nos documentos."}
              </p>
            )}

            {results.length > 0 && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                {/* Results list */}
                <div className="space-y-3 lg:col-span-3">
                  {results.map((result, idx) => (
                    <button
                      key={`${result.document_id}-${result.page}-${idx}`}
                      onClick={() => setSelectedResult(result)}
                      className={`w-full rounded-lg border bg-white p-4 text-left transition hover:border-gray-300 ${
                        selectedResult === result
                          ? "border-blue-500 bg-blue-50/30"
                          : "border-gray-200"
                      } cursor-pointer`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-gray-900">
                            {result.filename}
                          </span>
                          <span className="text-xs text-gray-500">
                            p. {result.page}
                          </span>
                          {result.chunk_type === "image" && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                              IMG
                            </span>
                          )}
                        </div>
                        <span className="rounded-full bg-blue-100 px-2 text-xs font-medium text-blue-700">
                          {Math.round(result.score * 100)}%
                        </span>
                      </div>
                      {result.chunk_type === "image" && result.image_path && (
                        <img
                          src={`/api/images/${result.document_id}/${result.image_path.split("/").pop()}`}
                          alt={result.text?.slice(0, 80) || "Imagem"}
                          className="mb-2 max-h-32 rounded border border-gray-200 object-contain"
                        />
                      )}
                      <div className="text-sm text-gray-700">
                        <Highlighter
                          searchWords={query.split(/\s+/)}
                          autoEscape={true}
                          textToHighlight={result.text.slice(0, 200)}
                          highlightClassName="bg-yellow-200"
                        />
                        {result.text.length > 200 && "..."}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs text-gray-500">
                          {result.mimetype}
                        </span>
                        {result.collection && (
                          <span className="text-xs text-purple-600">
                            {result.collection}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Preview panel */}
                {selectedResult && (
                  <div className="lg:col-span-2">
                    <div className="sticky top-6 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                      <div className="mb-4 flex items-center justify-between">
                        <div>
                          <h3 className="font-medium text-gray-900">
                            {selectedResult.filename}
                          </h3>
                          <p className="text-sm text-gray-500">
                            Pagina {selectedResult.page}
                          </p>
                        </div>
                        <button
                          onClick={() => setSelectedResult(null)}
                          className="text-gray-400 hover:text-gray-600"
                        >
                          <svg
                            className="h-5 w-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M6 18L18 6M6 6l12 12"
                            />
                          </svg>
                        </button>
                      </div>
                      {selectedResult.chunk_type === "image" && selectedResult.image_path && (
                        <img
                          src={`/api/images/${selectedResult.document_id}/${selectedResult.image_path.split("/").pop()}`}
                          alt={selectedResult.text?.slice(0, 80) || "Imagem"}
                          className="mb-4 w-full rounded border border-gray-200 object-contain"
                        />
                      )}
                      <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                        {selectedResult.text}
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
              <p className="mt-8 text-center text-sm text-gray-400">
                Faca uma pergunta sobre o conteudo dos seus documentos.
              </p>
            )}

            {(answer || isAsking) && (
              <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">
                  Resposta:
                </h3>
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                  {answer}
                  {isAsking && (
                    <span className="ml-1 inline-block animate-pulse text-gray-400">
                      Pensando...
                    </span>
                  )}
                </div>
                {answer && !isAsking && (
                  <p className="mt-4 text-xs text-gray-400">
                    Resposta baseada nos documentos indexados.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
