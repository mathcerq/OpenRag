"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useAuth } from "@/contexts/auth-context";
import {
  getKnowledgeGraph,
  listCollections,
  type GraphData,
  type GraphNode,
  type CollectionInfo,
} from "@/lib/api";

const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), {
  ssr: false,
});

const ENTITY_COLORS: Record<string, string> = {
  document: "#0f172a",
  pessoa: "#f59e0b",
  organizacao: "#3b82f6",
  municipio: "#10b981",
  legislacao: "#ef4444",
  servico: "#8b5cf6",
  local: "#14b8a6",
  data_evento: "#f97316",
};

const ENTITY_LABELS: Record<string, string> = {
  document: "Documento",
  pessoa: "Pessoa",
  organizacao: "Organizacao",
  municipio: "Municipio",
  legislacao: "Legislacao",
  servico: "Servico",
  local: "Local",
  data_evento: "Data/Evento",
};

export default function GrafoPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const graphRef = useRef<any>(null);

  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], links: [] });
  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [filterCollection, setFilterCollection] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [highlightFilter, setHighlightFilter] = useState<"all" | "documents" | "entities" | "connections">("all");

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (isAuthenticated) {
      listCollections().then(setCollections).catch(() => {});
    }
  }, [isAuthenticated]);

  const fetchGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getKnowledgeGraph(filterCollection || null);
      setGraphData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar grafo");
    } finally {
      setLoading(false);
    }
  }, [filterCollection]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchGraph();
    }
  }, [isAuthenticated, fetchGraph]);

  // Responsive dimensions
  useEffect(() => {
    function handleResize() {
      const container = document.getElementById("graph-container");
      if (container) {
        setDimensions({
          width: container.clientWidth,
          height: Math.max(500, window.innerHeight - 280),
        });
      }
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Zoom to fit after data loads
  useEffect(() => {
    if (graphData.nodes.length > 0 && graphRef.current) {
      setTimeout(() => {
        graphRef.current?.zoomToFit(400, 60);
      }, 500);
    }
  }, [graphData]);

  const handleNodeClick = useCallback((node: any) => {
    setSelectedNode(node as GraphNode);
    if (graphRef.current) {
      graphRef.current.centerAt(node.x, node.y, 300);
      graphRef.current.zoom(2, 300);
    }
  }, []);

  const paintNode = useCallback((node: any, ctx: CanvasRenderingContext2D) => {
    const isDoc = node.group === "document";
    const radius = isDoc ? 8 : 5;
    const color = ENTITY_COLORS[node.group] || "#94a3b8";
    const isSelected = selectedNode?.id === node.id;

    // Determine if node is dimmed by filter
    const isDimmed =
      (highlightFilter === "documents" && !isDoc) ||
      (highlightFilter === "entities" && isDoc);
    const alpha = isDimmed ? 0.15 : 1;

    ctx.globalAlpha = alpha;

    // Glow for selected
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 4, 0, 2 * Math.PI);
      ctx.fillStyle = `${color}33`;
      ctx.fill();
    }

    // Node circle
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();

    if (isDoc) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Label (hide if dimmed)
    if (!isDimmed) {
      const label = node.label || "";
      const fontSize = isDoc ? 4 : 3;
      ctx.font = `${isDoc ? "bold " : ""}${fontSize}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#0f172a";
      ctx.fillText(label.slice(0, 30), node.x, node.y + radius + 2);
    }

    ctx.globalAlpha = 1;
  }, [selectedNode, highlightFilter]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Carregando...</p>
      </div>
    );
  }
  if (!isAuthenticated) return null;

  const stats = {
    documents: graphData.nodes.filter((n) => n.group === "document").length,
    entities: graphData.nodes.filter((n) => n.group !== "document").length,
    connections: graphData.links.length,
  };

  return (
    <div className="mx-auto max-w-7xl">
      {/* Header */}
      <div className="mb-5 flex items-center justify-between rounded-2xl border border-border bg-white p-5 shadow-soft">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">
            Grafo de Conhecimento
          </h1>
          <p className="mt-1 text-sm text-muted">
            Visualize entidades e relacoes entre seus documentos
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={filterCollection}
            onChange={(e) => setFilterCollection(e.target.value)}
            className="rounded-xl border border-border px-3 py-2 text-sm focus:border-ring focus:outline-none"
          >
            <option value="">Todas as colecoes</option>
            {collections.map((c) => (
              <option key={c.collection_id} value={c.collection_id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Stats toggle buttons */}
      <div className="mb-4 flex gap-3">
        <button
          onClick={() => setHighlightFilter(highlightFilter === "documents" ? "all" : "documents")}
          className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
            highlightFilter === "documents"
              ? "border-foreground bg-foreground text-white shadow-md"
              : "border-border bg-white shadow-sm"
          }`}
        >
          <div className={`h-3 w-3 rounded-full ${highlightFilter === "documents" ? "bg-white" : ""}`} style={highlightFilter !== "documents" ? { backgroundColor: ENTITY_COLORS.document } : {}} />
          <span className="text-sm font-medium">{stats.documents}</span>
          <span className={`text-xs ${highlightFilter === "documents" ? "text-white/70" : "text-muted"}`}>documentos</span>
        </button>
        <button
          onClick={() => setHighlightFilter(highlightFilter === "entities" ? "all" : "entities")}
          className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
            highlightFilter === "entities"
              ? "border-spark bg-spark text-white shadow-md"
              : "border-border bg-white shadow-sm"
          }`}
        >
          <div className={`h-3 w-3 rounded-full ${highlightFilter === "entities" ? "bg-white" : "bg-spark"}`} />
          <span className="text-sm font-medium">{stats.entities}</span>
          <span className={`text-xs ${highlightFilter === "entities" ? "text-white/70" : "text-muted"}`}>entidades</span>
        </button>
        <button
          onClick={() => setHighlightFilter(highlightFilter === "connections" ? "all" : "connections")}
          className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
            highlightFilter === "connections"
              ? "border-indigo-500 bg-indigo-500 text-white shadow-md"
              : "border-border bg-white shadow-sm"
          }`}
        >
          <svg className={`h-3.5 w-3.5 ${highlightFilter === "connections" ? "text-white" : "text-muted"}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m9.86-2.06a4.5 4.5 0 00-1.242-7.244l-4.5-4.5a4.5 4.5 0 00-6.364 6.364L4.34 8.374" />
          </svg>
          <span className="text-sm font-medium">{stats.connections}</span>
          <span className={`text-xs ${highlightFilter === "connections" ? "text-white/70" : "text-muted"}`}>conexoes</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        {/* Graph */}
        <div className="lg:col-span-3">
          <div
            id="graph-container"
            className="overflow-hidden rounded-2xl border border-border bg-white shadow-soft"
          >
            {loading ? (
              <div className="flex items-center justify-center" style={{ height: dimensions.height }}>
                <p className="text-sm text-muted">Carregando grafo...</p>
              </div>
            ) : graphData.nodes.length === 0 ? (
              <div className="flex items-center justify-center" style={{ height: dimensions.height }}>
                <div className="text-center">
                  <p className="text-sm text-muted">Nenhuma entidade encontrada.</p>
                  <p className="mt-1 text-xs text-muted">
                    Faca upload de documentos para gerar o grafo de conhecimento.
                  </p>
                </div>
              </div>
            ) : (
              <ForceGraph2D
                ref={graphRef}
                graphData={graphData}
                width={dimensions.width}
                height={dimensions.height}
                nodeCanvasObject={paintNode}
                nodePointerAreaPaint={(node: any, color: string, ctx: CanvasRenderingContext2D) => {
                  const r = node.group === "document" ? 8 : 5;
                  ctx.beginPath();
                  ctx.arc(node.x, node.y, r + 4, 0, 2 * Math.PI);
                  ctx.fillStyle = color;
                  ctx.fill();
                }}
                onNodeClick={handleNodeClick}
                linkColor={() => highlightFilter === "connections" ? "#6366f1" : "#e2e8f0"}
                linkWidth={highlightFilter === "connections" ? 2 : 1}
                linkDirectionalParticles={0}
                cooldownTicks={100}
                d3AlphaDecay={0.02}
                d3VelocityDecay={0.3}
                backgroundColor="#ffffff"
              />
            )}
          </div>
        </div>

        {/* Legend + Detail panel */}
        <div className="space-y-4">
          {/* Legend */}
          <div className="rounded-2xl border border-border bg-white p-4 shadow-soft">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-muted">
              Legenda
            </h3>
            <div className="space-y-2">
              {Object.entries(ENTITY_LABELS).map(([key, label]) => (
                <div key={key} className="flex items-center gap-2">
                  <div
                    className={`h-3 w-3 rounded-full ${key === "document" ? "" : ""}`}
                    style={{ backgroundColor: ENTITY_COLORS[key] }}
                  />
                  <span className="text-xs text-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Selected node detail */}
          {selectedNode && (
            <div className="rounded-2xl border border-border bg-white p-4 shadow-soft">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">
                  Detalhes
                </h3>
                <button
                  onClick={() => setSelectedNode(null)}
                  className="text-muted hover:text-foreground"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <div
                className="mb-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
                style={{ backgroundColor: ENTITY_COLORS[selectedNode.group] || "#94a3b8" }}
              >
                {ENTITY_LABELS[selectedNode.group] || selectedNode.group}
              </div>
              <p className="text-sm font-medium text-foreground">
                {selectedNode.group === "document"
                  ? selectedNode.full_filename || selectedNode.label
                  : selectedNode.label}
              </p>
              {selectedNode.collection && (
                <p className="mt-1 text-xs text-muted">
                  Colecao: {selectedNode.collection}
                </p>
              )}
              {/* Show connections */}
              <div className="mt-3 border-t border-border pt-2">
                <p className="mb-1 text-xs text-muted">
                  Conexoes: {graphData.links.filter(
                    (l) =>
                      (typeof l.source === "string" ? l.source : (l.source as any)?.id) === selectedNode.id ||
                      (typeof l.target === "string" ? l.target : (l.target as any)?.id) === selectedNode.id
                  ).length}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
