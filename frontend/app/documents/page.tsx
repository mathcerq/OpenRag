"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/auth-context";
import ConfirmModal from "@/components/confirm-modal";
import {
  listDocuments,
  deleteDocument,
  moveDocument,
  listCollections,
  getDocumentChunks,
  getDocumentImages,
  deleteImage,
  DocumentInfo,
  CollectionInfo,
  DocumentChunk,
  DocumentImage,
} from "@/lib/api";

export default function DocumentsPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCollection, setFilterCollection] = useState("");

  // Preview state
  const [selectedDoc, setSelectedDoc] = useState<DocumentInfo | null>(null);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [images, setImages] = useState<DocumentImage[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [selectedChunkIdx, setSelectedChunkIdx] = useState(0);
  const [previewTab, setPreviewTab] = useState<"text" | "images">("text");
  const [confirmDelete, setConfirmDelete] = useState<DocumentInfo | null>(null);
  const [confirmDeleteImg, setConfirmDeleteImg] = useState<DocumentImage | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [docs, colls] = await Promise.all([
        listDocuments(),
        listCollections(),
      ]);
      setDocuments(docs);
      setCollections(colls);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar documentos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchData();
    }
  }, [isAuthenticated, fetchData]);

  async function handleSelect(doc: DocumentInfo) {
    if (selectedDoc?.document_id === doc.document_id) {
      setSelectedDoc(null);
      setChunks([]);
      setImages([]);
      return;
    }
    setSelectedDoc(doc);
    setSelectedChunkIdx(0);
    setPreviewTab("text");
    setLoadingChunks(true);
    try {
      const [c, imgs] = await Promise.all([
        getDocumentChunks(doc.document_id),
        getDocumentImages(doc.document_id),
      ]);
      setChunks(c);
      setImages(imgs);
    } catch {
      setChunks([]);
      setImages([]);
    } finally {
      setLoadingChunks(false);
    }
  }

  async function handleDelete(doc: DocumentInfo) {
    setConfirmDelete(doc);
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    const doc = confirmDelete;
    setConfirmDelete(null);
    try {
      setError(null);
      const result = await deleteDocument(doc.document_id);
      setSuccessMsg(
        `'${doc.filename}' excluido (${result.deleted_chunks} chunks removidos).`
      );
      setTimeout(() => setSuccessMsg(null), 5000);
      if (selectedDoc?.document_id === doc.document_id) {
        setSelectedDoc(null);
        setChunks([]);
      }
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao excluir documento");
    }
  }

  async function executeDeleteImage() {
    if (!confirmDeleteImg || !selectedDoc) return;
    const img = confirmDeleteImg;
    setConfirmDeleteImg(null);
    try {
      setError(null);
      const imgFilename = img.image_path.split("/").pop()!;
      await deleteImage(selectedDoc.document_id, imgFilename);
      setImages((prev) => prev.filter((i) => i.image_path !== img.image_path));
      setSuccessMsg("Imagem removida com sucesso.");
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao excluir imagem");
    }
  }

  async function handleMove(doc: DocumentInfo, collectionId: string) {
    try {
      setError(null);
      await moveDocument(doc.document_id, collectionId || null);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao mover documento");
    }
  }

  function collectionName(collectionId: string | null): string {
    if (!collectionId) return "";
    const coll = collections.find((c) => c.collection_id === collectionId);
    return coll ? coll.name : "";
  }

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

  function mimeIcon(mimetype: string) {
    if (mimetype.includes("pdf")) return "PDF";
    if (mimetype.includes("image")) return "IMG";
    if (mimetype.includes("text")) return "TXT";
    return "DOC";
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-500">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  const filteredDocs = documents.filter((doc) => {
    if (filterCollection === "__none__" && doc.collection) return false;
    if (filterCollection && filterCollection !== "__none__" && doc.collection !== filterCollection) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (!doc.filename.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="px-6 py-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Documentos</h1>
            <p className="text-sm text-gray-500">
              {documents.length} documento{documents.length !== 1 ? "s" : ""} ingerido{documents.length !== 1 ? "s" : ""}
            </p>
          </div>
          <Link
            href="/upload"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Upload
          </Link>
        </div>
        {successMsg && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {successMsg}
          </div>
        )}
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="ml-4 font-bold text-red-600">&times;</button>
          </div>
        )}

        {loading ? (
          <p className="text-gray-500">Carregando documentos...</p>
        ) : documents.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
            <p className="text-gray-500">
              Nenhum documento encontrado.{" "}
              <Link href="/upload" className="text-blue-600 hover:underline">
                Faca upload
              </Link>.
            </p>
          </div>
        ) : (
          <>
          {/* Search and filter bar */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1">
              <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome do arquivo..."
                className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <select
              value={filterCollection}
              onChange={(e) => setFilterCollection(e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">Todas as colecoes</option>
              <option value="__none__">Sem colecao</option>
              {collections.map((c) => (
                <option key={c.collection_id} value={c.collection_id}>
                  {c.name}
                </option>
              ))}
            </select>
            {(searchQuery || filterCollection) && (
              <button
                onClick={() => { setSearchQuery(""); setFilterCollection(""); }}
                className="text-xs text-gray-500 hover:text-gray-700"
              >
                Limpar filtros
              </button>
            )}
            <span className="text-xs text-gray-400">
              {filteredDocs.length} de {documents.length}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            {/* Document list */}
            <div className="space-y-3 lg:col-span-2">
              {filteredDocs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
                  <p className="text-sm text-gray-400">Nenhum documento encontrado com esses filtros.</p>
                </div>
              ) : filteredDocs.map((doc) => {
                const isSelected = selectedDoc?.document_id === doc.document_id;
                return (
                  <div
                    key={doc.document_id}
                    className={`cursor-pointer rounded-xl border bg-white p-4 shadow-sm transition hover:shadow-md ${
                      isSelected ? "border-blue-500 ring-1 ring-blue-500" : "border-gray-200"
                    }`}
                    onClick={() => handleSelect(doc)}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-600">
                        {mimeIcon(doc.mimetype)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-gray-900" title={doc.filename}>
                          {doc.filename}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                          <span>{doc.chunk_count} chunks</span>
                          {doc.image_count > 0 && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-blue-700">
                              {doc.image_count} img
                            </span>
                          )}
                          <span>{formatDate(doc.indexed_time)}</span>
                          {doc.collection && (
                            <span className="rounded bg-purple-100 px-1.5 py-0.5 text-purple-700">
                              {collectionName(doc.collection)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Preview panel */}
            <div className="lg:col-span-3">
              {!selectedDoc ? (
                <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white">
                  <p className="text-sm text-gray-400">Selecione um documento para visualizar</p>
                </div>
              ) : (
                <div className="sticky top-6 rounded-xl border border-gray-200 bg-white shadow-sm">
                  {/* Document header */}
                  <div className="border-b border-gray-200 p-5">
                    <div className="flex items-start justify-between">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-semibold text-gray-900">{selectedDoc.filename}</h2>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                          <span>{selectedDoc.mimetype}</span>
                          <span>{selectedDoc.chunk_count} chunks</span>
                          <span>{formatDate(selectedDoc.indexed_time)}</span>
                        </div>
                      </div>
                      <button
                        onClick={(e) => { e.stopPropagation(); setSelectedDoc(null); setChunks([]); setImages([]); }}
                        className="ml-2 text-gray-400 hover:text-gray-600"
                      >
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    {/* Actions */}
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-medium text-gray-600">Colecao:</label>
                        <select
                          value={selectedDoc.collection || ""}
                          onChange={(e) => handleMove(selectedDoc, e.target.value)}
                          className="rounded border border-gray-300 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
                        >
                          <option value="">Sem colecao</option>
                          {collections.map((c) => (
                            <option key={c.collection_id} value={c.collection_id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={() => handleDelete(selectedDoc)}
                        className="rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Excluir documento
                      </button>
                    </div>
                  </div>

                  {/* Preview tabs */}
                  <div className="flex border-b border-gray-200">
                    <button
                      onClick={() => setPreviewTab("text")}
                      className={`px-5 py-2 text-sm font-medium transition ${
                        previewTab === "text"
                          ? "border-b-2 border-blue-600 text-blue-600"
                          : "text-gray-500 hover:text-gray-700"
                      }`}
                    >
                      Texto ({chunks.length})
                    </button>
                    <button
                      onClick={() => setPreviewTab("images")}
                      className={`px-5 py-2 text-sm font-medium transition ${
                        previewTab === "images"
                          ? "border-b-2 border-blue-600 text-blue-600"
                          : "text-gray-500 hover:text-gray-700"
                      }`}
                    >
                      Imagens ({images.length})
                    </button>
                  </div>

                  {/* Text tab */}
                  {previewTab === "text" && (
                    <>
                      {/* Chunk navigation */}
                      {chunks.length > 1 && (
                        <div className="flex items-center gap-2 border-b border-gray-100 px-5 py-2">
                          <button
                            onClick={() => setSelectedChunkIdx(Math.max(0, selectedChunkIdx - 1))}
                            disabled={selectedChunkIdx === 0}
                            className="rounded px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                          >
                            &larr; Anterior
                          </button>
                          <span className="text-xs text-gray-500">
                            Pagina {chunks[selectedChunkIdx]?.page ?? "?"} ({selectedChunkIdx + 1} de {chunks.length})
                          </span>
                          <button
                            onClick={() => setSelectedChunkIdx(Math.min(chunks.length - 1, selectedChunkIdx + 1))}
                            disabled={selectedChunkIdx >= chunks.length - 1}
                            className="rounded px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                          >
                            Proximo &rarr;
                          </button>
                        </div>
                      )}

                      {/* Chunk content */}
                      <div className="max-h-[60vh] overflow-y-auto p-5">
                        {loadingChunks ? (
                          <p className="text-sm text-gray-400">Carregando conteudo...</p>
                        ) : chunks.length === 0 ? (
                          <p className="text-sm text-gray-400">Nenhum conteudo encontrado.</p>
                        ) : (
                          <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                            {chunks[selectedChunkIdx]?.text}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Images tab */}
                  {previewTab === "images" && (
                    <div className="max-h-[60vh] overflow-y-auto p-5">
                      {loadingChunks ? (
                        <p className="text-sm text-gray-400">Carregando...</p>
                      ) : images.length === 0 ? (
                        <p className="text-sm text-gray-400">Nenhuma imagem extraida deste documento.</p>
                      ) : (
                        <div className="space-y-4">
                          {images.map((img, idx) => (
                            <div key={idx} className="rounded-lg border border-gray-200 overflow-hidden">
                              <img
                                src={`/api/images/${selectedDoc.document_id}/${img.image_path.split("/").pop()}`}
                                alt={img.text || `Imagem ${idx + 1}`}
                                className="w-full object-contain bg-gray-50"
                                style={{ maxHeight: "400px" }}
                              />
                              <div className="p-3 border-t border-gray-100">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs text-gray-500 mb-1">
                                      Pagina {img.page ?? "?"}
                                    </p>
                                    <p className="text-sm text-gray-700">{img.text}</p>
                                  </div>
                                  <button
                                    onClick={() => setConfirmDeleteImg(img)}
                                    className="shrink-0 rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                                    title="Remover imagem"
                                  >
                                    Remover
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={!!confirmDelete}
        title="Excluir documento"
        message={confirmDelete ? `Tem certeza que deseja excluir '${confirmDelete.filename}'? Todos os embeddings e imagens serao removidos permanentemente.` : ""}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      <ConfirmModal
        open={!!confirmDeleteImg}
        title="Remover imagem"
        message="Tem certeza que deseja remover esta imagem? O embedding e descricao serao excluidos."
        confirmLabel="Remover"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={executeDeleteImage}
        onCancel={() => setConfirmDeleteImg(null)}
      />
    </div>
  );
}
