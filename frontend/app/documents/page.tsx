"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/auth-context";
import {
  listDocuments,
  deleteDocument,
  moveDocument,
  listCollections,
  DocumentInfo,
  CollectionInfo,
} from "@/lib/api";

export default function DocumentsPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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

  async function handleDelete(doc: DocumentInfo) {
    const confirmed = window.confirm(
      `Tem certeza que deseja excluir '${doc.filename}'? Todos os embeddings serao removidos.`
    );
    if (!confirmed) return;

    try {
      setError(null);
      const result = await deleteDocument(doc.document_id);
      setSuccessMsg(
        `Documento '${doc.filename}' excluido com sucesso (${result.deleted_chunks} chunks removidos).`
      );
      setTimeout(() => setSuccessMsg(null), 5000);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao excluir documento");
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
    if (!collectionId) return "\u2014";
    const coll = collections.find((c) => c.collection_id === collectionId);
    return coll ? coll.name : collectionId;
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

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-500">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <main className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white px-6 py-4">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-sm text-gray-500 hover:text-gray-700"
            >
              &larr; Inicio
            </Link>
          </div>
          <h1 className="mt-2 text-xl font-bold text-gray-900">Documentos</h1>
          <p className="text-sm text-gray-500">
            Gerenciar documentos ingeridos
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-6 py-8">
        {/* Success message */}
        {successMsg && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {successMsg}
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              className="ml-4 text-red-600 hover:text-red-800"
            >
              Fechar
            </button>
          </div>
        )}

        {loading ? (
          <p className="text-gray-500">Carregando documentos...</p>
        ) : documents.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
            <p className="text-gray-500">
              Nenhum documento encontrado. Faca upload na{" "}
              <Link href="/upload" className="text-blue-600 hover:underline">
                pagina de Upload
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <table className="w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Arquivo
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Tipo
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Colecao
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Chunks
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Data
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Acoes
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {documents.map((doc) => (
                  <tr key={doc.document_id}>
                    <td className="whitespace-nowrap px-4 py-3 text-sm font-medium text-gray-900">
                      {doc.filename}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500">
                      {doc.mimetype}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm">
                      <select
                        value={doc.collection || ""}
                        onChange={(e) => handleMove(doc, e.target.value)}
                        className="rounded border border-gray-300 px-2 py-1 text-sm text-gray-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      >
                        <option value="">Sem colecao</option>
                        {collections.map((c) => (
                          <option key={c.collection_id} value={c.collection_id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500">
                      {doc.chunk_count}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500">
                      {formatDate(doc.indexed_time)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm">
                      <button
                        onClick={() => handleDelete(doc)}
                        className="rounded px-3 py-1 text-sm font-medium text-red-600 hover:bg-red-50"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
