"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import ConfirmModal from "@/components/confirm-modal";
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

  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);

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
    setConfirmDelete({ id, name });
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    const { id, name } = confirmDelete;
    setConfirmDelete(null);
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
        <p className="text-muted">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
          <button onClick={() => setError("")} className="ml-2 font-bold">&times;</button>
        </div>
      )}
      {success && (
        <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          {success}
        </div>
      )}

      <div className="mb-5 flex items-center justify-between rounded-2xl border border-border bg-white p-5 shadow-soft">
        <div>
          <h2 className="font-heading text-2xl font-semibold text-foreground">Provedores de LLM</h2>
          <p className="mt-1 text-sm text-muted">Gerencie provedores de modelos de linguagem</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="rounded-xl bg-foreground px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
        >
          {showForm ? "Cancelar" : "+ Adicionar"}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="mb-6 rounded-2xl border border-border bg-white p-6 shadow-soft">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-muted">Nome</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Ex: OpenAI Producao"
                className="w-full rounded-xl border border-border px-3 py-2 text-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-muted">Tipo</label>
              <select
                value={formType}
                onChange={(e) => {
                  setFormType(e.target.value);
                  setFormModel("");
                }}
                className="w-full rounded-xl border border-border px-3 py-2 text-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                required
              >
                <option value="">Selecione...</option>
                {Object.entries(providerTypes).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-muted">API Key</label>
              <input
                type="password"
                value={formKey}
                onChange={(e) => setFormKey(e.target.value)}
                placeholder="sk-..."
                className="w-full rounded-xl border border-border px-3 py-2 text-sm font-mono focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.2em] text-muted">Modelo Padrao</label>
              <input
                type="text"
                value={formModel}
                onChange={(e) => setFormModel(e.target.value)}
                placeholder="Ex: gpt-4o-mini"
                list="model-suggestions"
                className="w-full rounded-xl border border-border px-3 py-2 text-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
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
              className="rounded-xl bg-foreground px-6 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
            >
              Salvar Provider
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-muted">Carregando...</p>
      ) : providers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white p-10 text-center shadow-soft">
          <p className="text-muted">Nenhum provider cadastrado.</p>
          <p className="mt-1 text-sm text-muted">
            Adicione provedores como OpenAI, Gemini ou Claude para usar nos servicos.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {providers.map((p) => (
            <div
              key={p.provider_id}
              className="flex items-center justify-between rounded-2xl border border-border bg-white p-5 shadow-soft"
            >
              <div className="flex items-center gap-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <ProviderIcon type={p.provider_type} />
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">{p.name}</h3>
                  <p className="text-sm text-muted">
                    {providerTypes[p.provider_type] || p.provider_type}
                    {p.default_model && <span className="ml-2 text-muted">({p.default_model})</span>}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-mono text-muted">
                  {p.api_key}
                </span>
                <button
                  onClick={() => handleDelete(p.provider_id, p.name)}
                  className="rounded-xl border border-rose-200 px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50"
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
        title="Excluir provider"
        message={confirmDelete ? `Tem certeza que deseja excluir o provider "${confirmDelete.name}"?` : ""}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

function ProviderIcon({ type }: { type: string }) {
  const letter = type === "openai" ? "O" : type === "google" ? "G" : type === "anthropic" ? "A" : "L";
  return <span className="text-sm font-bold">{letter}</span>;
}
