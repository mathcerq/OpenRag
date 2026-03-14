# Requirements: OpenRAG Document Platform

**Defined:** 2026-03-14
**Core Value:** Usuarios de negocio encontram informacoes especificas em grandes volumes de documentos variados em segundos, com trechos relevantes destacados e respostas contextuais via AI.

## v1 Requirements

### Ingestao

- [x] **INGST-01**: Usuario pode fazer upload de PDFs via drag-and-drop ou seletor de arquivo
- [x] **INGST-02**: Usuario pode fazer upload de imagens com OCR automatico via Docling
- [x] **INGST-03**: Usuario pode enviar multiplos arquivos de uma vez (upload em lote)
- [x] **INGST-04**: Usuario pode visualizar status do pipeline de processamento de cada documento

### Busca

- [x] **SRCH-01**: Usuario pode pesquisar documentos e ver trechos relevantes destacados
- [x] **SRCH-02**: Usuario pode fazer perguntas em linguagem natural e receber respostas do GPT com contexto dos documentos
- [x] **SRCH-03**: Usuario pode filtrar resultados por tipo de documento, data e colecao
- [x] **SRCH-04**: Usuario pode visualizar preview do documento original ao lado do trecho encontrado

### Gestao

- [x] **MGMT-01**: Usuario pode criar e gerenciar colecoes de documentos
- [x] **MGMT-02**: Usuario pode ver lista de todos os documentos ingeridos com status
- [x] **MGMT-03**: Usuario pode deletar documentos e seus embeddings
- [x] **MGMT-04**: Usuario pode fazer login com email/senha para acessar a plataforma

### Infraestrutura

- [x] **INFRA-01**: Todos os servicos sobem com um unico docker-compose up
- [x] **INFRA-02**: Configuracao de API keys, portas e parametros via arquivo .env
- [x] **INFRA-03**: Endpoints de health check para cada servico

## v2 Requirements

### Busca Avancada

- **SRCH-05**: Usuario pode salvar buscas frequentes como favoritos
- **SRCH-06**: Usuario pode exportar resultados de busca (PDF/CSV)

### Gestao Avancada

- **MGMT-05**: Admin pode gerenciar usuarios e permissoes (RBAC)
- **MGMT-06**: Log de auditoria de acessos e buscas

### Integracao

- **INTG-01**: API REST publica com documentacao OpenAPI
- **INTG-02**: Suporte a multiplos LLM providers (Claude, Ollama)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Mobile app | Web-first, foco em desktop para usuarios corporativos |
| Edicao de documentos | Plataforma somente leitura e busca |
| SSO/SAML | Auth basica suficiente para v1 |
| Deploy cloud/Kubernetes | Foco em Docker Compose on-premise |
| Suporte a video/audio | Complexidade de processamento, foco em PDF e imagens |
| Real-time collaboration | Nao e um editor colaborativo |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| INFRA-01 | Phase 1 | Complete |
| INFRA-02 | Phase 1 | Complete |
| INFRA-03 | Phase 1 | Complete |
| MGMT-04 | Phase 1 | Complete |
| INGST-01 | Phase 2 | Complete |
| INGST-02 | Phase 2 | Complete |
| INGST-03 | Phase 2 | Complete |
| INGST-04 | Phase 2 | Complete |
| MGMT-01 | Phase 3 | Complete |
| MGMT-02 | Phase 3 | Complete |
| MGMT-03 | Phase 3 | Complete |
| SRCH-01 | Phase 4 | Complete |
| SRCH-02 | Phase 4 | Complete |
| SRCH-03 | Phase 4 | Complete |
| SRCH-04 | Phase 4 | Complete |

**Coverage:**
- v1 requirements: 15 total
- Mapped to phases: 15
- Unmapped: 0

---
*Requirements defined: 2026-03-14*
*Last updated: 2026-03-14 after Phase 4 completion*
