"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import { getImageFilters, setImageFilters, ImageFilter } from "@/lib/api";

const CATEGORY_ICONS: Record<string, string> = {
  mapa: "M9 6.75V15m0 0l3-3m-3 3l-3-3M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25",
  foto: "M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z",
  grafico: "M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z",
  diagrama: "M7.5 14.25v2.25m3-4.5v4.5m3-6.75v6.75m3-9v9M6 20.25h12A2.25 2.25 0 0020.25 18V6A2.25 2.25 0 0018 3.75H6A2.25 2.25 0 003.75 6v12A2.25 2.25 0 006 20.25z",
  tabela: "M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 01-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0112 18.375m9.75-12.75c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0h7.5c.621 0 1.125.504 1.125 1.125M3.375 8.25c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m17.25-3.75h-7.5c-.621 0-1.125.504-1.125 1.125m8.625-1.125c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h7.5m-7.5 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125M12 10.875v-1.5m0 1.5c0 .621-.504 1.125-1.125 1.125M12 10.875c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125M13.125 12h7.5m-7.5 0c-.621 0-1.125.504-1.125 1.125M20.625 12c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125m-17.25 0h7.5M12 14.625v-1.5m0 1.5c0 .621-.504 1.125-1.125 1.125M12 14.625c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125m0 0v.75",
  logo: "M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z",
  assinatura: "M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10",
  carimbo: "M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z M6 6h.008v.008H6V6z",
  captura: "M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25",
  outro: "M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z",
};

export default function ImageFiltersPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [filters, setFilters] = useState<ImageFilter[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/login");
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchFilters();
  }, [isAuthenticated]);

  async function fetchFilters() {
    try {
      setLoading(true);
      const data = await getImageFilters();
      setFilters(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar filtros");
    } finally {
      setLoading(false);
    }
  }

  async function handleToggle(key: string, enabled: boolean) {
    // Optimistic update
    setFilters((prev) =>
      prev.map((f) => (f.key === key ? { ...f, enabled } : f))
    );

    try {
      setSaving(true);
      const updated = await setImageFilters({ [key]: enabled });
      setFilters(updated);
      setSuccess(enabled ? "Categoria habilitada" : "Categoria desabilitada");
      setTimeout(() => setSuccess(""), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar");
      // Revert
      setFilters((prev) =>
        prev.map((f) => (f.key === key ? { ...f, enabled: !enabled } : f))
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleEnableAll() {
    const allFilters: Record<string, boolean> = {};
    filters.forEach((f) => (allFilters[f.key] = true));
    try {
      setSaving(true);
      const updated = await setImageFilters(allFilters);
      setFilters(updated);
      setSuccess("Todas as categorias habilitadas");
      setTimeout(() => setSuccess(""), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  async function handleDisableAll() {
    const allFilters: Record<string, boolean> = {};
    filters.forEach((f) => (allFilters[f.key] = false));
    try {
      setSaving(true);
      const updated = await setImageFilters(allFilters);
      setFilters(updated);
      setSuccess("Todas as categorias desabilitadas");
      setTimeout(() => setSuccess(""), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Carregando...</p>
      </div>
    );
  }

  const enabledCount = filters.filter((f) => f.enabled).length;

  return (
    <div className="mx-auto max-w-3xl">
      {/* Header */}
      <div className="mb-5 rounded-2xl border border-border bg-white p-5 shadow-soft">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Filtro de Imagens</h1>
        <p className="mt-1 text-sm text-muted">
          Selecione quais tipos de imagens devem ser mantidos apos a extracao de documentos.
          Imagens de categorias desabilitadas serao descartadas automaticamente.
        </p>
      </div>

      {/* Status messages */}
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

      {/* Quick actions */}
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-border bg-white p-4 shadow-soft">
        <p className="text-sm text-foreground">
          <span className="font-semibold">{enabledCount}</span> de <span className="font-semibold">{filters.length}</span> categorias habilitadas
        </p>
        <div className="flex gap-2">
          <button
            onClick={handleEnableAll}
            disabled={saving}
            className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-slate-50 disabled:opacity-50"
          >
            Habilitar todas
          </button>
          <button
            onClick={handleDisableAll}
            disabled={saving}
            className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-slate-50 disabled:opacity-50"
          >
            Desabilitar todas
          </button>
        </div>
      </div>

      {/* Filters grid */}
      {loading ? (
        <p className="text-muted">Carregando...</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filters.map((filter) => (
            <label
              key={filter.key}
              className={`flex cursor-pointer items-center gap-4 rounded-2xl border p-4 transition hover:-translate-y-0.5 ${
                filter.enabled
                  ? "border-spark/30 bg-sky-50/50 shadow-soft"
                  : "border-border bg-white opacity-60"
              }`}
            >
              {/* Icon */}
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  filter.enabled ? "bg-sky-100 text-sky-600" : "bg-slate-100 text-muted"
                }`}
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={CATEGORY_ICONS[filter.key] || CATEGORY_ICONS.outro} />
                </svg>
              </div>

              {/* Label */}
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${filter.enabled ? "text-foreground" : "text-muted"}`}>
                  {filter.label}
                </p>
                <p className="text-xs text-muted">{filter.key}</p>
              </div>

              {/* Toggle */}
              <div className="shrink-0">
                <div
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    filter.enabled ? "bg-spark" : "bg-slate-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={filter.enabled}
                    onChange={(e) => handleToggle(filter.key, e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      filter.enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </div>
              </div>
            </label>
          ))}
        </div>
      )}

      {/* Info box */}
      <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
        <div className="flex gap-3">
          <svg className="h-5 w-5 shrink-0 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
          </svg>
          <div className="text-sm text-amber-800">
            <p className="font-medium">Como funciona</p>
            <p className="mt-1 text-amber-700">
              Ao processar um documento, cada imagem extraida e classificada automaticamente pela IA.
              Se a categoria da imagem estiver desabilitada aqui, ela sera descartada e nao aparecera
              nos resultados. Imagens ja indexadas nao sao afetadas — o filtro aplica-se apenas a novos uploads.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
