# Roadmap: OpenRAG Document Platform

## Overview

Plataforma de ingestao e busca inteligente de documentos construida sobre o stack OpenRAG (FastAPI, Next.js, OpenSearch, Docling). O projeto parte da infraestrutura base e autenticacao, avanca pelo pipeline de ingestao de documentos com OCR, passa pela gestao de colecoes, e culmina na busca semantica com respostas contextuais via GPT — entregando ao usuario de negocio a capacidade de encontrar informacoes em documentos variados em segundos.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation** - Infraestrutura Docker, configuracao e autenticacao basica
- [x] **Phase 2: Ingestao** - Pipeline de upload, parsing Docling, OCR e embeddings no OpenSearch
- [x] **Phase 3: Gestao** - Colecoes de documentos, listagem e remocao
- [x] **Phase 4: Busca e AI** - Busca semantica com trechos destacados, filtros, preview e chat GPT

## Phase Details

### Phase 1: Foundation
**Goal**: A plataforma sobe completamente com um comando e usuarios autenticados podem acessar a interface
**Depends on**: Nothing (first phase)
**Requirements**: INFRA-01, INFRA-02, INFRA-03, MGMT-04
**Success Criteria** (what must be TRUE):
  1. Todos os servicos (API, frontend, OpenSearch, workers) sobem com `docker-compose up` sem erros
  2. Configuracao de API keys e portas e feita exclusivamente via arquivo .env sem alteracoes no codigo
  3. Endpoints `/health` de cada servico retornam status 200 e podem ser monitorados
  4. Usuario pode fazer login com email/senha e acessar a plataforma protegida
**Plans**: 2 plans

Plans:
- [x] 01-01-PLAN.md — Docker Compose + servicos base (FastAPI, Next.js, OpenSearch) + frontend skeleton com proxy
- [x] 01-02-PLAN.md — Autenticacao email/senha com JWT cookie + login page + protecao de rotas

### Phase 2: Ingestao
**Goal**: Usuarios podem fazer upload de PDFs e imagens que sao processados automaticamente e indexados para busca
**Depends on**: Phase 1
**Requirements**: INGST-01, INGST-02, INGST-03, INGST-04
**Success Criteria** (what must be TRUE):
  1. Usuario pode arrastar e soltar PDFs na interface ou usar seletor de arquivo para upload
  2. Usuario pode fazer upload de imagens escaneadas que passam por OCR automatico via Docling
  3. Usuario pode enviar multiplos arquivos de uma vez em um unico upload em lote
  4. Usuario pode ver o status de processamento de cada documento (pendente, processando, indexado, erro)
**Plans**: 2 plans

Plans:
- [x] 02-01-PLAN.md — Backend: upload API, docling-serve sidecar, document processing pipeline, embeddings, OpenSearch kNN indexing, task status tracking
- [x] 02-02-PLAN.md — Frontend: drag-and-drop upload UI, typed API client, batch progress polling, upload page with status display

### Phase 3: Gestao
**Goal**: Usuarios podem organizar documentos em colecoes e gerenciar o acervo ingerido
**Depends on**: Phase 2
**Requirements**: MGMT-01, MGMT-02, MGMT-03
**Success Criteria** (what must be TRUE):
  1. Usuario pode criar colecoes nomeadas e mover documentos entre elas
  2. Usuario pode ver lista completa de todos os documentos ingeridos com nome, tipo, colecao e status
  3. Usuario pode deletar um documento e confirmar que seus embeddings foram removidos do OpenSearch
**Plans**: 1 plan

Plans:
- [x] 03-01-PLAN.md — Collection CRUD + document management API + frontend pages (documents table, collections cards, home nav)

### Phase 4: Busca e AI
**Goal**: Usuarios encontram informacoes especificas em documentos via busca semantica e perguntas em linguagem natural
**Depends on**: Phase 3
**Requirements**: SRCH-01, SRCH-02, SRCH-03, SRCH-04
**Success Criteria** (what must be TRUE):
  1. Usuario pode pesquisar por texto e ver resultados com trechos relevantes destacados do documento original
  2. Usuario pode fazer uma pergunta em linguagem natural e receber resposta do GPT com contexto dos documentos
  3. Usuario pode filtrar resultados por tipo de documento, data de upload e colecao
  4. Usuario pode ver o preview do documento original ao lado do trecho encontrado nos resultados
**Plans**: 2 plans

Plans:
- [x] 04-01-PLAN.md — Backend: kNN semantic search API with filters, SSE streaming GPT Q&A endpoint, Next.js proxy SSE fix
- [x] 04-02-PLAN.md — Frontend: search page with highlighting, filters, AI chat tab, document preview panel, home nav card

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation | 2/2 | ✓ Complete | 2026-03-14 |
| 2. Ingestao | 2/2 | ✓ Complete | 2026-03-14 |
| 3. Gestao | 1/1 | ✓ Complete | 2026-03-14 |
| 4. Busca e AI | 2/2 | ✓ Complete | 2026-03-14 |
