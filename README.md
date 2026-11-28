# Sistema Web de Tabela de Vida Ecológica e Análise de Fator-Chave — UniRV

Plataforma Full-Stack desenvolvida para a disciplina **Desenvolvimento de Software para Web** (Faculdade de Engenharia de Software e Computação — Universidade de Rio Verde, **UniRV**), implementando os requisitos **RF001 a RF011** e regras **RN001 a RN025** com base no script oficial `script.sql` e planilha experimental `dados.xlsx`.

## Identificação do Aluno

- **Nome completo:** Guilherme Henrique Ferreira Silva
- **Matrícula UniRV:** 24107SFT029
- **Professor:** Me. Sergio Souza Novak

## Arquitetura e Tecnologias

- **Frontend (`/sistema/tabela-de-vida`):** Angular 22 (`standalone: true`), Angular Signals (`signal()`, `computed()`), `HttpClient` (zero dados mocados) e Leaflet 1.9 com camadas Satélite Esri / OpenStreetMap.
- **Backend (`/sistema/backend`):** NestJS + TypeScript (`strict: true`) + Express, modularizado em classes OO (`DatabaseConnection`, `CatalogoRepository`, `CenarioRepository`, `CatalogoService`, `CenarioService`, `LifeTableMathEngine`, `HealthController`, `CatalogoController`, `CenarioController`, `AnaliseEcologicaController`, `ErrorHandlerMiddleware`, `ApiRouter`, `AppServer`), executando na porta `3000` (`/api`).
- **Banco de Dados (`/sistema/script.sql`):** Script oficial PostgreSQL com **9 tabelas normalizadas**, integridade referencial `ON DELETE CASCADE`, índices e **2 views analíticas** (`vw_resumo_cenarios`, `vw_soma_fases_por_talhao`), com carga inicial de 3 usuários, 4 áreas experimentais da UniRV, 8 culturas, 30 pragas e 3 cenários analíticos reais.

## Requisitos Implementados nesta Entrega (RF001 a RF011)

- **RF001** — Assistente de Configuração (Etapa 1): Catálogo visual das 8 culturas agrícolas via `GET /api/catalogo/culturas`.
- **RF002** — Assistente de Configuração (Etapa 2): Seleção da praga-alvo por cultura (30 pragas) e fases fenológicas sugeridas.
- **RF003** — Assistente de Configuração (Etapa 3): Identificação do cenário, dimensionamento amostral ($T \in [2,50]$, $A \in [1,100]$) e criação com dados experimentais ou planilha zerada (`POST /api/cenarios`).
- **RF004** — Central de Cenários (Aba 0): Lista minimalista em linha única com expansão em acordeão e botão rápido **Abrir Coleta →**.
- **RF005** — Central de Cenários: Busca instantânea, edição inline de metadados (`PUT /api/cenarios/:id`), duplicação transacional (`POST /api/cenarios/:id/duplicar`) e exclusão em cascata protegendo o último cenário (`DELETE /api/cenarios/:id`).
- **RF006** — Coleta & Amostras (Aba 1): Gestão dinâmica de fases (`cenario_fases`), talhões e matriz editável por ponto amostral (`PATCH /api/cenarios/:id/talhoes/:num/contagem`).
- **RF007** — Georreferenciamento Leaflet 1.9 nas 4 Áreas Experimentais da UniRV (Faz. Fontes do Saber, CTC Comigo, Ensaios a Campo Área 1 e Área 2).
- **RF008** — Realocação espacial de talhão por clique no mapa (`POST /api/cenarios/:id/talhoes/:num/mover-regiao`) e edição fina de coordenadas GPS (lat/lng).
- **RF009** — Importação de matrizes por colagem ou upload de arquivo `.csv` / `.tsv` / `.xlsx` (leitor próprio, sem dependências, reconhece o leiaute do `dados.xlsx` e permite escolher a aba) nos modos substituir, acrescentar ou talhão único (`ImportarModalComponent`, `planilha-import.ts`).
- **RF010** — Tabela de Vida Ecológica por Talhão (Aba 2): $L_x, d_x, l_x, 100q_x, 100r_x$ (com alternância para referência estática da planilha `dados.xlsx`), $S_x, k_x$ e Tabela Padronizada Base 1.000.
- **RF011** — Tabela de Vida Média dos Talhões (Base 1.000 com DP e EP) & Mortalidade Indispensável ($MI_x$ e $\%MI_x$) (Aba 3).

## Como Executar

### Via Scripts Shell (`/sistema`)

```bash
cd sistema
./start-backend.sh
# em outro terminal:
./start-frontend.sh
```

Ou pela raiz do repositório via npm:

```bash
npm run install:all
npm run start:backend
npm run start:frontend
```

> Configure as variáveis `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` e `PGDATABASE` em `sistema/backend/.env` para apontar para seu servidor PostgreSQL local. Caso não haja instância PostgreSQL ativa na porta `5432`, o backend utiliza automaticamente o motor PostgreSQL embarcado PGlite executando o mesmo `sistema/script.sql`.

- Frontend Angular: `http://localhost:4200`
- Backend NestJS REST: `http://localhost:3000/api` (`GET /api/health`)

## Testes e Build

```bash
npm run build
npm test
```
