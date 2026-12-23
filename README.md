# As Crônicas de Beladona — Sanguis & Shadow

> **Mesa virtual (VTT) e gerenciador de crônica vampírica** — frontend **React 19**, API **Node/Express**, persistência e autenticação no **Supabase** e deploy serverless na **Vercel**.

[![Aplicação Online](https://img.shields.io/badge/Demo-Vercel-000000?style=flat-square&logo=vercel)](https://site-vampiro-a-mascara.vercel.app)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5%2F7-3178c6?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![Express](https://img.shields.io/badge/Express-4-303030?style=flat-square&logo=express)](https://expressjs.com)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%7C%20DB%20%7C%20Storage-3ecf8e?style=flat-square&logo=supabase)](https://supabase.com)
[![CI](https://github.com/Jamilinha29/Site-Vampiro-a-Mascara/actions/workflows/ci.yml/badge.svg)](https://github.com/Jamilinha29/Site-Vampiro-a-Mascara/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

**Aplicação publicada:** [site-vampiro-a-mascara.vercel.app](https://site-vampiro-a-mascara.vercel.app)

---

## Sobre o projeto

**As Crônicas de Beladona** resolve a dispersão típica de campanhas de RPG de mesa — planilhas soltas, anotações isoladas e controle manual de sessão — reunindo criação de fichas, sala de jogo ao vivo, loja da crônica, acervo, bestiário e administração do narrador em uma única interface web responsiva (*mobile-first*).

### Principais funcionalidades

| Área | Destaques |
| :--- | :--- |
| **Jogador (`/user`)** | Wizard de criação em 6 etapas (rascunho isolado por conta/sessão), ficha adaptativa por espécie (mortal, vampiro/cainita e variações), progressão **0–20** (configurável por campanha), inventário com bônus automáticos, ficha A4 oficial Valdombra em PDF (temas **Branca**, **Bege** e **Dark**), sessões **Online** (sala ao vivo com SSE) e **Presenciais** (registro pós-sessão com recibos), além de exportação LGPD (JSON completo / TXT resumo) |
| **Narrador (`/admin`)** | Criação/gestão de mesas **Online** e **Presenciais** (incl. fluxo retroativo `Registrar sessão realizada`), painel ao vivo (ameaças em cena, NPCs, pausar em modo descanso, aplicar descanso, rotação de código, concessão de XP/recompensas, leilões, oficinas e estudos), compêndio de 20 catálogos em 5 grupos visuais, glossário/bestiário e pontos de restauração coerentes (`shop` + `workshopOrders`) |
| **Acervo & Conteúdo** | Loja com carteira, extrato e reembolso pendente durável, glossário do jogador em 7 abas (`/user/archive`), bestiário de criaturas e central de arquivos privados (`/user/downloads`) com URLs assinadas e renovação independente por pasta |
| **Autenticação (`/auth`)** | Login/cadastro com confirmação de e-mail, recuperação `/auth/recover`, papéis validados no servidor (`player`, `narrator`, `admin`) e modo dev local isolado |

### Sessões Online vs. Presenciais & Ficha A4 Valdombra 1242

- **Sessões Online vs. Presenciais:** o campo `modalidade` (`online` | `presencial`) é independente da visibilidade (`public` | `private`). Mesas **Online** abrem sala virtual ao vivo com sincronização SSE (`/user/sessions/:id/table` e `/admin/mesa/:id`) e liberam compras/consumo na sessão. Mesas **Presenciais** (agendadas ou cadastradas retroativamente via **Registrar sessão realizada**) bloqueiam sala virtual e transações online fora de mesa aberta, fechando resultados no fluxo pós-sessão com prévia obrigatória **`Antes | Ocorrências | Depois`**, proteção contra cura dupla de poções, confirmação idempotente com recibo único e retificação posterior auditável.
- **Ficha A4 Oficial Valdombra 1242 (PDF):** gera PDF vetorial fiel em `210 × 297 mm` nos temas **Branca**, **Bege** e **Dark** (2 folhas A4 base com paginação automática de continuações sem sobrepor o brasão/rodapé). Os ornamentos `/Impressão_A4/*.png` são resolvidos em memória no servidor (`backend/src/services/characterSheetPdf.ts`), mantendo o payload HTTP do cliente enxuto (`< 80 KB`) e validados em Chromium real via `npm run verify:pdf`.

---

## Diferenciais de engenharia

- **Integridade e concorrência:** salvamento de documentos com revisão monotônica (*Compare-And-Swap* via RPC PostgreSQL), concorrência otimista (`expectedVersion` → `409`), operações financeiras idempotentes (`OperacoesIdempotentes`), reembolso pendente durável na loja e rate limit compartilhado em banco (`beladona_check_rate_limit`).
- **Segurança aplicada:** verificação de JWT Supabase no servidor, validação de uploads por *magic bytes*, armazenamento privado com URLs assinadas (`revelacoes`), headers via Helmet/CORS, empacotamento por allowlist explícita (`pack:clean`) e bloqueio automatizado contra vazamento de segredos no Git e no bundle Vite (`verify:git` e `verify:bundle`).
- **Operação & DevOps:** pipeline CI em DAG no GitHub Actions (`verify` com `verify:git` + `pack:clean -- --dry-run` + `npm audit`, `frontend` + `verify:bundle`, `backend` → `docker-test` + `supabase-migrate`), monitoramento contínuo (`ops.yml`), atualizações automatizadas (`auto-update.yml`) e exportação criptografada (`AES-256-GCM`) do banco e manifestos de Storage (`disaster-backup.yml`).

---

## Arquitetura & Stack

```text
Browser (React 19 + Vite) ──► /api/v1/* (Express :4000 / Vercel Serverless) ──► Supabase (Auth · Postgres + RPC · Storage)
                                                                            └──► Resend (e-mail transacional opcional)
```

| Camada | Tecnologias |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, TanStack Query v5, Zustand, Zod |
| **Backend** | Node.js 22, Express 4, TypeScript (`tsx` / `tsc`), Helmet, CORS, `express-rate-limit` |
| **Dados & Cloud** | Supabase (PostgreSQL, Auth, Storage), Resend, Vercel (SPA + Serverless) |
| **Qualidade & Infra** | Vitest (suíte unificada backend + frontend), Supertest, Oxlint (0 warnings), validação PDF em Chromium (`verify:pdf`), empacotamento limpo (`pack:clean`), Docker Compose (`dev` / `prod` / `test`), GitHub Actions |

---

## Estrutura do repositório

```text
Site-Vampiro-a-Mascara/
├── api/index.ts               # Adaptador serverless Vercel
├── backend/src/               # API Express, rotas (/api/v1), middlewares e serviços
├── frontend/src/              # SPA React (pages, components, features, stores, services)
├── supabase/migrations/       # Schema PostgreSQL, RLS, buckets, RPCs CAS/rate-limit e modalidade de sessão (incl. 20261223120000)
├── test/                      # Suíte Vitest unificada (backend + frontend)
├── docker/                    # Dockerfiles (dev, prod, test) e Nginx
├── scripts/                   # Dev runner (dev-all.mjs), empacotamento limpo (pack-clean.mjs), validação PDF A4, higiene de segredos e backup
├── docs/                      # Guias de deploy e recuperação de desastres
└── .github/workflows/         # CI em DAG (ci.yml), ops (ops.yml), backup (disaster-backup.yml) e auto-update (auto-update.yml)
```

---

## Como executar localmente

**Pré-requisitos:** Node.js `22.x` (`>=22 <25`), npm e projeto Supabase *(opcional em dev local via `ALLOW_DEV_AUTH=true`)*.

```bash
# 1. Clonar o repositório e instalar dependências (npm workspaces)
git clone <url-do-repositorio>
cd Site-Vampiro-a-Mascara
npm install

# 2. Configurar variáveis de ambiente (preencher com suas chaves locais)
cp .env.example .env

# 3. Subir backend (:4000) e frontend (:5173) juntos (via scripts/dev-all.mjs, zero-dependência)
npm run dev:all
```

> No Windows PowerShell, se a política bloquear `npm.ps1`, utilize `npm.cmd` (ex.: `npm.cmd run dev:all`).

### Docker, empacotamento limpo e portões de qualidade

```bash
# Ambiente em containers
npm run docker:dev            # Ambiente local em containers (API :4000 + Vite :5173)
npm run docker:prod           # Build de produção local com Nginx (:8080), Chromium e .env
npm run docker:test           # Executa a suíte Vitest isolada no container de testes

# Portões de qualidade e validação (mesmos do CI)
npm run lint                  # Type-check backend (tsc --noEmit) + Oxlint frontend (0 warnings)
npm run build:vercel          # Compila backend (tsc) e frontend (tsc -b + vite build)
npm run test:ci               # Suíte completa Vitest (backend + frontend + paridade valdombraRules)
npm run verify:git            # Garante ausência de .env, dumps, backups e segredos no Git
npm run verify:bundle         # Valida frontend/dist contra vazamento de chaves privadas
npm run pack:clean -- --dry-run  # Valida a allowlist de empacotamento limpo (R01) sem gerar arquivo
npm run pack:clean            # Gera release/rpg-beladona-clean.zip por allowlist explícita
npm run verify:pdf            # Valida PDF A4 real em Chromium (Branca/Bege/Dark: 2 págs., 0 sobreposição)
```

---

## Documentação complementar

| Guia | Conteúdo |
| :--- | :--- |
| [`.env.example`](.env.example) | Modelo completo das variáveis de frontend, backend, papéis e e-mail |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Passo a passo de deploy na Vercel, Render, Supabase Auth e GitHub Secrets |
| [`docs/BACKUP_RECOVERY.md`](docs/BACKUP_RECOVERY.md) | Rotina de backup criptografado (`AES-256-GCM`), pontos de restauração, restore e verificação |
| [`docs/INCIDENT_RESPONSE.md`](docs/INCIDENT_RESPONSE.md) | Plano de resposta a incidentes (IRP), runbooks de contenção e comunicação LGPD/ANPD |
| [`SECURITY.md`](SECURITY.md) | Política de segurança, reporte privado de vulnerabilidades e controles implementados |
| [`infrastructure/README.md`](infrastructure/README.md) | Arquitetura de containers e opções de hospedagem |
| [`test/README.md`](test/README.md) | Matriz de testes e contratos de segurança/durabilidade |

---

## Autor & Licença

Desenvolvido por **[Jamili Gabriela](https://github.com/Jamilinha29)** · **[Licença MIT](LICENSE)**

> Projeto autoral de mesa virtual para a crônica **Beladona**. Marcas, regras e propriedades intelectuais de terceiros permanecem sob licença de seus respectivos titulares.
