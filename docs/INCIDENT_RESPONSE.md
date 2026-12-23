# Plano de Resposta a Incidentes (IRP) · As Crônicas de Beladona

**Versão:** 2026-12-11  
**Responsável principal (Incidente & Encarregada LGPD/DPO):** Jamili Gabriela (mantenedora)  
**Referências normativas:** NIST CSF 2.0 (Govern, Identify, Protect, Detect, Respond, Recover) · Lei nº 13.709/2018 (LGPD) · Resolução CD/ANPD nº 15/2024.

---

## 1. Classificação de Severidade e SLAs

| Nível | Critério | Exemplos | Contenção inicial | Comunicação interna / ANPD |
| :--- | :--- | :--- | :--- | :--- |
| **SEV1 — Crítico** | Comprometimento de credenciais privilegiadas, vazamento de dados pessoais, RCE, corrupção grave ou indisponibilidade total de produção. | Vazamento de `SUPABASE_SERVICE_ROLE_KEY` ou `BELADONA_BACKUP_KEY`; exposição de e-mails/perfis; invasão de conta admin. | **≤ 1 hora** | Avaliação de risco LGPD imediata; notificação à ANPD e titulares em **até 3 dias úteis** (Res. CD/ANPD nº 15/2024). |
| **SEV2 — Alto** | Exploração de regra de negócio/autorização com impacto em múltiplas contas ou falha persistente em fluxo crítico (login/mesa/economia). | BOLA/IDOR confirmada; loop de erro 500 em produção; falha contínua de backup noturno. | **≤ 4 horas** | Registro no log de incidentes; aviso aos jogadores se houver impacto perceptível. |
| **SEV3 — Médio** | Vulnerabilidade de impacto localizado ou degradação parcial sem vazamento de dados. | XSS restrito, erro em tela secundária, abuso de rate limit sem exfiltração. | **≤ 24 horas** | Registro no log de incidentes e correção no próximo deploy. |
| **SEV4 — Baixo** | Alerta preventivo, tentativa bloqueada ou achado cosmético sem exploração ativa. | Tentativas de força bruta bloqueadas (429), dependência dev com CVE não alcançável. | **≤ 72 horas** | Registro em backlog técnico. |

---

## 2. Ciclo de Resposta (6 Fases)

### Fase 1 — Detecção e Triagem
- Fontes de alerta: logs JSON estruturados na Vercel (`requestId`, `timestamp`, `category`), painel Supabase (Auth/Postgres/PostgREST/CPU), GitHub Actions (`CI`, `disaster-backup`), reportes via `SECURITY.md`.
- Confirmar escopo: quais rotas, tabelas, buckets ou contas foram afetadas, janela temporal exata (UTC) e se o evento ainda está ativo.

### Fase 2 — Contenção Imediata (Runbooks)

#### Runbook A — Suspeita de vazamento de chaves (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `BELADONA_BACKUP_KEY`)
1. **Supabase Dashboard → Project Settings → API Keys:** rotacionar/revogar imediatamente a chave comprometida.
2. **Vercel Dashboard → Project Settings → Environment Variables:** atualizar as variáveis em Production/Preview e disparar **Redeploy** imediato.
3. **GitHub → Settings → Secrets and variables → Actions:** atualizar `SUPABASE_SECRET_KEY` / `BELADONA_BACKUP_KEY`.
4. Verificar `git log` e histórico recente de deploy para confirmar que nenhum segredo entrou no repositório (`npm run verify:git`).

#### Runbook B — Conta de usuário ou narrador/admin comprometida
1. No **Supabase Dashboard → Authentication → Users**, localizar a conta e acionar **Sign out user (global)** / **Ban user** ou redefinir senha.
2. Remover o e-mail de `ADMIN_EMAILS` / `NARRATOR_EMAILS` na Vercel se houver comprometimento de conta privilegiada e fazer redeploy.
3. Revisar `"AuditoriaOperacoes"` para identificar alterações de fichas, moedas, XP ou entidades no período e restaurar revisões anteriores via `/admin` ou backup.

#### Runbook C — Abuso de API, loop de banco ou anomalia de CPU no Supabase
1. Verificar logs Postgres/PostgREST no painel Supabase e consultar `pg_stat_activity` / `pg_stat_statements`.
2. Se necessário, ativar mitigação/WAF ou rollback para o deployment estável anterior na **Vercel → Deployments → Instant Rollback**.
3. Validar que nenhum endpoint está disparando retries em cascata (`40001`/`40P01` proibidos; usar `PT409`).

#### Runbook D — Corrupção ou perda de dados
1. Pausar operações de escrita críticas (ou fazer rollback da versão defeituosa).
2. Baixar o artefato mais recente (`beladona-disaster-backup`) do workflow **`Disaster Backup`** (`.github/workflows/disaster-backup.yml`, contendo `<arquivo>.json.gz.enc` + `latest-manifest.json`) ou o último `GET /api/v1/admin/chronicle/backup`.
3. Validar manifesto/integridade e descriptografar antes de restaurar:
   ```bash
   npm run backup:check
   BELADONA_BACKUP_KEY=... npm run backup:decrypt -- backups/<arquivo>.json.gz.enc backups/saida.json
   ```
4. Testar simulação em `/api/v1/admin/chronicle/backup/drill` antes de aplicar `restore` (ou restaurar snapshot PITR no Supabase, conforme plano).

### Fase 3 — Preservação de Evidências
- Exportar logs relevantes da Vercel e Supabase (CSV/JSON) em diretório privado fora do Git.
- Nunca alterar ou apagar linhas de `"AuditoriaOperacoes"` durante investigação.
- Anotar hashes de commit (`git rev-parse HEAD`), timestamps UTC, `requestId`s e ações executadas em ordem cronológica.

### Fase 4 — Erradicação e Recuperação
- Corrigir a causa raiz em branch dedicada com teste automatizado de regressão.
- Executar localmente antes do merge/deploy:
  - `npm run verify:git`
  - `npm run pack:clean -- --dry-run`
  - `npm run lint`
  - `npm run build:vercel`
  - `npm run verify:bundle`
  - `npm run test:ci`
- Monitorar métricas de erro HTTP, latência e CPU do Supabase por pelo menos 24 horas após o deploy corretivo.

### Fase 5 — Comunicação LGPD (Resolução CD/ANPD nº 15/2024)
Sempre que um incidente envolver **dados pessoais** e puder acarretar **risco ou dano relevante** aos titulares (ex.: acesso não autorizado a e-mails, credenciais, perfis privados ou conteúdo protegido):
1. **Prazo legal:** comunicar à **ANPD** (pelo sistema oficial de peticionamento eletrônico da ANPD) e aos **titulares afetados** em até **3 (três) dias úteis** a partir da ciência do incidente.
2. **Conteúdo obrigatório mínimo da comunicação aos titulares:**
   - Descrição em linguagem clara da natureza e categoria dos dados pessoais afetados.
   - Medidas técnicas e de segurança adotadas para contenção e proteção.
   - Riscos relacionados ao incidente e recomendações práticas aos usuários (ex.: trocar senha em outros serviços se reutilizada).
   - Data da ciência e canal de contato da Encarregada (DPO) para esclarecimentos.
3. **Registro interno obrigatório:** manter registro de todos os incidentes envolvendo dados pessoais (mesmo os que não exijam comunicação externa) por no mínimo **5 (cinco) anos**.

### Fase 6 — Lições Aprendidas (Post-Mortem)
Em até 5 dias úteis após o encerramento de qualquer incidente SEV1 ou SEV2, documentar:
- Linha do tempo (detecção → contenção → recuperação).
- Causa raiz técnica e processual.
- Ações preventivas com responsável e prazo (testes, alertas, políticas RLS, rate limits).

---

## 3. Modelo de Registro de Incidente (Retenção Mínima: 5 Anos)

```markdown
## Incidente INC-AAAA-NNN
- **Severidade:** SEV1 | SEV2 | SEV3 | SEV4
- **Data/Hora de ocorrência (UTC):**
- **Data/Hora de ciência (UTC):**
- **Data/Hora de contenção (UTC):**
- **Sistemas/Rotas afetados:**
- **Dados pessoais afetados (sim/não e categorias):**
- **Risco/dano relevante aos titulares (avaliação LGPD):**
- **Comunicação à ANPD (protocolo e data, se aplicável):**
- **Comunicação aos titulares (data e canal, se aplicável):**
- **Causa raiz:**
- **Medidas corretivas e testes de regressão adicionados:**
```
