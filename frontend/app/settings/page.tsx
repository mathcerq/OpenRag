"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/auth-context";
import {
  LLMProvider,
  listProviders,
  createProvider,
  deleteProvider,
  getProviderTypes,
} from "@/lib/api";

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  openai: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "text-embedding-3-small", "text-embedding-3-large"],
  google: ["gemini-2.0-flash", "gemini-1.5-pro", "text-embedding-004"],
  anthropic: ["claude-sonnet-4-20250514", "claude-haiku-4-20250414"],
  ollama: ["llama3", "mistral", "nomic-embed-text"],
};

export default function SettingsPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [providers, setProviders] = useState<LLMProvider[]>([]);
  const [providerTypes, setProviderTypes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState("");
  const [formKey, setFormKey] = useState("");
  const [formModel, setFormModel] = useState("");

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
      const [p, types] = await Promise.all([listProviders(), getProviderTypes()]);
      setProviders(p);
      setProviderTypes(types);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao carregar providers");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await createProvider({
        name: formName,
        provider_type: formType,
        api_key: formKey,
        default_model: formModel,
      });
      setSuccess("Provider adicionado com sucesso");
      setShowForm(false);
      setFormName("");
      setFormType("");
      setFormKey("");
      setFormModel("");
      fetchData();
      setTimeout(() => setSuccess(""), 3000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao criar provider");
    }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Excluir provider "${name}"? Mapeamentos associados serao removidos.`)) return;
    try {
      await deleteProvider(id);
      setSuccess(`Provider "${name}" removido`);
      fetchData();
      setTimeout(() => setSuccess(""), 3000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erro ao excluir");
    }
  }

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
            <p className="text-sm text-gray-500">Configuracoes &mdash; Provedores LLM</p>
          </div>
          <Link
            href="/services"
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Mapeamento de Servicos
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

        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-800">Provedores de LLM</h2>
          <button
            onClick={() => setShowForm(!showForm)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {showForm ? "Cancelar" : "+ Adicionar Provider"}
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleCreate} className="mb-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Nome</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ex: OpenAI Producao"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Tipo</label>
                <select
                  value={formType}
                  onChange={(e) => {
                    setFormType(e.target.value);
                    setFormModel("");
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  required
                >
                  <option value="">Selecione...</option>
                  {Object.entries(providerTypes).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">API Key</label>
                <input
                  type="password"
                  value={formKey}
                  onChange={(e) => setFormKey(e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Modelo Padrao</label>
                <input
                  type="text"
                  value={formModel}
                  onChange={(e) => setFormModel(e.target.value)}
                  placeholder="Ex: gpt-4o-mini"
                  list="model-suggestions"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
                <datalist id="model-suggestions">
                  {(MODEL_SUGGESTIONS[formType] || []).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-6 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Salvar Provider
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p className="text-gray-500">Carregando...</p>
        ) : providers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
            <p className="text-gray-500">Nenhum provider cadastrado.</p>
            <p className="mt-1 text-sm text-gray-400">
              Adicione provedores como OpenAI, Gemini ou Claude para usar nos servicos.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {providers.map((p) => (
              <div
                key={p.provider_id}
                className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <ProviderIcon type={p.provider_type} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">{p.name}</h3>
                    <p className="text-sm text-gray-500">
                      {providerTypes[p.provider_type] || p.provider_type}
                      {p.default_model && <span className="ml-2 text-gray-400">({p.default_model})</span>}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-mono text-gray-500">
                    {p.api_key}
                  </span>
                  <button
                    onClick={() => handleDelete(p.provider_id, p.name)}
                    className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function ProviderIcon({ type }: { type: string }) {
  const letter = type === "openai" ? "O" : type === "google" ? "G" : type === "anthropic" ? "A" : "L";
  return <span className="text-sm font-bold">{letter}</span>;
}
