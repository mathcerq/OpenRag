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
        <p className="text-muted">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="mx-auto max-w-5xl">
      {/* Page header */}
      <div className="mb-5 rounded-2xl border border-border bg-white p-5 shadow-soft">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Colecoes</h1>
        <p className="mt-1 text-sm text-muted">
          Organize seus documentos em colecoes
        </p>
      </div>

      {/* Error message */}
      {error && (
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="ml-4 text-rose-600 hover:text-rose-800"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Create form */}
      <form
        onSubmit={handleCreate}
        className="mb-6 flex items-center gap-3 rounded-2xl border border-border bg-white p-5 shadow-soft"
      >
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nome da colecao"
          className="flex-1 rounded-xl border border-border px-4 py-2 text-sm text-foreground placeholder-muted focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
        />
        <button
          type="submit"
          disabled={!newName.trim() || creating}
          className="rounded-xl bg-foreground px-5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {creating ? "Criando..." : "Criar"}
        </button>
      </form>

      {/* Collections grid */}
      {loading ? (
        <p className="text-muted">Carregando colecoes...</p>
      ) : collections.length === 0 ? (
        <div className="rounded-2xl border border-border bg-white p-8 text-center shadow-soft">
          <p className="text-muted">
            Nenhuma colecao criada. Use o formulario acima para criar uma.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {collections.map((coll) => (
            <div
              key={coll.collection_id}
              className="flex flex-col rounded-2xl border border-border bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <h3 className="text-base font-semibold text-foreground">
                {coll.name}
              </h3>
              <p className="mt-1 text-xs text-muted">
                Criada em {formatDate(coll.created_at)}
              </p>
              <div className="mt-4 flex justify-end">
                <button
                  onClick={() => handleDelete(coll)}
                  className="text-sm font-medium text-rose-600 hover:text-rose-800"
                >
                  Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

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
