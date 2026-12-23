# Runbook de Backup, Recuperação e Limites do Plano Free

## Escopo e Limitações Reais
- O projeto utiliza **Supabase Free**, que **não fornece PITR (Point-in-Time Recovery)** contínuo nem retenção automática prolongada gerenciada pela plataforma.
- Por isso, a resiliência de dados combina:
  1. **Versionamento transacional no banco:** colunas `revision` em `DocumentosCampanha` sincronizadas com `payload->>'revision'` (optimistic locking via `beladona_upsert_campaign_document`, migração `20261223120000_revision_sync_ratelimit_and_session_modality.sql`) e `sheet_revision` em `Personagens`.
  2. **Histórico de revisões por personagem e pontos de restauração coerentes:** snapshots automáticos gravados em `RevisoesPersonagem` antes de alterações e restauração segura com modo prévia (`dryRun`) e confirmação explícita em `/api/v1/admin/chronicle/characters/:email/:characterId/restore-revision`; pontos de restauração visuais da crônica incluem `shop` e `workshopOrders` (R06/R22), bloqueando restauração de snapshots legados incompletos.
  3. **Exportação externa criptografada:** `scripts/backup-disaster.mjs` (`BLD2`: `scrypt` + salt aleatório + `AES-256-GCM` + gzip + `SHA-256`, paginação determinística ordenada por chave primária) e workflow diário `.github/workflows/disaster-backup.yml`, que publica o arquivo criptografado (`.json.gz.enc`) e `latest-manifest.json` como GitHub Actions Artifact (`beladona-disaster-backup`, retenção de 30 dias).

## Procedimento de Exportação e Descriptografia Manual
```bash
SUPABASE_URL=... SUPABASE_SECRET_KEY=... BELADONA_BACKUP_KEY=... npm run backup:export
npm run backup:check
BELADONA_BACKUP_KEY=... npm run backup:decrypt -- backups/<arquivo>.json.gz.enc backups/saida.json
```
- Nunca comite backups descriptografados ou chaves (`.env`, `backups/`, `*.dump`, `*.sql.gz`, `*.enc`) — bloqueado por `.gitignore` e `scripts/verify-git-clean.js`.
- Para habilitar a exportação diária no GitHub Actions (`.github/workflows/disaster-backup.yml`), configure os segredos `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (ou `SUPABASE_SERVICE_ROLE_KEY`) e `BELADONA_BACKUP_KEY`. O workflow define automaticamente `BELADONA_EXTERNAL_BACKUP_TARGET=github-actions-artifact` e anexa o arquivo `.json.gz.enc` + manifesto por 30 dias. Caso deseje enviar também para um bucket externo (S3/R2/B2), acrescente o passo de upload no workflow. `npm run backup:check` retorna código de saída `1` quando o manifesto local está ausente, vencido ou sem o arquivo `.json.gz.enc` correspondente.

## Procedimento de Restore Drill (Trimestral)
1. Validar integridade estrutural sem sobrescrever a campanha via endpoint `POST /api/v1/admin/chronicle/backup/drill`.
2. Validar manifesto de mídias do Storage via `POST /api/v1/admin/chronicle/backup/validate-storage`.
3. Em caso de restauração de ficha específica, executar primeiro com `{ dryRun: true }` e somente após inspeção confirmar com `{ dryRun: false, confirm: 'restaurar-revisao' }`.
4. Em caso de restauração completa (somente `admin`), confirmar com `{ confirm: 'restaurar-copia', backup }`. O backend mantém snapshot de rollback caso qualquer gravação falhe no meio.

## Rotação de Credenciais
- Caso qualquer chave (`SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `BELADONA_BACKUP_KEY`) seja exposta:
  1. Revogue e regenere no painel do Supabase/Resend e atualize os segredos na Vercel/GitHub Actions.
  2. Rode `npm run verify:git` e `npm run verify:bundle` para garantir ausência de vazamento em repositório e build estático.
