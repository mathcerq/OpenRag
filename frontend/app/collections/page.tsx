"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import ConfirmModal from "@/components/confirm-modal";
import {
  listCollections,
  createCollection,
  deleteCollection,
  CollectionInfo,
} from "@/lib/api";

export default function CollectionsPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<CollectionInfo | null>(null);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  const fetchCollections = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const colls = await listCollections();
      setCollections(colls);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar colecoes"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchCollections();
    }
  }, [isAuthenticated, fetchCollections]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;

    try {
      setCreating(true);
      setError(null);
      await createCollection(newName.trim());
      setNewName("");
      await fetchCollections();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar colecao");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(coll: CollectionInfo) {
    setConfirmDelete(coll);
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    const coll = confirmDelete;
    setConfirmDelete(null);
    try {
      setError(null);
      await deleteCollection(coll.collection_id);
      await fetchCollections();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao excluir colecao"
      );
    }
  }

  function formatDate(timestamp: number): string {
    try {
      return new Date(timestamp * 1000).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
    } catch {
      return String(timestamp);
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
    <div className="px-6 py-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-gray-900">Colecoes</h1>
          <p className="text-sm text-gray-500">
            Organize seus documentos em colecoes
          </p>
        </div>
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

        {/* Create form */}
        <form
          onSubmit={handleCreate}
          className="mb-8 flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome da colecao"
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={!newName.trim() || creating}
            className="rounded-lg bg-purple-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? "Criando..." : "Criar"}
          </button>
        </form>

        {/* Collections grid */}
        {loading ? (
          <p className="text-gray-500">Carregando colecoes...</p>
        ) : collections.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
            <p className="text-gray-500">
              Nenhuma colecao criada. Use o formulario acima para criar uma.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {collections.map((coll) => (
              <div
                key={coll.collection_id}
                className="flex flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-base font-semibold text-gray-900">
                  {coll.name}
                </h3>
                <p className="mt-1 text-xs text-gray-400">
                  Criada em {formatDate(coll.created_at)}
                </p>
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={() => handleDelete(coll)}
                    className="text-sm font-medium text-red-600 hover:text-red-800"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!confirmDelete}
        title="Excluir colecao"
        message={confirmDelete ? `Tem certeza que deseja excluir a colecao '${confirmDelete.name}'? Os documentos serao desvinculados.` : ""}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
