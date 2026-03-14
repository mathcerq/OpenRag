# OpenRAG Document Platform

## What This Is

Plataforma de ingestao e busca inteligente de documentos para usuarios de negocio (advogados, administradores, tecnicos). Permite upload de PDFs e imagens (incluindo documentos escaneados via OCR), processamento automatico com chunking e embeddings, e busca semantica com trechos relevantes destacados — tudo alimentado por AI. Baseada no stack do OpenRAG (FastAPI, Next.js, Docling, OpenSearch).

## Core Value

Usuarios de negocio encontram informacoes especificas em grandes volumes de documentos variados (contratos, manuais, escaneados) em segundos, com trechos relevantes destacados e respostas contextuais via AI.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Upload de documentos PDF e imagens via interface web
- [ ] Pipeline de ingestao com parsing inteligente (Docling) e OCR para documentos escaneados
- [ ] Chunking e geracao de embeddings armazenados no OpenSearch
- [ ] Frontend de busca com resultados mostrando trechos relevantes dos documentos
- [ ] Chat com AI (OpenAI GPT) para perguntas sobre o conteudo dos documentos
- [ ] Suporte a tipos variados de documentos: contratos juridicos, relatorios tecnicos, manuais, documentos escaneados
- [ ] Deploy completo via Docker Compose (on-premise)
- [ ] Gestao de colecoes/indices de documentos

### Out of Scope

- Suporte a multiplos LLM providers — apenas OpenAI GPT por agora
- Mobile app — web-first
- Edicao de documentos — plataforma e somente leitura e busca
- Autenticacao avancada (SSO/SAML) — auth basica suficiente para v1
- Deploy em cloud/Kubernetes — foco em Docker local on-premise

## Context

- Projeto baseado no OpenRAG (github.com/langflow-ai/openrag) como referencia de arquitetura e stack
- Repositorio de referencia clonado em `_reference/` com stack: FastAPI (Python), Next.js (TypeScript), OpenSearch, Docling, Langflow
- Usuarios-alvo sao profissionais de negocio que nao tem experiencia tecnica — interface deve ser intuitiva
- Documentos incluem materiais escaneados que precisam de OCR robusto (Docling)
- Volume inicial nao definido, mas deve suportar crescimento progressivo

## Constraints

- **Tech Stack**: Basear-se no stack OpenRAG (FastAPI + Next.js + OpenSearch + Docling) — aproveitar arquitetura validada
- **LLM**: OpenAI GPT via API — requer API key configuravel
- **Deploy**: Docker Compose on-premise — sem dependencia de servicos cloud
- **Referencia**: Codigo do OpenRAG em `_reference/` como guia, nao como fork direto

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Usar stack OpenRAG como base | Arquitetura validada com 2.5k stars, stack moderno e componentes integrados | — Pending |
| OpenAI GPT como LLM | Escolha do usuario, melhor qualidade de respostas em portugues | — Pending |
| Docker Compose on-premise | Requisito de deploy local, sem dependencia de cloud | — Pending |
| Docling para OCR/parsing | Componente core do OpenRAG, suporte robusto a documentos variados | — Pending |

---
*Last updated: 2026-03-14 after initialization*
