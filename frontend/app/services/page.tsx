"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/auth-context";
import {
  LLMProvider,
  ServiceMappingEntry,
  listProviders,
  getMappings,
  setMapping,
} from "@/lib/api";

const SERVICE_ICONS: Record<string, { icon: string; color: string; bg: string }> = {
  classify: { icon: "C", color: "text-orange-600", bg: "bg-orange-50" },
  embed: { icon: "V", color: "text-cyan-600", bg: "bg-cyan-50" },
  chat: { icon: "Q", color: "text-violet-600", bg: "bg-violet-50" },
};

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  openai: ["gpt-4o", "gpt-4o-mini", "text-embedding-3-small", "text-embedding-3-large"],
  google: ["gemini-2.0-flash", "gemini-1.5-pro", "text-embedding-004"],
  anthropic: ["claude-sonnet-4-20250514", "claude-haiku-4-20250414"],
  ollama: ["llama3", "mistral", "nomic-embed-text"],
};

export default function ServicesPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [mappings, setMappings] = useState<ServiceMappingEntry[]>([]);
  const [providers, setProviders] = useState<LLMProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Edit state per service
  const [editing, setEditing] = useState<string | null>(null);
  const [editProviderId, setEditProviderId] = useState<string>("");
  const [editModel, setEditModel] = useState("");

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/login");
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchData();
  }, [isAuthenticated]);

  async function fetchData() {
    setLoading(true);
    try {
      const [m, p] = await Promise.all([getMappings(), listProviders()]);
      setMappings(m);
      setProviders(p);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  }

  function startEdit(entry: ServiceMappingEntry) {
    setEditing(entry.service);
    setEditProviderId(entry.provider?.provider_id || "");
    setEditModel(entry.model || "");
  }

  async function handleSave(service: string) {
    setError("");
    try {
      const result = await setMapping({
        service,
        provider_id: editProviderId || null,
        model: editModel,
      });
      setMappings(result);
      setEditing(null);
      setSuccess("Mapeamento atualizado");
      setTimeout(() => setSuccess(""), 3000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao salvar");
    }
  }

  const selectedProviderType = providers.find((p) => p.provider_id === editProviderId)?.provider_type || "";

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-500">Carregando...</p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div>
            <Link href="/" className="text-xl font-bold text-gray-900 hover:text-blue-600">
              OpenRAG
            </Link>
            <p className="text-sm text-gray-500">Servicos &mdash; Mapeamento de LLM</p>
          </div>
          <Link
            href="/settings"
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Gerenciar Providers
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-6 py-8">
        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
            <button onClick={() => setError("")} className="ml-2 font-bold">&times;</button>
          </div>
        )}
        {success && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {success}
          </div>
        )}

        <div className="mb-6">
          <h2 className="text-lg font-semibold text-gray-800">Mapeamento de Servicos</h2>
          <p className="mt-1 text-sm text-gray-500">
            Defina qual provedor de LLM sera usado em cada funcionalidade do sistema.
          </p>
        </div>

        {providers.length === 0 && !loading && (
          <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
            Nenhum provider cadastrado.{" "}
            <Link href="/settings" className="font-semibold underline">
              Adicione um provider primeiro.
            </Link>
          </div>
        )}

        {loading ? (
          <p className="text-gray-500">Carregando...</p>
        ) : (
          <div className="space-y-4">
            {mappings.map((entry) => {
              const style = SERVICE_ICONS[entry.service] || { icon: "?", color: "text-gray-600", bg: "bg-gray-50" };
              const isEditing = editing === entry.service;

              return (
                <div
                  key={entry.service}
                  className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-4">
                      <div className={`flex h-12 w-12 items-center justify-center rounded-lg ${style.bg} ${style.color}`}>
                        <span className="text-lg font-bold">{style.icon}</span>
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-gray-900">{entry.service_label}</h3>
                        {!isEditing && (
                          entry.provider ? (
                            <p className="text-sm text-gray-500">
                              {entry.provider.name}
                              {entry.model && (
                                <span className="ml-2 rounded bg-gray-100 px-2 py-0.5 text-xs font-mono">
                                  {entry.model}
                                </span>
                              )}
                            </p>
                          ) : (
                            <p className="text-sm text-gray-400 italic">Nao configurado</p>
                          )
                        )}
                      </div>
                    </div>
                    {!isEditing && (
                      <button
                        onClick={() => startEdit(entry)}
                        className="rounded-lg border border-gray-300 px-4 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        Configurar
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50/50 p-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-sm font-medium text-gray-700">
                            Provider
                          </label>
                          <select
                            value={editProviderId}
                            onChange={(e) => {
                              setEditProviderId(e.target.value);
                              setEditModel("");
                            }}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                          >
                            <option value="">Nenhum (desativado)</option>
                            {providers.map((p) => (
                              <option key={p.provider_id} value={p.provider_id}>
                                {p.name} ({p.provider_type})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-sm font-medium text-gray-700">
                            Modelo
                          </label>
                          <input
                            type="text"
                            value={editModel}
                            onChange={(e) => setEditModel(e.target.value)}
                            placeholder="Ex: gpt-4o-mini"
                            list={`model-${entry.service}`}
                            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                          />
                          <datalist id={`model-${entry.service}`}>
                            {(MODEL_SUGGESTIONS[selectedProviderType] || []).map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        </div>
                      </div>
                      <div className="mt-4 flex gap-2">
                        <button
                          onClick={() => handleSave(entry.service)}
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                        >
                          Salvar
                        </button>
                        <button
                          onClick={() => setEditing(null)}
                          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
