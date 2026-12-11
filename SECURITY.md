# Política de Segurança · As Crônicas de Beladona

Agradecemos o interesse em manter **As Crônicas de Beladona** seguro para jogadores e narradores.

## Versões suportadas

| Branch / Versão | Suporte a correções de segurança |
| :--- | :--- |
| `main` (produção atual) | Suportada |
| Commits / tags anteriores | Sem backport — atualize para `main` |

## Como reportar uma vulnerabilidade

**Não abra issues públicas** para falhas de segurança exploráveis.

1. Utilize preferencialmente **GitHub Security Advisories (Private Vulnerability Reporting)** no repositório do projeto, ou entre em contato diretamente com a mantenedora responsável pelo projeto (**Jamili Gabriela**).
2. Inclua na comunicação:
   - Descrição clara do comportamento observado e do impacto esperado.
   - Rota/componente afetado e passos mínimos de reprodução em ambiente local ou conta de teste própria.
   - Evite testar contra dados reais de terceiros ou provocar indisponibilidade (DoS).

### Prazo esperado de resposta

- **Confirmação inicial:** até 48 horas úteis.
- **Triagem e classificação (SEV1–SEV4):** até 72 horas úteis.
- **Correção prioritária (crítica/alta):** atuação imediata conforme [docs/INCIDENT_RESPONSE.md](docs/INCIDENT_RESPONSE.md).

## Controles principais de segurança implementados

- **Autenticação e sessões:** Supabase Auth (JWT), validação server-side em todas as rotas privadas, invalidação de cache e revogação via `POST /api/v1/auth/logout` e rotação/revogação global em troca de senha.
- **Autorização e integridade:** RBAC/ABAC no backend (`requireUser`, `requireNarrator`, `requireAdmin`), isolamento por campanha/narrador/mesa, controle de concorrência otimista (`expectedRevision` / `PT409`) e idempotência (`operationId`) na economia.
- **Cabeçalhos e transporte:** HTTPS obrigatório em produção, HSTS, CSP rigorosa, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store, private` em toda a API `/api/v1/*`.
- **Proteção de dados (LGPD):** Privacy by Default (`visibility: 'private'`), logs estruturados com redação de e-mails/tokens/segredos, backups cifrados em repouso (`AES-256-GCM` / `scrypt`) e autoatendimento de portabilidade (`GET /api/v1/me/export`) e eliminação (`DELETE /api/v1/me/account`).
- **Prevenção de vazamento de segredos:** validação automática (`npm run verify:git` e `npm run verify:bundle`) bloqueando chaves `sb_secret_`, `re_`, PEM ou `.env` no repositório e no bundle cliente.
